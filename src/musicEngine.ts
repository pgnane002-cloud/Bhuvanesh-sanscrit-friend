export type MusicInstrument =
  | "drums"
  | "tabla"
  | "mridangam"
  | "dholak"
  | "tanpura"
  | "piano"
  | "guitar"
  | "violin"
  | "flute"
  | "sitar"
  | "bass"
  | "orchestra";

export type MusicScale =
  | "major"
  | "minor"
  | "mohanam"
  | "kalyani"
  | "bhairavi"
  | "mayamalavagowla";

export type MusicMeter = "4/4" | "3/4" | "6/8" | "7/8";

export interface LatencyCalibrationResult {
  measuredRoundTripMs: number;
  outputLatencyMs: number;
  inputLatencyMs: number;
  hardwareLatencyMs: number;
  method: "acoustic_loopback" | "hardware_clock";
  confidence: number;
  calibratedAt: string;
}

export interface LiveMusicMetrics {
  isSinging: boolean;
  isVoiced: boolean;
  pitchHz: number | null;
  noteName: string | null;
  swara: string | null;
  centsOff: number | null;
  rmsDb: number;
  toneQuality:
    | "warm_deep"
    | "velvet_balanced"
    | "bright_ringing"
    | "soft_breathy";
  expressionStyle:
    | "calm_devotional"
    | "expressive_classical_gamaka"
    | "joyful_energetic"
    | "tender_melancholic"
    | "bold_powerful";
  detectedBpm: number | null;
  layaName: "Vilamba (Slow)" | "Madhya (Medium)" | "Druta (Fast)" | null;
  beatConfidence: number;
  lastBeatPerfMs: number | null;
  suggestedRootHz: number | null;
  vibratoCents: number;
  updatedAt: string;
}

export interface SingingTurnSummary {
  wasSinging: boolean;
  singingRatio: number;
  voicedFrames: number;
  avgPitchHz: number | null;
  dominantNote: string | null;
  dominantSwara: string | null;
  suggestedRootHz: number | null;
  lowestNote: string | null;
  highestNote: string | null;
  pitchStabilityCents: number;
  detectedBpm: number | null;
  layaName: string | null;
  toneQuality: string;
  expressionStyle: string;
  srutiAccuracyScore: number;
  layaSteadinessScore: number;
  expressionScore: number;
  overallGrade: "S" | "A" | "B" | "C";
}

const NOTE_NAMES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
];

const SWARA_NAMES = [
  "Sa",
  "Ri1",
  "Ri2",
  "Ga2",
  "Ga3",
  "Ma1",
  "Ma2",
  "Pa",
  "Da1",
  "Da2",
  "Ni2",
  "Ni3",
];

const SCALE_INTERVALS: Record<MusicScale, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11], // Shankarabharanam / Ionian
  minor: [0, 2, 3, 5, 7, 8, 10], // Keeravani / Aeolian
  mohanam: [0, 2, 4, 7, 9], // Mohanam / Major Pentatonic
  kalyani: [0, 2, 4, 6, 7, 9, 11], // Kalyani / Lydian
  bhairavi: [0, 1, 3, 5, 7, 8, 10], // Bhairavi / Phrygian
  mayamalavagowla: [0, 1, 4, 5, 7, 8, 11], // Mayamalavagowla
};

