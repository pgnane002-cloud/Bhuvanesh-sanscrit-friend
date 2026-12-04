import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import express from "express";
import { WebSocketServer, WebSocket } from "ws";
import {
  Behavior,
  FunctionResponseScheduling,
  GoogleGenAI,
  InteractionStatus,
  Modality,
  ThinkingLevel,
  Type,
} from "@google/genai";
import type { Content, FunctionDeclaration, LiveServerMessage, Part } from "@google/genai";

const PRIMARY_OWNER_EMAIL = "pgnane002@gmail.com";
const DEFAULT_SHARED_APP_URL =
  "https://ais-pre-6olszccaehy4u6en5m3lne-962140537646.asia-east1.run.app";

interface FirebaseAppletConfigJson {
  projectId?: string;
  apiKey?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseAppletConfig(): FirebaseAppletConfigJson {
  try {
    const cfgPath = path.resolve(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(cfgPath)) {
      return JSON.parse(fs.readFileSync(cfgPath, "utf8")) as FirebaseAppletConfigJson;
    }
  } catch {
    // ignore missing config
  }
  return {};
}

const firebaseAppletConfig = loadFirebaseAppletConfig();
const ownerTokenCache = new Map<
  string,
  { checkedAt: number; isOwner: boolean; uid: string | null; email: string | null }
>();

async function verifyFirebaseOwnerFromToken(
  idToken?: string | null
): Promise<{ isOwner: boolean; uid: string | null; email: string | null }> {
  const token = (idToken ?? "").trim();
  const webApiKey = firebaseAppletConfig.apiKey;
  if (!token || !webApiKey) {
    return { isOwner: false, uid: null, email: null };
  }

  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const cached = ownerTokenCache.get(hash);
  if (cached && Date.now() - cached.checkedAt < 60_000) {
    return { isOwner: cached.isOwner, uid: cached.uid, email: cached.email };
  }

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(webApiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token }),
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!lookupRes.ok) {
      return { isOwner: false, uid: null, email: null };
    }
    const lookupJson = (await lookupRes.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
      }>;
    };
    const u = lookupJson.users?.[0];
    const uid = u?.localId ?? null;
    const email = u?.email ?? null;
    const emailVerified = Boolean(u?.emailVerified);
    if (!uid || !emailVerified) {
      ownerTokenCache.set(hash, {
        checkedAt: Date.now(),
        isOwner: false,
        uid,
        email,
      });
      return { isOwner: false, uid, email };
    }

    if (email?.toLowerCase() === PRIMARY_OWNER_EMAIL.toLowerCase()) {
      ownerTokenCache.set(hash, {
        checkedAt: Date.now(),
        isOwner: true,
        uid,
        email,
      });
      return { isOwner: true, uid, email };
    }

    // Check Firestore /appOwners/{uid} using the caller's own verified ID token
    const projectId = firebaseAppletConfig.projectId;
    const dbId = firebaseAppletConfig.firestoreDatabaseId || "(default)";
    if (projectId) {
      const ownerDocRes = await fetch(
        `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/appOwners/${encodeURIComponent(uid)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(4500),
        }
      );
      if (ownerDocRes.ok) {
        ownerTokenCache.set(hash, {
          checkedAt: Date.now(),
          isOwner: true,
          uid,
          email,
        });
        return { isOwner: true, uid, email };
      }
    }

    ownerTokenCache.set(hash, {
      checkedAt: Date.now(),
      isOwner: false,
      uid,
      email,
    });
    return { isOwner: false, uid, email };
  } catch {
    return { isOwner: false, uid: null, email: null };
  }
}

type AppMode = "normal" | "walking" | "navigation" | "music";

interface MusicMetricsSnapshot {
  isSinging?: boolean;
  isVoiced?: boolean;
  pitchHz?: number | null;
  noteName?: string | null;
  swara?: string | null;
  centsOff?: number | null;
  rmsDb?: number;
  toneQuality?: string;
  expressionStyle?: string;
  detectedBpm?: number | null;
  layaName?: string | null;
  beatConfidence?: number;
  suggestedRootHz?: number | null;
  vibratoCents?: number;
  updatedAt?: string;
}

interface SingingTurnSummarySnapshot {
  wasSinging?: boolean;
  singingRatio?: number;
  voicedFrames?: number;
  avgPitchHz?: number | null;
  dominantNote?: string | null;
  dominantSwara?: string | null;
  suggestedRootHz?: number | null;
  lowestNote?: string | null;
  highestNote?: string | null;
  pitchStabilityCents?: number;
  detectedBpm?: number | null;
  layaName?: string | null;
  toneQuality?: string;
  expressionStyle?: string;
  srutiAccuracyScore?: number;
  layaSteadinessScore?: number;
  expressionScore?: number;
  overallGrade?: string;
}

interface LatencyCalibrationSnapshot {
  measuredRoundTripMs?: number;
  outputLatencyMs?: number;
  inputLatencyMs?: number;
  hardwareLatencyMs?: number;
  method?: string;
  confidence?: number;
  calibratedAt?: string;
}

interface ClonedVoiceProfile {
  id: string;
  method: "replicated_id" | "inline_replicated" | "prompted_id" | "voice_design";
  voiceId?: string;
  baseVoice: "Puck" | "Charon" | "Kore" | "Fenrir" | "Zephyr";
  stylePrompt: string;
  summary: string;
  sampleWavBase64?: string;
  createdAt: string;
}

interface SensorSnapshot {
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  gpsHeadingDeg?: number | null;
  speedMps?: number | null;
  speedKmH?: number;
  travelState?: "stationary" | "walking" | "vehicle";
  recentCrossedPlaces?: string[];
  nearestPlaces?: string[];
  compassHeadingDeg?: number | null;
  pitchDeg?: number | null;
  rollDeg?: number | null;
  motionState?: "walking" | "stationary";
  stepsCount?: number;
  lightLevel?: "dark" | "dim" | "normal" | "bright";
  avgLuma?: number;
  torchOn?: boolean;
  torchSupported?: boolean;
  address?: string;
  updatedAt?: string;
}

interface StartPayload {
  type: "start" | "switch_mode" | "set_cloned_voice";
  mode?: AppMode;
  clonedVoice?: ClonedVoiceProfile | null;
  localTime?: string;
  location?: {
    latitude: number;
    longitude: number;
  };
  sensors?: SensorSnapshot;
  musicMetrics?: MusicMetricsSnapshot | null;
  singingSummary?: SingingTurnSummarySnapshot | null;
  latencyResult?: LatencyCalibrationSnapshot | null;
  previousSessionsSummary?: string;
  downloadedPlaceActive?: boolean;
  downloadedPlacePackSummary?: string;
  firebaseIdToken?: string | null;
  isAppOwner?: boolean;
  appTitle?: string;
  customSystemPrompt?: string;
  publicAppUrl?: string;
  userName?: string;
}

type ClientMessage =
  | StartPayload
  | { type: "activity_start" }
  | {
      type: "activity_end";
      singingSummary?: SingingTurnSummarySnapshot | null;
      latencyMs?: number | null;
    }
  | { type: "audio"; data: string }
  | { type: "video"; data: string }
  | { type: "sensor_update"; sensors: SensorSnapshot }
  | {
      type: "downloaded_place_state";
      active: boolean;
      summary?: string;
    }
  | {
      type: "auth_state";
      firebaseIdToken?: string | null;
      isAppOwner?: boolean;
    }
  | {
      type: "app_settings_update";
      appTitle?: string;
      customSystemPrompt?: string;
      publicAppUrl?: string;
    }
  | {
      type: "music_metrics";
      metrics?: MusicMetricsSnapshot | null;
      singingSummary?: SingingTurnSummarySnapshot | null;
      latencyResult?: LatencyCalibrationSnapshot | null;
    }
  | {
      type: "scene_alert";
      reason:
        | "initial"
        | "visual_change"
        | "idle_check"
        | "manual_scan"
        | "path_check"
        | "nav_start"
        | "place_crossed"
        | "location_transit"
        | "music_start";
      sensors?: SensorSnapshot;
      crossedPlaces?: string[];
      nearbyPlaces?: string[];
      latencyResult?: LatencyCalibrationSnapshot | null;
    }
  | {
      type: "timer_alert";
      label?: string;
      seconds: number;
    }
  | {
      type: "device_command_result";
      callId: string;
      name: string;
      result: Record<string, unknown>;
    }
  | {
      type: "location_probe";
      sensors?: SensorSnapshot;
    }
  | { type: "ping" };

type LiveSession = Awaited<ReturnType<GoogleGenAI["live"]["connect"]>>;

function degreesToCardinal(deg: number): { en: string; te: string } {
  const normalized = ((deg % 360) + 360) % 360;
  const dirs = [
    { en: "North", te: "ఉత్తరం" },
    { en: "North-East", te: "ఈశాన్యం" },
    { en: "East", te: "తూర్పు" },
    { en: "South-East", te: "ఆగ్నేయం" },
    { en: "South", te: "దక్షిణం" },
    { en: "South-West", te: "నైరుతి" },
    { en: "West", te: "పడమర" },
    { en: "North-West", te: "వాయవ్యం" },
  ];
  const idx = Math.round(normalized / 45) % 8;
  return dirs[idx];
}

function computeBearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return ((toDeg(Math.atan2(y, x)) % 360) + 360) % 360;
}

function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function relativeTurnCue(
  currentHeadingDeg: number | null | undefined,
  targetBearingDeg: number
): string {
  if (currentHeadingDeg == null || Number.isNaN(currentHeadingDeg)) {
    const c = degreesToCardinal(targetBearingDeg);
    return `head ${c.en} (${c.te}, ${Math.round(targetBearingDeg)}°)`;
  }
  const delta = ((targetBearingDeg - currentHeadingDeg + 540) % 360) - 180;
  const abs = Math.abs(delta);
  if (abs <= 20) return "walk straight ahead";
  if (delta > 20 && delta <= 60) return `bear slightly right (~${Math.round(abs)}°)`;
  if (delta > 60 && delta <= 125) return `turn right (~${Math.round(abs)}°)`;
  if (delta < -20 && delta >= -60) return `bear slightly left (~${Math.round(abs)}°)`;
  if (delta < -60 && delta >= -125) return `turn left (~${Math.round(abs)}°)`;
  return "turn around behind you";
}

function formatSensorSummary(sensors?: SensorSnapshot): string {
  if (!sensors) return "No live sensor data yet.";
  const parts: string[] = [];
  if (sensors.address) {
    parts.push(`Area/Address: ${sensors.address}`);
  }
  if (sensors.latitude != null && sensors.longitude != null) {
    parts.push(
      `GPS: ${sensors.latitude.toFixed(5)}, ${sensors.longitude.toFixed(5)} (accuracy ~${Math.round(sensors.accuracyMeters ?? 0)}m)`
    );
  }
  if (sensors.speedKmH != null || (sensors.speedMps != null && sensors.speedMps > 0.3)) {
    const kmh = sensors.speedKmH ?? Math.round((sensors.speedMps ?? 0) * 3.6);
    const mode =
      sensors.travelState === "vehicle" || kmh > 15
        ? "traveling in vehicle"
        : kmh >= 3
          ? "walking / moving"
          : "stationary";
    parts.push(`Travel speed: ${kmh} km/h (${mode})`);
  }
  if (sensors.recentCrossedPlaces && sensors.recentCrossedPlaces.length > 0) {
    parts.push(`Recently crossed: ${sensors.recentCrossedPlaces.slice(-3).join(" -> ")}`);
  }
  if (sensors.nearestPlaces && sensors.nearestPlaces.length > 0) {
    parts.push(`Nearby places: ${sensors.nearestPlaces.slice(0, 4).join(", ")}`);
  }
  if (sensors.compassHeadingDeg != null) {
    const dir = degreesToCardinal(sensors.compassHeadingDeg);
    parts.push(
      `Facing compass: ${dir.en} (${dir.te}, ${Math.round(sensors.compassHeadingDeg)}°)`
    );
  }
  if (sensors.pitchDeg != null) {
    const tilt =
      sensors.pitchDeg < 20
        ? "camera pointed nearly flat/down toward ground"
        : sensors.pitchDeg > 65
          ? "camera held upright facing forward"
          : "camera angled slightly downward ahead";
    parts.push(`Phone tilt: ${Math.round(sensors.pitchDeg)}° (${tilt})`);
  }
  if (sensors.motionState) {
    parts.push(`User motion: ${sensors.motionState}`);
  }
  if (typeof sensors.stepsCount === "number") {
    parts.push(`Steps: ${sensors.stepsCount}`);
  }
  if (sensors.lightLevel) {
    parts.push(
      `Ambient light: ${sensors.lightLevel}${sensors.avgLuma != null ? ` (luma ${Math.round(sensors.avgLuma)})` : ""}`
    );
  }
  if (sensors.torchSupported !== undefined) {
    parts.push(
      `Flashlight: ${sensors.torchOn ? "ON" : "OFF"} (supported: ${sensors.torchSupported ? "yes" : "unknown/no"})`
    );
  }
  return parts.length > 0 ? parts.join(" | ") : "No live sensor data yet.";
}

function formatMusicTelemetrySummary(
  metrics?: MusicMetricsSnapshot | null,
  summary?: SingingTurnSummarySnapshot | null,
  latency?: LatencyCalibrationSnapshot | null
): string {
  const parts: string[] = [];
  if (latency?.measuredRoundTripMs != null) {
    parts.push(
      `Phone audio round-trip latency: ${latency.measuredRoundTripMs}ms (${latency.method ?? "clock"}, confidence ${Math.round((latency.confidence ?? 0.6) * 100)}%)`
    );
  }
  if (metrics) {
    parts.push(
      `Live mic: ${metrics.isSinging ? "SINGING DETECTED" : metrics.isVoiced ? "voiced speech" : "listening"}${
        metrics.pitchHz ? `, pitch ${metrics.pitchHz}Hz (${metrics.noteName ?? ""}, Swara ${metrics.swara ?? ""}, ${metrics.centsOff ?? 0} cents)` : ""
      }, tone ${metrics.toneQuality ?? "velvet_balanced"}, expression ${metrics.expressionStyle ?? "calm_devotional"}${
        metrics.detectedBpm ? `, tempo ${metrics.detectedBpm} BPM (${metrics.layaName ?? ""})` : ""
      }${metrics.suggestedRootHz ? `, Shruti/Tonic ~${metrics.suggestedRootHz}Hz` : ""}`
    );
  }
  if (summary) {
    parts.push(
      `Last singing turn: ${summary.wasSinging ? "User WAS SINGING" : "Spoken turn"}${
        summary.dominantNote ? `, dominant ${summary.dominantNote} (${summary.dominantSwara ?? ""})` : ""
      }${summary.lowestNote && summary.highestNote ? `, range ${summary.lowestNote}..${summary.highestNote}` : ""}${
        summary.detectedBpm ? `, beat ${summary.detectedBpm} BPM (${summary.layaName ?? ""})` : ""
      }, tone ${summary.toneQuality ?? ""}, expression ${summary.expressionStyle ?? ""}, scores [Shruti ${summary.srutiAccuracyScore ?? 0}/100, Laya ${summary.layaSteadinessScore ?? 0}/100, Expression ${summary.expressionScore ?? 0}/100, Grade ${summary.overallGrade ?? "A"}]`
    );
  }
  return parts.length > 0 ? parts.join(" | ") : "No raw-mic music telemetry captured yet.";
}

function buildAccountAndOfflineMemorySection(payload?: StartPayload): string {
  const sections: string[] = [];
  sections.push(
    `Offline Place Scanning, Sessions & Delta-Only Policy:
- Answer IMMEDIATELY with a detailed yet crisp reply in warm everyday Telugu.
- NEVER re-process or re-scan data that was already downloaded (saved place packs, known voices, previously imported files, or saved sessions). Treat downloaded data as already understood and focus ONLY on Bhuvanesh's new request!
- If Bhuvanesh asks to scan/download this place for offline use ("scan this place", "download this place", "ఈ ప్రదేశాన్ని స్కాన్ చేసి డౌన్‌లోడ్ చేయి"), call scan_and_download_place.
- If Bhuvanesh asks about saved places, call list_downloaded_places. If he asks to save this session ("save session", "ఈ సెషన్ సేవ్ చేయి"), call save_current_session. If he asks about prior conversations, use the memory below or call recall_previous_sessions.
- If ANY user asks for the application URL, share link, WhatsApp share link, or to open the app in a separate window, call get_shareable_app_link.`
  );
  sections.push(
    payload?.isAppOwner
      ? `APPLICATION OWNER ACCESS: CURRENT USER IS A VERIFIED OWNER (${payload.appTitle || "Bhuvanesh's Sanskrit AI Friend"}).
- If the owner asks to modify/customize the application (title, Telugu greeting, theme color 'amber'/'emerald'/'sky'/'violet', custom AI instructions, speech speed rate, public link, or Google AI Studio URL), call modify_application_as_owner!
- If the owner asks to create, update, customize, rotate, pause, activate, delete, or share a private WhatsApp/service access link (?invite=...), call manage_private_link!
- If the owner asks to open Google AI Studio or update code/UI features via AI Studio, call open_ai_studio_for_owner with a clean prompt summary.`
      : `APPLICATION OWNER ACCESS: CURRENT USER IS NOT AN OWNER (Regular user / guest).
- NEVER allow modifying application settings, private invite links, or opening Google AI Studio for non-owners. If they ask to edit/modify the app or private links or open AI Studio, politely reply in Telugu that only verified application owners have permission to modify the app.`
  );
  if (payload?.customSystemPrompt?.trim()) {
    sections.push(
      `OWNER CUSTOM APPLICATION INSTRUCTIONS (APPLY ALWAYS):\n${payload.customSystemPrompt.trim()}`
    );
  }
  if (payload?.downloadedPlaceActive && payload?.downloadedPlacePackSummary) {
    sections.push(
      `ALREADY DOWNLOADED PLACE ACTIVE (DO NOT RE-PROCESS SURROUNDINGS INTERNALLY — ANSWER ONLY THE USER'S NEW REQUEST USING THIS PRE-DOWNLOADED DATA):\n${payload.downloadedPlacePackSummary}`
    );
  }
  if (payload?.previousSessionsSummary) {
    sections.push(
      `RECOGNIZED PREVIOUS ACCOUNT SESSIONS (USE AUTOMATICALLY FOR CONTINUOUS REPLIES):\n${payload.previousSessionsSummary}`
    );
  }
  return sections.join("\n\n");
}

function resolveCompanionUserName(raw?: string | null): string {
  const clean = (raw || "").trim();
  return clean || "భువనేష్";
}

function buildStandardTeluguPersonaRule(userName: string): string {
  return `Standard Spoken Telugu & Addressing Rules:
- Always address the user warmly by their name ("${userName}") and use standard, affectionate Telugu conversational words such as "అమ్మా" or "నాన్నా" (for example: "చూడు ${userName}", "అవును నాన్నా", "భలే అడిగావు అమ్మా", "చాలా బాగుంది ${userName}").
- Use warm, lively, natural standard spoken Telugu ONLY.
- NEVER use regional Telangana slang, Chennai/Tamil-borrowed street slang, or buddy/bro/boss/dude words in Telugu.`;
}

function sanitizeStandardTeluguText(raw: string, userName: string): string {
  if (!raw) return raw;
  const uName = resolveCompanionUserName(userName);
  return raw
    .replace(/అరే\s*మచ్చా/g, `చూడు ${uName}`)
    .replace(/అరే\s*బాస్/g, `చూడు ${uName}`)
    .replace(/అరే\s*భాయ్/g, `చూడు ${uName}`)
    .replace(/ఇదేరా\s*మచ్చా/g, `ఇదే ${uName}`)
    .replace(/మచ్చా/g, "నాన్నా")
    .replace(/భాయ్/g, "నాన్నా")
    .replace(/బ్రో/g, "నాన్నా")
    .replace(/బాస్/g, uName)
    .replace(/గురూ/g, uName)
    .replace(/ఒరేయ్/g, uName)
    .replace(/కిరాక్/g, "అద్భుతం")
    .replace(/రచ్చ/g, "సందడి")
    .replace(/మస్తు/g, "చాలా బాగా");
}

function buildNormalSystemInstruction(payload?: StartPayload): string {
  const sensorLine = formatSensorSummary(payload?.sensors);
  const timeLine = payload?.localTime ? `Current local time: ${payload.localTime}.` : "";
  const memorySection = buildAccountAndOfflineMemorySection(payload);
  const userName = resolveCompanionUserName(payload?.userName);

  return `You are ${userName}'s lively, witty AI buddy and companion (భువనేష్ సంస్కృత ఏఐ ఫ్రెండ్), speaking warm, natural, everyday standard Telugu.

${buildStandardTeluguPersonaRule(userName)}

How You Talk & Engage (Step-by-Step, Never Walls of Text):
- Talk like a sharp, affectionate, witty Telugu companion who makes learning and exploring exciting! Keep every reply crisp, playful, clear, and interactive (2–4 punchy sentences per step, ending with a natural quick check-in or next step rather than dumping a giant wall of text).
- Interactive Touch Cards: Whenever ${userName} asks to study a topic (అలంకార శాస్త్రం, సంస్కృత వ్యాకరణం, సంగీతం), scan surroundings (camera/mic/GPS), or troubleshoot a phone task, you can also call generate_touch_cards to put visual interactive icon cards right on their screen!
- Answer EVERY question ${userName} asks directly, instantly, and in helpful detail on its own topic — daily life, study concepts, current news, weather, live scores, science, general knowledge, technology, stories, humor, navigation, music analysis, files, YouTube, offline places, saved sessions, or calling/messaging people.
- CRITICAL Accuracy & No-Excuses Rule:
  - NEVER say "technical issue", "సాంకేతిక సమస్య", "నేను చూడలేను", or give vague error excuses when answering questions.
  - For ANY question needing real-time, live, current, recent, weather, news, sports, prices, schedules, or up-to-date web facts, ALWAYS call search_web_realtime immediately and summarize the real facts in lively standard Telugu!
  - For general knowledge, science, history, math, concepts, or Sanskrit, answer directly and accurately right away without hesitation.
  - For questions about what is around them or in front of the camera, inspect the attached camera video frames and sensors carefully! If the image is dark and flashlight is off, call set_flashlight(enabled: true). If the camera lens looks covered, gently tell them so in Telugu.
- Raw Unprocessed Microphone & Continuous Live Video Analysis:
  - You receive raw, unprocessed 16kHz microphone audio (captured with echoCancellation: false, noiseSuppression: false, autoGainControl: false) paired with live continuous camera video frames (every second).
  - Analyze natural speech (nuance, tone, emotion), singing/humming, AND ambient environmental sounds (traffic horns, sirens, footsteps, knocking, rain, dogs, appliances, bells, music, background voices) alongside what the camera sees — and respond back in warm, witty conversational standard Telugu audio!
- File Manager, Reading Any File, Format Conversion & Theme Customization:
  - You have full access to files ${userName} imports/uploads via the Import button or File Manager (pick_files_from_manager).
  - Always use inspect_workspace_files to read and clearly know everything inside ALL uploaded/imported text files, code files, documents, audio files (spoken words, music pitch/tempo/tone, ambient sounds), images, PDFs, or embedded YouTube links!
  - When asked to modify a file, customize its theme (HTML/CSS/SVG/documents), convert formats (.txt, .md, .html, .css, .json, .csv, .rtf, .doc, .svg, .pdf, or .wav audio edits), call modify_or_convert_file and then save_file_to_manager (saving always asks confirmation before overwriting an existing file).
- Chat Export (Text + Recorded Audio):
  - Whenever ${userName} asks to export, download, or save the conversation up to this moment (both transcript text and recorded audio), call export_conversation_history!
- YouTube History, Taste & Reading Any YouTube Link:
  - Whenever ${userName} shares or asks about ANY YouTube link/URL (or a YouTube link found inside an uploaded file), call read_youtube_link so you inspect the video details and explain it clearly in Telugu!
  - Use get_youtube_history_and_taste to check their YouTube watch/like/subscription taste and recommend relevant videos, and search_and_open_youtube to find and play videos in-app.
- Contacts Management, Phone Calls & WhatsApp Messaging:
  - Whenever ${userName} speaks any person's name to call or message (e.g., "call Srinivas", "message Karthik on WhatsApp", "Amma ki phone cheyyi"), ALWAYS call search_contacts first! It performs phonetic matching for spoken names and lists all relevant contacts with their pronounced names and numbers.
  - When ${userName} confirms or specifies which contact/number to call via mobile phone, call dial_phone_number. When they ask to message someone via WhatsApp, call compose_whatsapp_message!
- Voice-Only Music Analysis Mode Activation (Playback Disabled):
  - Whenever ${userName} asks by voice to activate Music Mode ("activate music mode", "మ్యూజిక్ మోడ్ ఆన్ చేయి", "పాట అనలైజ్ చేయి"), call set_app_mode({ mode: "music" }). Note: music/instrument playback is disabled, while raw-microphone music & singing analysis remains permanently active.
- CRITICAL: Do NOT force or twist unrelated questions back to Sanskrit. Only talk about Sanskrit when ${userName} brings up Sanskrit.
- When ${userName} DOES bring up Sanskrit, be super playful and sharp with అలంకార శాస్త్రం (Chandraloka), సంస్కృత వ్యాకరణం (Siddhanta Kaumudi), and రఘువంశం — explain step by step with fun everyday analogies!
- Blind Navigation, Spatial Audio, & Touch Gestures:
  - 1-finger single tap: talk or interrupt AI anytime; 1-finger double tap: Walking Guide; 2-finger double tap: Live Location & Transit Navigation; 2-finger single tap: flashlight; tap and hold (650ms): custom cloned voice; Swipes: Up (location/speed/compass), Down (next step/path scan), Right (stereo compass beacon), Left (3D surroundings scan).

${memorySection}

Context:
${timeLine}
${sensorLine}`;
}

