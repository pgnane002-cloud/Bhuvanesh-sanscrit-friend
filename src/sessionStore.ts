import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import firebaseConfig from "../firebase-applet-config.json";
import { app, auth } from "./googleAuth";
import {
  triggerAnchorDownload,
  type ConversationLogEntry,
  type ManagedFileEntry,
} from "./fileManager";

export const db: Firestore = getFirestore(
  app,
  firebaseConfig.firestoreDatabaseId
);

export const OperationType = {
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  LIST: "list",
  GET: "get",
  WRITE: "write",
} as const;

export type OperationType = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTested = false;
export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes("the client is offline")
    ) {
      console.warn(
        "Firestore client is offline; operating cleanly on local IndexedDB cache."
      );
    }
  }
}

export type AppMode = "normal" | "walking" | "navigation" | "music";

export interface SavedSessionRecord {
  sessionId: string;
  ownerId: string;
  title: string;
  mode: AppMode;
  placeName?: string;
  latitude?: number;
  longitude?: number;
  summary: string;
  turnsText: string;
  keyFacts: string[];
  fileNames: string[];
  turnCount: number;
  audioDurationSec: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LocalVisualThumb {
  dir: "north" | "east" | "south" | "west" | "center";
  vec: number[];
  luma: number;
}

export interface OfflinePlacePackRecord {
  placeId: string;
  ownerId: string;
  name: string;
  address: string;
  centerLat: number;
  centerLon: number;
  radiusMeters: number;
  overviewTe: string;
  overviewEn: string;
  ambientAudioNotes: string;
  landmarks: string[];
  hazards: string[];
  directionalViews: {
    north?: string;
    east?: string;
    south?: string;
    west?: string;
    center?: string;
  };
  contentHash: string;
  createdAtMs: number;
  updatedAtMs: number;
  // Local-only offline data (stored in IndexedDB and exported files, NOT written to Firestore)
  localVisualThumbs?: LocalVisualThumb[];
  localAudioAvgDb?: number;
  localSwaraHint?: string | null;
}

export interface KnownAssetRecord {
  hash: string;
  kind: "file" | "place" | "session" | "voice";
  name: string;
  aiSummary?: string;
  aiFullUnderstanding?: string;
  cachedAtMs: number;
}

export interface Compact1sSnapshotRecord {
  id: string;
  capturedAtMs: number;
  mode: AppMode;
  latitude?: number;
  longitude?: number;
  compassHeadingDeg?: number | null;
  speedKmH?: number;
  address?: string;
  lightLevel?: string;
  avgLuma?: number;
  micRmsDb?: number;
  isVoiced?: boolean;
  isSinging?: boolean;
  pitchHz?: number | null;
  swara?: string | null;
}

const IDB_NAME = "bhuvanesh_offline_db";
const IDB_VERSION = 1;
let idbPromise: Promise<IDBDatabase> | null = null;

function openOfflineDb(): Promise<IDBDatabase> {
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const database = req.result;
      if (!database.objectStoreNames.contains("sessions")) {
        database.createObjectStore("sessions", { keyPath: "sessionId" });
      }
      if (!database.objectStoreNames.contains("placePacks")) {
        database.createObjectStore("placePacks", { keyPath: "placeId" });
      }
      if (!database.objectStoreNames.contains("knownAssets")) {
        database.createObjectStore("knownAssets", { keyPath: "hash" });
      }
      if (!database.objectStoreNames.contains("snapshots1s")) {
        database.createObjectStore("snapshots1s", { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open error"));
  });
  return idbPromise;
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  try {
    const database = await openOfflineDb();
    return await new Promise<T[]>((resolve, reject) => {
      const tx = database.transaction(storeName, "readonly");
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function idbGet<T>(
  storeName: string,
  key: IDBValidKey
): Promise<T | null> {
  try {
    const database = await openOfflineDb();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = database.transaction(storeName, "readonly");
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbPut<T>(storeName: string, value: T): Promise<void> {
  try {
    const database = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(storeName, "readwrite");
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore storage quota failure
  }
}

async function idbDelete(storeName: string, key: IDBValidKey): Promise<void> {
  try {
    const database = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(storeName, "readwrite");
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export function sanitizeValidId(raw: string, fallbackPrefix = "id"): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  return cleaned.length >= 1 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

export async function computeSha256Hex(
  input: Uint8Array | string
): Promise<string> {
  const bytes =
    typeof input === "string" ? new TextEncoder().encode(input) : input;
  try {
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const digest = await crypto.subtle.digest("SHA-256", copy.buffer);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
  } catch {
    // fallback below
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[bytes.length - 1 - i];
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0)
    .toString(16)
    .padStart(8, "0")}`;
}

// ---- Known Asset Zero Re-Processing Cache ----
export async function getKnownAssetByHash(
  hash: string
): Promise<KnownAssetRecord | null> {
  return idbGet<KnownAssetRecord>("knownAssets", hash);
}

export async function registerKnownAsset(
  record: KnownAssetRecord
): Promise<void> {
  await idbPut("knownAssets", record);
}

// ---- 1-Second Tri-Modal Snapshot History (IndexedDB) ----
let snapshotWriteCounter = 0;
export async function persist1sSnapshot(
  snap: Compact1sSnapshotRecord
): Promise<void> {
  await idbPut("snapshots1s", snap);
  snapshotWriteCounter++;
  if (snapshotWriteCounter % 30 === 0) {
    const all = await idbGetAll<Compact1sSnapshotRecord>("snapshots1s");
    if (all.length > 300) {
      all.sort((a, b) => a.capturedAtMs - b.capturedAtMs);
      const toDrop = all.slice(0, all.length - 300);
      await Promise.all(toDrop.map((s) => idbDelete("snapshots1s", s.id)));
    }
  }
}

export async function loadRecent1sSnapshots(
  limit = 60
): Promise<Compact1sSnapshotRecord[]> {
  const all = await idbGetAll<Compact1sSnapshotRecord>("snapshots1s");
  all.sort((a, b) => b.capturedAtMs - a.capturedAtMs);
  return all.slice(0, limit);
}

// ---- Helpers to clean & bound Firestore fields ----
function cleanStr(val: string | undefined | null, maxLen: number): string {
  return (val ?? "").trim().slice(0, maxLen);
}

function cleanStringList(
  items: string[] | undefined,
  maxItems: number,
  maxItemLen: number
): string[] {
  if (!Array.isArray(items)) return [];
  const out: string[] = [];
  for (const item of items) {
    const trimmed = String(item ?? "").trim().slice(0, maxItemLen);
    if (trimmed) out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

function tsToMs(val: unknown): number {
  if (val && typeof val === "object" && "toMillis" in val) {
    try {
      return (val as { toMillis: () => number }).toMillis();
    } catch {
      return Date.now();
    }
  }
  if (typeof val === "number") return val;
  if (typeof val === "string") {
    const t = Date.parse(val);
    return Number.isNaN(t) ? Date.now() : t;
  }
  return Date.now();
}

function canSyncFirestore(user: User | null): user is User {
  return Boolean(
    user &&
      user.emailVerified &&
      (typeof navigator === "undefined" || navigator.onLine)
  );
}

// ---- User Profile Sync ----
export async function syncUserProfileInFirestore(
  user: User,
  totalSavedSessions: number,
  totalDownloadedPlaces: number
): Promise<void> {
  if (!canSyncFirestore(user)) return;
  const uid = sanitizeValidId(user.uid, "user");
  const path = `users/${uid}/private/profile`;
  const ref = doc(db, "users", uid, "private", "profile");

  try {
    const snap = await getDoc(ref);
    const displayName = cleanStr(
      user.displayName || user.email?.split("@")[0] || "Bhuvanesh User",
      120
    );
    const email = user.email ? cleanStr(user.email, 200) : undefined;
    if (!snap.exists()) {
      await setDoc(ref, {
        userId: uid,
        displayName,
        ...(email ? { email } : {}),
        preferredLanguage: "te-IN",
        totalSavedSessions: Math.max(0, Math.floor(totalSavedSessions)),
        totalDownloadedPlaces: Math.max(0, Math.floor(totalDownloadedPlaces)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        ...(email ? { email } : {}),
        preferredLanguage: "te-IN",
        totalSavedSessions: Math.max(0, Math.floor(totalSavedSessions)),
        totalDownloadedPlaces: Math.max(0, Math.floor(totalDownloadedPlaces)),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ---- Local & Cloud Saved Sessions ----
export async function loadLocalSessions(): Promise<SavedSessionRecord[]> {
  const all = await idbGetAll<SavedSessionRecord>("sessions");
  all.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  return all;
}

export async function loadLocalPlacePacks(): Promise<OfflinePlacePackRecord[]> {
  const all = await idbGetAll<OfflinePlacePackRecord>("placePacks");
  all.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  return all;
}

export async function saveSessionLocallyAndCloud(
  session: SavedSessionRecord,
  user: User | null
): Promise<SavedSessionRecord> {
  const ownerId = user ? sanitizeValidId(user.uid, "user") : session.ownerId || "local";
  const normalized: SavedSessionRecord = {
    ...session,
    sessionId: sanitizeValidId(session.sessionId, "sess"),
    ownerId,
    title: cleanStr(session.title || "Conversation Session", 160),
    summary: cleanStr(session.summary || "Saved companion session.", 4000),
    turnsText: cleanStr(session.turnsText, 24000),
    keyFacts: cleanStringList(session.keyFacts, 25, 300),
    fileNames: cleanStringList(session.fileNames, 30, 180),
    turnCount: Math.max(0, Math.min(50000, Math.floor(session.turnCount))),
    audioDurationSec: Math.max(
      0,
      Math.min(86400, Math.round(session.audioDurationSec * 10) / 10)
    ),
    updatedAtMs: Date.now(),
  };

  await idbPut("sessions", normalized);

  if (canSyncFirestore(user)) {
    const uid = sanitizeValidId(user.uid, "user");
    const path = `users/${uid}/sessions/${normalized.sessionId}`;
    const ref = doc(db, "users", uid, "sessions", normalized.sessionId);
    try {
      const existing = await getDoc(ref);
      const optionalLoc: Record<string, unknown> = {};
      if (normalized.placeName) {
        optionalLoc.placeName = cleanStr(normalized.placeName, 240);
      }
      if (
        typeof normalized.latitude === "number" &&
        normalized.latitude >= -90 &&
        normalized.latitude <= 90
      ) {
        optionalLoc.latitude = normalized.latitude;
      }
      if (
        typeof normalized.longitude === "number" &&
        normalized.longitude >= -180 &&
        normalized.longitude <= 180
      ) {
        optionalLoc.longitude = normalized.longitude;
      }

      if (!existing.exists()) {
        await setDoc(ref, {
          sessionId: normalized.sessionId,
          ownerId: uid,
          title: normalized.title,
          mode: normalized.mode,
          ...optionalLoc,
          summary: normalized.summary,
          turnsText: normalized.turnsText,
          keyFacts: normalized.keyFacts,
          fileNames: normalized.fileNames,
          turnCount: normalized.turnCount,
          audioDurationSec: normalized.audioDurationSec,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          title: normalized.title,
          mode: normalized.mode,
          ...optionalLoc,
          summary: normalized.summary,
          turnsText: normalized.turnsText,
          keyFacts: normalized.keyFacts,
          fileNames: normalized.fileNames,
          turnCount: normalized.turnCount,
          audioDurationSec: normalized.audioDurationSec,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  return normalized;
}

export async function deleteSessionLocallyAndCloud(
  sessionId: string,
  user: User | null
): Promise<void> {
  await idbDelete("sessions", sessionId);
  if (canSyncFirestore(user)) {
    const uid = sanitizeValidId(user.uid, "user");
    const sid = sanitizeValidId(sessionId, "sess");
    const path = `users/${uid}/sessions/${sid}`;
    try {
      await deleteDoc(doc(db, "users", uid, "sessions", sid));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }
}

export async function syncSessionsWithFirestore(
  user: User
): Promise<SavedSessionRecord[]> {
  const local = await loadLocalSessions();
  if (!canSyncFirestore(user)) return local;

  const uid = sanitizeValidId(user.uid, "user");
  const colPath = `users/${uid}/sessions`;
  let cloudDocs: SavedSessionRecord[] = [];
  try {
    const q = query(
      collection(db, "users", uid, "sessions"),
      where("ownerId", "==", uid)
    );
    const snap = await getDocs(q);
    cloudDocs = snap.docs.map((d) => {
      const data = d.data();
      return {
        sessionId: String(data.sessionId || d.id),
        ownerId: uid,
        title: String(data.title || "Saved Session"),
        mode:
          data.mode === "walking" ||
          data.mode === "navigation" ||
          data.mode === "music"
            ? data.mode
            : "normal",
        placeName: typeof data.placeName === "string" ? data.placeName : undefined,
        latitude: typeof data.latitude === "number" ? data.latitude : undefined,
        longitude:
          typeof data.longitude === "number" ? data.longitude : undefined,
        summary: String(data.summary || ""),
        turnsText: String(data.turnsText || ""),
        keyFacts: Array.isArray(data.keyFacts) ? data.keyFacts.map(String) : [],
        fileNames: Array.isArray(data.fileNames)
          ? data.fileNames.map(String)
          : [],
        turnCount: Number(data.turnCount || 0),
        audioDurationSec: Number(data.audioDurationSec || 0),
        createdAtMs: tsToMs(data.createdAt),
        updatedAtMs: tsToMs(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colPath);
  }

  const mergedMap = new Map<string, SavedSessionRecord>();
  for (const s of local) {
    mergedMap.set(s.sessionId, s);
  }
  for (const c of cloudDocs) {
    const prev = mergedMap.get(c.sessionId);
    if (!prev || c.updatedAtMs >= prev.updatedAtMs) {
      mergedMap.set(c.sessionId, c);
      await idbPut("sessions", c);
    }
  }

  // Push any local sessions created while offline up to Firestore under this user's account
  for (const s of local) {
    const inCloud = cloudDocs.some((c) => c.sessionId === s.sessionId);
    if (!inCloud) {
      await saveSessionLocallyAndCloud({ ...s, ownerId: uid }, user).catch(
        () => {}
      );
    }
  }

  const merged = [...mergedMap.values()].sort(
    (a, b) => b.updatedAtMs - a.updatedAtMs
  );
  return merged;
}

// ---- Local & Cloud Offline Place Packs ----
function buildSafeDirectionalViewsForFirestore(
  views: OfflinePlacePackRecord["directionalViews"]
): Record<string, string> {
  const out: Record<string, string> = {};
  const allowed: Array<keyof OfflinePlacePackRecord["directionalViews"]> = [
    "north",
    "east",
    "south",
    "west",
    "center",
  ];
  for (const k of allowed) {
    const v = views?.[k];
    if (typeof v === "string" && v.trim()) {
      out[k] = cleanStr(v, 1500);
    }
  }
  return out;
}

export async function savePlacePackLocallyAndCloud(
  pack: OfflinePlacePackRecord,
  user: User | null
): Promise<OfflinePlacePackRecord> {
  const ownerId = user ? sanitizeValidId(user.uid, "user") : pack.ownerId || "local";
  const safeHash =
    pack.contentHash && pack.contentHash.length >= 8
      ? pack.contentHash.slice(0, 128)
      : await computeSha256Hex(`${pack.name}_${pack.centerLat}_${pack.centerLon}`);

  const normalized: OfflinePlacePackRecord = {
    ...pack,
    placeId: sanitizeValidId(pack.placeId, "place"),
    ownerId,
    name: cleanStr(pack.name || "Saved Place", 180),
    address: cleanStr(pack.address, 300),
    centerLat: Math.max(-90, Math.min(90, Number(pack.centerLat) || 0)),
    centerLon: Math.max(-180, Math.min(180, Number(pack.centerLon) || 0)),
    radiusMeters: Math.max(
      15,
      Math.min(5000, Number(pack.radiusMeters) || 75)
    ),
    overviewTe: cleanStr(
      pack.overviewTe || `${pack.name} ఆఫ్‌లైన్ ప్లేస్ ప్యాక్ సిద్ధంగా ఉంది.`,
      4000
    ),
    overviewEn: cleanStr(pack.overviewEn, 4000),
    ambientAudioNotes: cleanStr(pack.ambientAudioNotes, 1500),
    landmarks: cleanStringList(pack.landmarks, 30, 220),
    hazards: cleanStringList(pack.hazards, 20, 220),
    directionalViews: buildSafeDirectionalViewsForFirestore(
      pack.directionalViews
    ),
    contentHash: safeHash,
    updatedAtMs: Date.now(),
  };

  await idbPut("placePacks", normalized);
  await registerKnownAsset({
    hash: normalized.contentHash,
    kind: "place",
    name: normalized.name,
    aiSummary: normalized.overviewTe.slice(0, 400),
    cachedAtMs: Date.now(),
  });

  if (canSyncFirestore(user)) {
    const uid = sanitizeValidId(user.uid, "user");
    const path = `users/${uid}/placePacks/${normalized.placeId}`;
    const ref = doc(db, "users", uid, "placePacks", normalized.placeId);
    try {
      const existing = await getDoc(ref);
      const firestoreBody: Record<string, unknown> = {
        name: normalized.name,
        address: normalized.address,
        centerLat: normalized.centerLat,
        centerLon: normalized.centerLon,
        radiusMeters: normalized.radiusMeters,
        overviewTe: normalized.overviewTe,
        overviewEn: normalized.overviewEn,
        ambientAudioNotes: normalized.ambientAudioNotes,
        landmarks: normalized.landmarks,
        hazards: normalized.hazards,
        directionalViews: normalized.directionalViews,
        contentHash: normalized.contentHash,
      };
      if (!existing.exists()) {
        await setDoc(ref, {
          placeId: normalized.placeId,
          ownerId: uid,
          ...firestoreBody,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          ...firestoreBody,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  return normalized;
}

export async function deletePlacePackLocallyAndCloud(
  placeId: string,
  user: User | null
): Promise<void> {
  await idbDelete("placePacks", placeId);
  if (canSyncFirestore(user)) {
    const uid = sanitizeValidId(user.uid, "user");
    const pid = sanitizeValidId(placeId, "place");
    const path = `users/${uid}/placePacks/${pid}`;
    try {
      await deleteDoc(doc(db, "users", uid, "placePacks", pid));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }
}

export async function syncPlacePacksWithFirestore(
  user: User
): Promise<OfflinePlacePackRecord[]> {
  const local = await loadLocalPlacePacks();
  if (!canSyncFirestore(user)) return local;

  const uid = sanitizeValidId(user.uid, "user");
  const colPath = `users/${uid}/placePacks`;
  let cloudDocs: OfflinePlacePackRecord[] = [];
  try {
    const q = query(
      collection(db, "users", uid, "placePacks"),
      where("ownerId", "==", uid)
    );
    const snap = await getDocs(q);
    cloudDocs = snap.docs.map((d) => {
      const data = d.data();
      return {
        placeId: String(data.placeId || d.id),
        ownerId: uid,
        name: String(data.name || "Saved Place"),
        address: String(data.address || ""),
        centerLat: Number(data.centerLat || 0),
        centerLon: Number(data.centerLon || 0),
        radiusMeters: Number(data.radiusMeters || 75),
        overviewTe: String(data.overviewTe || ""),
        overviewEn: String(data.overviewEn || ""),
        ambientAudioNotes: String(data.ambientAudioNotes || ""),
        landmarks: Array.isArray(data.landmarks)
          ? data.landmarks.map(String)
          : [],
        hazards: Array.isArray(data.hazards) ? data.hazards.map(String) : [],
        directionalViews:
          (data.directionalViews as OfflinePlacePackRecord["directionalViews"]) ??
          {},
        contentHash: String(data.contentHash || `cloud_${d.id}`),
        createdAtMs: tsToMs(data.createdAt),
        updatedAtMs: tsToMs(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colPath);
  }

  const mergedMap = new Map<string, OfflinePlacePackRecord>();
  for (const p of local) {
    mergedMap.set(p.placeId, p);
  }
  for (const c of cloudDocs) {
    const prev = mergedMap.get(c.placeId);
    if (!prev || c.updatedAtMs >= prev.updatedAtMs) {
      // Preserve localVisualThumbs if we already scanned visual thumbs locally
      const combined: OfflinePlacePackRecord = {
        ...c,
        localVisualThumbs: prev?.localVisualThumbs,
        localAudioAvgDb: prev?.localAudioAvgDb,
        localSwaraHint: prev?.localSwaraHint,
      };
      mergedMap.set(c.placeId, combined);
      await idbPut("placePacks", combined);
    }
  }

  for (const p of local) {
    if (!cloudDocs.some((c) => c.placeId === p.placeId)) {
      await savePlacePackLocallyAndCloud({ ...p, ownerId: uid }, user).catch(
        () => {}
      );
    }
  }

  return [...mergedMap.values()].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

// ---- Cross-Session Memory Summarizer ----
export function buildCrossSessionMemorySummary(
  sessions: SavedSessionRecord[],
  maxChars = 3400
): string {
  if (!sessions || sessions.length === 0) return "";
  const lines: string[] = [
    `Total saved prior sessions: ${sessions.length}. Always use this cross-session memory automatically to recognize Bhuvanesh's past conversations, places, files, and preferences without asking him to repeat them:`,
  ];
  for (const s of sessions.slice(0, 10)) {
    const dateStr = new Date(s.updatedAtMs || s.createdAtMs).toLocaleString();
    const placePart = s.placeName ? ` @ ${s.placeName}` : "";
    const filesPart =
      s.fileNames.length > 0 ? ` | Files: ${s.fileNames.join(", ")}` : "";
    const factsPart =
      s.keyFacts.length > 0 ? ` | Key points: ${s.keyFacts.slice(0, 4).join("; ")}` : "";
    const entry = `- [${dateStr}] "${s.title}" (${s.mode}${placePart}, ${s.turnCount} turns): ${s.summary}${factsPart}${filesPart}`;
    if (lines.join("\n").length + entry.length + 2 > maxChars) break;
    lines.push(entry);
  }
  return lines.join("\n");
}

export function buildSessionRecordFromConversation(opts: {
  sessionId?: string;
  ownerId: string;
  mode: AppMode;
  placeName?: string;
  latitude?: number;
  longitude?: number;
  entries: ConversationLogEntry[];
  files: ManagedFileEntry[];
  audioDurationSec: number;
  customTitle?: string;
  createdAtMs?: number;
}): SavedSessionRecord {
  const now = Date.now();
  const sid = opts.sessionId || `sess_${now}_${Math.random().toString(36).slice(2, 6)}`;
  const userTurns = opts.entries.filter((e) => e.speaker === "user");
  const aiTurns = opts.entries.filter((e) => e.speaker === "ai");

  const firstTopic =
    userTurns[0]?.text ||
    aiTurns[0]?.text ||
    opts.placeName ||
    `${opts.mode} session`;
  const title = cleanStr(
    opts.customTitle ||
      `${opts.placeName ? `${opts.placeName}: ` : ""}${firstTopic.slice(0, 80)}`,
    160
  );

  const keyFacts: string[] = [];
  for (const u of userTurns.slice(-5)) {
    keyFacts.push(`User: ${cleanStr(u.text, 220)}`);
  }
  for (const a of aiTurns.slice(-5)) {
    keyFacts.push(`AI: ${cleanStr(a.text, 220)}`);
  }
  for (const f of opts.files.slice(0, 4)) {
    keyFacts.push(`File ${f.name}: ${cleanStr(f.aiSummary || f.category, 180)}`);
  }

  const turnsText = opts.entries
    .slice(-80)
    .map(
      (e) =>
        `[${e.timestamp}] ${e.speaker.toUpperCase()} (${e.mode}): ${e.text}`
    )
    .join("\n");

  const recentAiText = aiTurns
    .slice(-3)
    .map((a) => a.text)
    .join(" ");
  const recentUserText = userTurns
    .slice(-3)
    .map((u) => u.text)
    .join(" ");

  const summary = cleanStr(
    `Mode: ${opts.mode}${opts.placeName ? `, Place: ${opts.placeName}` : ""}. Topics: ${recentUserText || "Voice & surroundings session"}. Key guidance: ${recentAiText || "Companion interaction saved."}`,
    3900
  );

  return {
    sessionId: sanitizeValidId(sid, "sess"),
    ownerId: sanitizeValidId(opts.ownerId || "local", "user"),
    title,
    mode: opts.mode,
    placeName: opts.placeName ? cleanStr(opts.placeName, 240) : undefined,
    latitude: opts.latitude,
    longitude: opts.longitude,
    summary,
    turnsText: cleanStr(turnsText, 24000),
    keyFacts: cleanStringList(keyFacts, 25, 300),
    fileNames: cleanStringList(
      opts.files.map((f) => f.name),
      30,
      180
    ),
    turnCount: opts.entries.length,
    audioDurationSec: Math.round(opts.audioDurationSec * 10) / 10,
    createdAtMs: opts.createdAtMs ?? now,
    updatedAtMs: now,
  };
}

// ---- Export / Import File Pack Helpers (".bhuvanesh-place.json", ".bhuvanesh-session.json") ----
export function exportPlacePackToFile(pack: OfflinePlacePackRecord): string {
  const slug =
    pack.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "place";
  const fileName = `${slug}.bhuvanesh-place.json`;
  const payload = {
    schema: "bhuvanesh-place-pack-v1",
    exportedAt: new Date().toISOString(),
    pack,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload, null, 2));
  triggerAnchorDownload(fileName, bytes, "application/json;charset=utf-8");
  return fileName;
}

export function exportSessionToFile(session: SavedSessionRecord): string {
  const slug =
    session.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "session";
  const fileName = `${slug}.bhuvanesh-session.json`;
  const payload = {
    schema: "bhuvanesh-session-v1",
    exportedAt: new Date().toISOString(),
    session,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload, null, 2));
  triggerAnchorDownload(fileName, bytes, "application/json;charset=utf-8");
  return fileName;
}

export function tryParseImportedPlaceOrSession(text: string):
  | { kind: "place"; pack: OfflinePlacePackRecord }
  | { kind: "session"; session: SavedSessionRecord }
  | null {
  try {
    const parsed = JSON.parse(text) as {
      schema?: string;
      pack?: OfflinePlacePackRecord;
      session?: SavedSessionRecord;
    };
    if (
      parsed?.schema === "bhuvanesh-place-pack-v1" &&
      parsed.pack &&
      parsed.pack.name &&
      parsed.pack.overviewTe
    ) {
      return { kind: "place", pack: parsed.pack };
    }
    if (
      parsed?.schema === "bhuvanesh-session-v1" &&
      parsed.session &&
      parsed.session.title
    ) {
      return { kind: "session", session: parsed.session };
    }
  } catch {
    // not a bhuvanesh pack/session JSON
  }
  return null;
}