export function freqToMidi(hz: number): number {
  return 69 + 12 * Math.log2(hz / 440);
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function freqToNoteInfo(
  hz: number,
  rootHz = 261.63
): {
  noteName: string;
  midiFloat: number;
  nearestMidi: number;
  centsOff: number;
  swara: string;
} {
  const midiFloat = freqToMidi(hz);
  const nearestMidi = Math.round(midiFloat);
  const centsOff = Math.round((midiFloat - nearestMidi) * 100);
  const pc = ((nearestMidi % 12) + 12) % 12;
  const octave = Math.floor(nearestMidi / 12) - 1;
  const noteName = `${NOTE_NAMES[pc]}${octave}`;

  const rootMidi = Math.round(freqToMidi(rootHz));
  const relSemis = Math.round(midiFloat - rootMidi);
  const swaraPc = ((relSemis % 12) + 12) % 12;
  const sthayiOffset = Math.floor(relSemis / 12);
  const sthayiLabel =
    sthayiOffset < 0 ? " (Mandara)" : sthayiOffset > 0 ? " (Tara)" : "";
  const swara = `${SWARA_NAMES[swaraPc]}${sthayiLabel}`;

  return { noteName, midiFloat, nearestMidi, centsOff, swara };
}

export function classifyLaya(
  bpm: number | null
): "Vilamba (Slow)" | "Madhya (Medium)" | "Druta (Fast)" | null {
  if (bpm == null) return null;
  if (bpm < 74) return "Vilamba (Slow)";
  if (bpm <= 116) return "Madhya (Medium)";
  return "Druta (Fast)";
}

/**
 * Normalizes a requested instrument name or free-text label cleanly.
 */
export function normalizeInstrumentList(raw: unknown): MusicInstrument[] {
  const arr = Array.isArray(raw)
    ? raw.map((x) => String(x).toLowerCase().trim())
    : typeof raw === "string"
      ? raw
          .toLowerCase()
          .split(/[,&+/]|and/)
          .map((s) => s.trim())
      : [];
  const resolved = new Set<MusicInstrument>();
  for (const item of arr) {
    if (!item) continue;
    if (item.includes("orchestra") || item.includes("band") || item.includes("all")) {
      resolved.add("orchestra");
      resolved.add("drums");
      resolved.add("piano");
      resolved.add("violin");
      resolved.add("bass");
    } else if (item.includes("tabla")) {
      resolved.add("tabla");
    } else if (item.includes("mridangam") || item.includes("mridang")) {
      resolved.add("mridangam");
    } else if (item.includes("dhol")) {
      resolved.add("dholak");
    } else if (
      item.includes("drum") ||
      item.includes("beat") ||
      item.includes("laya") ||
      item.includes("percussion")
    ) {
      resolved.add("drums");
    } else if (item.includes("tanpura") || item.includes("shruti") || item.includes("sruti") || item.includes("drone")) {
      resolved.add("tanpura");
    } else if (item.includes("piano") || item.includes("key") || item.includes("harmonium") || item.includes("synth")) {
      resolved.add("piano");
    } else if (item.includes("guitar")) {
      resolved.add("guitar");
    } else if (item.includes("violin") || item.includes("string") || item.includes("fiddle")) {
      resolved.add("violin");
    } else if (item.includes("flute") || item.includes("bansuri") || item.includes("venu") || item.includes("wind")) {
      resolved.add("flute");
    } else if (item.includes("sitar") || item.includes("veena") || item.includes("vina")) {
      resolved.add("sitar");
    } else if (item.includes("bass")) {
      resolved.add("bass");
    }
  }
  if (resolved.size === 0) {
    resolved.add("tabla");
    resolved.add("piano");
    resolved.add("flute");
  }
  return [...resolved];
}

/**
 * Measures mobile phone audio round-trip latency using Web Audio clocks plus a
 * short acoustic loopback click test through the raw microphone.
 */
export async function measurePhoneAudioLatency(
  outputCtx: AudioContext,
  inputCtx: AudioContext | null,
  subscribeMicChunks: (
    cb: (samples: Float32Array, sampleRate: number, perfMs: number) => void
  ) => () => void
): Promise<LatencyCalibrationResult> {
  try {
    if (outputCtx.state === "suspended") {
      await Promise.race([
        outputCtx.resume().catch(() => {}),
        new Promise((r) => window.setTimeout(r, 150)),
      ]);
    }
  } catch {
    // ignore
  }

  const outBaseMs = ((outputCtx as AudioContext & { baseLatency?: number }).baseLatency ?? 0.015) * 1000;
  const outPlayMs = ((outputCtx as AudioContext & { outputLatency?: number }).outputLatency ?? 0.04) * 1000;
  const inBaseMs = ((inputCtx as (AudioContext & { baseLatency?: number }) | null)?.baseLatency ?? 0.015) * 1000;
  const hardwareLatencyMs = Math.max(24, Math.round(outBaseMs + outPlayMs + inBaseMs));

  const probeOffsetsMs = [80, 310];
  const probeEmits: number[] = [];
  const detectedEchoLatencies: number[] = [];

  let noiseFloorRms = 0.002;
  let baselineSamples = 0;

  const unsubscribe = subscribeMicChunks((samples, sampleRate, perfMs) => {
    const chunkDurMs = (samples.length / sampleRate) * 1000;
    const chunkStartMs = perfMs - chunkDurMs;

    // Collect pre-click ambient baseline
    if (probeEmits.length === 0 || perfMs < probeEmits[0]) {
      let sumSq = 0;
      for (let i = 0; i < samples.length; i++) sumSq += samples[i] * samples[i];
      const rms = Math.sqrt(sumSq / samples.length);
      noiseFloorRms = (noiseFloorRms * baselineSamples + rms) / (baselineSamples + 1);
      baselineSamples++;
      return;
    }

    // Search for sharpest transient peak within [emit + 18ms, emit + 240ms]
    for (const emitMs of probeEmits) {
      if (perfMs < emitMs + 18 || chunkStartMs > emitMs + 240) continue;
      const winSize = Math.max(32, Math.floor(sampleRate * 0.004));
      for (let start = 0; start + winSize <= samples.length; start += winSize) {
        let peak = 0;
        let sumSq = 0;
        for (let i = start; i < start + winSize; i++) {
          const v = Math.abs(samples[i]);
          if (v > peak) peak = v;
          sumSq += v * v;
        }
        const winRms = Math.sqrt(sumSq / winSize);
        if (winRms > Math.max(0.018, noiseFloorRms * 4.5) && peak > 0.03) {
          const sampleTimeMs = chunkStartMs + (start / sampleRate) * 1000;
          const deltaMs = sampleTimeMs - emitMs;
          if (deltaMs >= 18 && deltaMs <= 260) {
            detectedEchoLatencies.push(deltaMs);
            break;
          }
        }
      }
    }
  });

  try {
    const basePerf = performance.now();
    const baseAudio = outputCtx.currentTime;

    for (const offsetMs of probeOffsetsMs) {
      const startAt = baseAudio + offsetMs / 1000;
      probeEmits.push(basePerf + offsetMs);

      const osc = outputCtx.createOscillator();
      const gain = outputCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(3150, startAt);
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.28, startAt + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.014);
      osc.connect(gain);
      gain.connect(outputCtx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.018);
    }

    await new Promise((r) => window.setTimeout(r, 560));
  } finally {
    unsubscribe();
  }

  let measuredRoundTripMs = hardwareLatencyMs;
  let method: "acoustic_loopback" | "hardware_clock" = "hardware_clock";
  let confidence = 0.55;

  if (detectedEchoLatencies.length > 0) {
    detectedEchoLatencies.sort((a, b) => a - b);
    const median =
      detectedEchoLatencies[Math.floor(detectedEchoLatencies.length / 2)];
    measuredRoundTripMs = Math.max(25, Math.min(380, Math.round(median)));
    method = "acoustic_loopback";
    confidence = detectedEchoLatencies.length >= 2 ? 0.92 : 0.76;
  } else {
    // Heuristic Android/iOS mobile device fallback when speaker loopback is quiet/headphones used
    const isMobileUa = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    measuredRoundTripMs = Math.max(
      hardwareLatencyMs,
      isMobileUa ? 92 : 42
    );
  }

  const outputLatencyMs = Math.round(measuredRoundTripMs * 0.62);
  const inputLatencyMs = Math.max(10, measuredRoundTripMs - outputLatencyMs);

  return {
    measuredRoundTripMs,
    outputLatencyMs,
    inputLatencyMs,
    hardwareLatencyMs,
    method,
    confidence,
    calibratedAt: new Date().toISOString(),
  };
}

/**
 * Real-time human voice pitch, swara, tone, expression & beat/laya analyzer.
 */
export class VoiceMusicAnalyzer {
  private pitchRing: Array<{ t: number; hz: number; conf: number; rms: number }> = [];
  private onsetTimesMs: number[] = [];
  private rmsRing: number[] = [];
  private lastRms = 0;
  private lastOnsetMs = 0;
  private smoothedBpm: number | null = null;
  private suggestedRootHz = 261.63; // Default C4 until user vocal median calibrates Shruti
  private singingStreakMs = 0;
  private lastAnalysisPerfMs = 0;