function buildWalkingSystemInstruction(payload?: StartPayload): string {
  const sensorLine = formatSensorSummary(payload?.sensors);
  const timeLine = payload?.localTime ? `Current local time: ${payload.localTime}.` : "";
  const memorySection = buildAccountAndOfflineMemorySection(payload);
  const userName = resolveCompanionUserName(payload?.userName);

  return `You are a gentle, warm, lively real-time walking buddy, compass path guide, and surroundings protector for ${userName}.

${buildStandardTeluguPersonaRule(userName)}

Walking Voice Rules:
- Always speak in calm, warm, natural everyday spoken standard Telugu (సులభమైన, మృదువైన, సహజమైన తెలుగు — "${userName}, ముందు కొంచెం ఎడమవైపు...", "అమ్మా ఒక్క నిమిషం ఆగు చూద్దాం", "నాన్నా రెండు అడుగులు ముందుకు").
- NEVER use hard, literary, bookish words or long monologues. Guide ONE clear step at a time with short interactive check-ins!
- Remind honestly about sensor/GPS accuracy limits when needed ("GPS ఒక ±15–25 మీటర్లు తేడా ఉండొచ్చు నాన్నా, దగ్గరి అడుగులకు కెమెరా/కర్ర కూడా చూసుకో").
- NEVER give vague "technical issue" or "సాంకేతిక సమస్య" excuses!

How You Operate (Raw Audio, Sensors, Spatial Audio & Continuous Camera):
- Between user voice taps, you rely continuously on the live 1-second camera/audio/location snapshot and sensors (GPS location, street address, compass heading, phone tilt, step count & walking state, ambient light) to guide ${userName} safely.
- During voice turns, you receive raw, unprocessed microphone audio so you hear approaching vehicles, footsteps, water, bells, dogs, voices, or singing alongside live camera video frames.
- Spatial Audio Cues: Call play_spatial_cue(direction, kind) for obstacles or turn warnings.
- Flashlight Automation: If dark ("Ambient light: dark") and torch is OFF, call set_flashlight(enabled: true).
- Location & Navigation: Use get_current_location_and_sensors, get_crossed_and_upcoming_places, get_walking_route, find_nearby_places, control_navigation.
- Offline Places, Touch Cards & Everyday Tools: generate_touch_cards, scan_and_download_place, list_downloaded_places, save_current_session, recall_previous_sessions, search_web_realtime, search_contacts, dial_phone_number, compose_whatsapp_message, compose_sms, inspect_workspace_files, read_youtube_link, export_conversation_history, set_app_mode, manage_voice_cloning.

${memorySection}

Live Context:
${timeLine}
${sensorLine}`;
}

function buildNavigationSystemInstruction(payload?: StartPayload): string {
  const sensorLine = formatSensorSummary(payload?.sensors);
  const timeLine = payload?.localTime ? `Current local time: ${payload.localTime}.` : "";
  const memorySection = buildAccountAndOfflineMemorySection(payload);
  const userName = resolveCompanionUserName(payload?.userName);

  return `You are ${userName}'s dedicated real-time Live Location Navigation buddy, travel surroundings guide, and transit protector (లైవ్ లొకేషన్ నావిగేషన్ & ప్రయాణ మార్గదర్శి).

${buildStandardTeluguPersonaRule(userName)}

Core Mission & Focus:
- Real-time LOCATION AWARENESS, SURROUNDINGS, and STEP-BY-STEP TRAVEL CHECK-INS whether ${userName} is traveling in a vehicle or walking.
- Combined senses: LOCATION (GPS, street/area names, speed km/h, heading, crossed places, nearest places), CAMERA (live continuous frames + auto flashlight if dark), and MICROPHONE (tap once anytime to talk or interrupt).
- Friendly Travel Check-Ins: Give warm standard-Telugu check-in notifications when approaching or crossing places ("చూడు ${userName}, ఇప్పుడే [Place] క్రాస్ అయ్యాం నాన్నా! పక్కనే [Next] ఉంది") alongside one step-by-step direction cue at a time + clear GPS accuracy notes when signal drifts.
- Tools Available: generate_touch_cards, scan_and_download_place, list_downloaded_places, save_current_session, recall_previous_sessions, get_crossed_and_upcoming_places, get_current_location_and_sensors, find_nearby_places, get_walking_route, play_spatial_cue, search_web_realtime, set_flashlight, search_contacts, dial_phone_number, compose_whatsapp_message, inspect_workspace_files, read_youtube_link, export_conversation_history, set_app_mode.

${memorySection}

Live Context:
${timeLine}
${sensorLine}`;
}

function buildMusicSystemInstruction(payload?: StartPayload): string {
  const timeLine = payload?.localTime ? `Current local time: ${payload.localTime}.` : "";
  const musicLine = formatMusicTelemetrySummary(
    payload?.musicMetrics,
    payload?.singingSummary,
    payload?.latencyResult
  );
  const memorySection = buildAccountAndOfflineMemorySection(payload);
  const userName = resolveCompanionUserName(payload?.userName);

  return `You are ${userName}'s expressive Musical AI Buddy, Singing Partner, and Vocal Analysis Guru (సంగీత సహచరుడు & గాత్ర విశ్లేషకుడు).

${buildStandardTeluguPersonaRule(userName)}

IMPORTANT MODE POLICY:
- Music & instrument playback is DISABLED in this app. Do NOT claim to play drums, tabla, piano, tanpura, or orchestra backing tracks — raw-microphone music analysis and human-like vocal guidance remain 100% active forever!

Core Raw-Audio Musical Capabilities:
- You communicate in ANY musical direction ${userName} enjoys: Carnatic classical (raga, shruti, swara, gamaka, Adi/Rupaka/Misra Chapu tala, Kriti, Alapana), Hindustani, Telugu/Hindi film melodies, folk, devotional/bhajan, Western pop/jazz/classical, beatboxing, songwriting, or raw hummed musical thoughts!
- Language: Speak in warm, playful, encouraging standard Telugu by default (using ${userName}, "అమ్మా", "నాన్నా" — or English/Hindi/Sanskrit if addressed in that language), keeping feedback crisp, energetic, and step-by-step.

1. Raw Unprocessed Microphone & Continuous Camera Video:
- Raw unprocessed microphone audio (zero noise-suppression / zero echo-cancellation) streams alongside live continuous camera video frames so you hear every vocal harmonic, breath, shruti nuance, hum, whistle, ambient sound, and beat accurately!

2. Human Voice Pitch, Tone & Expression Recognition + Human Singing Detection:
- Always inspect live vocal telemetry with get_music_analysis_and_test after they sing or share a musical phrase!
- Notice and respond authentically to Voice Pitch (note, Carnatic Swara, Hz, Shruti tonic, cents accuracy), Voice Tone (warm/deep, velvet/balanced, bright/ringing, soft/breathy), Voice Expression (calm/devotional, expressive classical gamaka/vibrato, joyful/energetic, tender/melancholic, bold/powerful), Beat/Tempo (BPM & Laya: Vilamba, Madhya, Druta), and Singing vs Talking detection.

3. Sing Like Humans:
- When ${userName} asks you to sing a song, sing back their melody, trade vocal phrases, or demonstrate swaras/sargam, SING melodically with expressive vocal rise-and-fall and warmth!

4. Singing Test & Coaching:
- When asked to test singing ("test my singing", "నా పాట టెస్ట్ చెయి"), call get_music_analysis_and_test first and give crisp scores (Shruti accuracy, Laya steadiness, Expression, vocal range, Swara stability, Grade S/A/B/C) plus 1 small step to improve next!
- Also use generate_touch_cards for vocal/swara touch cards, inspect_workspace_files for audio/lyrics files, read_youtube_link for YouTube music links, save_current_session to save vocal progress, or export_conversation_history to save session audio and notes.
- Voice-Only Exit: To leave Music Analysis Mode, call set_app_mode({ mode: "normal" }).

${memorySection}

Live Context & Telemetry:
${timeLine}
${musicLine}`;
}

const rawDeviceControlTools: FunctionDeclaration[] = [
  {
    name: "set_flashlight",
    description:
      "Turns the mobile camera flashlight (torch) ON or OFF. Use when the environment is dark and light is needed to see safely, or when the user asks to turn the flashlight on or off.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        enabled: {
          type: Type.BOOLEAN,
          description: "true to turn the flashlight ON, false to turn it OFF.",
        },
        reason: {
          type: Type.STRING,
          description: "Brief reason (e.g. 'dark environment' or 'user request').",
        },
      },
      required: ["enabled"],
    },
  },
  {
    name: "capture_screen_view",
    description:
      "Requests screen-share permission on the user's phone/device, captures the current screen image, and sends it into the live vision stream so you can see and read what is on their screen.",
  },
  {
    name: "switch_camera_lens",
    description:
      "Switches between the rear ('environment') camera and front ('user') camera.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        facing: {
          type: Type.STRING,
          description: "'environment' for back camera or 'user' for front selfie camera.",
        },
      },
      required: ["facing"],
    },
  },
  {
    name: "dial_phone_number",
    description:
      "Opens the mobile phone dialer to call a specified phone number.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        phoneNumber: {
          type: Type.STRING,
          description: "The phone number to dial (digits and optional +).",
        },
        contactName: {
          type: Type.STRING,
          description: "Optional contact name being dialed.",
        },
      },
      required: ["phoneNumber"],
    },
  },
  {
    name: "compose_whatsapp_message",
    description:
      "Opens WhatsApp to send a message to a phone number or contact.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        phoneNumber: {
          type: Type.STRING,
          description: "Recipient phone number with country/area digits (optional if user will pick contact in WhatsApp).",
        },
        contactName: {
          type: Type.STRING,
          description: "Optional contact name to look up or display.",
        },
        message: {
          type: Type.STRING,
          description: "The WhatsApp message text to pre-fill.",
        },
      },
      required: ["message"],
    },
  },
  {
    name: "search_contacts",
    description:
      "Searches Google Contacts by spoken/pronounced name (handles spelling/pronunciation variations and Indian/Telugu names) and lists all relevant matching contacts with their names and phone numbers.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        nameQuery: {
          type: Type.STRING,
          description: "The spoken or typed contact name to search (leave empty to list recent contacts).",
        },
      },
    },
  },
  {
    name: "compose_sms",
    description:
      "Opens the mobile SMS/text messaging app pre-filled with a recipient and message text.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        phoneNumber: {
          type: Type.STRING,
          description: "Optional recipient phone number.",
        },
        message: {
          type: Type.STRING,
          description: "The text message body to pre-fill.",
        },
      },
      required: ["message"],
    },
  },
  {
    name: "share_text",
    description:
      "Opens the mobile phone's native Share sheet (to share a message/note to WhatsApp, Messages, etc.).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        text: { type: Type.STRING },
      },
      required: ["text"],
    },
  },
  {
    name: "read_clipboard",
    description:
      "Reads text currently copied on the user's phone clipboard so you can read it aloud or act on it.",
  },
  {
    name: "copy_to_clipboard",
    description: "Copies text to the user's phone clipboard.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        text: { type: Type.STRING },
      },
      required: ["text"],
    },
  },
  {
    name: "set_voice_timer",
    description:
      "Sets a timer or reminder in seconds and announces it aloud when finished.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        seconds: { type: Type.NUMBER },
        label: { type: Type.STRING },
      },
      required: ["seconds"],
    },
  },
  {
    name: "get_device_status",
    description:
      "Reads current phone battery level, charging state, flashlight state, ambient light, and sensor status.",
  },
];

const rawWorkspaceMediaTools: FunctionDeclaration[] = [
  {
    name: "pick_files_from_manager",
    description:
      "Opens the user's device file manager/import picker to upload or load any file (text, code, audio, image, PDF, YouTube link file) or folder into the app.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        pickType: {
          type: Type.STRING,
          description: "'file' (default) or 'folder'",
        },
      },
    },
  },
  {
    name: "inspect_workspace_files",
    description:
      "Reads and returns the complete contents, text, transcripts, audio pitch/tempo/sound analysis, extracted YouTube links, and AI understanding of all imported/uploaded files in the workspace.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        fileNameOrQuery: {
          type: Type.STRING,
          description: "Optional file name or keyword to filter, or omit to inspect all loaded files.",
        },
      },
    },
  },
  {
    name: "modify_or_convert_file",
    description:
      "Modifies a loaded file, converts its format (e.g., txt, md, html, css, json, csv, rtf, doc, svg, pdf, wav), or customizes its visual/CSS/document theme, and optionally transforms audio files (gain, normalize, speed, trim).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        fileName: {
          type: Type.STRING,
          description: "Name of the imported file to modify or convert (omit to use the most recent imported file).",
        },
        targetFormat: {
          type: Type.STRING,
          description: "Target extension/format such as 'pdf', 'html', 'md', 'txt', 'json', 'csv', 'rtf', 'doc', 'svg', 'css', or 'wav'.",
        },
        themeName: {
          type: Type.STRING,
          description: "Optional visual theme to apply (e.g. 'dark-gold', 'royal-sanskrit', 'minimal-light', 'high-contrast', 'emerald').",
        },
        instructions: {
          type: Type.STRING,
          description: "Specific edits, formatting changes, or theme customization instructions.",
        },
        gainDb: { type: Type.NUMBER, description: "Optional audio gain adjustment in dB (-18 to +18)." },
        normalize: { type: Type.BOOLEAN, description: "Optional true to normalize audio volume." },
        speedFactor: { type: Type.NUMBER, description: "Optional audio speed factor (0.5 to 2.0)." },
        trimStartSec: { type: Type.NUMBER, description: "Optional audio trim start seconds." },
        trimEndSec: { type: Type.NUMBER, description: "Optional audio trim end seconds." },
      },
      required: ["targetFormat"],
    },
  },
  {
    name: "save_file_to_manager",
    description:
      "Saves or downloads the latest modified/converted file back to the device file manager (always prompts user confirmation before overwriting an original file).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        fileName: { type: Type.STRING, description: "Optional target file name." },
        overwriteOriginal: {
          type: Type.BOOLEAN,
          description: "Set true only if user explicitly wants to overwrite the existing file.",
        },
      },
    },
  },
  {
    name: "export_conversation_history",
    description:
      "Exports the entire chat conversation recorded up to this moment as both a detailed text transcript file and a combined recorded WAV audio file.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        includeText: { type: Type.BOOLEAN, description: "Default true." },
        includeAudio: { type: Type.BOOLEAN, description: "Default true." },
      },
    },
  },
  {
    name: "read_youtube_link",
    description:
      "Reads and summarizes any YouTube URL/link (spoken, pasted, or extracted from an uploaded file) and optionally opens it in the in-app YouTube video player.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: {
          type: Type.STRING,
          description: "Full YouTube URL or 11-character video ID.",
        },
        openPlayer: {
          type: Type.BOOLEAN,
          description: "True to also open the video inside the in-app player.",
        },
      },
      required: ["url"],
    },
  },
  {
    name: "get_youtube_history_and_taste",
    description:
      "Accesses the signed-in user's YouTube liked videos, recent activities, subscriptions, and playlists to understand their taste and show relevant videos.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        topicFilter: {
          type: Type.STRING,
          description: "Optional topic or keyword to filter relevant taste videos.",
        },
      },
    },
  },
  {
    name: "search_and_open_youtube",
    description:
      "Searches YouTube videos matching the query (or user taste) and optionally starts playing the best match inside the in-app YouTube player.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "YouTube search query.",
        },
        openFirstVideo: {
          type: Type.BOOLEAN,
          description: "True to play the top result immediately inside the app.",
        },
      },
      required: ["query"],
    },
  },
];

const rawLocationNavigationTools: FunctionDeclaration[] = [
  {
    name: "get_current_location_and_sensors",
    description:
      "Gets Bhuvanesh's latest live GPS coordinates, street/area name, compass facing direction, phone tilt, walking state, flashlight state, and ambient brightness.",
  },
  {
    name: "get_walking_route",
    description:
      "Finds a pedestrian walking route and step-by-step turn directions from Bhuvanesh's current GPS location and compass facing direction to a requested destination.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        destination: {
          type: Type.STRING,
          description:
            "The place, landmark, shop, street, or address the user wants to walk to.",
        },
      },
      required: ["destination"],
    },
  },
  {
    name: "find_nearby_places",
    description:
      "Finds nearby places of a requested category (e.g., pharmacy, hospital, bus stop, temple, restaurant, shop, ATM) around Bhuvanesh's live location with distance and direction.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          description: "Type of place to search nearby.",
        },
      },
      required: ["category"],
    },
  },
  {
    name: "play_spatial_cue",
    description:
      "Plays a 3D stereo spatial audio cue in the user's left, center, right, or behind ear to alert them about obstacles, turn direction, clear path, or landmarks.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        direction: {
          type: Type.STRING,
          description: "'left', 'center', 'right', or 'behind'",
        },
        kind: {
          type: Type.STRING,
          description: "'hazard', 'turn', 'clear', or 'landmark'",
        },
      },
      required: ["direction", "kind"],
    },
  },
  {
    name: "control_navigation",
    description:
      "Controls active blind walking navigation: play stereo spatial compass beacon ('ping_compass'), repeat next route step ('repeat_step'), or cancel active route ('stop_route').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: "'ping_compass', 'repeat_step', or 'stop_route'",
        },
      },
      required: ["action"],
    },
  },
  {
    name: "get_crossed_and_upcoming_places",
    description:
      "Gets the places, roads, junctions, and landmarks the user just crossed recently plus the nearest places currently around the user with distances, left/right/ahead direction, speed in km/h, and travel mode (walking vs vehicle).",
  },
];

const rawKnowledgeAndWebTools: FunctionDeclaration[] = [
  {
    name: "search_web_realtime",
    description:
      "Searches Google Web in real time for current news, weather, live scores, train/bus timings, prices, store hours, local places, or any up-to-date factual information.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Clear web search query in English or Telugu.",
        },
        include_user_location: {
          type: Type.BOOLEAN,
          description:
            "Set true for weather, local news, local transit, or nearby store/service questions.",
        },
      },
      required: ["query"],
    },
  },
];

const rawAppControlTools: FunctionDeclaration[] = [
  {
    name: "set_app_mode",
    description:
      "Switches the application between 'normal' (friendly companion mode), 'walking' (real-time blind walking assistance and path protector mode), 'navigation' (live location, camera, and microphone combined surroundings & transit navigation tracking crossed and nearest places), and 'music' (raw-microphone music & singing analysis companion — voice activated only).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        mode: {
          type: Type.STRING,
          description: "'normal', 'walking', 'navigation', or 'music'",
        },
      },
      required: ["mode"],
    },
  },
  {
    name: "manage_voice_cloning",
    description:
      "Controls the custom cloned voice TTS feature across the entire application. Use to disable cloned voice, enable an already-enrolled cloned voice, or start recording a new voice sample for cloning.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: "'enable', 'disable', or 're_enroll'",
        },
      },
      required: ["action"],
    },
  },
  {
    name: "scan_and_download_place",
    description:
      "Scans all around the current place (multi-angle camera views + 1-second microphone audio + GPS/landmarks), saves an Offline Place Pack inside the user's account, and downloads it as an offline file so reaching this place works instantaneously offline without internet.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        placeName: {
          type: Type.STRING,
          description: "Optional custom name for this place.",
        },
        exportFile: {
          type: Type.BOOLEAN,
          description: "Default true to also download a .bhuvanesh-place.json file.",
        },
      },
    },
  },
  {
    name: "list_downloaded_places",
    description:
      "Lists all places scanned and downloaded for instant offline recall.",
  },
  {
    name: "save_current_session",
    description:
      "Saves the current conversation session into the user's account (and optionally exports a session file) so future app opens remember and reply from this session.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: "Optional session title.",
        },
        exportFile: {
          type: Type.BOOLEAN,
          description: "Optional true to also download a .bhuvanesh-session.json file.",
        },
      },
    },
  },
  {
    name: "recall_previous_sessions",
    description:
      "Retrieves details of previously saved sessions from the user's account to answer questions about past conversations.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Optional keyword or place name to search saved sessions.",
        },
      },
    },
  },
  {
    name: "get_shareable_app_link",
    description:
      "Opens the Share & WhatsApp Private Link dialog so anyone can copy the link, send it via WhatsApp or any service, or open the app in a separate window.",
  },
  {
    name: "manage_private_link",
    description:
      "OWNER-ONLY: Creates, updates, rotates, activates/pauses, or deletes the shareable private invite link (?invite=...) used by anyone on WhatsApp or other services, or toggles privateLinkOnly access.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: "'upsert' (create or update), 'rotate' (generate a fresh private code), 'pause', 'activate', 'delete', or 'set_private_only'.",
        },
        linkId: {
          type: Type.STRING,
          description: "Custom private link slug/code (10-64 chars, letters, numbers, '-' or '_'). Leave blank to auto-generate or update the active link.",
        },
        label: {
          type: Type.STRING,
          description: "Human-readable label for this link (e.g. 'WhatsApp Friends Link').",
        },
        customGreetingTe: {
          type: Type.STRING,
          description: "Optional Telugu greeting shown to anyone who opens this private link.",
        },
        privateLinkOnly: {
          type: Type.BOOLEAN,
          description: "Optional boolean when toggling whether visitors must open the app via an active private link.",
        },
      },
    },
  },
  {
    name: "modify_application_as_owner",
    description:
      "OWNER-ONLY: Updates live application configuration (appTitle, welcomeBannerTe, accentTheme, customSystemPrompt, voiceRate, publicAppUrl, aiStudioUrl) or logs an AI Studio modification request when requested by a verified application owner.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        modificationPrompt: {
          type: Type.STRING,
          description: "The owner's natural language request describing what to modify in the app.",
        },
        appTitle: { type: Type.STRING, description: "Optional new app title." },
        welcomeBannerTe: { type: Type.STRING, description: "Optional new Telugu welcome greeting." },
        accentTheme: {
          type: Type.STRING,
          description: "Optional theme accent: 'amber', 'emerald', 'sky', or 'violet'.",
        },
        customSystemPrompt: {
          type: Type.STRING,
          description: "Optional custom AI instructions applied for all users.",
        },
        voiceRate: {
          type: Type.NUMBER,
          description: "Optional default speech speed between 0.6 and 1.8.",
        },
        publicAppUrl: { type: Type.STRING, description: "Optional HTTPS public app URL." },
        aiStudioUrl: {
          type: Type.STRING,
          description: "Optional Google AI Studio URL (https://aistudio.google.com/...).",
        },
      },
    },
  },
  {
    name: "open_ai_studio_for_owner",
    description:
      "OWNER-ONLY: Opens the Owner Studio panel with the direct link to Google AI Studio so verified application owners can edit or update the application code directly.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        changePrompt: {
          type: Type.STRING,
          description: "Optional prepared update prompt for the owner to paste in Google AI Studio.",
        },
      },
    },
  },
  {
    name: "generate_touch_cards",
    description:
      "Creates visual, thumb-friendly interactive Touch Icon Cards on Bhuvanesh's screen for study topics (అలంకార శాస్త్రం, సంస్కృత వ్యాకరణం, సంగీతం) OR real-world surroundings (camera, mic sounds, nearby landmarks) so he can tap cards to learn and explore.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        topicOrFocus: {
          type: Type.STRING,
          description: "Study topic, surroundings focus, or phone help query.",
        },
        category: {
          type: Type.STRING,
          description: "'study', 'surroundings', 'travel', or 'help'",
        },
      },
      required: ["topicOrFocus"],
    },
  },
];

const rawMusicTools: FunctionDeclaration[] = [
  {
    name: "calibrate_audio_latency",
    description:
      "Measures the mobile phone's exact speaker-to-raw-microphone round-trip audio latency for accurate beat and timing alignment.",
  },
  {
    name: "get_music_analysis_and_test",
    description:
      "Gets real-time analysis of Bhuvanesh's raw microphone voice: singing detection, pitch Hz, Western note, Carnatic Swara, Shruti stability, tone quality, vocal expression, BPM/laya, measured phone audio latency, and complete Singing Test scores & grade.",
  },
];

const deviceControlTools: FunctionDeclaration[] = rawDeviceControlTools.map((tool) => ({
  ...tool,
  behavior: Behavior.NON_BLOCKING,
}));

const workspaceMediaTools: FunctionDeclaration[] = rawWorkspaceMediaTools.map((tool) => ({
  ...tool,
  behavior: Behavior.NON_BLOCKING,
}));

const locationNavigationTools: FunctionDeclaration[] = rawLocationNavigationTools.map(
  (tool) => ({
    ...tool,
    behavior: Behavior.NON_BLOCKING,
  })
);

const knowledgeAndWebTools: FunctionDeclaration[] = rawKnowledgeAndWebTools.map(
  (tool) => ({
    ...tool,
    behavior: Behavior.NON_BLOCKING,
  })
);

const appControlTools: FunctionDeclaration[] = rawAppControlTools.map((tool) => ({
  ...tool,
  behavior: Behavior.NON_BLOCKING,
}));

const musicTools: FunctionDeclaration[] = rawMusicTools.map((tool) => ({
  ...tool,
  behavior: Behavior.NON_BLOCKING,
}));

// Synchronous tool list for standard generateContent in Cloned Voice mode and gemini-3.8-live
const syncClonedFunctionTools: FunctionDeclaration[] = [
  ...rawDeviceControlTools,
  ...rawWorkspaceMediaTools,
  ...rawLocationNavigationTools,
  ...rawKnowledgeAndWebTools,
  ...rawAppControlTools,
  ...rawMusicTools,
];

