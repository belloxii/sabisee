const CONFIGURED_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
// Accept either a bare model ID or Google's "models/<id>" form in Netlify config.
// The REST endpoint below adds "/models/" itself, so normalize to the bare ID.
const MODEL = CONFIGURED_MODEL.trim().replace(/^models\//, "").replace(/:generateContent$/, "").trim();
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

function classifyProviderError(status, providerMessage = "") {
  const message = providerMessage.toLowerCase();
  if (status === 401 || status === 403 || /api key|permission|not authorized|unauthorized/.test(message)) {
    return {
      code: "GEMINI_AUTH_ERROR",
      detail: "Gemini rejected the API key or the key does not have permission. Check GEMINI_API_KEY in Netlify environment variables."
    };
  }
  if (status === 404 || /model.*not found|not supported|does not exist/.test(message)) {
    return {
      code: "GEMINI_MODEL_ERROR",
      detail: `Gemini could not access model "${MODEL}". Set GEMINI_MODEL to a model enabled for your API key (recommended default: gemini-3.5-flash-lite), then redeploy.`
    };
  }
  if (status === 429 || /quota|rate.?limit|resource exhausted/.test(message)) {
    return {
      code: "GEMINI_QUOTA_ERROR",
      detail: "Gemini rate limit or quota reached. Check your Google AI Studio usage and billing, then try again later."
    };
  }
  if (status === 400) {
    const safeProviderMessage = String(providerMessage || "No additional details were returned.")
      .replace(/[\\r\\n\\t]+/g, " ")
      .slice(0, 240);
    return {
      code: "GEMINI_REQUEST_ERROR",
      detail: `Gemini rejected the request: ${safeProviderMessage}`
    };
  }
  if (status >= 500) {
    return {
      code: "GEMINI_UPSTREAM_ERROR",
      detail: "Gemini is temporarily unavailable. Please try again shortly."
    };
  }
  return {
    code: "GEMINI_UNKNOWN_ERROR",
    detail: "The Gemini request failed. Check the Netlify function logs for its diagnostic code."
  };
}

export async function handler(event) {
  if (event.httpMethod !== "POST") {
    return json(405, { code: "METHOD_NOT_ALLOWED", detail: "Method not allowed. Use POST." });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("[SabiSee] GEMINI_API_KEY is missing from the Netlify Function runtime.");
    return json(503, {
      code: "MISSING_GEMINI_API_KEY",
      detail: "The AI service is not configured. Add GEMINI_API_KEY to Netlify environment variables, enable the Functions scope, and redeploy."
    });
  }

  let payload;
  try {
    const rawBody = event.isBase64Encoded
      ? Buffer.from(event.body || "", "base64").toString("utf8")
      : event.body || "";
    payload = JSON.parse(rawBody);
  } catch {
    return json(400, { code: "INVALID_JSON", detail: "The request body is not valid JSON." });
  }

  const { image_base64, mode = "scene", detail = "balanced", question = "", previous_description = "" } = payload || {};
  if (typeof image_base64 !== "string" || image_base64.length < 100) {
    return json(400, { code: "INVALID_IMAGE", detail: "A valid image is required." });
  }
  if (!Object.hasOwn(PROMPTS, mode)) {
    return json(400, { code: "INVALID_MODE", detail: "The requested visual mode is not supported." });
  }
  if (!Object.hasOwn(DETAIL, detail)) {
    return json(400, { code: "INVALID_DETAIL", detail: "The requested detail level is not supported." });
  }
  if (typeof question !== "string" || question.length > 500) {
    return json(400, { code: "INVALID_QUESTION", detail: "The follow-up question must be 500 characters or fewer." });
  }
  if (typeof previous_description !== "string" || previous_description.length > 2000) {
    return json(400, { code: "INVALID_CONTEXT", detail: "The previous scan context is invalid." });
  }

  let imageData = image_base64;
  let mimeType = "image/jpeg";
  const dataUrl = imageData.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/s);
  if (dataUrl) {
    mimeType = dataUrl[1];
    imageData = dataUrl[2];
  } else if (imageData.startsWith("data:")) {
    return json(400, { code: "UNSUPPORTED_IMAGE_TYPE", detail: "Only JPEG, PNG, or WebP images are supported." });
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(imageData) || imageData.length % 4 !== 0) {
    return json(400, { code: "INVALID_IMAGE_DATA", detail: "The image data is invalid." });
  }

  const imageBuffer = Buffer.from(imageData, "base64");
  if (!imageBuffer.length || imageBuffer.length > MAX_IMAGE_BYTES) {
    return json(413, { code: "IMAGE_TOO_LARGE", detail: "The image is too large. Please capture another image." });
  }

  const prompt = [
    "You are SabiSee, a respectful visual assistant for a blind or low-vision person.",
    "Speak directly to the user in natural, plain language. Do not use markdown, bullet symbols, or visual-only references such as 'as shown below'.",
    "Never claim certainty when the image is unclear. Do not invent details. State uncertainty clearly. Do not provide medical diagnosis.",
    "For price questions, report a price only if an amount is clearly visible in the image; otherwise say the exact price cannot be determined. Never invent or guess a price.",
    "For device model or brand questions, report only markings clearly visible in the image. If the exact model cannot be confirmed, say so and ask the user to show the device label or model number.",
    "Do not claim that a route is safe, that an object is safe to touch or consume, or that a person is a specific individual.",
    PROMPTS[mode],
    DETAIL[detail],
    previous_description ? `Your previous description of this same image was: "${previous_description}". Use it as conversation context, but correct it if the image does not support it.` : "",
    question ? `The user's question is: ${question}. Answer it in context of the current image and previous description, using only details supported by the image. If the answer is not visible or cannot be determined, say so clearly.` : ""
  ].filter(Boolean).join(" ");

  try {
    const requestBody = JSON.stringify({
      contents: [{
        role: "user",
        parts: [
          { text: prompt },
          { inlineData: { mimeType, data: imageData } }
        ]
      }],
      generationConfig: { maxOutputTokens: 500 }
    });
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`;
    let upstream;
    let result = {};
    let receivedJson = false;
    const retryableStatuses = new Set([408, 429, 500, 502, 503, 504]);
    const maxAttempts = 4;

    // Retry transient throttling and upstream failures with exponential backoff.
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25000);
      try {
        upstream = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
          },
          body: requestBody,
          signal: controller.signal
        });
      } finally {
        clearTimeout(timeout);
      }

      const responseText = await upstream.text();
      try {
        result = JSON.parse(responseText);
        receivedJson = true;
      } catch {
        result = {};
        receivedJson = false;
        console.error("[SabiSee] Gemini returned a non-JSON response", {
          status: upstream.status,
          contentType: upstream.headers.get("content-type") || "unknown",
          model: MODEL
        });
      }

      if (upstream.ok || !retryableStatuses.has(upstream.status) || attempt === maxAttempts - 1) break;

      const retryAfter = Number(upstream.headers.get("retry-after"));
      const backoffMs = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter * 1000, 10000)
        : Math.min(700 * (2 ** attempt), 5600);
      console.warn("[SabiSee] Retrying temporary Gemini failure", {
        status: upstream.status,
        attempt: attempt + 1,
        nextAttempt: attempt + 2,
        delayMs: backoffMs,
        model: MODEL
      });
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }

    if (!upstream.ok) {
      const providerMessage = result?.error?.message || "";
      const diagnostic = classifyProviderError(upstream.status, providerMessage);
      // Log only status, model and provider diagnostic; never log keys or image content.
      console.error("[SabiSee] Gemini request failed", {
        status: upstream.status,
        model: MODEL,
        providerCode: result?.error?.status || result?.error?.code || "UNKNOWN",
        providerMessage: String(providerMessage).slice(0, 300),
        diagnosticCode: diagnostic.code
      });
      return json(diagnostic.code === "GEMINI_QUOTA_ERROR" ? 429 : 502, diagnostic);
    }

    if (!receivedJson) {
      return json(502, {
        code: "GEMINI_NON_JSON_RESPONSE",
        detail: "Gemini or an upstream gateway returned a webpage instead of an AI response. Please try again; if it continues, check the Netlify function logs."
      });
    }

    const description = (result.candidates?.[0]?.content?.parts || [])
      .map((part) => part.text || "")
      .join("\n")
      .trim();

    if (!description) {
      const reason = result.promptFeedback?.blockReason || result.candidates?.[0]?.finishReason || "NO_TEXT";
      console.warn("[SabiSee] Gemini returned no description", { model: MODEL, reason });
      return json(502, {
        code: "EMPTY_GEMINI_RESPONSE",
        detail: "Gemini did not return a description for this image. Try another image or adjust the camera."
      });
    }
    return json(200, { description, mode, model: MODEL });
  } catch (error) {
    console.error("[SabiSee] Gemini network/runtime error", {
      name: error?.name || "Error",
      message: String(error?.message || "Unknown error").slice(0, 300),
      model: MODEL
    });
    return json(502, {
      code: "GEMINI_NETWORK_ERROR",
      detail: "SabiSee could not reach Gemini. Please check the function logs and try again."
    });
  }
}
