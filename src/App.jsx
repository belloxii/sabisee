import { useCallback, useEffect, useRef, useState } from "react";

const GREETING = "Welcome to SabiSee. Click anywhere to start.";
const CAMERA_READY = "Your camera is open. Point it at any object and tap anywhere on the screen.";
const NEXT_CAPTURE = "Tap anywhere to capture another thing.";

export default function App() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const utteranceRef = useRef(null);
  const greetingActiveRef = useRef(false);
  const pendingSpeechRef = useRef("");
  const busyRef = useRef(false);
  const stageRef = useRef("welcome");
  const [stage, setStage] = useState("welcome");
  const [message, setMessage] = useState(GREETING);
  const [cameraError, setCameraError] = useState("");
  const [lastDescription, setLastDescription] = useState("");

  const setCurrentStage = useCallback((next) => {
    stageRef.current = next;
    setStage(next);
  }, []);

  const speak = useCallback((text, onEnd) => {
    setMessage(text);
    if (!("speechSynthesis" in window)) {
      onEnd?.();
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-NG";
    utterance.rate = 0.92;
    utterance.pitch = 1;
    utteranceRef.current = utterance;
    utterance.onend = () => {
      if (utteranceRef.current === utterance) utteranceRef.current = null;
      onEnd?.();
    };
    utterance.onerror = () => {
      if (utteranceRef.current === utterance) utteranceRef.current = null;
      onEnd?.();
    };
    window.speechSynthesis.speak(utterance);
  }, []);

  useEffect(() => {
    // Attempt the greeting on arrival. Browsers may block autoplay until the
    // first user gesture; the first tap will still start the camera and speak.
    const timer = window.setTimeout(() => speak(GREETING), 350);
    return () => {
      window.clearTimeout(timer);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      window.speechSynthesis?.cancel();
    };
  }, [speak]);

  const startCamera = useCallback(async (afterGreeting = false) => {
    setCurrentStage("starting");
    setCameraError("");
    setMessage("Opening your camera. Please allow camera access if your browser asks.");
    if (!navigator.mediaDevices?.getUserMedia) {
      const text = "Camera access is not available in this browser. Please open SabiSee using a modern browser and a secure connection.";
      setCameraError(text);
      setCurrentStage("error");
      if (afterGreeting) {
        pendingSpeechRef.current = text;
        if (!greetingActiveRef.current) { pendingSpeechRef.current = ""; speak(text); }
      } else speak(text);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        }
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCurrentStage("ready");
      if (afterGreeting) {
        pendingSpeechRef.current = CAMERA_READY;
        if (!greetingActiveRef.current) { pendingSpeechRef.current = ""; speak(CAMERA_READY); }
      } else speak(CAMERA_READY);
    } catch (error) {
      const text = error?.name === "NotAllowedError"
        ? "Camera permission was not allowed. Please enable camera access for SabiSee in your browser settings, then tap anywhere to try again."
        : error?.name === "NotFoundError"
          ? "I couldn't find a camera on this device."
          : "I couldn't open the camera. Please check your camera permission and try again.";
      setCameraError(text);
      setCurrentStage("error");
      if (afterGreeting) {
        pendingSpeechRef.current = text;
        if (!greetingActiveRef.current) { pendingSpeechRef.current = ""; speak(text); }
      } else speak(text);
    }
  }, [setCurrentStage, speak]);

  const captureAndDescribe = useCallback(async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) {
      speak("The camera is still getting ready. Please wait a moment, then tap anywhere again.");
      return;
    }

    busyRef.current = true;
    setCurrentStage("analyzing");
    setMessage("Taking a picture and understanding what is in front of you.");
    try {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext("2d");
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = canvas.toDataURL("image/jpeg", 0.82).split(",")[1];

      const response = await fetch("/api/describe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image_base64: image, mode: "scene", detail: "balanced" })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "I couldn't understand that image. Please try again.");
      const description = data.description || "I couldn't identify enough detail in that picture. Try pointing your camera more directly.";
      setLastDescription(description);
      setCurrentStage("narrating");
      speak(description, () => {
        setCurrentStage("ready");
        speak(NEXT_CAPTURE);
      });
    } catch (error) {
      setCurrentStage("ready");
      speak(error?.message || "Something went wrong while understanding the picture. Tap anywhere to try again.", () => speak(NEXT_CAPTURE));
    } finally {
      busyRef.current = false;
    }
  }, [setCurrentStage, speak]);

  const handleTap = useCallback(() => {
    const current = stageRef.current;
    if (current === "welcome") {
      greetingActiveRef.current = true;
      pendingSpeechRef.current = "";
      speak(GREETING, () => {
        greetingActiveRef.current = false;
        const pending = pendingSpeechRef.current;
        pendingSpeechRef.current = "";
        if (pending) speak(pending);
      });
      startCamera(true);
      return;
    }
    if (current === "error") {
      startCamera();
      return;
    }
    if (current === "ready" && !busyRef.current) {
      captureAndDescribe();
    }
  }, [captureAndDescribe, startCamera]);

  const handleKeyDown = (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleTap();
    }
  };

  const isCameraActive = ["ready", "analyzing", "narrating"].includes(stage);

  return (
    <main
      className={`experience experience--${stage}`}
      onClick={handleTap}
      onKeyDown={handleKeyDown}
      role="application"
      tabIndex={0}
      aria-label="SabiSee visual assistant. Tap anywhere to start the camera, then tap anywhere to capture and hear a description."
    >
      <video
        ref={videoRef}
        className={`live-camera ${isCameraActive ? "live-camera--visible" : ""}`}
        autoPlay
        muted
        playsInline
        aria-hidden="true"
      />
      <div className="camera-shade" aria-hidden="true" />
      <div className="experience-content">
        <div className="wordmark" aria-label="SabiSee">SabiSee<span>.</span></div>
        <div className="sound-wave" aria-hidden="true">
          <i /><i /><i /><i /><i /><i /><i />
        </div>
        <p className="experience-status" aria-live="polite" aria-atomic="true">{message}</p>
        {stage === "analyzing" && <p className="sub-status">Please hold your camera steady.</p>}
        {stage === "starting" && <p className="sub-status">Waiting for camera permission…</p>}
        {stage === "narrating" && <p className="sub-status">Listening to your surroundings with you.</p>}
        {cameraError && <p className="error-message" role="alert">{cameraError}</p>}
        <div className="tap-indicator" aria-hidden="true">
          <span className={stage === "analyzing" || stage === "starting" ? "pulse pulse--active" : "pulse"} />
          <span>{stage === "welcome" ? "TAP TO BEGIN" : stage === "ready" ? "TAP ANYWHERE TO CAPTURE" : stage === "analyzing" ? "UNDERSTANDING" : stage === "narrating" ? "SPEAKING" : stage === "starting" ? "OPENING CAMERA" : "TAP TO TRY AGAIN"}</span>
        </div>
        <p className="accessibility-note">A simple camera experience, made to be heard.</p>
      </div>
      <canvas ref={canvasRef} className="hidden-canvas" />
      <span className="sr-only">{lastDescription}</span>
    </main>
  );
}