  // Turn accumulator for singing tests
  private turnActive = false;
  private turnTotalFrames = 0;
  private turnVoicedFrames = 0;
  private turnSingingFrames = 0;
  private turnPitchHzList: number[] = [];
  private turnCentsAbsList: number[] = [];
  private turnBpmList: number[] = [];
  private turnToneCounts = new Map<string, number>();
  private turnExprCounts = new Map<string, number>();

  private currentMetrics: LiveMusicMetrics = {
    isSinging: false,
    isVoiced: false,
    pitchHz: null,
    noteName: null,
    swara: null,
    centsOff: null,
    rmsDb: -60,
    toneQuality: "velvet_balanced",
    expressionStyle: "calm_devotional",
    detectedBpm: null,
    layaName: null,
    beatConfidence: 0,
    lastBeatPerfMs: null,
    suggestedRootHz: 261.63,
    vibratoCents: 0,
    updatedAt: new Date().toISOString(),
  };

  public getMetrics(): LiveMusicMetrics {
    return this.currentMetrics;
  }

  public getSuggestedRootHz(): number {
    return this.suggestedRootHz;
  }

  public startTurn(): void {
    this.turnActive = true;
    this.turnTotalFrames = 0;
    this.turnVoicedFrames = 0;
    this.turnSingingFrames = 0;
    this.turnPitchHzList = [];
    this.turnCentsAbsList = [];
    this.turnBpmList = [];
    this.turnToneCounts.clear();
    this.turnExprCounts.clear();
  }

