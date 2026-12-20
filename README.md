# SabiSee

**Sabisee is an AI-powered visual assistant that turns a smartphone camera into eyes for people who are blind or visually impaired.**

SabiSee helps blind and visually impaired people access visual information through spoken descriptions. This repository contains a mobile-first React web application and a FastAPI backend powered by Gemini multimodal AI.

## Web MVP

- Mobile-first responsive web interface
- Browser camera access with rear-camera preference on phones
- Scene descriptions and object identification
- Reading printed text, signs, and documents
- Visible, non-sensitive descriptions of people
- Spoken AI responses with repeat and stop controls
- Voice follow-up questions about the most recently captured image (browser support varies)
- Typed follow-up questions
- Adjustable response detail and text size
- High contrast, large touch targets, keyboard focus states, and screen-reader labels
- Gemini API key kept on the backend

## Architecture

- **Frontend:** React 18, Vite, Lucide icons, browser MediaDevices and Web Speech APIs
- **AI API:** FastAPI and Google GenAI SDK
- **Vision model:** Gemini 2.5 Flash (configurable on the server)

## Run locally

### 1. Start the backend

```bash
cd backend
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
# Copy .env.example to .env and set GEMINI_API_KEY
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

### 2. Start the web frontend

In a second terminal, from the repository root:

```bash
npm install
# Copy .env.example to .env
npm run dev
```

Open the local Vite URL printed in the terminal (usually http://localhost:5173).

Set `VITE_API_URL` in the root `.env` to the backend URL. Restart Vite after changing environment variables.

## Camera and microphone permissions

Camera access requires HTTPS in deployed environments (localhost is allowed for development). On a phone, open the deployed HTTPS site and allow camera access. The app requests the rear-facing camera when available.

Voice input uses the browser Speech Recognition API, which is not supported consistently across browsers. Chrome on Android is a practical first test target. Typed follow-up questions remain available. Text-to-speech uses the browser Speech Synthesis API.

## Deployment

- Deploy the frontend to Vercel or another static hosting provider.
- Deploy the FastAPI backend to a Python-capable host.
- Set `VITE_API_URL` to the public HTTPS backend URL when building the frontend.
- Set backend `ALLOWED_ORIGINS` to the exact deployed frontend origin(s), comma-separated.
- Keep `GEMINI_API_KEY` only in the backend environment; never expose it as a frontend variable.

## Accessibility and safety

- Keep primary actions obvious and reachable.
- Use screen-reader labels, live announcements, and visible keyboard focus.
- Support larger text and strong contrast.
- Speak concise descriptions and let users interrupt or repeat them.
- Ask permission before camera access; capture only when the user chooses an action.
- Describe people only through visible, non-sensitive details. Do not infer identity or sensitive attributes.
- Never represent the app as a replacement for a cane, guide dog, orientation and mobility training, or trusted assistance. AI descriptions can be incomplete or wrong.

## Important production work still required

This is an initial MVP, not a fully production-hardened assistive product. Before public deployment, test on real devices and with blind and low-vision users; add stronger abuse protection, quotas and monitoring; establish privacy and image-retention controls; and validate all accessibility flows with screen readers. Browser speech recognition availability and accuracy vary by device and language.

## Repository

https://github.com/belloxii/sabisee
