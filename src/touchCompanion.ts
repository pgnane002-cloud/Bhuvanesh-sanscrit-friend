export type TouchCardCategory = "study" | "surroundings" | "travel" | "help";

export type TouchCardSource =
  | "study"
  | "camera"
  | "mic"
  | "location"
  | "help";

export type TouchCardIconName =
  | "sparkles"
  | "book"
  | "music"
  | "camera"
  | "mic"
  | "compass"
  | "mapPin"
  | "navigation"
  | "flashlight"
  | "phone"
  | "file"
  | "shield"
  | "help";

export interface TouchCardQuiz {
  questionTe: string;
  options: string[];
  correctIndex: number;
  feedbackCorrectTe: string;
  feedbackWrongTe: string;
}

export interface WalkthroughStep {
  titleTe: string;
  instructionTe: string;
  tipTe: string;
  actionId?:
    | "toggle_torch"
    | "open_places"
    | "open_contacts"
    | "open_files"
    | "open_youtube"
    | "ping_compass"
    | "scan_surroundings";
  actionLabelTe?: string;
}

export interface TouchIconCard {
  id: string;
  category: TouchCardCategory;
  source: TouchCardSource;
  icon: TouchCardIconName;
  titleTe: string;
  subtitleTe: string;
  metaText: string;
  starterReplyTe: string;
  exampleTe?: string;
  quickReplies: string[];
  insightSeed: string;
  quiz?: TouchCardQuiz;
  steps?: WalkthroughStep[];
  sensorAccuracyNoteTe?: string;
  createdAtMs: number;
}

export interface MiniSessionMessage {
  id: string;
  role: "ai" | "user";
  textTe: string;
  exampleTe?: string;
  insightTag?: string;
}

export interface CollectedInsightItem {
  id: string;
  cardTitleTe: string;
  category: TouchCardCategory;
  noteTe: string;
  collectedAtMs: number;
}

export interface TravelCheckInAlert {
  id: string;
  headlineTe: string;
  detailTe: string;
  accuracyNoticeTe: string;
  places: string[];
  createdAtMs: number;
}

export interface StructuredSessionSummary {
  titleTe: string;
  openingTe: string;
  studyTakeaways: string[];
  surroundingsNotes: string[];
  nextStepsTe: string[];
  fullTextTe: string;
  generatedAtMs: number;
}