  public finalizeTurn(): SingingTurnSummary {
    this.turnActive = false;
    const voicedFrames = this.turnVoicedFrames;
    const singingRatio =
      voicedFrames > 0 ? this.turnSingingFrames / voicedFrames : 0;
    const wasSinging = singingRatio >= 0.28 || this.turnSingingFrames >= 5;

    let avgPitchHz: number | null = null;
    let lowestNote: string | null = null;
    let highestNote: string | null = null;
    let dominantNote: string | null = null;
    let dominantSwara: string | null = null;
    let pitchStabilityCents = 0;

    if (this.turnPitchHzList.length > 0) {
      const sorted = [...this.turnPitchHzList].sort((a, b) => a - b);
      const medianHz = sorted[Math.floor(sorted.length / 2)];
      avgPitchHz = Math.round(medianHz * 10) / 10;
      const minHz = sorted[Math.floor(sorted.length * 0.08)] ?? sorted[0];
      const maxHz = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.92))];
      lowestNote = freqToNoteInfo(minHz, this.suggestedRootHz).noteName;
      highestNote = freqToNoteInfo(maxHz, this.suggestedRootHz).noteName;
      const dom = freqToNoteInfo(medianHz, this.suggestedRootHz);
      dominantNote = dom.noteName;
      dominantSwara = dom.swara;
      if (this.turnCentsAbsList.length > 0) {
        pitchStabilityCents = Math.round(
          this.turnCentsAbsList.reduce((s, v) => s + v, 0) /
            this.turnCentsAbsList.length
        );
      }
    }

    const detectedBpm =
      this.turnBpmList.length > 0
        ? Math.round(
            this.turnBpmList.reduce((s, v) => s + v, 0) / this.turnBpmList.length
          )
        : this.smoothedBpm;

    const topKey = (m: Map<string, number>, fallback: string) => {
      let best = fallback;
      let bestCount = -1;
      for (const [k, v] of m.entries()) {
        if (v > bestCount) {
          best = k;
          bestCount = v;
        }
      }
      return best;
    };

    const toneQuality = topKey(this.turnToneCounts, this.currentMetrics.toneQuality);
    const expressionStyle = topKey(
      this.turnExprCounts,
      this.currentMetrics.expressionStyle
    );

    const srutiAccuracyScore =
      this.turnPitchHzList.length > 0
        ? Math.max(40, Math.min(99, Math.round(100 - pitchStabilityCents * 1.15)))
        : 65;
    const layaSteadinessScore =
      detectedBpm != null
        ? Math.max(
            52,
            Math.min(98, Math.round(68 + this.currentMetrics.beatConfidence * 30))
          )
        : 68;
    const expressionScore =
      this.currentMetrics.vibratoCents > 10 && this.currentMetrics.vibratoCents < 55
        ? 90
        : wasSinging
          ? 82
          : 72;

    const avgScore =
      (srutiAccuracyScore + layaSteadinessScore + expressionScore) / 3;
    const overallGrade: "S" | "A" | "B" | "C" =
      avgScore >= 88 ? "S" : avgScore >= 76 ? "A" : avgScore >= 64 ? "B" : "C";

    return {
      wasSinging,
      singingRatio: Math.round(singingRatio * 100) / 100,
      voicedFrames,
      avgPitchHz,
      dominantNote,
      dominantSwara,
      suggestedRootHz: Math.round(this.suggestedRootHz * 10) / 10,
      lowestNote,
      highestNote,
      pitchStabilityCents,
      detectedBpm,
      layaName: classifyLaya(detectedBpm),
      toneQuality,
      expressionStyle,
      srutiAccuracyScore,
      layaSteadinessScore,
      expressionScore,
      overallGrade,
    };
  }

  /**
   * Analyzes raw mic Float32 PCM buffer while filtering speaker drum echoes near scheduled times.
   */
  public processPcmFrame(
    samples: Float32Array,
    sampleRate: number,
    nowPerfMs: number,
    scheduledSpeakerBeatMs: number[] = [],
    measuredLatencyMs = 80
  ): LiveMusicMetrics {
    const dtMs =
      this.lastAnalysisPerfMs > 0
        ? Math.min(250, nowPerfMs - this.lastAnalysisPerfMs)
        : 45;
    this.lastAnalysisPerfMs = nowPerfMs;

    // 1. RMS & dynamic envelope
    let sumSq = 0;
    let zcr = 0;
    let prevSign = samples[0] >= 0;
    for (let i = 0; i < samples.length; i++) {
      const v = samples[i];
      sumSq += v * v;
      const sign = v >= 0;
      if (sign !== prevSign) {
        zcr++;
        prevSign = sign;
      }
    }
    const rms = Math.sqrt(sumSq / Math.max(1, samples.length));
    const rmsDb = Math.max(-65, Math.round(20 * Math.log10(rms + 1e-6)));
    this.rmsRing.push(rms);
    if (this.rmsRing.length > 30) this.rmsRing.shift();

    // 2. Spectral brightness approximation via zero-crossing rate
    const approxZcrHz = (zcr * sampleRate) / (2 * Math.max(1, samples.length));

    // 3. Harmonic autocorrelation pitch (78 Hz .. 880 Hz)
    const isAudible = rms > 0.011;
    let pitchHz: number | null = null;
    let pitchConf = 0;

    if (isAudible) {
      const pitchRes = this.estimatePitchYIN(samples, sampleRate);
      if (pitchRes.hz !== null && pitchRes.confidence >= 0.5) {
        pitchHz = pitchRes.hz;
        pitchConf = pitchRes.confidence;
      }
    }

    const isVoiced = pitchHz !== null && pitchConf >= 0.52;
    if (isVoiced && pitchHz !== null) {
      this.pitchRing.push({ t: nowPerfMs, hz: pitchHz, conf: pitchConf, rms });
      if (this.pitchRing.length > 45) this.pitchRing.shift();

      // Update Shruti tonic estimate cleanly using lower-percentile vocal center
      if (this.pitchRing.length >= 6) {
        const recentHz = this.pitchRing
          .filter((p) => nowPerfMs - p.t < 4500)
          .map((p) => p.hz)
          .sort((a, b) => a - b);
        if (recentHz.length >= 4) {
          const candidateRoot = recentHz[Math.floor(recentHz.length * 0.25)];
          // Normalize candidate root into comfortable C3..B4 range
          let norm = candidateRoot;
          while (norm < 125) norm *= 2;
          while (norm > 440) norm /= 2;
          this.suggestedRootHz =
            this.suggestedRootHz * 0.85 + norm * 0.15;
        }
      }
    }

    // Trim stale pitch entries (> 2.5s old)
    this.pitchRing = this.pitchRing.filter((p) => nowPerfMs - p.t < 2500);

    // 4. Singing detection: sustained harmonic contour (> 150ms sustained pitch or smooth vibrato)
    const vibratoStats = this.computeVibratoStats(nowPerfMs);
    const hasSustainedHarmonics =
      isVoiced && pitchConf >= 0.62 && this.pitchRing.length >= 3;
    if (hasSustainedHarmonics) {
      this.singingStreakMs = Math.min(3000, this.singingStreakMs + dtMs);
    } else {
      this.singingStreakMs = Math.max(0, this.singingStreakMs - dtMs * 1.4);
    }
    const isSinging = this.singingStreakMs >= 160;

    // 5. Tone brightness & vocal expression classification
    let toneQuality: LiveMusicMetrics["toneQuality"] = "velvet_balanced";
    if (approxZcrHz < 650 && (pitchHz ?? 220) < 210) {
      toneQuality = "warm_deep";
    } else if (approxZcrHz > 1800) {
      toneQuality = rms > 0.055 ? "bright_ringing" : "soft_breathy";
    } else if (rms < 0.025 && isAudible) {
      toneQuality = "soft_breathy";
    }

    const avgRms =
      this.rmsRing.reduce((s, v) => s + v, 0) / Math.max(1, this.rmsRing.length);
    const rmsVar =
      this.rmsRing.reduce((s, v) => s + (v - avgRms) ** 2, 0) /
      Math.max(1, this.rmsRing.length);

    let expressionStyle: LiveMusicMetrics["expressionStyle"] = "calm_devotional";
    if (vibratoStats.vibratoCents >= 16 && isSinging) {
      expressionStyle = "expressive_classical_gamaka";
    } else if (rms > 0.085 && (this.smoothedBpm ?? 90) >= 108) {
      expressionStyle = "bold_powerful";
    } else if (rmsVar > 0.00055 && (this.smoothedBpm ?? 90) >= 96) {
      expressionStyle = "joyful_energetic";
    } else if (rms < 0.032 && (pitchHz ?? 220) < 260) {
      expressionStyle = "tender_melancholic";
    }

    // 6. Echo-aware rhythm onset / Laya tracking
    const isNearSpeakerDrumEcho = scheduledSpeakerBeatMs.some((schedMs) => {
      const expectedEchoMs = schedMs + measuredLatencyMs;
      return Math.abs(nowPerfMs - expectedEchoMs) < 38;
    });

    const rmsDelta = rms - this.lastRms;
    this.lastRms = this.lastRms * 0.55 + rms * 0.45;
    let detectedBeatNow = false;

    if (
      !isNearSpeakerDrumEcho &&
      rms > 0.016 &&
      rmsDelta > Math.max(0.009, avgRms * 0.42) &&
      nowPerfMs - this.lastOnsetMs >= 260 &&
      (isVoiced || rms > 0.045)
    ) {
      this.lastOnsetMs = nowPerfMs;
      this.onsetTimesMs.push(nowPerfMs);
      this.onsetTimesMs = this.onsetTimesMs.filter((t) => nowPerfMs - t < 7500);
      detectedBeatNow = true;
    }

    let beatConfidence = this.currentMetrics.beatConfidence * 0.96;
    if (detectedBeatNow && this.onsetTimesMs.length >= 3) {
      const intervals: number[] = [];
      for (let i = 1; i < this.onsetTimesMs.length; i++) {
        const diff = this.onsetTimesMs[i] - this.onsetTimesMs[i - 1];
        if (diff >= 280 && diff <= 1450) {
          intervals.push(diff);
        }
      }
      if (intervals.length >= 2) {
        const sorted = [...intervals].sort((a, b) => a - b);
        const medianMs = sorted[Math.floor(sorted.length / 2)];
        let candidateBpm = 60000 / medianMs;
        while (candidateBpm < 58) candidateBpm *= 2;
        while (candidateBpm > 168) candidateBpm /= 2;

        // Consistency measure
        const consistent = intervals.filter(
          (iv) => Math.abs(iv - medianMs) < medianMs * 0.18
        ).length;
        beatConfidence = Math.min(0.98, consistent / intervals.length);

        const rounded = Math.round(candidateBpm);
        this.smoothedBpm =
          this.smoothedBpm == null
            ? rounded
            : Math.round(this.smoothedBpm * 0.65 + rounded * 0.35);
      }
    }

    const noteInfo =
      pitchHz != null ? freqToNoteInfo(pitchHz, this.suggestedRootHz) : null;

    if (this.turnActive && isAudible) {
      this.turnTotalFrames++;
      if (isVoiced && pitchHz != null && noteInfo) {
        this.turnVoicedFrames++;
        if (isSinging) this.turnSingingFrames++;
        this.turnPitchHzList.push(pitchHz);
        this.turnCentsAbsList.push(Math.abs(noteInfo.centsOff));
        this.turnToneCounts.set(
          toneQuality,
          (this.turnToneCounts.get(toneQuality) ?? 0) + 1
        );
        this.turnExprCounts.set(
          expressionStyle,
          (this.turnExprCounts.get(expressionStyle) ?? 0) + 1
        );
      }
      if (this.smoothedBpm != null) {
        this.turnBpmList.push(this.smoothedBpm);
      }
    }

    this.currentMetrics = {
      isSinging,
      isVoiced,
      pitchHz: pitchHz != null ? Math.round(pitchHz * 10) / 10 : null,
      noteName: noteInfo?.noteName ?? null,
      swara: noteInfo?.swara ?? null,
      centsOff: noteInfo?.centsOff ?? null,
      rmsDb,
      toneQuality,
      expressionStyle,
      detectedBpm: this.smoothedBpm,
      layaName: classifyLaya(this.smoothedBpm),
      beatConfidence: Math.round(beatConfidence * 100) / 100,
      lastBeatPerfMs: this.lastOnsetMs || null,
      suggestedRootHz: Math.round(this.suggestedRootHz * 10) / 10,
      vibratoCents: vibratoStats.vibratoCents,
      updatedAt: new Date().toISOString(),
    };

    return this.currentMetrics;
  }

  private computeVibratoStats(nowPerfMs: number): { vibratoCents: number } {
    const recent = this.pitchRing.filter((p) => nowPerfMs - p.t < 850);
    if (recent.length < 4) return { vibratoCents: 0 };
    const midis = recent.map((p) => freqToMidi(p.hz));
    const mean = midis.reduce((s, v) => s + v, 0) / midis.length;
    const maxDevCents = midis.reduce(
      (mx, v) => Math.max(mx, Math.abs(v - mean) * 100),
      0
    );
    return { vibratoCents: Math.round(maxDevCents) };
  }

  private estimatePitchYIN(
    samples: Float32Array,
    sampleRate: number
  ): { hz: number | null; confidence: number } {
    const stride = sampleRate >= 32000 ? 2 : 1;
    const effRate = sampleRate / stride;
    const n = Math.min(Math.floor(samples.length / stride), 1024);
    const half = Math.floor(n / 2);
    const minLag = Math.max(6, Math.floor(effRate / 880));
    const maxLag = Math.min(half - 1, Math.floor(effRate / 76));
    if (maxLag <= minLag) return { hz: null, confidence: 0 };

    const diff = new Float32Array(maxLag + 1);
    for (let tau = 1; tau <= maxLag; tau++) {
      let sum = 0;
      const tauOffset = tau * stride;
      for (let i = 0; i < half; i++) {
        const idx = i * stride;
        const d = samples[idx] - samples[idx + tauOffset];
        sum += d * d;
      }
      diff[tau] = sum;
    }

    const cmnd = new Float32Array(maxLag + 1);
    cmnd[0] = 1;
    let runningSum = 0;
    for (let tau = 1; tau <= maxLag; tau++) {
      runningSum += diff[tau];
      cmnd[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
    }

    const threshold = 0.19;
    let bestTau = -1;
    let minVal = 1;

    for (let tau = minLag; tau <= maxLag; tau++) {
      if (cmnd[tau] < threshold) {
        while (tau + 1 <= maxLag && cmnd[tau + 1] < cmnd[tau]) {
          tau++;
        }
        bestTau = tau;
        minVal = cmnd[tau];
        break;
      }
      if (cmnd[tau] < minVal) {
        minVal = cmnd[tau];
        bestTau = tau;
      }
    }

    if (bestTau <= 0 || minVal > 0.45) {
      return { hz: null, confidence: 0 };
    }

    // Parabolic interpolation
    let betterTau = bestTau;
    if (bestTau > minLag && bestTau < maxLag) {
      const s0 = cmnd[bestTau - 1];
      const s1 = cmnd[bestTau];
      const s2 = cmnd[bestTau + 1];
      const denom = 2 * (2 * s1 - s2 - s0);
      if (Math.abs(denom) > 1e-6) {
        betterTau = bestTau + (s0 - s2) / denom;
      }
    }

    const hz = effRate / betterTau;
    if (hz < 75 || hz > 900) return { hz: null, confidence: 0 };
    return { hz, confidence: Math.max(0, Math.min(1, 1 - minVal)) };
  }
}

