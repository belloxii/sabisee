const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

const PROMPTS = {
  scene: "Describe the scene in a useful, objective way. Start with the most important overall context, then mention notable objects, their approximate positions, and any readable text.",
  objects: "Identify the most relevant visible objects. Describe their appearance, approximate location in the image, and useful distinguishing details. Do not guess exact brands or identities.",
  read: "Read all clearly legible text in the image. Preserve wording and numbers carefully. If text is unclear, say which parts are unreadable instead of guessing.",
  people: "Describe people only by visible, non-sensitive appearance details such as clothing, posture, approximate position, and visible actions. Do not infer identity, ethnicity, health, emotions, or other sensitive traits."
};

const DETAIL = {
  brief: "Keep the response very concise, around 1 to 2 sentences.",
  balanced: "Give a clear spoken response in 2 to 4 sentences.",
  detailed: "Give a more thorough but easy-to-follow spoken description. Organize details from most important to least important."
};

const json = (statusCode, payload) => ({
  statusCode,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  body: JSON.stringify(payload)
});

export async function handler(event) {
  if (event.httpMethod !== "POST") {
    return json(405, { detail: "Method not allowed. Use POST." });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return json(503, { detail: "The AI service is not configured. Add GEMINI_API_KEY to your Netlify environment variables." });
  }

  let payload;
  try {
    const rawBody = event.isBase64Encoded
      ? Buffer.from(event.body || "", "base64").toString("utf8")
      : event.body || "";
    payload = JSON.parse(rawBody);
  } catch {
    return json(400, { detail: "The request body is not valid JSON." });
  }

  const { image_base64, mode = "scene", detail = "balanced", question = "" } = payload || {};
  if (typeof image_base64 !== "string" || image_base64.length < 100) {
    return json(400, { detail: "A valid image is required." });
  }
  if (!Object.hasOwn(PROMPTS, mode)) {
    return json(400, { detail: "The requested visual mode is not supported." });
  }
  if (!Object.hasOwn(DETAIL, detail)) {
    return json(400, { detail: "The requested detail level is not supported." });
  }
  if (typeof question !== "string" || question.length > 500) {
    return json(400, { detail: "The follow-up question must be 500 characters or fewer." });
  }

  let imageData = image_base64;
  let mimeType = "image/jpeg";
  const dataUrl = imageData.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/s);
  if (dataUrl) {
    mimeType = dataUrl[1];
    imageData = dataUrl[2];
  } else if (imageData.startsWith("data:")) {
    return json(400, { detail: "Only JPEG, PNG, or WebP images are supported." });
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(imageData) || imageData.length % 4 !== 0) {
    return json(400, { detail: "The image data is invalid." });
  }

  const imageBuffer = Buffer.from(imageData, "base64");
  if (!imageBuffer.length || imageBuffer.length > MAX_IMAGE_BYTES) {
    return json(413, { detail: "The image is too large. Please capture another image." });
  }

  const prompt = [
    "You are SabiSee, a respectful visual assistant for a blind or low-vision person.",
    "Speak directly to the user in natural, plain language. Do not use markdown, bullet symbols, or visual-only references such as 'as shown below'.",
    "Never claim certainty when the image is unclear. Do not invent details. State uncertainty clearly. Do not provide medical diagnosis.",
    "Do not claim that a route is safe, that an object is safe to touch or consume, or that a person is a specific individual.",
    PROMPTS[mode],
    DETAIL[detail],
    question ? `The user's follow-up question is: ${question}. Answer it using only what can reasonably be seen in this image.` : ""
  ].filter(Boolean).join(" ");

  try {
    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{
            role: "user",
            parts: [
              { text: prompt },
              { inline_data: { mime_type: mimeType, data: imageData } }
            ]
          }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 500 }
        })
      }
    );

    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const message = upstream.status === 429
        ? "The AI service is busy. Please wait a moment and try again."
        : upstream.status === 400
          ? "The image could not be processed. Please capture another image."
          : "The visual assistant is temporarily unavailable. Please try again.";
      return json(upstream.status === 429 ? 429 : 502, { detail: message });
    }

    const description = (result.candidates?.[0]?.content?.parts || [])
      .map((part) => part.text || "")
      .join("\n")
      .trim();

    if (!description) {
      return json(502, { detail: "SabiSee could not produce a description. Please try another image." });
    }
    return json(200, { description, mode, model: MODEL });
  } catch {
    return json(502, { detail: "The visual assistant is temporarily unavailable. Please try again." });
  }
}
