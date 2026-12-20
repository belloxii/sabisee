import base64
import binascii
import os
from typing import Literal

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

load_dotenv()
API_KEY = os.getenv("GEMINI_API_KEY")
MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
client = genai.Client(api_key=API_KEY) if API_KEY else None

limiter = Limiter(key_func=get_remote_address, default_limits=["30/minute"])

app = FastAPI(
    title="SabiSee API",
    description="Visual understanding API for the SabiSee accessibility assistant.",
    version="1.0.0",
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

allowed_origins = os.getenv("ALLOWED_ORIGINS", "*").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization"],
)


class DescribeRequest(BaseModel):
    image_base64: str = Field(min_length=100, max_length=12_000_000)
    mode: Literal["scene", "objects", "read", "people"] = "scene"
    detail: Literal["brief", "balanced", "detailed"] = "balanced"
    question: str = Field(default="", max_length=500)


PROMPTS = {
    "scene": "Describe the scene in a useful, objective way. Start with the most important overall context, then mention notable objects, their approximate positions, and any readable text.",
    "objects": "Identify the most relevant visible objects. Describe their appearance, approximate location in the image, and useful distinguishing details. Do not guess exact brands or identities.",
    "read": "Read all clearly legible text in the image. Preserve wording and numbers carefully. If text is unclear, say which parts are unreadable instead of guessing.",
    "people": "Describe people only by visible, non-sensitive appearance details such as clothing, posture, approximate position, and visible actions. Do not infer identity, ethnicity, health, emotions, or other sensitive traits.",
}

DETAIL = {
    "brief": "Keep the response very concise, around 1 to 2 sentences.",
    "balanced": "Give a clear spoken response in 2 to 4 sentences.",
    "detailed": "Give a more thorough but easy-to-follow spoken description. Organize details from most important to least important.",
}


@app.get("/health")
def health():
    return {"status": "ok", "service": "sabisee-api", "ai_configured": client is not None}


@app.post("/api/describe")
@limiter.limit("10/minute")
def describe(request: Request, payload: DescribeRequest):
    if client is None:
        raise HTTPException(status_code=503, detail="The AI service is not configured. Add GEMINI_API_KEY to the backend environment.")
    try:
        raw = payload.image_base64
        if "," in raw and raw.lstrip().startswith("data:"):
            raw = raw.split(",", 1)[1]
        image_bytes = base64.b64decode(raw, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(status_code=400, detail="The image data is invalid.")

    if len(image_bytes) > 8 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="The image is too large. Please capture a smaller image.")

    prompt = (
        "You are SabiSee, a respectful visual assistant for a blind or low-vision person. "
        "Speak directly to the user in natural, plain language. Do not use markdown, bullet symbols, "
        "or visual-only references such as 'as shown below'. Never claim certainty when the image is unclear. "
        "Do not claim that a route is safe, that an object is safe to touch or consume, or that a person is a specific individual. "
        "Do not invent details. State uncertainty clearly. Do not provide medical diagnosis. "
        f"{PROMPTS[payload.mode]} {DETAIL[payload.detail]} "
        + (f"The user's follow-up question is: {payload.question}. Answer it using only what can reasonably be seen in this image." if request.question else "")
    )

    try:
        response = client.models.generate_content(
            model=MODEL,
            contents=[
                prompt,
                types.Part.from_bytes(data=image_bytes, mime_type="image/jpeg"),
            ],
            config=types.GenerateContentConfig(
                temperature=0.2,
                max_output_tokens=500,
            ),
        )
        description = (response.text or "").strip()
        if not description:
            raise HTTPException(status_code=502, detail="SabiSee could not produce a description. Please try another image.")
        return {"description": description, "mode": request.mode, "model": MODEL}
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=502, detail="The visual assistant is temporarily unavailable. Please try again.")