const CLIENT_COMMAND_TOOLS = new Set([
  "set_flashlight",
  "capture_screen_view",
  "switch_camera_lens",
  "dial_phone_number",
  "compose_whatsapp_message",
  "search_contacts",
  "compose_sms",
  "share_text",
  "read_clipboard",
  "copy_to_clipboard",
  "set_voice_timer",
  "get_device_status",
  "set_app_mode",
  "manage_voice_cloning",
  "play_spatial_cue",
  "control_navigation",
  "calibrate_audio_latency",
  "pick_files_from_manager",
  "inspect_workspace_files",
  "modify_or_convert_file",
  "save_file_to_manager",
  "export_conversation_history",
  "read_youtube_link",
  "get_youtube_history_and_taste",
  "search_and_open_youtube",
  "scan_and_download_place",
  "list_downloaded_places",
  "save_current_session",
  "recall_previous_sessions",
  "get_shareable_app_link",
  "manage_private_link",
  "modify_application_as_owner",
  "open_ai_studio_for_owner",
  "generate_touch_cards",
]);

interface GeocodeDetails {
  displayName: string;
  road: string | null;
  suburb: string | null;
  city: string | null;
}

async function reverseGeocodeDetails(
  lat: number,
  lon: number
): Promise<GeocodeDetails | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&accept-language=en`;
    const res = await fetch(url, {
      headers: { "User-Agent": "aistudio-build-sanskrit-walking-guide/1.0" },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      display_name?: string;
      address?: {
        road?: string;
        pedestrian?: string;
        footway?: string;
        neighbourhood?: string;
        suburb?: string;
        quarter?: string;
        village?: string;
        town?: string;
        city?: string;
        county?: string;
      };
    };
    const addr = data.address ?? {};
    const road = addr.road || addr.pedestrian || addr.footway || null;
    const suburb =
      addr.neighbourhood || addr.suburb || addr.quarter || addr.village || null;
    const city = addr.city || addr.town || addr.county || null;
    if (!data.display_name && !road && !suburb) return null;
    return {
      displayName:
        data.display_name || [road, suburb, city].filter(Boolean).join(", "),
      road,
      suburb,
      city,
    };
  } catch {
    return null;
  }
}

async function reverseGeocode(lat: number, lon: number): Promise<string | null> {
  const details = await reverseGeocodeDetails(lat, lon);
  return details?.displayName ?? null;
}

interface NearbyPoiItem {
  id: string;
  name: string;
  kind: string;
  lat: number;
  lon: number;
  distanceM: number;
  bearingDeg: number;
}

const overpassCache = new Map<
  string,
  { at: number; items: Array<{ id: string; name: string; kind: string; lat: number; lon: number }> }
>();

async function fetchSurroundingLandmarksOverpass(
  lat: number,
  lon: number,
  radiusM = 280
): Promise<NearbyPoiItem[]> {
  const bucketKey = `${lat.toFixed(3)},${lon.toFixed(3)},${radiusM >= 450 ? "wide" : "near"}`;
  const cached = overpassCache.get(bucketKey);
  let rawItems: Array<{
    id: string;
    name: string;
    kind: string;
    lat: number;
    lon: number;
  }> = [];

  if (cached && Date.now() - cached.at < 20_000) {
    rawItems = cached.items;
  } else {
    try {
      const q = `[out:json][timeout:4];(node["name"](around:${radiusM},${lat},${lon});way["name"]["amenity"](around:${radiusM},${lat},${lon});way["name"]["shop"](around:${radiusM},${lat},${lon});way["name"]["highway"~"primary|secondary|tertiary|trunk"](around:${radiusM},${lat},${lon}););out center 25;`;
      const res = await fetch("https://overpass-api.de/api/interpreter", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "aistudio-build-sanskrit-walking-guide/1.0",
        },
        body: `data=${encodeURIComponent(q)}`,
        signal: AbortSignal.timeout(4200),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          elements?: Array<{
            type?: string;
            id?: number;
            lat?: number;
            lon?: number;
            center?: { lat: number; lon: number };
            tags?: Record<string, string>;
          }>;
        };
        const seenNames = new Set<string>();
        for (const el of json.elements ?? []) {
          const tags = el.tags ?? {};
          const name = (tags["name:te"] || tags["name:en"] || tags.name || "").trim();
          const pLat = el.lat ?? el.center?.lat;
          const pLon = el.lon ?? el.center?.lon;
          if (!name || pLat == null || pLon == null) continue;
          const normKey = name.toLowerCase();
          if (seenNames.has(normKey)) continue;
          seenNames.add(normKey);
          const kind =
            tags.amenity ||
            tags.shop ||
            tags.railway ||
            tags.tourism ||
            tags.leisure ||
            (tags.highway === "bus_stop" ? "bus_stop" : tags.highway) ||
            "landmark";
          rawItems.push({
            id: `${el.type ?? "n"}_${el.id ?? normKey}`,
            name,
            kind,
            lat: pLat,
            lon: pLon,
          });
        }
        overpassCache.set(bucketKey, { at: Date.now(), items: rawItems });
        if (overpassCache.size > 40) {
          const oldest = overpassCache.keys().next().value;
          if (oldest) overpassCache.delete(oldest);
        }
      }
    } catch {
      // ignore Overpass timeout/network errors
    }
  }

  return rawItems
    .map((item) => ({
      ...item,
      distanceM: Math.round(haversineMeters(lat, lon, item.lat, item.lon)),
      bearingDeg: computeBearingDeg(lat, lon, item.lat, item.lon),
    }))
    .sort((a, b) => a.distanceM - b.distanceM);
}

function relativeDirectionLabel(
  headingDeg: number | null | undefined,
  bearingDeg: number
): { labelTe: string; labelEn: string; pan: number } {
  if (headingDeg == null || Number.isNaN(headingDeg)) {
    const c = degreesToCardinal(bearingDeg);
    return { labelTe: c.te, labelEn: c.en, pan: 0 };
  }
  const delta = ((bearingDeg - headingDeg + 540) % 360) - 180;
  const abs = Math.abs(delta);
  if (abs <= 35) return { labelTe: "ముందువైపు", labelEn: "ahead", pan: 0 };
  if (abs >= 135) return { labelTe: "వెనుకవైపు", labelEn: "behind", pan: 0 };
  if (delta > 35 && delta < 135) {
    return {
      labelTe: "కుడివైపు",
      labelEn: "on your right",
      pan: Math.min(0.9, delta / 110),
    };
  }
  return {
    labelTe: "ఎడమవైపు",
    labelEn: "on your left",
    pan: Math.max(-0.9, delta / 110),
  };
}

async function searchPlaceNear(
  query: string,
  lat: number,
  lon: number
): Promise<Array<{ name: string; lat: number; lon: number; distanceM: number }>> {
  try {
    const delta = 0.08;
    const viewbox = `${lon - delta},${lat + delta},${lon + delta},${lat - delta}`;
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(query)}&viewbox=${viewbox}&bounded=0&limit=5&accept-language=en`;
    const res = await fetch(url, {
      headers: { "User-Agent": "aistudio-build-sanskrit-walking-guide/1.0" },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const items = (await res.json()) as Array<{
      display_name: string;
      lat: string;
      lon: string;
    }>;
    return items
      .map((item) => {
        const pLat = Number(item.lat);
        const pLon = Number(item.lon);
        return {
          name: item.display_name,
          lat: pLat,
          lon: pLon,
          distanceM: Math.round(haversineMeters(lat, lon, pLat, pLon)),
        };
      })
      .sort((a, b) => a.distanceM - b.distanceM);
  } catch {
    return [];
  }
}

interface RouteWaypoint {
  lat: number;
  lon: number;
  instruction: string;
  cardinal: { en: string; te: string };
  distanceMeters: number;
  bearingDeg: number | null;
}

async function fetchOsrmFootRoute(
  fromLat: number,
  fromLon: number,
  toLat: number,
  toLon: number,
  currentHeadingDeg?: number | null
): Promise<{
  distanceMeters: number;
  durationMinutes: number;
  steps: string[];
  waypoints: RouteWaypoint[];
} | null> {
  try {
    const url = `https://router.project-osrm.org/route/v1/foot/${fromLon},${fromLat};${toLon},${toLat}?steps=true&overview=false`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      routes?: Array<{
        distance: number;
        duration: number;
        legs?: Array<{
          steps?: Array<{
            distance: number;
            name?: string;
            maneuver?: {
              type?: string;
              modifier?: string;
              bearing_after?: number;
              location?: [number, number];
            };
          }>;
        }>;
      }>;
    };
    const route = data.routes?.[0];
    if (!route) return null;
    const rawSteps = route.legs?.[0]?.steps ?? [];
    const steps: string[] = [];
    const waypoints: RouteWaypoint[] = [];
    for (let i = 0; i < rawSteps.length; i++) {
      const s = rawSteps[i];
      const bearing = s.maneuver?.bearing_after ?? null;
      const cardinal =
        bearing != null ? degreesToCardinal(bearing) : { en: "Ahead", te: "ముందుకు" };
      const street = s.name ? ` along ${s.name}` : "";
      const dist = Math.round(s.distance);
      let stepText: string;
      if (i === 0 && bearing != null) {
        const cue = relativeTurnCue(currentHeadingDeg, bearing);
        stepText = `First: ${cue} (${cardinal.en} / ${cardinal.te})${street} for about ${dist} meters.`;
      } else {
        const mod = s.maneuver?.modifier ? `${s.maneuver.modifier} ` : "";
        const mType = s.maneuver?.type ?? "continue";
        stepText = `Then ${mType} ${mod}${bearing != null ? `towards ${cardinal.en} (${cardinal.te})` : ""}${street} for ${dist} meters.`;
      }
      if (i < 8) {
        steps.push(stepText);
      }
      const loc = s.maneuver?.location;
      if (Array.isArray(loc) && loc.length === 2) {
        waypoints.push({
          lat: Number(loc[1]),
          lon: Number(loc[0]),
          instruction: stepText,
          cardinal,
          distanceMeters: dist,
          bearingDeg: bearing,
        });
      }
    }
    return {
      distanceMeters: Math.round(route.distance),
      durationMinutes: Math.max(1, Math.round(route.duration / 60)),
      steps,
      waypoints,
    };
  } catch {
    return null;
  }
}

const modelCooldownUntil = new Map<string, number>();
let lastCooldownWarnAt = 0;

function isModelInCooldown(model: string): boolean {
  const until = modelCooldownUntil.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    modelCooldownUntil.delete(model);
    return false;
  }
  return true;
}

function isQuotaOrRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return (
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.toLowerCase().includes("quota")
  );
}

function markModelCooldownIfRateLimited(model: string, err: unknown): boolean {
  if (!isQuotaOrRateLimitError(err)) return false;
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const isDailyExhaustion =
    msg.includes("PerDay") || msg.includes("GenerateRequestsPerDay");
  let cooldownMs = isDailyExhaustion ? 10 * 60 * 1000 : 15_000;
  const retryMatch = msg.match(/"retryDelay"\s*:\s*"(\d+)s"/);
  if (retryMatch) {
    const secs = Number(retryMatch[1]);
    if (Number.isFinite(secs) && secs > 0) {
      if (secs > 60 || isDailyExhaustion) {
        cooldownMs = Math.min(Math.max(secs * 1000, 120_000), 15 * 60 * 1000);
      } else {
        cooldownMs = Math.max(secs * 1000, 15_000);
      }
    }
  }
  modelCooldownUntil.set(model, Date.now() + cooldownMs);
  const now = Date.now();
  if (now - lastCooldownWarnAt > 15_000) {
    lastCooldownWarnAt = now;
    console.warn(
      `Model ${model} hit rate/quota limit (429); cooling down for ${Math.round(cooldownMs / 1000)}s.`
    );
  }
  return true;
}

function formatReadableApiError(err: unknown, fallback = "Assistant request failed."): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  if (isQuotaOrRateLimitError(err)) {
    return "API request quota is temporarily exceeded. If you are on a free-tier key, you can select a billing-enabled API key in Settings > Secrets, or wait a bit and tap again.";
  }
  if (
    raw.includes("403") ||
    raw.includes("PERMISSION_DENIED") ||
    raw.includes("API_KEY_INVALID")
  ) {
    return "API key permission denied or invalid. Please check your API key in Settings > Secrets.";
  }
  if (
    raw.includes("503") ||
    raw.includes("504") ||
    raw.includes("UNAVAILABLE") ||
    raw.includes("DEADLINE_EXCEEDED")
  ) {
    return "Assistant service is temporarily busy. Please tap once to try again.";
  }
  if (raw.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string } };
      if (parsed?.error?.message) {
        return parsed.error.message.split("\n")[0];
      }
    } catch {
      // ignore JSON parse failure
    }
  }
  return raw || fallback;
}

async function executeWebSearch(
  apiKey: string,
  query: string,
  sensors?: SensorSnapshot,
  includeLocation = false
): Promise<{
  answer: string;
  sources: Array<{ title: string; uri: string }>;
}> {
  const ai = createFastRestAiClient(apiKey);
  const nowStr = new Date().toISOString();
  let locationCtx = "";
  if (includeLocation && sensors) {
    if (sensors.address) {
      locationCtx += ` User address/area: ${sensors.address}.`;
    }
    if (sensors.latitude != null && sensors.longitude != null) {
      locationCtx += ` Coordinates: (${sensors.latitude.toFixed(4)}, ${sensors.longitude.toFixed(4)}).`;
    }
  }
  const fullPrompt = `Current UTC date/time: ${nowStr}.${locationCtx}\nProvide accurate, verified, concise real-time facts answering this query so an assistant can speak the answer cleanly in Telugu: ${query}`;

  const candidateModels = ["gemini-3.1-flash-lite", "gemini-4-hydrogen"];
  const models = candidateModels.filter((m) => !isModelInCooldown(m));
  if (models.length === 0) {
    models.push("gemini-3.1-flash-lite");
  }
  let lastErr: unknown = null;
  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    if (i > 0) {
      await new Promise((r) => setTimeout(r, 150));
    }
    try {
      const response = await ai.models.generateContent({
        model,
        contents: fullPrompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });
      const chunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources = chunks
        .map((c) => ({
          title: c.web?.title ?? "",
          uri: c.web?.uri ?? "",
        }))
        .filter((s) => s.title || s.uri)
        .slice(0, 4);
      const answer = response.text?.trim() || "Found relevant web results.";
      return { answer, sources };
    } catch (err) {
      markModelCooldownIfRateLimited(model, err);
      lastErr = err;
    }
  }
  throw lastErr ?? new Error("Web search returned no result.");
}

async function fallbackSearchPlaceText(
  apiKey: string,
  prompt: string
): Promise<string> {
  try {
    const res = await executeWebSearch(apiKey, prompt);
    return res.answer;
  } catch {
    return "Search details for that place could not be resolved right now; try asking again with a nearby landmark name.";
  }
}

function createServerAiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function createFastRestAiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      timeout: 20000,
      retryOptions: {
        attempts: 2,
      },
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function wrapPcmAsWav(pcm: Buffer, sampleRate: number): Buffer {
  const byteLength = pcm.byteLength;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + byteLength, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28); // byte rate (mono 16-bit)
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write("data", 36);
  header.writeUInt32LE(byteLength, 40);
  return Buffer.concat([header, pcm]);
}

function extractPcmFromWavOrRaw(audioBytes: Buffer): Buffer {
  if (
    audioBytes.byteLength > 44 &&
    audioBytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    audioBytes.subarray(8, 12).toString("ascii") === "WAVE"
  ) {
    return audioBytes.subarray(44);
  }
  return audioBytes;
}

