import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text,
  View, useWindowDimensions
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import * as Speech from "expo-speech";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from "expo-speech-recognition";

const API_URL = process.env.EXPO_PUBLIC_API_URL || "";
const COLORS = {
  bg: "#0B1220", panel: "#151F30", panel2: "#1B2940",
  text: "#F7FAFF", muted: "#B7C4D8", accent: "#FFD166",
  cyan: "#75E0D1", danger: "#FF8585", border: "#34445D"
};

export default function App() {
  const cameraRef = useRef(null);
  const latestImage = useRef(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraReady, setCameraReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [result, setResult] = useState("Welcome to SabiSee. Tap the large Describe button to hear what your camera sees.");
  const [lastMode, setLastMode] = useState("scene");
  const [detail, setDetail] = useState("balanced");
  const [fontScale, setFontScale] = useState(1);
  const [imageAvailable, setImageAvailable] = useState(false);
  const { width } = useWindowDimensions();

  const speak = useCallback((message) => {
    Speech.stop();
    Speech.speak(message, { language: "en", rate: 0.88, pitch: 1.0 });
  }, []);

  useEffect(() => {
    speak(result);
  }, []);

  const announce = useCallback(async (message) => {
    setResult(message);
    speak(message);
    try { await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } catch (_) {}
  }, [speak]);

  const analyze = useCallback(async (mode = "scene", question = "") => {
    if (!cameraRef.current || !cameraReady) {
      announce("The camera is not ready yet. Please wait a moment and try again.");
      return;
    }
    if (!API_URL) {
      announce("SabiSee is ready for camera testing, but the AI service has not been connected yet. Add the API URL in your app environment settings.");
      return;
    }
    setBusy(true);
    setLastMode(mode);
    Speech.stop();
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.65, base64: true, skipProcessing: true });
      if (!photo?.base64) throw new Error("The camera could not capture an image. Please try again.");
      latestImage.current = photo.base64;
      setImageAvailable(true);
      const response = await fetch(`${API_URL.replace(/\/$/, "")}/api/describe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image_base64: photo.base64, mode, detail, question })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "The AI service could not process this image.");
      await announce(data.description || "I could not identify enough detail in that image. Try pointing your camera more directly.");
    } catch (error) {
      await announce(error.message || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }, [cameraReady, detail, announce]);

  const askByVoice = useCallback(async () => {
    try {
      const permissionResult = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permissionResult.granted) {
        announce("Microphone permission is needed to ask SabiSee a question by voice.");
        return;
      }
      setListening(true);
      speak("I'm listening. Ask me a question about what you see.");
      ExpoSpeechRecognitionModule.start({ lang: "en-US", interimResults: false, maxAlternatives: 1 });
    } catch (_) {
      setListening(false);
      announce("Voice input is not available on this device. You can still use the camera buttons.");
    }
  }, [announce, speak]);

  useSpeechRecognitionEvent("result", (event) => {
    const transcript = event.results?.[0]?.transcript?.trim();
    if (transcript) {
      setListening(false);
      if (latestImage.current) {
        askWithImage(transcript);
      } else {
        announce("I heard: " + transcript + ". First tap Describe so I can see the scene, then ask your question.");
      }
    }
  });
  useSpeechRecognitionEvent("end", () => setListening(false));
  useSpeechRecognitionEvent("error", () => {
    setListening(false);
    announce("I couldn't hear that clearly. Please try asking again.");
  });

  const askWithImage = async (question) => {
    if (!API_URL || !latestImage.current) return;
    setBusy(true);
    try {
      const response = await fetch(`${API_URL.replace(/\/$/, "")}/api/describe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image_base64: latestImage.current, mode: lastMode, detail, question })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "I couldn't answer that question.");
      await announce(data.description || "I don't have enough information to answer that.");
    } catch (error) {
      await announce(error.message || "I couldn't answer that question.");
    } finally {
      setBusy(false);
    }
  };

  const stopEverything = () => {
    Speech.stop();
    if (listening) ExpoSpeechRecognitionModule.stop();
    setListening(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  };

  const Action = ({ icon, label, hint, onPress, primary = false, disabled = false }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled, busy: busy && primary }}
      disabled={disabled}
      onPress={onPress}
      onLongPress={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)}
      style={({ pressed }) => [styles.action, primary && styles.primaryAction, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <Ionicons name={icon} size={28} color={primary ? COLORS.bg : COLORS.text} />
      <Text style={[styles.actionText, primary && styles.primaryText]}>{label}</Text>
      {!!hint && <Text style={[styles.actionHint, primary && styles.primaryHint]}>{hint}</Text>}
    </Pressable>
  );

  if (!permission) {
    return <SafeAreaView style={styles.center}><ActivityIndicator color={COLORS.accent} /><Text style={styles.body}>Preparing your camera…</Text></SafeAreaView>;
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar style="light" />
        <View style={styles.permissionCard}>
          <Ionicons name="camera" size={54} color={COLORS.accent} />
          <Text accessibilityRole="header" style={styles.heading}>Let SabiSee use your camera</Text>
          <Text style={styles.body}>Your camera helps SabiSee describe your surroundings and read text aloud. You control when a picture is taken.</Text>
          <Pressable accessibilityRole="button" onPress={requestPermission} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>Enable camera</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.content} accessibilityLabel="SabiSee visual assistant">
        <View style={styles.header}>
          <View>
            <Text style={styles.brand}>SabiSee<Text style={{ color: COLORS.accent }}>.</Text></Text>
            <Text style={styles.tagline}>Your world, made audible.</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Increase text size" onPress={() => setFontScale(v => v >= 1.25 ? 1 : v + 0.1)} style={styles.textSize}>
            <Text style={styles.textSizeLabel}>A<Text style={{ fontSize: 22 }}>+</Text></Text>
          </Pressable>
        </View>

        <View style={styles.cameraFrame}>
          <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" onCameraReady={() => setCameraReady(true)} />
          <View style={styles.cameraOverlay}>
            <View style={styles.livePill}><View style={styles.dot} /><Text style={styles.liveText}>CAMERA READY</Text></View>
            <View style={styles.cameraBottom}>
              <Ionicons name="scan-outline" size={20} color="#FFFFFF" />
              <Text style={styles.cameraInstruction}>Point your camera at something</Text>
            </View>
          </View>
          {!cameraReady && <View style={styles.cameraLoading}><ActivityIndicator color={COLORS.accent} /><Text style={styles.cameraLoadingText}>Starting camera…</Text></View>}
        </View>

        <Text accessibilityRole="header" style={styles.sectionTitle}>What would you like to do?</Text>
        <View style={styles.actionsGrid}>
          <Action icon="eye-outline" label="Describe" hint="Understand the scene" primary onPress={() => analyze("scene")} disabled={busy || !cameraReady} />
          <Action icon="scan-outline" label="Find an object" hint="Identify something" onPress={() => analyze("objects")} disabled={busy || !cameraReady} />
          <Action icon="document-text-outline" label="Read text" hint="Books, signs, documents" onPress={() => analyze("read")} disabled={busy || !cameraReady} />
          <Action icon="person-outline" label="Describe people" hint="Visible details only" onPress={() => analyze("people")} disabled={busy || !cameraReady} />
        </View>

        <View style={styles.resultCard} accessibilityLiveRegion="polite">
          <View style={styles.resultHeader}>
            <View style={styles.resultTitleWrap}><Ionicons name="volume-high" size={21} color={COLORS.cyan} /><Text style={styles.resultTitle}>SabiSee says</Text></View>
            {busy ? <ActivityIndicator color={COLORS.accent} /> : <Text style={styles.readyLabel}>READY</Text>}
          </View>
          <Text accessibilityRole="text" style={[styles.resultText, { fontSize: 18 * fontScale }]}>{busy ? "Looking and understanding. Please wait…" : result}</Text>
          <View style={styles.resultControls}>
            <Pressable accessibilityRole="button" accessibilityLabel="Repeat description" onPress={() => speak(result)} style={styles.smallControl}><Ionicons name="refresh" size={19} color={COLORS.text} /><Text style={styles.smallControlText}>Repeat</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Stop speaking" onPress={stopEverything} style={styles.smallControl}><Ionicons name="stop-circle-outline" size={19} color={COLORS.text} /><Text style={styles.smallControlText}>Stop</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Ask a question by voice" onPress={askByVoice} style={[styles.smallControl, listening && styles.listeningControl]}><Ionicons name={listening ? "mic" : "mic-outline"} size={19} color={listening ? COLORS.bg : COLORS.text} /><Text style={[styles.smallControlText, listening && { color: COLORS.bg }]}>{listening ? "Listening…" : "Ask"}</Text></Pressable>
          </View>
        </View>

        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Description detail</Text>
          <View style={styles.detailChoices}>
            {["brief", "balanced", "detailed"].map(value => (
              <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: detail === value }} onPress={() => setDetail(value)} style={[styles.detailChip, detail === value && styles.detailChipActive]}>
                <Text style={[styles.detailChipText, detail === value && styles.detailChipTextActive]}>{value[0].toUpperCase() + value.slice(1)}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.safetyNote}>
          <Ionicons name="information-circle-outline" size={19} color={COLORS.accent} />
          <Text style={styles.safetyText}>SabiSee is an awareness aid, not a mobility or safety device. Always rely on your usual mobility aids and trusted guidance.</Text>
        </View>
        <Text style={styles.footer}>Made for a world everyone can experience.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  center: { flex: 1, backgroundColor: COLORS.bg, alignItems: "center", justifyContent: "center", gap: 14 },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 34, gap: 20, maxWidth: 720, width: "100%", alignSelf: "center" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  brand: { color: COLORS.text, fontSize: 34, fontWeight: "900", letterSpacing: -1.4 },
  tagline: { color: COLORS.muted, fontSize: 15, marginTop: 2 },
  textSize: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 14, width: 54, height: 48, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.panel },
  textSizeLabel: { color: COLORS.text, fontSize: 17, fontWeight: "800" },
  cameraFrame: { height: 235, borderRadius: 24, overflow: "hidden", backgroundColor: "#202D40", borderWidth: 1, borderColor: COLORS.border },
  cameraOverlay: { ...StyleSheet.absoluteFillObject, justifyContent: "space-between", padding: 14 },
  livePill: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(11,18,32,0.85)", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 30 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.cyan },
  liveText: { color: COLORS.text, fontWeight: "800", fontSize: 11, letterSpacing: 1 },
  cameraBottom: { flexDirection: "row", alignItems: "center", gap: 9, backgroundColor: "rgba(11,18,32,0.82)", alignSelf: "flex-start", padding: 10, borderRadius: 12 },
  cameraInstruction: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  cameraLoading: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(11,18,32,0.88)", alignItems: "center", justifyContent: "center", gap: 10 },
  cameraLoadingText: { color: COLORS.text, fontWeight: "700" },
  sectionTitle: { color: COLORS.text, fontSize: 20, fontWeight: "800", marginBottom: -8 },
  actionsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  action: { width: "48%", flexGrow: 1, minHeight: 116, padding: 16, borderRadius: 20, backgroundColor: COLORS.panel, borderWidth: 1, borderColor: COLORS.border, justifyContent: "center", gap: 7 },
  primaryAction: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  pressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
  disabled: { opacity: 0.48 },
  actionText: { color: COLORS.text, fontSize: 17, fontWeight: "800" },
  primaryText: { color: COLORS.bg },
  actionHint: { color: COLORS.muted, fontSize: 12 },
  primaryHint: { color: "#263247" },
  resultCard: { backgroundColor: COLORS.panel, borderColor: COLORS.border, borderWidth: 1, borderRadius: 22, padding: 18, gap: 14 },
  resultHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  resultTitleWrap: { flexDirection: "row", alignItems: "center", gap: 8 },
  resultTitle: { color: COLORS.text, fontSize: 17, fontWeight: "800" },
  readyLabel: { color: COLORS.cyan, fontSize: 11, fontWeight: "900", letterSpacing: 1 },
  resultText: { color: COLORS.text, lineHeight: 28, fontSize: 18 },
  resultControls: { flexDirection: "row", gap: 10, flexWrap: "wrap", borderTopWidth: 1, borderColor: COLORS.border, paddingTop: 13 },
  smallControl: { flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: COLORS.panel2, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 11, minHeight: 44 },
  smallControlText: { color: COLORS.text, fontWeight: "700", fontSize: 13 },
  listeningControl: { backgroundColor: COLORS.accent },
  detailRow: { gap: 10 },
  detailLabel: { color: COLORS.muted, fontWeight: "700", fontSize: 14 },
  detailChoices: { flexDirection: "row", gap: 8 },
  detailChip: { borderRadius: 30, borderWidth: 1, borderColor: COLORS.border, paddingVertical: 10, paddingHorizontal: 15, backgroundColor: COLORS.panel },
  detailChipActive: { backgroundColor: COLORS.cyan, borderColor: COLORS.cyan },
  detailChipText: { color: COLORS.text, fontWeight: "700", fontSize: 13 },
  detailChipTextActive: { color: COLORS.bg },
  safetyNote: { flexDirection: "row", gap: 10, backgroundColor: "#252437", padding: 14, borderRadius: 14, alignItems: "flex-start" },
  safetyText: { color: "#E5E3F0", fontSize: 12, lineHeight: 19, flex: 1 },
  footer: { color: "#8593A8", textAlign: "center", fontSize: 12, paddingTop: 2 },
  permissionCard: { margin: 24, padding: 26, borderRadius: 24, backgroundColor: COLORS.panel, gap: 18, alignItems: "flex-start" },
  heading: { color: COLORS.text, fontSize: 27, fontWeight: "900", lineHeight: 34 },
  body: { color: COLORS.muted, fontSize: 16, lineHeight: 25 },
  primaryButton: { backgroundColor: COLORS.accent, borderRadius: 15, paddingVertical: 16, paddingHorizontal: 22, minHeight: 54, justifyContent: "center" },
  primaryButtonText: { color: COLORS.bg, fontSize: 17, fontWeight: "900" }
});