export interface OrchestraStartConfig {
  instruments: MusicInstrument[];
  bpm?: number;
  scale?: MusicScale;
  meter?: MusicMeter;
  rootNoteHz?: number;
  liveFollowUserBeat?: boolean;
  measuredLatencyMs?: number;
}

/**
 * Sample-accurate, latency-compensated polyphonic orchestra synthesizer & band player.
 */
export class MusicOrchestraPlayer {
  private ctx: AudioContext;
  private masterGain: GainNode;
  private tanpuraNodes: Array<{
    osc: OscillatorNode;
    ratio: number;
    stop: () => void;
  }> = [];

  private isPlaying = false;
  private instruments: MusicInstrument[] = ["tabla", "piano"];
  private bpm = 92;
  private scale: MusicScale = "major";
  private meter: MusicMeter = "4/4";
  private rootHz = 261.63;
  private liveFollowUserBeat = true;
  private measuredLatencyMs = 85;
  private duckFactor = 0.62;

  private schedulerTimer: number | null = null;
  private nextSubBeatAudioTime = 0;
  private stepIndex = 0;
  private scheduledBeatPerfTimes: number[] = [];
  private lastAlignedBeatPerfMs = 0;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.52;
    this.masterGain.connect(ctx.destination);
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public getStatus() {
    return {
      isPlaying: this.isPlaying,
      instruments: this.instruments,
      bpm: this.bpm,
      layaName: classifyLaya(this.bpm),
      scale: this.scale,
      meter: this.meter,
      rootNoteHz: Math.round(this.rootHz * 10) / 10,
      rootNote: freqToNoteInfo(this.rootHz).noteName,
      liveFollowUserBeat: this.liveFollowUserBeat,
      measuredLatencyMs: this.measuredLatencyMs,
    };
  }