export const INITIAL_STUDY_TOUCH_CARDS: TouchIconCard[] = [
  {
    id: "study_alankara_upama",
    category: "study",
    source: "study",
    icon: "sparkles",
    titleTe: "ఉపమాలంకారం (Upama)",
    subtitleTe: "పోలికతో కవిత్వం మెరిపించే కిటుకు",
    metaText: "అలంకార శాస్త్రం · 3 నిమిషాలు",
    starterReplyTe:
      "చూడు భువనేష్, ఉపమాలంకారం అంటే సులభమైన మాటల్లో చెప్పాలంటే ఒక దాన్ని ఇంకో అందమైన దానితో 'లాగా, వలె, పోలె' అంటూ జతపరచడం! ఉదాహరణకు 'ఆమె ముఖం పున్నమి చందమామలా ఉంది' అంటాం కదా—అదే ఉపమ నాన్నా.",
    exampleTe: "ఉదాహరణ: 'చంద్ర ఇవ ముఖం మనోజ్ఞం' — ముఖానికి చందమామతో అందమైన పోలిక.",
    quickReplies: [
      "4 అంగాలు (ఉపమేయ-ఉపమాన) చెప్పు",
      "రూపకానికి దీనికి తేడా ఏంటి?",
      "నాకు చిన్న క్విజ్ ఇవ్వు",
    ],
    insightSeed: "ఉపమాలంకారం: 'వలె/లాగా' (ఇవ) తో రెండు వస్తువుల మధ్య అందమైన పోలిక.",
    quiz: {
      questionTe:
        "క్విజ్: 'వాడి మాటలు తేనె లాగా తియ్యగా ఉన్నాయి' — ఇది ఏ అలంకారం నాన్నా?",
      options: ["ఉపమాలంకారం", "అతిశయోక్తి", "శ్లేషాలంకారం"],
      correctIndex: 0,
      feedbackCorrectTe:
        "భలే చెప్పావు భువనేష్! 'లాగా' అని నేరుగా పోల్చావు కాబట్టి ఖచ్చితంగా ఉపమాలంకారమే నాన్నా!",
      feedbackWrongTe:
        "పర్లేదు నాన్నా, చిన్న క్లూ చూడు: 'లాగా' అనే పదం కనిపించింది కదా, అది నేరుగా పోలిక కాబట్టి ఉపమాలంకారం అవుతుంది.",
    },
    createdAtMs: 1,
  },
  {
    id: "study_alankara_rupaka",
    category: "study",
    source: "study",
    icon: "sparkles",
    titleTe: "రూపకాలంకారం (Rupaka)",
    subtitleTe: "పోలిక కాదు — రెండూ ఒక్కటేనని చెప్పడం!",
    metaText: "అలంకార శాస్త్రం · పోలిక భేదం",
    starterReplyTe:
      "చూడు నాన్నా, ఉపమలో 'లాగా' అంటాం కదా, రూపకంలో ఆ 'లాగా' కూడా తీసేసి రెండూ ఒక్కటేనని చెప్పేస్తాం! 'ఆమె ముఖమే చందమామ' అనడం రూపకాలంకారం అవుతుంది భువనేష్.",
    exampleTe: "ఉదాహరణ: 'సంసార సాగరం' — సంసారం సముద్రం లాంటిది కాదు, సంసారమే ఒక సాగరం!",
    quickReplies: [
      "ఇంకో సరదా ఉదాహరణ చెప్పు",
      "ఉత్ప్రేక్ష ఎలా ఉంటుంది?",
      "చిన్న టెస్ట్ చెయ్ నన్ను",
    ],
    insightSeed: "రూపకాలంకారం: భేదం లేకుండా ఉపమేయాన్నే ఉపమానంగా చెప్పడం ('లాగా' ఉండదు).",
    quiz: {
      questionTe: "'అజ్ఞాన అంధకారం తొలగిపోయింది' — ఇందులో రూపకం ఎక్కడ ఉంది?",
      options: [
        "అజ్ఞానమే అంధకారం అని అనడంలో",
        "తొలగిపోయింది అనే క్రియలో",
        "అస్సలు అలంకారమే లేదు",
      ],
      correctIndex: 0,
      feedbackCorrectTe:
        "చాలా బాగుంది భువనేష్! అజ్ఞానాన్ని నేరుగా చీకటిగా చూపించాం కాబట్టి అక్కడ రూపకం కుదిరింది అమ్మా.",
      feedbackWrongTe:
        "చిన్న క్లూ నాన్నా: అజ్ఞానాన్ని 'చీకటి లాగా' అనకుండా నేరుగా 'అజ్ఞాన అంధకారం' అన్నాం కదా, ఫస్ట్ ఆప్షన్ కరెక్ట్!",
    },
    createdAtMs: 2,
  },
  {
    id: "study_vyakarana_sandhi",
    category: "study",
    source: "study",
    icon: "book",
    titleTe: "సంస్కృత సంధులు (Sandhi)",
    subtitleTe: "రెండు పదాలు కలిసే చక్కని సూత్రం",
    metaText: "వ్యాకరణం · సవర్ణదీర్ఘ & గుణ",
    starterReplyTe:
      "చూడు భువనేష్, సంస్కృతంలో పదాలు కలిసినప్పుడు ఎక్కడా ఇబ్బంది లేకుండా చక్కగా జతకలవడానికే సంధులు వచ్చాయి! ఒకే అచ్చు పక్కన అదే అచ్చు వస్తే దీర్ఘం వస్తుంది నాన్నా — అదే సవర్ణదీర్ఘ సంధి.",
    exampleTe: "రామ + ఆలయః = రామాలయః (అ + ఆ = ఆ) · మహా + ఈశః = మహేశః (గుణ సంధి)",
    quickReplies: [
      "గుణ సంధి vs వృద్ధి సంధి చెప్పు",
      "యణాదేశ సంధి ట్రిక్ ఏంటి?",
      "పద విభాగం ప్రాక్టీస్ చేద్దాం",
    ],
    insightSeed: "సవర్ణదీర్ఘ సంధి: అ/ఇ/ఉ లకు అవే అచ్చులు కలిస్తే దీర్ఘం (ఆ/ఈ/ఊ) వస్తుంది.",
    quiz: {
      questionTe: "'విద్యా + అర్థీ' కలిస్తే ఏమవుతుంది నాన్నా?",
      options: ["విద్యార్థీ", "విద్యేర్థీ", "విద్యోర్థీ"],
      correctIndex: 0,
      feedbackCorrectTe: "అద్భుతం భువనేష్! ఆ + అ = ఆ కాబట్టి 'విద్యార్థీ' సరిగ్గా చెప్పావు నాన్నా.",
      feedbackWrongTe:
        "ఆ + అ కలిస్తే దీర్ఘం 'ఆ' రావాలి కదా భువనేష్, అందుకే 'విద్యార్థీ' అవుతుంది నాన్నా.",
    },
    createdAtMs: 3,
  },
  {
    id: "study_vyakarana_samasa",
    category: "study",
    source: "study",
    icon: "book",
    titleTe: "సమాసాల గుట్టు (Samasa)",
    subtitleTe: "పొడవు మాటల్ని చిన్నగా కూర్చే కళ",
    metaText: "వ్యాకరణం · తత్పురుష & ద్వంద్వ",
    starterReplyTe:
      "లాంగ్ మెసేజ్‌ని వాట్సాప్‌లో షార్ట్ చేసినట్టు, రెండు మూడు పదాల్ని కలిపి ఒకే అందమైన పదం చేయడమే సమాసం! 'రాముడు మరియు లక్ష్మణుడు' అనే బదులు 'రామలక్ష్మణులు' అంటే అదే ద్వంద్వ సమాసం నాన్నా.",
    exampleTe: "రాజపురుషః = రాజ్ఞః పురుషః (షష్ఠీ తత్పురుష) · పితరులూ = మాతా చ పితా చ",
    quickReplies: [
      "బహువ్రీహి సమాసం అంటే ఏంటి?",
      "తత్పురుష ఈజీగా ఎలా పట్టాలి?",
      "సమాసం క్విజ్ అడుగు",
    ],
    insightSeed: "సమాసం: అర్థాన్ని చెడగొట్టకుండా బహుపదాలను ఒక్క పదంగా కలపడం.",
    createdAtMs: 4,
  },
  {
    id: "study_music_swara_laya",
    category: "study",
    source: "study",
    icon: "music",
    titleTe: "సప్త స్వరాలు & శ్రుతి-లయ",
    subtitleTe: "గొంతు పిచ్, గమకం & బీట్ పట్టుకోవడం",
    metaText: "సంగీతం · రా మైక్ అనాలిసిస్",
    starterReplyTe:
      "మన మ్యూజిక్ అనాలిసిస్ మైక్ ఎప్పుడూ సిద్ధంగా ఉంది భువనేష్! స రి గ మ ప ద ని అనే ఏడు స్వరాల్లో 'స' (షడ్జం) అనేది బేస్ బిల్డింగ్ లాంటిది అమ్మా. నువ్వు హమ్ చేసినా పాడినా నీ శ్రుతి ఎంత నిలకడగా ఉందో మైక్ చక్కగా పట్టుకుంటుంది.",
    exampleTe: "టిప్: ముందు ఒక 5 సెకన్లు 'స---' అని స్టడీగా పట్టి చూడు, పిచ్ గ్రిప్ దొరుకుతుంది.",
    quickReplies: [
      "గమకాలు & వైబ్రాటో ఎలా టెస్ట్ చేయాలి?",
      "విలంబ, మధ్య, ద్రుత లయ తేడా ఏంటి?",
      "మ్యూజిక్ అనాలిసిస్ మోడ్ ఆన్ చెయ్",
    ],
    insightSeed: "షడ్జం (స) శ్రుతి స్థిరంగా పడితే మిగతా స్వరాలు, గమకాలు సహజంగా కుదురుతాయి.",
    createdAtMs: 5,
  },
];

