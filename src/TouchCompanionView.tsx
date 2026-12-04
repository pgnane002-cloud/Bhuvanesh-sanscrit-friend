import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BookmarkCheck,
  BookmarkPlus,
  Camera,
  Check,
  Compass,
  ExternalLink,
  FileText,
  Flashlight,
  FolderOpen,
  HelpCircle,
  Link2,
  MapPin,
  Menu,
  Mic,
  MicOff,
  Music,
  Navigation,
  Phone,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Volume2,
  X,
  Youtube,
} from "lucide-react";
import {
  formatGpsAccuracyNoticeTe,
  type CollectedInsightItem,
  type MiniSessionMessage,
  type StructuredSessionSummary,
  type TouchCardCategory,
  type TouchCardIconName,
  type TouchIconCard,
  type TravelCheckInAlert,
  type WalkthroughStep,
} from "./touchCompanion";
import { PWAInstallButton } from "./usePWA";

export interface TouchCompanionViewProps {
  appTitle: string;
  userName?: string;
  welcomeBannerTe: string;
  accentTheme: "amber" | "emerald" | "sky" | "violet";
  isOnline: boolean;
  voicePhase: "idle" | "starting" | "listening" | "responding";
  appMode: "normal" | "walking" | "navigation" | "music";
  statusText: string;
  cards: TouchIconCard[];
  activeCategory: "all" | TouchCardCategory;
  onChangeCategory: (cat: "all" | TouchCardCategory) => void;
  isGeneratingCards: boolean;
  topicInput: string;
  onChangeTopicInput: (val: string) => void;
  onGenerateTopicCards: (topic: string, category: TouchCardCategory) => void;
  onScanSurroundingsToCards: () => void;
  openCard: TouchIconCard | null;
  onSelectCard: (card: TouchIconCard | null) => void;
  miniHistory: MiniSessionMessage[];
  miniStepLoading: boolean;
  onSendMiniStep: (text: string) => void;
  onSpeakText: (text: string) => void;
  collectedInsights: CollectedInsightItem[];
  onToggleCollectInsight: (
    cardTitleTe: string,
    category: TouchCardCategory,
    noteTe: string
  ) => void;
  travelAlert: TravelCheckInAlert | null;
  onDismissTravelAlert: () => void;
  gpsAccuracyMeters?: number | null;
  currentAddress?: string | null;
  compassLabelTe?: string | null;
  speedKmH?: number | null;
  activeRouteInfo: {
    destinationName: string;
    nextStep: string;
    remainingMeters: number;
  } | null;
  summaryDrawerOpen: boolean;
  onSetSummaryDrawerOpen: (open: boolean) => void;
  summaryResult: StructuredSessionSummary | null;
  summaryLoading: boolean;
  onGenerateStructuredSummary: () => void;
  onSaveSummaryToAccount: () => void;
  onEnterGestureMode: () => void;
  onTapToTalk: () => void;
  onSwitchMode: (mode: "normal" | "walking" | "navigation" | "music") => void;
  onRunHelpAction: (actionId: NonNullable<WalkthroughStep["actionId"]>) => void;
  onOpenModal: (
    modal:
      | "files"
      | "export"
      | "youtube"
      | "contacts"
      | "places"
      | "sessions"
      | "share"
      | "owner"
  ) => void;
  onImportFiles: () => void;
  onExportChat: () => void;
  onSaveSession: () => void;
  managedFilesCount: number;
  placePacksCount: number;
  activePlaceName?: string | null;
  savedSessionsCount: number;
  needsAuth: boolean;
  googleUserEmail: string | null;
  firebaseConnected: boolean;
  isLoggingIn: boolean;
  onGoogleLogin: () => void;
  onLogout: () => void;
  isAppOwner: boolean;
  aiStudioUrl: string;
  publicAppUrl: string;
}

function renderCardIcon(icon: TouchCardIconName, className = "w-5 h-5") {
  switch (icon) {
    case "sparkles":
      return <Sparkles className={className} />;
    case "book":
      return <BookOpen className={className} />;
    case "music":
      return <Music className={className} />;
    case "camera":
      return <Camera className={className} />;
    case "mic":
      return <Mic className={className} />;
    case "compass":
      return <Compass className={className} />;
    case "mapPin":
      return <MapPin className={className} />;
    case "navigation":
      return <Navigation className={className} />;
    case "flashlight":
      return <Flashlight className={className} />;
    case "phone":
      return <Phone className={className} />;
    case "file":
      return <FileText className={className} />;
    case "shield":
      return <ShieldCheck className={className} />;
    default:
      return <HelpCircle className={className} />;
  }
}

