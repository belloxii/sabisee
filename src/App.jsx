import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera, CameraOff, Eye, ScanSearch, FileText, Users, Volume2, VolumeX,
  Mic, MicOff, RefreshCw, Square, Type, ChevronDown, AlertCircle, Sparkles,
  LoaderCircle, ShieldCheck, Settings2
} from "lucide-react";

const API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const ACTIONS = [
  { mode: "scene", label: "Describe scene", hint: "Understand what's around you", icon: Eye, primary: true },
  { mode: "objects", label: "Find an object", hint: "Identify something nearby", icon: ScanSearch },
  { mode: "read", label: "Read text", hint: "Signs, books and documents", icon: FileText },
  { mode: "people", label: "Describe people", hint: "Visible details only", icon: Users }
];

export default function App() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const recognitionRef = useRef(null);
  const latestImageRef = useRef(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [hasCaptured, setHasCaptured] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [result, setResult] = useState("Welcome to SabiSee. Start your camera, then choose what you would like me to describe.");
  const [detail, setDetail] = useState("balanced");
  const [fontScale, setFontScale] = useState(1);
  const [lastMode, setLastMode] = useState("scene");
  const [apiStatus, setApiStatus] = useState("checking");

  useEffect(() => {
    if (!API_URL) { setApiStatus("missing"); return; }
    fetch(`${API_URL}/health`).then(r => r.ok ? r.json() : Promise.reject())
      .then(data => setApiStatus(data.ai_configured ? "ready" : "unconfigured"))
      .catch(() => setApiStatus("offline"));
  }, []);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    window.speechSynthesis?.cancel();
    recognitionRef.current?.stop();
  }, []);

  const announce = useCallback((message, shouldSpeak = true) => {
    setResult(message);
    if (shouldSpeak && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(message);
      utterance.lang = "en-NG";
      utterance.rate = 0.9;
      utterance.onstart = () => setSpeaking(true);
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utterance);
    }
  }, []);

  const startCamera = async () => {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access is not supported here. Open SabiSee in a modern browser using HTTPS.");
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
      setCameraOn(true);
      announce("Camera is ready. Point it at something and choose an action.");
    } catch (error) {
      const message = error.name === "NotAllowedError"
        ? "Camera permission was denied. Allow camera access in your browser settings and try again."
        : error.name === "NotFoundError"
          ? "No camera was found on this device."
          : "I couldn't start the camera. Please check your browser permissions and try again.";
      setCameraError(message);
      announce(message, false);
    }
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
    announce("Camera stopped.");
  };

  const captureImage = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) throw new Error("The camera is not ready yet. Please wait and try again.");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
    return dataUrl.split(",")[1];
  };

  const askWithImage = async (question) => {
    if (!API_URL || !latestImageRef.current) {
      announce("First connect the AI service and capture an image.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(`${API_URL}/api/describe`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image_base64: latestImageRef.current, mode: lastMode, detail, question })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "I couldn't answer that question.");
      announce(data.description || "I don't have enough information to answer that.");
    } catch (error) { announce(error.message || "The AI service is unavailable."); }
    finally { setBusy(false); }
  };

  const analyze = async (mode) => {
    if (!cameraOn) { announce("Please start the camera first."); return; }
    if (!API_URL) { announce("The camera is ready, but the AI service is not connected. Add the VITE_API_URL setting."); return; }
    setBusy(true);
    setLastMode(mode);
    window.speechSynthesis?.cancel();
    try {
      const image = captureImage();
      latestImageRef.current = image;
      setHasCaptured(true);
      const response = await fetch(`${API_URL}/api/describe`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image_base64: image, mode, detail })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "The AI service could not process this image.");
      announce(data.description || "I couldn't identify enough detail. Try pointing your camera more directly.");
    } catch (error) { announce(error.message || "Something went wrong. Please try again."); }
    finally { setBusy(false); }
  };

  const startListening = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      announce("Voice input is not supported by this browser. You can type a question instead.");
      return;
    }
    if (!latestImageRef.current) {
      announce("Take a picture first by choosing one of the camera actions, then ask your question.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = "en-NG";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = () => { setListening(false); announce("I couldn't hear that clearly. Please try again."); };
    recognition.onresult = event => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) askWithImage(transcript);
    };
    recognitionRef.current = recognition;
    try { recognition.start(); } catch { announce("Voice input could not start. Please try again."); }
  };

  const stopAll = () => {
    window.speechSynthesis?.cancel();
    recognitionRef.current?.stop();
    setListening(false);
    setSpeaking(false);
  };

  const [question, setQuestion] = useState("");
  const submitQuestion = event => {
    event.preventDefault();
    const value = question.trim();
    if (value) { setQuestion(""); askWithImage(value); }
  };

  const apiLabel = {
    checking: "Checking AI service…", ready: "AI service connected",
    unconfigured: "AI key not configured", offline: "AI service unreachable",
    missing: "AI service URL missing"
  }[apiStatus];

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="SabiSee home">SabiSee<span>.</span></a>
        <div className="topbar-right">
          <span className={`service-status ${apiStatus}`}><i />{apiLabel}</span>
          <button className="icon-button" onClick={() => setFontScale(v => v >= 1.35 ? 1 : Math.min(1.35, v + 0.1))} aria-label="Increase text size" title="Increase text size"><Type size={20}/><b>A+</b></button>
        </div>
      </header>

      <section className="intro">
        <div className="eyebrow"><Sparkles size={14}/> YOUR WORLD, MADE AUDIBLE</div>
        <h1>See the world<br/><em>through sound.</em></h1>
        <p>SabiSee turns your smartphone camera into a helpful visual assistant. Point, ask, and hear what matters.</p>
      </section>

      <section className="workspace" aria-label="Visual assistant">
        <div className="camera-panel">
          <div className="camera-topline">
            <span><span className={cameraOn ? "live-dot" : "idle-dot"}/>{cameraOn ? "CAMERA ACTIVE" : "CAMERA OFF"}</span>
            {cameraOn && <button className="camera-stop" onClick={stopCamera}><CameraOff size={15}/> Stop camera</button>}
          </div>
          <div className="camera-view">
            <video ref={videoRef} autoPlay muted playsInline aria-label="Live camera preview" />
            {!cameraOn && <div className="camera-placeholder"><div className="camera-icon"><Camera size={34}/></div><strong>Your camera view will appear here</strong><span>Camera access starts only when you choose.</span><button className="start-camera" onClick={startCamera}><Camera size={18}/> Start camera</button></div>}
            {cameraOn && <div className="viewfinder" aria-hidden="true"><i/><i/><i/><i/></div>}
            {busy && <div className="camera-busy"><LoaderCircle className="spin" size={30}/><span>Understanding your image…</span></div>}
          </div>
          {cameraError && <p className="camera-error" role="alert"><AlertCircle size={16}/>{cameraError}</p>}
          <p className="camera-caption">For best results, hold the camera steady and point it towards the subject.</p>
          <canvas ref={canvasRef} className="hidden" />
        </div>

        <div className="actions-panel">
          <div className="section-heading"><div><span className="eyebrow">YOUR ASSISTANT</span><h2>What can I help with?</h2></div><span className="step-number">01 / 04</span></div>
          <div className="action-grid">
            {ACTIONS.map(({mode,label,hint,icon:Icon,primary}) => (
              <button key={mode} className={`action-card ${primary ? "primary" : ""}`} onClick={() => analyze(mode)} disabled={busy || !cameraOn} aria-label={`${label}. ${hint}`}>
                <span className="action-icon"><Icon size={23}/></span><strong>{label}</strong><small>{hint}</small>
              </button>
            ))}
          </div>
          <div className="detail-setting"><span><Settings2 size={16}/> Description detail</span><div role="group" aria-label="Description detail">
            {["brief","balanced","detailed"].map(value => <button key={value} className={detail===value?"selected":""} onClick={() => setDetail(value)} aria-pressed={detail===value}>{value[0].toUpperCase()+value.slice(1)}</button>)}
          </div></div>
          <div className="voice-card">
            <div className="voice-heading"><div className="voice-icon"><Mic size={18}/></div><div><strong>Ask a follow-up</strong><span>Ask about the image you just captured.</span></div></div>
            <div className="voice-actions"><button onClick={startListening} disabled={busy || listening || !hasCaptured} className="listen-button"><Mic size={17}/>{listening ? "Listening…" : "Ask by voice"}</button><form onSubmit={submitQuestion}><input value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Or type a question…" aria-label="Type a follow-up question"/><button type="submit" disabled={!question.trim() || busy} aria-label="Send question">Ask</button></form></div>
            <p className="voice-note">Voice input availability depends on your browser. Chrome on Android is recommended for testing.</p>
          </div>
        </div>
      </section>

      <section className="response-section" aria-live="polite" aria-atomic="true">
        <div className="response-top"><div className="response-title"><span><Volume2 size={19}/></span><div><span className="eyebrow">YOUR AUDIO DESCRIPTION</span><h2>SabiSee says</h2></div></div><span className={busy?"working":"ready"}>{busy ? "WORKING" : "READY"}</span></div>
        <p className="response-text" style={{fontSize:`${1.08*fontScale}rem`}}>{result}</p>
        <div className="response-controls">
          <button onClick={() => announce(result)}><RefreshCw size={16}/> Repeat</button>
          <button onClick={stopAll}><Square size={15}/> Stop audio</button>
          <button onClick={() => { if (speaking) stopAll(); else announce(result); }}><VolumeX size={16}/> Mute</button>
        </div>
      </section>

      <section className="trust-note"><ShieldCheck size={20}/><p><strong>Your independence matters.</strong> SabiSee is an awareness aid, not a mobility or safety device. AI descriptions can be incomplete or wrong. Continue using your usual mobility aids and trusted guidance.</p></section>
      <footer><span>Sabisee<span className="footer-dot">.</span></span><span>Built for a world everyone can experience.</span></footer>
    </main>
  );
}