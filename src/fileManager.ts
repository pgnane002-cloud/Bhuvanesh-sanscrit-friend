import { VoiceMusicAnalyzer } from "./musicEngine";

export type ManagedFileCategory =
  | "text"
  | "audio"
  | "image"
  | "document"
  | "other";

export interface AudioFileAnalysis {
  durationSec: number;
  sampleRate: number;
  channels: number;
  rmsDb: number;
  peakDb: number;
  dominantPitchHz: number | null;
  dominantNote: string | null;
  dominantSwara: string | null;
  detectedBpm: number | null;
  layaName: string | null;
  toneQuality: string;
  expressionStyle: string;
}

export interface ManagedFileEntry {
  id: string;
  name: string;
  relativePath: string;
  mimeType: string;
  size: number;
  category: ManagedFileCategory;
  lastModified: number;
  handle?: FileSystemFileHandle;
  textContent?: string;
  rawBytesBase64?: string;
  extractedYoutubeLinks: string[];
  audioAnalysis?: AudioFileAnalysis;
  aiSummary?: string;
  aiFullUnderstanding?: string;
  inspecting?: boolean;
}

export interface ConversationLogEntry {
  id: string;
  timestamp: string;
  speaker: "user" | "ai" | "system";
  mode: string;
  text: string;
  hasAudio?: boolean;
  details?: string;
}

