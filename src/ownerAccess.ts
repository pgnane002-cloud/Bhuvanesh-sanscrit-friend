import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import {
  db,
  handleFirestoreError,
  OperationType,
  sanitizeValidId,
} from "./sessionStore";

export const PRIMARY_OWNER_EMAIL = "pgnane002@gmail.com";
export const APPLET_ID = "ebe4358a-11be-4b62-a9b5-bae30d297e3e";
export const DEFAULT_SHARED_APP_URL =
  "https://ais-pre-6olszccaehy4u6en5m3lne-962140537646.asia-east1.run.app";
export const DEFAULT_DEV_APP_URL =
  "https://ais-dev-6olszccaehy4u6en5m3lne-962140537646.asia-east1.run.app";
export const DEFAULT_AI_STUDIO_URL = "https://aistudio.google.com/apps";

export type AccentTheme = "amber" | "emerald" | "sky" | "violet";

export interface PublicAppSettings {
  configId: "settings";
  appTitle: string;
  welcomeBannerTe: string;
  publicAppUrl: string;
  accentTheme: AccentTheme;
  customSystemPrompt: string;
  voiceRate: number;
  activeInviteCode: string;
  privateLinkOnly: boolean;
  updatedByUid: string;
  updatedAtMs: number;
}

export interface PrivateAccessLinkRecord {
  linkId: string;
  label: string;
  isActive: boolean;
  customGreetingTe: string;
  targetUrl: string;
  createdByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface OwnerStudioConfig {
  configId: "ownerStudio";
  aiStudioUrl: string;
  lastChangePrompt: string;
  updatedByUid: string;
  updatedAtMs: number;
}

export interface AppOwnerRecord {
  ownerId: string;
  email: string;
  displayName: string;
  addedByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface OwnerModificationRequest {
  reqId: string;
  ownerId: string;
  ownerEmail: string;
  promptText: string;
  appliedSummary: string;
  targetKind: "live_settings" | "ai_studio_prompt";
  createdAtMs: number;
}

export const DEFAULT_PUBLIC_APP_SETTINGS: PublicAppSettings = {
  configId: "settings",
  appTitle: "Bhuvanesh's Sanskrit AI Friend",
  welcomeBannerTe:
    "భువనేష్ సంస్కృత ఏఐ ఫ్రెండ్ సిద్ధంగా ఉంది. ఒకసారి ట్యాప్ చేసి మాట్లాడండి.",
  publicAppUrl: DEFAULT_SHARED_APP_URL,
  accentTheme: "amber",
  customSystemPrompt: "",
  voiceRate: 1.04,
  activeInviteCode: "",
  privateLinkOnly: false,
  updatedByUid: "system",
  updatedAtMs: 0,
};

export const DEFAULT_OWNER_STUDIO_CONFIG: OwnerStudioConfig = {
  configId: "ownerStudio",
  aiStudioUrl: DEFAULT_AI_STUDIO_URL,
  lastChangePrompt: "",
  updatedByUid: "system",
  updatedAtMs: 0,
};

export function sanitizePublicAppUrl(raw?: string | null): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return DEFAULT_SHARED_APP_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return parsed.toString().replace(/\/$/, "").slice(0, 300);
    }
  } catch {
    // ignore invalid URL
  }
  return DEFAULT_SHARED_APP_URL;
}

export function sanitizeAiStudioUrl(raw?: string | null): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return DEFAULT_AI_STUDIO_URL;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === "https:" &&
      parsed.hostname.toLowerCase() === "aistudio.google.com"
    ) {
      return parsed.toString().slice(0, 400);
    }
  } catch {
    // ignore invalid URL
  }
  return DEFAULT_AI_STUDIO_URL;
}

function cleanStr(val: string | undefined | null, maxLen: number): string {
  return (val ?? "").trim().slice(0, maxLen);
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
  return Date.now();
}