function getAccentButtonClass(
  accentTheme: "amber" | "emerald" | "sky" | "violet"
): string {
  switch (accentTheme) {
    case "emerald":
      return "bg-emerald-500 hover:bg-emerald-400 text-zinc-950";
    case "sky":
      return "bg-sky-400 hover:bg-sky-300 text-zinc-950";
    case "violet":
      return "bg-violet-400 hover:bg-violet-300 text-zinc-950";
    default:
      return "bg-amber-400 hover:bg-amber-300 text-zinc-950";
  }
}

function getAccentIconSurfaceClass(source: TouchIconCard["source"]): string {
  switch (source) {
    case "camera":
      return "bg-sky-500/15 text-sky-300 border border-sky-500/30";
    case "mic":
      return "bg-rose-500/15 text-rose-300 border border-rose-500/30";
    case "location":
      return "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30";
    case "help":
      return "bg-violet-500/15 text-violet-300 border border-violet-500/30";
    default:
      return "bg-amber-500/15 text-amber-300 border border-amber-500/30";
  }
}

export function TouchCompanionView(props: TouchCompanionViewProps) {
  const [toolsDrawerOpen, setToolsDrawerOpen] = useState(false);
  const [modesDrawerOpen, setModesDrawerOpen] = useState(false);
  const [miniInput, setMiniInput] = useState("");
  const [walkthroughStepIdx, setWalkthroughStepIdx] = useState(0);
  const [quizChoiceIdx, setQuizChoiceIdx] = useState<number | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const visibleCards =
    props.activeCategory === "all"
      ? props.cards
      : props.cards.filter((c) => c.category === props.activeCategory);

  const collectedSet = new Set(
    props.collectedInsights.map((i) => `${i.cardTitleTe}::${i.noteTe}`)
  );

  const handleOpenCard = (card: TouchIconCard) => {
    setWalkthroughStepIdx(0);
    setQuizChoiceIdx(null);
    setMiniInput("");
    props.onSelectCard(card);
  };

  const handleTopicSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = props.topicInput.trim();
    if (!q) return;
    const cat: TouchCardCategory =
      props.activeCategory === "all" ? "study" : props.activeCategory;
    props.onGenerateTopicCards(q, cat);
  };

  const handleMiniSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = miniInput.trim();
    if (!q || props.miniStepLoading) return;
    setMiniInput("");
    props.onSendMiniStep(q);
  };

  const uName = (props.userName || "").trim() || "భువనేష్";
  const primaryBtn = getAccentButtonClass(props.accentTheme);
  const accuracyText = formatGpsAccuracyNoticeTe(props.gpsAccuracyMeters);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Compact Sticky Top Header (~48px) */}
      <header className="sticky top-0 z-30 h-12 bg-zinc-950/90 backdrop-blur-md border-b border-zinc-800/80">
        <div className="max-w-6xl mx-auto h-full px-3 sm:px-6 flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300 shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-semibold text-white truncate">
                {props.appTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={props.onEnterGestureMode}
              className="h-9 px-2.5 rounded-lg border border-zinc-800 bg-zinc-900 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap"
              title="Switch to Pure-Black Fullscreen Gesture Pad"
            >
              Gesture Pad
            </button>

            <button
              type="button"
              onClick={() => setToolsDrawerOpen(true)}
              aria-label="Open Tools, Files, Contacts, YouTube, Places & Account"
              className="h-9 px-2.5 rounded-lg border border-zinc-800 bg-zinc-900 text-xs font-medium text-zinc-100 hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Menu className="w-4 h-4" />
              <span>Tools</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 pt-4 pb-24 space-y-5">
        {/* Witty Companion Hero & Quick Scan / Topic Prompt */}
        <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/50 p-4 sm:p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs text-zinc-400">
                {props.isOnline ? "ఆన్‌లైన్ & రా మైక్ రెడీ" : "ఆఫ్‌లైన్ మోడ్ రెడీ"}
                {props.activePlaceName ? ` · సేవ్డ్ ప్లేస్: ${props.activePlaceName}` : ""}
                {typeof props.speedKmH === "number" && props.speedKmH >= 2
                  ? ` · వేగం ${props.speedKmH} km/h`
                  : ""}
              </div>
              <p className="text-base sm:text-lg font-semibold text-white leading-snug">
                {props.welcomeBannerTe}
              </p>
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                {props.statusText}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={props.isGeneratingCards}
                onClick={props.onScanSurroundingsToCards}
                className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition disabled:opacity-60 whitespace-nowrap ${primaryBtn}`}
              >
                <RefreshCw
                  className={`w-4 h-4 ${props.isGeneratingCards ? "animate-spin" : ""}`}
                />
                <span>
                  {props.isGeneratingCards
                    ? "స్కాన్ అవుతోంది..."
                    : "చుట్టూ స్కాన్ -> కార్డులు"}
                </span>
              </button>

              <button
                type="button"
                onClick={props.onTapToTalk}
                className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold border inline-flex items-center gap-2 whitespace-nowrap ${
                  props.voicePhase === "listening"
                    ? "bg-rose-500/20 border-rose-400 text-rose-200"
                    : "bg-zinc-900 border-zinc-700 text-zinc-100 hover:bg-zinc-800"
                }`}
              >
                {props.voicePhase === "listening" ? (
                  <MicOff className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
                <span>
                  {props.voicePhase === "listening"
                    ? "మాట్లాడు... ట్యాప్ ఆఫ్"
                    : props.voicePhase === "starting"
                      ? "కనెక్ట్ అవుతోంది..."
                      : "మాట్లాడు (Voice)"}
                </span>
              </button>
            </div>
          </div>

          {/* Ask or Build New Interactive Cards */}
          <form onSubmit={handleTopicSubmit} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={props.topicInput}
              onChange={(e) => props.onChangeTopicInput(e.target.value)}
              placeholder={`ఏదైనా టాపిక్ అడుగు ${uName} (ఉదా: ఉత్ప్రేక్ష, సంధులు, దగ్గరి గుడి, రాగ లక్షణం)...`}
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              disabled={props.isGeneratingCards || !props.topicInput.trim()}
              className="min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-xs sm:text-sm font-semibold text-white inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4 text-amber-300" />
              <span>కార్డులు తెచ్చుకో</span>
            </button>
          </form>
        </section>

        {/* Friendly Travel Check-In Notification & Active Route Step Card */}
        {(props.travelAlert || props.activeRouteInfo) && (
          <section className="rounded-2xl border border-emerald-500/40 bg-emerald-950/25 p-4 space-y-2.5">
            {props.travelAlert && (
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold">
                    <Navigation className="w-4 h-4" />
                    <span>ట్రావెల్ చెక్-ఇన్ అలర్ట్</span>
                  </div>
                  <p className="text-sm sm:text-base font-semibold text-white">
                    {props.travelAlert.headlineTe}
                  </p>
                  <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
                    {props.travelAlert.detailTe}
                  </p>
                  <p className="text-xs text-amber-200/90">
                    {props.travelAlert.accuracyNoticeTe}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      props.onSpeakText(
                        `${props.travelAlert?.headlineTe}. ${props.travelAlert?.detailTe}`
                      )
                    }
                    className="min-h-[44px] min-w-[44px] rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 flex items-center justify-center hover:bg-emerald-500/30"
                    aria-label="Speak travel check-in aloud"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={props.onDismissTravelAlert}
                    className="min-h-[44px] min-w-[44px] rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-300 flex items-center justify-center hover:bg-zinc-800"
                    aria-label="Dismiss travel alert"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {props.activeRouteInfo && (
              <div className="pt-2 border-t border-emerald-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-xs text-emerald-300 font-medium">
                    గమ్యం: {props.activeRouteInfo.destinationName} · మిగిలిన దూరం{" "}
                    <span className="font-mono-num">
                      {props.activeRouteInfo.remainingMeters}m
                    </span>
                  </div>
                  <div className="text-sm text-white font-medium">
                    {props.activeRouteInfo.nextStep}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => props.onRunHelpAction("ping_compass")}
                  className="min-h-[44px] px-3.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 whitespace-nowrap"
                >
                  దిశ బీకన్ ప్లే చెయ్
                </button>
              </div>
            )}
          </section>
        )}

        {/* Category Filter Tabs & Live GPS Accuracy Strip */}
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Explore Categories"
              className="flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  { id: "all", label: "అన్నీ (All)" },
                  { id: "study", label: "స్టడీ (Study)" },
                  { id: "surroundings", label: "పరిసరాలు (Camera/Mic)" },
                  { id: "travel", label: "ప్రయాణం & మ్యాప్" },
                  { id: "help", label: "ఫోన్ సహాయం" },
                ] as const
              ).map((tab) => {
                const active = props.activeCategory === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => props.onChangeCategory(tab.id)}
                    className={`min-h-[44px] px-3.5 rounded-xl text-xs sm:text-sm font-medium transition whitespace-nowrap ${
                      active
                        ? "bg-zinc-100 text-zinc-950 font-semibold"
                        : "bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {props.collectedInsights.length > 0 && (
              <button
                type="button"
                onClick={props.onGenerateStructuredSummary}
                className="min-h-[44px] px-3.5 rounded-xl bg-amber-400/15 border border-amber-400/40 text-amber-200 text-xs sm:text-sm font-semibold hover:bg-amber-400/25 inline-flex items-center gap-2 whitespace-nowrap"
              >
                <BookmarkCheck className="w-4 h-4" />
                <span>సమ్మరీ తయారు చెయ్ ({props.collectedInsights.length})</span>
              </button>
            )}
          </div>

          {(props.activeCategory === "travel" ||
            props.activeCategory === "surroundings" ||
            props.activeCategory === "all") && (
            <div className="text-xs text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-1 px-1">
              <span>{accuracyText}</span>
              {props.currentAddress && (
                <span>· {props.currentAddress.split(",").slice(0, 2).join(", ")}</span>
              )}
              {props.compassLabelTe && <span>· దిశ: {props.compassLabelTe}</span>}
            </div>
          )}
        </section>

        {/* Responsive Touch Icon Cards Grid */}
        <section aria-label="Interactive Touch Session Cards">
          {visibleCards.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-8 text-center space-y-3">
              <p className="text-sm text-zinc-300">
                ఈ విభాగంలో కార్డ్స్ కోసం &ldquo;చుట్టూ స్కాన్ -&gt; కార్డులు&rdquo; నొక్కు {uName}!
              </p>
              <button
                type="button"
                onClick={props.onScanSurroundingsToCards}
                className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold ${primaryBtn}`}
              >
                ఇప్పుడే స్కాన్ చేయి
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {visibleCards.map((card) => {
                const isCollected = collectedSet.has(
                  `${card.titleTe}::${card.insightSeed}`
                );
                return (
                  <div
                    key={card.id}
                    className="group rounded-2xl border border-zinc-800/90 bg-zinc-900/70 hover:bg-zinc-900 hover:border-zinc-700 transition flex flex-col justify-between p-4 gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenCard(card)}
                      className="text-left space-y-3 focus:outline-none"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div
                          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${getAccentIconSurfaceClass(
                            card.source
                          )}`}
                        >
                          {renderCardIcon(card.icon, "w-5 h-5")}
                        </div>
                        <span className="text-[11px] text-zinc-400 font-medium text-right leading-snug pt-0.5">
                          {card.metaText}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <h2 className="text-base font-semibold text-white leading-snug group-hover:text-amber-200 transition-colors">
                          {card.titleTe}
                        </h2>
                        <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed line-clamp-2">
                          {card.subtitleTe}
                        </p>
                      </div>
                    </button>

                    <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenCard(card)}
                        className="min-h-[44px] px-2 -ml-2 rounded-lg text-xs font-semibold text-amber-300 hover:text-amber-200 inline-flex items-center gap-1"
                      >
                        <span>
                          {card.steps ? `${card.steps.length} స్టెప్స్ తెరువు` : "ఓపెన్ & చాట్"}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          props.onToggleCollectInsight(
                            card.titleTe,
                            card.category,
                            card.insightSeed
                          )
                        }
                        aria-label={
                          isCollected
                            ? `Remove ${card.titleTe} from summary`
                            : `Collect ${card.titleTe} for summary`
                        }
                        className={`min-h-[44px] px-2.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition ${
                          isCollected
                            ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                            : "bg-zinc-950 text-zinc-300 border border-zinc-800 hover:bg-zinc-800"
                        }`}
                      >
                        {isCollected ? (
                          <BookmarkCheck className="w-3.5 h-3.5" />
                        ) : (
                          <BookmarkPlus className="w-3.5 h-3.5" />
                        )}
                        <span>{isCollected ? "సేవ్డ్" : "కలెక్ట్"}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Ergonomic One-Handed Bottom Thumb Dock (h-14 = 56px, within 15% cap) */}
      <nav
        aria-label="Quick thumb actions"
        className="fixed bottom-0 left-0 right-0 z-30 h-14 bg-zinc-950/95 backdrop-blur-md border-t border-zinc-800/90"
      >
        <div className="max-w-6xl mx-auto h-full px-2 sm:px-6 grid grid-cols-4 gap-1.5 items-center">
          <button
            type="button"
            onClick={props.onTapToTalk}
            className={`min-h-[44px] rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold transition ${
              props.voicePhase === "listening"
                ? "bg-rose-500 text-white"
                : "bg-zinc-900 text-zinc-100 hover:bg-zinc-800"
            }`}
          >
            {props.voicePhase === "listening" ? (
              <MicOff className="w-4 h-4" />
            ) : (
              <Mic className="w-4 h-4 text-amber-300" />
            )}
            <span className="truncate">
              {props.voicePhase === "listening" ? "ఆపు" : "మాట్లాడు"}
            </span>
          </button>

          <button
            type="button"
            onClick={props.onScanSurroundingsToCards}
            className="min-h-[44px] rounded-xl bg-zinc-900 text-zinc-100 hover:bg-zinc-800 flex items-center justify-center gap-1.5 text-xs font-semibold"
          >
            <Camera className="w-4 h-4 text-sky-300" />
            <span className="truncate">స్కాన్</span>
          </button>

          <button
            type="button"
            onClick={() => setModesDrawerOpen(true)}
            className="min-h-[44px] rounded-xl bg-zinc-900 text-zinc-100 hover:bg-zinc-800 flex items-center justify-center gap-1.5 text-xs font-semibold"
          >
            <Compass className="w-4 h-4 text-emerald-300" />
            <span className="truncate">
              {props.appMode === "normal"
                ? "మోడ్"
                : props.appMode === "walking"
                  ? "నడక"
                  : props.appMode === "navigation"
                    ? "నావ్"
                    : "పాట"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              props.onSetSummaryDrawerOpen(true);
              if (!props.summaryResult) {
                props.onGenerateStructuredSummary();
              }
            }}
            className="min-h-[44px] rounded-xl bg-zinc-900 text-zinc-100 hover:bg-zinc-800 flex items-center justify-center gap-1.5 text-xs font-semibold"
          >
            <BookmarkCheck className="w-4 h-4 text-amber-300" />
            <span className="truncate">
              సమ్మరీ ({props.collectedInsights.length})
            </span>
          </button>
        </div>
      </nav>

      {/* Interactive Mini-Session Sheet / Modal */}
      {props.openCard && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={props.openCard.titleTe}
          className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-2xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-zinc-950 border border-zinc-800 text-zinc-100 p-4 sm:p-6 space-y-4">
            {/* Sheet Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${getAccentIconSurfaceClass(
                    props.openCard.source
                  )}`}
                >
                  {renderCardIcon(props.openCard.icon, "w-5 h-5")}
                </div>
                <div className="min-w-0">
                  <div className="text-xs text-zinc-400">
                    {props.openCard.metaText}
                  </div>
                  <h2 className="text-lg font-bold text-white leading-snug">
                    {props.openCard.titleTe}
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const lastAi =
                      [...props.miniHistory].reverse().find((m) => m.role === "ai")
                        ?.textTe || props.openCard?.starterReplyTe || "";
                    props.onSpeakText(lastAi);
                  }}
                  aria-label="Read aloud in Telugu"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-zinc-900 border border-zinc-800 text-amber-300 hover:bg-zinc-800 flex items-center justify-center"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => props.onSelectCard(null)}
                  aria-label="Close card session"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {props.openCard.sensorAccuracyNoteTe && (
              <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 px-3.5 py-2.5 text-xs text-amber-200/90">
                {props.openCard.sensorAccuracyNoteTe}
              </div>
            )}

            {/* Step-by-Step Walkthrough Mode (Phone Help Cards) */}
            {props.openCard.steps && props.openCard.steps.length > 0 && (
              <div className="rounded-2xl border border-violet-500/35 bg-violet-950/20 p-4 space-y-3">
                {(() => {
                  const steps = props.openCard?.steps ?? [];
                  const curStep = steps[Math.min(walkthroughStepIdx, steps.length - 1)];
                  if (!curStep) return null;
                  return (
                    <>
                      <div className="flex items-center justify-between text-xs text-violet-300 font-semibold">
                        <span>{curStep.titleTe}</span>
                        <span className="font-mono-num">
                          {walkthroughStepIdx + 1} / {steps.length}
                        </span>
                      </div>
                      <p className="text-sm text-white leading-relaxed">
                        {curStep.instructionTe}
                      </p>
                      <p className="text-xs text-zinc-300">
                        టిప్: {curStep.tipTe}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={walkthroughStepIdx === 0}
                            onClick={() =>
                              setWalkthroughStepIdx((i) => Math.max(0, i - 1))
                            }
                            className="min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-medium disabled:opacity-40 inline-flex items-center gap-1"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>వెనుకకు</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (walkthroughStepIdx < steps.length - 1) {
                                setWalkthroughStepIdx((i) => i + 1);
                              } else {
                                props.onToggleCollectInsight(
                                  props.openCard!.titleTe,
                                  props.openCard!.category,
                                  props.openCard!.insightSeed
                                );
                              }
                            }}
                            className="min-h-[44px] px-3.5 rounded-xl bg-violet-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            {walkthroughStepIdx < steps.length - 1 ? (
                              <>
                                <span>తదుపరి స్టెప్</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </>
                            ) : (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>పూర్తయింది · సేవ్</span>
                              </>
                            )}
                          </button>
                        </div>

                        {curStep.actionId && (
                          <button
                            type="button"
                            onClick={() => props.onRunHelpAction(curStep.actionId!)}
                            className="min-h-[44px] px-3.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-semibold hover:bg-emerald-500/30"
                          >
                            {curStep.actionLabelTe || "ఇప్పుడే ట్రై చెయ్"}
                          </button>
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>
            )}

            {/* Conversation Steps Stage */}
            <div className="space-y-3">
              {props.miniHistory.map((msg) => {
                const isCollectedTag =
                  msg.insightTag &&
                  collectedSet.has(`${props.openCard!.titleTe}::${msg.insightTag}`);
                return (
                  <div
                    key={msg.id}
                    className={`rounded-2xl p-3.5 space-y-2 ${
                      msg.role === "ai"
                        ? "bg-zinc-900 border border-zinc-800"
                        : "bg-amber-400/10 border border-amber-400/30 ml-6"
                    }`}
                  >
                    <p className="text-sm text-zinc-100 leading-relaxed">
                      {msg.textTe}
                    </p>
                    {msg.exampleTe && (
                      <p className="text-xs text-amber-200/95 bg-zinc-950/70 rounded-xl px-3 py-2 border border-zinc-800/80">
                        {msg.exampleTe}
                      </p>
                    )}
                    {msg.role === "ai" && msg.insightTag && (
                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            props.onToggleCollectInsight(
                              props.openCard!.titleTe,
                              props.openCard!.category,
                              msg.insightTag!
                            )
                          }
                          className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 ${
                            isCollectedTag
                              ? "text-emerald-300 bg-emerald-500/15"
                              : "text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          {isCollectedTag ? (
                            <BookmarkCheck className="w-3.5 h-3.5" />
                          ) : (
                            <BookmarkPlus className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {isCollectedTag ? "సమ్మరీలో ఉంది" : "+ Collect Insight"}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {props.miniStepLoading && (
                <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-3.5 text-xs text-amber-300">
                  ఆలోచిస్తున్నాను నాన్నా... ఒక్క సెకను!
                </div>
              )}
            </div>

            {/* Comprehension Quick Check Quiz */}
            {props.openCard.quiz && (
              <div className="rounded-2xl border border-amber-400/35 bg-amber-950/15 p-4 space-y-2.5">
                <div className="text-sm font-semibold text-amber-200">
                  {props.openCard.quiz.questionTe}
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {props.openCard.quiz.options.map((opt, idx) => {
                    const picked = quizChoiceIdx === idx;
                    const isRight = idx === props.openCard!.quiz!.correctIndex;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setQuizChoiceIdx(idx)}
                        className={`min-h-[44px] px-3.5 rounded-xl text-left text-xs sm:text-sm font-medium border transition ${
                          picked
                            ? isRight
                              ? "bg-emerald-500/20 border-emerald-400 text-emerald-100"
                              : "bg-rose-500/20 border-rose-400 text-rose-100"
                            : "bg-zinc-900 border-zinc-800 text-zinc-200 hover:bg-zinc-800"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {quizChoiceIdx !== null && (
                  <p className="text-xs sm:text-sm text-zinc-100 pt-1">
                    {quizChoiceIdx === props.openCard.quiz.correctIndex
                      ? props.openCard.quiz.feedbackCorrectTe
                      : props.openCard.quiz.feedbackWrongTe}
                  </p>
                )}
              </div>
            )}

            {/* Quick-Tap Follow-Up Choices */}
            {props.openCard.quickReplies.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {props.openCard.quickReplies.map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    disabled={props.miniStepLoading}
                    onClick={() => props.onSendMiniStep(choice)}
                    className="min-h-[44px] px-3.5 rounded-xl bg-zinc-900 border border-zinc-700 hover:border-amber-400/60 hover:bg-zinc-800 text-xs sm:text-sm font-medium text-zinc-100 disabled:opacity-50 text-left"
                  >
                    {choice}
                  </button>
                ))}
              </div>
            )}

            {/* Optional Follow-Up Ask Input */}
            <form onSubmit={handleMiniSubmit} className="flex gap-2 pt-1">
              <input
                type="text"
                value={miniInput}
                onChange={(e) => setMiniInput(e.target.value)}
                placeholder="ఇంకా ఏమైనా డౌట్ ఉంటే ఇక్కడ అడుగు..."
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                disabled={props.miniStepLoading || !miniInput.trim()}
                aria-label="Send follow up"
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 ${primaryBtn}`}
              >
                <Send className="w-4 h-4" />
                <span>పంపు</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Tap-to-Summarize Drawer */}
      {props.summaryDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Session Insights and Summary"
          className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-xl max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-zinc-950 border border-zinc-800 p-5 space-y-4 text-zinc-100">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-white">
                ట్యాప్-టు-సమ్మరైజ్ ({props.collectedInsights.length})
              </h2>
              <button
                type="button"
                onClick={() => props.onSetSummaryDrawerOpen(false)}
                className="min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-medium"
              >
                Close
              </button>
            </div>

            {props.collectedInsights.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs text-zinc-400 font-medium">
                  నువ్వు ట్యాప్ చేసి సేకరించిన పాయింట్లు:
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {props.collectedInsights.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-2 text-xs flex items-start justify-between gap-2"
                    >
                      <div>
                        <span className="font-semibold text-amber-300">
                          {item.cardTitleTe}
                        </span>
                        <span className="text-zinc-300"> — {item.noteTe}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          props.onToggleCollectInsight(
                            item.cardTitleTe,
                            item.category,
                            item.noteTe
                          )
                        }
                        className="text-zinc-500 hover:text-zinc-200 p-1"
                        aria-label="Remove insight"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={props.summaryLoading}
                onClick={props.onGenerateStructuredSummary}
                className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 ${primaryBtn}`}
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {props.summaryLoading
                    ? "సమ్మరీ రెడీ అవుతోంది..."
                    : "క్లీన్ సమ్మరీ తయారు చెయ్"}
                </span>
              </button>

              <button
                type="button"
                onClick={props.onSaveSummaryToAccount}
                className="min-h-[44px] px-4 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-xs sm:text-sm font-semibold hover:bg-emerald-500/30"
              >
                అకౌంట్ సెషన్‌లో సేవ్ చెయ్
              </button>
            </div>

            {props.summaryResult && (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      {props.summaryResult.titleTe}
                    </h3>
                    <p className="text-xs sm:text-sm text-zinc-300 mt-0.5">
                      {props.summaryResult.openingTe}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      props.onSpeakText(props.summaryResult!.fullTextTe)
                    }
                    className="min-h-[44px] min-w-[44px] rounded-xl bg-zinc-950 border border-zinc-800 text-amber-300 flex items-center justify-center shrink-0"
                    aria-label="Speak structured summary"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>

                {props.summaryResult.studyTakeaways.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-amber-300">
                      అధ్యయన ముఖ్యాంశాలు
                    </div>
                    <ul className="space-y-1 text-xs sm:text-sm text-zinc-200 list-disc pl-4">
                      {props.summaryResult.studyTakeaways.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {props.summaryResult.surroundingsNotes.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-emerald-300">
                      పరిసరాలు & ప్రయాణ నోట్స్
                    </div>
                    <ul className="space-y-1 text-xs sm:text-sm text-zinc-200 list-disc pl-4">
                      {props.summaryResult.surroundingsNotes.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {props.summaryResult.nextStepsTe.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-sky-300">
                      తదుపరి సూచనలు
                    </div>
                    <ul className="space-y-1 text-xs sm:text-sm text-zinc-200 list-disc pl-4">
                      {props.summaryResult.nextStepsTe.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(props.summaryResult!.fullTextTe)
                      .then(() => {
                        setCopiedSummary(true);
                        window.setTimeout(() => setCopiedSummary(false), 2000);
                      })
                      .catch(() => {});
                  }}
                  className="min-h-[40px] px-3 rounded-xl bg-zinc-800 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
                >
                  {copiedSummary ? "కాపీ అయింది!" : "సమ్మరీ కాపీ చెయ్"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Voice / Exploration Mode Picker Drawer */}
      {modesDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Choose Companion Mode"
          className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-zinc-950 border border-zinc-800 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">మోడ్ ఎంచుకో {uName}</h2>
              <button
                type="button"
                onClick={() => setModesDrawerOpen(false)}
                className="min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {(
                [
                  {
                    id: "normal",
                    title: "ఫ్రెండ్ & స్టడీ మోడ్ (Normal)",
                    desc: "సంభాషణ, అలంకారాలు, వ్యాకరణం & పరిసరాలు",
                  },
                  {
                    id: "walking",
                    title: "వాకింగ్ గైడ్ మోడ్ (Walking)",
                    desc: "అడ్డంకులు, మెట్లు & ఫ్లాష్‌లైట్ ఆటో హెచ్చరికలు",
                  },
                  {
                    id: "navigation",
                    title: "లైవ్ ట్రావెల్ నావిగేషన్ (Transit)",
                    desc: "దాటిన ప్రదేశాలు, సమీప బస్ స్టాప్స్ & దిశ",
                  },
                  {
                    id: "music",
                    title: "గాత్ర & మ్యూజిక్ అనాలిసిస్ (Music)",
                    desc: "రా మైక్ శ్రుతి, స్వరాలు & లయ విశ్లేషణ (ప్లేబ్యాక్ ఆఫ్)",
                  },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setModesDrawerOpen(false);
                    props.onSwitchMode(m.id);
                  }}
                  className={`min-h-[52px] p-3.5 rounded-xl border text-left transition ${
                    props.appMode === m.id
                      ? "bg-amber-400/15 border-amber-400 text-white"
                      : "bg-zinc-900 border-zinc-800 text-zinc-200 hover:bg-zinc-800"
                  }`}
                >
                  <div className="text-sm font-semibold">{m.title}</div>
                  <div className="text-xs text-zinc-400">{m.desc}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tools, Account, Files, Contacts, YouTube, Places & Owner Drawer */}
      {toolsDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="App Tools and Account Menu"
          className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-lg max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-zinc-950 border border-zinc-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">
                యాప్ టూల్స్ & అకౌంట్
              </h2>
              <button
                type="button"
                onClick={() => setToolsDrawerOpen(false)}
                className="min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setToolsDrawerOpen(false);
                  props.onImportFiles();
                }}
                className="min-h-[48px] p-3 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-left flex items-center gap-2.5 text-xs sm:text-sm font-medium"
              >
                <FolderOpen className="w-4 h-4 text-amber-300 shrink-0" />
                <span>Import ({props.managedFilesCount})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setToolsDrawerOpen(false);
                  props.onOpenModal("files");
                }}
                className="min-h-[48px] p-3 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-left flex items-center gap-2.5 text-xs sm:text-sm font-medium"
              >
                <FileText className="w-4 h-4 text-sky-300 shrink-0" />
                <span>Files Manager</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setToolsDrawerOpen(false);
                  props.onExportChat();
                }}
                className="min-h-[48px] p-3 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-left flex items-center gap-2.5 text-xs sm:text-sm font-medium"
              >
                <ArrowRight className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>Export Chat + WAV</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setToolsDrawerOpen(false);
                  props.onOpenModal("contacts");
                }}
                className="min-h-[48px] p-3 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-left flex items-center gap-2.5 text-xs sm:text-sm font-medium"
              >
                <Phone className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>Contacts & Calls</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setToolsDrawerOpen(false);
                  props.onOpenModal("youtube");
                }}
                className="min-h-[48px] p-3 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-left flex items-center gap-2.5 text-xs sm:text-sm font-medium"
              >
                <Youtube className="w-4 h-4 text-rose-400 shrink-0" />
                <span>YouTube & Links</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setToolsDrawerOpen(false);
                  props.onOpenModal("places");
                }}
                className="min-h-[48px] p-3 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-left flex items-center gap-2.5 text-xs sm:text-sm font-medium"
              >
                <MapPin className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>Places ({props.placePacksCount})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setToolsDrawerOpen(false);
                  props.onOpenModal("sessions");
                }}
                className="min-h-[48px] p-3 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-left flex items-center gap-2.5 text-xs sm:text-sm font-medium"
              >
                <BookOpen className="w-4 h-4 text-sky-300 shrink-0" />
                <span>Sessions ({props.savedSessionsCount})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setToolsDrawerOpen(false);
                  props.onSaveSession();
                }}
                className="min-h-[48px] p-3 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-left flex items-center gap-2.5 text-xs sm:text-sm font-medium"
              >
                <BookmarkCheck className="w-4 h-4 text-amber-300 shrink-0" />
                <span>Save Session</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setToolsDrawerOpen(false);
                  props.onOpenModal("share");
                }}
                className="min-h-[48px] p-3 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-left flex items-center gap-2.5 text-xs sm:text-sm font-medium"
              >
                <Link2 className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>Share Link</span>
              </button>

              <a
                href={props.publicAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] p-3 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 text-left flex items-center gap-2.5 text-xs sm:text-sm font-medium"
              >
                <ExternalLink className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>New Window</span>
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-800">
              <PWAInstallButton />

              {props.isAppOwner && (
                <>
                  <a
                    href={props.aiStudioUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[40px] px-3 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>AI Studio</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setToolsDrawerOpen(false);
                      props.onOpenModal("owner");
                    }}
                    className="min-h-[40px] px-3 rounded-xl bg-violet-500/20 border border-violet-400/50 text-violet-200 text-xs font-semibold"
                  >
                    Modify App
                  </button>
                </>
              )}
            </div>

            <div className="pt-2 border-t border-zinc-800 flex items-center justify-between gap-2">
              {props.needsAuth ? (
                <button
                  type="button"
                  disabled={props.isLoggingIn}
                  onClick={() => {
                    setToolsDrawerOpen(false);
                    props.onGoogleLogin();
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 disabled:opacity-50"
                >
                  {props.isLoggingIn
                    ? "Signing in..."
                    : props.firebaseConnected
                      ? "Reconnect Google"
                      : "Sign in with Google"}
                </button>
              ) : (
                <>
                  <span className="text-xs text-emerald-300 truncate">
                    {props.googleUserEmail || "Signed in"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setToolsDrawerOpen(false);
                      props.onLogout();
                    }}
                    className="min-h-[40px] px-3 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-medium text-zinc-200"
                  >
                    Sign out
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