interface FileSystemPickerWindow extends Window {
  showOpenFilePicker?: (opts?: {
    multiple?: boolean;
    excludeAcceptAllOption?: boolean;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandle[]>;
  showDirectoryPicker?: (opts?: {
    mode?: "read" | "readwrite";
  }) => Promise<FileSystemDirectoryHandle>;
  showSaveFilePicker?: (opts?: {
    suggestedName?: string;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandle>;
}

const TEXT_EXTENSIONS = new Set([
  "txt",
  "md",
  "markdown",
  "html",
  "htm",
  "css",
  "scss",
  "js",
  "jsx",
  "ts",
  "tsx",
  "json",
  "jsonl",
  "csv",
  "tsv",
  "xml",
  "svg",
  "yaml",
  "yml",
  "toml",
  "ini",
  "cfg",
  "conf",
  "env",
  "log",
  "rtf",
  "srt",
  "vtt",
  "sql",
  "py",
  "java",
  "c",
  "cpp",
  "h",
  "sh",
  "bat",
  "url",
  "webloc",
  "tex",
]);

const AUDIO_EXTENSIONS = new Set([
  "wav",
  "mp3",
  "m4a",
  "aac",
  "ogg",
  "oga",
  "opus",
  "flac",
  "webm",
  "amr",
  "3gp",
  "aiff",
]);

const IMAGE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "bmp",
  "ico",
]);

const DOC_EXTENSIONS = new Set(["pdf", "doc", "docx"]);

export function getExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx >= 0 ? filename.slice(idx + 1).toLowerCase() : "";
}

export function classifyFileCategory(
  name: string,
  mimeType: string
): ManagedFileCategory {
  const mime = (mimeType || "").toLowerCase();
  const ext = getExtension(name);
  if (
    mime.startsWith("audio/") ||
    AUDIO_EXTENSIONS.has(ext)
  ) {
    return "audio";
  }
  if (
    mime.startsWith("text/") ||
    mime === "application/json" ||
    mime === "application/xml" ||
    mime === "application/javascript" ||
    mime === "image/svg+xml" ||
    mime === "application/rtf" ||
    TEXT_EXTENSIONS.has(ext)
  ) {
    return "text";
  }
  if (mime.startsWith("image/") || IMAGE_EXTENSIONS.has(ext)) {
    return "image";
  }
  if (mime === "application/pdf" || DOC_EXTENSIONS.has(ext)) {
    return "document";
  }
  return "other";
}

export function extractYoutubeUrlsFromText(text: string): string[] {
  if (!text) return [];
  const matches = text.match(
    /https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?[^\s"'<>]+|shorts\/[A-Za-z0-9_-]+|live\/[A-Za-z0-9_-]+|embed\/[A-Za-z0-9_-]+)|youtu\.be\/[A-Za-z0-9_-]+)[^\s"'<>)]*/gi
  );
  if (!matches) return [];
  const unique = new Set<string>();
  for (const m of matches) {
    unique.add(m.replace(/[.,;!?]+$/, ""));
  }
  return [...unique].slice(0, 10);
}

export function extractYoutubeVideoId(urlOrId: string): string | null {
  const trimmed = (urlOrId || "").trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    if (host.includes("youtu.be")) {
      const id = u.pathname.replace(/^\/+/, "").split("/")[0];
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host.includes("youtube.com")) {
      const v = u.searchParams.get("v");
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split("/").filter(Boolean);
      const idx = parts.findIndex((p) =>
        ["shorts", "live", "embed", "v"].includes(p)
      );
      if (idx >= 0 && parts[idx + 1] && /^[A-Za-z0-9_-]{11}$/.test(parts[idx + 1])) {
        return parts[idx + 1];
      }
    }
  } catch {
    // ignore invalid URL
  }
  return null;
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToUint8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function decodeTextWithFallback(bytes: Uint8Array): string {
  // Handle UTF-8 BOM, UTF-16LE/BE BOM cleanly, else UTF-8
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes);
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes);
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

export async function inspectAudioBufferLocally(
  bytes: Uint8Array
): Promise<AudioFileAnalysis | undefined> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return undefined;

  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioCtx();
    const copyBuf = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(copyBuf).set(bytes);
    const decoded = await ctx.decodeAudioData(copyBuf);
    const ch0 = decoded.getChannelData(0);
    const sr = decoded.sampleRate;

    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < ch0.length; i++) {
      const v = Math.abs(ch0[i]);
      if (v > peak) peak = v;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, ch0.length));
    const rmsDb = Math.max(-65, Math.round(20 * Math.log10(rms + 1e-6)));
    const peakDb = Math.max(-65, Math.round(20 * Math.log10(peak + 1e-6)));

    const analyzer = new VoiceMusicAnalyzer();
    analyzer.startTurn();
    const frameSize = Math.min(4096, Math.max(1024, Math.floor(sr * 0.08)));
    const maxSamples = Math.min(ch0.length, sr * 45);
    let simTimeMs = 1000;
    for (let offset = 0; offset + frameSize <= maxSamples; offset += frameSize) {
      const slice = ch0.subarray(offset, offset + frameSize);
      analyzer.processPcmFrame(slice, sr, simTimeMs, [], 0);
      simTimeMs += (frameSize / sr) * 1000;
    }
    const summary = analyzer.finalizeTurn();

    return {
      durationSec: Math.round(decoded.duration * 100) / 100,
      sampleRate: sr,
      channels: decoded.numberOfChannels,
      rmsDb,
      peakDb,
      dominantPitchHz: summary.avgPitchHz,
      dominantNote: summary.dominantNote,
      dominantSwara: summary.dominantSwara,
      detectedBpm: summary.detectedBpm,
      layaName: summary.layaName,
      toneQuality: summary.toneQuality,
      expressionStyle: summary.expressionStyle,
    };
  } catch {
    return undefined;
  } finally {
    if (ctx) {
      void ctx.close().catch(() => {});
    }
  }
}