export function sanitizePrivateLinkCode(raw?: string | null): string {
  return (raw ?? "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function isValidPrivateLinkCode(code?: string | null): boolean {
  const c = (code ?? "").trim();
  return /^[a-zA-Z0-9_-]{10,64}$/.test(c);
}

export function generateRandomPrivateLinkCode(prefix = "bhuv"): string {
  const cleanPrefix =
    sanitizePrivateLinkCode(prefix).slice(0, 12) || "bhuv";
  const alphabet =
    "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let token = "";
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i++) {
      token += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    token = `${Date.now().toString(36)}${Math.random()
      .toString(36)
      .slice(2, 8)}`;
  }
  return sanitizePrivateLinkCode(`${cleanPrefix}-${token}`).slice(0, 48);
}

export function parseInviteCodeFromInputOrUrl(raw?: string | null): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  if (trimmed.includes("://") || trimmed.includes("?")) {
    try {
      const parsed = trimmed.includes("://")
        ? new URL(trimmed)
        : new URL(`https://example.com/${trimmed.replace(/^\/+/, "")}`);
      const q =
        parsed.searchParams.get("invite") ||
        parsed.searchParams.get("access") ||
        "";
      const code = sanitizePrivateLinkCode(q);
      return isValidPrivateLinkCode(code) ? code : "";
    } catch {
      return "";
    }
  }
  const code = sanitizePrivateLinkCode(trimmed);
  return isValidPrivateLinkCode(code) ? code : "";
}

export function buildPrivateShareUrl(
  baseAppUrl: string,
  inviteCode?: string | null
): string {
  const cleanBase = sanitizePublicAppUrl(baseAppUrl);
  const code = sanitizePrivateLinkCode(inviteCode);
  if (!isValidPrivateLinkCode(code)) {
    return cleanBase;
  }
  try {
    const u = new URL(cleanBase);
    u.searchParams.set("invite", code);
    return u.toString().slice(0, 400);
  } catch {
    return `${DEFAULT_SHARED_APP_URL}/?invite=${encodeURIComponent(code)}`.slice(
      0,
      400
    );
  }
}

