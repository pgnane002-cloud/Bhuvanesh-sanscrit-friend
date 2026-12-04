import type { ManagedFileEntry } from "./fileManager";
import type {
  AppMode,
  OfflinePlacePackRecord,
  SavedSessionRecord,
} from "./sessionStore";

export interface SurroundingsSecondSnapshot {
  id: string;
  capturedAtMs: number;
  mode: AppMode;
  // Location & Compass
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  speedKmH?: number;
  travelState?: "stationary" | "walking" | "vehicle";
  compassHeadingDeg?: number | null;
  stepsCount?: number;
  address?: string;
  recentCrossedPlaces?: string[];
  nearestPlaces?: string[];
  // Camera
  avgLuma?: number;
  lightLevel?: "dark" | "dim" | "normal" | "bright";
  torchOn?: boolean;
  visualVec?: number[];
  // Raw Microphone Audio
  micRmsDb?: number;
  isVoiced?: boolean;
  isSinging?: boolean;
  pitchHz?: number | null;
  noteName?: string | null;
  swara?: string | null;
  toneQuality?: string;
  expressionStyle?: string;
  detectedBpm?: number | null;
}

export function haversineMetersOffline(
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

/**
 * Downsamples a 32x24 grayscale thumbnail (768 bytes) into a normalized 16x12 vector (192 floats).
 */
export function computeVisualThumbVector(thumbBytes: Uint8Array): number[] {
  const srcW = 32;
  const srcH = 24;
  if (thumbBytes.length < srcW * srcH) return [];
  const dstW = 16;
  const dstH = 12;
  const vec: number[] = new Array(dstW * dstH);
  for (let y = 0; y < dstH; y++) {
    for (let x = 0; x < dstW; x++) {
      const s0 = thumbBytes[y * 2 * srcW + x * 2];
      const s1 = thumbBytes[y * 2 * srcW + x * 2 + 1];
      const s2 = thumbBytes[(y * 2 + 1) * srcW + x * 2];
      const s3 = thumbBytes[(y * 2 + 1) * srcW + x * 2 + 1];
      vec[y * dstW + x] = Math.round(((s0 + s1 + s2 + s3) / (4 * 255)) * 1000) / 1000;
    }
  }
  return vec;
}

export function compareVisualVectors(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let totalDiff = 0;
  for (let i = 0; i < a.length; i++) {
    totalDiff += Math.abs(a[i] - b[i]);
  }
  return Math.max(0, 1 - totalDiff / a.length);
}

export interface PlaceMatchResult {
  pack: OfflinePlacePackRecord;
  matchBy: "gps" | "visual";
  distanceMeters: number | null;
  visualScore: number;
}

export function findMatchingDownloadedPlace(
  lat: number | undefined,
  lon: number | undefined,
  visualVec: number[] | undefined,
  packs: OfflinePlacePackRecord[]
): PlaceMatchResult | null {
  if (!packs || packs.length === 0) return null;

  let bestGps: PlaceMatchResult | null = null;
  if (lat != null && lon != null) {
    for (const pack of packs) {
      if (pack.centerLat === 0 && pack.centerLon === 0) continue;
      const dist = haversineMetersOffline(
        lat,
        lon,
        pack.centerLat,
        pack.centerLon
      );
      if (dist <= pack.radiusMeters) {
        if (
          !bestGps ||
          (bestGps.distanceMeters !== null && dist < bestGps.distanceMeters)
        ) {
          bestGps = {
            pack,
            matchBy: "gps",
            distanceMeters: Math.round(dist),
            visualScore: 0,
          };
        }
      }
    }
  }
  if (bestGps) return bestGps;

  // Fallback visual fingerprint matching (for indoor rooms or when GPS is temporarily missing)
  if (visualVec && visualVec.length > 0) {
    let bestVisual: PlaceMatchResult | null = null;
    for (const pack of packs) {
      for (const thumb of pack.localVisualThumbs ?? []) {
        const sim = compareVisualVectors(visualVec, thumb.vec);
        if (sim >= 0.88 && (!bestVisual || sim > bestVisual.visualScore)) {
          bestVisual = {
            pack,
            matchBy: "visual",
            distanceMeters:
              lat != null && lon != null
                ? Math.round(
                    haversineMetersOffline(
                      lat,
                      lon,
                      pack.centerLat,
                      pack.centerLon
                    )
                  )
                : null,
            visualScore: Math.round(sim * 100) / 100,
          };
        }
      }
    }
    if (bestVisual) return bestVisual;
  }

  return null;
}

function headingToCardinalKey(
  deg: number | null | undefined
): "north" | "east" | "south" | "west" | "center" {
  if (deg == null || Number.isNaN(deg)) return "center";
  const norm = ((deg % 360) + 360) % 360;
  if (norm >= 315 || norm < 45) return "north";
  if (norm >= 45 && norm < 135) return "east";
  if (norm >= 135 && norm < 225) return "south";
  return "west";
}

function cardinalKeyTe(
  k: "north" | "east" | "south" | "west" | "center"
): string {
  switch (k) {
    case "north":
      return "ఉత్తరం";
    case "east":
      return "తూర్పు";
    case "south":
      return "దక్షిణం";
    case "west":
      return "పడమర";
    default:
      return "ముందు";
  }
}

export function formatPlacePackForPrompt(pack: OfflinePlacePackRecord): string {
  const dirs = Object.entries(pack.directionalViews ?? {})
    .filter(([, v]) => Boolean(v))
    .map(([k, v]) => `${k}: ${v}`)
    .join(" | ");
  return `Downloaded Place Pack Active: "${pack.name}" (${pack.address || `${pack.centerLat.toFixed(4)}, ${pack.centerLon.toFixed(4)}`}, radius ${pack.radiusMeters}m).
Overview: ${pack.overviewTe}
Directions: ${dirs || "center view cached"}
Landmarks: ${pack.landmarks.join(", ") || "none"}
Hazards/Safety: ${pack.hazards.join(", ") || "none"}
Ambient Audio Baseline: ${pack.ambientAudioNotes || "quiet"}`;
}

export function answerOfflineRequest(
  queryText: string,
  ctx: {
    placePack: OfflinePlacePackRecord | null;
    sessions: SavedSessionRecord[];
    latestSnapshot: SurroundingsSecondSnapshot | null;
    files: ManagedFileEntry[];
    isOnline: boolean;
  }
): string {
  const q = (queryText || "").toLowerCase().trim();
  const snap = ctx.latestSnapshot;
  const pack = ctx.placePack;
  const parts: string[] = [];

  const headingKey = headingToCardinalKey(snap?.compassHeadingDeg);
  const headingTe = cardinalKeyTe(headingKey);

  // 1. Cross-session / previous session question
  if (
    q.includes("session") ||
    q.includes("previous") ||
    q.includes("last time") ||
    q.includes("remember") ||
    q.includes("history") ||
    q.includes("సెషన్") ||
    q.includes("గత") ||
    q.includes("ముందు మాట్లాడిన") ||
    q.includes("గుర్తు")
  ) {
    if (ctx.sessions.length === 0) {
      return "ఇంకా ఏ సేవ్ చేసిన సెషన్లు లేవు భువనేష్. మన సంభాషణ తర్వాత సెషన్ సేవ్ చేయండి, అప్పుడు ఎప్పుడైనా గుర్తుంచుకుంటాను.";
    }
    const recent = ctx.sessions.slice(0, 3);
    const listText = recent
      .map(
        (s, idx) =>
          `${idx + 1}. ${s.title}${s.placeName ? ` (${s.placeName})` : ""} — ${s.summary.slice(0, 220)}`
      )
      .join(" ");
    return `భువనేష్, మీ సేవ్ చేసిన గత సెషన్లు ${ctx.sessions.length} ఉన్నాయి. తాజా సెషన్లు: ${listText}`;
  }

  // 2. Imported files inspection offline
  if (
    q.includes("file") ||
    q.includes("document") ||
    q.includes("audio") ||
    q.includes("ఫైల్") ||
    q.includes("డాక్యుమెంట్")
  ) {
    if (ctx.files.length > 0) {
      const fList = ctx.files
        .slice(0, 3)
        .map(
          (f) =>
            `${f.name} (${f.category}): ${f.aiSummary || f.textContent?.slice(0, 140) || "లోడ్ అయింది"}`
        )
        .join(" ");
      return `ఆఫ్‌లైన్‌లో ${ctx.files.length} ఫైళ్లు లోడ్ అయి ఉన్నాయి: ${fList}`;
    }
  }

  // 3. Time query
  if (q.includes("time") || q.includes("టైమ్") || q.includes("సమయం")) {
    const nowStr = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    parts.push(`ఇప్పుడు సమయం ${nowStr}.`);
  }

  // 4. Hazards / obstacle / walking safety query
  const askingHazards =
    q.includes("hazard") ||
    q.includes("danger") ||
    q.includes("safe") ||
    q.includes("obstacle") ||
    q.includes("step") ||
    q.includes("walk") ||
    q.includes("ప్రమాద") ||
    q.includes("జాగ్రత్త") ||
    q.includes("అడ్డు") ||
    q.includes("మెట్లు");

  // 5. Direction / what is in front / around query
  const askingDirection =
    q.includes("front") ||
    q.includes("ahead") ||
    q.includes("left") ||
    q.includes("right") ||
    q.includes("behind") ||
    q.includes("around") ||
    q.includes("see") ||
    q.includes("where") ||
    q.includes("place") ||
    q.includes("ముందు") ||
    q.includes("ఎడమ") ||
    q.includes("కుడి") ||
    q.includes("చుట్టూ") ||
    q.includes("ఎక్కడ") ||
    q.includes("ప్రదేశం") ||
    q === "";

  // 6. Sound / Microphone / Music query
  const askingSound =
    q.includes("sound") ||
    q.includes("noise") ||
    q.includes("hear") ||
    q.includes("mic") ||
    q.includes("pitch") ||
    q.includes("sing") ||
    q.includes("శబ్దం") ||
    q.includes("పాట") ||
    q.includes("వినబడ");

  if (pack) {
    parts.push(
      `${ctx.isOnline ? "సేవ్ చేసిన ప్రదేశం" : "ఆఫ్‌లైన్ ప్లేస్"} "${pack.name}" వద్ద ఉన్నారు.`
    );

    if (askingDirection || (!askingHazards && !askingSound)) {
      const dirView =
        pack.directionalViews?.[headingKey] || pack.directionalViews?.center;
      if (dirView) {
        parts.push(
          `మీరు ఇప్పుడు ${headingTe} దిశ వైపు చూస్తున్నారు: ${dirView}`
        );
      } else {
        parts.push(pack.overviewTe);
      }
      if (pack.landmarks.length > 0) {
        parts.push(
          `ముఖ్య గుర్తులు: ${pack.landmarks.slice(0, 5).join(", ")}.`
        );
      }
    } else if (askingHazards) {
      if (pack.hazards.length > 0) {
        parts.push(
          `ఈ ప్రదేశంలో గమనించాల్సిన జాగ్రత్తలు: ${pack.hazards.join(", ")}.`
        );
      } else {
        parts.push("ఈ డౌన్‌లోడ్ చేసిన ప్రదేశంలో ప్రత్యేక ప్రమాదాలు ఏవీ నమోదు కాలేదు.");
      }
    }

    if (askingSound && pack.ambientAudioNotes) {
      parts.push(`ఈ ప్రదేశపు శబ్ద వాతావరణం: ${pack.ambientAudioNotes}.`);
    }
  } else {
    // No downloaded place matched yet; still provide instant offline live 1-second sensor + memory reply
    if (snap?.address) {
      parts.push(`మీరు ప్రస్తుతం ${snap.address} వద్ద ఉన్నారు.`);
    } else if (snap?.latitude != null && snap?.longitude != null) {
      parts.push(
        `జీపీఎస్ స్థానం సిద్ధంగా ఉంది (${snap.latitude.toFixed(4)}, ${snap.longitude.toFixed(4)}).`
      );
    } else {
      parts.push("ప్రస్తుతం ఆఫ్‌లైన్ లోకల్ అసిస్టెంట్ మోడ్‌లో ఉన్నాను.");
    }

    if (snap?.recentCrossedPlaces?.length) {
      parts.push(
        `ఇప్పుడే దాటినవి: ${snap.recentCrossedPlaces.slice(-2).join(", ")}.`
      );
    }
    if (snap?.nearestPlaces?.length) {
      parts.push(
        `దగ్గరలో ఉన్న ప్రదేశాలు: ${snap.nearestPlaces.slice(0, 3).join(", ")}.`
      );
    }
  }

  // Always enrich with live 1-second tri-modal context
  if (snap) {
    if (snap.lightLevel === "dark") {
      parts.push(
        snap.torchOn
          ? "వెలుతురు చీకటిగా ఉంది, టార్చ్ ఆన్‌లో ఉంది."
          : "ఇక్కడ చాలా చీకటిగా ఉంది, అవసరమైతే రెండు వేళ్లతో ట్యాప్ చేసి టార్చ్ ఆన్ చేయండి."
      );
    }
    if (typeof snap.speedKmH === "number" && snap.speedKmH >= 3) {
      parts.push(
        `మీ ప్రయాణ వేగం సుమారు ${snap.speedKmH} కిలోమీటర్లు (${snap.travelState === "vehicle" ? "వాహనం" : "నడక"}).`
      );
    }
    if (askingSound) {
      if (snap.isSinging && snap.swara) {
        parts.push(
          `మీరు ఇప్పుడు ${snap.swara} స్వరంలో (${snap.pitchHz ?? ""} హెర్ట్జ్) పాడుతున్నారు.`
        );
      } else if (typeof snap.micRmsDb === "number") {
        parts.push(
          `మైక్రోఫోన్ శబ్ద స్థాయి ${Math.round(snap.micRmsDb)} డెసిబెల్స్.`
        );
      }
    }
  }

  // Remind briefly of most recent saved session context on open/general query
  if (ctx.sessions.length > 0 && (q === "" || askingDirection)) {
    const latestSess = ctx.sessions[0];
    parts.push(
      `గత సెషన్ "${latestSess.title}" కూడా గుర్తుంది.`
    );
  }

  return parts.join(" ");
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike extends Event {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: Event & { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export async function listenOnceOfflineSpeechRecognition(
  timeoutMs = 5000
): Promise<string> {
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
  if (!Ctor) return "";

  return new Promise<string>((resolve) => {
    let settled = false;
    let rec: SpeechRecognitionLike | null = null;
    const finish = (text: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        rec?.stop();
      } catch {
        // ignore
      }
      resolve(text.trim());
    };

    const timer = window.setTimeout(() => finish(""), timeoutMs);

    try {
      rec = new Ctor();
      rec.lang = "te-IN";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript ?? "";
        finish(transcript);
      };
      rec.onerror = () => finish("");
      rec.onend = () => finish("");
      rec.start();
    } catch {
      finish("");
    }
  });
}