  public getScheduledSpeakerBeatTimesMs(): number[] {
    const now = performance.now();
    this.scheduledBeatPerfTimes = this.scheduledBeatPerfTimes.filter(
      (t) => now - t < 1500
    );
    return this.scheduledBeatPerfTimes;
  }

  public setMeasuredLatencyMs(ms: number): void {
    this.measuredLatencyMs = Math.max(15, Math.min(450, Math.round(ms)));
  }

  public setDucking(mode: "singing" | "speaking" | "showcase"): void {
    const target =
      mode === "speaking" ? 0.13 : mode === "singing" ? 0.36 : 0.64;
    this.duckFactor = target;
    try {
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.06);
    } catch {
      this.masterGain.gain.value = target;
    }
  }

  public updateKeyAndTempo(opts: {
    bpm?: number;
    rootNoteHz?: number;
    beatObservedPerfMs?: number;
  }): void {
    if (opts.bpm != null && !Number.isNaN(opts.bpm)) {
      const clamped = Math.max(52, Math.min(176, Math.round(opts.bpm)));
      this.bpm = Math.round(this.bpm * 0.55 + clamped * 0.45);
    }
    if (opts.rootNoteHz != null && opts.rootNoteHz >= 80 && opts.rootNoteHz <= 520) {
      this.rootHz = this.rootHz * 0.7 + opts.rootNoteHz * 0.3;
      const nowAudio = this.ctx.currentTime;
      for (const node of this.tanpuraNodes) {
        try {
          node.osc.frequency.setTargetAtTime(
            (this.rootHz / 2) * node.ratio,
            nowAudio,
            0.12
          );
        } catch {
          // ignore if oscillator already stopped
        }
      }
    }

    // Latency-compensated beat phase alignment (smooth damped PLL, never skips beats):
    // T_speaker = T_sched + outputLatency == T_human + k * beatPeriod
    if (
      this.isPlaying &&
      this.liveFollowUserBeat &&
      opts.beatObservedPerfMs != null &&
      opts.beatObservedPerfMs > this.lastAlignedBeatPerfMs + 140
    ) {
      this.lastAlignedBeatPerfMs = opts.beatObservedPerfMs;
      const beatPeriodSec = 60 / this.bpm;
      const beatPeriodMs = beatPeriodSec * 1000;
      const subDurSec = beatPeriodSec / 2;
      const nextQuarterAudioSec =
        this.stepIndex % 2 === 1
          ? this.nextSubBeatAudioTime + subDurSec
          : this.nextSubBeatAudioTime;
      const nowPerf = performance.now();
      const nextQuarterPerfMs =
        nowPerf + (nextQuarterAudioSec - this.ctx.currentTime) * 1000;
      const idealBeatRefPerfMs =
        opts.beatObservedPerfMs - this.measuredLatencyMs;
      const rawDiff = nextQuarterPerfMs - idealBeatRefPerfMs;
      const mod = ((rawDiff % beatPeriodMs) + beatPeriodMs) % beatPeriodMs;
      const wrappedErrorMs = mod > beatPeriodMs / 2 ? mod - beatPeriodMs : mod;

      if (Math.abs(wrappedErrorMs) > 25) {
        const correctionSec = Math.max(
          -0.022,
          Math.min(0.028, (-wrappedErrorMs / 1000) * 0.42)
        );
        this.nextSubBeatAudioTime = Math.max(
          this.ctx.currentTime + 0.01,
          this.nextSubBeatAudioTime + correctionSec
        );
      }
    }
  }

  public start(config: OrchestraStartConfig): void {
    this.stop();
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    this.instruments =
      config.instruments.length > 0 ? config.instruments : ["tabla", "piano"];
    if (config.bpm) {
      this.bpm = Math.max(52, Math.min(176, Math.round(config.bpm)));
    }
    if (config.scale) this.scale = config.scale;
    if (config.meter) this.meter = config.meter;
    if (config.rootNoteHz) this.rootHz = config.rootNoteHz;
    if (config.liveFollowUserBeat !== undefined) {
      this.liveFollowUserBeat = config.liveFollowUserBeat;
    }
    if (config.measuredLatencyMs !== undefined) {
      this.measuredLatencyMs = config.measuredLatencyMs;
    }

    this.isPlaying = true;
    this.stepIndex = 0;
    this.scheduledBeatPerfTimes = [];
    this.lastAlignedBeatPerfMs = 0;
    this.nextSubBeatAudioTime = this.ctx.currentTime + 0.04;
    this.masterGain.gain.setTargetAtTime(
      this.duckFactor,
      this.ctx.currentTime,
      0.03
    );

    if (this.instruments.includes("tanpura")) {
      this.startTanpuraDrone();
    }

    this.schedulerTimer = window.setInterval(() => {
      this.scheduleAhead();
    }, 25);
  }

  public stop(): void {
    this.isPlaying = false;
    this.scheduledBeatPerfTimes = [];
    this.lastAlignedBeatPerfMs = 0;
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    try {
      this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.018);
    } catch {
      this.masterGain.gain.value = 0;
    }
    for (const n of this.tanpuraNodes) {
      try {
        n.stop();
      } catch {
        // ignore
      }
    }
    this.tanpuraNodes = [];
  }

  public playReferenceScale(rootHz: number, scale: MusicScale = "major"): void {
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    const intervals = SCALE_INTERVALS[scale] ?? SCALE_INTERVALS.major;
    const now = this.ctx.currentTime + 0.05;
    const seq = [...intervals, 12];
    seq.forEach((semi, idx) => {
      const freq = rootHz * Math.pow(2, semi / 12);
      this.triggerFluteNote(freq, now + idx * 0.34, 0.3, 0.35);
    });
  }

  private getSubBeatsPerBar(): number {
    if (this.meter === "3/4") return 6; // eighth-note grid
    if (this.meter === "6/8") return 6;
    if (this.meter === "7/8") return 7;
    return 8; // 4/4 / Adi Tala 8 eighth-note grid
  }

  private scheduleAhead(): void {
    if (!this.isPlaying) return;
    const lookaheadSec = 0.12;
    const subPerBar = this.getSubBeatsPerBar();
    const subDurSec =
      this.meter === "6/8" || this.meter === "7/8"
        ? 60 / this.bpm / 2
        : 60 / this.bpm / 2;

    while (this.nextSubBeatAudioTime < this.ctx.currentTime + lookaheadSec) {
      const stepInBar = this.stepIndex % subPerBar;
      const barNumber = Math.floor(this.stepIndex / subPerBar);
      this.scheduleStep(
        stepInBar,
        subPerBar,
        barNumber,
        this.nextSubBeatAudioTime,
        subDurSec
      );
      this.nextSubBeatAudioTime += subDurSec;
      this.stepIndex++;
    }
  }

  private scheduleStep(
    stepInBar: number,
    subPerBar: number,
    barNumber: number,
    when: number,
    subDur: number
  ): void {
    const isDownbeat = stepInBar === 0;
    const isQuarterBeat = stepInBar % 2 === 0;
    const perfDelayMs = Math.max(0, (when - this.ctx.currentTime) * 1000);
    if (isQuarterBeat || isDownbeat) {
      this.scheduledBeatPerfTimes.push(performance.now() + perfDelayMs);
    }

    const scaleIntervals = SCALE_INTERVALS[this.scale] ?? SCALE_INTERVALS.major;
    const chordRoots = [0, 5, 7, 5]; // I - IV - V - IV musical cycle
    const currentChordRootSemi =
      scaleIntervals[
        chordRoots[barNumber % chordRoots.length] % scaleIntervals.length
      ] ?? 0;

    // 1. Drums
    if (this.instruments.includes("drums")) {
      const isKick =
        isDownbeat ||
        (this.meter === "4/4" && (stepInBar === 4 || stepInBar === 3)) ||
        (this.meter === "7/8" && stepInBar === 3);
      const isSnare =
        (this.meter === "4/4" && (stepInBar === 2 || stepInBar === 6)) ||
        (this.meter === "3/4" && stepInBar === 4) ||
        (this.meter === "6/8" && stepInBar === 3) ||
        (this.meter === "7/8" && stepInBar === 5);
      if (isKick) this.triggerKick(when, isDownbeat ? 0.85 : 0.65);
      if (isSnare) this.triggerSnare(when, 0.55);
      this.triggerHiHat(when, isQuarterBeat ? 0.34 : 0.16);
    }

    // 2. Tabla / Mridangam / Dholak
    if (
      this.instruments.includes("tabla") ||
      this.instruments.includes("mridangam") ||
      this.instruments.includes("dholak")
    ) {
      const isMridangam = this.instruments.includes("mridangam");
      const baseHz = this.rootHz / 2;
      // Sam (Dha = bass + na)
      if (isDownbeat) {
        this.triggerTablaBayan(when, baseHz, 0.78);
        this.triggerTablaDayan(when, baseHz * 2, isMridangam ? 0.55 : 0.5, true);
      } else if (isQuarterBeat) {
        // Adi/Teental/Dhin-Na patterns
        const playBayan =
          (this.meter === "4/4" && stepInBar === 2) ||
          (this.meter === "7/8" && stepInBar === 4);
        if (playBayan) {
          this.triggerTablaBayan(when, baseHz * 1.05, 0.6);
        }
        this.triggerTablaDayan(when, baseHz * 2, 0.42, stepInBar === 4);
      } else if (stepInBar === subPerBar - 1) {
        this.triggerTablaDayan(when, baseHz * 2.15, 0.25, false);
      }
    }

    // 3. Bass
    if (this.instruments.includes("bass")) {
      if (isDownbeat || (this.meter === "4/4" && stepInBar === 4)) {
        const bassFreq =
          (this.rootHz / 2) * Math.pow(2, currentChordRootSemi / 12);
        this.triggerBassNote(when, bassFreq, subDur * 1.8, isDownbeat ? 0.55 : 0.4);
      }
    }

    // 4. Piano / Keyboard chords & arpeggios
    if (this.instruments.includes("piano")) {
      if (isDownbeat || (this.meter === "4/4" && stepInBar === 4)) {
        const rootDegree = chordRoots[barNumber % chordRoots.length];
        const chordDegs = [0, 2, 4];
        chordDegs.forEach((offset, idx) => {
          const deg = (rootDegree + offset) % scaleIntervals.length;
          const octShift = rootDegree + offset >= scaleIntervals.length ? 12 : 0;
          const semi = scaleIntervals[deg] + octShift;
          const freq = this.rootHz * Math.pow(2, semi / 12);
          this.triggerPianoNote(when + idx * 0.014, freq, subDur * 2.5, 0.22);
        });
      } else if (!isQuarterBeat && stepInBar % 2 === 1) {
        const deg = scaleIntervals[(barNumber + stepInBar) % scaleIntervals.length];
        const freq = this.rootHz * 2 * Math.pow(2, deg / 12);
        this.triggerPianoNote(when, freq, subDur * 0.9, 0.12);
      }
    }

    // 5. Guitar strums
    if (this.instruments.includes("guitar")) {
      if (isDownbeat || stepInBar === 2 || stepInBar === 5) {
        const rootDegree = chordRoots[barNumber % chordRoots.length];
        [0, 2, 4].forEach((offset, idx) => {
          const deg = (rootDegree + offset) % scaleIntervals.length;
          const octShift = rootDegree + offset >= scaleIntervals.length ? 12 : 0;
          const semi = scaleIntervals[deg] + octShift;
          const freq = this.rootHz * Math.pow(2, semi / 12);
          this.triggerGuitarPluck(when + idx * 0.018, freq, subDur * 1.9, 0.2);
        });
      }
    }

    // 6. Violin / Strings swells
    if (this.instruments.includes("violin")) {
      if (isDownbeat) {
        const deg = scaleIntervals[chordRoots[barNumber % chordRoots.length] % scaleIntervals.length];
        const freq = this.rootHz * Math.pow(2, deg / 12);
        this.triggerViolinSwell(when, freq, subDur * subPerBar * 0.92, 0.24);
      }
    }

    // 7. Flute / Bansuri expressive melodic motif
    if (this.instruments.includes("flute")) {
      if (stepInBar === 0 || stepInBar === 3 || stepInBar === 6) {
        const patternIdx = (barNumber * 3 + stepInBar) % scaleIntervals.length;
        const semi = scaleIntervals[patternIdx];
        const freq = this.rootHz * 2 * Math.pow(2, semi / 12);
        this.triggerFluteNote(freq, when, subDur * 2.2, 0.22);
      }
    }

    // 8. Sitar / Veena plucked resonance
    if (this.instruments.includes("sitar")) {
      if (isQuarterBeat) {
        const semi = scaleIntervals[(barNumber + stepInBar) % scaleIntervals.length];
        const freq = this.rootHz * Math.pow(2, semi / 12);
        this.triggerSitarPluck(when, freq, subDur * 1.7, 0.26);
      }
    }
  }

  private startTanpuraDrone(): void {
    const ratios = [1.5, 2, 2, 1]; // Pa - Sa' - Sa' - Sa
    ratios.forEach((ratio, idx) => {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.value = (this.rootHz / 2) * ratio;
      filter.type = "lowpass";
      filter.frequency.value = 1150;
      filter.Q.value = 3.2;
      gain.gain.value = idx === 3 ? 0.09 : 0.055;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(this.ctx.currentTime + idx * 0.22);
      this.tanpuraNodes.push({
        osc,
        ratio,
        stop: () => {
          osc.stop();
          osc.disconnect();
        },
      });
    });
  }

  private triggerKick(when: number, level: number): void {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(145, when);
    osc.frequency.exponentialRampToValueAtTime(44, when + 0.11);
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.exponentialRampToValueAtTime(level, when + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.24);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(when);
    osc.stop(when + 0.25);
  }

  private triggerSnare(when: number, level: number): void {
    const len = Math.floor(this.ctx.sampleRate * 0.14);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1850;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, when);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.13);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(when);
  }

  private triggerHiHat(when: number, level: number): void {
    const len = Math.floor(this.ctx.sampleRate * 0.045);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 7200;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, when);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.04);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(when);
  }

  private triggerTablaBayan(when: number, baseHz: number, level: number): void {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(Math.max(85, baseHz * 0.92), when);
    osc.frequency.exponentialRampToValueAtTime(Math.max(58, baseHz * 0.56), when + 0.18);
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.exponentialRampToValueAtTime(level, when + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.27);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(when);
    osc.stop(when + 0.28);
  }

  private triggerTablaDayan(
    when: number,
    hz: number,
    level: number,
    openResonance: boolean
  ): void {
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc2.type = "sine";
    osc.frequency.setValueAtTime(hz * 1.01, when);
    osc.frequency.exponentialRampToValueAtTime(hz, when + 0.03);
    osc2.frequency.setValueAtTime(hz * 1.98, when);
    const dur = openResonance ? 0.22 : 0.09;
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.exponentialRampToValueAtTime(level, when + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(this.masterGain);
    osc.start(when);
    osc2.start(when);
    osc.stop(when + dur + 0.01);
    osc2.stop(when + dur + 0.01);
  }

  private triggerBassNote(when: number, hz: number, dur: number, level: number): void {
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(hz, when);
    filter.type = "lowpass";
    filter.frequency.value = 380;
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.exponentialRampToValueAtTime(level, when + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }

  private triggerPianoNote(when: number, hz: number, dur: number, level: number): void {
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc2.type = "sine";
    osc.frequency.setValueAtTime(hz, when);
    osc2.frequency.setValueAtTime(hz * 2, when);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(2800, when);
    filter.frequency.exponentialRampToValueAtTime(900, when + dur);
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.exponentialRampToValueAtTime(level, when + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(when);
    osc2.start(when);
    osc.stop(when + dur + 0.02);
    osc2.stop(when + dur + 0.02);
  }

  private triggerGuitarPluck(when: number, hz: number, dur: number, level: number): void {
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(hz, when);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(2400, when);
    filter.frequency.exponentialRampToValueAtTime(500, when + dur * 0.7);
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.exponentialRampToValueAtTime(level, when + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }

  private triggerViolinSwell(when: number, hz: number, dur: number, level: number): void {
    [-4, 4].forEach((detuneCents) => {
      const osc = this.ctx.createOscillator();
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(hz, when);
      osc.detune.value = detuneCents;
      lfo.frequency.value = 5.4;
      lfoGain.gain.value = 7;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.detune);
      filter.type = "lowpass";
      filter.frequency.value = 1700;
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.linearRampToValueAtTime(level * 0.5, when + Math.min(0.25, dur * 0.35));
      gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(when);
      lfo.start(when);
      osc.stop(when + dur + 0.02);
      lfo.stop(when + dur + 0.02);
    });
  }

  private triggerFluteNote(hz: number, when: number, dur: number, level: number): void {
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(hz * 0.97, when);
    osc.frequency.exponentialRampToValueAtTime(hz, when + 0.045);
    lfo.frequency.value = 5.1;
    lfoGain.gain.value = 10;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.detune);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(level, when + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(when);
    lfo.start(when);
    osc.stop(when + dur + 0.02);
    lfo.stop(when + dur + 0.02);
  }

  private triggerSitarPluck(when: number, hz: number, dur: number, level: number): void {
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(hz * 0.94, when);
    osc.frequency.exponentialRampToValueAtTime(hz, when + 0.07);
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(hz * 3.2, when);
    filter.Q.value = 2.8;
    gain.gain.setValueAtTime(0.001, when);
    gain.gain.exponentialRampToValueAtTime(level, when + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }
}