export async function readBrowserFileToEntry(
  file: File,
  relativePath?: string,
  handle?: FileSystemFileHandle
): Promise<ManagedFileEntry> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const category = classifyFileCategory(file.name, file.type);

  // Cap stored base64 at 12MB so client memory & API uploads stay reliable
  const cappedBytes =
    bytes.byteLength <= 12 * 1024 * 1024 ? bytes : bytes.subarray(0, 12 * 1024 * 1024);
  const rawBytesBase64 = uint8ToBase64(cappedBytes);

  let textContent: string | undefined;
  let extractedYoutubeLinks: string[] = [];
  if (category === "text") {
    textContent = decodeTextWithFallback(bytes);
    extractedYoutubeLinks = extractYoutubeUrlsFromText(textContent);
  } else if (category === "other" && bytes.byteLength < 250_000) {
    // Sniff UTF-8 text safely for unknown extensions
    const decoded = decodeTextWithFallback(bytes);
    let controlChars = 0;
    const checkLen = Math.min(decoded.length, 512);
    for (let i = 0; i < checkLen; i++) {
      const code = decoded.charCodeAt(i);
      if (code < 9 || (code > 13 && code < 32)) controlChars++;
    }
    if (checkLen > 0 && controlChars / checkLen < 0.03) {
      textContent = decoded;
      extractedYoutubeLinks = extractYoutubeUrlsFromText(decoded);
    }
  }

  let audioAnalysis: AudioFileAnalysis | undefined;
  if (category === "audio") {
    audioAnalysis = await inspectAudioBufferLocally(bytes);
  }

  return {
    id: `f_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: file.name,
    relativePath: relativePath || file.name,
    mimeType:
      file.type ||
      (category === "text"
        ? "text/plain"
        : category === "audio"
          ? "audio/wav"
          : "application/octet-stream"),
    size: file.size,
    category,
    lastModified: file.lastModified || Date.now(),
    handle,
    textContent,
    rawBytesBase64,
    extractedYoutubeLinks,
    audioAnalysis,
    inspecting: true,
  };
}

export async function pickFilesWithNativeApi(): Promise<
  Array<{ file: File; handle?: FileSystemFileHandle; relativePath?: string }> | null
> {
  const win = window as FileSystemPickerWindow;
  if (typeof win.showOpenFilePicker !== "function") {
    return null;
  }
  const handles = await win.showOpenFilePicker({
    multiple: true,
  });
  const items: Array<{
    file: File;
    handle?: FileSystemFileHandle;
    relativePath?: string;
  }> = [];
  for (const handle of handles) {
    const file = await handle.getFile();
    items.push({ file, handle, relativePath: file.name });
  }
  return items;
}

export async function pickFolderWithNativeApi(
  maxFiles = 20
): Promise<
  Array<{ file: File; handle?: FileSystemFileHandle; relativePath?: string }> | null
> {
  const win = window as FileSystemPickerWindow;
  if (typeof win.showDirectoryPicker !== "function") {
    return null;
  }
  const dirHandle = await win.showDirectoryPicker({ mode: "readwrite" });
  const results: Array<{
    file: File;
    handle?: FileSystemFileHandle;
    relativePath?: string;
  }> = [];

  const walk = async (dir: FileSystemDirectoryHandle, prefix: string) => {
    const entries = (
      dir as unknown as {
        values(): AsyncIterable<FileSystemHandle>;
      }
    ).values();
    for await (const handle of entries) {
      if (results.length >= maxFiles) break;
      if (handle.kind === "file") {
        const fh = handle as FileSystemFileHandle;
        const file = await fh.getFile();
        results.push({
          file,
          handle: fh,
          relativePath: prefix ? `${prefix}/${file.name}` : file.name,
        });
      } else if (handle.kind === "directory") {
        const sub = handle as FileSystemDirectoryHandle;
        await walk(sub, prefix ? `${prefix}/${sub.name}` : sub.name);
      }
    }
  };

  await walk(dirHandle, dirHandle.name);
  return results;
}

export function encodeFloat32MonoToWavBytes(
  samples: Float32Array,
  sampleRate = 24000
): Uint8Array {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeStr = (pos: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(pos + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < samples.length; i++) {
    const c = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, c < 0 ? c * 0x8000 : c * 0x7fff, true);
  }
  return new Uint8Array(buffer);
}

/**
 * Decodes any browser-supported audio file bytes, applies optional edits
 * (gainDb, normalize, speedFactor, trimStartSec, trimEndSec, fadeSec), and outputs WAV bytes.
 */
export async function transformAudioBytesToWav(
  sourceBytes: Uint8Array,
  options?: {
    gainDb?: number;
    normalize?: boolean;
    speedFactor?: number;
    trimStartSec?: number;
    trimEndSec?: number;
    fadeSec?: number;
    targetSampleRate?: number;
  }
): Promise<{ wavBytes: Uint8Array; durationSec: number; sampleRate: number }> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) {
    throw new Error("Web Audio API is unavailable for audio conversion.");
  }
  const ctx = new AudioCtx();
  try {
    const copyBuf = new ArrayBuffer(sourceBytes.byteLength);
    new Uint8Array(copyBuf).set(sourceBytes);
    const decoded = await ctx.decodeAudioData(copyBuf);
    const srcSr = decoded.sampleRate;
    const targetSr = options?.targetSampleRate ?? Math.min(44100, srcSr);

    // Mix down all channels cleanly to mono
    const chCount = decoded.numberOfChannels;
    const monoFull = new Float32Array(decoded.length);
    for (let c = 0; c < chCount; c++) {
      const ch = decoded.getChannelData(c);
      for (let i = 0; i < decoded.length; i++) {
        monoFull[i] += ch[i] / chCount;
      }
    }

    const startIdx = Math.max(
      0,
      Math.floor((options?.trimStartSec ?? 0) * srcSr)
    );
    const endIdx =
      options?.trimEndSec != null && options.trimEndSec > 0
        ? Math.min(monoFull.length, Math.floor(options.trimEndSec * srcSr))
        : monoFull.length;
    const slice =
      endIdx > startIdx ? monoFull.subarray(startIdx, endIdx) : monoFull;

    const speed = Math.max(0.4, Math.min(2.5, options?.speedFactor ?? 1));
    const ratio = (srcSr / targetSr) * speed;
    const outLen = Math.max(1, Math.floor(slice.length / ratio));
    const out = new Float32Array(outLen);

    for (let i = 0; i < outLen; i++) {
      const pos = i * ratio;
      const lo = Math.floor(pos);
      const hi = Math.min(lo + 1, slice.length - 1);
      const frac = pos - lo;
      out[i] = slice[lo] * (1 - frac) + slice[hi] * frac;
    }

    if (options?.normalize) {
      let maxAbs = 0;
      for (let i = 0; i < out.length; i++) {
        const v = Math.abs(out[i]);
        if (v > maxAbs) maxAbs = v;
      }
      if (maxAbs > 1e-4) {
        const scale = 0.92 / maxAbs;
        for (let i = 0; i < out.length; i++) out[i] *= scale;
      }
    }

    if (options?.gainDb && options.gainDb !== 0) {
      const gain = Math.pow(10, options.gainDb / 20);
      for (let i = 0; i < out.length; i++) {
        out[i] = Math.max(-1, Math.min(1, out[i] * gain));
      }
    }

    if (options?.fadeSec && options.fadeSec > 0) {
      const fadeSamples = Math.min(
        Math.floor(out.length / 2),
        Math.floor(options.fadeSec * targetSr)
      );
      for (let i = 0; i < fadeSamples; i++) {
        const factor = i / Math.max(1, fadeSamples);
        out[i] *= factor;
        out[out.length - 1 - i] *= factor;
      }
    }

    return {
      wavBytes: encodeFloat32MonoToWavBytes(out, targetSr),
      durationSec: Math.round((out.length / targetSr) * 100) / 100,
      sampleRate: targetSr,
    };
  } finally {
    void ctx.close().catch(() => {});
  }
}

/**
 * Generates a clean multi-page PDF 1.4 byte stream for text/document export or conversion.
 */
export function buildSimplePdfBytes(title: string, bodyText: string): Uint8Array {
  const safeAscii = (s: string) =>
    s
      .replace(/[^\x20-\x7E\n\r\t]/g, (ch) =>
        ch === "\n" ? "\n" : "?"
      )
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");

  const rawLines = `${title}\n${"=".repeat(Math.min(50, title.length))}\n\n${bodyText}`.split(
    /\r?\n/
  );
  const wrapped: string[] = [];
  for (const line of rawLines) {
    if (line.length <= 86) {
      wrapped.push(line);
    } else {
      for (let i = 0; i < line.length; i += 86) {
        wrapped.push(line.slice(i, i + 86));
      }
    }
  }

  const linesPerPage = 44;
  const pages: string[][] = [];
  for (let i = 0; i < wrapped.length; i += linesPerPage) {
    pages.push(wrapped.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push([title || "Document"]);

  const encoder = new TextEncoder();
  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Font
  const pageObjNums: number[] = [];
  let nextObj = 4;

  for (const pageLines of pages) {
    const contentLines: string[] = ["BT", "/F1 10 Tf", "50 750 Td", "14 TL"];
    pageLines.forEach((line, idx) => {
      const escaped = safeAscii(line);
      if (idx === 0) {
        contentLines.push(`(${escaped}) Tj`);
      } else {
        contentLines.push(`T* (${escaped}) Tj`);
      }
    });
    contentLines.push("ET");
    const streamStr = contentLines.join("\n");
    const contentObjNum = nextObj++;
    const pageObjNum = nextObj++;
    pageObjNums.push(pageObjNum);

    objects[contentObjNum] = `${contentObjNum} 0 obj\n<< /Length ${encoder.encode(streamStr).length} >>\nstream\n${streamStr}\nendstream\nendobj\n`;
    objects[pageObjNum] = `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`;
  }

  objects[1] = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pageObjNums.length} >>\nendobj\n`;
  objects[3] = `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`;

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let i = 1; i < nextObj; i++) {
    offsets[i] = encoder.encode(pdf).length;
    pdf += objects[i] || "";
  }
  const xrefPos = encoder.encode(pdf).length;
  pdf += `xref\n0 ${nextObj}\n0000000000 65535 f \n`;
  for (let i = 1; i < nextObj; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${nextObj} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return encoder.encode(pdf);
}

