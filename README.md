# SabiSee

**Sabisee is an AI-powered visual assistant that turns a smartphone camera into eyes for people who are blind or visually impaired.**

SabiSee helps blind and visually impaired people access visual information through spoken descriptions. This repository contains a mobile-first React web application and a FastAPI backend powered by Gemini multimodal AI. Both are built and deployed together as one web service.

## Web MVP

- Mobile-first responsive web interface
- Browser camera access with rear-camera preference on phones
- Voice-first welcome and camera guidance
- Tap-anywhere interaction: first tap opens the camera; every next tap captures a view
- Automatic spoken scene descriptions, followed by a spoken prompt to capture again
- Rear-camera preference on phones and a live camera preview
- High-contrast, minimal interface with keyboard activation and screen-reader announcements
- No menus, mode selection, or typing required for the core capture-and-narrate flow
- Gemini API key kept on the backend

## Architecture

- **Frontend:** React 18, Vite, Lucide icons, browser MediaDevices and Web Speech APIs
- **AI API:** FastAPI and Google GenAI SDK
- **Vision model:** Gemini 2.5 Flash (configurable on the server)
- **Deployment:** One Docker image, one web service, one origin. FastAPI serves the built frontend and API routes.

## Run locally

### 1. Configure the backend

From the repository root:

```bash
cd backend
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
# Copy .env.example to .env and set GEMINI_API_KEY
```

### 2. Run the backend for local development

From the `backend` directory, create `.env` from `.env.example` and add your Gemini key, then run:

```bash
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

### 3. Run the frontend for local development

In a second terminal, from the repository root:

```bash
npm install
npm run dev
```

Open http://localhost:5173. Vite proxies `/health` and `/api` to the local FastAPI server, so the frontend still uses same-origin relative API paths.

### 4. Build and run the complete application with Docker

From the repository root:

```bash
docker build -t sabisee .
docker run --rm -p 8000:8000 --env-file backend/.env sabisee
```

Open http://localhost:8000. The same origin serves the UI, `/health`, and `/api/describe`.

## Environment variables

Set these on the single deployment service:

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes | Server-side Google Gemini API key. Never expose it in frontend variables. |
| `GEMINI_MODEL` | No | Gemini model name; defaults to `gemini-2.5-flash`. |

There is no `VITE_API_URL` or `ALLOWED_ORIGINS` in the unified same-origin deployment. The frontend calls relative paths (`/health` and `/api/describe`).

## Deploy as one service

Deploy this repository as a Docker web service using the repository root as the Docker build context and the root `Dockerfile`. Configure the service to listen on the platform-provided `PORT` (the Dockerfile defaults to 8000) and add `GEMINI_API_KEY` as a secret environment variable. Add `GEMINI_MODEL` only if you want to override the default.

## Camera and microphone permissions

Camera access requires HTTPS in deployed environments (localhost is allowed for development). On a phone, open the deployed HTTPS site and allow camera access. The app requests the rear-facing camera when available.

Voice input uses the browser Speech Recognition API, which is not supported consistently across browsers. Chrome on Android is a practical first test target. Typed follow-up questions remain available. Text-to-speech uses the browser Speech Synthesis API.

## Accessibility and safety

- Keep the core flow voice-first and operable with a tap anywhere; Enter and Space also activate it.
- Use screen-reader labels, live announcements, and visible keyboard focus.
- Use large, high-contrast text and simple spoken prompts.
- Speak each description and then invite the user to tap anywhere for another capture.
- Ask permission before camera access; the first user tap starts the camera and each later tap captures an image.
- Describe people only through visible, non-sensitive details. Do not infer identity or sensitive attributes.
- Never represent the app as a replacement for a cane, guide dog, orientation and mobility training, or trusted assistance. AI descriptions can be incomplete or wrong.

## Important production work still required

This is an initial MVP, not a fully production-hardened assistive product. Before public deployment, test on real devices and with blind and low-vision users; add stronger abuse protection, quotas and monitoring; establish privacy and image-retention controls; and validate all accessibility flows with screen readers. Browser speech recognition availability and accuracy vary by device and language.

## Repository

https://github.com/belloxii/sabisee