export const INITIAL_HELP_WALKTHROUGH_CARDS: TouchIconCard[] = [
  {
    id: "help_torch_camera",
    category: "help",
    source: "help",
    icon: "flashlight",
    titleTe: "చీకట్లో ఫ్లాష్ & కెమెరా గైడ్",
    subtitleTe: "మెట్లు, బోర్డులు, చీకటి దారి స్పష్టంగా చూడటానికి",
    metaText: "ఫోన్ సహాయం · 3 స్టెప్స్",
    starterReplyTe:
      "చీకట్లో ఉన్నావా భువనేష్? కంగారు పడకు నాన్నా, 3 సులభమైన స్టెప్స్ ఫాలో అయితే కెమెరా క్లియర్‌గా క్యాప్చర్ చేస్తుంది.",
    quickReplies: [
      "ఫ్లాష్ వెలగకపోతే ఏం చేయాలి?",
      "వస్తువు ఎంత దూరంలో పట్టాలి?",
    ],
    insightSeed: "చీకట్లో ఫ్లాష్ ఆన్ చేసి ఫోన్‌ని ఛాతీ స్థాయిలో 15° కిందకు పట్టుకుంటే దారి క్లియర్‌గా కనిపిస్తుంది.",
    steps: [
      {
        titleTe: "స్టెప్ 1: బ్యాక్ కెమెరా & ఫ్లాష్ చెక్",
        instructionTe:
          "మరీ చీకటిగా ఉంటే కింద ఉన్న 'Flash Toggle' లేదా రెండు వేళ్ళతో ఒక్కసారి ట్యాప్ చేసి టార్చ్ ఆన్ చెయ్యి.",
        tipTe: "కెమెరా లెన్స్‌కి వేలు అడ్డం రాకుండా ఫోన్ అంచుల వద్ద పట్టుకో.",
        actionId: "toggle_torch",
        actionLabelTe: "ఫ్లాష్ టోగుల్ చెయ్",
      },
      {
        titleTe: "స్టెప్ 2: ఫోన్ యాంగిల్ సెట్ చేయి",
        instructionTe:
          "నడుస్తున్నప్పుడు ఫోన్‌ని ఛాతీ దగ్గర ఉంచి కొద్దిగా నేల వైపు వంచు. అప్పుడు గుంతలు, మెట్లు ముందే కనపడతాయి.",
        tipTe: "మరీ వేగంగా ఊపితే బ్లర్ వస్తుంది, నెమ్మదిగా స్కాన్ చేయి.",
        actionId: "scan_surroundings",
        actionLabelTe: "ఇప్పుడు చుట్టూ స్కాన్ చేయి",
      },
      {
        titleTe: "స్టెప్ 3: క్రాస్ చెక్",
        instructionTe:
          "ఏఐ చెప్పిన తర్వాత డౌట్ ఉంటే మరోసారి 'Scan View -> Cards' నొక్కి కొత్త కార్డ్స్ తెచ్చుకో.",
        tipTe: "దగ్గరి వస్తువుల కోసం చేతితో లేదా కర్రతో కూడా చెక్ చేసుకోవడం సేఫ్.",
      },
    ],
    createdAtMs: 10,
  },
  {
    id: "help_offline_places",
    category: "help",
    source: "help",
    icon: "shield",
    titleTe: "ఆఫ్‌లైన్ ప్లేసెస్ సేవ్ గైడ్",
    subtitleTe: "ఇంటర్నెట్ లేకుండానే ఇల్లు/ఆఫీస్ ఫాస్ట్ రిప్లై",
    metaText: "ఆఫ్‌లైన్ సెటప్ · 3 స్టెప్స్",
    starterReplyTe:
      "సిగ్నల్ పోయే చోట కూడా మన యాప్ రాకెట్ లాగా పనిచేయాలంటే ఆ ప్లేస్‌ని ముందే ఒకసారి స్కాన్ చేసి సేవ్ చేసేద్దాం!",
    quickReplies: [
      "ఇది డేటా మళ్ళీ మళ్ళీ వాడుతుందా?",
      "ఇప్పుడు నేను ఉన్న ప్లేస్ సేవ్ చేయొచ్చా?",
    ],
    insightSeed: "ఒకసారి సేవ్ చేసిన ప్లేస్‌కి తిరిగి వెళ్ళినప్పుడు ఇంటర్నెట్ లేకపోయినా ఇన్‌స్టంట్ రిప్లై వస్తుంది.",
    steps: [
      {
        titleTe: "స్టెప్ 1: లొకేషన్ పర్మిషన్ ఆన్ ఉంచు",
        instructionTe:
          "GPS ఆన్‌లో ఉంటేనే నువ్వు సేవ్ చేసిన ప్లేస్ లోపలికి వచ్చినట్టు యాప్ ఆటోమేటిక్‌గా గుర్తుపడుతుంది.",
        tipTe: "బాల్కనీ లేదా కిటికీ దగ్గర GPS ఖచ్చితత్వం బాగా దొరుకుతుంది.",
        actionId: "open_places",
        actionLabelTe: "Places ఓపెన్ చెయ్",
      },
      {
        titleTe: "స్టెప్ 2: 360° స్కాన్ చేసి సేవ్ చెయ్యి",
        instructionTe:
          "Places విండోలో ప్లేస్ పేరు రాసి 'Scan & Download Place' నొక్కు — చుట్టూ నాలుగు వైపులా ఫ్రేమ్స్ సేవ్ అవుతాయి.",
        tipTe: "అదే ఫైల్‌ను వేరే ఫోన్‌లో ఇంపోర్ట్ కూడా చేసుకోవచ్చు.",
      },
      {
        titleTe: "స్టెప్ 3: ఆఫ్‌లైన్ ప్రియారిటీ",
        instructionTe:
          "మళ్ళీ అక్కడికి వెళ్ళాక సేవ్ చేసిన డేటా నుండి సెకనులోపు సమాధానం వస్తుంది, అనవసరమైన రీ-ప్రాసెసింగ్ జరగదు.",
        tipTe: "కొత్తగా ఏమైనా అడిగితేనే AI కేవలం నీ కొత్త ప్రశ్నకు మాత్రమే రియాక్ట్ అవుతుంది.",
      },
    ],
    createdAtMs: 11,
  },
  {
    id: "help_contacts_calls",
    category: "help",
    source: "help",
    icon: "phone",
    titleTe: "కాల్ & వాట్సాప్ షార్ట్‌కట్స్",
    subtitleTe: "పేరు పలకగానే కాంటాక్ట్ లిస్ట్, కాల్ లేదా మెసేజ్",
    metaText: "ఫోన్ & వాట్సాప్ · 3 స్టెప్స్",
    starterReplyTe:
      "నంబర్లు గుర్తుపెట్టుకునే తలనొప్పి వద్దు! పేరు చెప్పు లేదా టైప్ చెయ్యి, కరెక్ట్ కాంటాక్ట్స్ లిస్ట్ ముందుకు వచ్చేస్తుంది.",
    quickReplies: [
      "తెలుగు/ఇంగ్లీష్ స్పెల్లింగ్ తేడా ఉంటే వస్తుందా?",
      "వాట్సాప్ మెసేజ్ ఎలా పంపుతుంది?",
    ],
    insightSeed: "ఫోనెటిక్ మ్యాచింగ్ వల్ల పలికిన పేరులో స్పెల్లింగ్ తేడా ఉన్నా సరైన కాంటాక్ట్స్ దొరుకుతాయి.",
    steps: [
      {
        titleTe: "స్టెప్ 1: గూగుల్ అకౌంట్ కనెక్ట్",
        instructionTe:
          "పైన ఉన్న Google Sign-In తో లాగిన్ అయితే నీ Google Contacts రీడ్ పర్మిషన్ రెడీ అవుతుంది.",
        tipTe: "ఒక్కసారి లాగిన్ అయితే చాలు, పేరు చెప్తే చాలు వెతికేస్తుంది.",
        actionId: "open_contacts",
        actionLabelTe: "Contacts తెరువు",
      },
      {
        titleTe: "స్టెప్ 2: పేరుతో వెతకడం",
        instructionTe:
          "ఉదాహరణకు 'శ్రీనివాస్' లేదా 'అమ్మ' అంటే దగ్గరి ఉచ్చారణ ఉన్న కాంటాక్ట్స్ అన్నీ లిస్ట్ అవుతాయి.",
        tipTe: "క్లారిటీ కోసం లిస్ట్‌లో నీకు కావాల్సిన నంబర్ ట్యాప్ చెయ్యి.",
      },
      {
        titleTe: "స్టెప్ 3: 1-ట్యాప్ కాల్ / వాట్సాప్",
        instructionTe:
          "కాంటాక్ట్ దగ్గరే Call బటన్ మరియు WhatsApp బటన్ ఉంటాయి — డైరెక్ట్ ఫోన్ డయలర్ లేదా వాట్సాప్ ఓపెన్ అవుతుంది.",
        tipTe: "మెసేజ్ టెక్స్ట్ ముందుగానే డ్రాఫ్ట్ బాక్స్‌లో మార్చుకోవచ్చు.",
      },
    ],
    createdAtMs: 12,
  },
  {
    id: "help_files_youtube",
    category: "help",
    source: "help",
    icon: "file",
    titleTe: "ఫైల్స్ కన్వర్టర్ & యూట్యూబ్ లింక్స్",
    subtitleTe: "ఏ ఫైల్ అయినా చదవడం, PDF/HTML మార్చడం, YouTube రీడ్",
    metaText: "ఫైల్స్ & మీడియా · 3 స్టెప్స్",
    starterReplyTe:
      "టెక్స్ట్ ఫైల్, ఆడియో సాంగ్, PDF లేదా YouTube లింక్ — ఏది ఇచ్చినా చదివి థీమ్ మార్చేయగలం!",
    quickReplies: [
      "డార్క్-గోల్డ్ HTML ఎలా మార్చాలి?",
      "చాట్ అంతా ఆడియోగా ఎలా సేవ్ చేయాలి?",
    ],
    insightSeed: "Import చేసిన ప్రతి ఫైల్ SHA-256 హ్యాష్ తో గుర్తుపెట్టుకుని మళ్ళీ మళ్ళీ ప్రాసెస్ చేయకుండానే ఫాస్ట్‌గా చూపిస్తుంది.",
    steps: [
      {
        titleTe: "స్టెప్ 1: ఫైల్ అప్‌లోడ్ చెయ్",
        instructionTe:
          "Files టూల్ నుండి టెక్స్ట్, ఆడియో, ఇమేజ్ లేదా లింక్స్ ఉన్న ఫైల్ అప్‌లోడ్ చెయ్యి.",
        tipTe: "ఆడియో ఫైల్ అయితే పిచ్, BPM, స్వరాలు కూడా చూపిస్తుంది.",
        actionId: "open_files",
        actionLabelTe: "Files ఓపెన్ చెయ్",
      },
      {
        titleTe: "స్టెప్ 2: ఫార్మాట్ / థీమ్ కన్వర్షన్",
        instructionTe:
          "ఫైల్ కార్డ్ మీదే Convert PDF, Themed HTML, TXT, లేదా Normalize WAV బటన్లు కనిపిస్తాయి.",
        tipTe: "పాత ఫైల్‌ని ఓవర్‌రైట్ చేసే ముందు యాప్ తప్పకుండా కన్ఫర్మేషన్ అడుగుతుంది.",
      },
      {
        titleTe: "స్టెప్ 3: YouTube లింక్స్ & ఎక్స్‌పోర్ట్",
        instructionTe:
          "ఫైల్‌లో YouTube లింక్ ఉంటే డైరెక్ట్ ప్లేయర్‌లో తెరిచి తెలుగులో సమ్మరీ ఇస్తుంది.",
        tipTe: "చివర్లో Export Chat నొక్కితే టెక్స్ట్ + రికార్డెడ్ ఆడియో రెండు డౌన్‌లోడ్ అవుతాయి.",
        actionId: "open_youtube",
        actionLabelTe: "YouTube తెరువు",
      },
    ],
    createdAtMs: 13,
  },
  {
    id: "help_gps_calibration",
    category: "help",
    source: "help",
    icon: "compass",
    titleTe: "GPS & కంపాస్ ఖచ్చితత్వం టిప్స్",
    subtitleTe: "ఇండోర్ vs అవుట్‌డోర్ సెన్సార్ లిమిట్స్ అర్థం చేసుకో",
    metaText: "నావిగేషన్ సేఫ్టీ · 3 స్టెప్స్",
    starterReplyTe:
      "ఒక్కోసారి బిల్డింగ్ లోపల GPS 15-40 మీటర్లు అటు ఇటు మారుతుంది నాన్నా. దాన్ని ఎలా సరిచేసుకోవాలో చూద్దాం భువనేష్.",
    quickReplies: [
      "కంపాస్ తప్పు దిశ చూపిస్తే ఏం చేయాలి?",
      "ఇండోర్ లో ఎంత వరకు నమ్మొచ్చు?",
    ],
    insightSeed: "ఇండోర్‌లో GPS accuracy ±15–50m ఉండొచ్చు; ఫోన్‌ని 8 ఆకారంలో (Figure-8) తిప్పితే కంపాస్ కాలిబ్రేట్ అవుతుంది.",
    steps: [
      {
        titleTe: "స్టెప్ 1: Figure-8 కంపాస్ కాలిబ్రేషన్",
        instructionTe:
          "దిశ తప్పుగా అనిపిస్తే ఫోన్‌ని గాలిలో '8' ఆకారంలో 3 సార్లు తిప్పి ఆపై Ping Compass నొక్కు.",
        tipTe: "మెటల్ లేదా మాగ్నెటిక్ కవర్ దగ్గర ఉంటే కంపాస్ కొంచెం డ్రిఫ్ట్ అవుతుంది.",
        actionId: "ping_compass",
        actionLabelTe: "కంపాస్ బీకన్ టెస్ట్ చెయ్",
      },
      {
        titleTe: "స్టెప్ 2: Accuracy మీటర్లు గమనించు",
        instructionTe:
          "Travel కార్డ్ మీద '±Xm' అని కనిపిస్తుంది. ±10m లోపు ఉంటే సూపర్ ఖచ్చితం; ±30m దాటితే మెయిన్ రోడ్డు/ల్యాండ్‌మార్క్‌ని కెమెరాతో కన్ఫర్మ్ చేసుకో.",
        tipTe: "ఎప్పుడూ కెమెరా ఫ్రేమ్ & కళ్ళతో/కర్రతో దగ్గరి అడ్డంకుల్ని కన్ఫర్మ్ చేసుకో.",
      },
      {
        titleTe: "స్టెప్ 3: క్రాస్ చెకింగ్",
        instructionTe:
          "ప్రయాణంలో ఉన్నప్పుడు మలుపులు లేదా బస్ స్టాప్‌లు దాటితే యాప్ ఫ్రెండ్లీ అలర్ట్ ఇస్తుంది.",
        tipTe: "డౌట్ ఉంటే Swipe Up లేదా 'Scan View' నొక్కి ప్రస్తుత ప్రదేశం చెక్ చేసుకో.",
      },
    ],
    createdAtMs: 14,
  },
];

