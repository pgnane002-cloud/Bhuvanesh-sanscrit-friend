/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Component,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ErrorInfo,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type TouchEvent,
} from "react";
import type { User } from "firebase/auth";

import {
  VoiceMusicAnalyzer,
  measurePhoneAudioLatency,
  type LatencyCalibrationResult,
  type SingingTurnSummary,
} from "./musicEngine";
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from "./googleAuth";
import {
  base64ToUint8,
  buildConversationTextExport,
  buildSimplePdfBytes,
  encodeFloat32MonoToWavBytes,
  extractYoutubeVideoId,
  pickFilesWithNativeApi,
  pickFolderWithNativeApi,
  readBrowserFileToEntry,
  saveBytesToDisk,
  transformAudioBytesToWav,
  triggerAnchorDownload,
  uint8ToBase64,
  type ConversationLogEntry,
  type ManagedFileEntry,
} from "./fileManager";
import { PWAInstallButton, useOnlineStatus } from "./usePWA";
import {
  buildCrossSessionMemorySummary,
  buildSessionRecordFromConversation,
  computeSha256Hex,
  deletePlacePackLocallyAndCloud,
  deleteSessionLocallyAndCloud,
  exportPlacePackToFile,
  exportSessionToFile,
  getKnownAssetByHash,
  loadLocalPlacePacks,
  loadLocalSessions,
  persist1sSnapshot,
  registerKnownAsset,
  sanitizeValidId,
  savePlacePackLocallyAndCloud,
  saveSessionLocallyAndCloud,
  syncPlacePacksWithFirestore,
  syncSessionsWithFirestore,
  syncUserProfileInFirestore,
  testConnection,
  tryParseImportedPlaceOrSession,
  type OfflinePlacePackRecord,
  type SavedSessionRecord,
} from "./sessionStore";
import {
  answerOfflineRequest,
  computeVisualThumbVector,
  findMatchingDownloadedPlace,
  formatPlacePackForPrompt,
  listenOnceOfflineSpeechRecognition,
  type SurroundingsSecondSnapshot,
} from "./offlineEngine";
import {
  APPLET_ID,
  DEFAULT_AI_STUDIO_URL,
  DEFAULT_OWNER_STUDIO_CONFIG,
  DEFAULT_PUBLIC_APP_SETTINGS,
  DEFAULT_SHARED_APP_URL,
  PRIMARY_OWNER_EMAIL,
  addCoOwner,
  buildPrivateShareUrl,
  buildWhatsAppShareHref,
  checkIsVerifiedAppOwner,
  deletePrivateAccessLink,
  generateRandomPrivateLinkCode,
  isValidPrivateLinkCode,
  listAppOwners,
  listOwnerModificationRequests,
  listPrivateAccessLinks,
  loadOwnerStudioConfig,
  loadPublicAppSettings,
  logOwnerModificationRequest,
  parseInviteCodeFromInputOrUrl,
  removeCoOwner,
  sanitizeAiStudioUrl,
  sanitizePrivateLinkCode,
  sanitizePublicAppUrl,
  saveOwnerStudioConfig,
  savePublicAppSettings,
  subscribePublicAppSettings,
  upsertPrivateAccessLink,
  verifyPrivateAccessLink,
  type AccentTheme,
  type AppOwnerRecord,
  type OwnerModificationRequest,
  type OwnerStudioConfig,
  type PrivateAccessLinkRecord,
  type PublicAppSettings,
} from "./ownerAccess";
import { TouchCompanionView } from "./TouchCompanionView";
import {
  INITIAL_HELP_WALKTHROUGH_CARDS,
  INITIAL_STUDY_TOUCH_CARDS,
  buildLiveSensorTouchCards,
  buildLocalStructuredSummary,
  buildOfflineStepFallbackReply,
  formatGpsAccuracyNoticeTe,
  type CollectedInsightItem,
  type MiniSessionMessage,
  type StructuredSessionSummary,
  type TouchCardCategory,
  type TouchIconCard,
  type TravelCheckInAlert,
  type WalkthroughStep,
} from "./touchCompanion";

type AppMode = "normal" | "walking" | "navigation" | "music";
type CallPhase = "idle" | "starting" | "listening" | "responding";
type VoiceEnrollState = "none" | "ready_to_record" | "recording" | "cloning";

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
  screenShared?: boolean;
  address?: string;
  updatedAt?: string;
}

interface NavWaypoint {
  lat: number;
  lon: number;
  instruction: string;
  cardinal: { en: string; te: string };
  distanceMeters: number;
  bearingDeg: number | null;
}

interface ActiveNavigationRoute {
  destinationName: string;
  destinationLat: number;
  destinationLon: number;
  walkingDistanceMeters: number;
  estimatedWalkMinutes: number;
  waypoints: NavWaypoint[];
  currentStepIndex: number;
  arrivedAnnounced: boolean;
}

interface ImageCaptureLike {
  grabFrame(): Promise<ImageBitmap>;
}

interface WakeLockSentinelLike {
  release(): Promise<void>;
}

interface ContactMatchItem {
  resourceName: string;
  displayName: string;
  nicknames?: string[];
  phoneNumbers: Array<{ value: string; type?: string; whatsappDigits: string }>;
  emails?: string[];
  matchScore?: number;
  matchReason?: string;
}

interface YouTubeVideoItem {
  videoId: string;
  title: string;
  channelTitle: string;
  description: string;
  thumbnailUrl: string;
  source: string;
}

interface YouTubeLinkSummary {
  videoId: string;
  url: string;
  embedUrl: string;
  title: string;
  channelTitle: string;
  description?: string;
  summary: string;
  thumbnailUrl?: string;
}

interface PreparedModifiedFile {
  sourceFileId?: string;
  sourceHandle?: FileSystemFileHandle;
  originalName: string;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  textPreview?: string;
  summary: string;
}

interface OverwriteConfirmRequest {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  handle: FileSystemFileHandle;
  summary: string;
}

const TARGET_INPUT_SAMPLE_RATE = 16000;
const CLONE_SAMPLE_RATE = 24000;
const OUTPUT_SAMPLE_RATE = 24000;
const VIDEO_FRAME_INTERVAL_MS = 1000;
const VIDEO_WARMUP_RETRY_MS = 150;
const DOUBLE_TAP_WINDOW_MS = 230;
const TWO_FINGER_DOUBLE_TAP_WINDOW_MS = 260;
const LONG_PRESS_HOLD_MS = 650;
const CLONED_VOICE_STORAGE_KEY = "bhuvanesh_cloned_voice_v1";
const CLONED_VOICE_ACTIVE_STORAGE_KEY = "bhuvanesh_cloned_voice_active_v1";
const THUMB_W = 32;
const THUMB_H = 24;
const SCENE_CHANGE_THRESHOLD = 0.16;
const SCENE_CHANGE_COOLDOWN_MS = 5500;
const IDLE_GUIDANCE_INTERVAL_MS = 15000;

function downsampleFloat32(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate: number
): Float32Array {
  if (inputSampleRate === targetSampleRate) {
    return input;
  }
  const ratio = inputSampleRate / targetSampleRate;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const output = new Float32Array(outputLength);
  if (ratio >= 1.5) {
    // Box-averaged decimation reduces high-frequency aliasing on raw 44.1/48kHz mic audio
    for (let i = 0; i < outputLength; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let sum = 0;
      for (let j = start; j < end; j++) {
        sum += input[j];
      }
      output[i] = sum / (end - start);
    }
    return output;
  }
  for (let i = 0; i < outputLength; i++) {
    const exactIndex = i * ratio;
    const low = Math.floor(exactIndex);
    const high = Math.min(low + 1, input.length - 1);
    const frac = exactIndex - low;
    output[i] = input[low] * (1 - frac) + input[high] * frac;
  }
  return output;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const slice = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function float32ToPcm16Base64(samples: Float32Array): string {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(i * 2, int16, true);
  }
  return uint8ArrayToBase64(new Uint8Array(buffer));
}

function float32ChunksToWavBase64(
  chunks: Float32Array[],
  sourceSampleRate: number,
  targetSampleRate: number
): string {
  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  const resampled = downsampleFloat32(merged, sourceSampleRate, targetSampleRate);
  const dataBytes = resampled.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (pos: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(pos + i, s.charCodeAt(i));
    }
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetSampleRate, true);
  view.setUint32(28, targetSampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < resampled.length; i++) {
    const clamped = Math.max(-1, Math.min(1, resampled[i]));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(44 + i * 2, int16, true);
  }

  return uint8ArrayToBase64(new Uint8Array(buffer));
}

function base64ToFloat32Pcm(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const output = new Float32Array(sampleCount);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < sampleCount; i++) {
    output[i] = view.getInt16(i * 2, true) / 32768;
  }
  return output;
}

function loadStoredClonedVoice(): ClonedVoiceProfile | null {
  try {
    const raw = window.localStorage.getItem(CLONED_VOICE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ClonedVoiceProfile;
    return parsed && parsed.id ? parsed : null;
  } catch {
    return null;
  }
}

function loadStoredClonedVoiceActive(hasProfile: boolean): boolean {
  if (!hasProfile) return false;
  try {
    return window.localStorage.getItem(CLONED_VOICE_ACTIVE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function computeThumbDiff(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let totalDiff = 0;
  for (let i = 0; i < a.length; i++) {
    totalDiff += Math.abs(a[i] - b[i]);
  }
  return totalDiff / (a.length * 255);
}

function classifyLight(luma: number): "dark" | "dim" | "normal" | "bright" {
  if (luma < 32) return "dark";
  if (luma < 85) return "dim";
  if (luma < 185) return "normal";
  return "bright";
}

function geoBearingDeg(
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

function geoDistanceMeters(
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

function normalizeAngleDeltaDeg(fromDeg: number, toDeg: number): number {
  return ((toDeg - fromDeg + 540) % 360) - 180;
}

function smoothHeadingDeg(
  prev: number | null | undefined,
  next: number,
  alpha = 0.35
): number {
  const cleanNext = ((next % 360) + 360) % 360;
  if (prev == null || Number.isNaN(prev)) return cleanNext;
  const delta = normalizeAngleDeltaDeg(prev, cleanNext);
  return (((prev + alpha * delta) % 360) + 360) % 360;
}

function cardinalDirectionLabel(deg: number): { en: string; te: string } {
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
  return dirs[Math.round(normalized / 45) % 8];
}

type SpatialCueKind =
  | "compass_on_course"
  | "compass_turn"
  | "compass_behind"
  | "hazard_alert"
  | "scan_sweep"
  | "waypoint_reached"
  | "arrived"
  | "torch_on"
  | "torch_off"
  | "beacon_info";

function connectPannedNode(
  ctx: AudioContext,
  node: AudioNode,
  pan: number
): void {
  const clampedPan = Math.max(-1, Math.min(1, pan));
  if (typeof ctx.createStereoPanner === "function") {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(clampedPan, ctx.currentTime);
    node.connect(panner);
    panner.connect(ctx.destination);
  } else {
    node.connect(ctx.destination);
  }
}

function playSpatialCue(
  ctx: AudioContext | null,
  kind: SpatialCueKind,
  opts?: { pan?: number; deltaDeg?: number }
): void {
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const pan = opts?.pan ?? 0;

    if (kind === "compass_on_course") {
      [660, 880].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.08 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.09);
        osc.connect(gain);
        connectPannedNode(ctx, gain, 0);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.1);
      });
    } else if (kind === "compass_turn") {
      const absDelta = Math.abs(opts?.deltaDeg ?? 45);
      const computedPan =
        opts?.pan ?? Math.max(-1, Math.min(1, (opts?.deltaDeg ?? 45) / 90));
      const baseFreq = 520 + Math.max(0, 120 - absDelta) * 1.6;
      [0, 0.1].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(baseFreq, now + offset);
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.16, now + offset + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.075);
        osc.connect(gain);
        connectPannedNode(ctx, gain, computedPan);
        osc.start(now + offset);
        osc.stop(now + offset + 0.085);
      });
    } else if (kind === "compass_behind") {
      const sidePan = (opts?.deltaDeg ?? 180) >= 0 ? 0.6 : -0.6;
      [300, 250, 220].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.11);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.15, now + idx * 0.11 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.09);
        osc.connect(gain);
        connectPannedNode(ctx, gain, sidePan);
        osc.start(now + idx * 0.11);
        osc.stop(now + idx * 0.11 + 0.1);
      });
    } else if (kind === "hazard_alert") {
      [780, 520].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, now + idx * 0.1);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.1);
        gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.1 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.1 + 0.085);
        osc.connect(gain);
        connectPannedNode(ctx, gain, pan);
        osc.start(now + idx * 0.1);
        osc.stop(now + idx * 0.1 + 0.095);
      });
    } else if (kind === "scan_sweep") {
      const steps = [
        { pan: -0.9, freq: 440, delay: 0 },
        { pan: 0, freq: 620, delay: 0.09 },
        { pan: 0.9, freq: 440, delay: 0.18 },
      ];
      for (const s of steps) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(s.freq, now + s.delay);
        gain.gain.setValueAtTime(0.0001, now + s.delay);
        gain.gain.exponentialRampToValueAtTime(0.13, now + s.delay + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + s.delay + 0.075);
        osc.connect(gain);
        connectPannedNode(ctx, gain, s.pan);
        osc.start(now + s.delay);
        osc.stop(now + s.delay + 0.085);
      }
    } else if (kind === "waypoint_reached") {
      [523.25, 659.25, 783.99].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.13, now + idx * 0.08 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.08);
        osc.connect(gain);
        connectPannedNode(ctx, gain, pan);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.09);
      });
    } else if (kind === "arrived") {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.085);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.085);
        gain.gain.exponentialRampToValueAtTime(0.15, now + idx * 0.085 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.085 + 0.14);
        osc.connect(gain);
        connectPannedNode(ctx, gain, 0);
        osc.start(now + idx * 0.085);
        osc.stop(now + idx * 0.085 + 0.15);
      });
    } else if (kind === "torch_on") {
      [700, 980].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.06);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.13, now + idx * 0.06 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.06 + 0.06);
        osc.connect(gain);
        connectPannedNode(ctx, gain, pan);
        osc.start(now + idx * 0.06);
        osc.stop(now + idx * 0.06 + 0.07);
      });
    } else if (kind === "torch_off") {
      [780, 480].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.06);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.06 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.06 + 0.06);
        osc.connect(gain);
        connectPannedNode(ctx, gain, pan);
        osc.start(now + idx * 0.06);
        osc.stop(now + idx * 0.06 + 0.07);
      });
    } else {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(640, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.12, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      osc.connect(gain);
      connectPannedNode(ctx, gain, pan);
      osc.start(now);
      osc.stop(now + 0.1);
    }
  } catch {
    // ignore spatial audio errors
  }
}

function playModeTone(
  ctx: AudioContext | null,
  kind:
    | "walking_on"
    | "walking_off"
    | "nav_on"
    | "nav_off"
    | "music_on"
    | "music_off"
    | "timer"
    | "listen_start"
    | "listen_stop"
    | "clone_tick"
    | "clone_on"
    | "clone_off"
    | "error"
) {
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    if (kind === "listen_start") {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.15, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.095);
    } else if (kind === "clone_tick") {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(620, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.08, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    } else if (kind === "clone_on") {
      const notes = [659.25, 783.99, 987.77];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.075);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.075);
        gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.075 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.075 + 0.07);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.075);
        osc.stop(now + idx * 0.075 + 0.075);
      });
    } else if (kind === "clone_off") {
      const notes = [783.99, 587.33];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.08 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.075);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.08);
      });
    } else if (kind === "listen_stop") {
      const notes = [587.33, 440];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.075);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.075);
        gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.075 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.075 + 0.07);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.075);
        osc.stop(now + idx * 0.075 + 0.075);
      });
    } else if (kind === "error") {
      const notes = [240, 180];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.13);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.13);
        gain.gain.exponentialRampToValueAtTime(0.15, now + idx * 0.13 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.13 + 0.11);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.13);
        osc.stop(now + idx * 0.13 + 0.12);
      });
    } else if (kind === "walking_on") {
      const notes = [523.25, 659.25];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.09);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.09 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.085);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.09);
        osc.stop(now + idx * 0.09 + 0.09);
      });
    } else if (kind === "nav_on") {
      const notes = [523.25, 659.25, 880];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.08 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.085);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.09);
      });
    } else if (kind === "nav_off") {
      const notes = [659.25, 440];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.085);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.085);
        gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.085 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.085 + 0.085);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.085);
        osc.stop(now + idx * 0.085 + 0.09);
      });
    } else if (kind === "music_on") {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.075);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.075);
        gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.075 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.075 + 0.14);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.075);
        osc.stop(now + idx * 0.075 + 0.15);
      });
    } else if (kind === "music_off") {
      const notes = [783.99, 659.25, 523.25];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.075);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.075);
        gain.gain.exponentialRampToValueAtTime(0.1, now + idx * 0.075 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.075 + 0.1);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.075);
        osc.stop(now + idx * 0.075 + 0.11);
      });
    } else if (kind === "timer") {
      const notes = [659.25, 880, 659.25];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.12);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.12 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.12 + 0.11);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.12);
        osc.stop(now + idx * 0.12 + 0.115);
      });
    } else {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(329.63, now + 0.11);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.1, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.125);
    }
  } catch {
    // ignore audio tone errors
  }
}

function describeErrorForUser(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const lower = msg.toLowerCase();
  const name = err instanceof Error ? err.name : "";
  if (
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    lower.includes("quota")
  ) {
    return "Your current Gemini API key quota limit has been reached. If you are on a free tier key, please select a billing enabled key in Settings and Secrets, or wait a bit and tap once to retry.";
  }
  if (
    msg.includes("403") ||
    msg.includes("PERMISSION_DENIED") ||
    msg.includes("API_KEY_INVALID") ||
    lower.includes("api key permission")
  ) {
    return "API key access was denied or invalid. Please check your Gemini API key in Settings and Secrets.";
  }
  if (
    name === "NotAllowedError" ||
    name === "PermissionDeniedError" ||
    lower.includes("permission")
  ) {
    return "Microphone or camera permission is blocked. Please allow microphone, camera, and location access in your browser settings, then tap again.";
  }
  if (name === "NotFoundError" || lower.includes("not found")) {
    return "No microphone was found on this device.";
  }
  if (name === "NotReadableError") {
    return "Microphone or camera is busy in another app. Please close it and tap again.";
  }
  if (msg.includes("GEMINI_API_KEY")) {
    return "Gemini API key is not configured.";
  }
  if (
    lower.includes("websocket") ||
    lower.includes("connect") ||
    lower.includes("timed out")
  ) {
    return "Connection failed or timed out. Please tap once to try again.";
  }
  if (msg.trim().startsWith("{")) {
    return "The assistant could not complete that request. Please tap once to try again.";
  }
  return msg ? `Error: ${msg}` : "Could not start. Please tap once to try again.";
}

function speakSystemFeedback(text: string, rate = 1.0) {
  try {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = Math.max(0.6, Math.min(1.8, rate));
      window.speechSynthesis.speak(utterance);
    }
  } catch {
    // ignore speechSynthesis unavailability
  }
}

async function requestMotionAndOrientationPermissions(): Promise<void> {
  const OrientationEvt = window.DeviceOrientationEvent as unknown as {
    requestPermission?: () => Promise<"granted" | "denied">;
  };
  if (typeof OrientationEvt?.requestPermission === "function") {
    try {
      await Promise.race([
        OrientationEvt.requestPermission(),
        new Promise((r) => window.setTimeout(r, 350)),
      ]);
    } catch {
      // ignore
    }
  }
  const MotionEvt = window.DeviceMotionEvent as unknown as {
    requestPermission?: () => Promise<"granted" | "denied">;
  };
  if (typeof MotionEvt?.requestPermission === "function") {
    try {
      await Promise.race([
        MotionEvt.requestPermission(),
        new Promise((r) => window.setTimeout(r, 350)),
      ]);
    } catch {
      // ignore
    }
  }
}

async function acquireAudioAndVideoStream(
  facingMode: "environment" | "user" = "environment"
): Promise<MediaStream> {
  if (
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== "function"
  ) {
    throw new Error("Microphone and camera require a secure browser connection.");
  }

  // Raw unprocessed microphone audio (no echoCancellation / noiseSuppression / autoGainControl)
  // Avoid strict channelCount: 1 to prevent OverconstrainedError on mobile microphones.
  const rawAudio: MediaTrackConstraints = {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
  };

  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: rawAudio,
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 640 },
        height: { ideal: 480 },
      },
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")
    ) {
      throw err;
    }
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: rawAudio,
      video: true,
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")
    ) {
      throw err;
    }
  }

  const audioStream = await navigator.mediaDevices.getUserMedia({
    audio: rawAudio,
  });

  try {
    const videoStream = await navigator.mediaDevices.getUserMedia({
      video: true,
    });
    for (const track of videoStream.getVideoTracks()) {
      audioStream.addTrack(track);
    }
  } catch {
    // Camera unavailable; raw audio still works
  }

  return audioStream;
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("AppErrorBoundary caught:", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="fixed inset-0 bg-black text-zinc-100 flex flex-col items-center justify-center p-6 text-center space-y-4">
          <h1 className="text-lg font-semibold text-amber-300">
            Session Recovery Needed
          </h1>
          <p className="text-xs text-zinc-400 max-w-md break-words">
            {this.state.error.message}
          </p>
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="px-4 py-2 rounded-lg bg-amber-500 text-black text-xs font-semibold"
          >
            Continue App
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppContent />
    </AppErrorBoundary>
  );
}

