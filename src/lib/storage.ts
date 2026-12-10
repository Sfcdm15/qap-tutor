import type {
  AppSettings,
  DoubtEntry,
  Flashcard,
  NotebookTopic,
  PomodoroStats,
  QapBackupPayload,
  SabatinaTurn,
} from "@/types/qap";

const KEYS = {
  topics: "qap_tutor_topics_v1",
  flashcards: "qap_tutor_flashcards_v1",
  doubts: "qap_tutor_doubts_v1",
  sabatina: "qap_tutor_sabatina_v1",
  pomodoro: "qap_tutor_pomodoro_v1",
  settings: "qap_tutor_settings_v1",
} as const;

export function getTodayKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const DEFAULT_SETTINGS: AppSettings = {
  apiKey: "",
  sfxEnabled: true,
  speechRate: 1.0,
  voiceEngine: "gemini",
  geminiVoiceName: "Orus",
  preferredVoiceUri: "",
  autoContinueLesson: true,
  syncEnabled: true,
  syncCode: "QAP-PRINCIPAL",
  supabaseUrl: "",
  supabaseAnonKey: "",
};

export const DEFAULT_POMODORO_STATS: PomodoroStats = {
  dateKey: getTodayKey(),
  completedToday: 0,
  totalCompleted: 0,
};

function safeRead<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota exceeded or private mode — fail gracefully
  }
}

export const storage = {
  loadTopics: (): NotebookTopic[] | null => safeRead<NotebookTopic[] | null>(KEYS.topics, null),
  saveTopics: (topics: NotebookTopic[]) => safeWrite(KEYS.topics, topics),

  loadFlashcards: (): Flashcard[] | null => safeRead<Flashcard[] | null>(KEYS.flashcards, null),
  saveFlashcards: (cards: Flashcard[]) => safeWrite(KEYS.flashcards, cards),

  loadDoubts: (): DoubtEntry[] => safeRead<DoubtEntry[]>(KEYS.doubts, []),
  saveDoubts: (doubts: DoubtEntry[]) => safeWrite(KEYS.doubts, doubts),

  loadSabatina: (): SabatinaTurn[] => safeRead<SabatinaTurn[]>(KEYS.sabatina, []),
  saveSabatina: (turns: SabatinaTurn[]) => safeWrite(KEYS.sabatina, turns),

  loadPomodoroStats: (): PomodoroStats => {
    const saved = safeRead<PomodoroStats>(KEYS.pomodoro, DEFAULT_POMODORO_STATS);
    const today = getTodayKey();
    if (saved.dateKey !== today) {
      return {
        dateKey: today,
        completedToday: 0,
        totalCompleted: saved.totalCompleted || 0,
      };
    }
    return saved;
  },
  savePomodoroStats: (stats: PomodoroStats) => safeWrite(KEYS.pomodoro, stats),

  loadSettings: (): AppSettings => ({
    ...DEFAULT_SETTINGS,
    ...safeRead<Partial<AppSettings>>(KEYS.settings, {}),
  }),
  saveSettings: (settings: AppSettings) => safeWrite(KEYS.settings, settings),
};

export function createBackupJson(payload: Omit<QapBackupPayload, "schemaVersion" | "exportedAt" | "app">): string {
  const full: QapBackupPayload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    app: "QAP Tutor",
    ...payload,
  };
  return JSON.stringify(full, null, 2);
}

export function triggerBackupDownload(jsonContent: string) {
  const blob = new Blob([jsonContent], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `qap-tutor-backup-${getTodayKey()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseBackupJson(raw: string): QapBackupPayload {
  const data = JSON.parse(raw) as Partial<QapBackupPayload>;
  if (!data || !Array.isArray(data.topics) || !Array.isArray(data.flashcards)) {
    throw new Error("Arquivo de backup inválido. Certifique-se de enviar um .json exportado pelo QAP Tutor.");
  }
  return {
    schemaVersion: 1,
    exportedAt: data.exportedAt || new Date().toISOString(),
    app: "QAP Tutor",
    topics: data.topics,
    flashcards: data.flashcards,
    doubts: Array.isArray(data.doubts) ? data.doubts : [],
    sabatinaHistory: Array.isArray(data.sabatinaHistory) ? data.sabatinaHistory : [],
    pomodoroStats: data.pomodoroStats || DEFAULT_POMODORO_STATS,
  };
}