export interface LiveSensorBridgeInput {
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  accuracyMeters?: number | null;
  compassHeadingDeg?: number | null;
  compassLabelTe?: string | null;
  speedKmH?: number | null;
  travelState?: "stationary" | "walking" | "vehicle" | null;
  nearestPlaces?: Array<{
    name: string;
    kind: string;
    distanceM: number;
    directionTe: string;
    directionEn: string;
  }>;
  recentCrossedPlaces?: string[];
  ambientLight?: "dark" | "dim" | "normal" | "bright" | null;
  micRmsDb?: number;
  isSinging?: boolean;
  detectedNote?: string | null;
  detectedSwara?: string | null;
  detectedBpm?: number | null;
  toneQuality?: string | null;
  recentSceneNote?: string | null;
  activeRouteDest?: string | null;
  nextRouteStep?: string | null;
  userName?: string | null;
}

export function formatGpsAccuracyNoticeTe(
  accuracyMeters?: number | null
): string {
  if (typeof accuracyMeters === "number" && Number.isFinite(accuracyMeters)) {
    const rounded = Math.max(1, Math.round(accuracyMeters));
    if (rounded <= 12) {
      return `GPS ఖచ్చితత్వం బాగుంది (±${rounded} మీ). అయినా దగ్గరి అడ్డంకులకు కెమెరా చూపు ముఖ్యం.`;
    }
    if (rounded <= 35) {
      return `GPS సుమారు ±${rounded} మీ రేంజ్‌లో ఉంది — గల్లీల్లో కొంచెం తేడా ఉండొచ్చు, కెమెరా/పరిసరాలు గమనించు.`;
    }
    return `GPS సిగ్నల్ బలహీనంగా ఉంది (±${rounded} మీ)! భవనాల లోపల ఖచ్చితత్వం తగ్గొచ్చు, బయట వైపు చూడు.`;
  }
  return "GPS/కంపాస్ సిగ్నల్ అంచనా మీద ఆధారపడి ఉంటుంది — ఖచ్చితమైన అడుగుల కోసం కెమెరా స్కాన్ వాడు.";
}

