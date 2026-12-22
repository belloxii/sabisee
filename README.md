# SabiSee

**SabiSee is an AI-powered visual assistant that turns a smartphone camera into eyes for people who are blind or visually impaired.**

SabiSee helps blind and visually impaired people access visual information through spoken descriptions. This repository contains a mobile-first React web application and Netlify serverless functions that securely connect to Gemini multimodal AI. The frontend and API deploy together from one repository to one Netlify site.

## Web MVP

- Mobile-first responsive web interface
- Browser camera access with rear-camera preference on phones
- Voice-first welcome and camera guidance
- Tap-anywhere interaction: first tap opens the camera; every next tap captures a view
- Automatic spoken scene descriptions, followed by a spoken prompt to capture again
- High-contrast, minimal interface with keyboard activation and screen-reader announcements
- Gemini-powered scene descriptions, object identification, text reading, people descriptions, and image-based follow-up questions
- Gemini API key stays in Netlify's server-side environment; it is never bundled into the browser

## Architecture

- **Frontend:** React 18 and Vite
- **Serverless API:** Netlify Functions (Node.js)
- **Vision model:** Gemini 3.5 Flash-Lite by default; configurable with `GEMINI_MODEL`
- **API route:** `POST /api/describe` is rewritten to the `describe` Netlify Function
- **Health route:** `GET /health` is rewritten to the `health` Netlify Function
- **Deployment:** One GitHub repository, one Netlify site, one origin. No FastAPI service or separate backend hosting is required.

## Deploy to Netlify

1. Push this repository's `main` branch to GitHub.
2. In Netlify, choose **Add new site → Import an existing project** and connect `belloxii/sabisee`.
3. Use these build settings (Netlify can also read them from `netlify.toml`):
   - Build command: `npm run build`
   - Publish directory: `dist`
   - Functions directory: `netlify/functions`
4. In **Site configuration → Environment variables**, add:
   - `GEMINI_API_KEY` — required; your Google AI Studio Gemini API key.
   - `GEMINI_MODEL` — optional; defaults to `gemini-3.5-flash-lite`.
5. Trigger a new deploy. Open the deployed site over HTTPS and allow camera access.

Do not create a `VITE_GEMINI_API_KEY` variable. Never put the Gemini key in frontend code or any variable prefixed with `VITE_`.

## Local development

Install dependencies:

```bash
npm install
```

For the complete local experience, including Netlify Functions and the `/api/describe` rewrite, run the Netlify development server:

```bash
npx netlify-cli dev
```

Open the local URL printed by Netlify CLI (normally http://localhost:8888). Set `GEMINI_API_KEY` in a local `.env` file in the repository root before starting the server. Do not commit that file. The frontend-only Vite server (`npm run dev`) does not emulate Netlify Functions, so AI requests need `netlify dev`.

Build the static frontend:

```bash
npm run build
```

## API contract

The frontend sends a JSON POST request to `/api/describe`:

```json
{
  "image_base64": "BASE64_IMAGE_DATA",
  "mode": "scene",
  "detail": "balanced",
  "question": ""
}
```

Supported modes: `scene`, `objects`, `read`, and `people`. Supported detail levels: `brief`, `balanced`, and `detailed`.

A successful response contains:

```json
{
  "description": "A spoken description of the image.",
  "mode": "scene",
  "model": "gemini-3.5-flash-lite"
}
```

The API validates the request, limits image payload size, calls Gemini from the server-side function, and returns actionable, sanitized error messages. Detailed provider diagnostics are written to Netlify Function logs without logging API keys or image content.

## Camera and microphone permissions

Camera access requires HTTPS in deployed environments (localhost is allowed for development). On a phone, open the deployed HTTPS site and allow camera access. The app requests the rear-facing camera when available.

Voice input uses the browser Speech Recognition API, which is not supported consistently across browsers. Chrome on Android is a practical first test target. Text-to-speech uses the browser Speech Synthesis API.

## Accessibility and safety

- Keep the core flow voice-first and operable with a tap anywhere; Enter and Space also activate it.
- Use screen-reader labels, live announcements, and visible keyboard focus.
- Use large, high-contrast text and simple spoken prompts.
- Describe people only through visible, non-sensitive details. Do not infer identity or sensitive attributes.
- Never represent the app as a replacement for a cane, guide dog, orientation and mobility training, or trusted assistance. AI descriptions can be incomplete or wrong.

## Production considerations

This is an initial MVP, not a fully production-hardened assistive product. Before broad public use, test on real devices and with blind and low-vision users; add stronger abuse protection, quotas and monitoring; establish privacy and image-retention controls; and validate all accessibility flows with screen readers. Browser speech recognition availability and accuracy vary by device and language. Netlify Function execution and request-size limits also apply.

## Repository

https://github.com/belloxii/sabisee
