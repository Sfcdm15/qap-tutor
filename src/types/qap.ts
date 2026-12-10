export type SubjectName =
  | "Direito Constitucional"
  | "História de Pernambuco"
  | "Direitos Humanos"
  | "Legislação Especial"
  | "Informática"
  | "Outros";

export const ALL_SUBJECTS: SubjectName[] = [
  "Direito Constitucional",
  "História de Pernambuco",
  "Direitos Humanos",
  "Legislação Especial",
  "Informática",
  "Outros",
];

export type ReadinessStatus = "critico" | "revisao" | "dominado";

export type NavTab = "instrucao" | "flashcards" | "sabatina" | "importar";

export type RadioState = "idle" | "speaking" | "listening" | "processing" | "paused";

export type PomodoroMode = "25/5" | "50/10";
export type PomodoroPhase = "operacao" | "pausa";

export interface ContentBlock {
  id: string;
  order: number;
  type: "paragraph" | "table" | "image_ocr";
  text: string;
  imageLabel?: string;
}

export interface LessonScript {
  topicId: string;
  didacticExplanation: string;
  bizusAndMnemonics: string[];
  practicalExamples: string[];
  examTrapAlert: string;
  retentionQuestion: string;
  expectedShortAnswer: string;
  generatedAt: string;
  source: "gemini" | "local";
}

export interface NotebookTopic {
  id: string;
  title: string;
  subject: SubjectName;
  status: ReadinessStatus;
  rawText: string;
  ocrNotes: string[];
  bizus: string[];
  blocks: ContentBlock[];
  lesson?: LessonScript;
  createdAt: string;
  updatedAt: string;
}

export interface Flashcard {
  id: string;
  topicId: string;
  subject: SubjectName;
  type: "pergunta" | "certo_errado" | "prazo_formula_bizu";
  front: string;
  back: string;
  bizu: string;
  example: string;
  status: ReadinessStatus;
  reviewCount: number;
  lastReviewedAt?: string;
  createdAt: string;
}

export interface DoubtEntry {
  id: string;
  topicId: string;
  topicTitle: string;
  subject: SubjectName;
  question: string;
  answer: string;
  createdAt: string;
}

export interface SabatinaTurn {
  id: string;
  topicId: string;
  topicTitle: string;
  subject: SubjectName;
  questionType: "aberta" | "certo_errado";
  question: string;
  expectedKeyPoints: string;
  studentAnswer?: string;
  verdict?: "correto" | "parcial" | "incorreto";
  correction?: string;
  bizuReinforcement?: string;
  suggestedStatus?: ReadinessStatus;
  createdAt: string;
}

export interface PomodoroStats {
  dateKey: string; // YYYY-MM-DD
  completedToday: number;
  totalCompleted: number;
}

export type SyncProvider = "supabase" | "local";
export type SyncConnectionState = "connecting" | "connected" | "syncing" | "offline" | "error";
export type VoiceEngineMode = "gemini" | "browser";

export interface AppSettings {
  apiKey: string;
  sfxEnabled: boolean;
  speechRate: number;
  voiceEngine: VoiceEngineMode;
  geminiVoiceName: string;
  preferredVoiceUri: string;
  autoContinueLesson: boolean;
  syncEnabled: boolean;
  syncCode: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export interface QapBackupPayload {
  schemaVersion: 1;
  exportedAt: string;
  app: "QAP Tutor";
  topics: NotebookTopic[];
  flashcards: Flashcard[];
  doubts: DoubtEntry[];
  sabatinaHistory: SabatinaTurn[];
  pomodoroStats: PomodoroStats;
}