export function buildLiveSensorTouchCards(
  input: LiveSensorBridgeInput
): TouchIconCard[] {
  const now = Date.now();
  const cards: TouchIconCard[] = [];
  const uName = (input.userName || "").trim() || "భువనేష్";

  const accuracyNote = formatGpsAccuracyNoticeTe(input.accuracyMeters);

  // 1. Camera / Ambient Light & Visual Scene Card
  const lightLabelTe =
    input.ambientLight === "dark"
      ? "చీకటిగా ఉంది"
      : input.ambientLight === "dim"
        ? "తక్కువ వెలుతురు"
        : input.ambientLight === "bright"
          ? "బాగా వెలుతురు"
          : "కెమెరా వ్యూ రెడీ";

  cards.push({
    id: "live_camera_scene",
    category: "surroundings",
    source: "camera",
    icon: "camera",
    titleTe: "కెమెరా కళ్ళతో చుట్టూ చూపు",
    subtitleTe: input.recentSceneNote
      ? input.recentSceneNote.slice(0, 72)
      : `${lightLabelTe} — ఏముందో ట్యాప్ చేసి తెలుసుకో`,
    metaText: `కెమెరా · ${lightLabelTe}`,
    starterReplyTe: input.recentSceneNote
      ? `కెమెరా గమనించిన వివరం ఇదిగో ${uName}: ${input.recentSceneNote}`
      : `ప్రస్తుతం ${lightLabelTe} పరిస్థితిలో ఉన్నాం ${uName}. నువ్వు ఈ కార్డ్ లేదా 'చుట్టూ స్కాన్ -> కార్డులు' నొక్కితే ఎదురుగా ఉన్న వస్తువులు, బోర్డులు, దారి అన్నీ విడమరిచి చెప్తాను నాన్నా!`,
    quickReplies: [
      "నా ఎదురుగా ఏమేమి ఉన్నాయి?",
      "దారిలో ఏమైనా అడ్డంకులు ఉన్నాయా?",
      "ఇక్కడున్న బోర్డు/టెక్స్ట్ చదువు",
    ],
    insightSeed: input.recentSceneNote
      ? `కెమెరా స్కాన్: ${input.recentSceneNote}`
      : `కెమెరా వాతావరణం: ${lightLabelTe}.`,
    createdAtMs: now,
  });

  // 2. Raw Microphone & Soundscape Card
  const rms = typeof input.micRmsDb === "number" ? input.micRmsDb : -60;
  const soundDescTe = input.isSinging
    ? `పాట/స్వరం పట్టుకుంది (${input.detectedSwara || input.detectedNote || "సంగీతం"})`
    : rms > -25
      ? "చుట్టూ బాగా శబ్దం వినిపిస్తోంది"
      : rms > -44
        ? "సహజమైన మాటలు / పరిసర శబ్దం"
        : "చాలా నిశ్శబ్దంగా ఉంది";

  cards.push({
    id: "live_mic_soundscape",
    category: "surroundings",
    source: "mic",
    icon: "mic",
    titleTe: input.isSinging ? "మైక్: గాత్రం & స్వర కదలిక" : "మైక్: పరిసర శబ్దాలు",
    subtitleTe: `${soundDescTe}${input.detectedBpm ? ` · ${input.detectedBpm} BPM` : ""}`,
    metaText: `రా మైక్ · ${rms} dB`,
    starterReplyTe: input.isSinging
      ? `వాహ్! నీ గొంతులో ${input.detectedSwara || input.detectedNote || "స్వరం"} చాలా బాగా వినిపిస్తోంది (${input.toneQuality || "సహజ టోన్"}). కావాలంటే ఇంకో లైన్ పాడు, టెస్ట్ చేద్దాం!`
      : `రా మైక్ ద్వారా నీ చుట్టుపక్కల ${soundDescTe} (${rms} dB) క్యాప్చర్ అవుతోంది. చుట్టూ ట్రాఫిక్ ఉందా లేదా ఏదైనా వాయిస్ ఉందా అని చెక్ చేయమంటే వెంటనే విశ్లేషిస్తా!`,
    quickReplies: [
      "చుట్టూ వినిపిస్తున్న శబ్దం ఏంటి?",
      "నా గొంతు పిచ్ & టోన్ చెప్పు",
      "మ్యూజిక్ అనాలిసిస్ టెస్ట్ చెయ్",
    ],
    insightSeed: `మైక్ సౌండ్‌స్కేప్: ${soundDescTe} (${rms} dB).`,
    createdAtMs: now - 1,
  });

  // 3. Current Location & Compass Card
  const shortAddr = input.address
    ? input.address.split(",").slice(0, 2).join(", ")
    : input.latitude != null
      ? `${input.latitude.toFixed(4)}, ${input.longitude?.toFixed(4)}`
      : "GPS కోసం చూస్తోంది";

  const travelModeTe =
    input.travelState === "vehicle"
      ? `వాహనంలో (${input.speedKmH ?? 0} km/h)`
      : input.travelState === "walking"
        ? `నడక (${input.speedKmH ?? 0} km/h)`
        : "నిలబడి ఉన్నావు";

  cards.push({
    id: "live_location_compass",
    category: "travel",
    source: "location",
    icon: "compass",
    titleTe: "ప్రస్తుత లొకేషన్ & దిశ",
    subtitleTe: shortAddr,
    metaText: `${travelModeTe}${input.compassLabelTe ? ` · ${input.compassLabelTe}` : ""}`,
    starterReplyTe: `మనం ఇప్పుడు ${shortAddr} ప్రాంతంలో ఉన్నాం ${uName} (${travelModeTe}). నువ్వు ${input.compassLabelTe || "దిశ సెన్సార్"} వైపు తిరిగి ఉన్నావు నాన్నా. ${accuracyNote}`,
    quickReplies: [
      "దగ్గరలో బస్ స్టాప్ / ఆసుపత్రి ఎక్కడుంది?",
      "ఈ ప్లేస్ ఆఫ్‌లైన్ కోసం సేవ్ చెయ్",
      "నాకు ఎదురుగా ఏ రోడ్డు ఉంది?",
    ],
    insightSeed: `ప్రస్తుత ప్రాంతం: ${shortAddr} (${travelModeTe}).`,
    sensorAccuracyNoteTe: accuracyNote,
    createdAtMs: now - 2,
  });

  // 4. Nearest Place Checkpoint Cards (up to 3)
  if (Array.isArray(input.nearestPlaces) && input.nearestPlaces.length > 0) {
    input.nearestPlaces.slice(0, 3).forEach((place, idx) => {
      cards.push({
        id: `live_place_${idx}_${place.name.slice(0, 12)}`,
        category: "travel",
        source: "location",
        icon: "mapPin",
        titleTe: place.name,
        subtitleTe: `${place.distanceM} మీటర్ల దూరంలో · ${place.directionTe}`,
        metaText: `${place.kind} · ${place.directionEn}`,
        starterReplyTe: `చూడు ${uName}, ${place.name} (${place.kind}) నీకు సుమారు ${place.distanceM} మీటర్ల దూరంలో ${place.directionTe} ఉంది నాన్నా! వెళ్ళాలా లేక దీని గురించి వివరంగా తెలుసుకోవాలా?`,
        quickReplies: [
          `${place.name} కి నడిచే దారి చెప్పు`,
          "ఈ ప్లేస్ ప్రత్యేకత ఏంటి?",
          "మిగతా దగ్గరి ప్లేసెస్ చూపించు",
        ],
        insightSeed: `దగ్గరి ల్యాండ్‌మార్క్: ${place.name} (${place.distanceM}మీ, ${place.directionTe}).`,
        sensorAccuracyNoteTe: accuracyNote,
        createdAtMs: now - 10 - idx,
      });
    });
  }

  // 5. Active Navigation Next-Step Card if route running
  if (input.activeRouteDest) {
    cards.unshift({
      id: "live_active_route",
      category: "travel",
      source: "location",
      icon: "navigation",
      titleTe: `గమ్యం: ${input.activeRouteDest}`,
      subtitleTe: input.nextRouteStep || "తదుపరి అడుగు కోసం ట్యాప్ చెయ్యి",
      metaText: "యాక్టివ్ రూట్ · స్టెప్ బై స్టెప్",
      starterReplyTe: `మనం ${input.activeRouteDest} వైపు వెళ్తున్నాం ${uName}. తదుపరి స్టెప్ నాన్నా: ${input.nextRouteStep || "సరైన దిశలో ముందుకు నడువు"}. ${accuracyNote}`,
      quickReplies: [
        "తదుపరి స్టెప్ మళ్ళీ చెప్పు",
        "కంపాస్ బీకన్ ప్లే చెయ్",
        "ముందు దారి కెమెరాతో చెక్ చెయ్",
      ],
      insightSeed: `యాక్టివ్ నావిగేషన్: ${input.activeRouteDest} — ${input.nextRouteStep || "నడుస్తోంది"}.`,
      sensorAccuracyNoteTe: accuracyNote,
      createdAtMs: now + 5,
    });
  }

  return cards;
}