export async function saveBytesToDisk(
  fileName: string,
  bytes: Uint8Array,
  mimeType: string,
  overwriteHandle?: FileSystemFileHandle
): Promise<{ method: "overwritten" | "save_picker" | "download"; fileName: string }> {
  if (overwriteHandle) {
    const writable = await overwriteHandle.createWritable();
    await writable.write(bytes as unknown as BlobPart);
    await writable.close();
    return { method: "overwritten", fileName: overwriteHandle.name || fileName };
  }

  const win = window as FileSystemPickerWindow;
  if (typeof win.showSaveFilePicker === "function") {
    try {
      const handle = await win.showSaveFilePicker({ suggestedName: fileName });
      const writable = await handle.createWritable();
      await writable.write(bytes as unknown as BlobPart);
      await writable.close();
      return { method: "save_picker", fileName: handle.name || fileName };
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw err;
      }
      // Fall through to standard anchor download if gesture/picker failed
    }
  }

  triggerAnchorDownload(fileName, bytes, mimeType);
  return { method: "download", fileName };
}

export function triggerAnchorDownload(
  fileName: string,
  bytes: Uint8Array,
  mimeType: string
): void {
  const blob = new Blob([bytes as unknown as BlobPart], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1500);
}

export function buildConversationTextExport(opts: {
  entries: ConversationLogEntry[];
  importedFiles: ManagedFileEntry[];
  currentMode: string;
  totalAudioDurationSec: number;
}): string {
  const nowStr = new Date().toLocaleString();
  const lines: string[] = [
    "================================================================",
    "BHUVANESH AI COMPANION — CONVERSATION & SESSION EXPORT",
    `Exported At: ${nowStr}`,
    `Current Mode: ${opts.currentMode}`,
    `Recorded Turns Logged: ${opts.entries.length}`,
    `Total Recorded Audio Duration: ${opts.totalAudioDurationSec.toFixed(1)} seconds`,
    "================================================================",
    "",
  ];

  if (opts.importedFiles.length > 0) {
    lines.push("--- IMPORTED FILES IN WORKSPACE ---");
    for (const f of opts.importedFiles) {
      lines.push(
        `• ${f.name} (${f.category}, ${f.mimeType}, ${f.size} bytes)`
      );
      if (f.aiSummary) {
        lines.push(`  Summary: ${f.aiSummary}`);
      }
      if (f.extractedYoutubeLinks.length > 0) {
        lines.push(`  YouTube Links: ${f.extractedYoutubeLinks.join(", ")}`);
      }
      if (f.audioAnalysis) {
        lines.push(
          `  Audio: ${f.audioAnalysis.durationSec}s, ${f.audioAnalysis.sampleRate}Hz, Pitch ${f.audioAnalysis.dominantNote ?? "N/A"} (${f.audioAnalysis.dominantSwara ?? "N/A"}), BPM ${f.audioAnalysis.detectedBpm ?? "N/A"}`
        );
      }
    }
    lines.push("");
  }

  lines.push("--- RECORDED CONVERSATION TIMELINE ---");
  if (opts.entries.length === 0) {
    lines.push("No conversation entries recorded yet in this session.");
  } else {
    for (const entry of opts.entries) {
      const who =
        entry.speaker === "user"
          ? "USER (Bhuvanesh)"
          : entry.speaker === "ai"
            ? "AI COMPANION"
            : "SYSTEM";
      const audioTag = entry.hasAudio ? " [Audio Recorded]" : "";
      lines.push(
        `[${entry.timestamp}] [${entry.mode.toUpperCase()}] ${who}${audioTag}:`
      );
      lines.push(`  ${entry.text}`);
      if (entry.details) {
        lines.push(`  Details: ${entry.details}`);
      }
      lines.push("");
    }
  }

  return lines.join("\n");
}
