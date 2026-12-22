import { useCallback, useEffect, useRef, useState } from "react";

const GREETING = "Welcome to SabiSee.";
const INTRODUCTION = "I am your visual assistant. I can help you understand your surroundings, identify objects, and read text using your camera. You can tap anywhere or speak to ask me to scan something. After a scan, you can ask follow-up questions about what I described without taking another picture. While I am speaking, double tap anywhere to interrupt me.";
const START_QUESTION = "Do you want to start SabiSee now? Say yes, or tap anywhere to begin.";
const CAMERA_READY = "Your camera is open. Point it at something and say scan, or tap anywhere to capture it. After I describe it, you can ask me follow-up questions without taking another picture. Say scan or tap anywhere to look at something new. Double tap while I am speaking to interrupt me.";
const NEXT_CAPTURE = "You can ask me questions about what I just described, or tap anywhere or say scan to look at something new. Double tap while I am speaking to interrupt me.";
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

export default function App() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const recognitionRef = useRef(null);
  const utteranceRef = useRef(null);
  const audioContextRef = useRef(null);
  const listeningWantedRef = useRef(false);
  const instructionSpeakingRef = useRef(false);
  const busyRef = useRef(false);
  const stageRef = useRef("welcome");
  const lastImageRef = useRef("");
  const lastDescriptionRef = useRef("");
  const greetingSpokenRef = useRef(false);
  const [stage, setStage] = useState("welcome");
  const [message, setMessage] = useState(GREETING);
  const [cameraError, setCameraError] = useState("");
  const [voiceAvailable, setVoiceAvailable] = useState(Boolean(SpeechRecognition));
  const [listening, setListening] = useState(false);
  const [capturedImage, setCapturedImage] = useState("");
  const lastTapAtRef = useRef(0);

  const setCurrentStage = useCallback((next) => {
    stageRef.current = next;
    setStage(next);
  }, []);

  const startListening = useCallback(() => {
    const recognition = recognitionRef.current;
    if (!recognition || listeningWantedRef.current || instructionSpeakingRef.current) return;
    listeningWantedRef.current = true;
    try {
      recognition.start();
    } catch {
      // The browser may already be starting the recognition service.
    }
  }, []);

  const playReadyBeep = useCallback(() => {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      const audioContext = audioContextRef.current || new AudioContextClass();
      audioContextRef.current = audioContext;
      if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
      const now = audioContext.currentTime;
      const gain = audioContext.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.35, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
      gain.connect(audioContext.destination);
      const oscillator = audioContext.createOscillator();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(880, now);
      oscillator.frequency.setValueAtTime(1175, now + 0.095);
      oscillator.connect(gain);
      oscillator.start(now);
      oscillator.stop(now + 0.2);
    } catch {
      // Audio cues are optional; voice and tap interaction remain available.
    }
  }, []);

  const stopListening = useCallback(() => {
    listeningWantedRef.current = false;
    setListening(false);
    try { recognitionRef.current?.stop(); } catch { /* already stopped */ }
  }, []);

  const speak = useCallback((text, onEnd) => {
    const spokenText = text.replace(/SabiSee/gi, "sir bee see");
    const isScanResponse = stageRef.current === "narrating";
    instructionSpeakingRef.current = !isScanResponse;
    setMessage(text);
    // Pause recognition while SabiSee speaks so it does not interpret its own voice as a command.
    try { recognitionRef.current?.stop(); } catch { /* already stopped */ }
    if (!("speechSynthesis" in window)) {
      instructionSpeakingRef.current = false;
      onEnd?.();
      if (!onEnd && listeningWantedRef.current) startListening();
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.lang = "en-NG";
    utterance.rate = 1.06;
    utterance.pitch = 1;
    utteranceRef.current = utterance;
    const finish = () => {
      if (utteranceRef.current !== utterance) return;
      utteranceRef.current = null;
      instructionSpeakingRef.current = false;
      onEnd?.();
      if (!onEnd && listeningWantedRef.current) startListening();
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    window.speechSynthesis.speak(utterance);
  }, [startListening]);

  const announceReady = useCallback(() => {
    speak(NEXT_CAPTURE, () => {
      playReadyBeep();
      startListening();
    });
  }, [playReadyBeep, speak, startListening]);

  const startCamera = useCallback(async () => {
    if (streamRef.current) {
      setCurrentStage("ready");
      speak(CAMERA_READY, () => {
        playReadyBeep();
        startListening();
      });
      return;
    }
    setCurrentStage("starting");
    setCameraError("");
    setMessage("Opening your camera. Please allow camera access if your browser asks.");
    if (!navigator.mediaDevices?.getUserMedia) {
      const text = "Camera access is unavailable. Please use a modern browser and a secure connection.";
      setCameraError(text);
      setCurrentStage("error");
      speak(text);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCurrentStage("ready");
      speak(CAMERA_READY, () => {
        playReadyBeep();
        startListening();
      });
    } catch (error) {
      const text = error?.name === "NotAllowedError"
        ? "Camera permission was not allowed. Please enable camera access in your browser settings and try again."
        : error?.name === "NotFoundError"
          ? "I couldn't find a camera on this device."
          : "I couldn't open the camera. Please check your camera permission and try again.";
      setCameraError(text);
      setCurrentStage("error");
      speak(text);
    }
  }, [playReadyBeep, setCurrentStage, speak, startListening]);

  const askToStart = useCallback(() => {
    setCurrentStage("confirm");
    speak(START_QUESTION, () => {
      playReadyBeep();
      startListening();
    });
  }, [playReadyBeep, setCurrentStage, speak, startListening]);

  const startScanning = useCallback(() => {
    startListening();
    startCamera();
  }, [startCamera, startListening]);

  const captureAndDescribe = useCallback(async (mode = "scene", question = "", useLastScan = false) => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (busyRef.current) return;
    if (!video || !canvas || !video.videoWidth) {
      speak("The camera is still getting ready. Please wait a moment and try again.");
      return;
    }
    busyRef.current = true;
    stopListening();
    setCurrentStage("analyzing");
    setMessage("Looking at the image and preparing your answer.");
    try {
      let image = useLastScan ? lastImageRef.current : "";
      if (!image) {
        // New scans use the current camera view. Follow-up questions reuse the
        // image from the previous scan so the conversation stays grounded.
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const context = canvas.getContext("2d");
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const capturedDataUrl = canvas.toDataURL("image/jpeg", 0.82);
        image = capturedDataUrl.split(",")[1];
        lastImageRef.current = image;
        setCapturedImage(capturedDataUrl);
      }
      const response = await fetch("/.netlify/functions/describe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image_base64: image, mode, detail: "balanced", question, previous_description: useLastScan ? lastDescriptionRef.current : "" })
      });
      const responseText = await response.text();
      let data;
      try {
        data = JSON.parse(responseText);
      } catch {
        const isHtml = /^\s*<!doctype html|^\s*<html/i.test(responseText);
        if (isHtml) {
          throw new Error(
            `SabiSee's API returned a webpage instead of data (HTTP ${response.status}). The Netlify describe function is not being reached. Please check that the latest Netlify deployment includes the describe function.`
          );
        }
        throw new Error(`The server returned an unreadable response (HTTP ${response.status}). Please try again.`);
      }
      if (!response.ok) throw new Error(data.detail || "I couldn't understand that image. Please try again.");
      const description = data.description || "I couldn't identify enough detail in that picture. Please point your camera more directly.";
      lastDescriptionRef.current = description;
      setCurrentStage("narrating");
      speak(description, () => {
        setCapturedImage("");
        setCurrentStage("ready");
        announceReady();
      });
    } catch (error) {
      setCapturedImage("");
      setCurrentStage("ready");
      speak(error?.message || "Something went wrong. Please try again.", announceReady);
    } finally {
      busyRef.current = false;
    }
  }, [announceReady, setCurrentStage, speak, stopListening]);

  const handleVoiceCommand = useCallback((transcript) => {
    if (instructionSpeakingRef.current) return;
    const command = transcript.toLowerCase().trim();
    if (!command) return;
    if (/^(stop listening|stop voice|go quiet|mute)$/i.test(command)) {
      stopListening();
      speak("Voice listening is paused. Tap anywhere when you want me to listen again.");
      return;
    }
    if (/^(start listening|listen to me|wake up|hello sabi ?see|hello sir bee see)$/i.test(command)) {
      startListening();
      speak("I'm listening.");
      return;
    }
    if (/\b(repeat|say that again|repeat that)\b/.test(command)) {
      if (lastDescriptionRef.current) speak(lastDescriptionRef.current);
      else speak("I haven't described anything yet. Say describe this.");
      return;
    }
    if (stageRef.current === "welcome") {
      askToStart();
      return;
    }
    if (stageRef.current === "confirm") {
      if (/^(yes|yeah|yep|sure|okay|ok|start|let's go|lets go)$/i.test(command) || /\b(yes|start sabi ?see|start sir bee see|let me start)\b/i.test(command)) {
        startScanning();
      } else if (/^(no|not now|cancel)$/i.test(command)) {
        speak("Okay. I'll wait. Say yes or tap anywhere whenever you're ready.");
      }
      return;
    }
    if (stageRef.current === "error") {
      startScanning();
      return;
    }
    if (stageRef.current !== "ready" || busyRef.current) return;

    // Explicit requests to scan/capture again always use a fresh frame.
    const requestsNewScan = /\b(scan|capture|take (another )?picture|describe this|read this|identify this|look at (this|that)|new picture|new scan)\b/.test(command);
    if (lastImageRef.current && !requestsNewScan) {
      // Once a scan exists, ordinary questions are treated as follow-ups
      // about that same image and the assistant's previous description.
      captureAndDescribe("scene", transcript, true);
      return;
    }

    const mode = /\b(read|what is written|what does it say|text on|read the|book|page|label|sign|document)\b/.test(command)
      ? "read"
      : /\b(people|person|who is|what are they wearing|describe the person)\b/.test(command)
        ? "people"
        : /\b(find|identify|which object|what object|model|brand|make of|how much|price|cost|what is this)\b/.test(command)
          ? "objects"
          : "scene";
    captureAndDescribe(mode, transcript);
  }, [askToStart, captureAndDescribe, speak, startCamera, startListening, startScanning, stopListening]);

  useEffect(() => {
    if (!SpeechRecognition) {
      setVoiceAvailable(false);
      return undefined;
    }
    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = "en-NG";
    recognition.maxAlternatives = 1;
    recognition.onstart = () => setListening(true);
    recognition.onresult = (event) => {
      const result = event.results[event.results.length - 1];
      if (result?.isFinal && !instructionSpeakingRef.current) handleVoiceCommand(result[0].transcript);
    };
    recognition.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        listeningWantedRef.current = false;
        setListening(false);
        setVoiceAvailable(false);
        setMessage("Microphone access is blocked. You can still tap anywhere to use SabiSee.");
      }
    };
    recognition.onend = () => {
      setListening(false);
      // Browsers stop continuous recognition periodically; restart while the app is active.
      if (listeningWantedRef.current && !instructionSpeakingRef.current && document.visibilityState === "visible") {
        window.setTimeout(() => {
          if (listeningWantedRef.current && !instructionSpeakingRef.current && document.visibilityState === "visible") {
            try { recognition.start(); } catch { /* browser is still transitioning */ }
          }
        }, 350);
      }
    };
    recognitionRef.current = recognition;
    const onVisibility = () => {
      if (document.visibilityState === "visible" && listeningWantedRef.current) startListening();
      else if (document.visibilityState !== "visible") {
        try { recognition.stop(); } catch { /* already stopped */ }
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      listeningWantedRef.current = false;
      document.removeEventListener("visibilitychange", onVisibility);
      try { recognition.stop(); } catch { /* already stopped */ }
      recognitionRef.current = null;
    };
  }, [handleVoiceCommand, startListening]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      speak(GREETING, () => {
        greetingSpokenRef.current = true;
        speak(INTRODUCTION, askToStart);
      });
    }, 350);
    return () => {
      window.clearTimeout(timer);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      window.speechSynthesis?.cancel();
      audioContextRef.current?.close?.().catch?.(() => {});
    };
  }, [askToStart, speak]);

  const handleTap = useCallback(() => {
    const now = Date.now();
    const isDoubleTap = now - lastTapAtRef.current < 420;
    lastTapAtRef.current = now;
    const current = stageRef.current;
    if (instructionSpeakingRef.current) return;
    if (current === "narrating" && isDoubleTap) {
      window.speechSynthesis?.cancel();
      utteranceRef.current = null;
      setCapturedImage("");
      setCurrentStage("ready");
      speak("Okay, I stopped speaking. You can ask a question about the last scan, or tap once or say scan to look at something new.", () => {
        playReadyBeep();
        startListening();
      });
      return;
    }
    if (current === "welcome") {
      // If launch speech was blocked, the first gesture unlocks the welcome
      // and spoken confirmation. It does not skip the confirmation step.
      speak(GREETING, () => {
        greetingSpokenRef.current = true;
        speak(INTRODUCTION, askToStart);
      });
      return;
    }
    if (current === "confirm" || current === "error") {
      startScanning();
      return;
    }
    if (current === "ready" && !busyRef.current) {
      startListening();
      captureAndDescribe("scene");
    }
  }, [askToStart, captureAndDescribe, playReadyBeep, setCurrentStage, speak, startListening, startScanning]);

  const handleKeyDown = (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleTap();
    }
  };



  return (
    <main
      className={`experience experience--${stage}`}
      onClick={handleTap}
      onKeyDown={handleKeyDown}
      role="application"
      tabIndex={0}
      aria-label="SabiSee visual assistant. Hear the welcome, say yes or tap to open the scanner, then speak or tap to describe what the camera sees."
    >
      <video ref={videoRef} className={`live-camera ${stage === "ready" ? "live-camera--visible" : ""}`} autoPlay muted playsInline aria-hidden="true" />
      {capturedImage && <img className="captured-preview" src={capturedImage} alt="Captured camera preview, held still while SabiSee describes it" />}
      <div className="camera-shade" aria-hidden="true" />
      <div className="experience-content">
        <div className="wordmark" aria-label="SabiSee">SabiSee<span>.</span></div>
        <div className={`sound-wave ${listening ? "sound-wave--listening" : ""}`} aria-hidden="true">
          <i /><i /><i /><i /><i /><i /><i />
        </div>
        <p className="experience-status" aria-live="polite" aria-atomic="true">{message}</p>
        {stage === "analyzing" && <p className="sub-status">Please hold your camera steady.</p>}
        {stage === "starting" && <p className="sub-status">Waiting for camera permission…</p>}
        {stage === "narrating" && <p className="sub-status">I'll listen again when I'm finished speaking.</p>}
        {cameraError && <p className="error-message" role="alert">{cameraError}</p>}
        {!voiceAvailable && <p className="sub-status">Voice commands aren't supported here. You can still tap anywhere.</p>}
        <div className="tap-indicator" aria-hidden="true">
          <span className={stage === "analyzing" || stage === "starting" ? "pulse pulse--active" : "pulse"} />
          <span>{stage === "welcome" ? "WELCOME" : stage === "confirm" ? "SAY YES OR TAP TO START" : stage === "ready" ? (listening ? "LISTENING · OR TAP TO CAPTURE" : "TAP ANYWHERE TO CAPTURE") : stage === "analyzing" ? "UNDERSTANDING" : stage === "narrating" ? "SPEAKING" : stage === "starting" ? "OPENING CAMERA" : "SPEAK OR TAP TO TRY AGAIN"}</span>
        </div>
        <p className="accessibility-note">Speak naturally or tap anywhere. SabiSee is here to help you understand what you see.</p>
      </div>
      <canvas ref={canvasRef} className="hidden-canvas" />
      <span className="sr-only">{lastDescriptionRef.current}</span>
    </main>
  );
}