export function buildOfflineStepFallbackReply(params: {
  card: TouchIconCard;
  userPrompt: string;
  userName?: string | null;
}): {
  replyTe: string;
  exampleTe?: string;
  followUpChoices: string[];
  insightTag: string;
} {
  const uName = (params.userName || "").trim() || "భువనేష్";
  const q = params.userPrompt.toLowerCase();
  if (q.includes("క్విజ్") || q.includes("టెస్ట్")) {
    return {
      replyTe:
        params.card.quiz?.questionTe ||
        `చాలా బాగుంది ${uName}! "${params.card.titleTe}" గురించి నీ మాటల్లో ఒక చిన్న ఉదాహరణ చెప్పు నాన్నా.`,
      followUpChoices: ["ఇంకో విషయం చెప్పు", "ఈ పాయింట్ సేవ్ చెయ్"],
      insightTag: `${params.card.titleTe}: క్విజ్ ప్రాక్టీస్ చేశాం.`,
    };
  }
  return {
    replyTe: `${params.card.starterReplyTe}${params.card.exampleTe ? ` (${params.card.exampleTe})` : ""} ఆఫ్‌లైన్ మోడ్‌లో ఉన్నాం కాబట్టి ప్రాథమిక నోట్ ఇచ్చాను ${uName} — ఇంటర్నెట్ రాగానే ఇంకా వివరంగా సరదాగా నేర్చుకుందాం నాన్నా!`,
    exampleTe: params.card.exampleTe,
    followUpChoices: params.card.quickReplies.slice(0, 2),
    insightTag: params.card.insightSeed,
  };
}