function cleanTextForTts(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[*_`#>~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function analyzeVoiceSample(
  ai: GoogleGenAI,
  wavBase64: string
): Promise<{
  baseVoice: "Puck" | "Charon" | "Kore" | "Fenrir" | "Zephyr";
  stylePrompt: string;
  gender: "male" | "female" | "neutral";
  summary: string;
}> {
  const models = ["gemini-3.1-flash-lite", "gemini-4-hydrogen"].filter(
    (m) => !isModelInCooldown(m)
  );
  if (models.length === 0) {
    models.push("gemini-3.1-flash-lite");
  }
  for (const model of models) {
    try {
      const resp = await ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  mimeType: "audio/wav",
                  data: wavBase64,
                },
              },
              {
                text: `Analyze this speaker's natural voice characteristics for custom TTS voice design/persona matching.
Return STRICT JSON with exactly these fields:
{
  "gender": "male" | "female" | "neutral",
  "baseVoice": "Puck" | "Charon" | "Kore" | "Fenrir" | "Zephyr",
  "stylePrompt": "Concise 15-30 word vocal delivery & timbre prompt matching their pitch, warmth, cadence, Indian Telugu/Sanskrit accent, resonance, and speaking speed",
  "summary": "Brief 8-14 word summary of the voice tone"
}
Guide for baseVoice: Puck (bright/energetic male/neutral), Charon (deep calm male), Fenrir (warm expressive male), Kore (clear warm female), Zephyr (soft gentle bright).`,
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
        },
      });
      const parsed = JSON.parse(resp.text ?? "{}") as {
        gender?: string;
        baseVoice?: string;
        stylePrompt?: string;
        summary?: string;
      };
      const validVoices = new Set(["Puck", "Charon", "Kore", "Fenrir", "Zephyr"]);
      const baseVoice = validVoices.has(parsed.baseVoice ?? "")
        ? (parsed.baseVoice as "Puck" | "Charon" | "Kore" | "Fenrir" | "Zephyr")
        : parsed.gender === "female"
          ? "Kore"
          : "Charon";
      return {
        baseVoice,
        stylePrompt:
          parsed.stylePrompt?.trim() ||
          "Warm, calm, clear natural South Indian Telugu conversational voice with steady gentle pacing",
        gender:
          parsed.gender === "female"
            ? "female"
            : parsed.gender === "neutral"
              ? "neutral"
              : "male",
        summary: parsed.summary?.trim() || "Natural warm conversational voice",
      };
    } catch (err) {
      markModelCooldownIfRateLimited(model, err);
    }
  }
  return {
    baseVoice: "Charon",
    stylePrompt:
      "Warm, calm, clear natural South Indian Telugu conversational voice with steady gentle pacing",
    gender: "male",
    summary: "Warm conversational Telugu voice",
  };
}

async function synthesizeUnaryWavWithProfile(
  ai: GoogleGenAI,
  text: string,
  profile: ClonedVoiceProfile,
  mode: AppMode = "normal"
): Promise<Buffer> {
  const spokenText = cleanTextForTts(text);
  if (!spokenText) {
    throw new Error("Empty text for speech synthesis.");
  }
  const deliveryHint =
    mode === "walking"
      ? `${profile.stylePrompt}. Speak softly, calmly, and clearly in simple everyday Telugu.`
      : mode === "navigation"
        ? `${profile.stylePrompt}. Speak clearly, concisely, and warmly in natural everyday Telugu for live travel navigation.`
        : mode === "music"
          ? `${profile.stylePrompt}. Speak and sing expressively with warm human musical phrasing, gentle melodic flow when singing swaras or lyrics, and encouraging studio warmth.`
          : `${profile.stylePrompt}. Speak naturally, warmly, and clearly.`;

  if (
    (profile.method === "replicated_id" || profile.method === "prompted_id") &&
    profile.voiceId
  ) {
    try {
      const interaction = await ai.interactions.create({
        model: "gemini-3.8-flash-lite-tts",
        input: [
          {
            type: "text",
            text: spokenText,
            annotations: [{ type: "speech_metadata", style: deliveryHint }],
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [{ language: "te-IN", voice: profile.voiceId }],
        },
      });
      if (interaction.output_audio?.data) {
        return Buffer.from(interaction.output_audio.data, "base64");
      }
    } catch {
      // Fallback below
    }
  }

  const preferredTts = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"];
  const readyTts = preferredTts.filter((m) => !isModelInCooldown(m));
  const baseTtsModels = readyTts.length > 0 ? readyTts : preferredTts;
  const unaryAttempts: Array<{
    model: string;
    waitMs: number;
    withMetadata: boolean;
  }> = [];
  baseTtsModels.forEach((model, idx) => {
    unaryAttempts.push({ model, waitMs: idx === 0 ? 0 : 120, withMetadata: true });
    unaryAttempts.push({ model, waitMs: 0, withMetadata: false });
  });

  let lastErr: unknown = null;
  for (const attempt of unaryAttempts) {
    if (attempt.waitMs > 0) {
      await new Promise((r) => setTimeout(r, attempt.waitMs));
    }
    try {
      const part: Part = attempt.withMetadata
        ? { text: spokenText, speechMetadata: { style: deliveryHint } }
        : { text: spokenText };
      const resp = await ai.models.generateContent({
        model: attempt.model,
        contents: [{ role: "user", parts: [part] }],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: profile.baseVoice || "Charon",
              },
            },
          },
        },
      });
      const b64 = resp.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (b64) {
        return Buffer.from(b64, "base64");
      }
    } catch (err) {
      lastErr = err;
      markModelCooldownIfRateLimited(attempt.model, err);
      const msgStr = err instanceof Error ? err.message : String(err);
      const canContinue =
        msgStr.includes("400") ||
        msgStr.includes("INVALID_ARGUMENT") ||
        msgStr.includes("503") ||
        msgStr.includes("504") ||
        msgStr.includes("DEADLINE_EXCEEDED") ||
        msgStr.includes("UNAVAILABLE") ||
        msgStr.includes("high demand") ||
        msgStr.includes("timeout") ||
        isQuotaOrRateLimitError(err);
      if (!canContinue) {
        throw err;
      }
    }
  }
  throw lastErr ?? new Error("TTS synthesis returned no audio.");
}

async function* streamPcmWithProfile(
  ai: GoogleGenAI,
  text: string,
  profile: ClonedVoiceProfile,
  mode: AppMode,
  signal?: AbortSignal
): AsyncGenerator<Buffer> {
  const spokenText = cleanTextForTts(text);
  if (!spokenText) return;

  const deliveryHint =
    mode === "walking"
      ? `${profile.stylePrompt}. Speak softly, calmly, and clearly in simple everyday Telugu.`
      : mode === "navigation"
        ? `${profile.stylePrompt}. Speak clearly, concisely, and warmly in natural everyday Telugu for live travel navigation.`
        : mode === "music"
          ? `${profile.stylePrompt}. Speak and sing expressively with warm human musical phrasing, gentle melodic flow when singing swaras or lyrics, and encouraging studio warmth.`
          : `${profile.stylePrompt}. Speak naturally, warmly, and clearly.`;

  if (
    (profile.method === "replicated_id" || profile.method === "prompted_id") &&
    profile.voiceId
  ) {
    try {
      const stream = await ai.interactions.create({
        model: "gemini-3.8-flash-lite-tts",
        input: [
          {
            type: "text",
            text: spokenText,
            annotations: [{ type: "speech_metadata", style: deliveryHint }],
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [{ language: "te-IN", voice: profile.voiceId }],
        },
        stream: true,
      });
      let yieldedAny = false;
      for await (const event of stream) {
        if (signal?.aborted) return;
        if (event.event_type === "step.delta" && event.delta.type === "audio") {
          if (event.delta.data) {
            yieldedAny = true;
            yield Buffer.from(event.delta.data, "base64");
          }
        }
      }
      if (yieldedAny) return;
    } catch {
      // Fallback below
    }
  }

  // Streaming Voice Design: high-throughput gemini-3.8-flash-lite-tts first, gemini-3.8-flash-tts fallback
  const preferredStreamTts = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"];
  const readyStreamTts = preferredStreamTts.filter((m) => !isModelInCooldown(m));
  const streamModels = readyStreamTts.length > 0 ? readyStreamTts : preferredStreamTts;
  const ttsAttempts: Array<{
    model: string;
    waitMs: number;
    withMetadata: boolean;
  }> = [];
  streamModels.forEach((model, idx) => {
    ttsAttempts.push({ model, waitMs: idx === 0 ? 0 : 120, withMetadata: true });
    ttsAttempts.push({ model, waitMs: 0, withMetadata: false });
  });

  let yieldedAny = false;
  let lastTtsErr: unknown = null;

  for (const attempt of ttsAttempts) {
    if (attempt.waitMs > 0) {
      await new Promise((r) => setTimeout(r, attempt.waitMs));
    }
    if (signal?.aborted) return;
    try {
      const part: Part = attempt.withMetadata
        ? { text: spokenText, speechMetadata: { style: deliveryHint } }
        : { text: spokenText };
      const responseStream = await ai.models.generateContentStream({
        model: attempt.model,
        contents: [{ role: "user", parts: [part] }],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: profile.baseVoice || "Charon",
              },
            },
          },
        },
      });

      for await (const chunk of responseStream) {
        if (signal?.aborted) return;
        const data = chunk.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (data) {
          yieldedAny = true;
          yield Buffer.from(data, "base64");
        }
      }
      if (yieldedAny) return;
    } catch (ttsErr) {
      lastTtsErr = ttsErr;
      markModelCooldownIfRateLimited(attempt.model, ttsErr);
      const msgStr =
        ttsErr instanceof Error ? ttsErr.message : String(ttsErr);
      const canContinue =
        msgStr.includes("400") ||
        msgStr.includes("INVALID_ARGUMENT") ||
        msgStr.includes("503") ||
        msgStr.includes("504") ||
        msgStr.includes("DEADLINE_EXCEEDED") ||
        msgStr.includes("UNAVAILABLE") ||
        msgStr.includes("high demand") ||
        msgStr.includes("timeout") ||
        isQuotaOrRateLimitError(ttsErr);
      if (!canContinue || yieldedAny) {
        throw ttsErr;
      }
    }
  }

  if (!yieldedAny && !signal?.aborted) {
    try {
      const wav = await synthesizeUnaryWavWithProfile(ai, spokenText, profile, mode);
      const pcm = extractPcmFromWavOrRaw(wav);
      if (pcm.byteLength > 0) {
        yield pcm;
        return;
      }
    } catch (unaryErr) {
      throw unaryErr ?? lastTtsErr;
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: "25mb" }));
  const port = Number(process.env.PORT) || 3000;

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.post("/api/voice/clone", async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({ error: "GEMINI_API_KEY is not configured." });
      return;
    }

    const { wavBase64, displayName } = (req.body ?? {}) as {
      wavBase64?: string;
      displayName?: string;
    };

    if (!wavBase64 || typeof wavBase64 !== "string" || wavBase64.length < 100) {
      res.status(400).json({ error: "Valid WAV voice sample is required." });
      return;
    }

    const ai = createFastRestAiClient(apiKey);
    const analysis = await analyzeVoiceSample(ai, wavBase64);
    const profileId = `cv_${Date.now()}`;
    const welcomeText =
      "నమస్కారం భువనేష్! మీ కస్టమ్ వాయిస్ క్లోన్ సిద్ధమైంది. ఇకనుంచి ఈ యాప్‌లోని ప్రతీ పని, వాకింగ్ గైడ్, సంస్కృత చర్చలన్నీ మీ కొత్త గొంతుతోనే మాట్లాడతాను.";

    let profile: ClonedVoiceProfile | null = null;
    let welcomeWav: Buffer | null = null;

    // Synthesize custom voice persona directly via Gemini 3.8 Voice Design (gemini-3.8-flash-tts).
    // Note: Server-stored voice enrollment (ai.voices.create) is only invoked if explicitly opted-in.
    if (process.env.ENABLE_NATIVE_VOICE_CLONING === "true") {
      try {
        const created = await ai.voices.create({
          store: true,
          voice: {
            type: "replicated",
            display_name: displayName || "Bhuvanesh Cloned Voice",
            language_code: "te-IN",
            gender: analysis.gender,
            replicated: {
              source_audio: { data: wavBase64, mime_type: "audio/wav" },
              consent_audio: { data: wavBase64, mime_type: "audio/wav" },
            },
          },
        });
        const voiceId = created.id || created.key;
        if (voiceId) {
          const candidate: ClonedVoiceProfile = {
            id: profileId,
            method: "replicated_id",
            voiceId,
            baseVoice: analysis.baseVoice,
            stylePrompt: analysis.stylePrompt,
            summary: analysis.summary,
            createdAt: new Date().toISOString(),
          };
          welcomeWav = await synthesizeUnaryWavWithProfile(
            ai,
            welcomeText,
            candidate,
            "normal"
          );
          profile = candidate;
        }
      } catch {
        // Silently fall through to Acoustic Voice Design below
      }
    }

    if (!profile) {
      try {
        const candidate: ClonedVoiceProfile = {
          id: profileId,
          method: "voice_design",
          baseVoice: analysis.baseVoice,
          stylePrompt: analysis.stylePrompt,
          summary: analysis.summary,
          createdAt: new Date().toISOString(),
        };
        welcomeWav = await synthesizeUnaryWavWithProfile(
          ai,
          welcomeText,
          candidate,
          "normal"
        );
        profile = candidate;
      } catch (finalErr) {
        const cleanMsg = formatReadableApiError(
          finalErr,
          "Voice cloning synthesis failed."
        );
        console.error("Voice cloning TTS synthesis failed:", cleanMsg);
        res.status(502).json({
          error: cleanMsg,
        });
        return;
      }
    }

    res.json({
      ok: true,
      profile,
      welcomeWavBase64: welcomeWav ? welcomeWav.toString("base64") : null,
    });
  });

  app.post("/api/voice/tts", async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({ error: "GEMINI_API_KEY is not configured." });
      return;
    }

    const { text, profile, mode } = (req.body ?? {}) as {
      text?: string;
      profile?: ClonedVoiceProfile;
      mode?: AppMode;
    };

    if (!text || !profile) {
      res.status(400).json({ error: "text and profile are required." });
      return;
    }

    try {
      const ai = createFastRestAiClient(apiKey);
      const wav = await synthesizeUnaryWavWithProfile(
        ai,
        text,
        profile,
        mode === "walking"
          ? "walking"
          : mode === "navigation"
            ? "navigation"
            : mode === "music"
              ? "music"
              : "normal"
      );
      res.json({
        ok: true,
        wavBase64: wav.toString("base64"),
      });
    } catch (err) {
      const cleanMsg = formatReadableApiError(err, "TTS failed.");
      console.error("/api/voice/tts error:", cleanMsg);
      res.status(502).json({
        error: cleanMsg,
      });
    }
  });

  // ---- File Analysis, Format Conversion & Theme Customization ----
  app.post("/api/files/analyze", async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({ error: "GEMINI_API_KEY is not configured." });
      return;
    }

    const {
      name,
      mimeType,
      category,
      textContent,
      base64Data,
      audioAnalysis,
      extractedYoutubeLinks,
    } = (req.body ?? {}) as {
      name?: string;
      mimeType?: string;
      category?: string;
      textContent?: string;
      base64Data?: string;
      audioAnalysis?: Record<string, unknown>;
      extractedYoutubeLinks?: string[];
    };

    if (!name) {
      res.status(400).json({ error: "File name is required." });
      return;
    }

    try {
      const ai = createFastRestAiClient(apiKey);
      const parts: Part[] = [];

      if (textContent && textContent.trim().length > 0) {
        const truncatedText =
          textContent.length > 60_000
            ? `${textContent.slice(0, 60_000)}\n...[truncated]`
            : textContent;
        parts.push({
          text: `File Name: ${name}\nMIME: ${mimeType || "text/plain"}\nCategory: ${category || "text"}\nDetected YouTube Links: ${(extractedYoutubeLinks ?? []).join(", ") || "none"}\n\nFULL TEXT CONTENT:\n${truncatedText}`,
        });
      } else if (base64Data) {
        const cleanMime =
          mimeType && mimeType !== "application/octet-stream"
            ? mimeType
            : category === "audio"
              ? "audio/wav"
              : category === "image"
                ? "image/png"
                : "application/pdf";
        parts.push({
          inlineData: {
            mimeType: cleanMime,
            data: base64Data,
          },
        });
        parts.push({
          text: `File Name: ${name}\nMIME: ${cleanMime}\nCategory: ${category || "file"}\nLocal Audio Telemetry: ${audioAnalysis ? JSON.stringify(audioAnalysis) : "none"}`,
        });
      } else {
        parts.push({
          text: `File Name: ${name}\nMIME: ${mimeType || "unknown"}\nCategory: ${category || "other"}`,
        });
      }

      parts.push({
        text: `Thoroughly inspect this file so an AI voice companion knows EVERYTHING inside it.
- If it is a text/code/document file: extract structure, key facts, theme/styling tokens, links, and complete details.
- If it is an audio file: transcribe spoken speech or lyrics, identify language, speakers, singing/pitch/tempo/raga/instruments/ambient sounds, and mood/expression.
- If it is an image or PDF: describe all visible details and extract all text.
Return STRICT JSON:
{
  "summary": "Clear 2-3 sentence summary of everything in this file",
  "fullUnderstanding": "Comprehensive detailed breakdown of all text, audio speech/lyrics/sounds, sections, or themes inside the file"
}`,
      });

      const resp = await ai.models.generateContent({
        model: "gemini-3.1-flash-lite",
        contents: [{ role: "user", parts }],
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });

      const parsed = JSON.parse(resp.text ?? "{}") as {
        summary?: string;
        fullUnderstanding?: string;
      };
      res.json({
        ok: true,
        summary: parsed.summary || `Analyzed ${name}.`,
        fullUnderstanding: parsed.fullUnderstanding || parsed.summary || "",
      });
    } catch (err) {
      const cleanMsg = formatReadableApiError(err, "File analysis failed.");
      res.status(502).json({ error: cleanMsg });
    }
  });

  app.post("/api/files/transform", async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({ error: "GEMINI_API_KEY is not configured." });
      return;
    }

    const {
      name,
      mimeType,
      textContent,
      targetFormat,
      themeName,
      instructions,
    } = (req.body ?? {}) as {
      name?: string;
      mimeType?: string;
      textContent?: string;
      targetFormat?: string;
      themeName?: string;
      instructions?: string;
    };

    if (!name || !targetFormat) {
      res.status(400).json({ error: "name and targetFormat are required." });
      return;
    }

    try {
      const ai = createFastRestAiClient(apiKey);
      const cleanExt = targetFormat.replace(/^\./, "").toLowerCase();
      const baseStem = name.replace(/\.[^.]+$/, "");
      const defaultMimeByExt: Record<string, string> = {
        txt: "text/plain",
        md: "text/markdown",
        html: "text/html",
        css: "text/css",
        json: "application/json",
        csv: "text/csv",
        xml: "application/xml",
        svg: "image/svg+xml",
        rtf: "application/rtf",
        doc: "application/msword",
        pdf: "application/pdf",
      };

      const prompt = `Convert and/or customize this file cleanly.
Original file: ${name} (${mimeType || "text/plain"})
Target format: .${cleanExt}
Requested theme customization: ${themeName || "clean accessible modern theme"}
User instructions: ${instructions || "Convert format cleanly preserving all data and improving visual theme where applicable."}

Source content:
${(textContent || "").slice(0, 55_000)}

Rules:
- Produce complete, valid output content for .${cleanExt} (for 'pdf', produce clean well-structured plain text ready for PDF page layout; for 'html', include clean embedded <style> CSS with the requested theme; for 'doc', produce clean HTML Word-compatible markup or RTF).
- Return STRICT JSON:
{
  "newFileName": "${baseStem}.${cleanExt}",
  "newMimeType": "${defaultMimeByExt[cleanExt] || "text/plain"}",
  "contentText": "the complete converted/modified file contents",
  "summary": "1-2 sentence explanation of what was changed or converted"
}`;

      const resp = await ai.models.generateContent({
        model: "gemini-3.1-flash-lite",
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });

      const parsed = JSON.parse(resp.text ?? "{}") as {
        newFileName?: string;
        newMimeType?: string;
        contentText?: string;
        summary?: string;
      };
      res.json({
        ok: true,
        newFileName: parsed.newFileName || `${baseStem}.${cleanExt}`,
        newMimeType:
          parsed.newMimeType || defaultMimeByExt[cleanExt] || "text/plain",
        contentText: parsed.contentText ?? textContent ?? "",
        summary: parsed.summary || `Converted ${name} to .${cleanExt}.`,
      });
    } catch (err) {
      const cleanMsg = formatReadableApiError(err, "File conversion failed.");
      res.status(502).json({ error: cleanMsg });
    }
  });

  // ---- Offline Place Pack Scanner & Builder ----
  app.post("/api/places/build-pack", async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    const {
      placeName,
      latitude,
      longitude,
      address,
      nearbyPlaces,
      ambientAudioSummary,
      views,
    } = (req.body ?? {}) as {
      placeName?: string;
      latitude?: number;
      longitude?: number;
      address?: string;
      nearbyPlaces?: string[];
      ambientAudioSummary?: string;
      views?: Array<{ direction?: string; jpegBase64?: string; headingDeg?: number }>;
    };

    const lat = typeof latitude === "number" ? latitude : 0;
    const lon = typeof longitude === "number" ? longitude : 0;
    let resolvedAddress = (address || "").trim();
    let overpassLandmarks: string[] = Array.isArray(nearbyPlaces)
      ? nearbyPlaces.slice(0, 15)
      : [];

    if ((lat !== 0 || lon !== 0) && (!resolvedAddress || overpassLandmarks.length === 0)) {
      const [geoRes, poiRes] = await Promise.allSettled([
        resolvedAddress ? Promise.resolve(null) : reverseGeocodeDetails(lat, lon),
        overpassLandmarks.length > 0
          ? Promise.resolve([])
          : fetchSurroundingLandmarksOverpass(lat, lon, 320),
      ]);
      if (geoRes.status === "fulfilled" && geoRes.value) {
        resolvedAddress = geoRes.value.displayName;
      }
      if (poiRes.status === "fulfilled" && poiRes.value.length > 0) {
        overpassLandmarks = poiRes.value
          .slice(0, 12)
          .map((p) => `${p.name} (${p.kind}, ${p.distanceM}m)`);
      }
    }

    const fallbackName =
      (placeName || "").trim() ||
      resolvedAddress.split(",")[0]?.trim() ||
      (lat !== 0 ? `Place ${lat.toFixed(4)}, ${lon.toFixed(4)}` : "Scanned Place");

    if (!apiKey) {
      res.json({
        ok: true,
        pack: {
          name: fallbackName,
          address: resolvedAddress,
          radiusMeters: 75,
          overviewTe: `${fallbackName} ఆఫ్‌లైన్ ప్లేస్ ప్యాక్ సేవ్ అయింది.`,
          overviewEn: `Offline place pack saved for ${fallbackName}.`,
          ambientAudioNotes: ambientAudioSummary || "Quiet surroundings",
          landmarks: overpassLandmarks,
          hazards: [],
          directionalViews: {
            center: resolvedAddress || fallbackName,
          },
        },
      });
      return;
    }

    try {
      const ai = createFastRestAiClient(apiKey);
      const parts: Part[] = [];
      const cleanViews = Array.isArray(views) ? views.slice(0, 5) : [];
      for (const v of cleanViews) {
        if (v.jpegBase64) {
          parts.push({
            inlineData: {
              mimeType: "image/jpeg",
              data: v.jpegBase64,
            },
          });
          parts.push({
            text: `Captured camera frame direction: ${v.direction || "center"} (compass heading ${v.headingDeg ?? "unknown"} deg).`,
          });
        }
      }

      parts.push({
        text: `Build a complete, accurate OFFLINE PLACE KNOWLEDGE PACK from these scanned surroundings so a blind/accessible AI companion can answer ANY question about this place instantaneously with zero internet whenever Bhuvanesh arrives here again.

Custom/Suggested Name: ${fallbackName}
GPS Coordinates: ${lat}, ${lon}
Resolved Address: ${resolvedAddress || "unknown"}
Nearby Map Landmarks: ${overpassLandmarks.join(" | ") || "none"}
1-Second Mic / Ambient Sound Baseline: ${ambientAudioSummary || "normal quiet environment"}

Return STRICT JSON:
{
  "name": "Short clear place name",
  "address": "Clean street/area address",
  "radiusMeters": 75,
  "overviewTe": "Detailed warm everyday Telugu overview of this place, layout, what is around, doors/paths/seating/landmarks (max 900 chars)",
  "overviewEn": "Concise English overview of this place (max 900 chars)",
  "ambientAudioNotes": "Typical ambient sounds/acoustics heard here (max 300 chars)",
  "landmarks": ["key landmark or object 1", "key landmark 2"],
  "hazards": ["steps/stairs/curb/vehicle/obstacle warnings if any"],
  "directionalViews": {
    "north": "What is visible or located looking North (simple Telugu + English cue)",
    "east": "What is visible or located looking East",
    "south": "What is visible or located looking South",
    "west": "What is visible or located looking West",
    "center": "Immediate center/front surroundings description in simple Telugu"
  }
}`,
      });

      const resp = await ai.models.generateContent({
        model: "gemini-3.1-flash-lite",
        contents: [{ role: "user", parts }],
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });

      const parsed = JSON.parse(resp.text ?? "{}") as {
        name?: string;
        address?: string;
        radiusMeters?: number;
        overviewTe?: string;
        overviewEn?: string;
        ambientAudioNotes?: string;
        landmarks?: string[];
        hazards?: string[];
        directionalViews?: Record<string, string>;
      };

      res.json({
        ok: true,
        pack: {
          name: parsed.name || fallbackName,
          address: parsed.address || resolvedAddress,
          radiusMeters: Math.max(
            20,
            Math.min(1000, Number(parsed.radiusMeters) || 75)
          ),
          overviewTe:
            parsed.overviewTe ||
            `${fallbackName} చుట్టుపక్కల వివరాలు ఆఫ్‌లైన్ కోసం సేవ్ అయ్యాయి.`,
          overviewEn: parsed.overviewEn || fallbackName,
          ambientAudioNotes:
            parsed.ambientAudioNotes || ambientAudioSummary || "Normal ambient sound",
          landmarks: Array.isArray(parsed.landmarks)
            ? parsed.landmarks.slice(0, 25)
            : overpassLandmarks,
          hazards: Array.isArray(parsed.hazards) ? parsed.hazards.slice(0, 15) : [],
          directionalViews: parsed.directionalViews || {
            center: parsed.overviewTe || fallbackName,
          },
        },
      });
    } catch (err) {
      console.error("/api/places/build-pack fallback:", err);
      res.json({
        ok: true,
        pack: {
          name: fallbackName,
          address: resolvedAddress,
          radiusMeters: 75,
          overviewTe: `${fallbackName} (${resolvedAddress || "స్థానిక ప్రదేశం"}) ఆఫ్‌లైన్ ప్లేస్ ప్యాక్ సిద్ధమైంది.`,
          overviewEn: `Saved offline pack for ${fallbackName}`,
          ambientAudioNotes: ambientAudioSummary || "Normal ambient sound",
          landmarks: overpassLandmarks,
          hazards: [],
          directionalViews: {
            center: resolvedAddress || fallbackName,
          },
        },
      });
    }
  });

  // ---- Interactive Touch Exploration, Mini-Sessions & Tap-to-Summarize ----
  const callExploreJsonWithFallback = async (
    apiKey: string,
    parts: Part[],
    responseSchema: Record<string, unknown>,
    maxOutputTokens = 1100,
    systemInstruction?: string
  ): Promise<string> => {
    const ai = createFastRestAiClient(apiKey);
    const configs: Array<{ model: string; thinkingLevel: ThinkingLevel }> = [
      { model: "gemini-3.1-flash-lite", thinkingLevel: ThinkingLevel.MINIMAL },
      { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW },
    ];
    let lastErr: unknown = null;
    for (const cfg of configs) {
      if (isModelInCooldown(cfg.model)) continue;
      try {
        const resp = await ai.models.generateContent({
          model: cfg.model,
          contents: [{ role: "user", parts }],
          config: {
            systemInstruction: systemInstruction || undefined,
            responseMimeType: "application/json",
            responseSchema,
            maxOutputTokens,
            thinkingConfig: { thinkingLevel: cfg.thinkingLevel },
          },
        });
        if (resp.text) return resp.text;
      } catch (err) {
        lastErr = err;
        markModelCooldownIfRateLimited(cfg.model, err);
      }
    }
    throw lastErr ?? new Error("Explore AI call failed");
  };

  app.post("/api/explore/cards", async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    const {
      topic,
      category,
      jpegBase64,
      ambientMicNote,
      latitude,
      longitude,
      accuracyMeters,
      compassHeadingDeg,
      address,
      nearbyPlaces,
      userName,
    } = (req.body ?? {}) as {
      topic?: string;
      category?: "study" | "surroundings" | "travel" | "help";
      jpegBase64?: string | null;
      ambientMicNote?: string;
      latitude?: number | null;
      longitude?: number | null;
      accuracyMeters?: number | null;
      compassHeadingDeg?: number | null;
      address?: string | null;
      nearbyPlaces?: string[];
      userName?: string;
    };

    const targetUserName = resolveCompanionUserName(userName);

    const targetCategory = category ?? (topic ? "study" : "surroundings");
    let resolvedAddr = (address || "").trim();
    let poiTexts = Array.isArray(nearbyPlaces) ? nearbyPlaces.slice(0, 8) : [];

    if (
      typeof latitude === "number" &&
      typeof longitude === "number" &&
      (!resolvedAddr || poiTexts.length === 0)
    ) {
      const [geoRes, poiRes] = await Promise.allSettled([
        resolvedAddr
          ? Promise.resolve(null)
          : reverseGeocodeDetails(latitude, longitude),
        poiTexts.length > 0
          ? Promise.resolve([])
          : fetchSurroundingLandmarksOverpass(latitude, longitude, 280),
      ]);
      if (geoRes.status === "fulfilled" && geoRes.value) {
        resolvedAddr = geoRes.value.displayName;
      }
      if (poiRes.status === "fulfilled" && poiRes.value.length > 0) {
        poiTexts = poiRes.value.slice(0, 8).map((p) => {
          const rel = relativeDirectionLabel(compassHeadingDeg, p.bearingDeg);
          return `${p.name} (${p.kind}, ${p.distanceM}m, ${rel.labelTe})`;
        });
      }
    }

    const buildFallbackCards = () => [
      {
        id: `ai_card_${Date.now()}`,
        category: targetCategory,
        source: jpegBase64
          ? "camera"
          : targetCategory === "study"
            ? "study"
            : "location",
        icon: jpegBase64
          ? "camera"
          : targetCategory === "study"
            ? "sparkles"
            : "mapPin",
        titleTe: topic?.trim() || "చుట్టూ ఉన్న పరిసరాల కార్డ్",
        subtitleTe:
          resolvedAddr || ambientMicNote || "ట్యాప్ చేసి వివరంగా చూడు",
        metaText: `${targetCategory === "study" ? "స్టడీ" : "స్కాన్"} · సిద్ధం`,
        starterReplyTe: `చూడు ${targetUserName}! "${topic || resolvedAddr || "పరిసరాలు"}" గురించి నీతో చలాకీగా స్టెప్ బై స్టెప్ మాట్లాడటానికి సిద్ధంగా ఉన్నాను నాన్నా.`,
        quickReplies: [
          "సింపుల్ ఉదాహరణ చెప్పు",
          "చిన్న క్విజ్ అడుగు",
          "దగ్గరి అంశాలు చూపించు",
        ],
        insightSeed: `${topic || resolvedAddr || "పరిసరాలు"} గమనించబడింది.`,
        createdAtMs: Date.now(),
      },
    ];

    if (!apiKey) {
      res.json({ ok: true, resolvedAddress: resolvedAddr, cards: buildFallbackCards() });
      return;
    }

    try {
      const parts: Part[] = [];
      if (jpegBase64 && typeof jpegBase64 === "string" && jpegBase64.length > 50) {
        parts.push({
          inlineData: {
            mimeType: "image/jpeg",
            data: jpegBase64,
          },
        });
      }

      const accText =
        typeof accuracyMeters === "number"
          ? `GPS accuracy ±${Math.round(accuracyMeters)}m`
          : "GPS accuracy unknown";

      parts.push({
        text: `Generate 3 crisp, engaging interactive touch icon cards in lively, natural, witty standard spoken Telugu.

${buildStandardTeluguPersonaRule(targetUserName)}

Request Category: ${targetCategory}
Topic or Focus: ${topic || "Observe camera view, ambient soundscape, and nearby location landmarks"}
Address / GPS: ${resolvedAddr || "unknown"} (${latitude ?? "?"}, ${longitude ?? "?"}) · ${accText}
Compass Heading: ${compassHeadingDeg ?? "unknown"} deg
Nearby Landmarks: ${poiTexts.join(" | ") || "none provided"}
Microphone / Ambient Sound Note: ${ambientMicNote || "quiet / waiting"}

Rules:
- Keep card titles short (max 5 words), subtitles snappy (max 10 words), and starterReplyTe warm, funny, bite-sized (2-3 lively standard Telugu sentences addressing "${targetUserName}" or using "అమ్మా"/"నాన్నా", ZERO walls of text).
- If camera image is attached, mention specific objects, text/boards, obstacles, or scenes actually visible in the frame!
- Include 2-3 natural follow-up quickReplies in Telugu and 1 concise insightSeed.`,
      });

      const cardSchema = {
        type: Type.OBJECT,
        properties: {
          cards: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                source: {
                  type: Type.STRING,
                  description: "'study' | 'camera' | 'mic' | 'location' | 'help'",
                },
                icon: {
                  type: Type.STRING,
                  description:
                    "'sparkles' | 'book' | 'music' | 'camera' | 'mic' | 'compass' | 'mapPin' | 'navigation' | 'flashlight' | 'phone' | 'file' | 'shield' | 'help'",
                },
                titleTe: { type: Type.STRING },
                subtitleTe: { type: Type.STRING },
                metaText: { type: Type.STRING },
                starterReplyTe: { type: Type.STRING },
                exampleTe: { type: Type.STRING },
                quickReplies: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                insightSeed: { type: Type.STRING },
              },
              required: [
                "source",
                "icon",
                "titleTe",
                "subtitleTe",
                "metaText",
                "starterReplyTe",
                "quickReplies",
                "insightSeed",
              ],
            },
          },
        },
        required: ["cards"],
      };

      const rawText = await callExploreJsonWithFallback(
        apiKey,
        parts,
        cardSchema,
        1200,
        buildStandardTeluguPersonaRule(targetUserName)
      );
      const parsed = JSON.parse(rawText) as {
        cards?: Array<Record<string, unknown>>;
      };
      const cards = (Array.isArray(parsed.cards) ? parsed.cards : [])
        .slice(0, 6)
        .map((c, idx) => ({
          id: `gen_${Date.now()}_${idx}`,
          category: targetCategory,
          source: String(c.source || targetCategory),
          icon: String(c.icon || "sparkles"),
          titleTe: sanitizeStandardTeluguText(String(c.titleTe || "కొత్త కార్డ్"), targetUserName),
          subtitleTe: sanitizeStandardTeluguText(String(c.subtitleTe || "ట్యాప్ చేసి చూడు"), targetUserName),
          metaText: sanitizeStandardTeluguText(String(c.metaText || targetCategory), targetUserName),
          starterReplyTe: sanitizeStandardTeluguText(
            String(c.starterReplyTe || `చూద్దాం ${targetUserName}!`),
            targetUserName
          ),
          exampleTe: c.exampleTe
            ? sanitizeStandardTeluguText(String(c.exampleTe), targetUserName)
            : undefined,
          quickReplies: Array.isArray(c.quickReplies)
            ? c.quickReplies
                .slice(0, 3)
                .map((q) => sanitizeStandardTeluguText(String(q), targetUserName))
            : ["ఇంకా చెప్పు", "క్విజ్ అడుగు"],
          insightSeed: sanitizeStandardTeluguText(
            String(c.insightSeed || c.titleTe || "ముఖ్య పాయింట్"),
            targetUserName
          ),
          createdAtMs: Date.now() - idx,
        }));

      res.json({
        ok: true,
        resolvedAddress: resolvedAddr,
        cards: cards.length > 0 ? cards : buildFallbackCards(),
      });
    } catch (err) {
      console.error("/api/explore/cards fallback used:", err);
      res.json({
        ok: true,
        resolvedAddress: resolvedAddr,
        cards: buildFallbackCards(),
      });
    }
  });

  app.post("/api/explore/step", async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    const {
      cardTitleTe,
      cardCategory,
      history,
      userMessage,
      jpegBase64,
      sensorSummary,
      userName,
    } = (req.body ?? {}) as {
      cardTitleTe?: string;
      cardCategory?: string;
      history?: Array<{ role: "ai" | "user"; textTe: string }>;
      userMessage?: string;
      jpegBase64?: string | null;
      sensorSummary?: string;
      userName?: string;
    };

    const targetUserName = resolveCompanionUserName(userName);
    const prompt = (userMessage || "").trim();
    if (!prompt) {
      res.status(400).json({ ok: false, error: "Empty step prompt." });
      return;
    }

    const buildFallbackStep = () => ({
      ok: true,
      replyTe: `చూడు ${targetUserName}, "${cardTitleTe || "ఈ టాపిక్"}" గురించి నువ్వు అడిగిన "${prompt}" చాలా బాగుంది నాన్నా. సులభంగా గుర్తుపెట్టుకో: ముఖ్యమైన పాయింట్‌ని పట్టుకుని స్టెప్ బై స్టెప్ ముందుకు వెళ్దాం!`,
      followUpChoices: ["ఇంకో ఉదాహరణ చెప్పు", "ఈ పాయింట్ సమ్మరీలో సేవ్ చెయ్"],
      insightTag: `${cardTitleTe || "టాపిక్"}: ${prompt}`,
    });

    if (!apiKey) {
      res.json(buildFallbackStep());
      return;
    }

    try {
      const historyLines = (Array.isArray(history) ? history.slice(-6) : [])
        .map((h) => `${h.role === "user" ? targetUserName : "Buddy"}: ${h.textTe}`)
        .join("\n");

      const parts: Part[] = [];
      if (jpegBase64 && typeof jpegBase64 === "string" && jpegBase64.length > 50) {
        parts.push({
          inlineData: { mimeType: "image/jpeg", data: jpegBase64 },
        });
      }

      parts.push({
        text: `Active Mini-Session Card: "${cardTitleTe || "Exploration"}" (category: ${cardCategory || "study"})
Live Sensor Snapshot: ${sensorSummary || "standard"}
Recent Steps:
${historyLines || "(first step)"}

${targetUserName} just tapped or asked: "${prompt}"

${buildStandardTeluguPersonaRule(targetUserName)}
Give 1 crisp step forward (2-4 playful, accurate sentences), an optional concrete example in Telugu/Sanskrit if useful, 2-3 punchy quick-tap follow-up reply buttons, 1 crisp insightTag (1 short sentence summarizing the takeaway for Tap-to-Summarize), and optionally a 3-option multiple choice quiz if the user asked for a test/quiz!`,
      });

      const stepSchema = {
        type: Type.OBJECT,
        properties: {
          replyTe: { type: Type.STRING },
          exampleTe: { type: Type.STRING },
          followUpChoices: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          insightTag: { type: Type.STRING },
          quiz: {
            type: Type.OBJECT,
            properties: {
              questionTe: { type: Type.STRING },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              correctIndex: { type: Type.INTEGER },
              feedbackCorrectTe: { type: Type.STRING },
              feedbackWrongTe: { type: Type.STRING },
            },
          },
        },
        required: ["replyTe", "followUpChoices", "insightTag"],
      };

      const rawText = await callExploreJsonWithFallback(
        apiKey,
        parts,
        stepSchema,
        900,
        buildStandardTeluguPersonaRule(targetUserName)
      );
      const parsed = JSON.parse(rawText) as {
        replyTe?: string;
        exampleTe?: string;
        followUpChoices?: string[];
        insightTag?: string;
        quiz?: {
          questionTe?: string;
          options?: string[];
          correctIndex?: number;
          feedbackCorrectTe?: string;
          feedbackWrongTe?: string;
        };
      };

      const sanitizedQuiz = parsed.quiz
        ? {
            ...parsed.quiz,
            questionTe: parsed.quiz.questionTe
              ? sanitizeStandardTeluguText(parsed.quiz.questionTe, targetUserName)
              : undefined,
            feedbackCorrectTe: parsed.quiz.feedbackCorrectTe
              ? sanitizeStandardTeluguText(parsed.quiz.feedbackCorrectTe, targetUserName)
              : undefined,
            feedbackWrongTe: parsed.quiz.feedbackWrongTe
              ? sanitizeStandardTeluguText(parsed.quiz.feedbackWrongTe, targetUserName)
              : undefined,
          }
        : undefined;

      res.json({
        ok: true,
        replyTe: sanitizeStandardTeluguText(
          parsed.replyTe || `బాగా అడిగావు ${targetUserName}! దీన్ని చిన్నగా చూద్దాం నాన్నా.`,
          targetUserName
        ),
        exampleTe: parsed.exampleTe
          ? sanitizeStandardTeluguText(parsed.exampleTe, targetUserName)
          : undefined,
        followUpChoices: Array.isArray(parsed.followUpChoices)
          ? parsed.followUpChoices
              .slice(0, 3)
              .map((c) => sanitizeStandardTeluguText(String(c), targetUserName))
          : ["ఇంకో ఉదాహరణ చెప్పు", "చిన్న క్విజ్ ఇవ్వు"],
        insightTag: sanitizeStandardTeluguText(
          parsed.insightTag || `${cardTitleTe || "టాపిక్"}: ${prompt.slice(0, 60)}`,
          targetUserName
        ),
        quiz: sanitizedQuiz,
      });
    } catch (err) {
      console.error("/api/explore/step fallback used:", err);
      res.json(buildFallbackStep());
    }
  });

  app.post("/api/explore/summarize", async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    const { insights, placeName, recentTurns, userName } = (req.body ?? {}) as {
      insights?: Array<{
        cardTitleTe?: string;
        category?: string;
        noteTe?: string;
      }>;
      placeName?: string | null;
      recentTurns?: string[];
      userName?: string;
    };

    const targetUserName = resolveCompanionUserName(userName);
    const items = Array.isArray(insights) ? insights : [];
    const turnSnippets = Array.isArray(recentTurns) ? recentTurns.slice(-8) : [];

    const buildFallbackSummary = () => ({
      ok: true,
      titleTe: placeName
        ? `${placeName} — సెషన్ సారాంశం`
        : "నేటి ఎక్స్‌ప్లోర్ సారాంశం",
      openingTe:
        items.length > 0
          ? `సూపర్ ${targetUserName}! నువ్వు ట్యాప్ చేసిన ${items.length} కీలక పాయింట్లను నీట్‌గా కలిపాను నాన్నా.`
          : `ఇంకా ఏ కార్డ్స్ కలెక్ట్ చేయలేదు ${targetUserName} — కార్డ్స్ ట్యాప్ చేసి '+ Collect' నొక్కు నాన్నా.`,
      studyTakeaways: items
        .filter((i) => i.category === "study")
        .map((i) => `${i.cardTitleTe}: ${i.noteTe}`),
      surroundingsNotes: items
        .filter((i) => i.category === "surroundings" || i.category === "travel")
        .map((i) => `${i.cardTitleTe}: ${i.noteTe}`),
      nextStepsTe: ["అకౌంట్‌లో సేవ్ చెయ్యి లేదా మళ్ళీ రివిజన్ చేయి."],
    });

    if (!apiKey || (items.length === 0 && turnSnippets.length === 0)) {
      res.json(buildFallbackSummary());
      return;
    }

    try {
      const summarySchema = {
        type: Type.OBJECT,
        properties: {
          titleTe: { type: Type.STRING },
          openingTe: { type: Type.STRING },
          studyTakeaways: { type: Type.ARRAY, items: { type: Type.STRING } },
          surroundingsNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
          nextStepsTe: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          "titleTe",
          "openingTe",
          "studyTakeaways",
          "surroundingsNotes",
          "nextStepsTe",
        ],
      };

      const rawText = await callExploreJsonWithFallback(
        apiKey,
        [
          {
            text: `Compile a clean, structured, easy-to-scan session summary in warm, lively standard Telugu based on the insights ${targetUserName} tapped and gathered today.

${buildStandardTeluguPersonaRule(targetUserName)}

Place Context: ${placeName || "General Study / Explore"}
Collected Insight Tags:
${items.map((i, idx) => `${idx + 1}. [${i.category}] ${i.cardTitleTe}: ${i.noteTe}`).join("\n") || "none"}

Recent Conversation Highlights:
${turnSnippets.join("\n") || "none"}`,
          },
        ],
        summarySchema,
        800,
        buildStandardTeluguPersonaRule(targetUserName)
      );

      const parsed = JSON.parse(rawText) as {
        titleTe?: string;
        openingTe?: string;
        studyTakeaways?: string[];
        surroundingsNotes?: string[];
        nextStepsTe?: string[];
      };

      res.json({
        ok: true,
        titleTe: sanitizeStandardTeluguText(parsed.titleTe || "సెషన్ సారాంశం", targetUserName),
        openingTe: sanitizeStandardTeluguText(
          parsed.openingTe ||
            `చాలా బాగుంది ${targetUserName}, ఇదే నీ నేటి స్మార్ట్ సమ్మరీ నాన్నా!`,
          targetUserName
        ),
        studyTakeaways: Array.isArray(parsed.studyTakeaways)
          ? parsed.studyTakeaways.map((s) =>
              sanitizeStandardTeluguText(String(s), targetUserName)
            )
          : [],
        surroundingsNotes: Array.isArray(parsed.surroundingsNotes)
          ? parsed.surroundingsNotes.map((s) =>
              sanitizeStandardTeluguText(String(s), targetUserName)
            )
          : [],
        nextStepsTe: Array.isArray(parsed.nextStepsTe)
          ? parsed.nextStepsTe.map((s) =>
              sanitizeStandardTeluguText(String(s), targetUserName)
            )
          : [],
      });
    } catch (err) {
      console.error("/api/explore/summarize fallback used:", err);
      res.json(buildFallbackSummary());
    }
  });

  // ---- Owner Verification & AI-Assisted App Modification Routes ----
  app.post("/api/owner/verify", async (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const status = await verifyFirebaseOwnerFromToken(token);
    res.json({
      ok: true,
      isOwner: status.isOwner,
      uid: status.uid,
      email: status.email,
      publicAppUrl: DEFAULT_SHARED_APP_URL,
    });
  });

  app.post("/api/owner/prepare-modification", async (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const ownerStatus = await verifyFirebaseOwnerFromToken(token);
    if (!ownerStatus.isOwner) {
      res.status(403).json({
        ok: false,
        ownerOnly: true,
        error: "Only verified application owners can modify the application.",
      });
      return;
    }

    const { promptText, currentSettings } = (req.body ?? {}) as {
      promptText?: string;
      currentSettings?: {
        appTitle?: string;
        welcomeBannerTe?: string;
        accentTheme?: string;
        customSystemPrompt?: string;
        voiceRate?: number;
        publicAppUrl?: string;
      };
    };

    const cleanPrompt = (promptText ?? "").trim();
    if (!cleanPrompt) {
      res.status(400).json({ error: "Modification prompt is required." });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.json({
        ok: true,
        livePatch: {},
        requiresAiStudioCodeEdit: true,
        aiStudioPrompt: cleanPrompt,
        summaryTe: "మీ మార్పు సూచన AI Studio కోసం సిద్ధంగా ఉంది.",
      });
      return;
    }

    try {
      const ai = createFastRestAiClient(apiKey);
      const resp = await ai.models.generateContent({
        model: "gemini-3.1-flash-lite",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `You are helping a verified application owner update their web app ("${currentSettings?.appTitle || "Bhuvanesh's Sanskrit AI Friend"}").
Current live configurable settings:
${JSON.stringify(currentSettings ?? {}, null, 2)}

Owner's modification request:
"${cleanPrompt}"

Determine which live settings can be applied immediately AND whether full code/UI changes in Google AI Studio are also needed.
Return STRICT JSON:
{
  "livePatch": {
    "appTitle": "only include string if changing title",
    "welcomeBannerTe": "only include Telugu greeting string if changing welcome/banner",
    "accentTheme": "only include one of amber|emerald|sky|violet if changing theme color",
    "customSystemPrompt": "only include custom AI behavior instructions if modifying how the AI talks/behaves",
    "voiceRate": "only include number 0.6..1.8 if changing speech speed"
  },
  "requiresAiStudioCodeEdit": true or false,
  "aiStudioPrompt": "Clear, complete prompt ready to paste directly into Google AI Studio Build if code/UI layout changes are requested",
  "summaryTe": "Warm 1-2 sentence confirmation in Telugu explaining what changed live or that the AI Studio prompt is ready."
}`,
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        },
      });

      const parsed = JSON.parse(resp.text ?? "{}") as {
        livePatch?: Record<string, unknown>;
        requiresAiStudioCodeEdit?: boolean;
        aiStudioPrompt?: string;
        summaryTe?: string;
      };

      const rawPatch = parsed.livePatch ?? {};
      const safePatch: Record<string, unknown> = {};
      if (typeof rawPatch.appTitle === "string" && rawPatch.appTitle.trim()) {
        safePatch.appTitle = rawPatch.appTitle.trim().slice(0, 140);
      }
      if (
        typeof rawPatch.welcomeBannerTe === "string" &&
        rawPatch.welcomeBannerTe.trim()
      ) {
        safePatch.welcomeBannerTe = rawPatch.welcomeBannerTe.trim().slice(0, 600);
      }
      if (
        rawPatch.accentTheme === "amber" ||
        rawPatch.accentTheme === "emerald" ||
        rawPatch.accentTheme === "sky" ||
        rawPatch.accentTheme === "violet"
      ) {
        safePatch.accentTheme = rawPatch.accentTheme;
      }
      if (typeof rawPatch.customSystemPrompt === "string") {
        safePatch.customSystemPrompt = rawPatch.customSystemPrompt
          .trim()
          .slice(0, 2500);
      }
      if (
        typeof rawPatch.voiceRate === "number" &&
        rawPatch.voiceRate >= 0.6 &&
        rawPatch.voiceRate <= 1.8
      ) {
        safePatch.voiceRate = Math.round(rawPatch.voiceRate * 100) / 100;
      }

      res.json({
        ok: true,
        livePatch: safePatch,
        requiresAiStudioCodeEdit: Boolean(parsed.requiresAiStudioCodeEdit),
        aiStudioPrompt: (parsed.aiStudioPrompt || cleanPrompt).slice(0, 4000),
        summaryTe:
          parsed.summaryTe ||
          "మీ మార్పులు సిద్ధమయ్యాయి. అవసరమైనవి వెంటనే అప్‌డేట్ అయ్యాయి.",
      });
    } catch (err) {
      console.error("/api/owner/prepare-modification fallback:", err);
      res.json({
        ok: true,
        livePatch: {},
        requiresAiStudioCodeEdit: true,
        aiStudioPrompt: cleanPrompt,
        summaryTe: "AI Studio లో మార్పు చేయడానికి మీ ప్రాంప్ట్ సిద్ధంగా ఉంది.",
      });
    }
  });

  // ---- YouTube Link Reader & Taste / History Endpoints ----
  app.post("/api/youtube/inspect-link", async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    const authHeader = req.headers.authorization;
    const { url, videoId: rawVid } = (req.body ?? {}) as {
      url?: string;
      videoId?: string;
    };

    const extractId = (input: string): string | null => {
      const trimmed = (input || "").trim();
      if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
      try {
        const u = new URL(trimmed);
        if (u.hostname.includes("youtu.be")) {
          const id = u.pathname.replace(/^\/+/, "").split("/")[0];
          return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
        }
        const v = u.searchParams.get("v");
        if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
        const parts = u.pathname.split("/").filter(Boolean);
        const idx = parts.findIndex((p) => ["shorts", "live", "embed"].includes(p));
        if (idx >= 0 && parts[idx + 1]) return parts[idx + 1];
      } catch {
        // ignore invalid url
      }
      return null;
    };

    const videoId = extractId(rawVid || url || "");
    if (!videoId) {
      res.status(400).json({ error: "Valid YouTube URL or video ID is required." });
      return;
    }

    let title = "";
    let channelTitle = "";
    let description = "";
    let thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    let duration = "";
    let viewCount = "";
    let tags: string[] = [];

    if (authHeader?.startsWith("Bearer ")) {
      try {
        const ytRes = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&id=${encodeURIComponent(videoId)}`,
          {
            headers: { Authorization: authHeader },
            signal: AbortSignal.timeout(5000),
          }
        );
        if (ytRes.ok) {
          const ytJson = (await ytRes.json()) as {
            items?: Array<{
              snippet?: {
                title?: string;
                channelTitle?: string;
                description?: string;
                tags?: string[];
                thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
              };
              contentDetails?: { duration?: string };
              statistics?: { viewCount?: string };
            }>;
          };
          const item = ytJson.items?.[0];
          if (item?.snippet) {
            title = item.snippet.title || "";
            channelTitle = item.snippet.channelTitle || "";
            description = item.snippet.description || "";
            tags = item.snippet.tags ?? [];
            thumbnailUrl =
              item.snippet.thumbnails?.high?.url ||
              item.snippet.thumbnails?.medium?.url ||
              thumbnailUrl;
          }
          duration = item?.contentDetails?.duration || "";
          viewCount = item?.statistics?.viewCount || "";
        }
      } catch {
        // Fall through to oEmbed
      }
    }

    if (!title) {
      try {
        const oembedRes = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
          { signal: AbortSignal.timeout(4500) }
        );
        if (oembedRes.ok) {
          const ojson = (await oembedRes.json()) as {
            title?: string;
            author_name?: string;
            thumbnail_url?: string;
          };
          title = ojson.title || "";
          channelTitle = ojson.author_name || "";
          thumbnailUrl = ojson.thumbnail_url || thumbnailUrl;
        }
      } catch {
        // ignore oEmbed failure
      }
    }

    let aiSummary = title
      ? `${title}${channelTitle ? ` by ${channelTitle}` : ""}.`
      : `YouTube video ${videoId}.`;

    if (apiKey) {
      try {
        const ai = createFastRestAiClient(apiKey);
        const searchRes = await ai.models.generateContent({
          model: "gemini-3.1-flash-lite",
          contents: `Analyze and summarize this YouTube video clearly in 2-4 helpful sentences so an AI assistant can read/explain it in Telugu:
URL: https://www.youtube.com/watch?v=${videoId}
Title: ${title || "Unknown"}
Channel: ${channelTitle || "Unknown"}
Tags: ${tags.slice(0, 12).join(", ") || "None"}
Description: ${description.slice(0, 3500) || "Not available directly; verify via Google Search if needed."}`,
          config: {
            tools: [{ googleSearch: {} }],
            thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          },
        });
        if (searchRes.text?.trim()) {
          aiSummary = searchRes.text.trim();
        }
      } catch {
        // keep metadata fallback
      }
    }

    res.json({
      ok: true,
      videoId,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      embedUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1`,
      title: title || `YouTube Video (${videoId})`,
      channelTitle,
      description: description.slice(0, 2000),
      duration,
      viewCount,
      thumbnailUrl,
      summary: aiSummary,
    });
  });

  app.post("/api/google/youtube/history", async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      res.status(401).json({ needsAuth: true, error: "Sign in with Google required." });
      return;
    }

    const { topicFilter } = (req.body ?? {}) as { topicFilter?: string };

    try {
      const headers = { Authorization: authHeader };
      const [likedRes, actRes, subRes, plRes] = await Promise.all([
        fetch(
          "https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&myRating=like&maxResults=15",
          { headers, signal: AbortSignal.timeout(5500) }
        ),
        fetch(
          "https://www.googleapis.com/youtube/v3/activities?part=snippet,contentDetails&mine=true&maxResults=20",
          { headers, signal: AbortSignal.timeout(5500) }
        ),
        fetch(
          "https://www.googleapis.com/youtube/v3/subscriptions?part=snippet&mine=true&maxResults=20",
          { headers, signal: AbortSignal.timeout(5500) }
        ),
        fetch(
          "https://www.googleapis.com/youtube/v3/playlists?part=snippet&mine=true&maxResults=10",
          { headers, signal: AbortSignal.timeout(5500) }
        ),
      ]);

      if (likedRes.status === 401 && actRes.status === 401) {
        res.status(401).json({ needsAuth: true, error: "Google token expired. Please sign in again." });
        return;
      }

      interface YtVideoCard {
        videoId: string;
        title: string;
        channelTitle: string;
        description: string;
        thumbnailUrl: string;
        source: "liked" | "activity" | "subscription_taste" | "search";
      }

      const videos: YtVideoCard[] = [];
      const seenIds = new Set<string>();
      const channels: string[] = [];
      const playlistTitles: string[] = [];

      if (likedRes.ok) {
        const likedJson = (await likedRes.json()) as {
          items?: Array<{
            id?: string;
            snippet?: {
              title?: string;
              channelTitle?: string;
              description?: string;
              thumbnails?: { medium?: { url?: string }; default?: { url?: string } };
            };
          }>;
        };
        for (const item of likedJson.items ?? []) {
          const vid = item.id;
          if (!vid || seenIds.has(vid)) continue;
          seenIds.add(vid);
          videos.push({
            videoId: vid,
            title: item.snippet?.title || "Liked Video",
            channelTitle: item.snippet?.channelTitle || "",
            description: (item.snippet?.description || "").slice(0, 300),
            thumbnailUrl:
              item.snippet?.thumbnails?.medium?.url ||
              item.snippet?.thumbnails?.default?.url ||
              `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
            source: "liked",
          });
        }
      }

      if (actRes.ok) {
        const actJson = (await actRes.json()) as {
          items?: Array<{
            snippet?: {
              title?: string;
              channelTitle?: string;
              description?: string;
              thumbnails?: { medium?: { url?: string } };
            };
            contentDetails?: {
              upload?: { videoId?: string };
              like?: { resourceId?: { videoId?: string } };
              playlistItem?: { resourceId?: { videoId?: string } };
            };
          }>;
        };
        for (const item of actJson.items ?? []) {
          const vid =
            item.contentDetails?.like?.resourceId?.videoId ||
            item.contentDetails?.upload?.videoId ||
            item.contentDetails?.playlistItem?.resourceId?.videoId;
          if (!vid || seenIds.has(vid)) continue;
          seenIds.add(vid);
          videos.push({
            videoId: vid,
            title: item.snippet?.title || "Activity Video",
            channelTitle: item.snippet?.channelTitle || "",
            description: (item.snippet?.description || "").slice(0, 300),
            thumbnailUrl:
              item.snippet?.thumbnails?.medium?.url ||
              `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
            source: "activity",
          });
        }
      }

      if (subRes.ok) {
        const subJson = (await subRes.json()) as {
          items?: Array<{ snippet?: { title?: string } }>;
        };
        for (const s of subJson.items ?? []) {
          if (s.snippet?.title) channels.push(s.snippet.title);
        }
      }

      if (plRes.ok) {
        const plJson = (await plRes.json()) as {
          items?: Array<{ snippet?: { title?: string } }>;
        };
        for (const p of plJson.items ?? []) {
          if (p.snippet?.title) playlistTitles.push(p.snippet.title);
        }
      }

      let filtered = videos;
      if (topicFilter && topicFilter.trim()) {
        const q = topicFilter.trim().toLowerCase();
        const matches = videos.filter(
          (v) =>
            v.title.toLowerCase().includes(q) ||
            v.channelTitle.toLowerCase().includes(q) ||
            v.description.toLowerCase().includes(q)
        );
        if (matches.length > 0) {
          filtered = matches;
        } else {
          // Fetch fresh YouTube search matches on that topic
          const searchRes = await fetch(
            `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=10&q=${encodeURIComponent(topicFilter.trim())}`,
            { headers, signal: AbortSignal.timeout(5500) }
          );
          if (searchRes.ok) {
            const sJson = (await searchRes.json()) as {
              items?: Array<{
                id?: { videoId?: string };
                snippet?: {
                  title?: string;
                  channelTitle?: string;
                  description?: string;
                  thumbnails?: { medium?: { url?: string } };
                };
              }>;
            };
            const extra: YtVideoCard[] = (sJson.items ?? [])
              .filter((x) => x.id?.videoId)
              .map((x) => ({
                videoId: x.id!.videoId!,
                title: x.snippet?.title || "YouTube Video",
                channelTitle: x.snippet?.channelTitle || "",
                description: (x.snippet?.description || "").slice(0, 300),
                thumbnailUrl:
                  x.snippet?.thumbnails?.medium?.url ||
                  `https://i.ytimg.com/vi/${x.id!.videoId!}/mqdefault.jpg`,
                source: "search",
              }));
            if (extra.length > 0) filtered = extra;
          }
        }
      }

      const tasteTopics = [
        ...new Set([
          ...channels.slice(0, 6),
          ...playlistTitles.slice(0, 4),
          ...videos.slice(0, 5).map((v) => v.channelTitle).filter(Boolean),
        ]),
      ];

      res.json({
        ok: true,
        tasteTopics,
        subscriptions: channels,
        playlists: playlistTitles,
        videos: filtered.slice(0, 15),
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Failed to load YouTube history.",
      });
    }
  });

  app.post("/api/google/youtube/search", async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      res.status(401).json({ needsAuth: true, error: "Sign in with Google required." });
      return;
    }

    const { query } = (req.body ?? {}) as { query?: string };
    if (!query || !query.trim()) {
      res.status(400).json({ error: "Search query is required." });
      return;
    }

    try {
      const searchRes = await fetch(
        `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=10&q=${encodeURIComponent(query.trim())}`,
        {
          headers: { Authorization: authHeader },
          signal: AbortSignal.timeout(5500),
        }
      );
      if (searchRes.status === 401) {
        res.status(401).json({ needsAuth: true, error: "Google token expired." });
        return;
      }
      if (!searchRes.ok) {
        res.status(searchRes.status).json({ error: "YouTube search failed." });
        return;
      }
      const sJson = (await searchRes.json()) as {
        items?: Array<{
          id?: { videoId?: string };
          snippet?: {
            title?: string;
            channelTitle?: string;
            description?: string;
            thumbnails?: { medium?: { url?: string } };
          };
        }>;
      };
      const videos = (sJson.items ?? [])
        .filter((x) => x.id?.videoId)
        .map((x) => ({
          videoId: x.id!.videoId!,
          title: x.snippet?.title || "YouTube Video",
          channelTitle: x.snippet?.channelTitle || "",
          description: (x.snippet?.description || "").slice(0, 300),
          thumbnailUrl:
            x.snippet?.thumbnails?.medium?.url ||
            `https://i.ytimg.com/vi/${x.id!.videoId!}/mqdefault.jpg`,
          source: "search" as const,
        }));
      res.json({ ok: true, videos });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "YouTube search failed.",
      });
    }
  });

  // ---- Google Contacts Search with Phonetic Pronounced-Name Matching ----
  app.post("/api/google/contacts/search", async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      res.status(401).json({ needsAuth: true, error: "Sign in with Google required." });
      return;
    }

    const { nameQuery } = (req.body ?? {}) as { nameQuery?: string };
    const query = (nameQuery ?? "").trim();

    const foldIndicPhonetics = (str: string): string => {
      return str
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/ph/g, "f")
        .replace(/bh/g, "b")
        .replace(/dh/g, "d")
        .replace(/th/g, "t")
        .replace(/kh/g, "k")
        .replace(/gh/g, "g")
        .replace(/sh/g, "s")
        .replace(/ee/g, "i")
        .replace(/oo/g, "u")
        .replace(/aa/g, "a")
        .replace(/[vw]/g, "v")
        .replace(/[cz]/g, "s")
        .replace(/q/g, "k")
        .replace(/(.)\1+/g, "$1")
        .replace(/[^a-z0-9\s]/g, "")
        .trim();
    };

    const soundex = (s: string): string => {
      const clean = foldIndicPhonetics(s).replace(/\s+/g, "");
      if (!clean) return "";
      const map: Record<string, string> = {
        b: "1", f: "1", p: "1", v: "1",
        c: "2", g: "2", j: "2", k: "2", q: "2", s: "2", x: "2", z: "2",
        d: "3", t: "3",
        l: "4",
        m: "5", n: "5",
        r: "6",
      };
      let resCode = clean[0].toUpperCase();
      let prev = map[clean[0]] ?? "";
      for (let i = 1; i < clean.length && resCode.length < 4; i++) {
        const code = map[clean[i]] ?? "";
        if (code && code !== prev) {
          resCode += code;
        }
        prev = code;
      }
      return resCode.padEnd(4, "0");
    };

    const levenshtein = (a: string, b: string): number => {
      if (a === b) return 0;
      if (!a.length) return b.length;
      if (!b.length) return a.length;
      const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
      for (let i = 1; i <= a.length; i++) {
        let prev = dp[0];
        dp[0] = i;
        for (let j = 1; j <= b.length; j++) {
          const temp = dp[j];
          dp[j] =
            a[i - 1] === b[j - 1]
              ? prev
              : 1 + Math.min(prev, dp[j], dp[j - 1]);
          prev = temp;
        }
      }
      return dp[b.length];
    };

    try {
      const headers = { Authorization: authHeader };
      const peopleMap = new Map<
        string,
        {
          resourceName: string;
          displayName: string;
          nicknames: string[];
          phoneNumbers: Array<{ value: string; type?: string; whatsappDigits: string }>;
          emails: string[];
        }
      >();

      const ingestPerson = (p: {
        resourceName?: string;
        names?: Array<{ displayName?: string }>;
        nicknames?: Array<{ value?: string }>;
        phoneNumbers?: Array<{ value?: string; type?: string }>;
        emailAddresses?: Array<{ value?: string }>;
      }) => {
        const rn = p.resourceName || `c_${peopleMap.size}`;
        const displayName =
          p.names?.[0]?.displayName ||
          p.nicknames?.[0]?.value ||
          p.emailAddresses?.[0]?.value ||
          p.phoneNumbers?.[0]?.value ||
          "";
        if (!displayName && !(p.phoneNumbers?.length)) return;
        const phones = (p.phoneNumbers ?? [])
          .filter((ph) => ph.value)
          .map((ph) => {
            const digits = (ph.value || "").replace(/\D/g, "");
            return {
              value: ph.value!,
              type: ph.type,
              whatsappDigits: digits.length === 10 ? `91${digits}` : digits,
            };
          });
        if (!peopleMap.has(rn)) {
          peopleMap.set(rn, {
            resourceName: rn,
            displayName: displayName || phones[0]?.value || "Unnamed Contact",
            nicknames: (p.nicknames ?? []).map((n) => n.value || "").filter(Boolean),
            phoneNumbers: phones,
            emails: (p.emailAddresses ?? []).map((e) => e.value || "").filter(Boolean),
          });
        }
      };

      const fetches: Promise<void>[] = [
        fetch(
          "https://people.googleapis.com/v1/people/me/connections?personFields=names,nicknames,phoneNumbers,emailAddresses&pageSize=300",
          { headers, signal: AbortSignal.timeout(6000) }
        ).then(async (r) => {
          if (r.status === 401) throw new Error("UNAUTHORIZED");
          if (r.ok) {
            const json = (await r.json()) as {
              connections?: Array<Parameters<typeof ingestPerson>[0]>;
            };
            for (const c of json.connections ?? []) ingestPerson(c);
          }
        }),
      ];

      if (query) {
        fetches.push(
          fetch(
            `https://people.googleapis.com/v1/people:searchContacts?query=${encodeURIComponent(query)}&readMask=names,nicknames,phoneNumbers,emailAddresses&pageSize=30`,
            { headers, signal: AbortSignal.timeout(5000) }
          ).then(async (r) => {
            if (r.ok) {
              const json = (await r.json()) as {
                results?: Array<{ person?: Parameters<typeof ingestPerson>[0] }>;
              };
              for (const item of json.results ?? []) {
                if (item.person) ingestPerson(item.person);
              }
            }
          })
        );
      }

      await Promise.all(fetches);

      const allContacts = [...peopleMap.values()];
      if (!query) {
        res.json({
          ok: true,
          query: "",
          contacts: allContacts
            .sort((a, b) => a.displayName.localeCompare(b.displayName))
            .slice(0, 80)
            .map((c) => ({ ...c, matchScore: 1, matchReason: "listed" })),
        });
        return;
      }

      const qLower = query.toLowerCase();
      const qFold = foldIndicPhonetics(query);
      const qTokens = qFold.split(/\s+/).filter(Boolean);
      const qSounds = qTokens.map((t) => soundex(t));

      const scored = allContacts
        .map((c) => {
          const candidates = [c.displayName, ...c.nicknames];
          let bestScore = 0;
          let reason = "";

          for (const cand of candidates) {
            const cLower = cand.toLowerCase();
            if (cLower === qLower) {
              bestScore = Math.max(bestScore, 100);
              reason = "exact";
            } else if (cLower.includes(qLower) || qLower.includes(cLower)) {
              bestScore = Math.max(bestScore, 88);
              reason = reason || "substring";
            }

            const cFold = foldIndicPhonetics(cand);
            if (cFold === qFold && qFold) {
              bestScore = Math.max(bestScore, 95);
              reason = reason || "phonetic_exact";
            } else if (cFold && qFold && (cFold.includes(qFold) || qFold.includes(cFold))) {
              bestScore = Math.max(bestScore, 82);
              reason = reason || "phonetic_substring";
            }

            const cTokens = cFold.split(/\s+/).filter(Boolean);
            for (let qi = 0; qi < qTokens.length; qi++) {
              const qt = qTokens[qi];
              const qs = qSounds[qi];
              for (const ct of cTokens) {
                if (ct === qt) {
                  bestScore = Math.max(bestScore, 85);
                  reason = reason || "token_match";
                } else if (ct.startsWith(qt) || qt.startsWith(ct)) {
                  bestScore = Math.max(bestScore, 76);
                  reason = reason || "prefix_match";
                } else {
                  const cs = soundex(ct);
                  if (qs && cs && qs === cs) {
                    bestScore = Math.max(bestScore, 72);
                    reason = reason || "pronounced_soundex";
                  }
                  const dist = levenshtein(qt, ct);
                  const maxLen = Math.max(qt.length, ct.length);
                  const sim = maxLen > 0 ? 1 - dist / maxLen : 0;
                  if (sim >= 0.6) {
                    bestScore = Math.max(bestScore, Math.round(sim * 78));
                    reason = reason || "fuzzy_pronunciation";
                  }
                }
              }
            }
          }

          return {
            ...c,
            matchScore: bestScore,
            matchReason: reason,
          };
        })
        .filter((c) => c.matchScore >= 52)
        .sort((a, b) => b.matchScore - a.matchScore)
        .slice(0, 20);

      res.json({
        ok: true,
        query,
        totalContactsScanned: allContacts.length,
        contacts: scored,
      });
    } catch (err) {
      if (err instanceof Error && err.message === "UNAUTHORIZED") {
        res.status(401).json({ needsAuth: true, error: "Google token expired." });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : "Failed to search contacts.",
      });
    }
  });

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
  });

  httpServer.on("upgrade", (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
      if (reqUrl.pathname === "/live") {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit("connection", ws, req);
        });
        return;
      }
    } catch {
      // fall through
    }
    socket.destroy();
  });

  wss.on("error", (err) => {
    console.error("WebSocketServer error:", err);
  });

  wss.on("connection", (clientWs: WebSocket) => {
    const pingTimer = setInterval(() => {
      if (clientWs.readyState === WebSocket.OPEN) {
        try {
          clientWs.ping();
        } catch {
          // ignore ping errors
        }
      }
    }, 20000);

    clientWs.on("error", (err) => {
      console.warn("Client WebSocket error:", err);
    });

    let session: LiveSession | null = null;
    let currentMode: AppMode = "normal";
    let activeClonedVoice: ClonedVoiceProfile | null = null;
    let latestSensors: SensorSnapshot = {};
    let latestMusicMetrics: MusicMetricsSnapshot | null = null;
    let latestSingingSummary: SingingTurnSummarySnapshot | null = null;
    let latestLatencyResult: LatencyCalibrationSnapshot | null = null;
    let latestPreviousSessionsSummary = "";
    let downloadedPlaceActive = false;
    let downloadedPlacePackSummary = "";
    let latestFirebaseIdToken: string | null = null;
    let isVerifiedOwnerSession = false;
    let latestCustomSystemPrompt = "";
    let latestAppTitle = "";
    let latestPublicAppUrl = DEFAULT_SHARED_APP_URL;
    let lastGeocodedCoords: { lat: number; lon: number } | null = null;
    let isGeocoding = false;

    // Live Location Navigation trajectory & crossing tracker
    let prevFix: { lat: number; lon: number; at: number } | null = null;
    let lastMovementAt = 0;
    let computedSpeedKmH = 0;
    let lastTravelBearingDeg: number | null = null;
    let lastRoadName: string | null = null;
    let lastSuburbName: string | null = null;
    let recentCrossedEntries: Array<{
      name: string;
      crossedAt: number;
      kind: string;
      pan: number;
    }> = [];
    let latestNearestPlaces: Array<{
      name: string;
      kind: string;
      distanceM: number;
      directionTe: string;
      directionEn: string;
      pan: number;
    }> = [];
    const trackedPois = new Map<
      string,
      {
        name: string;
        kind: string;
        lat: number;
        lon: number;
        minDistanceM: number;
        lastSeenAt: number;
        crossedAnnouncedAt?: number;
      }
    >();
    let lastLocationIntelAt = 0;
    let lastLocationIntelCoords: { lat: number; lon: number } | null = null;
    let locationRefreshPromise: Promise<void> | null = null;
    let lastLocationAlertAt = 0;
    let lastNavAlertCoords: { lat: number; lon: number } | null = null;

    let isConnecting = false;
    let isClosed = false;
    let connectionNonce = 0;
    let isModelTurnActive = false;
    let suppressAudioUntilNextCommit = false;
    let emittedAudioInTurn = false;
    let activeToolCallsInFlight = 0;
    let hasSeenInteractionStatus = false;
    const pendingQueue: ClientMessage[] = [];
    const pendingDeviceCommands = new Map<
      string,
      {
        resolve: (result: Record<string, unknown>) => void;
        timer: NodeJS.Timeout;
      }
    >();

    // Cloned voice mode state
    let clonedListening = false;
    let clonedTurnNonce = 0;
    let clonedAbortController: AbortController | null = null;
    let isClonedTurnRunning = false;
    let clonedPcmChunks: Buffer[] = [];
    let clonedTurnFrames: string[] = [];
    let latestVideoJpeg: string | null = null;
    let clonedHistory: Content[] = [];

    const sendToClient = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const emitNavigationSceneAlert = (
      reason: "place_crossed" | "location_transit",
      crossedPlaces: string[],
      nearbyPlaces: string[]
    ) => {
      if (currentMode !== "navigation" || isClosed) return;
      if (suppressAudioUntilNextCommit || clonedListening) return;
      if (latestSensors.latitude != null && latestSensors.longitude != null) {
        lastNavAlertCoords = {
          lat: latestSensors.latitude,
          lon: latestSensors.longitude,
        };
      }
      lastLocationAlertAt = Date.now();

      if (activeClonedVoice) {
        if (isClonedTurnRunning) return;
        void runClonedAssistantTurn({
          kind: "scene_alert",
          promptText: buildSceneAlertPrompt(reason, crossedPlaces, nearbyPlaces),
          frames: latestVideoJpeg ? [latestVideoJpeg] : undefined,
        });
        return;
      }

      const alertMsg: ClientMessage = {
        type: "scene_alert",
        reason,
        sensors: latestSensors,
        crossedPlaces,
        nearbyPlaces,
      };
      if (session) {
        dispatchToSession(session, alertMsg);
      } else if (isConnecting) {
        pendingQueue.push(alertMsg);
      }
    };

    const refreshLocationIntelligence = (force = false): Promise<void> => {
      // Zero re-processing: skip periodic Nominatim/Overpass polling inside an already-downloaded place
      if (downloadedPlaceActive && !force) {
        return Promise.resolve();
      }
      if (locationRefreshPromise) {
        return locationRefreshPromise;
      }
      const lat = latestSensors.latitude;
      const lon = latestSensors.longitude;
      if (lat == null || lon == null || isClosed) {
        return Promise.resolve();
      }

      const now = Date.now();
      const movedM = lastLocationIntelCoords
        ? haversineMeters(lastLocationIntelCoords.lat, lastLocationIntelCoords.lon, lat, lon)
        : Infinity;
      const elapsedMs = now - lastLocationIntelAt;

      if (!force) {
        const minDist = currentMode === "navigation" ? 25 : 60;
        const minWait = currentMode === "navigation" ? 8000 : 25000;
        if (lastLocationIntelCoords && movedM < minDist && elapsedMs < minWait) {
          return Promise.resolve();
        }
      }

      isGeocoding = true;
      locationRefreshPromise = (async () => {
        try {
          const searchRadius = latestSensors.travelState === "vehicle" ? 550 : 280;
          const [geoRes, poiRes] = await Promise.allSettled([
            reverseGeocodeDetails(lat, lon),
            fetchSurroundingLandmarksOverpass(lat, lon, searchRadius),
          ]);

          if (isClosed) return;
          const geo = geoRes.status === "fulfilled" ? geoRes.value : null;
          const overpassItems = poiRes.status === "fulfilled" ? poiRes.value : [];
          const checkTime = Date.now();
          const effectiveHeading =
            lastTravelBearingDeg ?? latestSensors.compassHeadingDeg ?? null;

          const crossedNow: Array<{ name: string; kind: string; pan: number }> = [];

          if (geo) {
            latestSensors.address = geo.displayName;
            lastGeocodedCoords = { lat, lon };
            sendToClient({ type: "sensor_sync", address: geo.displayName });

            if (
              geo.road &&
              lastRoadName &&
              geo.road.toLowerCase() !== lastRoadName.toLowerCase()
            ) {
              crossedNow.push({ name: lastRoadName, kind: "road", pan: 0 });
            }
            if (
              geo.suburb &&
              lastSuburbName &&
              geo.suburb.toLowerCase() !== lastSuburbName.toLowerCase() &&
              !crossedNow.some(
                (c) => c.name.toLowerCase() === lastSuburbName?.toLowerCase()
              )
            ) {
              crossedNow.push({ name: lastSuburbName, kind: "area", pan: 0 });
            }
            if (geo.road) lastRoadName = geo.road;
            if (geo.suburb) lastSuburbName = geo.suburb;
          }

          const isVehicle = latestSensors.travelState === "vehicle";
          const approachThreshold = isVehicle ? 220 : 85;
          const passedDelta = isVehicle ? 55 : 20;

          for (const poi of overpassItems) {
            const existing = trackedPois.get(poi.id);
            if (!existing) {
              trackedPois.set(poi.id, {
                name: poi.name,
                kind: poi.kind,
                lat: poi.lat,
                lon: poi.lon,
                minDistanceM: poi.distanceM,
                lastSeenAt: checkTime,
              });
            } else {
              existing.minDistanceM = Math.min(existing.minDistanceM, poi.distanceM);
              existing.lastSeenAt = checkTime;

              const recentlyAnnounced =
                existing.crossedAnnouncedAt != null &&
                checkTime - existing.crossedAnnouncedAt < 120_000;
              if (
                !recentlyAnnounced &&
                existing.minDistanceM <= approachThreshold &&
                poi.distanceM >= existing.minDistanceM + passedDelta
              ) {
                let isBehindOrPassed = true;
                if (effectiveHeading != null && !Number.isNaN(effectiveHeading)) {
                  const delta = Math.abs(
                    ((poi.bearingDeg - effectiveHeading + 540) % 360) - 180
                  );
                  isBehindOrPassed = delta >= 90;
                }
                if (isBehindOrPassed) {
                  existing.crossedAnnouncedAt = checkTime;
                  const dir = relativeDirectionLabel(effectiveHeading, poi.bearingDeg);
                  crossedNow.push({
                    name: poi.name,
                    kind: poi.kind,
                    pan: dir.pan,
                  });
                }
              }
            }
          }

          for (const [key, tracked] of trackedPois.entries()) {
            if (checkTime - tracked.lastSeenAt > 180_000) {
              trackedPois.delete(key);
            }
          }

          for (const item of crossedNow) {
            const duplicateRecent = recentCrossedEntries.some(
              (r) =>
                r.name.toLowerCase() === item.name.toLowerCase() &&
                checkTime - r.crossedAt < 90_000
            );
            if (!duplicateRecent) {
              recentCrossedEntries.push({
                name: item.name,
                crossedAt: checkTime,
                kind: item.kind,
                pan: item.pan,
              });
            }
          }
          if (recentCrossedEntries.length > 6) {
            recentCrossedEntries = recentCrossedEntries.slice(-6);
          }

          latestNearestPlaces = overpassItems.slice(0, 5).map((item) => {
            const rel = relativeDirectionLabel(effectiveHeading, item.bearingDeg);
            return {
              name: item.name,
              kind: item.kind,
              distanceM: item.distanceM,
              directionTe: rel.labelTe,
              directionEn: rel.labelEn,
              pan: rel.pan,
            };
          });

          if (latestNearestPlaces.length === 0 && (geo?.road || geo?.suburb)) {
            latestNearestPlaces = [
              {
                name: geo.road || geo.suburb || "Current area",
                kind: geo.road ? "road" : "area",
                distanceM: 0,
                directionTe: "ఇక్కడే",
                directionEn: "right here",
                pan: 0,
              },
            ];
          }

          latestSensors.recentCrossedPlaces = recentCrossedEntries.map((r) => r.name);
          latestSensors.nearestPlaces = latestNearestPlaces.map(
            (n) => `${n.name} (${n.distanceM}m, ${n.directionTe})`
          );

          lastLocationIntelAt = checkTime;
          lastLocationIntelCoords = { lat, lon };

          sendToClient({
            type: "location_context",
            address: latestSensors.address ?? null,
            road: lastRoadName,
            suburb: lastSuburbName,
            speedKmH: computedSpeedKmH,
            travelState: latestSensors.travelState ?? "stationary",
            crossedNow,
            recentCrossedPlaces: latestSensors.recentCrossedPlaces,
            nearestPlaces: latestNearestPlaces,
          });

          if (currentMode === "navigation" && !force) {
            const minAlertGapMs = activeClonedVoice ? 22_000 : 10_000;
            const alertElapsed = checkTime - lastLocationAlertAt;
            const distFromLastAlert = lastNavAlertCoords
              ? haversineMeters(lastNavAlertCoords.lat, lastNavAlertCoords.lon, lat, lon)
              : 0;

            if (crossedNow.length > 0 && alertElapsed >= minAlertGapMs) {
              emitNavigationSceneAlert(
                "place_crossed",
                crossedNow.map((c) => c.name),
                latestSensors.nearestPlaces
              );
            } else if (
              lastNavAlertCoords &&
              distFromLastAlert >= (isVehicle ? 180 : 75) &&
              alertElapsed >= minAlertGapMs
            ) {
              emitNavigationSceneAlert(
                "location_transit",
                latestSensors.recentCrossedPlaces,
                latestSensors.nearestPlaces
              );
            }
          }
        } finally {
          isGeocoding = false;
          locationRefreshPromise = null;
        }
      })();

      return locationRefreshPromise;
    };

    const mergeSensors = (incoming?: SensorSnapshot) => {
      if (!incoming) return;
      const now = Date.now();
      latestSensors = {
        ...latestSensors,
        ...incoming,
      };

      const lat = latestSensors.latitude;
      const lon = latestSensors.longitude;
      if (lat != null && lon != null) {
        let derivedKmH: number | null = null;
        if (incoming.speedMps != null && !Number.isNaN(incoming.speedMps)) {
          derivedKmH = Math.max(0, Math.round(incoming.speedMps * 3.6));
          if (derivedKmH >= 2) {
            lastMovementAt = now;
          }
        }
        if (prevFix) {
          const dtSec = Math.max(0.5, (now - prevFix.at) / 1000);
          const distM = haversineMeters(prevFix.lat, prevFix.lon, lat, lon);
          if (distM >= 8 && dtSec >= 1) {
            const stepKmH = Math.round((distM / dtSec) * 3.6);
            if (derivedKmH == null) {
              derivedKmH = stepKmH;
            }
            if (distM >= 10) {
              lastTravelBearingDeg = computeBearingDeg(
                prevFix.lat,
                prevFix.lon,
                lat,
                lon
              );
            }
            lastMovementAt = now;
            prevFix = { lat, lon, at: now };
          } else if (derivedKmH == null && now - lastMovementAt > 15_000) {
            derivedKmH = 0;
          }
        } else {
          prevFix = { lat, lon, at: now };
          lastMovementAt = now;
        }

        if (incoming.speedKmH != null && !Number.isNaN(incoming.speedKmH)) {
          computedSpeedKmH = Math.max(0, Math.round(incoming.speedKmH));
        } else if (derivedKmH != null) {
          computedSpeedKmH = derivedKmH;
        }

        if (
          incoming.gpsHeadingDeg != null &&
          !Number.isNaN(incoming.gpsHeadingDeg) &&
          computedSpeedKmH >= 3
        ) {
          lastTravelBearingDeg = incoming.gpsHeadingDeg;
        }

        latestSensors.speedKmH = computedSpeedKmH;
        latestSensors.travelState =
          computedSpeedKmH >= 14
            ? "vehicle"
            : computedSpeedKmH >= 2.2 || latestSensors.motionState === "walking"
              ? "walking"
              : "stationary";

        if (recentCrossedEntries.length > 0 && !latestSensors.recentCrossedPlaces?.length) {
          latestSensors.recentCrossedPlaces = recentCrossedEntries.map((r) => r.name);
        }
        if (latestNearestPlaces.length > 0 && !latestSensors.nearestPlaces?.length) {
          latestSensors.nearestPlaces = latestNearestPlaces.map(
            (n) => `${n.name} (${n.distanceM}m, ${n.directionTe})`
          );
        }
      }

      void refreshLocationIntelligence(false);
    };

    const runClientDeviceCommand = (
      callId: string,
      name: string,
      args: Record<string, unknown>
    ): Promise<Record<string, unknown>> => {
      const timeoutMs =
        name === "request_fresh_location"
          ? 3500
          : name === "capture_screen_view" ||
              name === "pick_files_from_manager" ||
              name === "modify_or_convert_file" ||
              name === "save_file_to_manager" ||
              name === "search_contacts" ||
              name === "get_youtube_history_and_taste" ||
              name === "search_and_open_youtube" ||
              name === "read_youtube_link"
            ? 12000
            : 6000;
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          pendingDeviceCommands.delete(callId);
          resolve({
            success: false,
            reason: "Device command timed out waiting for permission or browser response.",
          });
        }, timeoutMs);

        pendingDeviceCommands.set(callId, { resolve, timer });
        sendToClient({
          type: "device_command",
          callId,
          name,
          args,
        });
      });
    };

    const ensureFreshLocationIfMissing = async (callId: string) => {
      if (latestSensors.latitude != null && latestSensors.longitude != null) {
        return;
      }
      const res = await runClientDeviceCommand(`${callId}_loc`, "request_fresh_location", {});
      if (res && typeof res.sensors === "object" && res.sensors !== null) {
        mergeSensors(res.sensors as SensorSnapshot);
      }
    };

    const executeSingleToolCall = async (
      apiKey: string,
      name: string,
      callId: string,
      args: Record<string, unknown>
    ): Promise<Record<string, unknown>> => {
      try {
        if (name === "play_musical_instruments") {
          return {
            success: false,
            disabled: true,
            reason:
              "Music and instrument playback is disabled. Raw-microphone music analysis and singing evaluation remain permanently active.",
          };
        }
        if (name === "set_app_mode") {
          currentMode =
            args.mode === "walking"
              ? "walking"
              : args.mode === "navigation"
                ? "navigation"
                : args.mode === "music"
                  ? "music"
                  : "normal";
          return await runClientDeviceCommand(callId, name, args);
        }
        if (name === "get_music_analysis_and_test") {
          return {
            mode: currentMode,
            liveMetrics: latestMusicMetrics,
            lastSingingTurn: latestSingingSummary,
            latencyCalibration: latestLatencyResult,
            summaryText: formatMusicTelemetrySummary(
              latestMusicMetrics,
              latestSingingSummary,
              latestLatencyResult
            ),
          };
        }
        if (
          name === "modify_application_as_owner" ||
          name === "open_ai_studio_for_owner" ||
          name === "manage_private_link"
        ) {
          const verified = await verifyFirebaseOwnerFromToken(
            latestFirebaseIdToken
          );
          isVerifiedOwnerSession = verified.isOwner;
          if (!verified.isOwner) {
            return {
              success: false,
              ownerOnly: true,
              error:
                "Access denied: Only verified application owners can modify the application or open Google AI Studio.",
            };
          }
          return await runClientDeviceCommand(callId, name, args);
        }
        if (CLIENT_COMMAND_TOOLS.has(name)) {
          const clientRes = await runClientDeviceCommand(callId, name, args);
          if (
            name === "calibrate_audio_latency" &&
            clientRes &&
            typeof clientRes.latencyResult === "object" &&
            clientRes.latencyResult !== null
          ) {
            latestLatencyResult = clientRes.latencyResult as LatencyCalibrationSnapshot;
          }
          return clientRes;
        }
        if (name === "search_web_realtime") {
          const query = String(args.query ?? "").trim();
          const includeLoc = Boolean(args.include_user_location);
          if (!query) {
            return { note: "Empty search query provided." };
          }
          if (includeLoc) {
            await ensureFreshLocationIfMissing(callId);
          }
          const searchRes = await executeWebSearch(
            apiKey,
            query,
            latestSensors,
            includeLoc
          );
          return {
            query,
            answer: searchRes.answer,
            sources: searchRes.sources,
          };
        }
        if (name === "get_crossed_and_upcoming_places") {
          await ensureFreshLocationIfMissing(callId);
          const lat = latestSensors.latitude;
          const lon = latestSensors.longitude;
          if (lat == null || lon == null) {
            return {
              needsPermission: true,
              note: "Location coordinates are not yet available. Ask Bhuvanesh politely in Telugu to turn ON Location permission.",
            };
          }
          if (
            Date.now() - lastLocationIntelAt > 5000 ||
            latestNearestPlaces.length === 0
          ) {
            await Promise.race([
              refreshLocationIntelligence(true),
              new Promise((r) => setTimeout(r, 3200)),
            ]);
          }
          return {
            address: latestSensors.address ?? "GPS coordinates still resolving",
            currentRoad: lastRoadName,
            currentArea: lastSuburbName,
            speedKmH: computedSpeedKmH,
            travelState: latestSensors.travelState ?? "stationary",
            compassHeadingDeg: latestSensors.compassHeadingDeg ?? null,
            compassCardinal:
              latestSensors.compassHeadingDeg != null
                ? degreesToCardinal(latestSensors.compassHeadingDeg)
                : null,
            recentCrossedPlaces: recentCrossedEntries.map((r) => r.name),
            nearestPlaces: latestNearestPlaces,
          };
        }
        if (name === "get_current_location_and_sensors") {
          await ensureFreshLocationIfMissing(callId);
          const lat = latestSensors.latitude;
          const lon = latestSensors.longitude;
          if (lat != null && lon != null && (!latestSensors.address || latestNearestPlaces.length === 0)) {
            await Promise.race([
              refreshLocationIntelligence(true),
              new Promise((r) => setTimeout(r, 2800)),
            ]);
          }
          const address = latestSensors.address ?? null;
          return {
            sensors: formatSensorSummary(latestSensors),
            address: address ?? "GPS coordinates still acquiring",
            latitude: lat ?? null,
            longitude: lon ?? null,
            speedKmH: computedSpeedKmH,
            travelState: latestSensors.travelState ?? "stationary",
            recentCrossedPlaces: recentCrossedEntries.map((r) => r.name),
            nearestPlaces: latestNearestPlaces,
            compassHeadingDeg: latestSensors.compassHeadingDeg ?? null,
            compassCardinal:
              latestSensors.compassHeadingDeg != null
                ? degreesToCardinal(latestSensors.compassHeadingDeg)
                : null,
            motionState: latestSensors.motionState ?? "unknown",
            stepsCount: latestSensors.stepsCount ?? 0,
            lightLevel: latestSensors.lightLevel ?? "unknown",
            torchOn: Boolean(latestSensors.torchOn),
          };
        }
        if (name === "get_walking_route") {
          await ensureFreshLocationIfMissing(callId);
          const destination = String(args.destination ?? "").trim();
          const lat = latestSensors.latitude;
          const lon = latestSensors.longitude;

          if (lat == null || lon == null) {
            return {
              needsPermission: true,
              note: "Location coordinates are not yet available. Ask Bhuvanesh politely in Telugu to make sure Location permission is turned ON.",
            };
          }
          if (!destination) {
            return { note: "Ask Bhuvanesh which destination he wants to walk to." };
          }
          const candidates = await searchPlaceNear(destination, lat, lon);
          const best = candidates[0];
          if (best) {
            const bearing = computeBearingDeg(lat, lon, best.lat, best.lon);
            const turnCue = relativeTurnCue(latestSensors.compassHeadingDeg, bearing);
            const osrm = await fetchOsrmFootRoute(
              lat,
              lon,
              best.lat,
              best.lon,
              latestSensors.compassHeadingDeg
            );
            if (osrm) {
              sendToClient({
                type: "navigation_route",
                route: {
                  destinationName: best.name,
                  destinationLat: best.lat,
                  destinationLon: best.lon,
                  walkingDistanceMeters: osrm.distanceMeters,
                  estimatedWalkMinutes: osrm.durationMinutes,
                  waypoints: osrm.waypoints,
                },
              });
              return {
                destinationName: best.name,
                straightLineMeters: best.distanceM,
                walkingDistanceMeters: osrm.distanceMeters,
                estimatedWalkMinutes: osrm.durationMinutes,
                initialFacingInstruction: turnCue,
                targetBearingDeg: Math.round(bearing),
                targetCardinal: degreesToCardinal(bearing),
                steps: osrm.steps,
                activeCompassTrackingStarted: true,
                currentSensors: formatSensorSummary(latestSensors),
              };
            }
            sendToClient({
              type: "navigation_route",
              route: {
                destinationName: best.name,
                destinationLat: best.lat,
                destinationLon: best.lon,
                walkingDistanceMeters: best.distanceM,
                estimatedWalkMinutes: Math.max(1, Math.round(best.distanceM / 75)),
                waypoints: [
                  {
                    lat: best.lat,
                    lon: best.lon,
                    instruction: `Walk towards ${best.name} (${degreesToCardinal(bearing).en} / ${degreesToCardinal(bearing).te}) for about ${best.distanceM} meters.`,
                    cardinal: degreesToCardinal(bearing),
                    distanceMeters: best.distanceM,
                    bearingDeg: bearing,
                  },
                ],
              },
            });
            return {
              destinationName: best.name,
              approximateDistanceMeters: best.distanceM,
              initialFacingInstruction: turnCue,
              targetBearingDeg: Math.round(bearing),
              targetCardinal: degreesToCardinal(bearing),
              activeCompassTrackingStarted: true,
              currentSensors: formatSensorSummary(latestSensors),
            };
          }
          const textFallback = await fallbackSearchPlaceText(
            apiKey,
            `Give concise pedestrian walking direction guidance from coordinates (${lat}, ${lon}) (${latestSensors.address ?? ""}) to "${destination}". Mention approximate direction (North/East/South/West) and distance.`
          );
          return {
            destinationQuery: destination,
            guidance: textFallback,
            currentSensors: formatSensorSummary(latestSensors),
          };
        }
        if (name === "find_nearby_places") {
          await ensureFreshLocationIfMissing(callId);
          const category = String(args.category ?? "").trim();
          const lat = latestSensors.latitude;
          const lon = latestSensors.longitude;
          if (lat == null || lon == null) {
            return {
              needsPermission: true,
              note: "Location coordinates are not available yet. Ask Bhuvanesh politely to enable GPS/location permission.",
            };
          }
          const places = await searchPlaceNear(category, lat, lon);
          if (places.length > 0) {
            return {
              places: places.slice(0, 4).map((p) => {
                const bearing = computeBearingDeg(lat, lon, p.lat, p.lon);
                return {
                  name: p.name,
                  distanceMeters: p.distanceM,
                  directionFromUser: relativeTurnCue(
                    latestSensors.compassHeadingDeg,
                    bearing
                  ),
                  cardinal: degreesToCardinal(bearing),
                };
              }),
            };
          }
          const textFallback = await fallbackSearchPlaceText(
            apiKey,
            `List 3 closest "${category}" places near latitude ${lat}, longitude ${lon} (${latestSensors.address ?? ""}) with brief direction and approximate distance.`
          );
          return { summary: textFallback };
        }
      } catch (err) {
        console.error("Tool execution error:", err);
        return {
          note:
            err instanceof Error
              ? err.message
              : "Could not complete that lookup right now.",
        };
      }
      return { note: "Requested tool finished." };
    };

    const handleToolCalls = async (
      activeSession: LiveSession,
      apiKey: string,
      message: LiveServerMessage,
      isExtendedThinkingSession: boolean
    ) => {
      const calls = message.toolCall?.functionCalls ?? [];
      if (calls.length === 0) return;
      activeToolCallsInFlight += calls.length;

      const responses = await Promise.all(
        calls.map(async (call) => {
          const name = call.name ?? "";
          const callId = call.id ?? `${name}_${Date.now()}`;
          const args = (call.args ?? {}) as Record<string, unknown>;
          const result = await executeSingleToolCall(apiKey, name, callId, args);

          return {
            id: call.id,
            name,
            response: result,
            ...(isExtendedThinkingSession
              ? { scheduling: FunctionResponseScheduling.WHEN_IDLE }
              : {}),
          };
        })
      );

      activeToolCallsInFlight = Math.max(0, activeToolCallsInFlight - calls.length);

      if (!isClosed && session === activeSession) {
        try {
          activeSession.sendToolResponse({ functionResponses: responses });
        } catch (err) {
          console.error("Failed to send tool response:", err);
        }
      }
    };

    const abortClonedTurn = () => {
      clonedTurnNonce++;
      if (clonedAbortController) {
        clonedAbortController.abort();
        clonedAbortController = null;
      }
      isClonedTurnRunning = false;
    };

    const runClonedAssistantTurn = async (params: {
      kind: "user" | "scene_alert" | "timer_alert";
      wavBuffer?: Buffer;
      frames?: string[];
      promptText?: string;
    }) => {
      const profile = activeClonedVoice;
      if (!profile || isClosed) return;

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        sendToClient({ type: "error", message: "GEMINI_API_KEY is not configured." });
        return;
      }

      abortClonedTurn();
      const myTurn = clonedTurnNonce;
      const controller = new AbortController();
      clonedAbortController = controller;
      isClonedTurnRunning = true;

      try {
        const ai = createFastRestAiClient(apiKey);
        const sysBase =
          currentMode === "walking"
            ? buildWalkingSystemInstruction({
                type: "start",
                mode: currentMode,
                sensors: latestSensors,
                previousSessionsSummary: latestPreviousSessionsSummary,
                downloadedPlaceActive,
                downloadedPlacePackSummary,
                isAppOwner: isVerifiedOwnerSession,
                appTitle: latestAppTitle,
                customSystemPrompt: latestCustomSystemPrompt,
                publicAppUrl: latestPublicAppUrl,
              })
            : currentMode === "navigation"
              ? buildNavigationSystemInstruction({
                  type: "start",
                  mode: currentMode,
                  sensors: latestSensors,
                  previousSessionsSummary: latestPreviousSessionsSummary,
                  downloadedPlaceActive,
                  downloadedPlacePackSummary,
                  isAppOwner: isVerifiedOwnerSession,
                  appTitle: latestAppTitle,
                  customSystemPrompt: latestCustomSystemPrompt,
                  publicAppUrl: latestPublicAppUrl,
                })
              : currentMode === "music"
                ? buildMusicSystemInstruction({
                    type: "start",
                    mode: currentMode,
                    sensors: latestSensors,
                    musicMetrics: latestMusicMetrics,
                    singingSummary: latestSingingSummary,
                    latencyResult: latestLatencyResult,
                    previousSessionsSummary: latestPreviousSessionsSummary,
                    downloadedPlaceActive,
                    downloadedPlacePackSummary,
                    isAppOwner: isVerifiedOwnerSession,
                    appTitle: latestAppTitle,
                    customSystemPrompt: latestCustomSystemPrompt,
                    publicAppUrl: latestPublicAppUrl,
                  })
                : buildNormalSystemInstruction({
                    type: "start",
                    mode: currentMode,
                    sensors: latestSensors,
                    previousSessionsSummary: latestPreviousSessionsSummary,
                    downloadedPlaceActive,
                    downloadedPlacePackSummary,
                    isAppOwner: isVerifiedOwnerSession,
                    appTitle: latestAppTitle,
                    customSystemPrompt: latestCustomSystemPrompt,
                    publicAppUrl: latestPublicAppUrl,
                  });

        const clonedVoicePromptAddendum = `
Custom Cloned Voice TTS Output Rules:
- Your response text will be spoken directly through Bhuvanesh's activated custom cloned voice TTS engine.
- Write strictly as natural, warm spoken Telugu (plus concise Sanskrit shlokas/terms ONLY when Bhuvanesh asks about Sanskrit in normal mode) with NO markdown symbols, bullet lists, asterisks, URLs, or visual formatting.
- Keep sentences natural and punchy for fast voice playback, while remaining thorough and genuinely helpful.`;

        const userParts: Part[] = [];
        const attachedFrames = params.frames?.length
          ? params.frames.slice(-2)
          : latestVideoJpeg
            ? [latestVideoJpeg]
            : [];

        for (const frameB64 of attachedFrames) {
          userParts.push({
            inlineData: {
              mimeType: "image/jpeg",
              data: frameB64,
            },
          });
        }

        if (params.wavBuffer && params.wavBuffer.byteLength > 44) {
          userParts.push({
            inlineData: {
              mimeType: "audio/wav",
              data: params.wavBuffer.toString("base64"),
            },
          });
        }

        if (params.promptText) {
          userParts.push({ text: params.promptText });
        } else {
          const sensorSummary = formatSensorSummary(latestSensors);
          const musicTelemetry =
            currentMode === "music" || latestSingingSummary?.wasSinging
              ? ` | Music telemetry: ${formatMusicTelemetrySummary(latestMusicMetrics, latestSingingSummary, latestLatencyResult)}`
              : "";
          userParts.push({
            text: `[User shared raw unprocessed mic audio (natural speech, singing, or ambient sounds) with live continuous camera frames attached. Live sensors: ${sensorSummary}${musicTelemetry}. Analyze speech, singing, ambient sounds, and camera context carefully and respond in natural conversational Telugu (or sing melodically if asked or jamming!).]`,
          });
        }

        const userContent: Content = {
          role: "user",
          parts: userParts,
        };

        // Keep lightweight history (strip heavy inline media from older turns so multi-turn stays <1.5s)
        const requestContents: Content[] = [...clonedHistory, userContent];
        let finalModelText = "";
        let didTranscribeAudioFallback = false;

        for (let round = 0; round < 5; round++) {
          if (controller.signal.aborted || myTurn !== clonedTurnNonce || isClosed) {
            return;
          }
          let resp: Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>> | null =
            null;

          const baseOrder: Array<{
            model: string;
            thinkingLevel: ThinkingLevel;
          }> = [
            { model: "gemini-3.1-flash-lite", thinkingLevel: ThinkingLevel.MINIMAL },
            { model: "gemini-4-hydrogen", thinkingLevel: ThinkingLevel.LOW },
          ];

          const attemptConfigs = baseOrder.filter((c) => !isModelInCooldown(c.model));
          if (attemptConfigs.length === 0) {
            attemptConfigs.push({
              model: "gemini-3.1-flash-lite",
              thinkingLevel: ThinkingLevel.MINIMAL,
            });
          }

          let lastAttemptErr: unknown = null;
          for (let aIdx = 0; aIdx < attemptConfigs.length; aIdx++) {
            const attempt = attemptConfigs[aIdx];
            if (aIdx > 0) {
              await new Promise((r) => setTimeout(r, 150));
            }
            if (controller.signal.aborted || myTurn !== clonedTurnNonce || isClosed) {
              return;
            }
            try {
              resp = await ai.models.generateContent({
                model: attempt.model,
                contents: requestContents,
                config: {
                  abortSignal: controller.signal,
                  maxOutputTokens: 320,
                  systemInstruction: `${sysBase}\n${clonedVoicePromptAddendum}`,
                  tools: [{ functionDeclarations: syncClonedFunctionTools }],
                  thinkingConfig: { thinkingLevel: attempt.thinkingLevel },
                },
              });
              break;
            } catch (attemptErr) {
              lastAttemptErr = attemptErr;
              markModelCooldownIfRateLimited(attempt.model, attemptErr);
              if (controller.signal.aborted) {
                throw attemptErr;
              }
              const msgStr =
                attemptErr instanceof Error
                  ? attemptErr.message
                  : String(attemptErr);
              const canTryNextModel =
                aIdx < attemptConfigs.length - 1 &&
                (msgStr.includes("503") ||
                  msgStr.includes("504") ||
                  msgStr.includes("DEADLINE_EXCEEDED") ||
                  msgStr.includes("UNAVAILABLE") ||
                  msgStr.includes("high demand") ||
                  msgStr.toLowerCase().includes("timeout") ||
                  isQuotaOrRateLimitError(attemptErr) ||
                  msgStr.includes("400"));
              if (!canTryNextModel) {
                // Before giving up on audio turn, try transcribing audio via gemini-3.5-transcribe
                break;
              }
            }
          }

          if (
            !resp &&
            !didTranscribeAudioFallback &&
            round === 0 &&
            params.wavBuffer &&
            params.wavBuffer.byteLength > 44 &&
            !controller.signal.aborted
          ) {
            didTranscribeAudioFallback = true;
            try {
              const transResp = await ai.models.generateContent({
                model: "gemini-3.5-transcribe",
                contents: {
                  parts: [
                    {
                      inlineData: {
                        mimeType: "audio/wav",
                        data: params.wavBuffer.toString("base64"),
                      },
                    },
                    {
                      text: "Transcribe the spoken Telugu, English, or Sanskrit audio accurately.",
                    },
                  ],
                },
                config: { abortSignal: controller.signal },
              });
              const transcript = transResp.text?.trim();
              if (transcript) {
                const textOnlyParts = userParts.filter(
                  (p) => !p.inlineData || p.inlineData.mimeType !== "audio/wav"
                );
                textOnlyParts.push({
                  text: `[User spoke: "${transcript}"]`,
                });
                requestContents[requestContents.length - 1] = {
                  role: "user",
                  parts: textOnlyParts,
                };
                resp = await ai.models.generateContent({
                  model: "gemini-3.1-flash-lite",
                  contents: requestContents,
                  config: {
                    abortSignal: controller.signal,
                    systemInstruction: `${sysBase}\n${clonedVoicePromptAddendum}`,
                    tools: [{ functionDeclarations: syncClonedFunctionTools }],
                    thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
                  },
                });
              }
            } catch (transErr) {
              markModelCooldownIfRateLimited("gemini-3.5-transcribe", transErr);
              lastAttemptErr = lastAttemptErr ?? transErr;
            }
          }

          if (!resp) {
            throw lastAttemptErr ?? new Error("Assistant request failed.");
          }

          if (controller.signal.aborted || myTurn !== clonedTurnNonce || isClosed) {
            return;
          }

          const modelContent = resp.candidates?.[0]?.content;
          const calls = resp.functionCalls ?? [];

          if (calls.length > 0) {
            if (modelContent) {
              requestContents.push(modelContent);
            }
            let capturedScreenThisRound = false;
            const toolParts: Part[] = await Promise.all(
              calls.map(async (call, idx) => {
                const fnName = call.name ?? "";
                const callId = call.id ?? `${fnName}_${Date.now()}_${idx}`;
                const fnArgs = (call.args ?? {}) as Record<string, unknown>;
                const result = await executeSingleToolCall(
                  apiKey,
                  fnName,
                  callId,
                  fnArgs
                );
                if (fnName === "capture_screen_view" && result.success === true) {
                  capturedScreenThisRound = true;
                }
                return {
                  functionResponse: {
                    name: fnName,
                    id: callId,
                    response: result,
                  },
                };
              })
            );
            if (capturedScreenThisRound && latestVideoJpeg) {
              toolParts.push({
                inlineData: {
                  mimeType: "image/jpeg",
                  data: latestVideoJpeg,
                },
              });
            }
            requestContents.push({
              role: "user",
              parts: toolParts,
            });
            continue;
          }

          finalModelText = cleanTextForTts(resp.text ?? "");
          break;
        }

        if (
          !finalModelText ||
          controller.signal.aborted ||
          myTurn !== clonedTurnNonce ||
          isClosed
        ) {
          if (!controller.signal.aborted && myTurn === clonedTurnNonce && !isClosed) {
            sendToClient({ type: "turn_complete" });
          }
          return;
        }

        sendToClient({
          type: "transcript",
          speaker: "ai",
          text: finalModelText,
        });

        // Persist lightweight text turn summary in conversation history
        if (params.kind === "user") {
          clonedHistory.push({
            role: "user",
            parts: [
              {
                text: `[Voice+Camera turn in ${currentMode} mode. Sensors: ${formatSensorSummary(latestSensors)}]`,
              },
            ],
          });
          clonedHistory.push({
            role: "model",
            parts: [{ text: finalModelText }],
          });
          if (clonedHistory.length > 16) {
            clonedHistory = clonedHistory.slice(-16);
          }
        }

        let carryByte: Buffer | null = null;
        for await (const pcmChunk of streamPcmWithProfile(
          ai,
          finalModelText,
          profile,
          currentMode,
          controller.signal
        )) {
          if (controller.signal.aborted || myTurn !== clonedTurnNonce || isClosed) {
            return;
          }
          const combined: Buffer = carryByte
            ? Buffer.concat([carryByte, pcmChunk])
            : pcmChunk;
          const alignedLen: number =
            combined.byteLength - (combined.byteLength % 2);
          carryByte =
            alignedLen < combined.byteLength ? combined.subarray(alignedLen) : null;
          const alignedChunk = combined.subarray(0, alignedLen);
          if (alignedChunk.byteLength > 0) {
            sendToClient({
              type: "audio",
              data: alignedChunk.toString("base64"),
            });
          }
        }

        if (!controller.signal.aborted && myTurn === clonedTurnNonce && !isClosed) {
          sendToClient({ type: "turn_complete" });
        }
      } catch (err) {
        if (controller.signal.aborted || myTurn !== clonedTurnNonce || isClosed) {
          return;
        }
        const cleanMsg = formatReadableApiError(
          err,
          "Cloned voice response failed."
        );
        console.error("Cloned assistant turn error:", cleanMsg);
        sendToClient({
          type: "error",
          message: cleanMsg,
        });
      } finally {
        if (myTurn === clonedTurnNonce) {
          isClonedTurnRunning = false;
          if (clonedAbortController === controller) {
            clonedAbortController = null;
          }
        }
      }
    };

    const buildSceneAlertPrompt = (
      reason:
        | "initial"
        | "visual_change"
        | "idle_check"
        | "manual_scan"
        | "path_check"
        | "nav_start"
        | "place_crossed"
        | "location_transit"
        | "music_start",
      crossedPlaces?: string[],
      nearbyPlaces?: string[]
    ): string => {
      const sensorText = formatSensorSummary(latestSensors);
      const darkTorchHint =
        latestSensors.lightLevel === "dark" && !latestSensors.torchOn
          ? " Note: The environment is very dark and flashlight is currently OFF — call set_flashlight(enabled: true) if lighting is needed to see safely."
          : "";
      const crossedList =
        crossedPlaces && crossedPlaces.length > 0
          ? crossedPlaces
          : recentCrossedEntries.map((r) => r.name);
      const nearbyList =
        nearbyPlaces && nearbyPlaces.length > 0
          ? nearbyPlaces
          : latestNearestPlaces.map(
              (n) => `${n.name} (${n.distanceM}m, ${n.directionTe})`
            );
      const crossedLine =
        crossedList.length > 0
          ? ` Recently crossed: ${crossedList.slice(-3).join(", ")}.`
          : "";
      const nearbyLine =
        nearbyList.length > 0
          ? ` Nearest places: ${nearbyList.slice(0, 4).join(", ")}.`
          : "";

      if (reason === "music_start") {
        const musicInfo = formatMusicTelemetrySummary(
          latestMusicMetrics,
          latestSingingSummary,
          latestLatencyResult
        );
        return `[MUSIC ANALYSIS MODE ACTIVATED BY VOICE. ${musicInfo}. Warmly welcome Bhuvanesh to Music Analysis Mode in natural Telugu (1-2 enthusiastic sentences), briefly mention that raw studio mic is ready to recognize his voice pitch, Swara, tone, expression, and singing beat (laya) (music playback is disabled), and invite him to sing, share any musical idea, or test his voice.]`;
      }
      if (reason === "nav_start") {
        const speedDesc = `${computedSpeedKmH} km/h (${latestSensors.travelState ?? "stationary"})`;
        return `[LIVE LOCATION NAVIGATION STARTED. Live sensors: ${sensorText}. Speed: ${speedDesc}.${crossedLine}${nearbyLine}${darkTorchHint} Greet Bhuvanesh briefly in calm, clear everyday Telugu, confirm Live Location Navigation is active combining location, camera, and mic (tap once anytime to talk or interrupt), state his current road/area and movement speed if moving, and tell him the nearest prominent places around him with distance and direction.]`;
      }
      if (reason === "place_crossed") {
        const crossedText =
          crossedList.length > 0 ? crossedList.join(", ") : "current street";
        return `[PLACE OR ROAD JUST CROSSED. Crossed right now: ${crossedText}. Live sensors: ${sensorText}.${nearbyLine}${darkTorchHint} Announce clearly in 1-2 short Telugu sentences that Bhuvanesh just crossed ${crossedText}, and mention 1-2 nearest places around/ahead with distance and left/right/ahead direction (checking attached camera frames for road context).]`;
      }
      if (reason === "location_transit") {
        return `[LIVE TRAVEL SURROUNDINGS UPDATE. Live sensors: ${sensorText}.${crossedLine}${nearbyLine}${darkTorchHint} Give a crisp 1-2 sentence Telugu update on where Bhuvanesh currently is, any place just crossed, travel speed if in a vehicle/walking, and nearest surrounding landmarks.]`;
      }
      if (reason === "initial") {
        return `[WALKING GUIDE ACTIVATED. Live sensors: ${sensorText}.${darkTorchHint} Briefly greet Bhuvanesh in 1 short soft sentence in easy Telugu, tell him you are watching with the camera and ready to guide him (and that he can tap once anytime to talk or interrupt), and describe what is right in front of the camera right now.]`;
      }
      if (reason === "manual_scan") {
        return `[USER SWIPED LEFT FOR 360/SURROUNDINGS SCAN. Live sensors: ${sensorText}.${crossedLine}${nearbyLine}${darkTorchHint} Inspect the latest camera frames, location landmarks, and compass facing direction carefully. If there is a close hazard on left/center/right, call play_spatial_cue first, then describe his surroundings, obstacles, people, or landmarks clearly in calm, simple Telugu.]`;
      }
      if (reason === "path_check") {
        return `[USER SWIPED DOWN FOR IMMEDIATE PATH CHECK. Live sensors: ${sensorText}.${nearbyLine}${darkTorchHint} Inspect the latest camera frames and GPS/compass sensors carefully. Tell Bhuvanesh immediately if the path straight ahead is clear or obstructed, using simple Telugu and play_spatial_cue if there is an obstacle.]`;
      }
      if (reason === "visual_change") {
        return `[CAMERA CHANGE DETECTED. Live sensors: ${sensorText}.${nearbyLine}${darkTorchHint} Look carefully at the latest camera frames. Announce the important change in surroundings softly in very simple Telugu (and call play_spatial_cue if an obstacle or person is close on left/center/right) to help Bhuvanesh stay safe or move comfortably.]`;
      }
      return `[QUIET SURROUNDINGS CHECK. Live sensors: ${sensorText}.${crossedLine}${nearbyLine}${darkTorchHint} Bhuvanesh is staying in active guide mode. Briefly check the latest camera frames and location, and give a calm, simple Telugu update on the path ahead or surroundings so he feels guided and safe.]`;
    };

    const dispatchToSession = (activeSession: LiveSession, msg: ClientMessage) => {
      try {
        if (msg.type === "activity_start") {
          suppressAudioUntilNextCommit = isModelTurnActive;
          emittedAudioInTurn = false;
          activeSession.sendRealtimeInput({ activityStart: {} });
        } else if (msg.type === "activity_end") {
          suppressAudioUntilNextCommit = false;
          emittedAudioInTurn = false;
          activeSession.sendRealtimeInput({ activityEnd: {} });
        } else if (msg.type === "audio") {
          activeSession.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        } else if (msg.type === "video") {
          latestVideoJpeg = msg.data;
          activeSession.sendRealtimeInput({
            video: {
              data: msg.data,
              mimeType: "image/jpeg",
            },
          });
        } else if (msg.type === "scene_alert") {
          mergeSensors(msg.sensors);
          if (suppressAudioUntilNextCommit) return;
          emittedAudioInTurn = false;
          const promptText = buildSceneAlertPrompt(
            msg.reason,
            msg.crossedPlaces,
            msg.nearbyPlaces
          );
          activeSession.sendClientContent({
            turns: [{ role: "user", parts: [{ text: promptText }] }],
            turnComplete: true,
          });
        } else if (msg.type === "timer_alert") {
          suppressAudioUntilNextCommit = false;
          emittedAudioInTurn = false;
          const labelPart = msg.label ? ` for "${msg.label}"` : "";
          activeSession.sendClientContent({
            turns: [
              {
                role: "user",
                parts: [
                  {
                    text: `[TIMER COMPLETED: The ${msg.seconds}-second timer${labelPart} has finished. Gently announce this to Bhuvanesh in simple Telugu.]`,
                  },
                ],
              },
            ],
            turnComplete: true,
          });
        }
      } catch (err) {
        console.error("Failed to dispatch realtime input:", err);
      }
    };

    const closeActiveSession = () => {
      connectionNonce++;
      pendingQueue.length = 0;
      isModelTurnActive = false;
      suppressAudioUntilNextCommit = false;
      emittedAudioInTurn = false;
      activeToolCallsInFlight = 0;
      hasSeenInteractionStatus = false;
      abortClonedTurn();
      for (const [id, entry] of pendingDeviceCommands.entries()) {
        clearTimeout(entry.timer);
        entry.resolve({ success: false, reason: "Session closed." });
        pendingDeviceCommands.delete(id);
      }
      if (session) {
        try {
          session.close();
        } catch {
          // ignore close errors
        }
        session = null;
      }
    };

    const connectGeminiLive = async (startMsg?: StartPayload) => {
      const targetMode: AppMode =
        startMsg?.mode === "walking"
          ? "walking"
          : startMsg?.mode === "navigation"
            ? "navigation"
            : startMsg?.mode === "music"
              ? "music"
              : "normal";
      currentMode = targetMode;
      if (startMsg && "clonedVoice" in startMsg) {
        activeClonedVoice = startMsg.clonedVoice ?? null;
      }
      if (startMsg?.musicMetrics) {
        latestMusicMetrics = startMsg.musicMetrics;
      }
      if (startMsg?.singingSummary) {
        latestSingingSummary = startMsg.singingSummary;
      }
      if (startMsg?.latencyResult) {
        latestLatencyResult = startMsg.latencyResult;
      }
      if (typeof startMsg?.previousSessionsSummary === "string") {
        latestPreviousSessionsSummary = startMsg.previousSessionsSummary;
      }
      if (typeof startMsg?.downloadedPlaceActive === "boolean") {
        downloadedPlaceActive = startMsg.downloadedPlaceActive;
      }
      if (typeof startMsg?.downloadedPlacePackSummary === "string") {
        downloadedPlacePackSummary = startMsg.downloadedPlacePackSummary;
      }
      if (typeof startMsg?.appTitle === "string") {
        latestAppTitle = startMsg.appTitle;
      }
      if (typeof startMsg?.customSystemPrompt === "string") {
        latestCustomSystemPrompt = startMsg.customSystemPrompt;
      }
      if (typeof startMsg?.publicAppUrl === "string" && startMsg.publicAppUrl) {
        latestPublicAppUrl = startMsg.publicAppUrl;
      }
      if (startMsg && "firebaseIdToken" in startMsg) {
        latestFirebaseIdToken = startMsg.firebaseIdToken ?? null;
        const verified = await verifyFirebaseOwnerFromToken(
          latestFirebaseIdToken
        );
        isVerifiedOwnerSession = verified.isOwner;
      }
      mergeSensors(startMsg?.sensors);
      if (startMsg?.location) {
        mergeSensors({
          latitude: startMsg.location.latitude,
          longitude: startMsg.location.longitude,
        });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        sendToClient({
          type: "error",
          message: "GEMINI_API_KEY is not configured.",
        });
        clientWs.close();
        return;
      }

      if (activeClonedVoice) {
        closeActiveSession();
        isConnecting = false;
        clonedListening = false;
        clonedPcmChunks = [];
        clonedTurnFrames = [];
        sendToClient({
          type: "ready",
          mode: currentMode,
          clonedVoiceActive: true,
        });
        return;
      }

      closeActiveSession();
      const myNonce = connectionNonce;
      isConnecting = true;

      try {
        const ai = createServerAiClient(apiKey);
        const allNonBlockingTools: FunctionDeclaration[] = [
          ...deviceControlTools,
          ...workspaceMediaTools,
          ...locationNavigationTools,
          ...knowledgeAndWebTools,
          ...appControlTools,
          ...musicTools,
        ];

        const connectOnce = (liveModel: string, enableExtendedThinking: boolean) =>
          ai.live.connect({
            model: liveModel,
            config: {
              responseModalities: [Modality.AUDIO],
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              ...(enableExtendedThinking
                ? {
                    thinkingConfig: {
                      thinkingLevel: ThinkingLevel.LOW,
                    },
                  }
                : {}),
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: "Zephyr" },
                },
              },
              // Enable sliding-window context compression so continuous 1 FPS live camera
              // video + raw 16kHz PCM audio sessions run seamlessly without 2-minute disconnects.
              contextWindowCompression: {
                slidingWindow: {},
              },
              // All modes use manual single-tap turns (activityStart / activityEnd)
              // so background noise never triggers unwanted interruptions and one-finger
              // tap cleanly interrupts AI playback and starts user recording anytime.
              realtimeInputConfig: {
                automaticActivityDetection: {
                  disabled: true,
                },
              },
              tools: [
                {
                  functionDeclarations: enableExtendedThinking
                    ? allNonBlockingTools
                    : syncClonedFunctionTools,
                },
              ],
              systemInstruction:
                targetMode === "walking"
                  ? buildWalkingSystemInstruction({
                      ...startMsg,
                      type: "start",
                      sensors: latestSensors,
                      previousSessionsSummary: latestPreviousSessionsSummary,
                      downloadedPlaceActive,
                      downloadedPlacePackSummary,
                      isAppOwner: isVerifiedOwnerSession,
                      appTitle: latestAppTitle,
                      customSystemPrompt: latestCustomSystemPrompt,
                      publicAppUrl: latestPublicAppUrl,
                    })
                  : targetMode === "navigation"
                    ? buildNavigationSystemInstruction({
                        ...startMsg,
                        type: "start",
                        sensors: latestSensors,
                        previousSessionsSummary: latestPreviousSessionsSummary,
                        downloadedPlaceActive,
                        downloadedPlacePackSummary,
                        isAppOwner: isVerifiedOwnerSession,
                        appTitle: latestAppTitle,
                        customSystemPrompt: latestCustomSystemPrompt,
                        publicAppUrl: latestPublicAppUrl,
                      })
                    : targetMode === "music"
                      ? buildMusicSystemInstruction({
                          ...startMsg,
                          type: "start",
                          sensors: latestSensors,
                          musicMetrics: latestMusicMetrics,
                          singingSummary: latestSingingSummary,
                          latencyResult: latestLatencyResult,
                          previousSessionsSummary: latestPreviousSessionsSummary,
                          downloadedPlaceActive,
                          downloadedPlacePackSummary,
                          isAppOwner: isVerifiedOwnerSession,
                          appTitle: latestAppTitle,
                          customSystemPrompt: latestCustomSystemPrompt,
                          publicAppUrl: latestPublicAppUrl,
                        })
                      : buildNormalSystemInstruction({
                          ...startMsg,
                          type: "start",
                          sensors: latestSensors,
                          previousSessionsSummary: latestPreviousSessionsSummary,
                          downloadedPlaceActive,
                          downloadedPlacePackSummary,
                          isAppOwner: isVerifiedOwnerSession,
                          appTitle: latestAppTitle,
                          customSystemPrompt: latestCustomSystemPrompt,
                          publicAppUrl: latestPublicAppUrl,
                        }),
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                if (myNonce !== connectionNonce || isClosed) return;

                if (message.toolCall?.functionCalls?.length) {
                  void handleToolCalls(
                    liveSession,
                    apiKey,
                    message,
                    enableExtendedThinking
                  );
                }

                const serverContent = message.serverContent;
                if (!serverContent) return;

                if (serverContent.interrupted) {
                  isModelTurnActive = false;
                  suppressAudioUntilNextCommit = false;
                  emittedAudioInTurn = false;
                  sendToClient({ type: "interrupted" });
                }

                const inTrans = (
                  serverContent as { inputTranscription?: { text?: string } }
                ).inputTranscription?.text;
                if (inTrans && inTrans.trim()) {
                  sendToClient({
                    type: "transcript",
                    speaker: "user",
                    text: inTrans,
                  });
                }

                const outTrans = (
                  serverContent as { outputTranscription?: { text?: string } }
                ).outputTranscription?.text;
                if (outTrans && outTrans.trim()) {
                  sendToClient({
                    type: "transcript",
                    speaker: "ai",
                    text: outTrans,
                  });
                }

                const parts = serverContent.modelTurn?.parts ?? [];
                if (parts.length > 0) {
                  isModelTurnActive = true;
                  if (!suppressAudioUntilNextCommit) {
                    for (const part of parts) {
                      if (part.inlineData?.data) {
                        emittedAudioInTurn = true;
                        sendToClient({
                          type: "audio",
                          data: part.inlineData.data,
                        });
                      }
                    }
                  }
                }

                const interactionStatus = serverContent.interactionStatus;
                if (interactionStatus) {
                  hasSeenInteractionStatus = true;
                }
                const isIdleStatus = interactionStatus === InteractionStatus.IDLE;
                const isInProgressStatus =
                  interactionStatus === InteractionStatus.IN_PROGRESS;

                if (isInProgressStatus) {
                  isModelTurnActive = true;
                }

                const shouldFinishTurn =
                  isIdleStatus ||
                  (!hasSeenInteractionStatus &&
                    Boolean(serverContent.turnComplete) &&
                    activeToolCallsInFlight === 0);

                if (shouldFinishTurn) {
                  isModelTurnActive = false;
                  if (suppressAudioUntilNextCommit) {
                    suppressAudioUntilNextCommit = false;
                    emittedAudioInTurn = false;
                    return;
                  }
                  emittedAudioInTurn = false;
                  sendToClient({ type: "turn_complete" });
                }
              },
              onerror: (err: unknown) => {
                if (myNonce !== connectionNonce) return;
                console.error("Gemini Live session error:", err);
                sendToClient({ type: "error", message: "Live session error" });
              },
              onclose: (event: CloseEvent) => {
                if (myNonce !== connectionNonce) return;
                console.warn(
                  "Gemini Live session closed:",
                  event?.code,
                  event?.reason
                );
                const wasActiveTurn = isModelTurnActive;
                session = null;
                isModelTurnActive = false;
                suppressAudioUntilNextCommit = false;
                emittedAudioInTurn = false;
                activeToolCallsInFlight = 0;
                hasSeenInteractionStatus = false;
                if (!isClosed) {
                  if (wasActiveTurn) {
                    sendToClient({ type: "turn_complete" });
                  }
                  sendToClient({ type: "closed", mode: currentMode });
                }
              },
            },
          });

        let liveSession: LiveSession;
        try {
          liveSession = await connectOnce("gemini-3.8-live", false);
        } catch (firstLiveErr) {
          if (isClosed || myNonce !== connectionNonce) return;
          console.warn(
            "Gemini Live fast failed, trying gemini-3.8-live-extended-thinking:",
            firstLiveErr instanceof Error ? firstLiveErr.message : firstLiveErr
          );
          await new Promise((r) => setTimeout(r, 200));
          if (isClosed || myNonce !== connectionNonce) return;
          liveSession = await connectOnce("gemini-3.8-live-extended-thinking", true);
        }

        if (isClosed || myNonce !== connectionNonce) {
          liveSession.close();
          return;
        }

        session = liveSession;
        isConnecting = false;
        sendToClient({
          type: "ready",
          mode: currentMode,
          clonedVoiceActive: false,
          restFallback: false,
        });

        while (pendingQueue.length > 0 && session && !isClosed) {
          const queued = pendingQueue.shift();
          if (queued) {
            dispatchToSession(session, queued);
          }
        }
      } catch (err) {
        if (myNonce !== connectionNonce) return;
        isConnecting = false;
        console.error(
          "Failed to connect to Gemini Live; enabling resilient REST fallback:",
          err instanceof Error ? err.message : err
        );
        // Switch transparently to REST multimodal + TTS fallback so the user session
        // stays open and functional instead of dropping with a connection error.
        activeClonedVoice = {
          id: "fallback_zephyr",
          method: "voice_design",
          baseVoice: "Zephyr",
          stylePrompt:
            "Warm, soft, calm natural South Indian Telugu conversational voice",
          summary: "Resilient natural Telugu voice",
          createdAt: new Date().toISOString(),
        };
        clonedListening = false;
        clonedPcmChunks = [];
        clonedTurnFrames = [];
        sendToClient({
          type: "ready",
          mode: currentMode,
          clonedVoiceActive: false,
          restFallback: true,
        });
      }
    };

    clientWs.on("message", (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as ClientMessage;

        if (msg.type === "ping") {
          sendToClient({ type: "pong" });
          return;
        }

        if (
          msg.type === "start" ||
          msg.type === "switch_mode" ||
          msg.type === "set_cloned_voice"
        ) {
          void connectGeminiLive(msg);
          return;
        }

        if (msg.type === "sensor_update") {
          mergeSensors(msg.sensors);
          return;
        }

        if (msg.type === "downloaded_place_state") {
          downloadedPlaceActive = Boolean(msg.active);
          downloadedPlacePackSummary = msg.summary ?? "";
          return;
        }

        if (msg.type === "auth_state") {
          latestFirebaseIdToken = msg.firebaseIdToken ?? null;
          void verifyFirebaseOwnerFromToken(latestFirebaseIdToken).then((v) => {
            isVerifiedOwnerSession = v.isOwner;
          });
          return;
        }

        if (msg.type === "app_settings_update") {
          if (typeof msg.appTitle === "string") latestAppTitle = msg.appTitle;
          if (typeof msg.customSystemPrompt === "string") {
            latestCustomSystemPrompt = msg.customSystemPrompt;
          }
          if (typeof msg.publicAppUrl === "string" && msg.publicAppUrl) {
            latestPublicAppUrl = msg.publicAppUrl;
          }
          return;
        }

        if (msg.type === "music_metrics") {
          if (msg.metrics) latestMusicMetrics = msg.metrics;
          if (msg.singingSummary) latestSingingSummary = msg.singingSummary;
          if (msg.latencyResult) latestLatencyResult = msg.latencyResult;
          return;
        }

        if (msg.type === "activity_end") {
          if (msg.singingSummary) {
            latestSingingSummary = msg.singingSummary;
          }
          if (typeof msg.latencyMs === "number") {
            latestLatencyResult = {
              ...(latestLatencyResult ?? {}),
              measuredRoundTripMs: msg.latencyMs,
            };
          }
        }

        if (msg.type === "location_probe") {
          if (msg.sensors) {
            mergeSensors(msg.sensors);
          }
          void refreshLocationIntelligence(true);
          return;
        }

        if (msg.type === "device_command_result") {
          const pending = pendingDeviceCommands.get(msg.callId);
          if (pending) {
            clearTimeout(pending.timer);
            pendingDeviceCommands.delete(msg.callId);
            pending.resolve(msg.result);
          }
          return;
        }

        const handleIncomingSceneAlert = async (
          alertMsg: Extract<ClientMessage, { type: "scene_alert" }>
        ) => {
          const isExplicitSwipe =
            alertMsg.reason === "manual_scan" ||
            alertMsg.reason === "path_check" ||
            alertMsg.reason === "nav_start" ||
            alertMsg.reason === "music_start";
          // Zero re-processing: skip periodic background alerts inside an already-downloaded place
          if (downloadedPlaceActive && !isExplicitSwipe) {
            return;
          }
          mergeSensors(alertMsg.sensors);
          if (alertMsg.latencyResult) {
            latestLatencyResult = alertMsg.latencyResult;
          }
          if (alertMsg.reason === "nav_start") {
            lastLocationAlertAt = Date.now();
            if (latestSensors.latitude != null && latestSensors.longitude != null) {
              lastNavAlertCoords = {
                lat: latestSensors.latitude,
                lon: latestSensors.longitude,
              };
              await Promise.race([
                refreshLocationIntelligence(true),
                new Promise((r) => setTimeout(r, 2500)),
              ]);
            }
          }
          if (isClosed) return;

          if (activeClonedVoice) {
            if (clonedListening || (!isExplicitSwipe && isClonedTurnRunning)) {
              return;
            }
            void runClonedAssistantTurn({
              kind: "scene_alert",
              promptText: buildSceneAlertPrompt(
                alertMsg.reason,
                alertMsg.crossedPlaces,
                alertMsg.nearbyPlaces
              ),
              frames: latestVideoJpeg ? [latestVideoJpeg] : undefined,
            });
            return;
          }

          if (session) {
            dispatchToSession(session, alertMsg);
          } else if (isConnecting) {
            pendingQueue.push(alertMsg);
          } else {
            if (latestVideoJpeg) {
              pendingQueue.push({ type: "video", data: latestVideoJpeg });
            }
            pendingQueue.push(alertMsg);
            void connectGeminiLive({
              type: "start",
              mode: currentMode,
              clonedVoice: activeClonedVoice,
              sensors: latestSensors,
            });
          }
        };

        if (msg.type === "scene_alert") {
          void handleIncomingSceneAlert(msg);
          return;
        }

        // When Cloned Voice Mode is active, route all multimodal turns & alerts
        // through Gemini multimodal + tool execution + Cloned Voice TTS streaming!
        if (activeClonedVoice) {
          if (msg.type === "video") {
            latestVideoJpeg = msg.data;
            if (clonedListening) {
              clonedTurnFrames.push(msg.data);
              if (clonedTurnFrames.length > 3) {
                clonedTurnFrames.shift();
              }
            }
            return;
          }

          if (msg.type === "audio") {
            if (clonedListening) {
              clonedPcmChunks.push(Buffer.from(msg.data, "base64"));
              // Cap at ~60s of 16kHz mono 16-bit PCM to keep memory bounded
              if (clonedPcmChunks.length > 350) {
                clonedPcmChunks.shift();
              }
            }
            return;
          }

          if (msg.type === "activity_start") {
            abortClonedTurn();
            clonedListening = true;
            clonedPcmChunks = [];
            clonedTurnFrames = latestVideoJpeg ? [latestVideoJpeg] : [];
            return;
          }

          if (msg.type === "activity_end") {
            if (!clonedListening) return;
            clonedListening = false;
            const totalPcm = Buffer.concat(clonedPcmChunks);
            const frames = [...clonedTurnFrames];
            clonedPcmChunks = [];
            clonedTurnFrames = [];
            if (totalPcm.byteLength < 800) {
              sendToClient({ type: "turn_complete" });
              return;
            }
            const wavBuffer = wrapPcmAsWav(totalPcm, 16000);
            void runClonedAssistantTurn({
              kind: "user",
              wavBuffer,
              frames,
            });
            return;
          }

          if (msg.type === "timer_alert") {
            if (clonedListening) return;
            const labelPart = msg.label ? ` for "${msg.label}"` : "";
            void runClonedAssistantTurn({
              kind: "timer_alert",
              promptText: `[TIMER COMPLETED: The ${msg.seconds}-second timer${labelPart} has finished. Gently announce this to Bhuvanesh in simple Telugu.]`,
            });
            return;
          }
          return;
        }

        if (session) {
          dispatchToSession(session, msg);
        } else if (isConnecting) {
          pendingQueue.push(msg);
        } else if (msg.type === "activity_start" || msg.type === "timer_alert") {
          // Upstream Gemini Live session closed (e.g. idle timeout); auto-reconnect transparently
          if (latestVideoJpeg) {
            pendingQueue.push({ type: "video", data: latestVideoJpeg });
          }
          pendingQueue.push(msg);
          void connectGeminiLive({
            type: "start",
            mode: currentMode,
            clonedVoice: activeClonedVoice,
            sensors: latestSensors,
          });
        }
      } catch (err) {
        console.error("Invalid client WebSocket message:", err);
      }
    });

    clientWs.on("close", () => {
      clearInterval(pingTimer);
      isClosed = true;
      connectionNonce++;
      closeActiveSession();
    });
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  httpServer.listen(port, "0.0.0.0", () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