export function buildWhatsAppShareHref(
  shareUrl: string,
  appTitle?: string,
  customGreetingTe?: string
): string {
  const cleanUrl = sanitizePublicAppUrl(shareUrl);
  const titleLine = cleanStr(appTitle, 100) || DEFAULT_PUBLIC_APP_SETTINGS.appTitle;
  const greetingLine = cleanStr(customGreetingTe, 240);
  const msg = greetingLine
    ? `${titleLine}\n${greetingLine}\n\nOpen here: ${cleanUrl}`
    : `${titleLine}\nClick this link to open and use the app:\n${cleanUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

function normalizePublicSettings(
  data: Record<string, unknown> | undefined
): PublicAppSettings {
  if (!data) return { ...DEFAULT_PUBLIC_APP_SETTINGS };
  const themeRaw = String(data.accentTheme ?? "amber");
  const accentTheme: AccentTheme =
    themeRaw === "emerald" ||
    themeRaw === "sky" ||
    themeRaw === "violet" ||
    themeRaw === "amber"
      ? themeRaw
      : "amber";
  const rateNum = Number(data.voiceRate);
  const voiceRate =
    Number.isFinite(rateNum) && rateNum >= 0.6 && rateNum <= 1.8
      ? Math.round(rateNum * 100) / 100
      : 1.04;
  const rawInvite = sanitizePrivateLinkCode(
    String(data.activeInviteCode ?? "")
  );

  return {
    configId: "settings",
    appTitle:
      cleanStr(String(data.appTitle ?? ""), 140) ||
      DEFAULT_PUBLIC_APP_SETTINGS.appTitle,
    welcomeBannerTe:
      cleanStr(String(data.welcomeBannerTe ?? ""), 600) ||
      DEFAULT_PUBLIC_APP_SETTINGS.welcomeBannerTe,
    publicAppUrl: sanitizePublicAppUrl(String(data.publicAppUrl ?? "")),
    accentTheme,
    customSystemPrompt: cleanStr(String(data.customSystemPrompt ?? ""), 2500),
    voiceRate,
    activeInviteCode: isValidPrivateLinkCode(rawInvite) ? rawInvite : "",
    privateLinkOnly: Boolean(data.privateLinkOnly),
    updatedByUid: String(data.updatedByUid ?? "system"),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

export async function checkIsVerifiedAppOwner(
  user: User | null
): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email?.toLowerCase() === PRIMARY_OWNER_EMAIL.toLowerCase()) {
    return true;
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return false;
  }
  const uid = sanitizeValidId(user.uid, "user");
  try {
    const snap = await getDoc(doc(db, "appOwners", uid));
    return snap.exists();
  } catch {
    // Permission denied simply means this user is not in the appOwners registry.
    return false;
  }
}

export async function loadPublicAppSettings(): Promise<PublicAppSettings> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { ...DEFAULT_PUBLIC_APP_SETTINGS };
  }
  const path = "appConfig/settings";
  try {
    const snap = await getDoc(doc(db, "appConfig", "settings"));
    if (!snap.exists()) return { ...DEFAULT_PUBLIC_APP_SETTINGS };
    return normalizePublicSettings(snap.data() as Record<string, unknown>);
  } catch (err) {
    console.warn("Could not load public app settings:", err);
    return { ...DEFAULT_PUBLIC_APP_SETTINGS };
  }
}

export function subscribePublicAppSettings(
  onUpdate: (settings: PublicAppSettings) => void
): () => void {
  const path = "appConfig/settings";
  try {
    return onSnapshot(
      doc(db, "appConfig", "settings"),
      (snap) => {
        if (snap.exists()) {
          onUpdate(
            normalizePublicSettings(snap.data() as Record<string, unknown>)
          );
        }
      },
      (err) => {
        console.warn("Public settings subscription notice:", path, err.message);
      }
    );
  } catch {
    return () => {};
  }
}

export async function savePublicAppSettings(
  user: User,
  current: PublicAppSettings,
  patch: Partial<PublicAppSettings>
): Promise<PublicAppSettings> {
  const uid = sanitizeValidId(user.uid, "user");
  const path = "appConfig/settings";
  const ref = doc(db, "appConfig", "settings");

  const rawInvitePatch =
    patch.activeInviteCode !== undefined
      ? sanitizePrivateLinkCode(patch.activeInviteCode)
      : sanitizePrivateLinkCode(current.activeInviteCode);
  const normalizedInviteCode = isValidPrivateLinkCode(rawInvitePatch)
    ? rawInvitePatch
    : "";

  const merged: PublicAppSettings = {
    configId: "settings",
    appTitle:
      cleanStr(patch.appTitle ?? current.appTitle, 140) ||
      DEFAULT_PUBLIC_APP_SETTINGS.appTitle,
    welcomeBannerTe:
      cleanStr(patch.welcomeBannerTe ?? current.welcomeBannerTe, 600) ||
      DEFAULT_PUBLIC_APP_SETTINGS.welcomeBannerTe,
    publicAppUrl: sanitizePublicAppUrl(
      patch.publicAppUrl ?? current.publicAppUrl
    ),
    accentTheme: patch.accentTheme ?? current.accentTheme ?? "amber",
    customSystemPrompt: cleanStr(
      patch.customSystemPrompt ?? current.customSystemPrompt,
      2500
    ),
    voiceRate: Math.max(
      0.6,
      Math.min(
        1.8,
        Math.round(Number(patch.voiceRate ?? current.voiceRate ?? 1.04) * 100) /
          100
      )
    ),
    activeInviteCode: normalizedInviteCode,
    privateLinkOnly:
      patch.privateLinkOnly !== undefined
        ? Boolean(patch.privateLinkOnly)
        : Boolean(current.privateLinkOnly),
    updatedByUid: uid,
    updatedAtMs: Date.now(),
  };

  try {
    const existing = await getDoc(ref);
    const body = {
      appTitle: merged.appTitle,
      welcomeBannerTe: merged.welcomeBannerTe,
      publicAppUrl: merged.publicAppUrl,
      accentTheme: merged.accentTheme,
      customSystemPrompt: merged.customSystemPrompt,
      voiceRate: merged.voiceRate,
      activeInviteCode: merged.activeInviteCode,
      privateLinkOnly: merged.privateLinkOnly,
      updatedByUid: uid,
    };
    if (!existing.exists()) {
      await setDoc(ref, {
        configId: "settings",
        ...body,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...body,
        updatedAt: serverTimestamp(),
      });
    }
    return merged;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

function normalizePrivateLinkDoc(
  docId: string,
  data: Record<string, unknown>
): PrivateAccessLinkRecord {
  const linkId = sanitizePrivateLinkCode(String(data.linkId || docId));
  return {
    linkId,
    label: cleanStr(String(data.label || "WhatsApp Private Link"), 120),
    isActive: Boolean(data.isActive),
    customGreetingTe: cleanStr(String(data.customGreetingTe || ""), 600),
    targetUrl: sanitizePublicAppUrl(String(data.targetUrl || "")),
    createdByUid: String(data.createdByUid || ""),
    createdAtMs: tsToMs(data.createdAt),
    updatedAtMs: tsToMs(data.updatedAt),
  };
}

export async function verifyPrivateAccessLink(
  linkIdRaw: string
): Promise<PrivateAccessLinkRecord | null> {
  const linkId = sanitizePrivateLinkCode(linkIdRaw);
  if (!isValidPrivateLinkCode(linkId)) return null;
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return null;
  }
  const path = `privateLinks/${linkId}`;
  try {
    const snap = await getDoc(doc(db, "privateLinks", linkId));
    if (!snap.exists()) return null;
    return normalizePrivateLinkDoc(
      snap.id,
      snap.data() as Record<string, unknown>
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function listPrivateAccessLinks(): Promise<
  PrivateAccessLinkRecord[]
> {
  const path = "privateLinks";
  try {
    const snap = await getDocs(collection(db, "privateLinks"));
    return snap.docs
      .map((d) =>
        normalizePrivateLinkDoc(d.id, d.data() as Record<string, unknown>)
      )
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function upsertPrivateAccessLink(
  actingUser: User,
  opts: {
    linkId?: string;
    label?: string;
    isActive: boolean;
    customGreetingTe?: string;
    baseAppUrl: string;
  }
): Promise<PrivateAccessLinkRecord> {
  const uid = sanitizeValidId(actingUser.uid, "user");
  const candidate = opts.linkId
    ? sanitizePrivateLinkCode(opts.linkId)
    : generateRandomPrivateLinkCode("bhuv");
  if (!isValidPrivateLinkCode(candidate)) {
    throw new Error(
      "Private link code must be 10–64 characters using letters, numbers, '-' or '_'."
    );
  }
  const label = cleanStr(opts.label || "WhatsApp & Shared Access", 120);
  const customGreetingTe = cleanStr(opts.customGreetingTe || "", 600);
  const targetUrl = buildPrivateShareUrl(opts.baseAppUrl, candidate);
  const path = `privateLinks/${candidate}`;
  const ref = doc(db, "privateLinks", candidate);

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        linkId: candidate,
        label,
        isActive: opts.isActive,
        customGreetingTe,
        targetUrl,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        label,
        isActive: opts.isActive,
        customGreetingTe,
        targetUrl,
        updatedAt: serverTimestamp(),
      });
    }
    return {
      linkId: candidate,
      label,
      isActive: opts.isActive,
      customGreetingTe,
      targetUrl,
      createdByUid: uid,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deletePrivateAccessLink(
  linkIdRaw: string
): Promise<void> {
  const linkId = sanitizePrivateLinkCode(linkIdRaw);
  if (!isValidPrivateLinkCode(linkId)) {
    throw new Error("Invalid private link ID.");
  }
  const path = `privateLinks/${linkId}`;
  try {
    await deleteDoc(doc(db, "privateLinks", linkId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadOwnerStudioConfig(): Promise<OwnerStudioConfig> {
  const path = "appConfig/ownerStudio";
  try {
    const snap = await getDoc(doc(db, "appConfig", "ownerStudio"));
    if (!snap.exists()) return { ...DEFAULT_OWNER_STUDIO_CONFIG };
    const data = snap.data() as Record<string, unknown>;
    return {
      configId: "ownerStudio",
      aiStudioUrl: sanitizeAiStudioUrl(String(data.aiStudioUrl ?? "")),
      lastChangePrompt: cleanStr(String(data.lastChangePrompt ?? ""), 4000),
      updatedByUid: String(data.updatedByUid ?? "system"),
      updatedAtMs: tsToMs(data.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveOwnerStudioConfig(
  user: User,
  current: OwnerStudioConfig,
  patch: Partial<OwnerStudioConfig>
): Promise<OwnerStudioConfig> {
  const uid = sanitizeValidId(user.uid, "user");
  const path = "appConfig/ownerStudio";
  const ref = doc(db, "appConfig", "ownerStudio");

  const next: OwnerStudioConfig = {
    configId: "ownerStudio",
    aiStudioUrl: sanitizeAiStudioUrl(patch.aiStudioUrl ?? current.aiStudioUrl),
    lastChangePrompt: cleanStr(
      patch.lastChangePrompt ?? current.lastChangePrompt,
      4000
    ),
    updatedByUid: uid,
    updatedAtMs: Date.now(),
  };

  try {
    const existing = await getDoc(ref);
    const body = {
      aiStudioUrl: next.aiStudioUrl,
      lastChangePrompt: next.lastChangePrompt,
      updatedByUid: uid,
    };
    if (!existing.exists()) {
      await setDoc(ref, {
        configId: "ownerStudio",
        ...body,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...body,
        updatedAt: serverTimestamp(),
      });
    }
    return next;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function listAppOwners(): Promise<AppOwnerRecord[]> {
  const path = "appOwners";
  try {
    const snap = await getDocs(collection(db, "appOwners"));
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          ownerId: String(data.ownerId || d.id),
          email: String(data.email || ""),
          displayName: String(data.displayName || "Co-Owner"),
          addedByUid: String(data.addedByUid || ""),
          createdAtMs: tsToMs(data.createdAt),
          updatedAtMs: tsToMs(data.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addCoOwner(
  actingUser: User,
  targetUidRaw: string,
  displayNameRaw: string,
  emailRaw?: string
): Promise<AppOwnerRecord> {
  const targetUid = sanitizeValidId(targetUidRaw.trim(), "owner");
  const actingUid = sanitizeValidId(actingUser.uid, "user");
  const displayName = cleanStr(displayNameRaw || "Co-Owner", 120);
  const email = cleanStr(emailRaw || "", 200);
  const path = `appOwners/${targetUid}`;
  const ref = doc(db, "appOwners", targetUid);

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ownerId: targetUid,
        ...(email ? { email } : {}),
        displayName,
        addedByUid: actingUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...(email ? { email } : {}),
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
    return {
      ownerId: targetUid,
      email,
      displayName,
      addedByUid: actingUid,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function removeCoOwner(targetUidRaw: string): Promise<void> {
  const targetUid = sanitizeValidId(targetUidRaw.trim(), "owner");
  const path = `appOwners/${targetUid}`;
  try {
    await deleteDoc(doc(db, "appOwners", targetUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function logOwnerModificationRequest(
  actingUser: User,
  opts: {
    promptText: string;
    appliedSummary: string;
    targetKind: "live_settings" | "ai_studio_prompt";
  }
): Promise<OwnerModificationRequest> {
  const actingUid = sanitizeValidId(actingUser.uid, "user");
  const reqId = `mod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `ownerModRequests/${reqId}`;
  const promptText = cleanStr(opts.promptText, 4000) || "Owner update";
  const appliedSummary = cleanStr(opts.appliedSummary, 1200);
  const ownerEmail = cleanStr(actingUser.email || "", 200);

  try {
    await setDoc(doc(db, "ownerModRequests", reqId), {
      reqId,
      ownerId: actingUid,
      ...(ownerEmail ? { ownerEmail } : {}),
      promptText,
      appliedSummary,
      targetKind: opts.targetKind,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      reqId,
      ownerId: actingUid,
      ownerEmail,
      promptText,
      appliedSummary,
      targetKind: opts.targetKind,
      createdAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listOwnerModificationRequests(
  actingUser: User
): Promise<OwnerModificationRequest[]> {
  const uid = sanitizeValidId(actingUser.uid, "user");
  const path = "ownerModRequests";
  try {
    const { query: fsQuery, where } = await import("firebase/firestore");
    const q = fsQuery(
      collection(db, "ownerModRequests"),
      where("ownerId", "==", uid)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          reqId: String(data.reqId || d.id),
          ownerId: String(data.ownerId || uid),
          ownerEmail: String(data.ownerEmail || ""),
          promptText: String(data.promptText || ""),
          appliedSummary: String(data.appliedSummary || ""),
          targetKind:
            data.targetKind === "live_settings"
              ? ("live_settings" as const)
              : ("ai_studio_prompt" as const),
          createdAtMs: tsToMs(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 20);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