export function buildLocalStructuredSummary(
  insights: CollectedInsightItem[],
  placeName?: string | null,
  userName?: string | null
): StructuredSessionSummary {
  const uName = (userName || "").trim() || "భువనేష్";
  const studyTakeaways = insights
    .filter((i) => i.category === "study")
    .map((i) => `${i.cardTitleTe}: ${i.noteTe}`);
  const surroundingsNotes = insights
    .filter((i) => i.category === "surroundings" || i.category === "travel")
    .map((i) => `${i.cardTitleTe}: ${i.noteTe}`);
  const helpNotes = insights
    .filter((i) => i.category === "help")
    .map((i) => `${i.cardTitleTe}: ${i.noteTe}`);

  const lines: string[] = [
    `సెషన్ సారాంశం${placeName ? ` (${placeName})` : ""}:`,
    "",
  ];
  if (studyTakeaways.length > 0) {
    lines.push("అధ్యయన ముఖ్యాంశాలు:");
    studyTakeaways.forEach((s) => lines.push(`• ${s}`));
    lines.push("");
  }
  if (surroundingsNotes.length > 0) {
    lines.push("పరిసరాలు & ప్రయాణ నోట్స్:");
    surroundingsNotes.forEach((s) => lines.push(`• ${s}`));
    lines.push("");
  }
  if (helpNotes.length > 0) {
    lines.push("ఫోన్ & యాప్ టిప్స్:");
    helpNotes.forEach((s) => lines.push(`• ${s}`));
    lines.push("");
  }
  if (insights.length === 0) {
    lines.push("• ఈ సెషన్‌లో ఇంకా ప్రత్యేకంగా కార్డ్ పాయింట్లు సేవ్ చేయలేదు.");
  }

  return {
    titleTe: placeName
      ? `${placeName} — సెషన్ సారాంశం`
      : "నేటి లెర్నింగ్ & ఎక్స్‌ప్లోర్ సారాంశం",
    openingTe:
      insights.length > 0
        ? `చాలా బాగుంది ${uName}! నువ్వు సేకరించిన ${insights.length} ముఖ్యమైన పాయింట్లను నీట్‌గా ప్యాక్ చేశాను నాన్నా.`
        : `ఇంకా పాయింట్లు సేవ్ చేయలేదు ${uName} — ఏదైనా కార్డ్ ఓపెన్ చేసి '+ Collect Insight' ట్యాప్ చెయ్యి నాన్నా!`,
    studyTakeaways,
    surroundingsNotes,
    nextStepsTe: [
      "కావాలంటే ఈ సారాంశాన్ని 'Save to Account' నొక్కి తర్వాత రివిజన్ కోసం ఉంచుకో.",
      "సందేహం ఉన్న టాపిక్ కార్డ్ మీద మళ్ళీ ట్యాప్ చేసి క్విజ్ ఆడు!",
    ],
    fullTextTe: lines.join("\n"),
    generatedAtMs: Date.now(),
  };
}
