export async function handler() {
  return {
    statusCode: 200,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    body: JSON.stringify({
      status: "ok",
      service: "sabisee-netlify-functions",
      ai_configured: Boolean(process.env.GEMINI_API_KEY),
      model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite"
    })
  };
}
