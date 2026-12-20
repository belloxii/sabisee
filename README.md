# SabiSee

**An AI-powered visual assistant that turns a smartphone camera into eyes for people who are blind or visually impaired.**

SabiSee helps people access visual information through spoken descriptions. This repository contains an Expo React Native mobile app and a FastAPI backend powered by Gemini multimodal AI.

## Current MVP

- Camera preview and explicit tap-to-capture workflow
- Scene descriptions
- Object identification
- Reading printed text, signs, and documents
- Visible, non-sensitive descriptions of people
- Spoken AI responses with repeat and stop controls
- Voice follow-up questions about the most recently captured image
- Adjustable response detail
- High-contrast interface, large touch targets, accessible labels, and screen-reader announcements
- Gemini API key kept on the backend

## Architecture

- **Mobile:** React Native, Expo, Expo Camera, Expo Speech, Expo Speech Recognition
- **AI API:** FastAPI and Google GenAI SDK
- **Vision model:** Gemini 2.5 Flash (configurable on the server)

## Run the backend

1. Create a virtual environment and install dependencies:

   ```bash
   cd backend
   python -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```

2. Copy `.env.example` to `.env` and add your Gemini API key:

   ```bash
   cp .env.example .env
   ```

3. Start the API:

   ```bash
   uvicorn main:app --reload --host 0.0.0.0 --port 8000
   ```

4. Check `http://localhost:8000/health` and API docs at `http://localhost:8000/docs`.

## Run the mobile app

From the repository root:

```bash
npm install
cp .env.example .env
```

Set `EXPO_PUBLIC_API_URL` in the root `.env` to the reachable backend URL. A physical phone cannot use its own `localhost` to reach a development computer; use your computer's LAN IP or a deployed HTTPS API URL.

Then run:

```bash
npx expo start
```

The speech-recognition package uses native functionality. For a device build, create an Expo development build with EAS; Expo Go may not include this native module.

## Accessibility principles

- Keep the primary actions obvious and reachable.
- Use screen-reader labels and state announcements.
- Support large text and strong contrast.
- Speak concise descriptions and allow users to interrupt or repeat them.
- Ask permission before using camera or microphone.
- Do not identify a person by identity or infer sensitive attributes.
- Never represent the app as a replacement for a cane, guide dog, orientation and mobility training, or trusted assistance. AI descriptions can be incomplete or wrong.

## Important production work still required

This is an initial runnable MVP foundation, not yet a fully production-hardened assistive product. Before public deployment, add user authentication or abuse protection, API rate limits and quotas, secure transport (HTTPS), monitoring, privacy/retention controls, device testing with blind and low-vision users, robust offline/error states, and accessibility testing with TalkBack and VoiceOver. Validate the Expo dependency versions and build on real Android and iOS devices.

## Repository

https://github.com/belloxii/sabisee