function AppContent() {
  const isOnline = useOnlineStatus();
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;

  const [accessibleStatus, setAccessibleStatus] = useState(
    "Ready. Tap once to start talking, or double tap for walking assistant mode."
  );

  const modeRef = useRef<AppMode>("normal");
  const phaseRef = useRef<CallPhase>("idle");
  const startingSinceRef = useRef(0);
  const turnAttemptNonceRef = useRef(0);

  const isMicStreamingRef = useRef(false);
  const isVideoStreamingRef = useRef(false);
  const cameraFacingRef = useRef<"environment" | "user">("environment");

  const pendingSingleTapTimerRef = useRef<number | null>(null);
  const lastPointerUpAtRef = useRef(0);
  const pointerDownRef = useRef<{ id: number; x: number; y: number } | null>(
    null
  );
  const prewarmMediaPromiseRef = useRef<Promise<void> | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const wsReadyForModeRef = useRef<AppMode | null>(null);
  const wsKeepaliveTimerRef = useRef<number | null>(null);
  const isRetryingWsRef = useRef(false);
  const wsInFlightRef = useRef<{
    mode: AppMode;
    promise: Promise<WebSocket>;
  } | null>(null);
  const pendingReadyResolverRef = useRef<{
    mode: AppMode;
    resolve: () => void;
    reject: (err: Error) => void;
    timer: number;
  } | null>(null);

  const mediaStreamRef = useRef<MediaStream | null>(null);
  const displayStreamRef = useRef<MediaStream | null>(null);
  const hasAttemptedInitialDisplayPromptRef = useRef(false);
  const pendingScreenCaptureOnNextTapRef = useRef(false);
  const imageCaptureRef = useRef<ImageCaptureLike | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const muteGainRef = useRef<GainNode | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const thumbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const actionLinkRef = useRef<HTMLAnchorElement | null>(null);
  const videoTimerRef = useRef<number | null>(null);
  const idleCheckTimerRef = useRef<number | null>(null);
  const navLocationProbeTimerRef = useRef<number | null>(null);
  const activeTimersRef = useRef<Set<number>>(new Set());

  const nextStartTimeRef = useRef(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  // Sensors & Scene Awareness + Active Navigation Tracker
  const sensorsRef = useRef<SensorSnapshot>({});
  const latestNearestPlacesRef = useRef<
    Array<{
      name: string;
      kind: string;
      distanceM: number;
      directionTe: string;
      directionEn: string;
      pan: number;
    }>
  >([]);
  const geoWatchIdRef = useRef<number | null>(null);
  const sensorsAttachedRef = useRef(false);
  const sensorCleanupRef = useRef<(() => void) | null>(null);
  const lastSensorSentAtRef = useRef(0);
  const lastCompassEventAtRef = useRef(0);
  const accelHistoryRef = useRef<number[]>([]);
  const stepsCountRef = useRef(0);
  const lastStepAtRef = useRef(0);
  const activeRouteRef = useRef<ActiveNavigationRoute | null>(null);
  const lastNavBeaconAtRef = useRef(0);
  const twoFingerMovedRef = useRef(false);
  const twoFingerStartRef = useRef<{ x: number; y: number } | null>(null);
  const pendingTwoFingerTapTimerRef = useRef<number | null>(null);

  const initialWalkingAlertPendingRef = useRef(false);
  const lastBaselineThumbRef = useRef<Uint8Array | null>(null);
  const lastSceneAlertAtRef = useRef(0);
  const lastUserTapAtRef = useRef(0);
  const lastAiTurnAtRef = useRef(0);
  const lastModeToneAtRef = useRef(0);
  const darkFrameStreakRef = useRef(0);

  // Custom voice cloning + tap-and-hold (long-press) gesture refs
  const initialStoredVoice = useRef<ClonedVoiceProfile | null | undefined>(
    undefined
  );
  if (initialStoredVoice.current === undefined) {
    initialStoredVoice.current = loadStoredClonedVoice();
  }
  const clonedVoiceProfileRef = useRef<ClonedVoiceProfile | null>(
    initialStoredVoice.current
  );
  const clonedVoiceActiveRef = useRef<boolean>(
    loadStoredClonedVoiceActive(Boolean(initialStoredVoice.current))
  );
  const voiceEnrollStateRef = useRef<VoiceEnrollState>("none");
  const enrollmentChunksRef = useRef<Float32Array[]>([]);
  const enrollmentSampleRateRef = useRef<number>(48000);
  const maxTouchesInGestureRef = useRef(0);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);
  const suppressPointerClickUntilRef = useRef(0);
  const pendingVoiceActionAfterTurnRef = useRef<
    "disable" | "enable" | "re_enroll" | null
  >(null);
  const serverRestModeRef = useRef(false);

  // Google Auth + Workspace (Contacts & YouTube) + Account Sessions & Offline Places
  const [needsAuth, setNeedsAuth] = useState(true);
  const [googleUserEmail, setGoogleUserEmail] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const firebaseUserRef = useRef<User | null>(null);

  const [savedSessions, setSavedSessions] = useState<SavedSessionRecord[]>([]);
  const savedSessionsRef = useRef<SavedSessionRecord[]>([]);
  const previousSessionsSummaryRef = useRef("");
  const currentSessionIdRef = useRef(
    `sess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  const currentSessionCreatedAtRef = useRef(Date.now());

  const [placePacks, setPlacePacks] = useState<OfflinePlacePackRecord[]>([]);
  const placePacksRef = useRef<OfflinePlacePackRecord[]>([]);
  const [activePlacePack, setActivePlacePack] =
    useState<OfflinePlacePackRecord | null>(null);
  const activePlacePackRef = useRef<OfflinePlacePackRecord | null>(null);
  const lastAnnouncedMatchedPlaceIdRef = useRef<string | null>(null);
  const [preferOfflineAtSavedPlace, setPreferOfflineAtSavedPlace] =
    useState(true);
  const preferOfflineAtSavedPlaceRef = useRef(true);
  preferOfflineAtSavedPlaceRef.current = preferOfflineAtSavedPlace;

  const [isScanningPlace, setIsScanningPlace] = useState(false);
  const [placeNameInput, setPlaceNameInput] = useState("");
  const [offlineAskInput, setOfflineAskInput] = useState("");
  const [offlineLastReply, setOfflineLastReply] = useState("");

  // 1-second tri-modal capture timeline (camera + raw mic + location/compass)
  const surroundingsTimelineRef = useRef<SurroundingsSecondSnapshot[]>([]);
  const latestVisualVecRef = useRef<number[]>([]);
  const latestCapturedJpegRef = useRef<string | null>(null);
  const micRollingRmsDbRef = useRef<number>(-60);
  const surroundings1sTimerRef = useRef<number | null>(null);

  const [managedFiles, setManagedFiles] = useState<ManagedFileEntry[]>([]);
  const managedFilesRef = useRef<ManagedFileEntry[]>([]);
  const [preparedModifiedFile, setPreparedModifiedFile] =
    useState<PreparedModifiedFile | null>(null);
  const preparedModifiedFileRef = useRef<PreparedModifiedFile | null>(null);
  const [overwriteConfirm, setOverwriteConfirm] =
    useState<OverwriteConfirmRequest | null>(null);
  const [activeModal, setActiveModal] = useState<
    | "none"
    | "files"
    | "export"
    | "youtube"
    | "contacts"
    | "places"
    | "sessions"
    | "share"
    | "owner"
  >("none");
  const [publicAppSettings, setPublicAppSettings] = useState<PublicAppSettings>(
    DEFAULT_PUBLIC_APP_SETTINGS
  );
  const publicAppSettingsRef = useRef<PublicAppSettings>(
    DEFAULT_PUBLIC_APP_SETTINGS
  );
  publicAppSettingsRef.current = publicAppSettings;

  const [ownerStudioConfig, setOwnerStudioConfig] = useState<OwnerStudioConfig>(
    DEFAULT_OWNER_STUDIO_CONFIG
  );
  const ownerStudioConfigRef = useRef<OwnerStudioConfig>(
    DEFAULT_OWNER_STUDIO_CONFIG
  );
  ownerStudioConfigRef.current = ownerStudioConfig;

  const [isAppOwner, setIsAppOwner] = useState(false);
  const isAppOwnerRef = useRef(false);
  isAppOwnerRef.current = isAppOwner;
  const firebaseIdTokenRef = useRef<string | null>(null);

  const [appOwnersList, setAppOwnersList] = useState<AppOwnerRecord[]>([]);
  const [ownerModRequests, setOwnerModRequests] = useState<
    OwnerModificationRequest[]
  >([]);
  const [ownerAiPromptInput, setOwnerAiPromptInput] = useState("");
  const [ownerEditSaving, setOwnerEditSaving] = useState(false);
  const [ownerFeedbackMsg, setOwnerFeedbackMsg] = useState("");
  const [copiedShareMsg, setCopiedShareMsg] = useState("");
  const [privateLinksList, setPrivateLinksList] = useState<
    PrivateAccessLinkRecord[]
  >([]);
  const [incomingInviteCode, setIncomingInviteCode] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return parseInviteCodeFromInputOrUrl(window.location.search);
  });
  const [verifiedInviteRecord, setVerifiedInviteRecord] =
    useState<PrivateAccessLinkRecord | null>(null);
  const [inviteVerificationDone, setInviteVerificationDone] = useState(false);
  const [privateLinkSlugInput, setPrivateLinkSlugInput] = useState("");
  const [privateLinkLabelInput, setPrivateLinkLabelInput] = useState(
    "WhatsApp & Shared Access"
  );
  const [privateLinkGreetingInput, setPrivateLinkGreetingInput] = useState("");
  const [visitorGateInput, setVisitorGateInput] = useState("");
  const [visitorGateError, setVisitorGateError] = useState("");
  const [coOwnerUidInput, setCoOwnerUidInput] = useState("");
  const [coOwnerNameInput, setCoOwnerNameInput] = useState("");
  const [coOwnerEmailInput, setCoOwnerEmailInput] = useState("");
  const [youtubeVideos, setYoutubeVideos] = useState<YouTubeVideoItem[]>([]);
  const [youtubeTasteTopics, setYoutubeTasteTopics] = useState<string[]>([]);
  const [activeYoutubeVideo, setActiveYoutubeVideo] =
    useState<YouTubeLinkSummary | null>(null);
  const [youtubeUrlInput, setYoutubeUrlInput] = useState("");
  const [youtubeLoading, setYoutubeLoading] = useState(false);

  const [contactsList, setContactsList] = useState<ContactMatchItem[]>([]);
  const [contactSearchInput, setContactSearchInput] = useState("");
  const [whatsappDraftText, setWhatsappDraftText] = useState(
    "నమస్కారం! నేను భువనేష్."
  );
  const [contactsLoading, setContactsLoading] = useState(false);

  const [exportBundle, setExportBundle] = useState<{
    textContent: string;
    textFileName: string;
    wavBytes: Uint8Array | null;
    audioFileName: string;
    audioDurationSec: number;
    entryCount: number;
  } | null>(null);

  const getResolvedUserName = (): string =>
    firebaseUserRef.current?.displayName?.trim().split(/\s+/)[0] || "భువనేష్";
  const resolvedUserName =
    firebaseUser?.displayName?.trim().split(/\s+/)[0] || "భువనేష్";

  // Interactive Touch-Driven Companion State (with switchable Pure-Black Gesture Pad Mode)
  const [gesturePadMode, setGesturePadMode] = useState(false);
  const [uiAppMode, setUiAppMode] = useState<AppMode>("normal");
  const [uiVoicePhase, setUiVoicePhase] = useState<CallPhase>("idle");
  const [sensorVersion, setSensorVersion] = useState(0);
  const [touchCards, setTouchCards] = useState<TouchIconCard[]>(() => [
    ...INITIAL_STUDY_TOUCH_CARDS,
    ...buildLiveSensorTouchCards({}),
    ...INITIAL_HELP_WALKTHROUGH_CARDS,
  ]);
  const [activeTouchCategory, setActiveTouchCategory] = useState<
    "all" | TouchCardCategory
  >("all");
  const [isGeneratingCards, setIsGeneratingCards] = useState(false);
  const [topicInput, setTopicInput] = useState("");
  const [openTouchCard, setOpenTouchCard] = useState<TouchIconCard | null>(null);
  const openTouchCardRef = useRef<TouchIconCard | null>(null);
  openTouchCardRef.current = openTouchCard;
  const [miniHistory, setMiniHistory] = useState<MiniSessionMessage[]>([]);
  const miniHistoryRef = useRef<MiniSessionMessage[]>([]);
  miniHistoryRef.current = miniHistory;
  const [miniStepLoading, setMiniStepLoading] = useState(false);
  const [collectedInsights, setCollectedInsights] = useState<
    CollectedInsightItem[]
  >([]);
  const collectedInsightsRef = useRef<CollectedInsightItem[]>([]);
  collectedInsightsRef.current = collectedInsights;
  const [travelAlert, setTravelAlert] = useState<TravelCheckInAlert | null>(null);
  const [summaryDrawerOpen, setSummaryDrawerOpen] = useState(false);
  const [summaryResult, setSummaryResult] =
    useState<StructuredSessionSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingFilePickTypeRef = useRef<"file" | "folder" | null>(null);

  // Conversation Text + Audio Recorder
  const conversationLogRef = useRef<ConversationLogEntry[]>([]);
  const recordedAudioChunksRef = useRef<Float32Array[]>([]);
  const recordedTotalSamplesRef = useRef(0);
  const lastTranscriptTurnRef = useRef<{
    speaker: "user" | "ai" | "system";
    at: number;
  } | null>(null);

  // Music AI companion, raw-audio pitch/tone/expression analyzer & latency calibration (playback disabled)
  const micChunkSubscribersRef = useRef<
    Set<(samples: Float32Array, sampleRate: number, perfMs: number) => void>
  >(new Set());
  const voiceMusicAnalyzerRef = useRef<VoiceMusicAnalyzer | null>(null);
  const musicLatencyRef = useRef<LatencyCalibrationResult | null>(null);
  const lastMusicMetricsSentAtRef = useRef(0);
  const latestSingingSummaryRef = useRef<SingingTurnSummary | null>(null);
  const pendingModeSyncAfterTurnRef = useRef<AppMode | null>(null);

  const appendRecordedSamples = (
    samples: Float32Array,
    sourceSampleRate: number
  ) => {
    if (samples.length === 0) return;
    const resampled =
      sourceSampleRate === OUTPUT_SAMPLE_RATE
        ? samples
        : downsampleFloat32(samples, sourceSampleRate, OUTPUT_SAMPLE_RATE);
    const copy = new Float32Array(resampled.length);
    copy.set(resampled);
    recordedAudioChunksRef.current.push(copy);
    recordedTotalSamplesRef.current += copy.length;
    // Keep up to ~18 minutes of 24kHz audio cleanly in memory
    const maxSamples = OUTPUT_SAMPLE_RATE * 18 * 60;
    while (
      recordedTotalSamplesRef.current > maxSamples &&
      recordedAudioChunksRef.current.length > 1
    ) {
      const dropped = recordedAudioChunksRef.current.shift();
      if (dropped) {
        recordedTotalSamplesRef.current -= dropped.length;
      }
    }
  };

  const appendConversationLog = (
    speaker: "user" | "ai" | "system",
    text: string,
    opts?: { hasAudio?: boolean; details?: string; mergeStreaming?: boolean }
  ) => {
    const clean = text.trim();
    if (!clean) return;
    const now = performance.now();
    const list = conversationLogRef.current;
    const last = list[list.length - 1];
    if (
      opts?.mergeStreaming &&
      last &&
      last.speaker === speaker &&
      lastTranscriptTurnRef.current?.speaker === speaker &&
      now - lastTranscriptTurnRef.current.at < 4500
    ) {
      last.text = `${last.text} ${clean}`.replace(/\s+/g, " ").trim();
      if (opts.hasAudio) last.hasAudio = true;
      lastTranscriptTurnRef.current = { speaker, at: now };
      return;
    }
    list.push({
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toLocaleString(),
      speaker,
      mode: modeRef.current,
      text: clean,
      hasAudio: opts?.hasAudio,
      details: opts?.details,
    });
    if (list.length > 500) {
      conversationLogRef.current = list.slice(-500);
    }
    lastTranscriptTurnRef.current = { speaker, at: now };
  };

  const getVoiceMusicAnalyzer = (): VoiceMusicAnalyzer => {
    if (!voiceMusicAnalyzerRef.current) {
      voiceMusicAnalyzerRef.current = new VoiceMusicAnalyzer();
    }
    return voiceMusicAnalyzerRef.current;
  };

  const subscribeMicChunks = (
    cb: (samples: Float32Array, sampleRate: number, perfMs: number) => void
  ): (() => void) => {
    micChunkSubscribersRef.current.add(cb);
    return () => {
      micChunkSubscribersRef.current.delete(cb);
    };
  };

  const pushMusicMetricsToServer = (
    force = false,
    singingSummary?: SingingTurnSummary | null
  ) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (!force && now - lastMusicMetricsSentAtRef.current < 550) return;
    lastMusicMetricsSentAtRef.current = now;
    const metrics = getVoiceMusicAnalyzer().getMetrics();
    ws.send(
      JSON.stringify({
        type: "music_metrics",
        metrics,
        singingSummary: singingSummary ?? latestSingingSummaryRef.current,
        latencyResult: musicLatencyRef.current,
      })
    );
  };

  const calibrateMusicLatency = async (): Promise<LatencyCalibrationResult> => {
    ensureAudioContextsNonBlocking();
    await settleAudioContextsBounded(160);
    if (!mediaStreamRef.current || !processorRef.current) {
      await ensureMediaCapture();
    }
    const outputCtx = outputAudioCtxRef.current;
    if (!outputCtx) {
      const fallback: LatencyCalibrationResult = {
        measuredRoundTripMs: 85,
        outputLatencyMs: 53,
        inputLatencyMs: 32,
        hardwareLatencyMs: 65,
        method: "hardware_clock",
        confidence: 0.5,
        calibratedAt: new Date().toISOString(),
      };
      musicLatencyRef.current = fallback;
      return fallback;
    }
    const res = await measurePhoneAudioLatency(
      outputCtx,
      inputAudioCtxRef.current,
      subscribeMicChunks
    );
    musicLatencyRef.current = res;
    pushMusicMetricsToServer(true);
    return res;
  };

  // IMPORTANT: Never await AudioContext.resume()!
  // After permission dialogs steal focus, awaiting resume() hangs forever if transient
  // activation expired. Always fire-and-forget resume() synchronously inside taps.
  const ensureAudioContextsNonBlocking = () => {
    try {
      if (!inputAudioCtxRef.current) {
        inputAudioCtxRef.current = new AudioContext();
      }
      if (!outputAudioCtxRef.current) {
        outputAudioCtxRef.current = new AudioContext();
      }
      if (inputAudioCtxRef.current.state === "suspended") {
        void inputAudioCtxRef.current.resume().catch(() => {});
      }
      if (outputAudioCtxRef.current.state === "suspended") {
        void outputAudioCtxRef.current.resume().catch(() => {});
      }
    } catch {
      // ignore if AudioContext construction is temporarily blocked
    }
  };

  const settleAudioContextsBounded = async (maxWaitMs = 150): Promise<void> => {
    ensureAudioContextsNonBlocking();
    const pending: Promise<unknown>[] = [];
    if (inputAudioCtxRef.current?.state === "suspended") {
      pending.push(inputAudioCtxRef.current.resume().catch(() => {}));
    }
    if (outputAudioCtxRef.current?.state === "suspended") {
      pending.push(outputAudioCtxRef.current.resume().catch(() => {}));
    }
    if (pending.length === 0) return;
    await Promise.race([
      Promise.all(pending),
      new Promise<void>((resolve) => window.setTimeout(resolve, maxWaitMs)),
    ]);
  };

  const announceError = (err: unknown) => {
    const text = describeErrorForUser(err);
    console.error("App error:", err);
    setAccessibleStatus(text);
    playModeTone(outputAudioCtxRef.current, "error");
    navigator.vibrate?.([120, 60, 120]);
    speakSystemFeedback(text);
  };

  const stopPlayback = () => {
    for (const source of activeSourcesRef.current) {
      try {
        source.stop();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
  };

  const playAudioChunk = (base64Pcm: string) => {
    ensureAudioContextsNonBlocking();
    const ctx = outputAudioCtxRef.current;
    if (!ctx) return;

    const floatSamples = base64ToFloat32Pcm(base64Pcm);
    if (floatSamples.length === 0) return;

    appendRecordedSamples(floatSamples, OUTPUT_SAMPLE_RATE);

    const audioBuffer = ctx.createBuffer(
      1,
      floatSamples.length,
      OUTPUT_SAMPLE_RATE
    );
    audioBuffer.getChannelData(0).set(floatSamples);

    const now = ctx.currentTime;
    if (nextStartTimeRef.current < now) {
      nextStartTimeRef.current = now + 0.02;
    }

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);
    source.start(nextStartTimeRef.current);
    nextStartTimeRef.current += audioBuffer.duration;

    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        lastAiTurnAtRef.current = performance.now();
      }
    };
  };

  const playWavBase64 = async (base64Wav: string): Promise<void> => {
    ensureAudioContextsNonBlocking();
    await settleAudioContextsBounded(150);
    const ctx = outputAudioCtxRef.current;
    if (!ctx) return;

    try {
      const binary = atob(base64Wav);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const copy = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      );
      const audioBuffer = await ctx.decodeAudioData(copy);
      appendRecordedSamples(audioBuffer.getChannelData(0), audioBuffer.sampleRate);
      const now = ctx.currentTime;
      if (nextStartTimeRef.current < now) {
        nextStartTimeRef.current = now + 0.02;
      }
      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);
      source.start(nextStartTimeRef.current);
      nextStartTimeRef.current += audioBuffer.duration;
      activeSourcesRef.current.add(source);
      source.onended = () => {
        activeSourcesRef.current.delete(source);
        if (activeSourcesRef.current.size === 0) {
          lastAiTurnAtRef.current = performance.now();
        }
      };
    } catch {
      // Fallback: strip 44-byte RIFF header if present and queue as 24kHz PCM
      const binary = atob(base64Wav);
      const pcmBase64 =
        binary.length > 44 && binary.slice(0, 4) === "RIFF"
          ? btoa(binary.slice(44))
          : base64Wav;
      playAudioChunk(pcmBase64);
    }
  };

  const speakWithClonedTts = async (text: string): Promise<boolean> => {
    const profile = clonedVoiceProfileRef.current;
    if (!profile) return false;
    try {
      const res = await fetch("/api/voice/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          profile,
          mode: modeRef.current,
        }),
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { ok?: boolean; wavBase64?: string };
      if (data.ok && data.wavBase64) {
        await playWavBase64(data.wavBase64);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const speakAccessibleText = async (text: string) => {
    try {
      if (clonedVoiceActiveRef.current && clonedVoiceProfileRef.current) {
        const spoke = await speakWithClonedTts(text);
        if (spoke) return;
      }
    } catch {
      // fallback below
    }
    speakSystemFeedback(text, publicAppSettingsRef.current.voiceRate);
  };

  const pingSpatialCompassBeacon = (speakDetails = false) => {
    ensureAudioContextsNonBlocking();
    const s = sensorsRef.current;
    const route = activeRouteRef.current;
    const heading = s.compassHeadingDeg;

    if (route && s.latitude != null && s.longitude != null) {
      const nextWp =
        route.waypoints[route.currentStepIndex] ?? {
          lat: route.destinationLat,
          lon: route.destinationLon,
          instruction: `Head to ${route.destinationName}`,
          cardinal: cardinalDirectionLabel(
            geoBearingDeg(
              s.latitude,
              s.longitude,
              route.destinationLat,
              route.destinationLon
            )
          ),
          distanceMeters: Math.round(
            geoDistanceMeters(
              s.latitude,
              s.longitude,
              route.destinationLat,
              route.destinationLon
            )
          ),
          bearingDeg: null,
        };
      const targetLat = nextWp.lat;
      const targetLon = nextWp.lon;
      const dist = Math.round(
        geoDistanceMeters(s.latitude, s.longitude, targetLat, targetLon)
      );
      const bearing = geoBearingDeg(s.latitude, s.longitude, targetLat, targetLon);
      const cardinal = cardinalDirectionLabel(bearing);

      if (heading != null && !Number.isNaN(heading)) {
        const delta = normalizeAngleDeltaDeg(heading, bearing);
        const abs = Math.abs(delta);
        if (abs <= 18) {
          playSpatialCue(outputAudioCtxRef.current, "compass_on_course");
          navigator.vibrate?.(35);
          if (speakDetails) {
            void speakAccessibleText(
              `సరిగ్గా నేరుగా వెళ్ళండి, ${dist} మీటర్లు. ${cardinal.te} దిశ.`
            );
          }
        } else if (abs >= 130) {
          playSpatialCue(outputAudioCtxRef.current, "compass_behind", {
            deltaDeg: delta,
          });
          navigator.vibrate?.([80, 40, 80, 40, 80]);
          if (speakDetails) {
            void speakAccessibleText(
              `వెనక్కి తిరగండి. గమ్యస్థానం ${Math.round(abs)} డిగ్రీల వెనుక ${cardinal.te} వైపు ${dist} మీటర్లలో ఉంది.`
            );
          }
        } else {
          playSpatialCue(outputAudioCtxRef.current, "compass_turn", {
            deltaDeg: delta,
          });
          navigator.vibrate?.(delta > 0 ? [70, 40, 35] : [35, 40, 70]);
          if (speakDetails) {
            const sideTe = delta > 0 ? "కుడివైపు" : "ఎడమవైపు";
            void speakAccessibleText(
              `${sideTe} సుమారు ${Math.round(abs)} డిగ్రీలు తిరగండి. ${dist} మీటర్లు, ${cardinal.te} దిశ.`
            );
          }
        }
      } else {
        playSpatialCue(outputAudioCtxRef.current, "beacon_info");
        if (speakDetails) {
          void speakAccessibleText(
            `${route.destinationName} వైపు ${cardinal.te} దిశలో సుమారు ${dist} మీటర్లు.`
          );
        }
      }
      return;
    }

    if (heading != null && !Number.isNaN(heading)) {
      const card = cardinalDirectionLabel(heading);
      playSpatialCue(outputAudioCtxRef.current, "compass_on_course");
      navigator.vibrate?.(30);
      if (speakDetails) {
        void speakAccessibleText(
          `మీరు ఇప్పుడు ${card.te} దిశలో, ${Math.round(heading)} డిగ్రీల వైపు చూస్తున్నారు.`
        );
      }
    } else {
      playSpatialCue(outputAudioCtxRef.current, "beacon_info");
      if (speakDetails) {
        void speakAccessibleText("కంపాస్ సెన్సార్ సిద్ధమవుతోంది.");
      }
    }
  };

  const evaluateActiveRouteProgress = () => {
    const route = activeRouteRef.current;
    const s = sensorsRef.current;
    if (!route || s.latitude == null || s.longitude == null) return;

    const totalRemaining = Math.round(
      geoDistanceMeters(
        s.latitude,
        s.longitude,
        route.destinationLat,
        route.destinationLon
      )
    );

    if (totalRemaining <= 15 && !route.arrivedAnnounced) {
      route.arrivedAnnounced = true;
      ensureAudioContextsNonBlocking();
      playSpatialCue(outputAudioCtxRef.current, "arrived");
      navigator.vibrate?.([80, 50, 80, 50, 140]);
      const msg = `మీరు ${route.destinationName} గమ్యస్థానానికి చేరుకున్నారు.`;
      setAccessibleStatus(msg);
      void speakAccessibleText(msg);
      activeRouteRef.current = null;
      return;
    }

    if (route.currentStepIndex < route.waypoints.length) {
      const wp = route.waypoints[route.currentStepIndex];
      const wpDist = geoDistanceMeters(s.latitude, s.longitude, wp.lat, wp.lon);
      if (wpDist <= 14 && route.currentStepIndex + 1 < route.waypoints.length) {
        route.currentStepIndex += 1;
        const nextWp = route.waypoints[route.currentStepIndex];
        ensureAudioContextsNonBlocking();
        playSpatialCue(outputAudioCtxRef.current, "waypoint_reached");
        navigator.vibrate?.([40, 40, 40]);
        setAccessibleStatus(nextWp.instruction);
        void speakAccessibleText(nextWp.instruction);
        return;
      }
    }

    // Subtle off-heading stereo audio nudge in walking/navigation mode without cluttering speech
    const now = performance.now();
    if (
      (modeRef.current === "walking" || modeRef.current === "navigation") &&
      s.compassHeadingDeg != null &&
      !isMicStreamingRef.current &&
      activeSourcesRef.current.size === 0 &&
      (s.motionState === "walking" || (s.speedMps ?? 0) > 0.45) &&
      now - lastNavBeaconAtRef.current > 6500
    ) {
      const target =
        route.waypoints[route.currentStepIndex] ?? {
          lat: route.destinationLat,
          lon: route.destinationLon,
        };
      const bearing = geoBearingDeg(
        s.latitude,
        s.longitude,
        target.lat,
        target.lon
      );
      const delta = normalizeAngleDeltaDeg(s.compassHeadingDeg, bearing);
      if (Math.abs(delta) > 32) {
        lastNavBeaconAtRef.current = now;
        ensureAudioContextsNonBlocking();
        playSpatialCue(outputAudioCtxRef.current, "compass_turn", {
          deltaDeg: delta,
        });
      }
    }
  };

  const pushSensorsToServer = (force = false) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (!force && now - lastSensorSentAtRef.current < 2500) return;
    lastSensorSentAtRef.current = now;
    sensorsRef.current.updatedAt = new Date().toISOString();
    sensorsRef.current.screenShared = Boolean(
      displayStreamRef.current
        ?.getVideoTracks()
        .some((t) => t.readyState === "live")
    );
    ws.send(
      JSON.stringify({
        type: "sensor_update",
        sensors: sensorsRef.current,
      })
    );
  };

  const ensureLocationStarted = () => {
    if (!("geolocation" in navigator)) return;

    const applyPosition = (pos: GeolocationPosition) => {
      sensorsRef.current.latitude = pos.coords.latitude;
      sensorsRef.current.longitude = pos.coords.longitude;
      sensorsRef.current.accuracyMeters = pos.coords.accuracy;
      sensorsRef.current.gpsHeadingDeg = pos.coords.heading;
      sensorsRef.current.speedMps = pos.coords.speed;
      if (
        typeof pos.coords.heading === "number" &&
        !Number.isNaN(pos.coords.heading) &&
        (pos.coords.speed ?? 0) > 0.7 &&
        performance.now() - lastCompassEventAtRef.current > 2500
      ) {
        sensorsRef.current.compassHeadingDeg = smoothHeadingDeg(
          sensorsRef.current.compassHeadingDeg,
          pos.coords.heading
        );
      }
      evaluateActiveRouteProgress();
      pushSensorsToServer(true);
    };

    if (geoWatchIdRef.current === null) {
      try {
        // Trigger immediate position check so browser asks Location permission right away
        navigator.geolocation.getCurrentPosition(
          applyPosition,
          () => {
            // Geolocation denied or unavailable
          },
          {
            enableHighAccuracy: true,
            maximumAge: 4000,
            timeout: 10000,
          }
        );

        geoWatchIdRef.current = navigator.geolocation.watchPosition(
          applyPosition,
          () => {
            // Geolocation denied or unavailable
          },
          {
            enableHighAccuracy: true,
            maximumAge: 4000,
            timeout: 10000,
          }
        );
      } catch {
        // ignore
      }
    }
  };

  const startDeviceSensors = () => {
    ensureLocationStarted();

    if (sensorsAttachedRef.current) return;
    sensorsAttachedRef.current = true;

    const onOrientation = (event: DeviceOrientationEvent) => {
      const webkitEvt = event as DeviceOrientationEvent & {
        webkitCompassHeading?: number;
      };
      let heading: number | null = null;
      if (
        typeof webkitEvt.webkitCompassHeading === "number" &&
        !Number.isNaN(webkitEvt.webkitCompassHeading)
      ) {
        heading = webkitEvt.webkitCompassHeading;
      } else if (typeof event.alpha === "number" && !Number.isNaN(event.alpha)) {
        heading = (360 - event.alpha) % 360;
      }
      if (heading !== null) {
        lastCompassEventAtRef.current = performance.now();
        sensorsRef.current.compassHeadingDeg = smoothHeadingDeg(
          sensorsRef.current.compassHeadingDeg,
          heading
        );
      }
      if (typeof event.beta === "number") {
        sensorsRef.current.pitchDeg = event.beta;
      }
      if (typeof event.gamma === "number") {
        sensorsRef.current.rollDeg = event.gamma;
      }
      evaluateActiveRouteProgress();
      if (modeRef.current === "walking" || modeRef.current === "navigation") {
        pushSensorsToServer();
      }
    };

    const onMotion = (event: DeviceMotionEvent) => {
      const linear = event.acceleration;
      const withGrav = event.accelerationIncludingGravity;
      const acc = linear ?? withGrav;
      if (!acc) return;
      const mag = Math.hypot(acc.x ?? 0, acc.y ?? 0, acc.z ?? 0);
      const history = accelHistoryRef.current;
      history.push(mag);
      if (history.length > 20) history.shift();
      if (history.length >= 8) {
        const mean = history.reduce((s, v) => s + v, 0) / history.length;
        const variance =
          history.reduce((s, v) => s + (v - mean) ** 2, 0) / history.length;
        sensorsRef.current.motionState = variance > 1.0 ? "walking" : "stationary";
        const dynamicPeak = linear ? mag : Math.abs(mag - mean);
        const now = performance.now();
        if (
          dynamicPeak > (linear ? 2.1 : 1.7) &&
          now - lastStepAtRef.current > 330
        ) {
          lastStepAtRef.current = now;
          stepsCountRef.current += 1;
          sensorsRef.current.stepsCount = stepsCountRef.current;
        }
      }
    };

    window.addEventListener(
      "deviceorientationabsolute",
      onOrientation as EventListener
    );
    window.addEventListener("deviceorientation", onOrientation);
    window.addEventListener("devicemotion", onMotion);

    sensorCleanupRef.current = () => {
      window.removeEventListener(
        "deviceorientationabsolute",
        onOrientation as EventListener
      );
      window.removeEventListener("deviceorientation", onOrientation);
      window.removeEventListener("devicemotion", onMotion);
    };
  };

  const requestWakeLock = async () => {
    const nav = navigator as unknown as {
      wakeLock?: { request(type: "screen"): Promise<WakeLockSentinelLike> };
    };
    if (wakeLockRef.current || !nav.wakeLock) return;
    try {
      wakeLockRef.current = await nav.wakeLock.request("screen");
    } catch {
      // ignore if unsupported
    }
  };

  const releaseWakeLock = async () => {
    if (!wakeLockRef.current) return;
    try {
      await wakeLockRef.current.release();
    } catch {
      // ignore
    }
    wakeLockRef.current = null;
  };

  const encodeCanvasSourceToJpeg = (
    source: CanvasImageSource,
    srcWidth: number,
    srcHeight: number
  ): string | null => {
    if (srcWidth <= 0 || srcHeight <= 0) return null;

    if (!canvasRef.current) {
      canvasRef.current = document.createElement("canvas");
    }
    const canvas = canvasRef.current;
    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(srcWidth, srcHeight));
    const width = Math.max(1, Math.round(srcWidth * scale));
    const height = Math.max(1, Math.round(srcHeight * scale));

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
    return dataUrl.split(",")[1] || null;
  };

  const grabFrameFromDisplayStream = async (
    stream: MediaStream
  ): Promise<string | null> => {
    const track = stream
      .getVideoTracks()
      .find((t) => t.readyState === "live");
    if (!track) return null;

    const ImageCaptureCtor = (
      window as unknown as {
        ImageCapture?: new (track: MediaStreamTrack) => ImageCaptureLike;
      }
    ).ImageCapture;

    if (ImageCaptureCtor) {
      let bitmap: ImageBitmap | null = null;
      try {
        const ic = new ImageCaptureCtor(track);
        bitmap = await ic.grabFrame();
        const jpeg = encodeCanvasSourceToJpeg(
          bitmap,
          bitmap.width,
          bitmap.height
        );
        if (jpeg) return jpeg;
      } catch {
        // fallback to temporary video element
      } finally {
        bitmap?.close();
      }
    }

    try {
      const tempVideo = document.createElement("video");
      tempVideo.muted = true;
      tempVideo.playsInline = true;
      tempVideo.srcObject = stream;
      void tempVideo.play().catch(() => {});
      await new Promise((r) => window.setTimeout(r, 180));
      return encodeCanvasSourceToJpeg(
        tempVideo,
        tempVideo.videoWidth,
        tempVideo.videoHeight
      );
    } catch {
      return null;
    }
  };

  const ensureDisplayStream = async (): Promise<MediaStream | null> => {
    const existing = displayStreamRef.current;
    if (
      existing &&
      existing.getVideoTracks().some((t) => t.readyState === "live")
    ) {
      return existing;
    }

    const mediaDevices = navigator.mediaDevices as MediaDevices & {
      getDisplayMedia?: (
        constraints?: DisplayMediaStreamOptions
      ) => Promise<MediaStream>;
    };
    if (typeof mediaDevices?.getDisplayMedia !== "function") {
      return null;
    }

    const stream = await mediaDevices.getDisplayMedia({
      video: true,
      audio: false,
    });
    const track = stream.getVideoTracks()[0];
    if (track) {
      track.addEventListener("ended", () => {
        if (displayStreamRef.current === stream) {
          displayStreamRef.current = null;
          sensorsRef.current.screenShared = false;
          pushSensorsToServer(true);
        }
      });
    }
    displayStreamRef.current = stream;
    sensorsRef.current.screenShared = true;
    pushSensorsToServer(true);
    return stream;
  };

  const setTorchEnabled = async (
    enabled: boolean
  ): Promise<{
    success: boolean;
    torchOn: boolean;
    supported: boolean;
    reason?: string;
  }> => {
    const videoTrack = mediaStreamRef.current
      ?.getVideoTracks()
      .find((t) => t.readyState === "live");
    if (!videoTrack) {
      return {
        success: false,
        torchOn: false,
        supported: false,
        reason: "No active camera track.",
      };
    }

    const caps =
      (videoTrack.getCapabilities?.() as MediaTrackCapabilities & {
        torch?: boolean;
      }) ?? {};
    const hasTorchCap = "torch" in caps ? Boolean(caps.torch) : undefined;

    try {
      await videoTrack.applyConstraints({
        advanced: [{ torch: enabled } as MediaTrackConstraintSet],
      });
      sensorsRef.current.torchSupported = true;
      sensorsRef.current.torchOn = enabled;
      pushSensorsToServer(true);
      return { success: true, torchOn: enabled, supported: true };
    } catch {
      sensorsRef.current.torchSupported = hasTorchCap ?? false;
      sensorsRef.current.torchOn = false;
      pushSensorsToServer(true);
      return {
        success: false,
        torchOn: false,
        supported: false,
        reason:
          "Flashlight/torch control is not supported by this camera or browser.",
      };
    }
  };

  // ---- File Manager, Export, Google Contacts & YouTube Helpers ----
  const syncManagedFiles = (updater: (prev: ManagedFileEntry[]) => ManagedFileEntry[]) => {
    setManagedFiles((prev) => {
      const next = updater(prev);
      managedFilesRef.current = next;
      return next;
    });
  };

  const analyzeAndRegisterPickedFiles = async (
    picked: Array<{ file: File; handle?: FileSystemFileHandle; relativePath?: string }>
  ): Promise<ManagedFileEntry[]> => {
    const newEntries: ManagedFileEntry[] = [];
    for (const item of picked) {
      const entry = await readBrowserFileToEntry(
        item.file,
        item.relativePath,
        item.handle
      );
      newEntries.push(entry);
    }
    syncManagedFiles((prev) => [...newEntries, ...prev].slice(0, 30));

    await Promise.all(
      newEntries.map(async (entry) => {
        try {
          // 1. Direct recognition of exported Place Packs or Saved Sessions (ZERO AI re-processing)
          if (entry.textContent) {
            const imported = tryParseImportedPlaceOrSession(entry.textContent);
            if (imported?.kind === "place") {
              const savedPack = await savePlacePackLocallyAndCloud(
                imported.pack,
                firebaseUserRef.current
              );
              const nextPacks = [
                savedPack,
                ...placePacksRef.current.filter(
                  (p) => p.placeId !== savedPack.placeId
                ),
              ];
              placePacksRef.current = nextPacks;
              setPlacePacks(nextPacks);
              syncManagedFiles((prev) =>
                prev.map((f) =>
                  f.id === entry.id
                    ? {
                        ...f,
                        aiSummary: `Imported Offline Place Pack "${savedPack.name}" directly (zero re-processing).`,
                        aiFullUnderstanding: savedPack.overviewTe,
                        inspecting: false,
                      }
                    : f
                )
              );
              setActiveModal("places");
              setAccessibleStatus(
                `Imported Offline Place "${savedPack.name}" ready for zero-internet recall.`
              );
              return;
            }
            if (imported?.kind === "session") {
              const savedSess = await saveSessionLocallyAndCloud(
                imported.session,
                firebaseUserRef.current
              );
              const nextSessions = [
                savedSess,
                ...savedSessionsRef.current.filter(
                  (s) => s.sessionId !== savedSess.sessionId
                ),
              ];
              savedSessionsRef.current = nextSessions;
              setSavedSessions(nextSessions);
              previousSessionsSummaryRef.current =
                buildCrossSessionMemorySummary(nextSessions);
              syncManagedFiles((prev) =>
                prev.map((f) =>
                  f.id === entry.id
                    ? {
                        ...f,
                        aiSummary: `Imported Saved Session "${savedSess.title}" directly (zero re-processing).`,
                        aiFullUnderstanding: savedSess.summary,
                        inspecting: false,
                      }
                    : f
                )
              );
              setActiveModal("sessions");
              setAccessibleStatus(
                `Imported Session "${savedSess.title}" into account memory.`
              );
              return;
            }
          }

          // 2. Zero re-processing check via SHA-256 content hash
          const contentHash = await computeSha256Hex(
            entry.rawBytesBase64 || entry.textContent || entry.name
          );
          const cachedAsset = await getKnownAssetByHash(contentHash);
          if (cachedAsset && cachedAsset.aiSummary) {
            syncManagedFiles((prev) =>
              prev.map((f) =>
                f.id === entry.id
                  ? {
                      ...f,
                      aiSummary: `${cachedAsset.aiSummary} (Cached — skipped re-processing)`,
                      aiFullUnderstanding:
                        cachedAsset.aiFullUnderstanding || cachedAsset.aiSummary,
                      inspecting: false,
                    }
                  : f
              )
            );
            appendConversationLog(
              "system",
              `Loaded cached file "${entry.name}" without re-processing.`
            );
            return;
          }

          if (!navigator.onLine) {
            const localSummary =
              entry.textContent?.slice(0, 240) ||
              `${entry.category} file (${entry.size} bytes) loaded offline.`;
            syncManagedFiles((prev) =>
              prev.map((f) =>
                f.id === entry.id
                  ? {
                      ...f,
                      aiSummary: localSummary,
                      aiFullUnderstanding: entry.textContent || localSummary,
                      inspecting: false,
                    }
                  : f
              )
            );
            return;
          }

          const res = await fetch("/api/files/analyze", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: entry.name,
              mimeType: entry.mimeType,
              category: entry.category,
              textContent: entry.textContent,
              base64Data: entry.category !== "text" ? entry.rawBytesBase64 : undefined,
              audioAnalysis: entry.audioAnalysis,
              extractedYoutubeLinks: entry.extractedYoutubeLinks,
            }),
          });
          const data = (await res.json()) as {
            ok?: boolean;
            summary?: string;
            fullUnderstanding?: string;
          };
          const finalSummary = data.summary || `Loaded ${entry.name}`;
          const finalFull = data.fullUnderstanding || finalSummary;
          await registerKnownAsset({
            hash: contentHash,
            kind: "file",
            name: entry.name,
            aiSummary: finalSummary,
            aiFullUnderstanding: finalFull,
            cachedAtMs: Date.now(),
          });
          syncManagedFiles((prev) =>
            prev.map((f) =>
              f.id === entry.id
                ? {
                    ...f,
                    aiSummary: finalSummary,
                    aiFullUnderstanding: finalFull,
                    inspecting: false,
                  }
                : f
            )
          );
          appendConversationLog(
            "system",
            `Imported file "${entry.name}": ${finalSummary}`,
            {
              details: entry.extractedYoutubeLinks.length
                ? `YouTube links: ${entry.extractedYoutubeLinks.join(", ")}`
                : undefined,
            }
          );
        } catch {
          syncManagedFiles((prev) =>
            prev.map((f) =>
              f.id === entry.id ? { ...f, inspecting: false } : f
            )
          );
        }
      })
    );

    return managedFilesRef.current.slice(0, newEntries.length);
  };

  const handleImportFilesTrigger = async (pickType: "file" | "folder" = "file") => {
    try {
      const picked =
        pickType === "folder"
          ? await pickFolderWithNativeApi()
          : await pickFilesWithNativeApi();
      if (picked && picked.length > 0) {
        const entries = await analyzeAndRegisterPickedFiles(picked);
        setActiveModal("files");
        setAccessibleStatus(`Imported ${entries.length} file(s) from file manager.`);
        return entries;
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return [];
      }
      // Fall through to standard <input type="file"> fallback (reliable inside iframes & mobile)
    }

    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
    return [];
  };

  const handleHiddenFileInputChange = async (
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const picked = Array.from(fileList).map((file) => ({
      file,
      relativePath: file.name,
    }));
    e.target.value = "";
    const entries = await analyzeAndRegisterPickedFiles(picked);
    setActiveModal("files");
    setAccessibleStatus(`Uploaded ${entries.length} file(s) and analyzed contents.`);
  };

  const performFileTransformOrConvert = async (opts: {
    fileName?: string;
    targetFormat: string;
    themeName?: string;
    instructions?: string;
    gainDb?: number;
    normalize?: boolean;
    speedFactor?: number;
    trimStartSec?: number;
    trimEndSec?: number;
  }): Promise<PreparedModifiedFile> => {
    const list = managedFilesRef.current;
    if (list.length === 0) {
      throw new Error("No files uploaded yet. Click Import or pick a file first.");
    }
    const target = opts.fileName
      ? list.find((f) =>
          f.name.toLowerCase().includes(opts.fileName!.toLowerCase())
        ) ?? list[0]
      : list[0];

    const cleanFmt = opts.targetFormat.replace(/^\./, "").toLowerCase();
    const baseStem = target.name.replace(/\.[^.]+$/, "");

    if (target.category === "audio" && (cleanFmt === "wav" || cleanFmt === "audio")) {
      if (!target.rawBytesBase64) {
        throw new Error("Audio bytes are unavailable for conversion.");
      }
      const srcBytes = base64ToUint8(target.rawBytesBase64);
      const { wavBytes, durationSec, sampleRate } = await transformAudioBytesToWav(
        srcBytes,
        {
          gainDb: opts.gainDb,
          normalize: opts.normalize,
          speedFactor: opts.speedFactor,
          trimStartSec: opts.trimStartSec,
          trimEndSec: opts.trimEndSec,
        }
      );
      const prepared: PreparedModifiedFile = {
        sourceFileId: target.id,
        sourceHandle: target.handle,
        originalName: target.name,
        fileName: `${baseStem}-converted.wav`,
        mimeType: "audio/wav",
        bytes: wavBytes,
        summary: `Converted "${target.name}" to WAV (${durationSec}s, ${sampleRate}Hz).`,
      };
      preparedModifiedFileRef.current = prepared;
      setPreparedModifiedFile(prepared);
      return prepared;
    }

    const sourceText =
      target.textContent ??
      target.aiFullUnderstanding ??
      target.aiSummary ??
      `File: ${target.name} (${target.mimeType})`;

    const res = await fetch("/api/files/transform", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: target.name,
        mimeType: target.mimeType,
        textContent: sourceText,
        targetFormat: cleanFmt,
        themeName: opts.themeName,
        instructions: opts.instructions,
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      newFileName?: string;
      newMimeType?: string;
      contentText?: string;
      summary?: string;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      throw new Error(data.error || "File transformation failed.");
    }

    const contentText = data.contentText ?? sourceText;
    let bytes: Uint8Array;
    let finalMime = data.newMimeType || "text/plain";
    let finalName = data.newFileName || `${baseStem}.${cleanFmt}`;

    if (cleanFmt === "pdf") {
      bytes = buildSimplePdfBytes(baseStem, contentText);
      finalMime = "application/pdf";
      finalName = `${baseStem}.pdf`;
    } else {
      bytes = new TextEncoder().encode(contentText);
    }

    const prepared: PreparedModifiedFile = {
      sourceFileId: target.id,
      sourceHandle: target.handle,
      originalName: target.name,
      fileName: finalName,
      mimeType: finalMime,
      bytes,
      textPreview: contentText.slice(0, 4000),
      summary: data.summary || `Converted ${target.name} to ${finalName}.`,
    };
    preparedModifiedFileRef.current = prepared;
    setPreparedModifiedFile(prepared);
    setActiveModal("files");
    return prepared;
  };

  const requestSavePreparedFile = async (opts?: {
    fileName?: string;
    overwriteOriginal?: boolean;
  }): Promise<Record<string, unknown>> => {
    const prep = preparedModifiedFileRef.current;
    if (!prep) {
      return {
        success: false,
        reason: "No modified or converted file ready to save yet.",
      };
    }
    if (opts?.overwriteOriginal && prep.sourceHandle) {
      // Mandatory explicit confirmation dialog before overwriting any user file!
      setOverwriteConfirm({
        fileName: prep.originalName,
        mimeType: prep.mimeType,
        bytes: prep.bytes,
        handle: prep.sourceHandle,
        summary: prep.summary,
      });
      return {
        success: true,
        awaitingUserConfirmation: true,
        message: `Opened confirmation dialog to overwrite "${prep.originalName}".`,
      };
    }

    const outName = opts?.fileName || prep.fileName;
    const saved = await saveBytesToDisk(outName, prep.bytes, prep.mimeType);
    return {
      success: true,
      method: saved.method,
      fileName: saved.fileName,
    };
  };

  const buildAndExportConversation = (opts?: {
    includeText?: boolean;
    includeAudio?: boolean;
    openModal?: boolean;
  }) => {
    const totalSamples = recordedTotalSamplesRef.current;
    const audioDurationSec = totalSamples / OUTPUT_SAMPLE_RATE;
    const textContent = buildConversationTextExport({
      entries: conversationLogRef.current,
      importedFiles: managedFilesRef.current,
      currentMode: modeRef.current,
      totalAudioDurationSec: audioDurationSec,
    });

    let wavBytes: Uint8Array | null = null;
    if (opts?.includeAudio !== false && totalSamples > 0) {
      const merged = new Float32Array(totalSamples);
      let offset = 0;
      for (const chunk of recordedAudioChunksRef.current) {
        merged.set(chunk, offset);
        offset += chunk.length;
      }
      wavBytes = encodeFloat32MonoToWavBytes(merged, OUTPUT_SAMPLE_RATE);
    }

    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const textFileName = `bhuvanesh-chat-${stamp}.txt`;
    const audioFileName = `bhuvanesh-chat-audio-${stamp}.wav`;

    const bundle = {
      textContent,
      textFileName,
      wavBytes,
      audioFileName,
      audioDurationSec,
      entryCount: conversationLogRef.current.length,
    };
    setExportBundle(bundle);
    if (opts?.openModal !== false) {
      setActiveModal("export");
    }

    if (opts?.includeText !== false) {
      const textBytes = new TextEncoder().encode(textContent);
      triggerAnchorDownload(textFileName, textBytes, "text/plain;charset=utf-8");
    }
    if (opts?.includeAudio !== false && wavBytes) {
      window.setTimeout(() => {
        triggerAnchorDownload(audioFileName, wavBytes, "audio/wav");
      }, 320);
    }

    setAccessibleStatus(
      `Exported chat transcript (${conversationLogRef.current.length} entries) and ${audioDurationSec.toFixed(1)}s recorded audio.`
    );
    return bundle;
  };

  const inspectYoutubeLink = async (
    urlOrId: string,
    openPlayer = true
  ): Promise<YouTubeLinkSummary> => {
    const token = await getAccessToken();
    const res = await fetch("/api/youtube/inspect-link", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ url: urlOrId }),
    });
    const data = (await res.json()) as Partial<YouTubeLinkSummary> & {
      ok?: boolean;
      error?: string;
    };
    if (!res.ok || !data.ok || !data.videoId) {
      throw new Error(data.error || "Could not read YouTube link.");
    }
    const info: YouTubeLinkSummary = {
      videoId: data.videoId,
      url: data.url || `https://www.youtube.com/watch?v=${data.videoId}`,
      embedUrl:
        data.embedUrl || `https://www.youtube.com/embed/${data.videoId}?autoplay=1`,
      title: data.title || `YouTube Video (${data.videoId})`,
      channelTitle: data.channelTitle || "",
      description: data.description,
      summary: data.summary || data.title || "",
      thumbnailUrl: data.thumbnailUrl,
    };
    setActiveYoutubeVideo(info);
    if (openPlayer) {
      setActiveModal("youtube");
    }
    appendConversationLog("system", `YouTube Link: ${info.title} (${info.url})`, {
      details: info.summary,
    });
    return info;
  };

  const loadYoutubeHistoryAndTaste = async (
    topicFilter?: string
  ): Promise<{
    needsAuth?: boolean;
    tasteTopics?: string[];
    videos?: YouTubeVideoItem[];
    error?: string;
  }> => {
    const token = await getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      setActiveModal("youtube");
      return {
        needsAuth: true,
        error: "Please tap Sign in with Google first to view your YouTube history.",
      };
    }
    setYoutubeLoading(true);
    try {
      const res = await fetch("/api/google/youtube/history", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ topicFilter }),
      });
      if (res.status === 401) {
        clearAccessToken();
        setNeedsAuth(true);
        return {
          needsAuth: true,
          error: "Google session expired. Please tap Sign in with Google again.",
        };
      }
      const data = (await res.json()) as {
        ok?: boolean;
        tasteTopics?: string[];
        videos?: YouTubeVideoItem[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        return { error: data.error || "Failed to load YouTube history." };
      }
      setYoutubeTasteTopics(data.tasteTopics ?? []);
      setYoutubeVideos(data.videos ?? []);
      setActiveModal("youtube");
      return {
        tasteTopics: data.tasteTopics ?? [],
        videos: data.videos ?? [],
      };
    } finally {
      setYoutubeLoading(false);
    }
  };

  const searchContactsByPronouncedName = async (
    nameQuery: string
  ): Promise<{
    needsAuth?: boolean;
    contacts: ContactMatchItem[];
    error?: string;
  }> => {
    const token = await getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      setActiveModal("contacts");
      return {
        needsAuth: true,
        contacts: [],
        error: "Please tap Sign in with Google first to access your Contacts.",
      };
    }
    setContactsLoading(true);
    try {
      const res = await fetch("/api/google/contacts/search", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ nameQuery }),
      });
      if (res.status === 401) {
        clearAccessToken();
        setNeedsAuth(true);
        return {
          needsAuth: true,
          contacts: [],
          error: "Google session expired. Please tap Sign in with Google again.",
        };
      }
      const data = (await res.json()) as {
        ok?: boolean;
        contacts?: ContactMatchItem[];
        error?: string;
      };
      const matches = data.contacts ?? [];
      setContactsList(matches);
      setContactSearchInput(nameQuery);
      setActiveModal("contacts");
      return { contacts: matches, error: data.error };
    } finally {
      setContactsLoading(false);
    }
  };

  const openWhatsAppLink = (phoneNumber?: string, message = "") => {
    const digits = (phoneNumber ?? "").replace(/\D/g, "");
    const normalizedDigits = digits.length === 10 ? `91${digits}` : digits;
    const encoded = encodeURIComponent(message);
    const url = normalizedDigits
      ? `https://wa.me/${normalizedDigits}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
    if (actionLinkRef.current) {
      actionLinkRef.current.href = url;
      actionLinkRef.current.target = "_blank";
      actionLinkRef.current.rel = "noopener noreferrer";
      actionLinkRef.current.click();
    }
    return url;
  };

  const dialPhoneHref = (phoneNumber: string) => {
    const sanitized = phoneNumber.trim().replace(/[^0-9+*#,]/g, "");
    if (!sanitized || !actionLinkRef.current) return false;
    actionLinkRef.current.removeAttribute("target");
    actionLinkRef.current.removeAttribute("rel");
    actionLinkRef.current.href = `tel:${sanitized}`;
    actionLinkRef.current.click();
    return true;
  };

  // ---- 1-Second Tri-Modal Capture, Downloaded Place Packs & Cross-Session Memory ----
  const captureLocalCameraSnapshot = async (): Promise<{
    jpegBase64: string | null;
    avgLuma?: number;
    visualVec: number[];
  }> => {
    const stream = mediaStreamRef.current;
    const videoTrack = stream
      ?.getVideoTracks()
      .find((t) => t.readyState === "live");
    if (!videoTrack) {
      return {
        jpegBase64: latestCapturedJpegRef.current,
        avgLuma: sensorsRef.current.avgLuma,
        visualVec: latestVisualVecRef.current,
      };
    }

    if (imageCaptureRef.current) {
      let bitmap: ImageBitmap | null = null;
      try {
        bitmap = await imageCaptureRef.current.grabFrame();
        const jpeg = encodeCanvasSourceToJpeg(
          bitmap,
          bitmap.width,
          bitmap.height
        );
        const analysis = analyzeSceneFromSource(
          bitmap,
          bitmap.width,
          bitmap.height
        );
        if (analysis) {
          const vec = computeVisualThumbVector(analysis.thumb);
          sensorsRef.current.avgLuma = analysis.avgLuma;
          sensorsRef.current.lightLevel = classifyLight(analysis.avgLuma);
          latestVisualVecRef.current = vec;
        }
        if (jpeg) {
          latestCapturedJpegRef.current = jpeg;
        }
        return {
          jpegBase64: jpeg ?? latestCapturedJpegRef.current,
          avgLuma: analysis?.avgLuma ?? sensorsRef.current.avgLuma,
          visualVec: latestVisualVecRef.current,
        };
      } catch {
        // fallback to <video>
      } finally {
        bitmap?.close();
      }
    }

    const video = videoRef.current;
    if (
      video &&
      video.readyState >= 2 &&
      video.videoWidth > 0 &&
      video.videoHeight > 0
    ) {
      const jpeg = encodeCanvasSourceToJpeg(
        video,
        video.videoWidth,
        video.videoHeight
      );
      const analysis = analyzeSceneFromSource(
        video,
        video.videoWidth,
        video.videoHeight
      );
      if (analysis) {
        const vec = computeVisualThumbVector(analysis.thumb);
        sensorsRef.current.avgLuma = analysis.avgLuma;
        sensorsRef.current.lightLevel = classifyLight(analysis.avgLuma);
        latestVisualVecRef.current = vec;
      }
      if (jpeg) {
        latestCapturedJpegRef.current = jpeg;
      }
      return {
        jpegBase64: jpeg ?? latestCapturedJpegRef.current,
        avgLuma: analysis?.avgLuma ?? sensorsRef.current.avgLuma,
        visualVec: latestVisualVecRef.current,
      };
    }

    return {
      jpegBase64: latestCapturedJpegRef.current,
      avgLuma: sensorsRef.current.avgLuma,
      visualVec: latestVisualVecRef.current,
    };
  };

  const evaluateDownloadedPlaceMatch = (visualVec?: number[]) => {
    const packs = placePacksRef.current;
    if (packs.length === 0) {
      if (activePlacePackRef.current) {
        activePlacePackRef.current = null;
        setActivePlacePack(null);
      }
      return;
    }

    const match = findMatchingDownloadedPlace(
      sensorsRef.current.latitude,
      sensorsRef.current.longitude,
      visualVec && visualVec.length > 0 ? visualVec : latestVisualVecRef.current,
      packs
    );

    const prevId = activePlacePackRef.current?.placeId ?? null;
    const nextId = match?.pack.placeId ?? null;

    if (nextId !== prevId) {
      activePlacePackRef.current = match?.pack ?? null;
      setActivePlacePack(match?.pack ?? null);

      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "downloaded_place_state",
            active: Boolean(match?.pack),
            summary: match?.pack ? formatPlacePackForPrompt(match.pack) : "",
          })
        );
      }

      if (match?.pack && lastAnnouncedMatchedPlaceIdRef.current !== match.pack.placeId) {
        lastAnnouncedMatchedPlaceIdRef.current = match.pack.placeId;
        ensureAudioContextsNonBlocking();
        playSpatialCue(outputAudioCtxRef.current, "waypoint_reached");
        navigator.vibrate?.([40, 40, 40]);
        const msg = `మీరు డౌన్‌లోడ్ చేసిన ప్రదేశం "${match.pack.name}" వద్దకు చేరుకున్నారు. ఇక్కడ ఇంటర్నెట్ లేకుండానే తక్షణ ఆఫ్‌లైన్ సహాయం సిద్ధంగా ఉంది.`;
        setAccessibleStatus(msg);
        appendConversationLog("system", `Reached Downloaded Place: ${match.pack.name} (${match.matchBy})`);
        if (!isMicStreamingRef.current && activeSourcesRef.current.size === 0) {
          void speakAccessibleText(msg);
        }
      }
    }
  };

  const startSurroundings1sCaptureLoop = () => {
    if (surroundings1sTimerRef.current !== null) return;
    surroundings1sTimerRef.current = window.setInterval(() => {
      void (async () => {
        const cam = mediaStreamRef.current
          ? await captureLocalCameraSnapshot()
          : {
              jpegBase64: latestCapturedJpegRef.current,
              avgLuma: sensorsRef.current.avgLuma,
              visualVec: latestVisualVecRef.current,
            };
        const musicMetrics = getVoiceMusicAnalyzer().getMetrics();
        const s = sensorsRef.current;
        const nowMs = Date.now();
        const snap: SurroundingsSecondSnapshot = {
          id: `s1s_${nowMs}`,
          capturedAtMs: nowMs,
          mode: modeRef.current,
          latitude: s.latitude,
          longitude: s.longitude,
          accuracyMeters: s.accuracyMeters,
          speedKmH: s.speedKmH,
          travelState: s.travelState,
          compassHeadingDeg: s.compassHeadingDeg,
          stepsCount: s.stepsCount,
          address: s.address,
          recentCrossedPlaces: s.recentCrossedPlaces,
          nearestPlaces: s.nearestPlaces,
          avgLuma: cam.avgLuma,
          lightLevel: s.lightLevel,
          torchOn: s.torchOn,
          visualVec: cam.visualVec,
          micRmsDb:
            modeRef.current === "music"
              ? musicMetrics.rmsDb
              : micRollingRmsDbRef.current,
          isVoiced: musicMetrics.isVoiced,
          isSinging: musicMetrics.isSinging,
          pitchHz: musicMetrics.pitchHz,
          noteName: musicMetrics.noteName,
          swara: musicMetrics.swara,
          toneQuality: musicMetrics.toneQuality,
          expressionStyle: musicMetrics.expressionStyle,
          detectedBpm: musicMetrics.detectedBpm,
        };
        const timeline = surroundingsTimelineRef.current;
        timeline.push(snap);
        if (timeline.length > 180) {
          surroundingsTimelineRef.current = timeline.slice(-180);
        }
        evaluateDownloadedPlaceMatch(cam.visualVec);
        void persist1sSnapshot({
          id: snap.id,
          capturedAtMs: snap.capturedAtMs,
          mode: snap.mode,
          latitude: snap.latitude,
          longitude: snap.longitude,
          compassHeadingDeg: snap.compassHeadingDeg,
          speedKmH: snap.speedKmH,
          address: snap.address,
          lightLevel: snap.lightLevel,
          avgLuma: snap.avgLuma,
          micRmsDb: snap.micRmsDb,
          isVoiced: snap.isVoiced,
          isSinging: snap.isSinging,
          pitchHz: snap.pitchHz,
          swara: snap.swara,
        });
      })();
    }, 1000);
  };

  const stopSurroundings1sCaptureLoop = () => {
    if (surroundings1sTimerRef.current !== null) {
      window.clearInterval(surroundings1sTimerRef.current);
      surroundings1sTimerRef.current = null;
    }
  };

  const scanAndDownloadCurrentPlace = async (
    customName?: string,
    exportFile = true
  ): Promise<OfflinePlacePackRecord> => {
    setIsScanningPlace(true);
    setAccessibleStatus("Scanning camera, mic audio, and location around this place...");
    try {
      await prewarmPermissionsAndMedia().catch(() => {});
      ensureLocationStarted();
      startSurroundings1sCaptureLoop();

      const viewSamples: Array<{
        direction: "north" | "east" | "south" | "west" | "center";
        jpegBase64: string;
        headingDeg?: number;
        vec: number[];
        luma: number;
      }> = [];

      const dirFromHeading = (
        h: number | null | undefined
      ): "north" | "east" | "south" | "west" | "center" => {
        if (h == null || Number.isNaN(h)) return "center";
        const n = ((h % 360) + 360) % 360;
        if (n >= 315 || n < 45) return "north";
        if (n >= 45 && n < 135) return "east";
        if (n >= 135 && n < 225) return "south";
        return "west";
      };

      // Capture 3 tri-modal frames across ~1.4 seconds so panoramic & mic shifts are covered
      for (let i = 0; i < 3; i++) {
        if (i > 0) {
          await new Promise((r) => window.setTimeout(r, 650));
        }
        const snap = await captureLocalCameraSnapshot();
        if (snap.jpegBase64) {
          const h = sensorsRef.current.compassHeadingDeg ?? undefined;
          viewSamples.push({
            direction: i === 0 ? "center" : dirFromHeading(h),
            jpegBase64: snap.jpegBase64,
            headingDeg: h,
            vec: snap.visualVec,
            luma: snap.avgLuma ?? 80,
          });
        }
      }

      const s = sensorsRef.current;
      const lat = s.latitude ?? 0;
      const lon = s.longitude ?? 0;
      const music = getVoiceMusicAnalyzer().getMetrics();
      const ambientSummary = `Avg mic ${Math.round(micRollingRmsDbRef.current)} dB, light ${s.lightLevel ?? "normal"}, pitch ${music.pitchHz ?? "ambient"}Hz`;

      let built: {
        name: string;
        address: string;
        radiusMeters: number;
        overviewTe: string;
        overviewEn: string;
        ambientAudioNotes: string;
        landmarks: string[];
        hazards: string[];
        directionalViews: OfflinePlacePackRecord["directionalViews"];
      } | null = null;

      if (navigator.onLine) {
        try {
          const res = await fetch("/api/places/build-pack", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              placeName: customName?.trim() || undefined,
              latitude: lat,
              longitude: lon,
              address: s.address,
              nearbyPlaces: s.nearestPlaces,
              ambientAudioSummary: ambientSummary,
              views: viewSamples.map((v) => ({
                direction: v.direction,
                jpegBase64: v.jpegBase64,
                headingDeg: v.headingDeg,
              })),
            }),
          });
          const data = (await res.json()) as {
            ok?: boolean;
            pack?: typeof built;
          };
          if (res.ok && data.ok && data.pack) {
            built = data.pack;
          }
        } catch {
          // fall back to instant local build below
        }
      }

      if (!built) {
        const fallbackName =
          customName?.trim() ||
          s.address?.split(",")[0]?.trim() ||
          (lat !== 0 ? `Place ${lat.toFixed(4)}, ${lon.toFixed(4)}` : "Offline Place");
        built = {
          name: fallbackName,
          address: s.address || "",
          radiusMeters: 75,
          overviewTe: `${fallbackName} ప్రదేశం ఆఫ్‌లైన్ కోసం స్థానికంగా సేవ్ చేయబడింది. చుట్టూ ఉన్న గుర్తులు: ${(s.nearestPlaces ?? []).slice(0, 4).join(", ") || "స్థానిక దృశ్యం"}.`,
          overviewEn: `Saved offline place pack for ${fallbackName}.`,
          ambientAudioNotes: ambientSummary,
          landmarks: s.nearestPlaces ?? [],
          hazards: s.lightLevel === "dark" ? ["చీకటి వాతావరణం - టార్చ్ వాడండి"] : [],
          directionalViews: {
            center: s.address || fallbackName,
          },
        };
      }

      const contentHash = await computeSha256Hex(
        `${built.name}_${lat.toFixed(4)}_${lon.toFixed(4)}_${built.overviewTe}`
      );
      const now = Date.now();
      const record: OfflinePlacePackRecord = {
        placeId: sanitizeValidId(`place_${built.name}_${lat.toFixed(3)}_${lon.toFixed(3)}`, "place"),
        ownerId: firebaseUserRef.current?.uid || "local",
        name: built.name,
        address: built.address || s.address || "",
        centerLat: lat,
        centerLon: lon,
        radiusMeters: built.radiusMeters || 75,
        overviewTe: built.overviewTe,
        overviewEn: built.overviewEn,
        ambientAudioNotes: built.ambientAudioNotes,
        landmarks: built.landmarks ?? [],
        hazards: built.hazards ?? [],
        directionalViews: built.directionalViews ?? {},
        contentHash,
        createdAtMs: now,
        updatedAtMs: now,
        localVisualThumbs: viewSamples
          .filter((v) => v.vec.length > 0)
          .map((v) => ({
            dir: v.direction,
            vec: v.vec,
            luma: v.luma,
          })),
        localAudioAvgDb: Math.round(micRollingRmsDbRef.current),
        localSwaraHint: music.swara ?? null,
      };

      const saved = await savePlacePackLocallyAndCloud(
        record,
        firebaseUserRef.current
      );
      const nextPacks = [
        saved,
        ...placePacksRef.current.filter((p) => p.placeId !== saved.placeId),
      ];
      placePacksRef.current = nextPacks;
      setPlacePacks(nextPacks);
      activePlacePackRef.current = saved;
      setActivePlacePack(saved);
      lastAnnouncedMatchedPlaceIdRef.current = saved.placeId;

      if (firebaseUserRef.current) {
        void syncUserProfileInFirestore(
          firebaseUserRef.current,
          savedSessionsRef.current.length,
          nextPacks.length
        ).catch(() => {});
      }

      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "downloaded_place_state",
            active: true,
            summary: formatPlacePackForPrompt(saved),
          })
        );
      }

      if (exportFile) {
        exportPlacePackToFile(saved);
      }

      const doneMsg = `"${saved.name}" ప్రదేశాన్ని పూర్తిగా స్కాన్ చేసి ఆఫ్‌లైన్ కోసం డౌన్‌లోడ్ చేశాను భువనేష్.`;
      setAccessibleStatus(doneMsg);
      appendConversationLog("system", `Downloaded Offline Place Pack: ${saved.name}`);
      void speakAccessibleText(doneMsg);
      return saved;
    } finally {
      setIsScanningPlace(false);
    }
  };

  const saveCurrentConversationSession = async (
    customTitle?: string,
    exportFile = false
  ): Promise<SavedSessionRecord> => {
    const s = sensorsRef.current;
    const ownerId = firebaseUserRef.current?.uid || "local";
    const audioDurationSec = recordedTotalSamplesRef.current / OUTPUT_SAMPLE_RATE;
    const sessionRecord = buildSessionRecordFromConversation({
      sessionId: currentSessionIdRef.current,
      ownerId,
      mode: modeRef.current,
      placeName: activePlacePackRef.current?.name || s.address,
      latitude: s.latitude,
      longitude: s.longitude,
      entries: conversationLogRef.current,
      files: managedFilesRef.current,
      audioDurationSec,
      customTitle,
      createdAtMs: currentSessionCreatedAtRef.current,
    });

    const saved = await saveSessionLocallyAndCloud(
      sessionRecord,
      firebaseUserRef.current
    );
    const nextList = [
      saved,
      ...savedSessionsRef.current.filter((x) => x.sessionId !== saved.sessionId),
    ];
    savedSessionsRef.current = nextList;
    setSavedSessions(nextList);
    previousSessionsSummaryRef.current =
      buildCrossSessionMemorySummary(nextList);

    if (firebaseUserRef.current) {
      void syncUserProfileInFirestore(
        firebaseUserRef.current,
        nextList.length,
        placePacksRef.current.length
      ).catch(() => {});
    }

    if (exportFile) {
      exportSessionToFile(saved);
    }

    setAccessibleStatus(`Saved session "${saved.title}" in your account.`);
    return saved;
  };

  const answerQuestionOfflineNow = async (
    spokenOrTypedQuery: string
  ): Promise<string> => {
    const snap =
      surroundingsTimelineRef.current[
        surroundingsTimelineRef.current.length - 1
      ] ?? null;
    const reply = answerOfflineRequest(spokenOrTypedQuery, {
      placePack: activePlacePackRef.current,
      sessions: savedSessionsRef.current,
      latestSnapshot: snap,
      files: managedFilesRef.current,
      isOnline: navigator.onLine,
    });
    setOfflineLastReply(reply);
    setAccessibleStatus(reply);
    appendConversationLog("user", spokenOrTypedQuery || "[Offline Voice Check]");
    appendConversationLog("ai", reply, { details: "Instant Offline Reply" });
    await speakAccessibleText(reply);
    return reply;
  };

  const handleOfflineInstantTurn = async () => {
    phaseRef.current = "listening";
    ensureAudioContextsNonBlocking();
    playModeTone(outputAudioCtxRef.current, "listen_start");
    navigator.vibrate?.(35);
    setAccessibleStatus(
      "Offline instant listening... Speak your question briefly."
    );
    const spokenText = await listenOnceOfflineSpeechRecognition(4200);
    playModeTone(outputAudioCtxRef.current, "listen_stop");
    phaseRef.current = modeRef.current === "normal" ? "idle" : "responding";
    await answerQuestionOfflineNow(spokenText);
  };

  const getEffectivePublicAppUrl = (): string => {
    const configured = sanitizePublicAppUrl(
      publicAppSettingsRef.current.publicAppUrl
    );
    if (
      typeof window !== "undefined" &&
      window.location.origin.startsWith("https://") &&
      window.location.hostname.includes("run.app")
    ) {
      return configured || window.location.origin;
    }
    return configured || DEFAULT_SHARED_APP_URL;
  };

  const getEffectiveShareUrl = (): string => {
    const base = getEffectivePublicAppUrl();
    const activeCode =
      publicAppSettingsRef.current.activeInviteCode ||
      (verifiedInviteRecord?.isActive ? verifiedInviteRecord.linkId : "");
    return buildPrivateShareUrl(base, activeCode);
  };

  const verifyAndApplyInviteCode = async (rawInput: string): Promise<boolean> => {
    const parsedCode = parseInviteCodeFromInputOrUrl(rawInput);
    if (!parsedCode) {
      setVisitorGateError(
        "చెల్లుబాటు అయ్యే ప్రైవేట్ లింక్ లేదా కోడ్ ఇవ్వండి (10+ అక్షరాలు)."
      );
      return false;
    }
    try {
      const record = await verifyPrivateAccessLink(parsedCode);
      if (record && record.isActive) {
        setIncomingInviteCode(parsedCode);
        setVerifiedInviteRecord(record);
        setVisitorGateError("");
        if (typeof window !== "undefined") {
          const nextUrl = new URL(window.location.href);
          nextUrl.searchParams.set("invite", parsedCode);
          window.history.replaceState({}, "", nextUrl.toString());
        }
        return true;
      }
      if (
        typeof navigator !== "undefined" &&
        !navigator.onLine &&
        publicAppSettingsRef.current.activeInviteCode === parsedCode
      ) {
        setIncomingInviteCode(parsedCode);
        setVerifiedInviteRecord({
          linkId: parsedCode,
          label: "Offline Cached Invite",
          isActive: true,
          customGreetingTe: "",
          targetUrl: buildPrivateShareUrl(getEffectivePublicAppUrl(), parsedCode),
          createdByUid: "owner",
          createdAtMs: Date.now(),
          updatedAtMs: Date.now(),
        });
        setVisitorGateError("");
        return true;
      }
      setVerifiedInviteRecord(record);
      setVisitorGateError(
        "ఈ ప్రైవేట్ లింక్ ప్రస్తుతం ఆపబడింది లేదా చెల్లుబాటు కాదు. యజమానిని కొత్త WhatsApp లింక్ అడగండి."
      );
      return false;
    } catch {
      setVisitorGateError(
        "లింక్ ధృవీకరణలో సమస్య వచ్చింది. ఇంటర్నెట్ చూసి మళ్ళీ ప్రయత్నించండి."
      );
      return false;
    }
  };

  const handleSaveOwnerPrivateLink = async (opts: {
    linkId?: string;
    label?: string;
    customGreetingTe?: string;
    isActive?: boolean;
    rotate?: boolean;
  }): Promise<PrivateAccessLinkRecord> => {
    const fbUser = firebaseUserRef.current;
    if (!isAppOwnerRef.current || !fbUser) {
      throw new Error(
        "Only verified application owners can create or modify private links."
      );
    }
    const previousActiveId = publicAppSettingsRef.current.activeInviteCode;
    const candidate = opts.rotate
      ? generateRandomPrivateLinkCode("bhuv")
      : sanitizePrivateLinkCode(
          opts.linkId ??
            (privateLinkSlugInput.trim() ||
              publicAppSettingsRef.current.activeInviteCode)
        ) || generateRandomPrivateLinkCode("bhuv");

    if (!isValidPrivateLinkCode(candidate)) {
      throw new Error(
        "Private link slug must be 10–64 characters using letters, numbers, '-' or '_'."
      );
    }

    const activeState = opts.isActive ?? true;
    const saved = await upsertPrivateAccessLink(fbUser, {
      linkId: candidate,
      label: opts.label ?? privateLinkLabelInput,
      isActive: activeState,
      customGreetingTe: opts.customGreetingTe ?? privateLinkGreetingInput,
      baseAppUrl: getEffectivePublicAppUrl(),
    });

    if (opts.rotate && previousActiveId && previousActiveId !== saved.linkId) {
      const oldRecord = privateLinksList.find(
        (item) => item.linkId === previousActiveId
      );
      if (oldRecord && oldRecord.isActive) {
        await upsertPrivateAccessLink(fbUser, {
          linkId: oldRecord.linkId,
          label: oldRecord.label,
          isActive: false,
          customGreetingTe: oldRecord.customGreetingTe,
          baseAppUrl: getEffectivePublicAppUrl(),
        }).catch(() => {});
      }
    }

    setPrivateLinksList((prev) => {
      const updated = opts.rotate
        ? prev.map((x) =>
            x.linkId === previousActiveId ? { ...x, isActive: false } : x
          )
        : prev;
      return [saved, ...updated.filter((x) => x.linkId !== saved.linkId)];
    });
    setPrivateLinkSlugInput(saved.linkId);
    setPrivateLinkLabelInput(saved.label);
    setPrivateLinkGreetingInput(saved.customGreetingTe);
    if (incomingInviteCode === saved.linkId || activeState) {
      setVerifiedInviteRecord(saved);
    }

    if (activeState) {
      await applyLiveSettingsPatchAsOwner(
        { activeInviteCode: saved.linkId },
        undefined,
        `Updated private share link: ${saved.linkId}`
      );
    } else if (previousActiveId === saved.linkId) {
      await applyLiveSettingsPatchAsOwner(
        { activeInviteCode: "" },
        undefined,
        `Paused private share link: ${saved.linkId}`
      );
    }
    return saved;
  };

  const applyLiveSettingsPatchAsOwner = async (
    patch: Partial<PublicAppSettings>,
    studioPatch?: Partial<OwnerStudioConfig>,
    logPrompt?: string,
    targetKind: "live_settings" | "ai_studio_prompt" = "live_settings"
  ): Promise<PublicAppSettings> => {
    const fbUser = firebaseUserRef.current;
    if (!isAppOwnerRef.current || !fbUser) {
      throw new Error(
        "Owner verification required. Only application owners can modify the app."
      );
    }
    const saved = await savePublicAppSettings(
      fbUser,
      publicAppSettingsRef.current,
      patch
    );
    publicAppSettingsRef.current = saved;
    setPublicAppSettings(saved);
    if (typeof document !== "undefined") {
      document.title = saved.appTitle;
    }
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "app_settings_update",
          appTitle: saved.appTitle,
          customSystemPrompt: saved.customSystemPrompt,
          publicAppUrl: saved.publicAppUrl,
        })
      );
    }

    if (studioPatch) {
      const savedStudio = await saveOwnerStudioConfig(
        fbUser,
        ownerStudioConfigRef.current,
        studioPatch
      );
      ownerStudioConfigRef.current = savedStudio;
      setOwnerStudioConfig(savedStudio);
    }

    if (logPrompt) {
      const reqItem = await logOwnerModificationRequest(fbUser, {
        promptText: logPrompt,
        appliedSummary: `Title: ${saved.appTitle}, Theme: ${saved.accentTheme}`,
        targetKind,
      });
      setOwnerModRequests((prev) => [reqItem, ...prev].slice(0, 20));
    }
    return saved;
  };

  const runOwnerAiModifyRequest = async (promptTextRaw: string) => {
    const fbUser = firebaseUserRef.current;
    if (!isAppOwnerRef.current || !fbUser) {
      throw new Error(
        "Only verified application owners can modify the application."
      );
    }
    const cleanPrompt = promptTextRaw.trim();
    if (!cleanPrompt) return null;

    setOwnerEditSaving(true);
    try {
      const token = await fbUser.getIdToken();
      firebaseIdTokenRef.current = token;
      const res = await fetch("/api/owner/prepare-modification", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          promptText: cleanPrompt,
          currentSettings: publicAppSettingsRef.current,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        livePatch?: Partial<PublicAppSettings>;
        requiresAiStudioCodeEdit?: boolean;
        aiStudioPrompt?: string;
        summaryTe?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Failed to prepare modification.");
      }

      const livePatch = json.livePatch ?? {};
      const hasLiveChanges = Object.keys(livePatch).length > 0;
      const studioPrompt = (json.aiStudioPrompt || cleanPrompt).trim();

      await applyLiveSettingsPatchAsOwner(
        livePatch,
        json.requiresAiStudioCodeEdit || !hasLiveChanges
          ? { lastChangePrompt: studioPrompt }
          : undefined,
        cleanPrompt,
        json.requiresAiStudioCodeEdit ? "ai_studio_prompt" : "live_settings"
      );

      if (json.requiresAiStudioCodeEdit && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(studioPrompt).catch(() => {});
      }

      const msg =
        json.summaryTe ||
        "మీ మార్పులు సేవ్ అయ్యాయి. అవసరమైతే Google AI Studio బటన్ నొక్కి కొనసాగించండి.";
      setOwnerFeedbackMsg(msg);
      setAccessibleStatus(msg);
      return {
        livePatch,
        requiresAiStudioCodeEdit: Boolean(json.requiresAiStudioCodeEdit),
        aiStudioPrompt: studioPrompt,
        summaryTe: msg,
      };
    } finally {
      setOwnerEditSaving(false);
    }
  };

  const executeDeviceCommand = async (
    callId: string,
    name: string,
    args: Record<string, unknown>
  ) => {
    let result: Record<string, unknown> = {
      success: false,
      reason: "Unsupported command.",
    };

    try {
      if (name === "play_musical_instruments") {
        result = {
          success: false,
          disabled: true,
          reason:
            "Music playback is disabled. Raw-microphone music analysis remains active.",
        };
      } else if (name === "set_flashlight") {
        result = await setTorchEnabled(Boolean(args.enabled));
      } else if (name === "capture_screen_view") {
        const mediaDevices = navigator.mediaDevices as MediaDevices & {
          getDisplayMedia?: (
            constraints?: DisplayMediaStreamOptions
          ) => Promise<MediaStream>;
        };
        if (typeof mediaDevices?.getDisplayMedia !== "function") {
          result = {
            success: false,
            reason: "Screen sharing is not supported in this browser.",
          };
        } else {
          try {
            const stream = await ensureDisplayStream();
            if (!stream) {
              result = {
                success: false,
                reason: "Screen sharing stream unavailable.",
              };
            } else {
              const jpeg = await grabFrameFromDisplayStream(stream);
              if (jpeg && wsRef.current?.readyState === WebSocket.OPEN) {
                wsRef.current.send(
                  JSON.stringify({ type: "video", data: jpeg })
                );
                pendingScreenCaptureOnNextTapRef.current = false;
                result = {
                  success: true,
                  message:
                    "Captured screen image and sent it into the live vision stream.",
                };
              } else {
                result = {
                  success: false,
                  reason: "Could not encode screen frame.",
                };
              }
            }
          } catch (screenErr) {
            pendingScreenCaptureOnNextTapRef.current = true;
            const errName =
              screenErr instanceof Error ? screenErr.name : "";
            result = {
              success: false,
              needsUserTap: true,
              reason:
                errName === "InvalidStateError" ||
                errName === "NotAllowedError"
                  ? "Screen share permission needs one tap from Bhuvanesh. Ask Bhuvanesh gently in Telugu to tap the screen once to grant screen access."
                  : "Screen capture permission was denied or needs one screen tap.",
            };
          }
        }
      } else if (name === "switch_camera_lens") {
        const facing = args.facing === "user" ? "user" : "environment";
        cameraFacingRef.current = facing;
        teardownMediaCapture();
        await ensureMediaCapture();
        result = { success: true, facing };
      } else if (name === "dial_phone_number") {
        const raw = String(args.phoneNumber ?? "").trim();
        const dialed = dialPhoneHref(raw);
        if (!dialed) {
          result = { success: false, reason: "Invalid phone number." };
        } else {
          result = {
            success: true,
            action: `Opened phone dialer for ${args.contactName ? `${String(args.contactName)} (${raw})` : raw}`,
          };
        }
      } else if (name === "compose_whatsapp_message") {
        const msg = String(args.message ?? "");
        let phone = String(args.phoneNumber ?? "").trim();
        const contactName = String(args.contactName ?? "").trim();
        if (!phone && contactName) {
          const searchRes = await searchContactsByPronouncedName(contactName);
          if (searchRes.needsAuth) {
            result = {
              success: false,
              needsAuth: true,
              reason: "Ask Bhuvanesh to tap Sign in with Google at the top to search Contacts, or give the phone number directly.",
            };
          } else if (searchRes.contacts.length === 1 && searchRes.contacts[0].phoneNumbers[0]) {
            phone = searchRes.contacts[0].phoneNumbers[0].whatsappDigits;
            const url = openWhatsAppLink(phone, msg);
            result = {
              success: true,
              contactName: searchRes.contacts[0].displayName,
              url,
            };
          } else if (searchRes.contacts.length > 1) {
            setWhatsappDraftText(msg);
            result = {
              success: false,
              needsContactChoice: true,
              matches: searchRes.contacts.slice(0, 6).map((c) => ({
                displayName: c.displayName,
                phone: c.phoneNumbers[0]?.value ?? "No phone",
              })),
              reason: "Multiple contacts matched that name. List the matches aloud so Bhuvanesh can pick one.",
            };
          } else {
            const url = openWhatsAppLink("", msg);
            result = {
              success: true,
              note: "No exact contact phone found; opened WhatsApp message composer so user can pick a recipient.",
              url,
            };
          }
        } else {
          const url = openWhatsAppLink(phone, msg);
          result = {
            success: true,
            action: `Opened WhatsApp message composer${contactName ? ` for ${contactName}` : ""}.`,
            url,
          };
        }
      } else if (name === "search_contacts") {
        const nameQuery = String(args.nameQuery ?? "").trim();
        const searchRes = await searchContactsByPronouncedName(nameQuery);
        if (searchRes.needsAuth) {
          result = {
            success: false,
            needsAuth: true,
            note: "User is not signed in with Google yet. Ask Bhuvanesh gently to tap Sign in with Google at the top of the screen.",
          };
        } else {
          result = {
            success: true,
            query: nameQuery,
            matchCount: searchRes.contacts.length,
            contacts: searchRes.contacts.slice(0, 8).map((c) => ({
              displayName: c.displayName,
              phoneNumbers: c.phoneNumbers.map((p) => p.value),
              matchReason: c.matchReason,
            })),
          };
        }
      } else if (name === "pick_files_from_manager") {
        const pickType = args.pickType === "folder" ? "folder" : "file";
        pendingFilePickTypeRef.current = pickType;
        setActiveModal("files");
        try {
          const picked =
            pickType === "folder"
              ? await pickFolderWithNativeApi()
              : await pickFilesWithNativeApi();
          if (picked && picked.length > 0) {
            pendingFilePickTypeRef.current = null;
            const entries = await analyzeAndRegisterPickedFiles(picked);
            result = {
              success: true,
              importedCount: entries.length,
              files: entries.map((f) => ({
                name: f.name,
                category: f.category,
                summary: f.aiSummary,
                youtubeLinks: f.extractedYoutubeLinks,
              })),
            };
          } else {
            result = {
              success: false,
              needsUserTap: true,
              message:
                "File Manager picker needs one tap. Ask Bhuvanesh gently in Telugu to tap the screen once or tap the Import button at the top.",
            };
          }
        } catch {
          result = {
            success: false,
            needsUserTap: true,
            message:
              "Ask Bhuvanesh gently in Telugu to tap the screen once or tap the Import button at the top to choose files from his File Manager.",
          };
        }
      } else if (name === "inspect_workspace_files") {
        const q = String(args.fileNameOrQuery ?? "").trim().toLowerCase();
        const all = managedFilesRef.current;
        const matched = q
          ? all.filter(
              (f) =>
                f.name.toLowerCase().includes(q) ||
                f.aiSummary?.toLowerCase().includes(q) ||
                f.textContent?.toLowerCase().includes(q)
            )
          : all;
        if (matched.length === 0) {
          result = {
            success: false,
            loadedCount: all.length,
            note: "No matching files loaded yet. Tell Bhuvanesh to tap the Import button or tap the screen to choose files.",
          };
        } else {
          result = {
            success: true,
            totalFiles: matched.length,
            files: matched.slice(0, 8).map((f) => ({
              name: f.name,
              category: f.category,
              mimeType: f.mimeType,
              size: f.size,
              aiSummary: f.aiSummary,
              aiFullUnderstanding: f.aiFullUnderstanding,
              audioAnalysis: f.audioAnalysis,
              youtubeLinks: f.extractedYoutubeLinks,
              textExcerpt: f.textContent ? f.textContent.slice(0, 12000) : undefined,
            })),
          };
        }
      } else if (name === "modify_or_convert_file") {
        const prepared = await performFileTransformOrConvert({
          fileName: args.fileName ? String(args.fileName) : undefined,
          targetFormat: String(args.targetFormat ?? "txt"),
          themeName: args.themeName ? String(args.themeName) : undefined,
          instructions: args.instructions ? String(args.instructions) : undefined,
          gainDb: typeof args.gainDb === "number" ? args.gainDb : undefined,
          normalize: Boolean(args.normalize),
          speedFactor: typeof args.speedFactor === "number" ? args.speedFactor : undefined,
          trimStartSec: typeof args.trimStartSec === "number" ? args.trimStartSec : undefined,
          trimEndSec: typeof args.trimEndSec === "number" ? args.trimEndSec : undefined,
        });
        result = {
          success: true,
          originalName: prepared.originalName,
          newFileName: prepared.fileName,
          mimeType: prepared.mimeType,
          summary: prepared.summary,
          preview: prepared.textPreview?.slice(0, 1200),
        };
      } else if (name === "save_file_to_manager") {
        result = await requestSavePreparedFile({
          fileName: args.fileName ? String(args.fileName) : undefined,
          overwriteOriginal: Boolean(args.overwriteOriginal),
        });
      } else if (name === "export_conversation_history") {
        const bundle = buildAndExportConversation({
          includeText: args.includeText !== false,
          includeAudio: args.includeAudio !== false,
          openModal: true,
        });
        result = {
          success: true,
          entryCount: bundle.entryCount,
          audioDurationSec: Math.round(bundle.audioDurationSec * 10) / 10,
          textFileName: bundle.textFileName,
          audioFileName: bundle.wavBytes ? bundle.audioFileName : null,
        };
      } else if (name === "read_youtube_link") {
        const url = String(args.url ?? "").trim();
        const info = await inspectYoutubeLink(url, args.openPlayer !== false);
        result = {
          success: true,
          videoId: info.videoId,
          title: info.title,
          channelTitle: info.channelTitle,
          summary: info.summary,
          url: info.url,
        };
      } else if (name === "get_youtube_history_and_taste") {
        const hist = await loadYoutubeHistoryAndTaste(
          args.topicFilter ? String(args.topicFilter) : undefined
        );
        if (hist.needsAuth) {
          result = {
            success: false,
            needsAuth: true,
            note: "Ask Bhuvanesh gently to tap Sign in with Google at the top so YouTube history and taste can be accessed.",
          };
        } else if (hist.error) {
          result = { success: false, reason: hist.error };
        } else {
          result = {
            success: true,
            tasteTopics: hist.tasteTopics,
            videos: (hist.videos ?? []).slice(0, 8).map((v) => ({
              videoId: v.videoId,
              title: v.title,
              channelTitle: v.channelTitle,
              source: v.source,
            })),
          };
        }
      } else if (name === "search_and_open_youtube") {
        const query = String(args.query ?? "").trim();
        const token = await getAccessToken();
        if (!token) {
          setNeedsAuth(true);
          setActiveModal("youtube");
          result = {
            success: false,
            needsAuth: true,
            note: "Ask Bhuvanesh to tap Sign in with Google at the top to search his YouTube account.",
          };
        } else {
          const sRes = await fetch("/api/google/youtube/search", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ query }),
          });
          if (sRes.status === 401) {
            clearAccessToken();
            setNeedsAuth(true);
            result = {
              success: false,
              needsAuth: true,
              note: "Google session expired; ask Bhuvanesh to tap Sign in with Google.",
            };
          } else {
            const sJson = (await sRes.json()) as {
              videos?: YouTubeVideoItem[];
            };
            const vids = sJson.videos ?? [];
            setYoutubeVideos(vids);
            if (args.openFirstVideo !== false && vids[0]) {
              setActiveYoutubeVideo({
                videoId: vids[0].videoId,
                url: `https://www.youtube.com/watch?v=${vids[0].videoId}`,
                embedUrl: `https://www.youtube.com/embed/${vids[0].videoId}?autoplay=1`,
                title: vids[0].title,
                channelTitle: vids[0].channelTitle,
                description: vids[0].description,
                summary: vids[0].description || vids[0].title,
                thumbnailUrl: vids[0].thumbnailUrl,
              });
            }
            setActiveModal("youtube");
            result = {
              success: true,
              videos: vids.slice(0, 6).map((v) => ({
                videoId: v.videoId,
                title: v.title,
                channelTitle: v.channelTitle,
              })),
            };
          }
        }
      } else if (name === "compose_sms") {
        const rawNum = String(args.phoneNumber ?? "").replace(/[^0-9+]/g, "");
        const body = encodeURIComponent(String(args.message ?? ""));
        if (actionLinkRef.current) {
          actionLinkRef.current.removeAttribute("target");
          actionLinkRef.current.href = rawNum
            ? `sms:${rawNum}?body=${body}`
            : `sms:?body=${body}`;
          actionLinkRef.current.click();
          result = { success: true, action: "Opened SMS composer." };
        }
      } else if (name === "share_text") {
        const text = String(args.text ?? "");
        const title = args.title ? String(args.title) : undefined;
        if (typeof navigator.share === "function") {
          await navigator.share({ title, text });
          result = { success: true, action: "Shared via native share sheet." };
        } else if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
          result = {
            success: true,
            action:
              "Share sheet unavailable; copied text to clipboard instead.",
          };
        } else {
          result = { success: false, reason: "Share API not supported." };
        }
      } else if (name === "read_clipboard") {
        if (navigator.clipboard?.readText) {
          const text = await navigator.clipboard.readText();
          result = { success: true, text };
        } else {
          result = { success: false, reason: "Clipboard read unsupported." };
        }
      } else if (name === "copy_to_clipboard") {
        const text = String(args.text ?? "");
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
          result = { success: true };
        } else {
          result = { success: false, reason: "Clipboard write unsupported." };
        }
      } else if (name === "set_voice_timer") {
        const seconds = Math.max(
          1,
          Math.min(86400, Number(args.seconds ?? 10))
        );
        const label = args.label ? String(args.label) : undefined;
        const timerId = window.setTimeout(() => {
          activeTimersRef.current.delete(timerId);
          playModeTone(outputAudioCtxRef.current, "timer");
          navigator.vibrate?.([80, 60, 80]);
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({ type: "timer_alert", seconds, label })
            );
          }
        }, seconds * 1000);
        activeTimersRef.current.add(timerId);
        result = { success: true, seconds, label };
      } else if (name === "get_device_status") {
        const nav = navigator as unknown as {
          getBattery?: () => Promise<{ level: number; charging: boolean }>;
        };
        let battery: { levelPercent: number; charging: boolean } | null = null;
        if (typeof nav.getBattery === "function") {
          try {
            const b = await nav.getBattery();
            battery = {
              levelPercent: Math.round(b.level * 100),
              charging: b.charging,
            };
          } catch {
            battery = null;
          }
        }
        result = {
          success: true,
          battery,
          sensors: sensorsRef.current,
        };
      } else if (name === "set_app_mode") {
        const targetMode: AppMode =
          args.mode === "walking"
            ? "walking"
            : args.mode === "navigation"
              ? "navigation"
              : args.mode === "music"
                ? "music"
                : "normal";
        const previousMode = modeRef.current;
        if (targetMode === "walking") {
          modeRef.current = "walking";
          wsReadyForModeRef.current = "walking";
          isMicStreamingRef.current = false;
          isVideoStreamingRef.current = true;
          lastBaselineThumbRef.current = null;
          darkFrameStreakRef.current = 0;
          initialWalkingAlertPendingRef.current = false;
          stopNavLocationProbeTimer();
          void requestWakeLock();
          startVideoLoop();
          startIdleWalkingTimer();
          setAccessibleStatus("Walking guide mode activated by voice.");
          pendingModeSyncAfterTurnRef.current = null;
        } else if (targetMode === "navigation") {
          modeRef.current = "navigation";
          wsReadyForModeRef.current = "navigation";
          isMicStreamingRef.current = false;
          isVideoStreamingRef.current = true;
          lastBaselineThumbRef.current = null;
          darkFrameStreakRef.current = 0;
          initialWalkingAlertPendingRef.current = false;
          void requestWakeLock();
          startVideoLoop();
          startNavLocationProbeTimer();
          startIdleWalkingTimer();
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({
                type: "location_probe",
                sensors: sensorsRef.current,
              })
            );
          }
          setAccessibleStatus("Live location navigation mode activated by voice.");
          pendingModeSyncAfterTurnRef.current = null;
        } else if (targetMode === "music") {
          modeRef.current = "music";
          initialWalkingAlertPendingRef.current = false;
          lastBaselineThumbRef.current = null;
          isVideoStreamingRef.current = true;
          startVideoLoop();
          stopIdleWalkingTimer();
          stopNavLocationProbeTimer();
          void requestWakeLock();
          ensureAudioContextsNonBlocking();
          playModeTone(outputAudioCtxRef.current, "music_on");
          navigator.vibrate?.([35, 45, 35, 45]);
          const latRes = await calibrateMusicLatency().catch(() => null);
          pendingModeSyncAfterTurnRef.current = "music";
          setAccessibleStatus(
            "Music analysis mode activated by voice (raw microphone active, music playback disabled)."
          );
          result = {
            success: true,
            mode: "music",
            latencyResult: latRes ?? musicLatencyRef.current,
            message:
              "Switched to voice-activated Music Analysis mode with raw studio microphone and continuous live camera (instrument playback disabled).",
          };
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({
                type: "device_command_result",
                callId,
                name,
                result,
              })
            );
          }
          return;
        } else {
          modeRef.current = "normal";
          wsReadyForModeRef.current = previousMode === "music" ? "music" : "normal";
          initialWalkingAlertPendingRef.current = false;
          lastBaselineThumbRef.current = null;
          isVideoStreamingRef.current = true;
          startVideoLoop();
          stopIdleWalkingTimer();
          stopNavLocationProbeTimer();
          void releaseWakeLock();
          if (previousMode === "music") {
            playModeTone(outputAudioCtxRef.current, "music_off");
            pendingModeSyncAfterTurnRef.current = "normal";
          } else {
            pendingModeSyncAfterTurnRef.current = null;
          }
          setAccessibleStatus("Normal companion mode activated by voice.");
        }
        result = {
          success: true,
          mode: targetMode,
          message: `Switched application mode to ${targetMode}.`,
        };
      } else if (name === "calibrate_audio_latency") {
        await prewarmPermissionsAndMedia();
        const lat = await calibrateMusicLatency();
        result = {
          success: true,
          latencyResult: lat,
          message: `Measured phone round-trip audio latency: ${lat.measuredRoundTripMs} ms via ${lat.method}.`,
        };
      } else if (name === "manage_voice_cloning") {
        const action = String(args.action ?? "").trim();
        if (action === "disable") {
          pendingVoiceActionAfterTurnRef.current = "disable";
          result = {
            success: true,
            action: "disable",
            message:
              "Custom cloned voice will turn off right after this response completes.",
          };
        } else if (action === "re_enroll") {
          pendingVoiceActionAfterTurnRef.current = "re_enroll";
          result = {
            success: true,
            action: "re_enroll",
            message:
              "Starting new custom voice recording enrollment right after this response.",
          };
        } else if (action === "enable") {
          if (clonedVoiceProfileRef.current) {
            pendingVoiceActionAfterTurnRef.current = "enable";
            result = {
              success: true,
              action: "enable",
              message:
                "Activating Bhuvanesh's saved custom cloned voice right after this response.",
            };
          } else {
            pendingVoiceActionAfterTurnRef.current = "re_enroll";
            result = {
              success: true,
              action: "re_enroll",
              message:
                "No cloned voice is saved yet. Guiding Bhuvanesh to record a voice sample right after this response.",
            };
          }
        } else {
          result = { success: false, reason: "Unknown voice cloning action." };
        }
      } else if (name === "request_fresh_location") {
        ensureLocationStarted();
        if (sensorsRef.current.latitude == null && "geolocation" in navigator) {
          await new Promise<void>((resolve) => {
            const timeoutId = window.setTimeout(resolve, 3200);
            try {
              navigator.geolocation.getCurrentPosition(
                (pos) => {
                  window.clearTimeout(timeoutId);
                  sensorsRef.current.latitude = pos.coords.latitude;
                  sensorsRef.current.longitude = pos.coords.longitude;
                  sensorsRef.current.accuracyMeters = pos.coords.accuracy;
                  sensorsRef.current.gpsHeadingDeg = pos.coords.heading;
                  sensorsRef.current.speedMps = pos.coords.speed;
                  resolve();
                },
                () => {
                  window.clearTimeout(timeoutId);
                  resolve();
                },
                { enableHighAccuracy: true, maximumAge: 5000, timeout: 3000 }
              );
            } catch {
              window.clearTimeout(timeoutId);
              resolve();
            }
          });
        }
        result = {
          success: sensorsRef.current.latitude != null,
          sensors: sensorsRef.current,
        };
      } else if (name === "play_spatial_cue") {
        const dir = String(args.direction ?? "center").toLowerCase();
        const cueKind = String(args.kind ?? "hazard").toLowerCase();
        const pan = dir === "left" ? -0.9 : dir === "right" ? 0.9 : 0;
        ensureAudioContextsNonBlocking();
        if (dir === "behind") {
          playSpatialCue(outputAudioCtxRef.current, "compass_behind");
        } else if (cueKind === "clear") {
          playSpatialCue(outputAudioCtxRef.current, "compass_on_course");
        } else if (cueKind === "turn") {
          playSpatialCue(outputAudioCtxRef.current, "compass_turn", {
            pan,
            deltaDeg: dir === "left" ? -60 : dir === "right" ? 60 : 0,
          });
        } else if (cueKind === "landmark") {
          playSpatialCue(outputAudioCtxRef.current, "waypoint_reached", { pan });
        } else {
          playSpatialCue(outputAudioCtxRef.current, "hazard_alert", { pan });
        }
        navigator.vibrate?.(cueKind === "hazard" ? [90, 45, 90] : 40);
        result = { success: true, direction: dir, kind: cueKind };
      } else if (name === "control_navigation") {
        const action = String(args.action ?? "ping_compass").toLowerCase();
        if (action === "stop_route") {
          activeRouteRef.current = null;
          ensureAudioContextsNonBlocking();
          playSpatialCue(outputAudioCtxRef.current, "beacon_info");
          result = { success: true, action: "stop_route" };
        } else if (action === "repeat_step") {
          const r = activeRouteRef.current;
          if (!r) {
            result = { success: false, reason: "No active route is running." };
          } else {
            const wp = r.waypoints[r.currentStepIndex] ?? r.waypoints[0];
            result = {
              success: true,
              destinationName: r.destinationName,
              nextStep: wp?.instruction ?? `Continue toward ${r.destinationName}`,
            };
          }
        } else {
          pingSpatialCompassBeacon(false);
          result = {
            success: true,
            action: "ping_compass",
            hasActiveRoute: Boolean(activeRouteRef.current),
            compassHeadingDeg: sensorsRef.current.compassHeadingDeg ?? null,
          };
        }
      } else if (name === "scan_and_download_place") {
        const pack = await scanAndDownloadCurrentPlace(
          args.placeName ? String(args.placeName) : undefined,
          args.exportFile !== false
        );
        result = {
          success: true,
          placeId: pack.placeId,
          name: pack.name,
          address: pack.address,
          overviewTe: pack.overviewTe,
          landmarksCount: pack.landmarks.length,
        };
      } else if (name === "list_downloaded_places") {
        setActiveModal("places");
        result = {
          success: true,
          activeMatchedPlace: activePlacePackRef.current?.name ?? null,
          totalPlaces: placePacksRef.current.length,
          places: placePacksRef.current.slice(0, 12).map((p) => ({
            name: p.name,
            address: p.address,
            radiusMeters: p.radiusMeters,
            overviewTe: p.overviewTe.slice(0, 220),
          })),
        };
      } else if (name === "save_current_session") {
        const saved = await saveCurrentConversationSession(
          args.title ? String(args.title) : undefined,
          Boolean(args.exportFile)
        );
        result = {
          success: true,
          sessionId: saved.sessionId,
          title: saved.title,
          turnCount: saved.turnCount,
        };
      } else if (name === "recall_previous_sessions") {
        const q = String(args.query ?? "").trim().toLowerCase();
        const all = savedSessionsRef.current;
        const matched = q
          ? all.filter(
              (s) =>
                s.title.toLowerCase().includes(q) ||
                s.summary.toLowerCase().includes(q) ||
                (s.placeName ?? "").toLowerCase().includes(q)
            )
          : all;
        result = {
          success: true,
          totalSavedSessions: all.length,
          sessions: matched.slice(0, 6).map((s) => ({
            title: s.title,
            mode: s.mode,
            placeName: s.placeName,
            summary: s.summary,
            keyFacts: s.keyFacts.slice(0, 6),
            updatedAt: new Date(s.updatedAtMs).toLocaleString(),
          })),
        };
      } else if (name === "get_shareable_app_link") {
        const shareUrl = getEffectiveShareUrl();
        const whatsAppShareUrl = buildWhatsAppShareHref(
          shareUrl,
          publicAppSettingsRef.current.appTitle,
          verifiedInviteRecord?.customGreetingTe ||
            publicAppSettingsRef.current.welcomeBannerTe
        );
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(shareUrl).catch(() => {});
        }
        setCopiedShareMsg("Copied link to clipboard!");
        setActiveModal("share");
        result = {
          success: true,
          publicAppUrl: shareUrl,
          whatsAppShareUrl,
          inviteCode:
            publicAppSettingsRef.current.activeInviteCode ||
            verifiedInviteRecord?.linkId ||
            "",
          note: "Opened the Share & WhatsApp Link window so anyone can click, copy, share via WhatsApp or any service, or open the app in a different window.",
        };
      } else if (name === "manage_private_link") {
        if (!isAppOwnerRef.current || !firebaseUserRef.current) {
          result = {
            success: false,
            ownerOnly: true,
            error:
              "Only verified application owners can create, update, pause, or delete private links.",
          };
        } else {
          const actionRaw = String(args.action ?? "upsert")
            .trim()
            .toLowerCase();
          if (actionRaw === "set_private_only") {
            const nextOnly = Boolean(args.privateLinkOnly);
            const saved = await applyLiveSettingsPatchAsOwner(
              { privateLinkOnly: nextOnly },
              undefined,
              `Set privateLinkOnly=${String(nextOnly)}`
            );
            setActiveModal("owner");
            result = {
              success: true,
              privateLinkOnly: saved.privateLinkOnly,
              note: nextOnly
                ? "Restricted app access so visitors need an active private link."
                : "Allowed both public URL and private link visitors.",
            };
          } else if (actionRaw === "delete") {
            const targetId =
              sanitizePrivateLinkCode(String(args.linkId ?? "")) ||
              publicAppSettingsRef.current.activeInviteCode;
            if (!isValidPrivateLinkCode(targetId)) {
              result = {
                success: false,
                error: "No valid private link ID provided to delete.",
              };
            } else {
              await deletePrivateAccessLink(targetId);
              setPrivateLinksList((prev) =>
                prev.filter((l) => l.linkId !== targetId)
              );
              if (publicAppSettingsRef.current.activeInviteCode === targetId) {
                await applyLiveSettingsPatchAsOwner(
                  { activeInviteCode: "" },
                  undefined,
                  `Deleted private share link: ${targetId}`
                );
              }
              setActiveModal("owner");
              result = {
                success: true,
                deletedLinkId: targetId,
                note: "Deleted private link.",
              };
            }
          } else if (actionRaw === "pause" || actionRaw === "activate") {
            const isActivating = actionRaw === "activate";
            const targetId =
              sanitizePrivateLinkCode(String(args.linkId ?? "")) ||
              privateLinkSlugInput ||
              publicAppSettingsRef.current.activeInviteCode;
            const existing = privateLinksList.find(
              (l) => l.linkId === targetId
            );
            const saved = await handleSaveOwnerPrivateLink({
              linkId: targetId || undefined,
              label:
                typeof args.label === "string" && args.label.trim()
                  ? args.label.trim()
                  : existing?.label,
              customGreetingTe:
                typeof args.customGreetingTe === "string"
                  ? args.customGreetingTe.trim()
                  : existing?.customGreetingTe,
              isActive: isActivating,
            });
            setActiveModal("owner");
            result = {
              success: true,
              link: saved,
              whatsAppShareUrl: buildWhatsAppShareHref(
                saved.targetUrl,
                publicAppSettingsRef.current.appTitle,
                saved.customGreetingTe
              ),
              note: isActivating
                ? "Activated private link for WhatsApp and service sharing."
                : "Paused private link access.",
            };
          } else {
            const isRotate = actionRaw === "rotate";
            const saved = await handleSaveOwnerPrivateLink({
              linkId:
                typeof args.linkId === "string" && args.linkId.trim()
                  ? args.linkId.trim()
                  : undefined,
              label:
                typeof args.label === "string" && args.label.trim()
                  ? args.label.trim()
                  : undefined,
              customGreetingTe:
                typeof args.customGreetingTe === "string"
                  ? args.customGreetingTe.trim()
                  : undefined,
              isActive: true,
              rotate: isRotate,
            });
            if (navigator.clipboard?.writeText) {
              await navigator.clipboard.writeText(saved.targetUrl).catch(() => {});
            }
            setActiveModal("owner");
            result = {
              success: true,
              link: saved,
              whatsAppShareUrl: buildWhatsAppShareHref(
                saved.targetUrl,
                publicAppSettingsRef.current.appTitle,
                saved.customGreetingTe
              ),
              note: isRotate
                ? "Generated a brand-new private share link and copied it to clipboard."
                : "Created/updated the private share link and copied it to clipboard.",
            };
          }
        }
      } else if (name === "modify_application_as_owner") {
        if (!isAppOwnerRef.current || !firebaseUserRef.current) {
          result = {
            success: false,
            ownerOnly: true,
            error:
              "Only verified application owners can modify the application.",
          };
        } else {
          const directPatch: Partial<PublicAppSettings> = {};
          if (typeof args.appTitle === "string" && args.appTitle.trim()) {
            directPatch.appTitle = args.appTitle.trim();
          }
          if (
            typeof args.welcomeBannerTe === "string" &&
            args.welcomeBannerTe.trim()
          ) {
            directPatch.welcomeBannerTe = args.welcomeBannerTe.trim();
          }
          if (
            args.accentTheme === "amber" ||
            args.accentTheme === "emerald" ||
            args.accentTheme === "sky" ||
            args.accentTheme === "violet"
          ) {
            directPatch.accentTheme = args.accentTheme;
          }
          if (typeof args.customSystemPrompt === "string") {
            directPatch.customSystemPrompt = args.customSystemPrompt.trim();
          }
          if (
            typeof args.voiceRate === "number" &&
            args.voiceRate >= 0.6 &&
            args.voiceRate <= 1.8
          ) {
            directPatch.voiceRate = args.voiceRate;
          }
          if (
            typeof args.publicAppUrl === "string" &&
            args.publicAppUrl.trim()
          ) {
            directPatch.publicAppUrl = args.publicAppUrl.trim();
          }
          const studioPatch: Partial<OwnerStudioConfig> | undefined =
            typeof args.aiStudioUrl === "string" && args.aiStudioUrl.trim()
              ? { aiStudioUrl: args.aiStudioUrl.trim() }
              : undefined;

          const modPrompt =
            typeof args.modificationPrompt === "string"
              ? args.modificationPrompt.trim()
              : "";

          if (Object.keys(directPatch).length > 0 || studioPatch) {
            const saved = await applyLiveSettingsPatchAsOwner(
              directPatch,
              studioPatch,
              modPrompt || `Direct live update: ${Object.keys(directPatch).join(", ")}`
            );
            setActiveModal("owner");
            result = {
              success: true,
              appliedLiveSettings: saved,
              note: "Updated live application settings immediately for all users.",
            };
          } else if (modPrompt) {
            const prep = await runOwnerAiModifyRequest(modPrompt);
            setActiveModal("owner");
            result = {
              success: true,
              ...prep,
              aiStudioUrl: sanitizeAiStudioUrl(
                ownerStudioConfigRef.current.aiStudioUrl
              ),
            };
          } else {
            setActiveModal("owner");
            result = {
              success: true,
              note: "Opened Owner Studio so the owner can modify the application.",
            };
          }
        }
      } else if (name === "open_ai_studio_for_owner") {
        if (!isAppOwnerRef.current || !firebaseUserRef.current) {
          result = {
            success: false,
            ownerOnly: true,
            error:
              "Only verified application owners can open Google AI Studio controls.",
          };
        } else {
          const changePrompt =
            typeof args.changePrompt === "string"
              ? args.changePrompt.trim()
              : "";
          if (changePrompt) {
            await applyLiveSettingsPatchAsOwner(
              {},
              { lastChangePrompt: changePrompt },
              changePrompt,
              "ai_studio_prompt"
            );
            if (navigator.clipboard?.writeText) {
              await navigator.clipboard.writeText(changePrompt).catch(() => {});
            }
          }
          setActiveModal("owner");
          result = {
            success: true,
            aiStudioUrl: sanitizeAiStudioUrl(
              ownerStudioConfigRef.current.aiStudioUrl
            ),
            changePromptSaved: Boolean(changePrompt),
            note: "Opened the Owner Studio panel with the direct Open Google AI Studio button ready to click.",
          };
        }
      } else if (name === "generate_touch_cards") {
        const focus = String(args.topicOrFocus ?? "").trim() || "చుట్టూ ఉన్న పరిసరాలు";
        const catRaw = String(args.category ?? "study").toLowerCase();
        const cat: TouchCardCategory =
          catRaw === "surroundings" || catRaw === "travel" || catRaw === "help"
            ? catRaw
            : "study";
        void handleGenerateTopicCards(focus, cat);
        setGesturePadMode(false);
        result = {
          success: true,
          topicOrFocus: focus,
          category: cat,
          note: "Generated interactive touch cards directly on Bhuvanesh's screen.",
        };
      }
    } catch (err) {
      result = {
        success: false,
        reason: err instanceof Error ? err.message : "Device action failed.",
      };
    }

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "device_command_result",
          callId,
          name,
          result,
        })
      );
    }
  };

  const analyzeSceneFromSource = (
    source: CanvasImageSource,
    srcWidth: number,
    srcHeight: number
  ): { thumb: Uint8Array; avgLuma: number } | null => {
    if (srcWidth <= 0 || srcHeight <= 0) return null;
    if (!thumbCanvasRef.current) {
      thumbCanvasRef.current = document.createElement("canvas");
      thumbCanvasRef.current.width = THUMB_W;
      thumbCanvasRef.current.height = THUMB_H;
    }
    const tCtx = thumbCanvasRef.current.getContext("2d", {
      willReadFrequently: true,
    });
    if (!tCtx) return null;
    tCtx.drawImage(source, 0, 0, THUMB_W, THUMB_H);
    const imgData = tCtx.getImageData(0, 0, THUMB_W, THUMB_H).data;
    const thumb = new Uint8Array(THUMB_W * THUMB_H);
    let totalLuma = 0;
    for (let i = 0, p = 0; i < imgData.length; i += 4, p++) {
      const luma = Math.round(
        0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2]
      );
      thumb[p] = luma;
      totalLuma += luma;
    }
    return {
      thumb,
      avgLuma: totalLuma / thumb.length,
    };
  };

  const handleWalkingSceneAnalysis = (
    analysis: { thumb: Uint8Array; avgLuma: number } | null
  ) => {
    if (!analysis) return;
    sensorsRef.current.avgLuma = analysis.avgLuma;
    const lightClass = classifyLight(analysis.avgLuma);
    sensorsRef.current.lightLevel = lightClass;

    if (lightClass === "dark") {
      darkFrameStreakRef.current += 1;
    } else {
      darkFrameStreakRef.current = 0;
    }

    const visualVec = computeVisualThumbVector(analysis.thumb);
    if (visualVec.length > 0) {
      latestVisualVecRef.current = visualVec;
      evaluateDownloadedPlaceMatch(visualVec);
    }

    // Zero re-processing: skip periodic background scene_alerts inside an already-downloaded place or while offline
    if (activePlacePackRef.current || !navigator.onLine) {
      return;
    }

    if (modeRef.current !== "walking" && modeRef.current !== "navigation") return;

    const activeMode = modeRef.current;
    const ws = wsRef.current;
    if (
      !ws ||
      ws.readyState !== WebSocket.OPEN ||
      wsReadyForModeRef.current !== activeMode
    ) {
      return;
    }

    if (isMicStreamingRef.current) {
      return;
    }

    const now = performance.now();

    if (activeMode === "walking" && initialWalkingAlertPendingRef.current) {
      initialWalkingAlertPendingRef.current = false;
      lastBaselineThumbRef.current = analysis.thumb;
      lastSceneAlertAtRef.current = now;
      window.setTimeout(() => {
        if (
          modeRef.current === "walking" &&
          !isMicStreamingRef.current &&
          wsRef.current?.readyState === WebSocket.OPEN &&
          wsReadyForModeRef.current === "walking"
        ) {
          wsRef.current.send(
            JSON.stringify({
              type: "scene_alert",
              reason: "initial",
              sensors: sensorsRef.current,
            })
          );
        }
      }, 350);
      return;
    }

    if (
      activeSourcesRef.current.size > 0 ||
      now - lastUserTapAtRef.current < 3000
    ) {
      return;
    }

    if (!lastBaselineThumbRef.current) {
      lastBaselineThumbRef.current = analysis.thumb;
      return;
    }

    const diff = computeThumbDiff(
      analysis.thumb,
      lastBaselineThumbRef.current
    );
    const becameDarkAndTorchOff =
      darkFrameStreakRef.current === 2 &&
      sensorsRef.current.torchSupported &&
      !sensorsRef.current.torchOn;

    const baseCooldown =
      activeMode === "navigation"
        ? Math.max(SCENE_CHANGE_COOLDOWN_MS, 13000)
        : SCENE_CHANGE_COOLDOWN_MS;
    const sceneCooldown = serverRestModeRef.current
      ? Math.max(baseCooldown, 22000)
      : baseCooldown;
    const visualThreshold =
      activeMode === "navigation"
        ? Math.max(SCENE_CHANGE_THRESHOLD, 0.24)
        : SCENE_CHANGE_THRESHOLD;

    if (
      (diff > visualThreshold || becameDarkAndTorchOff) &&
      now - lastSceneAlertAtRef.current > sceneCooldown
    ) {
      lastBaselineThumbRef.current = analysis.thumb;
      lastSceneAlertAtRef.current = now;
      ws.send(
        JSON.stringify({
          type: "scene_alert",
          reason: "visual_change",
          sensors: sensorsRef.current,
        })
      );
    }
  };

  const captureAndSendVideoFrame = async (
    bypassStreamingGuard = false
  ): Promise<boolean> => {
    if (!bypassStreamingGuard && !isVideoStreamingRef.current) return false;
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;

    const stream = mediaStreamRef.current;
    const videoTrack = stream
      ?.getVideoTracks()
      .find((track) => track.readyState === "live");
    if (!videoTrack) return false;

    if (!videoTrack.enabled) {
      videoTrack.enabled = true;
    }

    if (imageCaptureRef.current) {
      let bitmap: ImageBitmap | null = null;
      try {
        bitmap = await imageCaptureRef.current.grabFrame();
        const base64Data = encodeCanvasSourceToJpeg(
          bitmap,
          bitmap.width,
          bitmap.height
        );
        if (
          base64Data &&
          (bypassStreamingGuard || isVideoStreamingRef.current) &&
          ws.readyState === WebSocket.OPEN
        ) {
          ws.send(JSON.stringify({ type: "video", data: base64Data }));
          const analysis = analyzeSceneFromSource(
            bitmap,
            bitmap.width,
            bitmap.height
          );
          handleWalkingSceneAnalysis(analysis);
          return true;
        }
      } catch {
        // Fallback to <video>
      } finally {
        bitmap?.close();
      }
    }

    const video = videoRef.current;
    if (!video) return false;
    if (video.paused) {
      void video.play().catch(() => {});
    }
    if (
      video.readyState < 2 ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      return false;
    }

    const base64Data = encodeCanvasSourceToJpeg(
      video,
      video.videoWidth,
      video.videoHeight
    );
    if (
      base64Data &&
      (bypassStreamingGuard || isVideoStreamingRef.current) &&
      ws.readyState === WebSocket.OPEN
    ) {
      ws.send(JSON.stringify({ type: "video", data: base64Data }));
      const analysis = analyzeSceneFromSource(
        video,
        video.videoWidth,
        video.videoHeight
      );
      handleWalkingSceneAnalysis(analysis);
      return true;
    }
    return false;
  };

  const stopVideoLoop = () => {
    if (videoTimerRef.current !== null) {
      window.clearTimeout(videoTimerRef.current);
      videoTimerRef.current = null;
    }
  };

  const startVideoLoop = () => {
    stopVideoLoop();

    const step = async (hasSentInitialFrame: boolean) => {
      if (!isVideoStreamingRef.current) return;
      const sent = await captureAndSendVideoFrame();
      const confirmed = hasSentInitialFrame || sent;
      if (!isVideoStreamingRef.current) return;
      videoTimerRef.current = window.setTimeout(() => {
        void step(confirmed);
      }, confirmed ? VIDEO_FRAME_INTERVAL_MS : VIDEO_WARMUP_RETRY_MS);
    };

    void step(false);
  };

  const stopIdleWalkingTimer = () => {
    if (idleCheckTimerRef.current !== null) {
      window.clearInterval(idleCheckTimerRef.current);
      idleCheckTimerRef.current = null;
    }
  };

  const stopNavLocationProbeTimer = () => {
    if (navLocationProbeTimerRef.current !== null) {
      window.clearInterval(navLocationProbeTimerRef.current);
      navLocationProbeTimerRef.current = null;
    }
  };

  const startNavLocationProbeTimer = () => {
    stopNavLocationProbeTimer();
    navLocationProbeTimerRef.current = window.setInterval(() => {
      if (modeRef.current !== "navigation") return;
      ensureLocationStarted();
      const ws = wsRef.current;
      if (
        !ws ||
        ws.readyState !== WebSocket.OPEN ||
        wsReadyForModeRef.current !== "navigation"
      ) {
        return;
      }
      if (sensorsRef.current.latitude == null && "geolocation" in navigator) {
        try {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              sensorsRef.current.latitude = pos.coords.latitude;
              sensorsRef.current.longitude = pos.coords.longitude;
              sensorsRef.current.accuracyMeters = pos.coords.accuracy;
              sensorsRef.current.gpsHeadingDeg = pos.coords.heading;
              sensorsRef.current.speedMps = pos.coords.speed;
              ws.send(
                JSON.stringify({
                  type: "location_probe",
                  sensors: sensorsRef.current,
                })
              );
            },
            () => {},
            { enableHighAccuracy: true, maximumAge: 5000, timeout: 5000 }
          );
        } catch {
          // ignore
        }
        return;
      }
      ws.send(
        JSON.stringify({
          type: "location_probe",
          sensors: sensorsRef.current,
        })
      );
    }, 10000);
  };

  const startIdleWalkingTimer = () => {
    stopIdleWalkingTimer();
    idleCheckTimerRef.current = window.setInterval(() => {
      if (activePlacePackRef.current || !navigator.onLine) return;
      const activeMode = modeRef.current;
      if (activeMode !== "walking" && activeMode !== "navigation") return;
      const ws = wsRef.current;
      if (
        !ws ||
        ws.readyState !== WebSocket.OPEN ||
        wsReadyForModeRef.current !== activeMode
      ) {
        return;
      }
      if (isMicStreamingRef.current || activeSourcesRef.current.size > 0) {
        return;
      }

      const now = performance.now();
      const baseIdle =
        activeMode === "navigation"
          ? Math.max(IDLE_GUIDANCE_INTERVAL_MS, 28000)
          : IDLE_GUIDANCE_INTERVAL_MS;
      const idleInterval = serverRestModeRef.current
        ? Math.max(baseIdle, 50000)
        : baseIdle;
      if (
        now - lastSceneAlertAtRef.current > idleInterval &&
        now - lastAiTurnAtRef.current > idleInterval &&
        now - lastUserTapAtRef.current > idleInterval
      ) {
        lastSceneAlertAtRef.current = now;
        ws.send(
          JSON.stringify({
            type: "scene_alert",
            reason: activeMode === "navigation" ? "location_transit" : "idle_check",
            sensors: sensorsRef.current,
          })
        );
      }
    }, 3000);
  };

  const clearPendingReady = (err?: Error) => {
    const pending = pendingReadyResolverRef.current;
    if (!pending) return;
    pendingReadyResolverRef.current = null;
    window.clearTimeout(pending.timer);
    if (err) {
      pending.reject(err);
    } else {
      pending.resolve();
    }
  };

  const detachAndCloseSocket = (socket: WebSocket | null) => {
    if (!socket) return;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
    if (
      socket.readyState === WebSocket.OPEN ||
      socket.readyState === WebSocket.CONNECTING
    ) {
      try {
        socket.close();
      } catch {
        // ignore close errors
      }
    }
  };

  const clearWsKeepalive = () => {
    if (wsKeepaliveTimerRef.current !== null) {
      window.clearInterval(wsKeepaliveTimerRef.current);
      wsKeepaliveTimerRef.current = null;
    }
  };

  const connectSingleWebSocket = (targetMode: AppMode): Promise<WebSocket> => {
    return new Promise((resolve, reject) => {
      clearPendingReady(new Error("Superseded by new connection"));
      clearWsKeepalive();
      if (wsRef.current) {
        const prev = wsRef.current;
        wsRef.current = null;
        detachAndCloseSocket(prev);
      }

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${protocol}//${window.location.host}/live`);
      wsRef.current = ws;
      wsReadyForModeRef.current = null;

      let socketWasReady = false;
      let socketRejected = false;

      const timer = window.setTimeout(() => {
        if (wsRef.current !== ws) return;
        socketRejected = true;
        clearPendingReady(
          new Error("Unable to connect to the assistant. Please tap again.")
        );
      }, 15000);

      pendingReadyResolverRef.current = {
        mode: targetMode,
        resolve: () => resolve(ws),
        reject,
        timer,
      };

      ws.onopen = () => {
        if (wsRef.current !== ws) return;
        ws.send(
          JSON.stringify({
            type: "start",
            mode: targetMode,
            clonedVoice: clonedVoiceActiveRef.current
              ? clonedVoiceProfileRef.current
              : null,
            localTime: new Date().toLocaleString(),
            sensors: sensorsRef.current,
            musicMetrics: getVoiceMusicAnalyzer().getMetrics(),
            singingSummary: latestSingingSummaryRef.current,
            latencyResult: musicLatencyRef.current,
            previousSessionsSummary: previousSessionsSummaryRef.current,
            downloadedPlaceActive: Boolean(activePlacePackRef.current),
            downloadedPlacePackSummary: activePlacePackRef.current
              ? formatPlacePackForPrompt(activePlacePackRef.current)
              : "",
            firebaseIdToken: firebaseIdTokenRef.current,
            isAppOwner: isAppOwnerRef.current,
            appTitle: publicAppSettingsRef.current.appTitle,
            customSystemPrompt: publicAppSettingsRef.current.customSystemPrompt,
            publicAppUrl: getEffectivePublicAppUrl(),
            userName: getResolvedUserName(),
          })
        );
        clearWsKeepalive();
        wsKeepaliveTimerRef.current = window.setInterval(() => {
          if (wsRef.current === ws && ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify({ type: "ping" }));
            } catch {
              // ignore keepalive failure
            }
          }
        }, 20000);
      };

      ws.onmessage = (event) => {
        if (wsRef.current !== ws) return;
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            data?: string;
            speaker?: "user" | "ai";
            text?: string;
            message?: string;
            mode?: AppMode;
            clonedVoiceActive?: boolean;
            restFallback?: boolean;
            callId?: string;
            name?: string;
            args?: Record<string, unknown>;
            address?: string;
            road?: string | null;
            suburb?: string | null;
            speedKmH?: number;
            travelState?: "stationary" | "walking" | "vehicle";
            crossedNow?: Array<{ name: string; kind: string; pan: number }>;
            recentCrossedPlaces?: string[];
            nearestPlaces?: Array<{
              name: string;
              kind: string;
              distanceM: number;
              directionTe: string;
              directionEn: string;
              pan: number;
            }>;
            route?: {
              destinationName: string;
              destinationLat: number;
              destinationLon: number;
              walkingDistanceMeters: number;
              estimatedWalkMinutes: number;
              waypoints: NavWaypoint[];
            };
          };
          if (msg.type === "pong") {
            return;
          }
          if (msg.type === "transcript" && msg.text) {
            appendConversationLog(msg.speaker === "user" ? "user" : "ai", msg.text, {
              hasAudio: true,
              mergeStreaming: true,
            });
            return;
          }
          if (msg.type === "ready") {
            socketWasReady = true;
            serverRestModeRef.current = Boolean(
              msg.clonedVoiceActive || msg.restFallback
            );
            const readyMode = msg.mode ?? modeRef.current;
            wsReadyForModeRef.current = readyMode;
            if (
              pendingReadyResolverRef.current &&
              pendingReadyResolverRef.current.mode === readyMode
            ) {
              clearPendingReady();
            }
            if (
              voiceEnrollStateRef.current === "none" &&
              mediaStreamRef.current
                ?.getVideoTracks()
                .some((track) => track.readyState === "live")
            ) {
              isVideoStreamingRef.current = true;
              if (videoTimerRef.current === null) {
                startVideoLoop();
              }
            }
          } else if (msg.type === "error") {
            const err = new Error(msg.message || "Assistant session error");
            if (pendingReadyResolverRef.current) {
              socketRejected = true;
              clearPendingReady(err);
            } else {
              announceError(err);
            }
          } else if (msg.type === "sensor_sync" && msg.address) {
            sensorsRef.current.address = msg.address;
          } else if (msg.type === "location_context") {
            if (msg.address) {
              sensorsRef.current.address = msg.address;
            }
            if (typeof msg.speedKmH === "number") {
              sensorsRef.current.speedKmH = msg.speedKmH;
            }
            if (msg.travelState) {
              sensorsRef.current.travelState = msg.travelState;
            }
            if (Array.isArray(msg.recentCrossedPlaces)) {
              sensorsRef.current.recentCrossedPlaces = msg.recentCrossedPlaces;
            }
            if (Array.isArray(msg.nearestPlaces)) {
              latestNearestPlacesRef.current = msg.nearestPlaces;
              sensorsRef.current.nearestPlaces = msg.nearestPlaces.map(
                (n) => `${n.name} (${n.distanceM}m, ${n.directionTe})`
              );
            }
            refreshLocalSurroundingsCards();
            setSensorVersion((v) => v + 1);
            if (Array.isArray(msg.crossedNow) && msg.crossedNow.length > 0) {
              const crossedNames = msg.crossedNow.map((c) => c.name).join(", ");
              const nearestOne = latestNearestPlacesRef.current[0];
              setTravelAlert({
                id: `trv_${Date.now()}`,
                headlineTe: `చూడు ${getResolvedUserName()}, ఇప్పుడే ${crossedNames} క్రాస్ అయ్యాం నాన్నా!`,
                detailTe: nearestOne
                  ? `ఇక్కడికి దగ్గరలో ${nearestOne.name} (${nearestOne.distanceM}మీ, ${nearestOne.directionTe}) ఉంది — ట్యాప్ చేసి చెక్ చేస్తావా?`
                  : "చుట్టుపక్కల కొత్త ప్రదేశాల కార్డులు అప్‌డేట్ అయ్యాయి.",
                accuracyNoticeTe: formatGpsAccuracyNoticeTe(
                  sensorsRef.current.accuracyMeters
                ),
                places: msg.crossedNow.map((c) => c.name),
                createdAtMs: Date.now(),
              });
            }
            if (
              modeRef.current === "navigation" &&
              Array.isArray(msg.crossedNow) &&
              msg.crossedNow.length > 0
            ) {
              ensureAudioContextsNonBlocking();
              playSpatialCue(outputAudioCtxRef.current, "waypoint_reached", {
                pan: msg.crossedNow[0]?.pan ?? 0,
              });
              navigator.vibrate?.([35, 35, 35]);
            }
          } else if (msg.type === "navigation_route" && msg.route) {
            activeRouteRef.current = {
              ...msg.route,
              currentStepIndex: 0,
              arrivedAnnounced: false,
            };
            pingSpatialCompassBeacon(false);
          } else if (msg.type === "audio" && msg.data) {
            if (
              !isMicStreamingRef.current &&
              voiceEnrollStateRef.current === "none"
            ) {
              playAudioChunk(msg.data);
            }
          } else if (msg.type === "interrupted") {
            stopPlayback();
          } else if (msg.type === "turn_complete") {
            lastAiTurnAtRef.current = performance.now();
            if (modeRef.current === "normal" && phaseRef.current === "responding") {
              setAccessibleStatus("Response complete. Tap once to talk again.");
            }
            const deferredVoiceAction = pendingVoiceActionAfterTurnRef.current;
            if (deferredVoiceAction) {
              pendingVoiceActionAfterTurnRef.current = null;
              window.setTimeout(() => {
                if (deferredVoiceAction === "re_enroll") {
                  startVoiceCloningEnrollment();
                } else if (deferredVoiceAction === "enable") {
                  void setClonedVoiceEnabled(true);
                } else if (deferredVoiceAction === "disable") {
                  void setClonedVoiceEnabled(false);
                }
              }, 350);
            } else if (pendingModeSyncAfterTurnRef.current) {
              const targetSync = pendingModeSyncAfterTurnRef.current;
              pendingModeSyncAfterTurnRef.current = null;
              if (modeRef.current === targetSync) {
                wsReadyForModeRef.current = null;
                void openOrSwitchWebSocket(targetSync).catch(() => {});
              }
            }
          } else if (msg.type === "closed") {
            wsReadyForModeRef.current = null;
            if (modeRef.current === "normal" && phaseRef.current === "responding") {
              phaseRef.current = "idle";
            }
          } else if (
            msg.type === "device_command" &&
            msg.callId &&
            msg.name
          ) {
            void executeDeviceCommand(
              msg.callId,
              msg.name,
              msg.args ?? {}
            );
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        if (wsRef.current !== ws) return;
        socketRejected = true;
        clearPendingReady(new Error("WebSocket connection failed"));
      };

      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        clearWsKeepalive();
        wsRef.current = null;
        wsReadyForModeRef.current = null;
        const wasListening = phaseRef.current === "listening";
        isMicStreamingRef.current = false;
        isVideoStreamingRef.current = false;
        stopVideoLoop();
        stopIdleWalkingTimer();
        stopNavLocationProbeTimer();

        if (!socketRejected) {
          clearPendingReady(new Error("Connection closed before ready"));
        }

        // Only surface a standalone close error if the session was already active/listening
        // and no startup retry or initial rejection already handled the error.
        if (!socketWasReady || isRetryingWsRef.current) {
          return;
        }

        if (wasListening) {
          phaseRef.current = "idle";
          announceError(new Error("Connection closed. Please tap again."));
        } else if (phaseRef.current !== "starting") {
          phaseRef.current = "idle";
        }
      };
    });
  };

  const openOrSwitchWebSocket = (targetMode: AppMode): Promise<WebSocket> => {
    pendingModeSyncAfterTurnRef.current = null;
    const existing = wsRef.current;
    if (
      wsInFlightRef.current &&
      wsInFlightRef.current.mode === targetMode &&
      existing &&
      (existing.readyState === WebSocket.CONNECTING ||
        existing.readyState === WebSocket.OPEN)
    ) {
      return wsInFlightRef.current.promise;
    }

    if (existing && existing.readyState === WebSocket.OPEN) {
      if (wsReadyForModeRef.current === targetMode) {
        return Promise.resolve(existing);
      }
      wsReadyForModeRef.current = null;
      const switchPromise = new Promise<WebSocket>((resolve, reject) => {
        clearPendingReady(new Error("Superseded by mode switch"));
        const timer = window.setTimeout(() => {
          clearPendingReady(
            new Error("Assistant connection timed out. Please tap again.")
          );
        }, 15000);
        pendingReadyResolverRef.current = {
          mode: targetMode,
          resolve: () => resolve(existing),
          reject,
          timer,
        };
        existing.send(
          JSON.stringify({
            type: "switch_mode",
            mode: targetMode,
            clonedVoice: clonedVoiceActiveRef.current
              ? clonedVoiceProfileRef.current
              : null,
            localTime: new Date().toLocaleString(),
            sensors: sensorsRef.current,
            musicMetrics: getVoiceMusicAnalyzer().getMetrics(),
            singingSummary: latestSingingSummaryRef.current,
            latencyResult: musicLatencyRef.current,
            previousSessionsSummary: previousSessionsSummaryRef.current,
            downloadedPlaceActive: Boolean(activePlacePackRef.current),
            downloadedPlacePackSummary: activePlacePackRef.current
              ? formatPlacePackForPrompt(activePlacePackRef.current)
              : "",
            firebaseIdToken: firebaseIdTokenRef.current,
            isAppOwner: isAppOwnerRef.current,
            appTitle: publicAppSettingsRef.current.appTitle,
            customSystemPrompt: publicAppSettingsRef.current.customSystemPrompt,
            publicAppUrl: getEffectivePublicAppUrl(),
            userName: getResolvedUserName(),
          })
        );
      }).finally(() => {
        if (wsInFlightRef.current?.promise === switchPromise) {
          wsInFlightRef.current = null;
        }
      });
      wsInFlightRef.current = { mode: targetMode, promise: switchPromise };
      return switchPromise;
    }

    const connectPromise = (async (): Promise<WebSocket> => {
      const retryDelays = [0, 400, 900];
      let lastErr: unknown = null;
      isRetryingWsRef.current = true;
      try {
        for (let attempt = 0; attempt < retryDelays.length; attempt++) {
          if (retryDelays[attempt] > 0) {
            await new Promise((r) => window.setTimeout(r, retryDelays[attempt]));
            await fetch("/api/health", { cache: "no-store" }).catch(() => {});
          }
          try {
            return await connectSingleWebSocket(targetMode);
          } catch (attemptErr) {
            lastErr = attemptErr;
            const msg =
              attemptErr instanceof Error
                ? attemptErr.message
                : String(attemptErr);
            if (msg.includes("Superseded")) {
              throw attemptErr;
            }
          }
        }
        throw lastErr instanceof Error
          ? lastErr
          : new Error("WebSocket connection failed");
      } finally {
        isRetryingWsRef.current = false;
      }
    })().finally(() => {
      if (wsInFlightRef.current?.promise === connectPromise) {
        wsInFlightRef.current = null;
      }
    });

    wsInFlightRef.current = { mode: targetMode, promise: connectPromise };
    return connectPromise;
  };

  const teardownMediaCapture = () => {
    imageCaptureRef.current = null;
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (sourceNodeRef.current) {
      sourceNodeRef.current.disconnect();
      sourceNodeRef.current = null;
    }
    if (muteGainRef.current) {
      muteGainRef.current.disconnect();
      muteGainRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
  };

  const ensureMediaCapture = async (): Promise<void> => {
    const existingStream = mediaStreamRef.current;
    const hasLiveAudio = existingStream
      ?.getAudioTracks()
      .some((track) => track.readyState === "live");
    const hasLiveVideo = existingStream
      ?.getVideoTracks()
      .some((track) => track.readyState === "live");

    if (existingStream && processorRef.current && hasLiveAudio) {
      if (hasLiveVideo && videoRef.current && videoRef.current.paused) {
        void videoRef.current.play().catch(() => {});
      }
      ensureAudioContextsNonBlocking();
      return;
    }

    if (existingStream) {
      teardownMediaCapture();
    }

    const stream = await acquireAudioAndVideoStream(cameraFacingRef.current);
    if (stream.getAudioTracks().length === 0) {
      throw new Error("Microphone track could not be started.");
    }
    mediaStreamRef.current = stream;

    // Never await resume() here because native permission dialogs may have consumed
    // transient user activation and W3C AudioContext.resume() would hang indefinitely.
    ensureAudioContextsNonBlocking();

    const videoTrack = stream
      .getVideoTracks()
      .find((track) => track.readyState === "live");
    if (videoTrack) {
      videoTrack.enabled = true;
      const caps = videoTrack.getCapabilities?.() as
        | (MediaTrackCapabilities & { torch?: boolean })
        | undefined;
      sensorsRef.current.torchSupported = caps
        ? "torch" in caps && Boolean(caps.torch)
        : undefined;
      sensorsRef.current.torchOn = false;

      const ImageCaptureCtor = (
        window as unknown as {
          ImageCapture?: new (track: MediaStreamTrack) => ImageCaptureLike;
        }
      ).ImageCapture;
      if (ImageCaptureCtor) {
        try {
          imageCaptureRef.current = new ImageCaptureCtor(videoTrack);
        } catch {
          imageCaptureRef.current = null;
        }
      }
    }

    if (videoRef.current && videoTrack) {
      videoRef.current.srcObject = stream;
      void videoRef.current.play().catch(() => {});
    }

    if (!inputAudioCtxRef.current) {
      inputAudioCtxRef.current = new AudioContext();
    }
    const inputCtx = inputAudioCtxRef.current;
    if (inputCtx.state === "suspended") {
      void inputCtx.resume().catch(() => {});
    }

    const source = inputCtx.createMediaStreamSource(stream);
    const bufferSize = inputCtx.sampleRate > 24000 ? 4096 : 2048;
    const processor = inputCtx.createScriptProcessor(bufferSize, 1, 1);
    const muteGain = inputCtx.createGain();
    muteGain.gain.value = 0;

    processor.onaudioprocess = (event) => {
      const rawChannel = event.inputBuffer.getChannelData(0);
      const nowPerf = performance.now();

      if (micChunkSubscribersRef.current.size > 0) {
        const copyForSubscribers = new Float32Array(rawChannel.length);
        copyForSubscribers.set(rawChannel);
        for (const sub of micChunkSubscribersRef.current) {
          try {
            sub(copyForSubscribers, inputCtx.sampleRate, nowPerf);
          } catch {
            // ignore subscriber error
          }
        }
      }

      if (voiceEnrollStateRef.current === "recording") {
        if (nowPerf - lastModeToneAtRef.current < 140) return;
        enrollmentSampleRateRef.current = inputCtx.sampleRate;
        const copy = new Float32Array(rawChannel.length);
        copy.set(rawChannel);
        enrollmentChunksRef.current.push(copy);
        // Cap sample length cleanly at ~20s
        const totalSamples = enrollmentChunksRef.current.reduce(
          (acc, c) => acc + c.length,
          0
        );
        if (totalSamples > inputCtx.sampleRate * 20) {
          void finishVoiceCloningEnrollment();
        }
        return;
      }

      // Always measure rolling raw microphone RMS dB for 1-second tri-modal capture
      let sumSq = 0;
      const stepStride = Math.max(1, Math.floor(rawChannel.length / 256));
      let count = 0;
      for (let i = 0; i < rawChannel.length; i += stepStride) {
        const v = rawChannel[i];
        sumSq += v * v;
        count++;
      }
      const rms = Math.sqrt(sumSq / Math.max(1, count));
      micRollingRmsDbRef.current = Math.max(
        -65,
        Math.round(20 * Math.log10(rms + 1e-6))
      );

      if (
        modeRef.current === "music" &&
        nowPerf - lastModeToneAtRef.current >= 140 &&
        !(activeSourcesRef.current.size > 0 && !isMicStreamingRef.current)
      ) {
        const analyzer = getVoiceMusicAnalyzer();
        analyzer.processPcmFrame(
          rawChannel,
          inputCtx.sampleRate,
          nowPerf,
          [],
          musicLatencyRef.current?.measuredRoundTripMs ?? 85
        );
        if (isMicStreamingRef.current) {
          pushMusicMetricsToServer(false);
        }
      }

      if (!isMicStreamingRef.current) return;
      if (nowPerf - lastModeToneAtRef.current < 95) return;

      // Record user's raw speech audio timeline cleanly for conversation audio export
      appendRecordedSamples(rawChannel, inputCtx.sampleRate);

      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;

      const pcm16k = downsampleFloat32(
        rawChannel,
        inputCtx.sampleRate,
        TARGET_INPUT_SAMPLE_RATE
      );
      const base64Audio = float32ToPcm16Base64(pcm16k);
      ws.send(JSON.stringify({ type: "audio", data: base64Audio }));
    };

    source.connect(processor);
    processor.connect(muteGain);
    muteGain.connect(inputCtx.destination);

    sourceNodeRef.current = source;
    processorRef.current = processor;
    muteGainRef.current = muteGain;
  };

  const prewarmPermissionsAndMedia = (): Promise<void> => {
    if (prewarmMediaPromiseRef.current) return prewarmMediaPromiseRef.current;
    const promise = (async () => {
      ensureAudioContextsNonBlocking();
      void requestMotionAndOrientationPermissions();
      startDeviceSensors();
      await ensureMediaCapture();
      startSurroundings1sCaptureLoop();

      // Trigger initial screen permission non-blockingly so it never stalls
      // mic startup or steals transient activation during a first listening turn.
      const userActivationActive =
        (
          navigator as unknown as {
            userActivation?: { isActive?: boolean };
          }
        ).userActivation?.isActive ?? false;

      if (
        !hasAttemptedInitialDisplayPromptRef.current &&
        !displayStreamRef.current &&
        userActivationActive &&
        phaseRef.current === "idle"
      ) {
        hasAttemptedInitialDisplayPromptRef.current = true;
        window.setTimeout(() => {
          if (phaseRef.current === "idle" && !isMicStreamingRef.current) {
            void ensureDisplayStream().catch(() => {});
          }
        }, 1200);
      }
    })().finally(() => {
      prewarmMediaPromiseRef.current = null;
    });
    prewarmMediaPromiseRef.current = promise;
    return promise;
  };

  const beginNormalListeningTurn = async () => {
    const attemptId = ++turnAttemptNonceRef.current;
    phaseRef.current = "starting";
    startingSinceRef.current = performance.now();
    setAccessibleStatus("Starting microphone and camera...");

    // Connect WebSocket and acquire media/permissions in parallel for fast startup
    const [, ws] = await Promise.all([
      prewarmPermissionsAndMedia(),
      openOrSwitchWebSocket("normal"),
    ]);

    if (
      attemptId !== turnAttemptNonceRef.current ||
      modeRef.current !== "normal"
    ) {
      return;
    }

    wsRef.current = ws;
    await settleAudioContextsBounded(150);
    lastModeToneAtRef.current = performance.now();
    playModeTone(outputAudioCtxRef.current, "listen_start");
    navigator.vibrate?.(35);

    if (inputAudioCtxRef.current?.state === "suspended") {
      // Browser paused input AudioContext while permission dialogs were open; give spoken cue
      speakSystemFeedback("Permissions allowed. Tap once to start talking.");
      phaseRef.current = "idle";
      setAccessibleStatus("Permissions allowed. Tap once to start talking.");
      return;
    }

    phaseRef.current = "listening";
    setAccessibleStatus("Listening. Speak now, then tap once when finished.");
    isMicStreamingRef.current = true;
    isVideoStreamingRef.current = true;
    ws.send(JSON.stringify({ type: "activity_start" }));
    startVideoLoop();
  };

  const enterWalkingGuideMode = async () => {
    const attemptId = ++turnAttemptNonceRef.current;
    modeRef.current = "walking";
    phaseRef.current = "starting";
    startingSinceRef.current = performance.now();
    isMicStreamingRef.current = false;
    isVideoStreamingRef.current = false;
    lastBaselineThumbRef.current = null;
    darkFrameStreakRef.current = 0;
    initialWalkingAlertPendingRef.current = true;
    stopNavLocationProbeTimer();
    stopPlayback();
    stopVideoLoop();

    ensureAudioContextsNonBlocking();
    lastModeToneAtRef.current = performance.now();
    playModeTone(outputAudioCtxRef.current, "walking_on");
    navigator.vibrate?.([35, 60, 35]);
    setAccessibleStatus("Starting walking assistant mode...");

    void requestWakeLock();

    const [, ws] = await Promise.all([
      prewarmPermissionsAndMedia(),
      openOrSwitchWebSocket("walking"),
    ]);

    if (
      attemptId !== turnAttemptNonceRef.current ||
      modeRef.current !== "walking"
    ) {
      return;
    }

    wsRef.current = ws;
    ensureAudioContextsNonBlocking();
    phaseRef.current = "responding";
    setAccessibleStatus(
      "Walking guide mode active. Tap once anytime to interrupt and talk."
    );
    isMicStreamingRef.current = false;
    isVideoStreamingRef.current = true;
    startVideoLoop();
    startIdleWalkingTimer();
  };

  const exitWalkingGuideMode = async () => {
    turnAttemptNonceRef.current++;
    modeRef.current = "normal";
    initialWalkingAlertPendingRef.current = false;
    lastBaselineThumbRef.current = null;
    isMicStreamingRef.current = false;
    isVideoStreamingRef.current = false;
    stopVideoLoop();
    stopIdleWalkingTimer();
    stopNavLocationProbeTimer();
    stopPlayback();
    void releaseWakeLock();

    ensureAudioContextsNonBlocking();
    lastModeToneAtRef.current = performance.now();
    playModeTone(outputAudioCtxRef.current, "walking_off");
    navigator.vibrate?.(80);

    phaseRef.current = "idle";
    setAccessibleStatus("Normal mode. Tap once to talk.");
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        await openOrSwitchWebSocket("normal");
      } catch {
        // ignore; next tap will reconnect
      }
    }
  };

  const enterLiveNavigationMode = async () => {
    const attemptId = ++turnAttemptNonceRef.current;
    modeRef.current = "navigation";
    phaseRef.current = "starting";
    startingSinceRef.current = performance.now();
    isMicStreamingRef.current = false;
    isVideoStreamingRef.current = false;
    lastBaselineThumbRef.current = null;
    darkFrameStreakRef.current = 0;
    initialWalkingAlertPendingRef.current = false;
    stopPlayback();
    stopVideoLoop();
    stopIdleWalkingTimer();
    stopNavLocationProbeTimer();

    ensureAudioContextsNonBlocking();
    lastModeToneAtRef.current = performance.now();
    playModeTone(outputAudioCtxRef.current, "nav_on");
    navigator.vibrate?.([45, 55, 45, 55]);
    setAccessibleStatus(
      "Starting live location navigation combining location, camera, and microphone..."
    );

    void requestWakeLock();

    const getImmediateFixIfMissing =
      sensorsRef.current.latitude == null && "geolocation" in navigator
        ? new Promise<void>((resolve) => {
            const tid = window.setTimeout(resolve, 1600);
            try {
              navigator.geolocation.getCurrentPosition(
                (pos) => {
                  window.clearTimeout(tid);
                  sensorsRef.current.latitude = pos.coords.latitude;
                  sensorsRef.current.longitude = pos.coords.longitude;
                  sensorsRef.current.accuracyMeters = pos.coords.accuracy;
                  sensorsRef.current.gpsHeadingDeg = pos.coords.heading;
                  sensorsRef.current.speedMps = pos.coords.speed;
                  resolve();
                },
                () => {
                  window.clearTimeout(tid);
                  resolve();
                },
                { enableHighAccuracy: true, maximumAge: 5000, timeout: 1500 }
              );
            } catch {
              window.clearTimeout(tid);
              resolve();
            }
          })
        : Promise.resolve();

    const [, , ws] = await Promise.all([
      prewarmPermissionsAndMedia(),
      getImmediateFixIfMissing,
      openOrSwitchWebSocket("navigation"),
    ]);

    if (
      attemptId !== turnAttemptNonceRef.current ||
      modeRef.current !== "navigation"
    ) {
      return;
    }

    wsRef.current = ws;
    ensureAudioContextsNonBlocking();
    phaseRef.current = "responding";
    setAccessibleStatus(
      "Live location navigation active. Tap once anytime to talk or double tap with two fingers to exit."
    );
    isMicStreamingRef.current = false;
    isVideoStreamingRef.current = true;
    startVideoLoop();
    startNavLocationProbeTimer();
    startIdleWalkingTimer();

    await Promise.race([
      captureAndSendVideoFrame(true),
      new Promise<void>((r) => window.setTimeout(r, 250)),
    ]);

    if (
      attemptId === turnAttemptNonceRef.current &&
      modeRef.current === "navigation" &&
      ws.readyState === WebSocket.OPEN &&
      wsReadyForModeRef.current === "navigation"
    ) {
      lastSceneAlertAtRef.current = performance.now();
      ws.send(
        JSON.stringify({
          type: "scene_alert",
          reason: "nav_start",
          sensors: sensorsRef.current,
        })
      );
    }
  };

  const exitLiveNavigationMode = async () => {
    turnAttemptNonceRef.current++;
    modeRef.current = "normal";
    initialWalkingAlertPendingRef.current = false;
    lastBaselineThumbRef.current = null;
    isMicStreamingRef.current = false;
    isVideoStreamingRef.current = false;
    stopVideoLoop();
    stopIdleWalkingTimer();
    stopNavLocationProbeTimer();
    stopPlayback();
    void releaseWakeLock();

    ensureAudioContextsNonBlocking();
    lastModeToneAtRef.current = performance.now();
    playModeTone(outputAudioCtxRef.current, "nav_off");
    navigator.vibrate?.([70, 40, 70]);

    phaseRef.current = "idle";
    setAccessibleStatus("Exited live location navigation. Tap once to talk.");
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        await openOrSwitchWebSocket("normal");
      } catch {
        // ignore; next tap will reconnect
      }
    }
  };

  const setClonedVoiceEnabled = async (enable: boolean) => {
    const profile = clonedVoiceProfileRef.current;
    if (enable && !profile) {
      startVoiceCloningEnrollment();
      return;
    }
    clonedVoiceActiveRef.current = enable;
    try {
      window.localStorage.setItem(
        CLONED_VOICE_ACTIVE_STORAGE_KEY,
        enable ? "1" : "0"
      );
    } catch {
      // ignore storage errors
    }

    stopPlayback();
    isMicStreamingRef.current = false;
    if (modeRef.current === "normal") {
      phaseRef.current = "idle";
    } else {
      phaseRef.current = "responding";
    }

    ensureAudioContextsNonBlocking();
    lastModeToneAtRef.current = performance.now();
    playModeTone(outputAudioCtxRef.current, enable ? "clone_on" : "clone_off");
    navigator.vibrate?.(enable ? [35, 45, 35, 45, 35] : [60, 40, 60]);

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(
          JSON.stringify({
            type: "set_cloned_voice",
            mode: modeRef.current,
            clonedVoice: enable ? profile : null,
            localTime: new Date().toLocaleString(),
            sensors: sensorsRef.current,
          })
        );
      } catch {
        // next turn syncs cleanly
      }
    }

    if (enable) {
      setAccessibleStatus(
        "Custom cloned voice active. Tap once to speak, double tap for walking mode, or tap and hold to toggle off."
      );
      const spoke = await speakWithClonedTts(
        "కస్టమ్ వాయిస్ క్లోన్ ఆన్ అయింది భువనేష్. ఇప్పుడు ఏ పనైనా నా గొంతుతోనే చేస్తాను."
      );
      if (!spoke) {
        speakSystemFeedback("Custom cloned voice activated.");
      }
    } else {
      setAccessibleStatus(
        "Custom cloned voice turned off. Back to normal assistant voice."
      );
      speakSystemFeedback("Custom cloned voice turned off.");
    }
  };

  const startVoiceCloningEnrollment = () => {
    stopPlayback();
    isMicStreamingRef.current = false;
    if (modeRef.current === "normal") {
      isVideoStreamingRef.current = false;
      stopVideoLoop();
    }
    phaseRef.current = "idle";
    enrollmentChunksRef.current = [];
    voiceEnrollStateRef.current = "ready_to_record";

    ensureAudioContextsNonBlocking();
    lastModeToneAtRef.current = performance.now();
    playModeTone(outputAudioCtxRef.current, "clone_on");
    navigator.vibrate?.([40, 40, 40, 40, 40]);

    const promptMsg =
      "Custom voice cloning activated. Tap once with one finger, speak naturally in Telugu for five to ten seconds, then tap once again to clone your voice.";
    setAccessibleStatus(promptMsg);
    speakSystemFeedback(promptMsg);
  };

  const finishVoiceCloningEnrollment = async () => {
    if (voiceEnrollStateRef.current !== "recording") return;
    voiceEnrollStateRef.current = "cloning";
    playModeTone(outputAudioCtxRef.current, "listen_stop");
    navigator.vibrate?.([35, 60, 35]);

    const chunks = enrollmentChunksRef.current;
    enrollmentChunksRef.current = [];
    const totalSamples = chunks.reduce((acc, c) => acc + c.length, 0);
    const sampleRate = enrollmentSampleRateRef.current || 48000;

    if (totalSamples < sampleRate * 1.0) {
      voiceEnrollStateRef.current = "ready_to_record";
      const msg =
        "Recording was too short. Please tap once and speak for five to ten seconds, then tap again.";
      setAccessibleStatus(msg);
      playModeTone(outputAudioCtxRef.current, "error");
      speakSystemFeedback(msg);
      return;
    }

    setAccessibleStatus("Creating your custom cloned voice now...");
    speakSystemFeedback("Creating your custom cloned voice now, please wait.");

    try {
      const wavBase64 = float32ChunksToWavBase64(
        chunks,
        sampleRate,
        CLONE_SAMPLE_RATE
      );
      const response = await fetch("/api/voice/clone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wavBase64,
          displayName: "Bhuvanesh Cloned Voice",
        }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        profile?: ClonedVoiceProfile;
        welcomeWavBase64?: string | null;
        error?: string;
      };
      if (!response.ok || !data.ok || !data.profile) {
        throw new Error(data.error || "Voice cloning failed.");
      }

      clonedVoiceProfileRef.current = data.profile;
      clonedVoiceActiveRef.current = true;
      try {
        window.localStorage.setItem(
          CLONED_VOICE_STORAGE_KEY,
          JSON.stringify(data.profile)
        );
        window.localStorage.setItem(CLONED_VOICE_ACTIVE_STORAGE_KEY, "1");
      } catch {
        // ignore quota errors
      }

      voiceEnrollStateRef.current = "none";
      phaseRef.current = modeRef.current === "normal" ? "idle" : "responding";
      lastModeToneAtRef.current = performance.now();
      playModeTone(outputAudioCtxRef.current, "clone_on");
      setAccessibleStatus(
        "Custom voice cloned and activated across all app features."
      );

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "set_cloned_voice",
            mode: modeRef.current,
            clonedVoice: data.profile,
            localTime: new Date().toLocaleString(),
            sensors: sensorsRef.current,
          })
        );
      }

      if (data.welcomeWavBase64) {
        await playWavBase64(data.welcomeWavBase64);
      }
    } catch (err) {
      voiceEnrollStateRef.current = "none";
      phaseRef.current = modeRef.current === "normal" ? "idle" : "responding";
      announceError(err);
    }
  };

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const clearPendingTwoFingerTapTimer = () => {
    if (pendingTwoFingerTapTimerRef.current !== null) {
      window.clearTimeout(pendingTwoFingerTapTimerRef.current);
      pendingTwoFingerTapTimerRef.current = null;
    }
  };

  const handleVoiceCloneHold = () => {
    lastUserTapAtRef.current = performance.now();
    clearLongPressTimer();
    clearPendingTwoFingerTapTimer();
    if (pendingSingleTapTimerRef.current !== null) {
      window.clearTimeout(pendingSingleTapTimerRef.current);
      pendingSingleTapTimerRef.current = null;
    }

    if (voiceEnrollStateRef.current !== "none") {
      voiceEnrollStateRef.current = "none";
      enrollmentChunksRef.current = [];
      phaseRef.current = modeRef.current === "normal" ? "idle" : "responding";
      playModeTone(outputAudioCtxRef.current, "clone_off");
      speakSystemFeedback("Voice cloning cancelled.");
      setAccessibleStatus("Voice cloning cancelled.");
      return;
    }

    if (!clonedVoiceProfileRef.current) {
      startVoiceCloningEnrollment();
      return;
    }

    void setClonedVoiceEnabled(!clonedVoiceActiveRef.current);
  };

  const handleSingleTap = () => {
    lastUserTapAtRef.current = performance.now();

    if (voiceEnrollStateRef.current === "cloning") {
      speakSystemFeedback("Still creating your cloned voice, please wait.");
      return;
    }

    if (voiceEnrollStateRef.current === "ready_to_record") {
      void (async () => {
        try {
          stopPlayback();
          try {
            window.speechSynthesis?.cancel();
          } catch {
            // ignore
          }
          await prewarmPermissionsAndMedia();
          await settleAudioContextsBounded(150);
          if (voiceEnrollStateRef.current !== "ready_to_record") return;
          enrollmentChunksRef.current = [];
          voiceEnrollStateRef.current = "recording";
          lastModeToneAtRef.current = performance.now();
          playModeTone(outputAudioCtxRef.current, "listen_start");
          navigator.vibrate?.(35);
          setAccessibleStatus(
            "Recording voice sample for cloning. Speak now, then tap once when finished."
          );
        } catch (err) {
          voiceEnrollStateRef.current = "none";
          announceError(err);
        }
      })();
      return;
    }

    if (voiceEnrollStateRef.current === "recording") {
      void finishVoiceCloningEnrollment();
      return;
    }

    if (phaseRef.current === "starting") {
      // Allow recovering cleanly if a previous startup attempt stalled for > 5s
      if (performance.now() - startingSinceRef.current < 5000) {
        return;
      }
      turnAttemptNonceRef.current++;
      phaseRef.current = "idle";
    }

    if (
      voiceEnrollStateRef.current === "none" &&
      (!navigator.onLine ||
        (Boolean(activePlacePackRef.current) &&
          preferOfflineAtSavedPlaceRef.current &&
          modeRef.current !== "music"))
    ) {
      stopPlayback();
      void handleOfflineInstantTurn();
      return;
    }

    if (
      modeRef.current === "walking" ||
      modeRef.current === "navigation" ||
      modeRef.current === "music"
    ) {
      const activeMode = modeRef.current;
      const ws = wsRef.current;
      if (
        pendingModeSyncAfterTurnRef.current === activeMode &&
        phaseRef.current !== "listening"
      ) {
        pendingModeSyncAfterTurnRef.current = null;
      }
      if (
        !ws ||
        ws.readyState !== WebSocket.OPEN ||
        wsReadyForModeRef.current !== activeMode
      ) {
        if (activeMode === "music") {
          void (async () => {
            try {
              phaseRef.current = "starting";
              startingSinceRef.current = performance.now();
              const [, nextWs] = await Promise.all([
                prewarmPermissionsAndMedia(),
                openOrSwitchWebSocket("music"),
              ]);
              wsRef.current = nextWs;
              if (!musicLatencyRef.current) {
                await calibrateMusicLatency().catch(() => null);
              }
              stopPlayback();
              ensureAudioContextsNonBlocking();
              lastModeToneAtRef.current = performance.now();
              playModeTone(outputAudioCtxRef.current, "listen_start");
              navigator.vibrate?.(35);
              getVoiceMusicAnalyzer().startTurn();
              phaseRef.current = "listening";
              setAccessibleStatus(
                "Music Analysis listening (raw mic). Sing, hum, or speak, then tap once when finished."
              );
              isMicStreamingRef.current = true;
              isVideoStreamingRef.current = true;
              if (videoTimerRef.current === null) {
                startVideoLoop();
              }
              nextWs.send(JSON.stringify({ type: "activity_start" }));
            } catch (err) {
              isMicStreamingRef.current = false;
              phaseRef.current = "idle";
              announceError(err);
            }
          })();
          return;
        }
        const recoverPromise =
          activeMode === "walking"
            ? enterWalkingGuideMode()
            : enterLiveNavigationMode();
        void recoverPromise.catch((err) => {
          isMicStreamingRef.current = false;
          isVideoStreamingRef.current = false;
          stopVideoLoop();
          stopNavLocationProbeTimer();
          phaseRef.current = "idle";
          modeRef.current = "normal";
          announceError(err);
        });
        return;
      }

      if (phaseRef.current !== "listening") {
        stopPlayback();
        ensureAudioContextsNonBlocking();
        lastModeToneAtRef.current = performance.now();
        playModeTone(outputAudioCtxRef.current, "listen_start");
        navigator.vibrate?.(35);
        if (activeMode === "music") {
          getVoiceMusicAnalyzer().startTurn();
          setAccessibleStatus(
            "Music Analysis listening (raw mic). Sing, hum, or speak, then tap once when finished."
          );
        } else {
          setAccessibleStatus("Listening. Speak now, then tap once when finished.");
        }
        phaseRef.current = "listening";
        isMicStreamingRef.current = true;
        isVideoStreamingRef.current = true;
        if (videoTimerRef.current === null) {
          startVideoLoop();
        }
        void captureAndSendVideoFrame(true);
        ws.send(JSON.stringify({ type: "activity_start" }));
        return;
      }

      phaseRef.current = "responding";
      isMicStreamingRef.current = false;
      isVideoStreamingRef.current = true;
      if (videoTimerRef.current === null) {
        startVideoLoop();
      }
      playModeTone(outputAudioCtxRef.current, "listen_stop");
      setAccessibleStatus("Responding...");
      if (activeMode === "music") {
        const summary = getVoiceMusicAnalyzer().finalizeTurn();
        latestSingingSummaryRef.current = summary;
        pushMusicMetricsToServer(true, summary);
        void (async () => {
          await Promise.race([
            captureAndSendVideoFrame(true),
            new Promise<void>((r) => window.setTimeout(r, 120)),
          ]);
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({
                type: "activity_end",
                singingSummary: summary,
                latencyMs: musicLatencyRef.current?.measuredRoundTripMs ?? null,
              })
            );
          }
        })();
      } else {
        void (async () => {
          await Promise.race([
            captureAndSendVideoFrame(true),
            new Promise<void>((r) => window.setTimeout(r, 140)),
          ]);
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: "activity_end" }));
          }
        })();
      }
      return;
    }

    // Normal Mode single-tap flow
    if (phaseRef.current === "idle") {
      void beginNormalListeningTurn().catch((err) => {
        isMicStreamingRef.current = false;
        isVideoStreamingRef.current = false;
        stopVideoLoop();
        phaseRef.current = "idle";
        announceError(err);
      });
      return;
    }

    if (phaseRef.current === "listening") {
      phaseRef.current = "responding";
      isMicStreamingRef.current = false;
      isVideoStreamingRef.current = true;
      playModeTone(outputAudioCtxRef.current, "listen_stop");
      setAccessibleStatus("Responding...");
      void (async () => {
        await Promise.race([
          captureAndSendVideoFrame(true),
          new Promise<void>((r) => window.setTimeout(r, 150)),
        ]);
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: "activity_end" }));
        }
      })();
      return;
    }

    if (phaseRef.current === "responding") {
      stopPlayback();
      const existingStream = mediaStreamRef.current;
      const hasLiveAudio = existingStream
        ?.getAudioTracks()
        .some((track) => track.readyState === "live");

      if (
        wsRef.current &&
        wsRef.current.readyState === WebSocket.OPEN &&
        wsReadyForModeRef.current === "normal" &&
        hasLiveAudio &&
        processorRef.current
      ) {
        ensureAudioContextsNonBlocking();
        lastModeToneAtRef.current = performance.now();
        playModeTone(outputAudioCtxRef.current, "listen_start");
        navigator.vibrate?.(35);
        phaseRef.current = "listening";
        setAccessibleStatus("Listening. Speak now, then tap once when finished.");
        isMicStreamingRef.current = true;
        isVideoStreamingRef.current = true;
        wsRef.current.send(JSON.stringify({ type: "activity_start" }));
        startVideoLoop();
      } else {
        void beginNormalListeningTurn().catch((err) => {
          isMicStreamingRef.current = false;
          isVideoStreamingRef.current = false;
          stopVideoLoop();
          phaseRef.current = "idle";
          announceError(err);
        });
      }
    }
  };

  const handleDoubleTap = () => {
    if (modeRef.current !== "walking") {
      void enterWalkingGuideMode().catch((err) => {
        modeRef.current = "normal";
        isMicStreamingRef.current = false;
        isVideoStreamingRef.current = false;
        stopVideoLoop();
        stopIdleWalkingTimer();
        stopNavLocationProbeTimer();
        phaseRef.current = "idle";
        announceError(err);
      });
    } else {
      void exitWalkingGuideMode();
    }
  };

  const handleTwoFingerDoubleTap = () => {
    lastUserTapAtRef.current = performance.now();
    if (modeRef.current !== "navigation") {
      void enterLiveNavigationMode().catch((err) => {
        modeRef.current = "normal";
        isMicStreamingRef.current = false;
        isVideoStreamingRef.current = false;
        stopVideoLoop();
        stopIdleWalkingTimer();
        stopNavLocationProbeTimer();
        phaseRef.current = "idle";
        announceError(err);
      });
    } else {
      void exitLiveNavigationMode();
    }
  };

  const handleTwoFingerTap = async () => {
    lastUserTapAtRef.current = performance.now();
    ensureAudioContextsNonBlocking();
    try {
      await prewarmPermissionsAndMedia();
      const target = !sensorsRef.current.torchOn;
      const res = await setTorchEnabled(target);
      if (res.success) {
        playSpatialCue(
          outputAudioCtxRef.current,
          target ? "torch_on" : "torch_off"
        );
        navigator.vibrate?.(target ? [45, 35, 45] : 50);
        const msg = target
          ? "టార్చ్ లైట్ ఆన్ చేశాను."
          : "టార్చ్ లైట్ ఆఫ్ చేశాను.";
        setAccessibleStatus(msg);
        void speakAccessibleText(msg);
      } else {
        playModeTone(outputAudioCtxRef.current, "error");
        void speakAccessibleText(
          "ఈ కెమెరాలో ఫ్లాష్‌లైట్ సపోర్ట్ లేదు."
        );
      }
    } catch (err) {
      announceError(err);
    }
  };

  const triggerAiSceneScan = (reason: "manual_scan" | "path_check") => {
    void (async () => {
      try {
        if (
          !navigator.onLine ||
          (Boolean(activePlacePackRef.current) &&
            preferOfflineAtSavedPlaceRef.current)
        ) {
          const query =
            reason === "path_check"
              ? "ముందు దారి ఎలా ఉంది, ఏమైనా అడ్డంకులు ఉన్నాయా?"
              : "నా చుట్టూ ఏముంది, దిశలు ఏమిటి?";
          await answerQuestionOfflineNow(query);
          return;
        }
        await prewarmPermissionsAndMedia();
        const ws = await openOrSwitchWebSocket(modeRef.current);
        wsRef.current = ws;
        await Promise.race([
          captureAndSendVideoFrame(true),
          new Promise<void>((r) => window.setTimeout(r, 220)),
        ]);
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: "scene_alert",
              reason,
              sensors: sensorsRef.current,
            })
          );
        }
      } catch (err) {
        announceError(err);
      }
    })();
  };

  const handleSwipeGesture = (dx: number, dy: number) => {
    lastUserTapAtRef.current = performance.now();
    suppressPointerClickUntilRef.current = performance.now() + 480;
    if (pendingSingleTapTimerRef.current !== null) {
      window.clearTimeout(pendingSingleTapTimerRef.current);
      pendingSingleTapTimerRef.current = null;
    }
    ensureAudioContextsNonBlocking();
    startDeviceSensors();
    stopPlayback();

    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (absY >= absX && dy < 0) {
      // Swipe Up: Location, Area, Compass Facing, Steps & Active Route Summary
      playSpatialCue(outputAudioCtxRef.current, "beacon_info");
      navigator.vibrate?.([35, 40]);
      const s = sensorsRef.current;
      const heading =
        s.compassHeadingDeg != null
          ? `${cardinalDirectionLabel(s.compassHeadingDeg).te} (${Math.round(s.compassHeadingDeg)} డిగ్రీలు)`
          : "కంపాస్ సిద్ధమవుతోంది";
      const area = s.address
        ? `మీరు ఇప్పుడు ${s.address} ప్రాంతంలో ఉన్నారు.`
        : s.latitude != null
          ? "జీపీఎస్ లొకేషన్ సిద్ధంగా ఉంది."
          : "లొకేషన్ పొందడానికి ప్రయత్నిస్తున్నాను.";
      const speedText =
        typeof s.speedKmH === "number" && s.speedKmH >= 2
          ? ` వేగం సుమారు ${s.speedKmH} కిమీ (${s.travelState === "vehicle" ? "వాహనం" : "నడక"}).`
          : "";
      const crossedText =
        s.recentCrossedPlaces && s.recentCrossedPlaces.length > 0
          ? ` ఇప్పుడే దాటినవి: ${s.recentCrossedPlaces.slice(-2).join(", ")}.`
          : "";
      const nearbyText =
        s.nearestPlaces && s.nearestPlaces.length > 0
          ? ` దగ్గరలో: ${s.nearestPlaces.slice(0, 2).join(", ")}.`
          : "";
      const route = activeRouteRef.current;
      const routeText =
        route && s.latitude != null && s.longitude != null
          ? ` గమ్యస్థానం ${route.destinationName}, సుమారు ${Math.round(
              geoDistanceMeters(
                s.latitude,
                s.longitude,
                route.destinationLat,
                route.destinationLon
              )
            )} మీటర్ల దూరంలో ఉంది.`
          : "";
      const stepsText =
        typeof s.stepsCount === "number" && s.stepsCount > 0
          ? ` అడుగులు: ${s.stepsCount}.`
          : "";
      const summary = `${area}${speedText}${crossedText}${nearbyText} మీరు ${heading} వైపు చూస్తున్నారు.${stepsText}${routeText}`;
      setAccessibleStatus(summary);
      void speakAccessibleText(summary);
      return;
    }

    if (absY >= absX && dy > 0) {
      // Swipe Down: Immediate Next Route Step & Live Path Ahead Camera Scan
      playSpatialCue(outputAudioCtxRef.current, "compass_on_course");
      navigator.vibrate?.([40, 30, 40]);
      const route = activeRouteRef.current;
      if (route) {
        const wp = route.waypoints[route.currentStepIndex] ?? route.waypoints[0];
        if (wp) {
          setAccessibleStatus(wp.instruction);
          void speakAccessibleText(wp.instruction);
        }
      }
      triggerAiSceneScan("path_check");
      return;
    }

    if (absX > absY && dx > 0) {
      // Swipe Right: Spatial Stereo Compass Beacon
      pingSpatialCompassBeacon(true);
      return;
    }

    // Swipe Left: Left-to-Right Stereo Surroundings Radar Scan
    playSpatialCue(outputAudioCtxRef.current, "scan_sweep");
    navigator.vibrate?.([30, 40, 30, 40, 30]);
    setAccessibleStatus("Scanning surroundings with camera and spatial audio...");
    triggerAiSceneScan("manual_scan");
  };

  const registerPhysicalTap = () => {
    // Synchronously unlock/resume AudioContexts inside the user gesture
    ensureAudioContextsNonBlocking();

    if (pendingFilePickTypeRef.current) {
      const pType = pendingFilePickTypeRef.current;
      pendingFilePickTypeRef.current = null;
      void handleImportFilesTrigger(pType);
      return;
    }

    // If Gemini requested screen capture and needed a user gesture, trigger it synchronously here
    if (pendingScreenCaptureOnNextTapRef.current) {
      pendingScreenCaptureOnNextTapRef.current = false;
      void ensureDisplayStream()
        .then(async (stream) => {
          if (stream && wsRef.current?.readyState === WebSocket.OPEN) {
            const jpeg = await grabFrameFromDisplayStream(stream);
            if (jpeg) {
              wsRef.current.send(JSON.stringify({ type: "video", data: jpeg }));
            }
          }
        })
        .catch(() => {});
    }

    // Prewarm permissions and WebSocket immediately on first idle tap
    // so the double-tap classification window overlaps cold-start handshakes.
    if (phaseRef.current === "idle") {
      if (!mediaStreamRef.current) {
        void prewarmPermissionsAndMedia().catch(() => {
          // Error surfaced cleanly by beginNormalListeningTurn / enterWalkingGuideMode
        });
      }
      if (!wsRef.current && !wsInFlightRef.current) {
        void openOrSwitchWebSocket(modeRef.current).catch(() => {});
      }
    }

    if (pendingSingleTapTimerRef.current !== null) {
      window.clearTimeout(pendingSingleTapTimerRef.current);
      pendingSingleTapTimerRef.current = null;
      handleDoubleTap();
      return;
    }

    pendingSingleTapTimerRef.current = window.setTimeout(() => {
      pendingSingleTapTimerRef.current = null;
      handleSingleTap();
    }, DOUBLE_TAP_WINDOW_MS);
  };

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    ensureAudioContextsNonBlocking();
    if (event.touches.length > maxTouchesInGestureRef.current) {
      maxTouchesInGestureRef.current = event.touches.length;
    }
    if (event.touches.length === 2 && !twoFingerStartRef.current) {
      twoFingerMovedRef.current = false;
      twoFingerStartRef.current = {
        x: event.touches[0].clientX,
        y: event.touches[0].clientY,
      };
    }
    if (event.touches.length >= 2) {
      clearLongPressTimer();
      suppressPointerClickUntilRef.current = performance.now() + 900;
      if (pendingSingleTapTimerRef.current !== null) {
        window.clearTimeout(pendingSingleTapTimerRef.current);
        pendingSingleTapTimerRef.current = null;
      }
    }
  };

  const handleTouchMove = (event: TouchEvent<HTMLDivElement>) => {
    if (twoFingerStartRef.current && event.touches.length > 0) {
      const dx = event.touches[0].clientX - twoFingerStartRef.current.x;
      const dy = event.touches[0].clientY - twoFingerStartRef.current.y;
      if (dx * dx + dy * dy > 55 * 55) {
        twoFingerMovedRef.current = true;
      }
    }
  };

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    if (event.touches.length > 0) {
      return;
    }
    const peakTouches = maxTouchesInGestureRef.current;
    const twoMoved = twoFingerMovedRef.current;
    maxTouchesInGestureRef.current = 0;
    twoFingerStartRef.current = null;
    twoFingerMovedRef.current = false;

    if (peakTouches >= 2) {
      clearLongPressTimer();
      suppressPointerClickUntilRef.current = performance.now() + 650;
      if (pendingSingleTapTimerRef.current !== null) {
        window.clearTimeout(pendingSingleTapTimerRef.current);
        pendingSingleTapTimerRef.current = null;
      }
    }

    if (peakTouches === 2 && !twoMoved) {
      if (pendingTwoFingerTapTimerRef.current !== null) {
        clearPendingTwoFingerTapTimer();
        handleTwoFingerDoubleTap();
      } else {
        pendingTwoFingerTapTimerRef.current = window.setTimeout(() => {
          pendingTwoFingerTapTimerRef.current = null;
          void handleTwoFingerTap();
        }, TWO_FINGER_DOUBLE_TAP_WINDOW_MS);
      }
    } else if (peakTouches >= 3) {
      clearPendingTwoFingerTapTimer();
    }
  };

  const handleTouchCancel = () => {
    clearLongPressTimer();
    clearPendingTwoFingerTapTimer();
    longPressFiredRef.current = false;
    maxTouchesInGestureRef.current = 0;
    twoFingerStartRef.current = null;
    twoFingerMovedRef.current = false;
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary) {
      clearLongPressTimer();
      suppressPointerClickUntilRef.current = performance.now() + 700;
      return;
    }
    ensureAudioContextsNonBlocking();
    pointerDownRef.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    };
    clearLongPressTimer();
    longPressFiredRef.current = false;
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressFiredRef.current = true;
      suppressPointerClickUntilRef.current = performance.now() + 900;
      handleVoiceCloneHold();
    }, LONG_PRESS_HOLD_MS);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = pointerDownRef.current;
    if (!start || !event.isPrimary || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (dx * dx + dy * dy > 30 * 30) {
      clearLongPressTimer();
    }
  };

  const handlePointerCancel = () => {
    clearLongPressTimer();
    longPressFiredRef.current = false;
    pointerDownRef.current = null;
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    clearLongPressTimer();
    const start = pointerDownRef.current;
    pointerDownRef.current = null;
    if (!event.isPrimary) return;
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      suppressPointerClickUntilRef.current = performance.now() + 500;
      return;
    }
    if (performance.now() < suppressPointerClickUntilRef.current) return;
    if (start && start.id === event.pointerId) {
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      const distSq = dx * dx + dy * dy;
      if (distSq >= 75 * 75) {
        handleSwipeGesture(dx, dy);
        return;
      }
      if (distSq > 44 * 44) {
        return;
      }
    }
    lastPointerUpAtRef.current = performance.now();
    registerPhysicalTap();
  };

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    if (performance.now() < suppressPointerClickUntilRef.current) return;
    // Only handle synthetic/screen-reader/keyboard clicks (detail === 0)
    // or clicks long after pointerup, so one physical tap never counts as a double-tap.
    if (
      event.detail !== 0 &&
      performance.now() - lastPointerUpAtRef.current < 480
    ) {
      return;
    }
    registerPhysicalTap();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      registerPhysicalTap();
    } else if (event.key === "v" || event.key === "V") {
      event.preventDefault();
      handleVoiceCloneHold();
    } else if (event.key === "m" || event.key === "M") {
      event.preventDefault();
      handleDoubleTap();
    } else if (event.key === "n" || event.key === "N") {
      event.preventDefault();
      handleTwoFingerDoubleTap();
    } else if (event.key === "f" || event.key === "F") {
      event.preventDefault();
      void handleTwoFingerTap();
    } else if (event.key === "c" || event.key === "C" || event.key === "ArrowRight") {
      event.preventDefault();
      handleSwipeGesture(120, 0);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      handleSwipeGesture(0, -120);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      handleSwipeGesture(0, 120);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      handleSwipeGesture(-120, 0);
    }
  };

  useEffect(() => {
    void testConnection();
    void (async () => {
      const initialInviteCode =
        typeof window !== "undefined"
          ? parseInviteCodeFromInputOrUrl(window.location.search)
          : "";
      const [localSess, localPlaces, liveSettings, inviteRec] = await Promise.all([
        loadLocalSessions(),
        loadLocalPlacePacks(),
        loadPublicAppSettings(),
        initialInviteCode
          ? verifyPrivateAccessLink(initialInviteCode).catch(() => null)
          : Promise.resolve(null),
      ]);
      savedSessionsRef.current = localSess;
      setSavedSessions(localSess);
      previousSessionsSummaryRef.current =
        buildCrossSessionMemorySummary(localSess);

      placePacksRef.current = localPlaces;
      setPlacePacks(localPlaces);
      evaluateDownloadedPlaceMatch();

      publicAppSettingsRef.current = liveSettings;
      setPublicAppSettings(liveSettings);
      if (liveSettings.activeInviteCode) {
        setPrivateLinkSlugInput((prev) => prev || liveSettings.activeInviteCode);
      }
      if (initialInviteCode) {
        setIncomingInviteCode(initialInviteCode);
        setVerifiedInviteRecord(inviteRec);
      }
      setInviteVerificationDone(true);
      if (typeof document !== "undefined") {
        document.title = liveSettings.appTitle;
      }
    })();

    const unsubPublicSettings = subscribePublicAppSettings((nextSettings) => {
      publicAppSettingsRef.current = nextSettings;
      setPublicAppSettings(nextSettings);
      if (typeof document !== "undefined") {
        document.title = nextSettings.appTitle;
      }
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "app_settings_update",
            appTitle: nextSettings.appTitle,
            customSystemPrompt: nextSettings.customSystemPrompt,
            publicAppUrl: nextSettings.publicAppUrl,
          })
        );
      }
    });

    const unsubAuth = initAuth(
      (user) => {
        setNeedsAuth(false);
        setGoogleUserEmail(user.email || user.displayName || "Signed in");
      },
      () => {
        setNeedsAuth(true);
      },
      (fbUser) => {
        firebaseUserRef.current = fbUser;
        setFirebaseUser(fbUser);
        if (fbUser) {
          setGoogleUserEmail(fbUser.email || fbUser.displayName || "Signed in");
          void (async () => {
            try {
              const idToken = await fbUser.getIdToken().catch(() => null);
              firebaseIdTokenRef.current = idToken;

              const [syncedSess, syncedPlaces, localOwnerCheck] =
                await Promise.all([
                  syncSessionsWithFirestore(fbUser),
                  syncPlacePacksWithFirestore(fbUser),
                  checkIsVerifiedAppOwner(fbUser),
                ]);

              let verifiedOwner = localOwnerCheck;
              if (idToken) {
                try {
                  const verifyRes = await fetch("/api/owner/verify", {
                    method: "POST",
                    headers: { Authorization: `Bearer ${idToken}` },
                  });
                  if (verifyRes.ok) {
                    const verifyJson = (await verifyRes.json()) as {
                      isOwner?: boolean;
                    };
                    verifiedOwner = Boolean(
                      verifyJson.isOwner || localOwnerCheck
                    );
                  }
                } catch {
                  // Offline fallback uses verified Firebase email/doc check
                }
              }

              isAppOwnerRef.current = verifiedOwner;
              setIsAppOwner(verifiedOwner);

              if (wsRef.current?.readyState === WebSocket.OPEN) {
                wsRef.current.send(
                  JSON.stringify({
                    type: "auth_state",
                    firebaseIdToken: idToken,
                    isAppOwner: verifiedOwner,
                  })
                );
              }

              if (verifiedOwner) {
                const [studioCfg, owners, modReqs, privateLinks] = await Promise.all([
                  loadOwnerStudioConfig().catch(
                    () => DEFAULT_OWNER_STUDIO_CONFIG
                  ),
                  listAppOwners().catch(() => [] as AppOwnerRecord[]),
                  listOwnerModificationRequests(fbUser).catch(
                    () => [] as OwnerModificationRequest[]
                  ),
                  listPrivateAccessLinks().catch(
                    () => [] as PrivateAccessLinkRecord[]
                  ),
                ]);
                ownerStudioConfigRef.current = studioCfg;
                setOwnerStudioConfig(studioCfg);
                setAppOwnersList(owners);
                setOwnerModRequests(modReqs);
                setPrivateLinksList(privateLinks);
                const preferredLink =
                  privateLinks.find(
                    (l) =>
                      l.linkId === publicAppSettingsRef.current.activeInviteCode
                  ) ||
                  privateLinks.find((l) => l.isActive) ||
                  privateLinks[0];
                if (preferredLink) {
                  setPrivateLinkSlugInput(preferredLink.linkId);
                  setPrivateLinkLabelInput(preferredLink.label);
                  setPrivateLinkGreetingInput(preferredLink.customGreetingTe);
                }
              } else {
                setAppOwnersList([]);
                setOwnerModRequests([]);
                setPrivateLinksList([]);
              }

              savedSessionsRef.current = syncedSess;
              setSavedSessions(syncedSess);
              previousSessionsSummaryRef.current =
                buildCrossSessionMemorySummary(syncedSess);

              placePacksRef.current = syncedPlaces;
              setPlacePacks(syncedPlaces);
              evaluateDownloadedPlaceMatch();

              await syncUserProfileInFirestore(
                fbUser,
                syncedSess.length,
                syncedPlaces.length
              );
            } catch {
              // Keep local IndexedDB sessions & place packs active cleanly
            }
          })();
        } else {
          firebaseIdTokenRef.current = null;
          isAppOwnerRef.current = false;
          setIsAppOwner(false);
          setAppOwnersList([]);
          setOwnerModRequests([]);
          setGoogleUserEmail(null);
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({
                type: "auth_state",
                firebaseIdToken: null,
                isAppOwner: false,
              })
            );
          }
        }
      }
    );

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        if (
          modeRef.current === "walking" ||
          modeRef.current === "navigation" ||
          modeRef.current === "music"
        ) {
          wakeLockRef.current = null;
          void requestWakeLock();
        }
      } else if (conversationLogRef.current.length >= 2) {
        void saveCurrentConversationSession().catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      unsubPublicSettings();
      unsubAuth();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (conversationLogRef.current.length >= 2) {
        void saveCurrentConversationSession().catch(() => {});
      }
      if (pendingSingleTapTimerRef.current !== null) {
        window.clearTimeout(pendingSingleTapTimerRef.current);
      }
      clearPendingTwoFingerTapTimer();
      clearLongPressTimer();
      for (const id of activeTimersRef.current) {
        window.clearTimeout(id);
      }
      activeTimersRef.current.clear();
      micChunkSubscribersRef.current.clear();

      isMicStreamingRef.current = false;
      isVideoStreamingRef.current = false;
      stopVideoLoop();
      stopSurroundings1sCaptureLoop();
      stopIdleWalkingTimer();
      stopNavLocationProbeTimer();
      stopPlayback();
      void releaseWakeLock();

      if (geoWatchIdRef.current !== null && "geolocation" in navigator) {
        navigator.geolocation.clearWatch(geoWatchIdRef.current);
        geoWatchIdRef.current = null;
      }
      sensorCleanupRef.current?.();

      if (wsKeepaliveTimerRef.current !== null) {
        window.clearInterval(wsKeepaliveTimerRef.current);
        wsKeepaliveTimerRef.current = null;
      }
      if (wsRef.current) {
        detachAndCloseSocket(wsRef.current);
        wsRef.current = null;
      }
      teardownMediaCapture();
      if (displayStreamRef.current) {
        for (const t of displayStreamRef.current.getTracks()) {
          t.stop();
        }
        displayStreamRef.current = null;
      }
      if (inputAudioCtxRef.current) {
        void inputAudioCtxRef.current.close();
        inputAudioCtxRef.current = null;
      }
      if (outputAudioCtxRef.current) {
        void outputAudioCtxRef.current.close();
        outputAudioCtxRef.current = null;
      }
    };
  }, []);

  const stopGesturePropagation = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
  };

  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    try {
      const res = await googleSignIn();
      if (res) {
        setNeedsAuth(false);
        setGoogleUserEmail(res.user.email || res.user.displayName || "Signed in");
        setAccessibleStatus("Signed in with Google for Contacts and YouTube access.");
      }
    } catch (err) {
      announceError(err);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const refreshLocalSurroundingsCards = (recentSceneNote?: string | null) => {
    const s = sensorsRef.current;
    const metrics = getVoiceMusicAnalyzer().getMetrics();
    const route = activeRouteRef.current;
    const nextWp = route
      ? route.waypoints[route.currentStepIndex] ?? route.waypoints[0]
      : null;
    const liveCards = buildLiveSensorTouchCards({
      address: s.address,
      latitude: s.latitude,
      longitude: s.longitude,
      accuracyMeters: s.accuracyMeters,
      compassHeadingDeg: s.compassHeadingDeg,
      compassLabelTe:
        s.compassHeadingDeg != null
          ? cardinalDirectionLabel(s.compassHeadingDeg).te
          : null,
      speedKmH: s.speedKmH,
      travelState: s.travelState,
      nearestPlaces: latestNearestPlacesRef.current,
      recentCrossedPlaces: s.recentCrossedPlaces,
      ambientLight: s.lightLevel,
      micRmsDb:
        modeRef.current === "music" ? metrics.rmsDb : micRollingRmsDbRef.current,
      isSinging: metrics.isSinging,
      detectedNote: metrics.noteName,
      detectedSwara: metrics.swara,
      detectedBpm: metrics.detectedBpm,
      toneQuality: metrics.toneQuality,
      recentSceneNote,
      activeRouteDest: route?.destinationName ?? null,
      nextRouteStep: nextWp?.instruction ?? null,
      userName: getResolvedUserName(),
    });
    setTouchCards((prev) => {
      const nonLive = prev.filter((c) => !c.id.startsWith("live_"));
      return [...liveCards, ...nonLive];
    });
  };

  const handleSelectTouchCard = (card: TouchIconCard | null) => {
    setOpenTouchCard(card);
    if (!card) {
      setMiniHistory([]);
      return;
    }
    setMiniHistory([
      {
        id: `init_${card.id}`,
        role: "ai",
        textTe: card.starterReplyTe,
        exampleTe: card.exampleTe,
        insightTag: card.insightSeed,
      },
    ]);
  };

  const handleToggleCollectInsight = (
    cardTitleTe: string,
    category: TouchCardCategory,
    noteTe: string
  ) => {
    setCollectedInsights((prev) => {
      const exists = prev.some(
        (i) => i.cardTitleTe === cardTitleTe && i.noteTe === noteTe
      );
      if (exists) {
        return prev.filter(
          (i) => !(i.cardTitleTe === cardTitleTe && i.noteTe === noteTe)
        );
      }
      return [
        {
          id: `ins_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          cardTitleTe,
          category,
          noteTe,
          collectedAtMs: Date.now(),
        },
        ...prev,
      ];
    });
  };

  const handleGenerateTopicCards = async (
    rawTopic: string,
    category: TouchCardCategory
  ) => {
    const clean = rawTopic.trim();
    if (!clean) return;
    setIsGeneratingCards(true);
    setActiveTouchCategory(category);
    try {
      const s = sensorsRef.current;
      const metrics = getVoiceMusicAnalyzer().getMetrics();
      if (!navigator.onLine) {
        const offlineCard: TouchIconCard = {
          id: `offline_topic_${Date.now()}`,
          category,
          source: category === "help" ? "help" : category === "travel" ? "location" : "study",
          icon: category === "travel" ? "mapPin" : "sparkles",
          titleTe: clean,
          subtitleTe: "ఆఫ్‌లైన్ ఇన్‌స్టంట్ కార్డ్",
          metaText: `${category} · ఆఫ్‌లైన్`,
          starterReplyTe: `${getResolvedUserName()}, "${clean}" గురించి ప్రాథమిక పాయింట్ చెప్తాను నాన్నా — ఇంటర్నెట్ వచ్చిన వెంటనే ఇంకా వివరంగా క్విజ్ & ఉదాహరణలు తెద్దాం!`,
          quickReplies: ["చిన్న ఉదాహరణ చెప్పు", "ఈ పాయింట్ సేవ్ చెయ్"],
          insightSeed: `${clean} — ఆఫ్‌లైన్ నోట్ సేవ్ చేయబడింది.`,
          createdAtMs: Date.now(),
        };
        setTouchCards((prev) => [offlineCard, ...prev]);
        handleSelectTouchCard(offlineCard);
        setTopicInput("");
        return;
      }

      const res = await fetch("/api/explore/cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: clean,
          category,
          jpegBase64:
            category === "surroundings" || category === "travel"
              ? latestCapturedJpegRef.current
              : null,
          ambientMicNote: metrics.isSinging
            ? `Singing ${metrics.swara || metrics.noteName || ""} (${metrics.rmsDb} dB)`
            : `Mic ${micRollingRmsDbRef.current} dB`,
          latitude: s.latitude,
          longitude: s.longitude,
          accuracyMeters: s.accuracyMeters,
          compassHeadingDeg: s.compassHeadingDeg,
          address: s.address,
          nearbyPlaces: s.nearestPlaces,
          userName: getResolvedUserName(),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        cards?: TouchIconCard[];
        resolvedAddress?: string;
      };
      if (json.resolvedAddress && !sensorsRef.current.address) {
        sensorsRef.current.address = json.resolvedAddress;
      }
      if (json.ok && Array.isArray(json.cards) && json.cards.length > 0) {
        setTouchCards((prev) => [...json.cards!, ...prev].slice(0, 36));
        setTopicInput("");
        handleSelectTouchCard(json.cards[0]);
      }
    } catch (err) {
      announceError(err);
    } finally {
      setIsGeneratingCards(false);
    }
  };

  const handleScanSurroundingsToCards = async () => {
    setIsGeneratingCards(true);
    setActiveTouchCategory("surroundings");
    ensureAudioContextsNonBlocking();
    try {
      await prewarmPermissionsAndMedia().catch(() => {});
      ensureLocationStarted();
      const cam = mediaStreamRef.current
        ? await captureLocalCameraSnapshot().catch(() => ({
            jpegBase64: latestCapturedJpegRef.current,
            avgLuma: sensorsRef.current.avgLuma,
            visualVec: latestVisualVecRef.current,
          }))
        : {
            jpegBase64: latestCapturedJpegRef.current,
            avgLuma: sensorsRef.current.avgLuma,
            visualVec: latestVisualVecRef.current,
          };

      refreshLocalSurroundingsCards();
      setSensorVersion((v) => v + 1);

      if (!navigator.onLine) {
        const offlineAnswer = activePlacePackRef.current
          ? answerOfflineRequest("నా చుట్టూ ఏముంది?", {
              placePack: activePlacePackRef.current,
              sessions: savedSessionsRef.current,
              latestSnapshot:
                surroundingsTimelineRef.current[
                  surroundingsTimelineRef.current.length - 1
                ] ?? null,
              files: managedFilesRef.current,
              isOnline: false,
            })
          : null;
        if (offlineAnswer) {
          refreshLocalSurroundingsCards(offlineAnswer);
        }
        setAccessibleStatus("Updated live camera, mic, and GPS touch cards offline.");
        return;
      }

      const s = sensorsRef.current;
      const metrics = getVoiceMusicAnalyzer().getMetrics();
      const res = await fetch("/api/explore/cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: "చుట్టుపక్కల కెమెరా, మైక్ శబ్దం, లొకేషన్ కార్డులు",
          category: "surroundings",
          jpegBase64: cam.jpegBase64 ?? latestCapturedJpegRef.current,
          ambientMicNote: metrics.isSinging
            ? `Singing detected (${metrics.swara || metrics.noteName || ""}, ${metrics.rmsDb} dB)`
            : `Mic level ${micRollingRmsDbRef.current} dB`,
          latitude: s.latitude,
          longitude: s.longitude,
          accuracyMeters: s.accuracyMeters,
          compassHeadingDeg: s.compassHeadingDeg,
          address: s.address,
          nearbyPlaces: s.nearestPlaces,
          userName: getResolvedUserName(),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        cards?: TouchIconCard[];
        resolvedAddress?: string;
      };
      if (json.resolvedAddress && !sensorsRef.current.address) {
        sensorsRef.current.address = json.resolvedAddress;
      }
      if (json.ok && Array.isArray(json.cards) && json.cards.length > 0) {
        setTouchCards((prev) => {
          const filtered = prev.filter(
            (c) => !c.id.startsWith("gen_") || c.category !== "surroundings"
          );
          return [...json.cards!, ...filtered].slice(0, 36);
        });
        setAccessibleStatus(
          `Scanned surroundings into ${json.cards.length} interactive touch cards.`
        );
      }
    } catch (err) {
      announceError(err);
    } finally {
      setIsGeneratingCards(false);
    }
  };

  const handleSendMiniStep = async (promptText: string) => {
    const activeCard = openTouchCardRef.current;
    if (!activeCard) return;
    const clean = promptText.trim();
    if (!clean) return;

    const userMsg: MiniSessionMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      textTe: clean,
    };
    const nextHist = [...miniHistoryRef.current, userMsg];
    setMiniHistory(nextHist);
    setMiniStepLoading(true);
    try {
      if (!navigator.onLine) {
        const fb = buildOfflineStepFallbackReply({
          card: activeCard,
          userPrompt: clean,
          userName: getResolvedUserName(),
        });
        setMiniHistory((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: "ai",
            textTe: fb.replyTe,
            exampleTe: fb.exampleTe,
            insightTag: fb.insightTag,
          },
        ]);
        return;
      }

      const s = sensorsRef.current;
      const res = await fetch("/api/explore/step", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardTitleTe: activeCard.titleTe,
          cardCategory: activeCard.category,
          history: nextHist.map((m) => ({ role: m.role, textTe: m.textTe })),
          userMessage: clean,
          jpegBase64:
            activeCard.source === "camera" ? latestCapturedJpegRef.current : null,
          sensorSummary: `${s.address || ""} (${s.travelState || "stationary"}, light: ${s.lightLevel || "normal"})`,
          userName: getResolvedUserName(),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        replyTe?: string;
        exampleTe?: string;
        followUpChoices?: string[];
        insightTag?: string;
        quiz?: TouchIconCard["quiz"];
      };
      const aiMsg: MiniSessionMessage = {
        id: `a_${Date.now()}`,
        role: "ai",
        textTe:
          json.replyTe ||
          `బాగుంది ${getResolvedUserName()}! దీన్ని ఇంకో చిన్న కోణంలో చూద్దాం నాన్నా.`,
        exampleTe: json.exampleTe,
        insightTag: json.insightTag,
      };
      setMiniHistory((prev) => [...prev, aiMsg]);
      if (Array.isArray(json.followUpChoices) && json.followUpChoices.length > 0) {
        setOpenTouchCard((prev) =>
          prev
            ? {
                ...prev,
                quickReplies: json.followUpChoices!,
                quiz: json.quiz ?? prev.quiz,
              }
            : null
        );
      }
      appendConversationLog("user", `[${activeCard.titleTe}] ${clean}`);
      appendConversationLog("ai", aiMsg.textTe);
    } catch {
      const fb = buildOfflineStepFallbackReply({
        card: activeCard,
        userPrompt: clean,
        userName: getResolvedUserName(),
      });
      setMiniHistory((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: "ai",
          textTe: fb.replyTe,
          exampleTe: fb.exampleTe,
          insightTag: fb.insightTag,
        },
      ]);
    } finally {
      setMiniStepLoading(false);
    }
  };

  const handleGenerateStructuredSummary = async () => {
    setSummaryDrawerOpen(true);
    setSummaryLoading(true);
    try {
      const insights = collectedInsightsRef.current;
      const placeName =
        activePlacePackRef.current?.name || sensorsRef.current.address || null;
      const uName = getResolvedUserName();
      if (!navigator.onLine || insights.length === 0) {
        setSummaryResult(buildLocalStructuredSummary(insights, placeName, uName));
        return;
      }
      const res = await fetch("/api/explore/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          insights: insights.map((i) => ({
            cardTitleTe: i.cardTitleTe,
            category: i.category,
            noteTe: i.noteTe,
          })),
          placeName,
          recentTurns: conversationLogRef.current
            .slice(-8)
            .map((e) => `${e.speaker}: ${e.text}`),
          userName: uName,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        titleTe?: string;
        openingTe?: string;
        studyTakeaways?: string[];
        surroundingsNotes?: string[];
        nextStepsTe?: string[];
      };
      if (json.ok) {
        const lines: string[] = [
          json.titleTe || "సెషన్ సారాంశం",
          json.openingTe || "",
          ...(json.studyTakeaways ?? []).map((x) => `• ${x}`),
          ...(json.surroundingsNotes ?? []).map((x) => `• ${x}`),
          ...(json.nextStepsTe ?? []).map((x) => `→ ${x}`),
        ].filter(Boolean);
        setSummaryResult({
          titleTe: json.titleTe || "సెషన్ సారాంశం",
          openingTe: json.openingTe || `చాలా బాగుంది ${uName} నాన్నా!`,
          studyTakeaways: json.studyTakeaways ?? [],
          surroundingsNotes: json.surroundingsNotes ?? [],
          nextStepsTe: json.nextStepsTe ?? [],
          fullTextTe: lines.join("\n"),
          generatedAtMs: Date.now(),
        });
      } else {
        setSummaryResult(buildLocalStructuredSummary(insights, placeName, uName));
      }
    } catch {
      setSummaryResult(
        buildLocalStructuredSummary(
          collectedInsightsRef.current,
          activePlacePackRef.current?.name || sensorsRef.current.address || null,
          getResolvedUserName()
        )
      );
    } finally {
      setSummaryLoading(false);
    }
  };

  const handleSaveSummaryToAccount = async () => {
    const activeSum =
      summaryResult ??
      buildLocalStructuredSummary(
        collectedInsightsRef.current,
        activePlacePackRef.current?.name || sensorsRef.current.address || null,
        getResolvedUserName()
      );
    setSummaryResult(activeSum);
    appendConversationLog("ai", activeSum.fullTextTe, {
      details: "Tap-to-Summarize Summary",
    });
    try {
      await saveCurrentConversationSession(activeSum.titleTe, false);
      setSummaryDrawerOpen(false);
      setActiveModal("sessions");
    } catch (err) {
      announceError(err);
    }
  };

  const handleRunHelpAction = (
    actionId: NonNullable<WalkthroughStep["actionId"]>
  ) => {
    if (actionId === "toggle_torch") {
      void setTorchEnabled(!sensorsRef.current.torchOn);
    } else if (actionId === "open_places") {
      setOpenTouchCard(null);
      setActiveModal("places");
    } else if (actionId === "open_contacts") {
      setOpenTouchCard(null);
      setActiveModal("contacts");
    } else if (actionId === "open_files") {
      setOpenTouchCard(null);
      setActiveModal("files");
    } else if (actionId === "open_youtube") {
      setOpenTouchCard(null);
      setActiveModal("youtube");
    } else if (actionId === "ping_compass") {
      ensureAudioContextsNonBlocking();
      pingSpatialCompassBeacon(true);
    } else if (actionId === "scan_surroundings") {
      setOpenTouchCard(null);
      void handleScanSurroundingsToCards();
    }
  };

  const handleSwitchUiMode = (target: AppMode) => {
    if (target === "walking") {
      if (modeRef.current !== "walking") {
        void enterWalkingGuideMode().catch((e) => announceError(e));
      }
    } else if (target === "navigation") {
      if (modeRef.current !== "navigation") {
        void enterLiveNavigationMode().catch((e) => announceError(e));
      }
    } else if (target === "music") {
      if (modeRef.current !== "music") {
        void (async () => {
          modeRef.current = "music";
          stopIdleWalkingTimer();
          stopNavLocationProbeTimer();
          stopPlayback();
          ensureAudioContextsNonBlocking();
          playModeTone(outputAudioCtxRef.current, "music_on");
          navigator.vibrate?.([35, 45, 35, 45]);
          await Promise.all([
            prewarmPermissionsAndMedia().catch(() => {}),
            openOrSwitchWebSocket("music"),
          ]);
          await calibrateMusicLatency().catch(() => null);
          phaseRef.current = "idle";
          setAccessibleStatus(
            "Music analysis mode active (raw microphone active, playback disabled)."
          );
        })().catch((e) => announceError(e));
      }
    } else {
      if (modeRef.current === "walking") {
        void exitWalkingGuideMode().catch((e) => announceError(e));
      } else if (modeRef.current === "navigation") {
        void exitLiveNavigationMode().catch((e) => announceError(e));
      } else if (modeRef.current === "music") {
        void (async () => {
          modeRef.current = "normal";
          isMicStreamingRef.current = false;
          stopPlayback();
          ensureAudioContextsNonBlocking();
          playModeTone(outputAudioCtxRef.current, "music_off");
          phaseRef.current = "idle";
          setAccessibleStatus("Normal companion mode active.");
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            await openOrSwitchWebSocket("normal").catch(() => {});
          }
        })().catch((e) => announceError(e));
      }
    }
    setUiAppMode(target);
  };

  useEffect(() => {
    const syncTimer = window.setInterval(() => {
      if (modeRef.current !== uiAppMode) {
        setUiAppMode(modeRef.current);
      }
      if (phaseRef.current !== uiVoicePhase) {
        setUiVoicePhase(phaseRef.current);
      }
    }, 350);
    return () => window.clearInterval(syncTimer);
  }, [uiAppMode, uiVoicePhase]);

  const activeRouteInfo = (() => {
    const r = activeRouteRef.current;
    const s = sensorsRef.current;
    if (!r) return null;
    const wp = r.waypoints[r.currentStepIndex] ?? r.waypoints[0];
    const rem =
      s.latitude != null && s.longitude != null
        ? Math.round(
            geoDistanceMeters(
              s.latitude,
              s.longitude,
              r.destinationLat,
              r.destinationLon
            )
          )
        : r.walkingDistanceMeters;
    return {
      destinationName: r.destinationName,
      nextStep: wp?.instruction || `Continue toward ${r.destinationName}`,
      remainingMeters: rem,
    };
  })();

  const effectiveShareUrl = getEffectiveShareUrl();
  const effectiveWelcomeBannerTe =
    verifiedInviteRecord?.isActive && verifiedInviteRecord.customGreetingTe
      ? verifiedInviteRecord.customGreetingTe
      : publicAppSettings.welcomeBannerTe;
  const isPrivateGateBlocked = Boolean(
    inviteVerificationDone &&
      publicAppSettings.privateLinkOnly &&
      !isAppOwner &&
      !(verifiedInviteRecord && verifiedInviteRecord.isActive)
  );

  if (isPrivateGateBlocked) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-amber-700/60 bg-zinc-900/90 p-6 space-y-4">
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-amber-300">
              {publicAppSettings.appTitle}
            </h1>
            <p className="text-sm text-zinc-200 leading-relaxed">
              ఈ యాప్ ఓపెన్ చేయడానికి యజమాని పంపిన యాక్టివ్ ప్రైవేట్ లింక్ (WhatsApp / షేర్ లింక్) అవసరం.
            </p>
            <p className="text-xs text-zinc-400">
              Open using the full private link shared by the app owner, or paste the invite link/code below.
            </p>
          </div>

          <div className="space-y-2">
            <input
              type="text"
              value={visitorGateInput}
              onChange={(e) => setVisitorGateInput(e.target.value)}
              placeholder="Paste WhatsApp invite link or 10+ char code..."
              aria-label="Private invite link or code"
              className="w-full px-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-700 text-sm text-zinc-100"
            />
            <button
              type="button"
              onClick={() => {
                void verifyAndApplyInviteCode(visitorGateInput);
              }}
              className="w-full min-h-[44px] rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-600"
            >
              ప్రైవేట్ లింక్‌తో ఓపెన్ చేయండి (Open with Link)
            </button>
            {visitorGateError && (
              <p className="text-xs text-red-300">{visitorGateError}</p>
            )}
          </div>

          <div className="pt-2 border-t border-zinc-800 flex items-center justify-between gap-2">
            <span className="text-xs text-zinc-400">Are you the app owner?</span>
            <button
              type="button"
              disabled={isLoggingIn}
              onClick={() => {
                void handleGoogleLogin();
              }}
              className="px-3.5 py-2 rounded-lg bg-amber-600 text-black text-xs font-bold hover:bg-amber-500 disabled:opacity-50"
            >
              {isLoggingIn ? "Signing in..." : "Owner Sign In"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-sensor-v={sensorVersion}
      className={
        gesturePadMode
          ? "fixed inset-0 bg-black select-none touch-manipulation overflow-hidden"
          : "min-h-screen bg-zinc-950 text-zinc-100"
      }
    >
      <video
        ref={videoRef}
        muted
        playsInline
        autoPlay
        onLoadedData={() => {
          if (isVideoStreamingRef.current) {
            void captureAndSendVideoFrame();
          }
        }}
        aria-hidden="true"
        className="fixed top-0 left-0 w-80 h-60 opacity-0 pointer-events-none z-0"
      />
      <input
        ref={fileInputRef}
        type="file"
        multiple
        onChange={(e) => {
          void handleHiddenFileInputChange(e);
        }}
        aria-hidden="true"
        tabIndex={-1}
        className="hidden"
      />
      <a
        ref={actionLinkRef}
        href="#action"
        aria-hidden="true"
        tabIndex={-1}
        className="fixed w-px h-px opacity-0 pointer-events-none"
      />
      <div className="sr-only" role="status" aria-live="polite">
        {accessibleStatus}
      </div>

      {!gesturePadMode ? (
        <TouchCompanionView
          appTitle={publicAppSettings.appTitle}
          userName={resolvedUserName}
          welcomeBannerTe={effectiveWelcomeBannerTe}
          accentTheme={publicAppSettings.accentTheme}
          isOnline={isOnline}
          voicePhase={uiVoicePhase}
          appMode={uiAppMode}
          statusText={accessibleStatus}
          cards={touchCards}
          activeCategory={activeTouchCategory}
          onChangeCategory={setActiveTouchCategory}
          isGeneratingCards={isGeneratingCards}
          topicInput={topicInput}
          onChangeTopicInput={setTopicInput}
          onGenerateTopicCards={(t, cat) => {
            void handleGenerateTopicCards(t, cat);
          }}
          onScanSurroundingsToCards={() => {
            void handleScanSurroundingsToCards();
          }}
          openCard={openTouchCard}
          onSelectCard={handleSelectTouchCard}
          miniHistory={miniHistory}
          miniStepLoading={miniStepLoading}
          onSendMiniStep={(txt) => {
            void handleSendMiniStep(txt);
          }}
          onSpeakText={(txt) => {
            void speakAccessibleText(txt);
          }}
          collectedInsights={collectedInsights}
          onToggleCollectInsight={handleToggleCollectInsight}
          travelAlert={travelAlert}
          onDismissTravelAlert={() => setTravelAlert(null)}
          gpsAccuracyMeters={sensorsRef.current.accuracyMeters}
          currentAddress={sensorsRef.current.address}
          compassLabelTe={
            sensorsRef.current.compassHeadingDeg != null
              ? cardinalDirectionLabel(sensorsRef.current.compassHeadingDeg).te
              : null
          }
          speedKmH={sensorsRef.current.speedKmH}
          activeRouteInfo={activeRouteInfo}
          summaryDrawerOpen={summaryDrawerOpen}
          onSetSummaryDrawerOpen={setSummaryDrawerOpen}
          summaryResult={summaryResult}
          summaryLoading={summaryLoading}
          onGenerateStructuredSummary={() => {
            void handleGenerateStructuredSummary();
          }}
          onSaveSummaryToAccount={() => {
            void handleSaveSummaryToAccount();
          }}
          onEnterGestureMode={() => {
            setGesturePadMode(true);
            setAccessibleStatus(
              "Pure-Black Gesture Pad active. Single tap to talk, double tap for walking guide."
            );
          }}
          onTapToTalk={() => {
            ensureAudioContextsNonBlocking();
            handleSingleTap();
          }}
          onSwitchMode={handleSwitchUiMode}
          onRunHelpAction={handleRunHelpAction}
          onOpenModal={(m) => {
            if (m === "contacts" && !needsAuth && contactsList.length === 0) {
              void searchContactsByPronouncedName("");
            }
            if (m === "youtube" && !needsAuth && youtubeVideos.length === 0) {
              void loadYoutubeHistoryAndTaste();
            }
            if (m === "share") setCopiedShareMsg("");
            if (m === "owner") setOwnerFeedbackMsg("");
            setActiveModal(m);
          }}
          onImportFiles={() => {
            void handleImportFilesTrigger("file");
          }}
          onExportChat={() => {
            buildAndExportConversation({
              includeText: true,
              includeAudio: true,
              openModal: true,
            });
          }}
          onSaveSession={() => {
            void saveCurrentConversationSession().catch((e) => announceError(e));
          }}
          managedFilesCount={managedFiles.length}
          placePacksCount={placePacks.length}
          activePlaceName={activePlacePack?.name ?? null}
          savedSessionsCount={savedSessions.length}
          needsAuth={needsAuth}
          googleUserEmail={googleUserEmail}
          firebaseConnected={Boolean(firebaseUser)}
          isLoggingIn={isLoggingIn}
          onGoogleLogin={() => {
            void handleGoogleLogin();
          }}
          onLogout={() => {
            void logout();
          }}
          isAppOwner={isAppOwner}
          aiStudioUrl={sanitizeAiStudioUrl(ownerStudioConfig.aiStudioUrl)}
          publicAppUrl={effectiveShareUrl}
        />
      ) : (
        <>
          {/* Main Pure-Black Accessible Gesture Surface */}
          <div
            role="button"
            tabIndex={0}
            aria-label="Bhuvanesh's Accessible AI Navigator and Companion. One-finger tap to talk or interrupt anytime, double tap for walking assistant mode, two-finger double tap for live location and transit navigation mode, tap and hold for custom cloned voice, two-finger single tap for flashlight, say activate music mode for raw microphone singing analysis, swipe up for location speed and compass, swipe down for next step and path scan, swipe right for stereo compass beacon, or swipe left for 3D surroundings scan."
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchCancel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerCancel={handlePointerCancel}
            onPointerUp={handlePointerUp}
            onClick={handleClick}
            onKeyDown={handleKeyDown}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed inset-0 z-10 bg-black select-none touch-none outline-none"
          />

          <div
            onPointerDown={stopGesturePropagation}
            onPointerUp={stopGesturePropagation}
            onTouchStart={stopGesturePropagation}
            onTouchEnd={stopGesturePropagation}
            onClick={stopGesturePropagation}
            className="fixed bottom-4 right-4 z-30"
          >
            <button
              type="button"
              onClick={() => setGesturePadMode(false)}
              className="min-h-[44px] px-4 rounded-xl bg-amber-500 text-zinc-950 text-xs font-semibold shadow-lg hover:bg-amber-400"
            >
              Touch Cards View
            </button>
          </div>
        </>
      )}

      {/* Accessible Top Toolbar in Gesture Pad Mode (Import, Export, Contacts, YouTube, Sign in with Google) */}
      {gesturePadMode && (
      <div
        onPointerDown={stopGesturePropagation}
        onPointerUp={stopGesturePropagation}
        onTouchStart={stopGesturePropagation}
        onTouchEnd={stopGesturePropagation}
        onClick={stopGesturePropagation}
        className="fixed top-3 left-3 right-3 z-30 flex flex-wrap items-center justify-between gap-2 pointer-events-none"
      >
        <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => {
              void handleImportFilesTrigger("file");
            }}
            aria-label="Import any file from file manager"
            className="h-9 px-3 rounded-lg bg-zinc-900/90 text-zinc-100 border border-zinc-700 text-xs font-medium hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-amber-400"
          >
            Import{managedFiles.length > 0 ? ` (${managedFiles.length})` : ""}
          </button>
          <button
            type="button"
            onClick={() => {
              buildAndExportConversation({
                includeText: true,
                includeAudio: true,
                openModal: true,
              });
            }}
            aria-label="Export conversation transcript and recorded audio"
            className="h-9 px-3 rounded-lg bg-zinc-900/90 text-zinc-100 border border-zinc-700 text-xs font-medium hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-amber-400"
          >
            Export Chat
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveModal("contacts");
              if (!needsAuth && contactsList.length === 0) {
                void searchContactsByPronouncedName("");
              }
            }}
            aria-label="Open Contacts Manager to Call or WhatsApp"
            className="h-9 px-3 rounded-lg bg-zinc-900/90 text-zinc-100 border border-zinc-700 text-xs font-medium hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-amber-400"
          >
            Contacts
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveModal("youtube");
              if (!needsAuth && youtubeVideos.length === 0) {
                void loadYoutubeHistoryAndTaste();
              }
            }}
            aria-label="Open YouTube History and Link Reader"
            className="h-9 px-3 rounded-lg bg-zinc-900/90 text-zinc-100 border border-zinc-700 text-xs font-medium hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-amber-400"
          >
            YouTube
          </button>
          <button
            type="button"
            onClick={() => setActiveModal("places")}
            aria-label="Open Offline Place Packs and Place Scanner"
            className={`h-9 px-3 rounded-lg border text-xs font-medium focus:outline-none focus:ring-2 focus:ring-amber-400 ${
              activePlacePack
                ? "bg-emerald-950/90 text-emerald-200 border-emerald-600"
                : "bg-zinc-900/90 text-zinc-100 border-zinc-700 hover:bg-zinc-800"
            }`}
          >
            {activePlacePack
              ? `Offline Place: ${activePlacePack.name}`
              : `Places (${placePacks.length})`}
          </button>
          <button
            type="button"
            onClick={() => setActiveModal("sessions")}
            aria-label="Open Saved Account Sessions"
            className="h-9 px-3 rounded-lg bg-zinc-900/90 text-zinc-100 border border-zinc-700 text-xs font-medium hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-amber-400"
          >
            Sessions ({savedSessions.length})
          </button>
          <button
            type="button"
            onClick={() => {
              void saveCurrentConversationSession().catch((e) => announceError(e));
            }}
            aria-label="Save current conversation session to account"
            className="h-9 px-3 rounded-lg bg-zinc-900/90 text-sky-200 border border-sky-700/70 text-xs font-medium hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-sky-400"
          >
            Save Session
          </button>
          {managedFiles.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveModal("files")}
              className="h-9 px-3 rounded-lg bg-amber-950/80 text-amber-200 border border-amber-700 text-xs font-medium hover:bg-amber-900/80 focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              Files ({managedFiles.length})
            </button>
          )}
          <PWAInstallButton />
          <a
            href={getEffectivePublicAppUrl()}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open application link in a separate browser window"
            className="h-9 px-3 inline-flex items-center rounded-lg bg-zinc-900/90 text-emerald-200 border border-emerald-700/70 text-xs font-medium hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            New Window
          </a>
          <button
            type="button"
            onClick={() => {
              setCopiedShareMsg("");
              setActiveModal("share");
            }}
            aria-label="Share or copy public application URL link"
            className="h-9 px-3 rounded-lg bg-zinc-900/90 text-zinc-100 border border-zinc-700 text-xs font-medium hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-amber-400"
          >
            Share Link
          </button>
          {isAppOwner && (
            <>
              <a
                href={sanitizeAiStudioUrl(ownerStudioConfig.aiStudioUrl)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Owner only: Open Google AI Studio directly in a new window to update this application"
                className="h-9 px-3 inline-flex items-center rounded-lg bg-amber-950/90 text-amber-200 border border-amber-500 text-xs font-semibold hover:bg-amber-900/90 focus:outline-none focus:ring-2 focus:ring-amber-400"
              >
                AI Studio
              </a>
              <button
                type="button"
                onClick={() => {
                  setOwnerFeedbackMsg("");
                  setActiveModal("owner");
                }}
                aria-label="Owner only: Open Owner Studio to modify the application directly or with AI"
                className="h-9 px-3 rounded-lg bg-violet-950/90 text-violet-200 border border-violet-600 text-xs font-semibold hover:bg-violet-900/90 focus:outline-none focus:ring-2 focus:ring-violet-400"
              >
                Modify App
              </button>
            </>
          )}
          {!isOnline && (
            <span className="h-9 px-3 inline-flex items-center rounded-lg bg-amber-950/90 text-amber-200 border border-amber-600 text-xs font-semibold">
              Offline Ready
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          {needsAuth ? (
            <button
              type="button"
              disabled={isLoggingIn}
              onClick={() => {
                void handleGoogleLogin();
              }}
              className="gsi-material-button"
              aria-label="Sign in with Google for Contacts, YouTube, and Account Sync"
            >
              <div className="gsi-material-button-state" />
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: "block" }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {isLoggingIn ? "Signing in..." : firebaseUser ? "Reconnect Google" : "Sign in with Google"}
                </span>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                void logout();
              }}
              aria-label={`Signed in as ${googleUserEmail ?? "Google user"}. Tap to sign out.`}
              className="h-9 px-3 rounded-lg bg-zinc-900/90 text-emerald-300 border border-emerald-700/70 text-xs font-medium hover:bg-zinc-800"
            >
              {googleUserEmail ? `${googleUserEmail.split("@")[0]} · Sign out` : "Sign out"}
            </button>
          )}
        </div>
      </div>
      )}

      {/* Files & Converter / Theme Customizer Modal */}
      {activeModal === "files" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Uploaded Files and Format Converter"
          onPointerDown={stopGesturePropagation}
          onPointerUp={stopGesturePropagation}
          onTouchStart={stopGesturePropagation}
          onTouchEnd={stopGesturePropagation}
          onClick={stopGesturePropagation}
          className="fixed inset-0 z-40 bg-black/85 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-zinc-950 border border-zinc-800 text-zinc-100 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">File Manager & Converter</h2>
              <button
                type="button"
                onClick={() => setActiveModal("none")}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 text-xs font-medium hover:bg-zinc-700"
              >
                Close
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  void handleImportFilesTrigger("file");
                }}
                className="px-3 py-2 rounded-lg bg-amber-500 text-black text-xs font-semibold hover:bg-amber-400"
              >
                + Upload Any File
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleImportFilesTrigger("folder");
                }}
                className="px-3 py-2 rounded-lg bg-zinc-800 text-zinc-100 text-xs font-medium hover:bg-zinc-700"
              >
                + Pick Folder
              </button>
            </div>

            {managedFiles.length === 0 ? (
              <p className="text-sm text-zinc-400">
                No files uploaded yet. Tap Upload Any File to read text files, audio files, images, PDFs, or YouTube links.
              </p>
            ) : (
              <div className="space-y-3">
                {managedFiles.map((file) => (
                  <div
                    key={file.id}
                    className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-medium text-white">
                          {file.name}
                        </div>
                        <div className="text-xs text-zinc-400">
                          {file.category.toUpperCase()} · {file.mimeType} ·{" "}
                          {Math.max(1, Math.round(file.size / 1024))} KB
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {file.category !== "audio" ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                void performFileTransformOrConvert({
                                  fileName: file.name,
                                  targetFormat: "pdf",
                                }).catch((e) => announceError(e));
                              }}
                              className="px-2.5 py-1 rounded bg-zinc-800 text-xs hover:bg-zinc-700"
                            >
                              Convert PDF
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void performFileTransformOrConvert({
                                  fileName: file.name,
                                  targetFormat: "html",
                                  themeName: "dark-gold",
                                  instructions:
                                    "Create a clean, readable dark-gold themed HTML document.",
                                }).catch((e) => announceError(e));
                              }}
                              className="px-2.5 py-1 rounded bg-zinc-800 text-xs hover:bg-zinc-700"
                            >
                              Themed HTML
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void performFileTransformOrConvert({
                                  fileName: file.name,
                                  targetFormat: "txt",
                                }).catch((e) => announceError(e));
                              }}
                              className="px-2.5 py-1 rounded bg-zinc-800 text-xs hover:bg-zinc-700"
                            >
                              TXT
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              void performFileTransformOrConvert({
                                fileName: file.name,
                                targetFormat: "wav",
                                normalize: true,
                              }).catch((e) => announceError(e));
                            }}
                            className="px-2.5 py-1 rounded bg-zinc-800 text-xs hover:bg-zinc-700"
                          >
                            Normalize WAV
                          </button>
                        )}
                      </div>
                    </div>

                    {file.inspecting ? (
                      <p className="text-xs text-amber-300">
                        Inspecting contents...
                      </p>
                    ) : (
                      file.aiSummary && (
                        <p className="text-xs text-zinc-300 leading-relaxed">
                          {file.aiSummary}
                        </p>
                      )
                    )}

                    {file.audioAnalysis && (
                      <p className="text-xs text-emerald-300">
                        Audio: {file.audioAnalysis.durationSec}s ·{" "}
                        {file.audioAnalysis.sampleRate}Hz · Pitch{" "}
                        {file.audioAnalysis.dominantNote ?? "N/A"} (
                        {file.audioAnalysis.dominantSwara ?? "N/A"}) · BPM{" "}
                        {file.audioAnalysis.detectedBpm ?? "N/A"}
                      </p>
                    )}

                    {file.extractedYoutubeLinks.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {file.extractedYoutubeLinks.map((ytUrl) => (
                          <button
                            key={ytUrl}
                            type="button"
                            onClick={() => {
                              void inspectYoutubeLink(ytUrl, true).catch((e) =>
                                announceError(e)
                              );
                            }}
                            className="px-2.5 py-1 rounded bg-red-950/80 border border-red-700/70 text-red-200 text-xs hover:bg-red-900"
                          >
                            Read & Watch YouTube Link
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {preparedModifiedFile && (
              <div className="rounded-xl border border-emerald-700/70 bg-emerald-950/30 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-emerald-200">
                      Ready: {preparedModifiedFile.fileName}
                    </div>
                    <div className="text-xs text-zinc-300">
                      {preparedModifiedFile.summary}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void requestSavePreparedFile({
                          overwriteOriginal: false,
                        }).catch((e) => announceError(e));
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500 text-black text-xs font-semibold hover:bg-emerald-400"
                    >
                      Save New File
                    </button>
                    {preparedModifiedFile.sourceHandle && (
                      <button
                        type="button"
                        onClick={() => {
                          void requestSavePreparedFile({
                            overwriteOriginal: true,
                          }).catch((e) => announceError(e));
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-500"
                      >
                        Overwrite Original
                      </button>
                    )}
                  </div>
                </div>
                {preparedModifiedFile.textPreview && (
                  <pre className="text-xs text-zinc-300 bg-black/50 rounded p-2 max-h-36 overflow-auto whitespace-pre-wrap">
                    {preparedModifiedFile.textPreview}
                  </pre>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Modal Before Overwriting Existing File */}
      {overwriteConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Overwriting File"
          onPointerDown={stopGesturePropagation}
          onPointerUp={stopGesturePropagation}
          onTouchStart={stopGesturePropagation}
          onTouchEnd={stopGesturePropagation}
          onClick={stopGesturePropagation}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-zinc-950 border border-amber-600 p-5 text-zinc-100 space-y-4">
            <h2 className="text-base font-semibold text-amber-300">
              Confirm File Overwrite
            </h2>
            <p className="text-sm text-zinc-300">
              Are you sure you want to overwrite{" "}
              <span className="font-semibold text-white">
                {overwriteConfirm.fileName}
              </span>
              ? {overwriteConfirm.summary}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOverwriteConfirm(null)}
                className="px-4 py-2 rounded-lg bg-zinc-800 text-xs font-medium hover:bg-zinc-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const req = overwriteConfirm;
                  setOverwriteConfirm(null);
                  void saveBytesToDisk(
                    req.fileName,
                    req.bytes,
                    req.mimeType,
                    req.handle
                  )
                    .then(() => {
                      setAccessibleStatus(`Overwrote ${req.fileName}.`);
                    })
                    .catch((e) => announceError(e));
                }}
                className="px-4 py-2 rounded-lg bg-amber-500 text-black text-xs font-semibold hover:bg-amber-400"
              >
                Confirm Overwrite
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Export Recorded Conversation (Text + Audio WAV) Modal */}
      {activeModal === "export" && exportBundle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Export Recorded Conversation"
          onPointerDown={stopGesturePropagation}
          onPointerUp={stopGesturePropagation}
          onTouchStart={stopGesturePropagation}
          onTouchEnd={stopGesturePropagation}
          onClick={stopGesturePropagation}
          className="fixed inset-0 z-40 bg-black/85 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-xl max-h-[85vh] overflow-y-auto rounded-2xl bg-zinc-950 border border-zinc-800 text-zinc-100 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">
                Export Chat (Text & Recorded Audio)
              </h2>
              <button
                type="button"
                onClick={() => setActiveModal("none")}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 text-xs font-medium hover:bg-zinc-700"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              Recorded turns: {exportBundle.entryCount} · Recorded audio:{" "}
              {exportBundle.audioDurationSec.toFixed(1)}s
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerAnchorDownload(
                    exportBundle.textFileName,
                    new TextEncoder().encode(exportBundle.textContent),
                    "text/plain;charset=utf-8"
                  );
                }}
                className="px-3 py-2 rounded-lg bg-amber-500 text-black text-xs font-semibold hover:bg-amber-400"
              >
                Download Text (.txt)
              </button>
              <button
                type="button"
                disabled={!exportBundle.wavBytes}
                onClick={() => {
                  if (exportBundle.wavBytes) {
                    triggerAnchorDownload(
                      exportBundle.audioFileName,
                      exportBundle.wavBytes,
                      "audio/wav"
                    );
                  }
                }}
                className="px-3 py-2 rounded-lg bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-black text-xs font-semibold hover:bg-emerald-400"
              >
                {exportBundle.wavBytes
                  ? "Download Audio (.wav)"
                  : "No Audio Recorded Yet"}
              </button>
            </div>
            <pre className="text-xs text-zinc-300 bg-black/70 border border-zinc-800 rounded-lg p-3 max-h-64 overflow-auto whitespace-pre-wrap">
              {exportBundle.textContent}
            </pre>
          </div>
        </div>
      )}

      {/* YouTube History, Taste & Link Reader Modal */}
      {activeModal === "youtube" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="YouTube History, Taste and Link Reader"
          onPointerDown={stopGesturePropagation}
          onPointerUp={stopGesturePropagation}
          onTouchStart={stopGesturePropagation}
          onTouchEnd={stopGesturePropagation}
          onClick={stopGesturePropagation}
          className="fixed inset-0 z-40 bg-black/85 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl bg-zinc-950 border border-zinc-800 text-zinc-100 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">YouTube Reader & Taste</h2>
              <button
                type="button"
                onClick={() => setActiveModal("none")}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 text-xs font-medium hover:bg-zinc-700"
              >
                Close
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = youtubeUrlInput.trim();
                if (!val) return;
                if (extractYoutubeVideoId(val)) {
                  void inspectYoutubeLink(val, true).catch((err) =>
                    announceError(err)
                  );
                } else {
                  void loadYoutubeHistoryAndTaste(val);
                }
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={youtubeUrlInput}
                onChange={(e) => setYoutubeUrlInput(e.target.value)}
                placeholder="Paste any YouTube link or search topic..."
                className="flex-1 h-9 px-3 rounded-lg bg-zinc-900 border border-zinc-700 text-sm text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              <button
                type="submit"
                className="px-3 h-9 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-500"
              >
                Read / Search
              </button>
              <button
                type="button"
                onClick={() => {
                  void loadYoutubeHistoryAndTaste();
                }}
                className="px-3 h-9 rounded-lg bg-zinc-800 text-xs font-medium hover:bg-zinc-700"
              >
                My Taste
              </button>
            </form>

            {activeYoutubeVideo && (
              <div className="rounded-xl border border-zinc-800 bg-black p-3 space-y-2">
                <div className="aspect-video w-full overflow-hidden rounded-lg bg-zinc-900">
                  <iframe
                    src={activeYoutubeVideo.embedUrl}
                    title={activeYoutubeVideo.title}
                    allow="autoplay; encrypted-media; picture-in-picture"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                </div>
                <div className="text-sm font-semibold text-white">
                  {activeYoutubeVideo.title}
                </div>
                {activeYoutubeVideo.channelTitle && (
                  <div className="text-xs text-zinc-400">
                    {activeYoutubeVideo.channelTitle}
                  </div>
                )}
                <p className="text-xs text-zinc-300 leading-relaxed">
                  {activeYoutubeVideo.summary}
                </p>
              </div>
            )}

            {youtubeTasteTopics.length > 0 && (
              <div className="text-xs text-zinc-400">
                Taste topics: {youtubeTasteTopics.join(", ")}
              </div>
            )}

            {youtubeLoading ? (
              <p className="text-xs text-amber-300">Loading YouTube...</p>
            ) : needsAuth ? (
              <p className="text-xs text-zinc-400">
                Paste any YouTube link above to read and watch it, or tap Sign in with Google at the top to load your personal YouTube history and taste.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {youtubeVideos.map((v) => (
                  <button
                    key={v.videoId}
                    type="button"
                    onClick={() => {
                      void inspectYoutubeLink(v.videoId, true).catch((e) =>
                        announceError(e)
                      );
                    }}
                    className="text-left rounded-xl border border-zinc-800 bg-zinc-900/70 p-2.5 hover:bg-zinc-800/80 space-y-1.5"
                  >
                    <img
                      src={v.thumbnailUrl}
                      alt={v.title}
                      className="w-full aspect-video object-cover rounded-lg"
                    />
                    <div className="text-xs font-semibold text-white line-clamp-2">
                      {v.title}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {v.channelTitle} · {v.source}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Contacts Manager Modal (Pronounced Name Search + Mobile Call & WhatsApp) */}
      {activeModal === "contacts" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Contacts Manager for Phone Call and WhatsApp"
          onPointerDown={stopGesturePropagation}
          onPointerUp={stopGesturePropagation}
          onTouchStart={stopGesturePropagation}
          onTouchEnd={stopGesturePropagation}
          onClick={stopGesturePropagation}
          className="fixed inset-0 z-40 bg-black/85 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-xl max-h-[85vh] overflow-y-auto rounded-2xl bg-zinc-950 border border-zinc-800 text-zinc-100 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">
                Contacts (Call & WhatsApp)
              </h2>
              <button
                type="button"
                onClick={() => setActiveModal("none")}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 text-xs font-medium hover:bg-zinc-700"
              >
                Close
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void searchContactsByPronouncedName(contactSearchInput);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={contactSearchInput}
                onChange={(e) => setContactSearchInput(e.target.value)}
                placeholder="Type or speak contact name (e.g., Srinivas)..."
                className="flex-1 h-9 px-3 rounded-lg bg-zinc-900 border border-zinc-700 text-sm text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              <button
                type="submit"
                className="px-3 h-9 rounded-lg bg-amber-500 text-black text-xs font-semibold hover:bg-amber-400"
              >
                Search
              </button>
            </form>

            <div className="space-y-1">
              <label className="block text-xs text-zinc-400">
                WhatsApp Message Text
              </label>
              <input
                type="text"
                value={whatsappDraftText}
                onChange={(e) => setWhatsappDraftText(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-zinc-900 border border-zinc-700 text-sm text-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
              />
            </div>

            {contactsLoading ? (
              <p className="text-xs text-amber-300">Searching contacts...</p>
            ) : needsAuth ? (
              <p className="text-xs text-zinc-400">
                Tap Sign in with Google at the top to list and search your saved Google Contacts by spoken name.
              </p>
            ) : contactsList.length === 0 ? (
              <p className="text-xs text-zinc-400">
                No matching contacts found. Try another spelling or tap Search with empty box to list all contacts.
              </p>
            ) : (
              <div className="space-y-2.5">
                {contactsList.map((c) => (
                  <div
                    key={c.resourceName}
                    className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-semibold text-white">
                        {c.displayName}
                      </div>
                      {c.matchReason && c.matchReason !== "listed" && (
                        <span className="text-[11px] text-zinc-400">
                          {c.matchReason}
                        </span>
                      )}
                    </div>
                    {c.phoneNumbers.length === 0 ? (
                      <div className="text-xs text-zinc-500">
                        No phone number saved
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {c.phoneNumbers.map((ph, idx) => (
                          <div
                            key={`${c.resourceName}_${idx}`}
                            className="flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <span className="text-zinc-300">
                              {ph.value}
                              {ph.type ? ` (${ph.type})` : ""}
                            </span>
                            <div className="flex gap-2">
                              <a
                                href={`tel:${ph.value.replace(/[^0-9+*#,]/g, "")}`}
                                className="px-2.5 py-1 rounded bg-sky-600 text-white font-medium hover:bg-sky-500"
                              >
                                Call
                              </a>
                              <a
                                href={`https://wa.me/${ph.whatsappDigits}?text=${encodeURIComponent(whatsappDraftText)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1 rounded bg-emerald-600 text-white font-medium hover:bg-emerald-500"
                              >
                                WhatsApp
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Offline Place Packs & 1-Second Surroundings Scanner Modal */}
      {activeModal === "places" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Offline Places and Scanner"
          onPointerDown={stopGesturePropagation}
          onPointerUp={stopGesturePropagation}
          onTouchStart={stopGesturePropagation}
          onTouchEnd={stopGesturePropagation}
          onClick={stopGesturePropagation}
          className="fixed inset-0 z-40 bg-black/85 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl bg-zinc-950 border border-zinc-800 text-zinc-100 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">
                Offline Place Packs & Surroundings Scan
              </h2>
              <button
                type="button"
                onClick={() => setActiveModal("none")}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 text-xs font-medium hover:bg-zinc-700"
              >
                Close
              </button>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 space-y-2.5">
              <div className="text-xs text-zinc-300">
                Scan camera, mic audio, and GPS around this place to download it into the app and as an offline file. Whenever you arrive here, responses work instantaneously offline.
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={placeNameInput}
                  onChange={(e) => setPlaceNameInput(e.target.value)}
                  placeholder="Optional place name (e.g., My Study Room, Bus Stop)..."
                  className="flex-1 min-w-[180px] h-9 px-3 rounded-lg bg-zinc-950 border border-zinc-700 text-xs text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                <button
                  type="button"
                  disabled={isScanningPlace}
                  onClick={() => {
                    void scanAndDownloadCurrentPlace(placeNameInput, true)
                      .then(() => setPlaceNameInput(""))
                      .catch((e) => announceError(e));
                  }}
                  className="px-3 h-9 rounded-lg bg-amber-500 disabled:bg-zinc-700 text-black text-xs font-semibold hover:bg-amber-400"
                >
                  {isScanningPlace ? "Scanning..." : "Scan & Download Place"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleImportFilesTrigger("file");
                  }}
                  className="px-3 h-9 rounded-lg bg-zinc-800 text-zinc-100 text-xs font-medium hover:bg-zinc-700"
                >
                  Import Place File
                </button>
              </div>
            </div>

            {activePlacePack && (
              <div className="rounded-xl border border-emerald-700/80 bg-emerald-950/30 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-emerald-200">
                      Active Place Reached: {activePlacePack.name}
                    </div>
                    <div className="text-xs text-zinc-300">
                      {activePlacePack.overviewTe}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPreferOfflineAtSavedPlace((prev) => !prev)
                    }
                    className="px-2.5 py-1 rounded bg-emerald-700/80 text-white text-xs font-medium"
                  >
                    {preferOfflineAtSavedPlace
                      ? "Mode: Instant Offline"
                      : "Mode: Online Request-Only"}
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void answerQuestionOfflineNow(offlineAskInput);
                    setOfflineAskInput("");
                  }}
                  className="flex gap-2 pt-1"
                >
                  <input
                    type="text"
                    value={offlineAskInput}
                    onChange={(e) => setOfflineAskInput(e.target.value)}
                    placeholder="Ask anything offline about this place..."
                    className="flex-1 h-9 px-3 rounded-lg bg-black/70 border border-zinc-700 text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="px-3 h-9 rounded-lg bg-emerald-500 text-black text-xs font-semibold"
                  >
                    Ask Offline
                  </button>
                </form>

                {offlineLastReply && (
                  <p className="text-xs text-emerald-100 bg-black/40 rounded p-2">
                    {offlineLastReply}
                  </p>
                )}
              </div>
            )}

            {placePacks.length === 0 ? (
              <p className="text-xs text-zinc-400">
                No offline places downloaded yet. Tap "Scan & Download Place" above or say "Scan and download this place".
              </p>
            ) : (
              <div className="space-y-2.5">
                {placePacks.map((pack) => (
                  <div
                    key={pack.placeId}
                    className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-white">
                          {pack.name}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {pack.address || `${pack.centerLat.toFixed(4)}, ${pack.centerLon.toFixed(4)}`} · Radius {pack.radiusMeters}m
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            activePlacePackRef.current = pack;
                            setActivePlacePack(pack);
                            void answerQuestionOfflineNow("");
                          }}
                          className="px-2.5 py-1 rounded bg-emerald-700 text-white text-xs hover:bg-emerald-600"
                        >
                          Use Offline
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            exportPlacePackToFile(pack);
                          }}
                          className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-200 text-xs hover:bg-zinc-700"
                        >
                          Export File
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void deletePlacePackLocallyAndCloud(
                              pack.placeId,
                              firebaseUserRef.current
                            ).then(() => {
                              const next = placePacksRef.current.filter(
                                (p) => p.placeId !== pack.placeId
                              );
                              placePacksRef.current = next;
                              setPlacePacks(next);
                              if (activePlacePackRef.current?.placeId === pack.placeId) {
                                activePlacePackRef.current = null;
                                setActivePlacePack(null);
                              }
                            });
                          }}
                          className="px-2.5 py-1 rounded bg-red-950 text-red-200 text-xs hover:bg-red-900"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      {pack.overviewTe}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Account Saved Sessions & Cross-Session Memory Modal */}
      {activeModal === "sessions" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Saved Account Sessions"
          onPointerDown={stopGesturePropagation}
          onPointerUp={stopGesturePropagation}
          onTouchStart={stopGesturePropagation}
          onTouchEnd={stopGesturePropagation}
          onClick={stopGesturePropagation}
          className="fixed inset-0 z-40 bg-black/85 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl bg-zinc-950 border border-zinc-800 text-zinc-100 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">
                Saved Account Sessions ({savedSessions.length})
              </h2>
              <button
                type="button"
                onClick={() => setActiveModal("none")}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 text-xs font-medium hover:bg-zinc-700"
              >
                Close
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
              <div className="text-xs text-zinc-300">
                {firebaseUser
                  ? `Synced to account: ${firebaseUser.email || firebaseUser.displayName}`
                  : "Saved locally on this device. Sign in with Google to sync sessions across devices."}
              </div>
              <button
                type="button"
                onClick={() => {
                  void saveCurrentConversationSession(undefined, false).catch((e) =>
                    announceError(e)
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-sky-500 text-black text-xs font-semibold hover:bg-sky-400"
              >
                Save Current Session
              </button>
            </div>

            {savedSessions.length === 0 ? (
              <p className="text-xs text-zinc-400">
                No saved sessions yet. Talk with the AI and tap Save Session so every future launch remembers your conversations.
              </p>
            ) : (
              <div className="space-y-2.5">
                {savedSessions.map((sess) => (
                  <div
                    key={sess.sessionId}
                    className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-white">
                          {sess.title}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {new Date(sess.updatedAtMs).toLocaleString()} ·{" "}
                          {sess.mode.toUpperCase()} · {sess.turnCount} turns
                          {sess.placeName ? ` · ${sess.placeName}` : ""}
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            exportSessionToFile(sess);
                          }}
                          className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-200 text-xs hover:bg-zinc-700"
                        >
                          Export File
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void deleteSessionLocallyAndCloud(
                              sess.sessionId,
                              firebaseUserRef.current
                            ).then(() => {
                              const next = savedSessionsRef.current.filter(
                                (s) => s.sessionId !== sess.sessionId
                              );
                              savedSessionsRef.current = next;
                              setSavedSessions(next);
                              previousSessionsSummaryRef.current =
                                buildCrossSessionMemorySummary(next);
                            });
                          }}
                          className="px-2.5 py-1 rounded bg-red-950 text-red-200 text-xs hover:bg-red-900"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      {sess.summary}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Share & Open App Link Modal (WhatsApp + Any Service) */}
      {activeModal === "share" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Share and Open Application Link"
          onPointerDown={stopGesturePropagation}
          onPointerUp={stopGesturePropagation}
          onTouchStart={stopGesturePropagation}
          onTouchEnd={stopGesturePropagation}
          onClick={stopGesturePropagation}
          className="fixed inset-0 z-40 bg-black/85 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl bg-zinc-950 border border-zinc-800 text-zinc-100 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">
                {publicAppSettings.appTitle} — Access Link
              </h2>
              <button
                type="button"
                onClick={() => setActiveModal("none")}
                className="px-3 py-1 rounded-lg bg-zinc-800 text-sm hover:bg-zinc-700"
              >
                Close
              </button>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              {effectiveWelcomeBannerTe}
            </p>

            <div className="rounded-xl border border-emerald-800/70 bg-emerald-950/30 p-3.5 space-y-3">
              <div className="text-xs text-emerald-200 font-medium">
                {publicAppSettings.activeInviteCode
                  ? "Owner-Managed Private Share Link (WhatsApp or any service — anyone who clicks can open and use all features):"
                  : "Public Application URL (anyone can click to open in a new window):"}
              </div>
              <div className="p-2.5 rounded-lg bg-black/70 border border-zinc-800 text-xs font-mono text-emerald-300 break-all select-all">
                {effectiveShareUrl}
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={buildWhatsAppShareHref(
                    effectiveShareUrl,
                    publicAppSettings.appTitle,
                    effectiveWelcomeBannerTe
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-lg bg-green-700 text-white text-xs font-semibold hover:bg-green-600 focus:outline-none focus:ring-2 focus:ring-green-400"
                >
                  Share on WhatsApp
                </a>
                <a
                  href={effectiveShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                >
                  Open App in Different Window
                </a>
                <button
                  type="button"
                  onClick={() => {
                    if (navigator.clipboard?.writeText) {
                      void navigator.clipboard
                        .writeText(effectiveShareUrl)
                        .then(() => {
                          setCopiedShareMsg("Share link copied to clipboard!");
                        });
                    }
                  }}
                  className="px-3.5 py-2 rounded-lg bg-zinc-800 text-zinc-100 text-xs font-medium hover:bg-zinc-700"
                >
                  Copy Link
                </button>
                {typeof navigator.share === "function" && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator
                        .share({
                          title: publicAppSettings.appTitle,
                          text: effectiveWelcomeBannerTe,
                          url: effectiveShareUrl,
                        })
                        .catch(() => {});
                    }}
                    className="px-3.5 py-2 rounded-lg bg-sky-800 text-white text-xs font-medium hover:bg-sky-700"
                  >
                    Share
                  </button>
                )}
              </div>
              {copiedShareMsg && (
                <p className="text-xs text-emerald-300">{copiedShareMsg}</p>
              )}
              {isAppOwner && (
                <div className="pt-1 border-t border-emerald-900/50 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-zinc-400">
                    Need to change, rotate, or pause this private link?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setOwnerFeedbackMsg("");
                      setActiveModal("owner");
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 text-black text-[11px] font-bold hover:bg-amber-500"
                  >
                    Modify Private Link
                  </button>
                </div>
              )}
            </div>

            {firebaseUser && !isAppOwner && (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 space-y-1.5">
                <div className="text-xs text-zinc-400">
                  Signed-in Account ID (share with the owner if requesting co-owner access):
                </div>
                <div className="text-[11px] font-mono text-zinc-200 break-all select-all">
                  {firebaseUser.uid}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Owner-Only Studio & AI Modification Modal */}
      {activeModal === "owner" && isAppOwner && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Owner Studio and Application Modification Controls"
          onPointerDown={stopGesturePropagation}
          onPointerUp={stopGesturePropagation}
          onTouchStart={stopGesturePropagation}
          onTouchEnd={stopGesturePropagation}
          onClick={stopGesturePropagation}
          className="fixed inset-0 z-40 bg-black/85 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl bg-zinc-950 border border-amber-700/70 text-zinc-100 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-amber-300">
                  Owner Studio — Modify Application
                </h2>
                <p className="text-[11px] text-zinc-400">
                  Verified Owner: {firebaseUser?.email || PRIMARY_OWNER_EMAIL} · Applet {APPLET_ID}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal("none")}
                className="px-3 py-1 rounded-lg bg-zinc-800 text-sm hover:bg-zinc-700"
              >
                Close
              </button>
            </div>

            {/* Direct Google AI Studio Launcher (Owner Only) */}
            <div className="rounded-xl border border-amber-700/60 bg-amber-950/30 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-amber-200">
                    Open Google AI Studio Page Directly
                  </h3>
                  <p className="text-xs text-zinc-300">
                    Edit code, UI layout, or features directly in Google AI Studio in a new window.
                  </p>
                </div>
                <a
                  href={sanitizeAiStudioUrl(ownerStudioConfig.aiStudioUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-lg bg-amber-600 text-black text-xs font-bold hover:bg-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-300"
                >
                  Open Google AI Studio
                </a>
              </div>

              <div className="flex flex-wrap gap-2 items-center">
                <input
                  type="url"
                  value={ownerStudioConfig.aiStudioUrl}
                  onChange={(e) => {
                    const v = e.target.value;
                    setOwnerStudioConfig((prev) => ({
                      ...prev,
                      aiStudioUrl: v,
                    }));
                  }}
                  placeholder={DEFAULT_AI_STUDIO_URL}
                  aria-label="Google AI Studio project URL"
                  className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100"
                />
                <button
                  type="button"
                  disabled={ownerEditSaving}
                  onClick={() => {
                    if (!firebaseUser) return;
                    setOwnerEditSaving(true);
                    void saveOwnerStudioConfig(
                      firebaseUser,
                      ownerStudioConfig,
                      { aiStudioUrl: ownerStudioConfig.aiStudioUrl }
                    )
                      .then((saved) => {
                        setOwnerStudioConfig(saved);
                        setOwnerFeedbackMsg("Saved Google AI Studio link.");
                      })
                      .catch((e) => announceError(e))
                      .finally(() => setOwnerEditSaving(false));
                  }}
                  className="px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-100 text-xs hover:bg-zinc-700"
                >
                  Save Studio URL
                </button>
              </div>

              {ownerStudioConfig.lastChangePrompt && (
                <div className="rounded-lg bg-black/60 border border-zinc-800 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-amber-300">
                      Prepared AI Studio Prompt:
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (navigator.clipboard?.writeText) {
                          void navigator.clipboard
                            .writeText(ownerStudioConfig.lastChangePrompt)
                            .then(() =>
                              setOwnerFeedbackMsg(
                                "Copied prompt — paste it in Google AI Studio!"
                              )
                            );
                        }
                      }}
                      className="px-2 py-0.5 rounded bg-zinc-800 text-[11px] text-zinc-200 hover:bg-zinc-700"
                    >
                      Copy Prompt
                    </button>
                  </div>
                  <p className="text-xs text-zinc-200 whitespace-pre-wrap">
                    {ownerStudioConfig.lastChangePrompt}
                  </p>
                </div>
              )}
            </div>

            {/* Ask AI to Modify the Application (Owner Only) */}
            <div className="rounded-xl border border-violet-700/60 bg-violet-950/25 p-3.5 space-y-2">
              <h3 className="text-sm font-semibold text-violet-200">
                Ask AI to Update / Modify Application
              </h3>
              <p className="text-xs text-zinc-300">
                Describe what you want changed (title, Telugu greeting, theme color, AI behavior rules, speech speed, or a new feature prompt for Google AI Studio).
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={ownerAiPromptInput}
                  onChange={(e) => setOwnerAiPromptInput(e.target.value)}
                  placeholder="e.g. Change accent to emerald, greet users warmly, and speak at 1.1x"
                  className="flex-1 px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-100"
                />
                <button
                  type="button"
                  disabled={ownerEditSaving || !ownerAiPromptInput.trim()}
                  onClick={() => {
                    void runOwnerAiModifyRequest(ownerAiPromptInput)
                      .then(() => setOwnerAiPromptInput(""))
                      .catch((e) => announceError(e));
                  }}
                  className="px-3.5 py-2 rounded-lg bg-violet-700 text-white text-xs font-semibold hover:bg-violet-600 disabled:opacity-50"
                >
                  {ownerEditSaving ? "Applying..." : "Ask AI & Apply"}
                </button>
              </div>
            </div>

            {ownerFeedbackMsg && (
              <p className="text-xs text-emerald-300 font-medium">
                {ownerFeedbackMsg}
              </p>
            )}

            {/* Owner-Managed Private Link (WhatsApp & Service Sharing) */}
            <div className="rounded-xl border border-emerald-800/70 bg-emerald-950/25 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-emerald-200">
                    Private Share Link (WhatsApp & Any Service)
                  </h3>
                  <p className="text-[11px] text-zinc-300">
                    Create, customize, rotate, or pause the private link anyone can click from WhatsApp to access all features.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(publicAppSettings.privateLinkOnly)}
                    disabled={ownerEditSaving}
                    onChange={(e) => {
                      const nextVal = e.target.checked;
                      setOwnerEditSaving(true);
                      void applyLiveSettingsPatchAsOwner(
                        { privateLinkOnly: nextVal },
                        undefined,
                        `Updated privateLinkOnly=${String(nextVal)}`
                      )
                        .then(() =>
                          setOwnerFeedbackMsg(
                            nextVal
                              ? "Now only visitors opening an active private link (or signed-in owners) can access the app."
                              : "App is accessible from both the active private link and direct URL."
                          )
                        )
                        .catch((err) => announceError(err))
                        .finally(() => setOwnerEditSaving(false));
                    }}
                  />
                  <span>Require Private Link Only</span>
                </label>
              </div>

              <div className="p-2.5 rounded-lg bg-black/60 border border-zinc-800 space-y-2">
                <div className="text-[11px] text-zinc-400">
                  Current Shareable Private Link:
                </div>
                <div className="text-xs font-mono text-emerald-300 break-all select-all">
                  {effectiveShareUrl}
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={buildWhatsAppShareHref(
                      effectiveShareUrl,
                      publicAppSettings.appTitle,
                      privateLinkGreetingInput || publicAppSettings.welcomeBannerTe
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-green-700 text-white text-xs font-semibold hover:bg-green-600"
                  >
                    Send via WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      if (navigator.clipboard?.writeText) {
                        void navigator.clipboard
                          .writeText(effectiveShareUrl)
                          .then(() =>
                            setOwnerFeedbackMsg("Copied private link to clipboard!")
                          );
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-100 text-xs hover:bg-zinc-700"
                  >
                    Copy Link
                  </button>
                  <a
                    href={effectiveShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 text-emerald-200 text-xs hover:bg-zinc-700"
                  >
                    Test in New Window
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <label className="space-y-1">
                  <span className="text-zinc-400">
                    Custom Private Link Code (10+ chars)
                  </span>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={privateLinkSlugInput}
                      onChange={(e) =>
                        setPrivateLinkSlugInput(
                          sanitizePrivateLinkCode(e.target.value)
                        )
                      }
                      placeholder="e.g. bhuv-friends-2026"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-zinc-100 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setPrivateLinkSlugInput(
                          generateRandomPrivateLinkCode("bhuv")
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-800 text-zinc-200 hover:bg-zinc-700 shrink-0"
                    >
                      Random
                    </button>
                  </div>
                </label>

                <label className="space-y-1">
                  <span className="text-zinc-400">Link Label</span>
                  <input
                    type="text"
                    value={privateLinkLabelInput}
                    onChange={(e) => setPrivateLinkLabelInput(e.target.value)}
                    placeholder="WhatsApp Friends & Family"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-zinc-100"
                  />
                </label>

                <label className="space-y-1 sm:col-span-2">
                  <span className="text-zinc-400">
                    Custom Greeting for Visitors Clicking This Link (Optional)
                  </span>
                  <input
                    type="text"
                    value={privateLinkGreetingInput}
                    onChange={(e) => setPrivateLinkGreetingInput(e.target.value)}
                    placeholder="నమస్కారం! భువనేష్ ప్రైవేట్ లింక్ ద్వారా స్వాగతం..."
                    className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-zinc-100"
                  />
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={ownerEditSaving}
                  onClick={() => {
                    setOwnerEditSaving(true);
                    void handleSaveOwnerPrivateLink({ isActive: true })
                      .then((saved) =>
                        setOwnerFeedbackMsg(
                          `Saved & activated private link (${saved.linkId}).`
                        )
                      )
                      .catch((err) => announceError(err))
                      .finally(() => setOwnerEditSaving(false));
                  }}
                  className="px-3.5 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-600 disabled:opacity-50"
                >
                  Save & Activate Private Link
                </button>
                <button
                  type="button"
                  disabled={ownerEditSaving}
                  onClick={() => {
                    setOwnerEditSaving(true);
                    void handleSaveOwnerPrivateLink({
                      rotate: true,
                      isActive: true,
                    })
                      .then((saved) =>
                        setOwnerFeedbackMsg(
                          `Rotated to fresh private link (${saved.linkId}).`
                        )
                      )
                      .catch((err) => announceError(err))
                      .finally(() => setOwnerEditSaving(false));
                  }}
                  className="px-3.5 py-2 rounded-lg bg-sky-800 text-white text-xs font-semibold hover:bg-sky-700 disabled:opacity-50"
                >
                  Generate New Link (Rotate)
                </button>
              </div>

              {privateLinksList.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider">
                    Saved Private Links
                  </div>
                  {privateLinksList.map((link) => (
                    <div
                      key={link.linkId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-zinc-950/80 border border-zinc-800 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white truncate">
                            {link.label}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                              link.isActive
                                ? "bg-emerald-900/80 text-emerald-200"
                                : "bg-zinc-800 text-zinc-400"
                            }`}
                          >
                            {link.isActive ? "Active" : "Paused"}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-zinc-400 truncate">
                          {link.targetUrl}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setPrivateLinkSlugInput(link.linkId);
                            setPrivateLinkLabelInput(link.label);
                            setPrivateLinkGreetingInput(link.customGreetingTe);
                          }}
                          className="px-2 py-1 rounded bg-zinc-800 text-zinc-200 text-[11px] hover:bg-zinc-700"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={ownerEditSaving}
                          onClick={() => {
                            setOwnerEditSaving(true);
                            void handleSaveOwnerPrivateLink({
                              linkId: link.linkId,
                              label: link.label,
                              customGreetingTe: link.customGreetingTe,
                              isActive: !link.isActive,
                            })
                              .then((updated) =>
                                setOwnerFeedbackMsg(
                                  updated.isActive
                                    ? `Activated ${updated.linkId}`
                                    : `Paused ${updated.linkId}`
                                )
                              )
                              .catch((err) => announceError(err))
                              .finally(() => setOwnerEditSaving(false));
                          }}
                          className="px-2 py-1 rounded bg-zinc-800 text-amber-200 text-[11px] hover:bg-zinc-700"
                        >
                          {link.isActive ? "Pause" : "Activate"}
                        </button>
                        <a
                          href={buildWhatsAppShareHref(
                            link.targetUrl,
                            publicAppSettings.appTitle,
                            link.customGreetingTe
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-1 rounded bg-green-800 text-white text-[11px] hover:bg-green-700"
                        >
                          WhatsApp
                        </a>
                        <button
                          type="button"
                          disabled={ownerEditSaving}
                          onClick={() => {
                            setOwnerEditSaving(true);
                            void deletePrivateAccessLink(link.linkId)
                              .then(async () => {
                                setPrivateLinksList((prev) =>
                                  prev.filter((x) => x.linkId !== link.linkId)
                                );
                                if (
                                  publicAppSettingsRef.current
                                    .activeInviteCode === link.linkId
                                ) {
                                  await applyLiveSettingsPatchAsOwner(
                                    { activeInviteCode: "" },
                                    undefined,
                                    `Deleted private link ${link.linkId}`
                                  );
                                }
                                setOwnerFeedbackMsg(
                                  `Deleted private link ${link.linkId}.`
                                );
                              })
                              .catch((err) => announceError(err))
                              .finally(() => setOwnerEditSaving(false));
                          }}
                          className="px-2 py-1 rounded bg-red-950 text-red-200 text-[11px] hover:bg-red-900"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Live App Settings Editor (Published to All Visitors Instantly) */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5 space-y-3">
              <h3 className="text-sm font-semibold text-white">
                Live Application Settings (Synced to All Users)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-zinc-400">Application Title</span>
                  <input
                    type="text"
                    value={publicAppSettings.appTitle}
                    onChange={(e) =>
                      setPublicAppSettings((p) => ({
                        ...p,
                        appTitle: e.target.value,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-zinc-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-400">Accent Theme</span>
                  <select
                    value={publicAppSettings.accentTheme}
                    onChange={(e) =>
                      setPublicAppSettings((p) => ({
                        ...p,
                        accentTheme: e.target.value as AccentTheme,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-zinc-100"
                  >
                    <option value="amber">Amber Gold</option>
                    <option value="emerald">Emerald Green</option>
                    <option value="sky">Sky Blue</option>
                    <option value="violet">Violet Indigo</option>
                  </select>
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-zinc-400">Public Share App URL</span>
                  <input
                    type="url"
                    value={publicAppSettings.publicAppUrl}
                    onChange={(e) =>
                      setPublicAppSettings((p) => ({
                        ...p,
                        publicAppUrl: e.target.value,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-zinc-100"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-zinc-400">Welcome Greeting (Telugu)</span>
                  <input
                    type="text"
                    value={publicAppSettings.welcomeBannerTe}
                    onChange={(e) =>
                      setPublicAppSettings((p) => ({
                        ...p,
                        welcomeBannerTe: e.target.value,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-zinc-100"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-zinc-400">
                    Custom AI Behavior Instructions
                  </span>
                  <textarea
                    rows={2}
                    value={publicAppSettings.customSystemPrompt}
                    onChange={(e) =>
                      setPublicAppSettings((p) => ({
                        ...p,
                        customSystemPrompt: e.target.value,
                      }))
                    }
                    placeholder="Optional rules applied to every AI conversation..."
                    className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-zinc-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-400">
                    Speech Rate ({publicAppSettings.voiceRate.toFixed(2)}x)
                  </span>
                  <input
                    type="range"
                    min="0.6"
                    max="1.8"
                    step="0.05"
                    value={publicAppSettings.voiceRate}
                    onChange={(e) =>
                      setPublicAppSettings((p) => ({
                        ...p,
                        voiceRate: Number(e.target.value),
                      }))
                    }
                    className="w-full"
                  />
                </label>
              </div>
              <button
                type="button"
                disabled={ownerEditSaving}
                onClick={() => {
                  setOwnerEditSaving(true);
                  void applyLiveSettingsPatchAsOwner(
                    publicAppSettings,
                    undefined,
                    "Manual live settings update"
                  )
                    .then(() =>
                      setOwnerFeedbackMsg(
                        "Published live settings updates to all users."
                      )
                    )
                    .catch((e) => announceError(e))
                    .finally(() => setOwnerEditSaving(false));
                }}
                className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-600 disabled:opacity-50"
              >
                {ownerEditSaving ? "Saving..." : "Publish Live Settings"}
              </button>
            </div>

            {/* Co-Owners Management */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3.5 space-y-2.5">
              <h3 className="text-sm font-semibold text-white">
                Manage Application Owners
              </h3>
              <p className="text-[11px] text-zinc-400">
                Primary Owner: {PRIMARY_OWNER_EMAIL}. Only listed owners can see Modify App and Google AI Studio controls.
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={coOwnerUidInput}
                  onChange={(e) => setCoOwnerUidInput(e.target.value)}
                  placeholder="User ID (UID)"
                  className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs"
                />
                <input
                  type="text"
                  value={coOwnerNameInput}
                  onChange={(e) => setCoOwnerNameInput(e.target.value)}
                  placeholder="Name"
                  className="w-32 px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs"
                />
                <input
                  type="email"
                  value={coOwnerEmailInput}
                  onChange={(e) => setCoOwnerEmailInput(e.target.value)}
                  placeholder="Email (optional)"
                  className="w-40 px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs"
                />
                <button
                  type="button"
                  disabled={!coOwnerUidInput.trim() || ownerEditSaving}
                  onClick={() => {
                    if (!firebaseUser) return;
                    setOwnerEditSaving(true);
                    void addCoOwner(
                      firebaseUser,
                      coOwnerUidInput,
                      coOwnerNameInput || "Co-Owner",
                      coOwnerEmailInput
                    )
                      .then((added) => {
                        setAppOwnersList((prev) => [
                          added,
                          ...prev.filter((o) => o.ownerId !== added.ownerId),
                        ]);
                        setCoOwnerUidInput("");
                        setCoOwnerNameInput("");
                        setCoOwnerEmailInput("");
                        setOwnerFeedbackMsg(
                          `Added co-owner ${added.displayName}.`
                        );
                      })
                      .catch((e) => announceError(e))
                      .finally(() => setOwnerEditSaving(false));
                  }}
                  className="px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-100 text-xs hover:bg-zinc-700 disabled:opacity-50"
                >
                  Add Owner
                </button>
              </div>
              {appOwnersList.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {appOwnersList.map((o) => (
                    <div
                      key={o.ownerId}
                      className="flex items-center justify-between gap-2 rounded-lg bg-zinc-950/80 border border-zinc-800 px-3 py-1.5 text-xs"
                    >
                      <div>
                        <span className="font-medium text-white">
                          {o.displayName}
                        </span>
                        {o.email ? (
                          <span className="text-zinc-400"> · {o.email}</span>
                        ) : null}
                        <div className="text-[10px] font-mono text-zinc-500">
                          {o.ownerId}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void removeCoOwner(o.ownerId)
                            .then(() =>
                              setAppOwnersList((prev) =>
                                prev.filter((x) => x.ownerId !== o.ownerId)
                              )
                            )
                            .catch((e) => announceError(e));
                        }}
                        className="px-2 py-1 rounded bg-red-950 text-red-200 text-[11px] hover:bg-red-900"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {ownerModRequests.length > 0 && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                  Recent Owner Modifications
                </h3>
                {ownerModRequests.slice(0, 5).map((r) => (
                  <div
                    key={r.reqId}
                    className="rounded-lg border border-zinc-800 bg-zinc-900/40 px-3 py-2 text-xs"
                  >
                    <div className="text-zinc-200">{r.promptText}</div>
                    <div className="text-[11px] text-zinc-400">
                      {new Date(r.createdAtMs).toLocaleString()} · {r.targetKind}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
