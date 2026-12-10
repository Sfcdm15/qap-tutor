"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type {
  AppSettings,
  DoubtEntry,
  Flashcard,
  LessonScript,
  NavTab,
  NotebookTopic,
  PomodoroMode,
  PomodoroPhase,
  PomodoroStats,
  QapBackupPayload,
  ReadinessStatus,
  SabatinaTurn,
  SubjectName,
} from "@/types/qap";
import { SEED_FLASHCARDS, SEED_TOPICS } from "@/data/seedNotebook";
import {
  DEFAULT_POMODORO_STATS,
  DEFAULT_SETTINGS,
  getTodayKey,
  storage,
} from "@/lib/storage";
import { radioAudio } from "@/lib/radioAudio";
import { QapRealtimeSyncClient, type SyncStatusInfo } from "@/lib/syncEngine";

export type SubjectFilter = SubjectName | "Todas";
export type StatusFilter = ReadinessStatus | "todos";

interface QapContextValue {
  // Navigation & Filters
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  subjectFilter: SubjectFilter;
  setSubjectFilter: (s: SubjectFilter) => void;
  statusFilter: StatusFilter;
  setStatusFilter: (s: StatusFilter) => void;

  // Core Data
  topics: NotebookTopic[];
  flashcards: Flashcard[];
  doubts: DoubtEntry[];
  sabatinaHistory: SabatinaTurn[];
  selectedTopicId: string;
  setSelectedTopicId: (id: string) => void;

  // Filtered Views
  filteredTopics: NotebookTopic[];
  filteredFlashcards: Flashcard[];

  // Readiness Summary
  readinessSummary: {
    totalTopics: number;
    dominadoTopics: number;
    revisaoTopics: number;
    criticoTopics: number;
    totalCards: number;
    dominadoCards: number;
    readinessPct: number;
  };

  // Mutations
  addTopics: (newTopics: NotebookTopic[], replaceExisting?: boolean) => void;
  updateTopicStatus: (topicId: string, status: ReadinessStatus) => void;
  saveTopicLesson: (topicId: string, lesson: LessonScript) => void;
  addFlashcards: (newCards: Flashcard[]) => void;
  updateFlashcardStatus: (cardId: string, status: ReadinessStatus) => void;
  deleteFlashcard: (cardId: string) => void;
  addDoubt: (doubt: DoubtEntry) => void;
  addSabatinaTurn: (turn: SabatinaTurn) => void;
  restoreBackup: (backup: QapBackupPayload) => void;
  resetToSeedData: () => void;

  // Settings & Audio Unlock
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;
  audioUnlocked: boolean;
  unlockAudioNow: () => Promise<void>;

  // Pomodoro State
  pomodoroMode: PomodoroMode;
  pomodoroPhase: PomodoroPhase;
  pomodoroSecondsLeft: number;
  pomodoroRunning: boolean;
  pomodoroStats: PomodoroStats;
  setPomodoroMode: (mode: PomodoroMode) => void;
  togglePomodoro: () => void;
  resetPomodoro: () => void;

  // Real-time Sync (Desktop <-> Mobile)
  syncStatus: SyncStatusInfo;
  forceSyncNow: () => Promise<void>;

  // Hydrated flag
  hydrated: boolean;
}

const QapContext = createContext<QapContextValue | null>(null);

function getDurationSeconds(mode: PomodoroMode, phase: PomodoroPhase): number {
  if (mode === "50/10") {
    return phase === "operacao" ? 50 * 60 : 10 * 60;
  }
  return phase === "operacao" ? 25 * 60 : 5 * 60;
}

export function QapProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>("instrucao");
  const [subjectFilter, setSubjectFilter] = useState<SubjectFilter>("Todas");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("todos");

  const [topics, setTopics] = useState<NotebookTopic[]>(SEED_TOPICS);
  const [flashcards, setFlashcards] = useState<Flashcard[]>(SEED_FLASHCARDS);
  const [doubts, setDoubts] = useState<DoubtEntry[]>([]);
  const [sabatinaHistory, setSabatinaHistory] = useState<SabatinaTurn[]>([]);
  const [selectedTopicId, setSelectedTopicId] = useState<string>(SEED_TOPICS[0]?.id || "");
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [audioUnlocked, setAudioUnlocked] = useState(false);

  // Pomodoro
  const [pomodoroMode, setPomodoroModeState] = useState<PomodoroMode>("25/5");
  const [pomodoroPhase, setPomodoroPhase] = useState<PomodoroPhase>("operacao");
  const [pomodoroSecondsLeft, setPomodoroSecondsLeft] = useState<number>(25 * 60);
  const [pomodoroRunning, setPomodoroRunning] = useState(false);
  const [pomodoroStats, setPomodoroStats] = useState<PomodoroStats>(DEFAULT_POMODORO_STATS);

  // Real-time Sync Engine (Local Wi-Fi SSE + Optional Supabase Cloud Realtime)
  const syncClientRef = useRef<QapRealtimeSyncClient | null>(null);
  const isApplyingRemoteRef = useRef(false);
  const lastRemoteTsRef = useRef(0);
  const localMutationSeqRef = useRef(0);
  const [localMutationSeq, setLocalMutationSeq] = useState(0);
  const [syncStatus, setSyncStatus] = useState<SyncStatusInfo>({
    provider: "local",
    state: "connecting",
    syncCode: DEFAULT_SETTINGS.syncCode,
    lastSyncedAt: null,
    connectedDevices: 1,
  });

  const markLocalChange = useCallback(() => {
    if (isApplyingRemoteRef.current) return;
    localMutationSeqRef.current += 1;
    setLocalMutationSeq(localMutationSeqRef.current);
  }, []);

  // Hydrate from LocalStorage
  useEffect(() => {
    const savedTopics = storage.loadTopics();
    const savedCards = storage.loadFlashcards();
    const savedDoubts = storage.loadDoubts();
    const savedSabatina = storage.loadSabatina();
    const savedSettings = storage.loadSettings();
    const savedPomodoro = storage.loadPomodoroStats();

    if (savedTopics && savedTopics.length > 0) {
      setTopics(savedTopics);
      setSelectedTopicId(savedTopics[0].id);
    }
    if (savedCards && savedCards.length > 0) {
      setFlashcards(savedCards);
    }
    setDoubts(savedDoubts);
    setSabatinaHistory(savedSabatina);
    setSettings(savedSettings);
    setPomodoroStats(savedPomodoro);
    radioAudio.setEnabled(savedSettings.sfxEnabled);

    // Support PWA App Shortcuts (?tab=instrucao|flashcards|sabatina|importar)
    if (typeof window !== "undefined") {
      const tabParam = new URLSearchParams(window.location.search).get("tab");
      if (
        tabParam === "instrucao" ||
        tabParam === "flashcards" ||
        tabParam === "sabatina" ||
        tabParam === "importar"
      ) {
        setActiveTab(tabParam);
      }
    }

    setHydrated(true);
  }, []);

  // Persist changes to LocalStorage
  useEffect(() => {
    if (!hydrated) return;
    storage.saveTopics(topics);
  }, [topics, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.saveFlashcards(flashcards);
  }, [flashcards, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.saveDoubts(doubts);
  }, [doubts, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.saveSabatina(sabatinaHistory);
  }, [sabatinaHistory, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.saveSettings(settings);
    radioAudio.setEnabled(settings.sfxEnabled);
  }, [settings, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.savePomodoroStats(pomodoroStats);
  }, [pomodoroStats, hydrated]);

  // First-gesture mobile AudioContext + SpeechSynthesis unlock
  const unlockAudioNow = useCallback(async () => {
    const ok = await radioAudio.unlock();
    if (ok) setAudioUnlocked(true);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleFirstGesture = () => {
      radioAudio.unlock().then((ok) => {
        if (ok) setAudioUnlocked(true);
      });
    };
    window.addEventListener("pointerdown", handleFirstGesture, { once: true, passive: true });
    window.addEventListener("touchstart", handleFirstGesture, { once: true, passive: true });
    window.addEventListener("keydown", handleFirstGesture, { once: true });
    return () => {
      window.removeEventListener("pointerdown", handleFirstGesture);
      window.removeEventListener("touchstart", handleFirstGesture);
      window.removeEventListener("keydown", handleFirstGesture);
    };
  }, []);

  // Pomodoro tick effect
  useEffect(() => {
    if (!pomodoroRunning) return;
    const timer = window.setInterval(() => {
      setPomodoroSecondsLeft((prev) => {
        if (prev > 1) return prev - 1;
        // Cycle finished
        radioAudio.playPomodoroChime();
        if (pomodoroPhase === "operacao") {
          const today = getTodayKey();
          setPomodoroStats((stats) => ({
            dateKey: today,
            completedToday: stats.dateKey === today ? stats.completedToday + 1 : 1,
            totalCompleted: (stats.totalCompleted || 0) + 1,
          }));
          markLocalChange();
          setPomodoroPhase("pausa");
          return getDurationSeconds(pomodoroMode, "pausa");
        } else {
          setPomodoroPhase("operacao");
          return getDurationSeconds(pomodoroMode, "operacao");
        }
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pomodoroRunning, pomodoroPhase, pomodoroMode]);

  const setPomodoroMode = useCallback((mode: PomodoroMode) => {
    setPomodoroRunning(false);
    setPomodoroModeState(mode);
    setPomodoroPhase("operacao");
    setPomodoroSecondsLeft(getDurationSeconds(mode, "operacao"));
  }, []);

  const togglePomodoro = useCallback(() => {
    radioAudio.unlock().catch(() => {});
    setPomodoroRunning((r) => !r);
  }, []);

  const resetPomodoro = useCallback(() => {
    setPomodoroRunning(false);
    setPomodoroPhase("operacao");
    setPomodoroSecondsLeft(getDurationSeconds(pomodoroMode, "operacao"));
  }, [pomodoroMode]);

  // Data Mutations
  const addTopics = useCallback((newTopics: NotebookTopic[], replaceExisting = false) => {
    setTopics((prev) => {
      const next = replaceExisting ? newTopics : [...newTopics, ...prev];
      return next;
    });
    if (newTopics[0]) {
      setSelectedTopicId(newTopics[0].id);
    }
    markLocalChange();
  }, [markLocalChange]);

  const updateTopicStatus = useCallback((topicId: string, status: ReadinessStatus) => {
    const now = new Date().toISOString();
    setTopics((prev) =>
      prev.map((t) => (t.id === topicId ? { ...t, status, updatedAt: now } : t))
    );
    markLocalChange();
  }, [markLocalChange]);

  const saveTopicLesson = useCallback((topicId: string, lesson: LessonScript) => {
    const now = new Date().toISOString();
    setTopics((prev) =>
      prev.map((t) => (t.id === topicId ? { ...t, lesson, updatedAt: now } : t))
    );
    markLocalChange();
  }, [markLocalChange]);

  const addFlashcards = useCallback((newCards: Flashcard[]) => {
    setFlashcards((prev) => [...newCards, ...prev]);
    markLocalChange();
  }, [markLocalChange]);

  const updateFlashcardStatus = useCallback((cardId: string, status: ReadinessStatus) => {
    const now = new Date().toISOString();
    let linkedTopicId: string | null = null;

    setFlashcards((prev) =>
      prev.map((c) => {
        if (c.id === cardId) {
          linkedTopicId = c.topicId;
          return {
            ...c,
            status,
            reviewCount: (c.reviewCount || 0) + 1,
            lastReviewedAt: now,
          };
        }
        return c;
      })
    );

    if (linkedTopicId) {
      setTopics((prev) =>
        prev.map((t) => (t.id === linkedTopicId ? { ...t, status, updatedAt: now } : t))
      );
    }
    markLocalChange();
  }, [markLocalChange]);

  const deleteFlashcard = useCallback((cardId: string) => {
    setFlashcards((prev) => prev.filter((c) => c.id !== cardId));
    markLocalChange();
  }, [markLocalChange]);

  const addDoubt = useCallback((doubt: DoubtEntry) => {
    setDoubts((prev) => [doubt, ...prev].slice(0, 120));
    markLocalChange();
  }, [markLocalChange]);

  const addSabatinaTurn = useCallback((turn: SabatinaTurn) => {
    setSabatinaHistory((prev) => [turn, ...prev].slice(0, 120));
    markLocalChange();
  }, [markLocalChange]);

  const restoreBackup = useCallback((backup: QapBackupPayload) => {
    setTopics(backup.topics);
    setFlashcards(backup.flashcards);
    setDoubts(backup.doubts || []);
    setSabatinaHistory(backup.sabatinaHistory || []);
    if (backup.pomodoroStats) setPomodoroStats(backup.pomodoroStats);
    if (backup.topics[0]) setSelectedTopicId(backup.topics[0].id);
    markLocalChange();
  }, [markLocalChange]);

  const resetToSeedData = useCallback(() => {
    setTopics(SEED_TOPICS);
    setFlashcards(SEED_FLASHCARDS);
    setDoubts([]);
    setSabatinaHistory([]);
    setSelectedTopicId(SEED_TOPICS[0]?.id || "");
    markLocalChange();
  }, [markLocalChange]);

  const buildCurrentSyncPayload = useCallback((): QapBackupPayload => {
    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      app: "QAP Tutor",
      topics,
      flashcards,
      doubts,
      sabatinaHistory,
      pomodoroStats,
    };
  }, [doubts, flashcards, pomodoroStats, sabatinaHistory, topics]);

  const payloadRef = useRef<QapBackupPayload>(buildCurrentSyncPayload());
  useEffect(() => {
    payloadRef.current = buildCurrentSyncPayload();
  }, [buildCurrentSyncPayload]);

  const applyRemoteSnapshot = useCallback((payload: QapBackupPayload, updatedAt: number) => {
    if (updatedAt <= lastRemoteTsRef.current) return;
    lastRemoteTsRef.current = updatedAt;
    isApplyingRemoteRef.current = true;
    try {
      if (Array.isArray(payload.topics) && payload.topics.length > 0) {
        setTopics(payload.topics);
      }
      if (Array.isArray(payload.flashcards)) {
        setFlashcards(payload.flashcards);
      }
      if (Array.isArray(payload.doubts)) {
        setDoubts(payload.doubts);
      }
      if (Array.isArray(payload.sabatinaHistory)) {
        setSabatinaHistory(payload.sabatinaHistory);
      }
      if (payload.pomodoroStats) {
        setPomodoroStats(payload.pomodoroStats);
      }
    } finally {
      window.setTimeout(() => {
        isApplyingRemoteRef.current = false;
      }, 150);
    }
  }, []);

  // Connect real-time sync channel after hydration
  useEffect(() => {
    if (!hydrated || !settings.syncEnabled) {
      syncClientRef.current?.disconnect();
      return;
    }

    const client = new QapRealtimeSyncClient();
    syncClientRef.current = client;
    let cancelled = false;

    client
      .connect({
        syncCode: settings.syncCode,
        supabaseUrl: settings.supabaseUrl,
        supabaseAnonKey: settings.supabaseAnonKey,
        onRemotePayload: (env) => {
          if (cancelled) return;
          applyRemoteSnapshot(env.payload, env.updatedAt);
        },
        onStatus: (patch) => {
          if (cancelled) return;
          setSyncStatus((prev) => ({ ...prev, ...patch }));
        },
      })
      .then((initialSnap) => {
        if (cancelled) return;
        if (initialSnap?.payload) {
          applyRemoteSnapshot(initialSnap.payload, initialSnap.updatedAt);
        } else {
          // First device to join this sync code seeds the room immediately
          client.push(payloadRef.current).catch(() => {});
        }
      });

    return () => {
      cancelled = true;
      client.disconnect();
    };
  }, [
    applyRemoteSnapshot,
    hydrated,
    settings.supabaseAnonKey,
    settings.supabaseUrl,
    settings.syncCode,
    settings.syncEnabled,
  ]);

  // Debounced auto-push on any local study change
  useEffect(() => {
    if (!hydrated || !settings.syncEnabled || localMutationSeq === 0) return;
    const timer = window.setTimeout(() => {
      syncClientRef.current?.push(payloadRef.current).then((ts) => {
        if (ts) lastRemoteTsRef.current = Math.max(lastRemoteTsRef.current, ts);
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [hydrated, localMutationSeq, settings.syncEnabled]);

  const forceSyncNow = useCallback(async () => {
    const client = syncClientRef.current;
    if (!client) return;
    const ts = await client.push(payloadRef.current);
    if (ts) lastRemoteTsRef.current = Math.max(lastRemoteTsRef.current, ts);
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const filteredTopics = useMemo(() => {
    return topics.filter((t) => {
      const matchSubject = subjectFilter === "Todas" || t.subject === subjectFilter;
      const matchStatus = statusFilter === "todos" || t.status === statusFilter;
      return matchSubject && matchStatus;
    });
  }, [topics, subjectFilter, statusFilter]);

  const filteredFlashcards = useMemo(() => {
    return flashcards.filter((c) => {
      const matchSubject = subjectFilter === "Todas" || c.subject === subjectFilter;
      const matchStatus = statusFilter === "todos" || c.status === statusFilter;
      return matchSubject && matchStatus;
    });
  }, [flashcards, subjectFilter, statusFilter]);

  const readinessSummary = useMemo(() => {
    const totalTopics = topics.length;
    const dominadoTopics = topics.filter((t) => t.status === "dominado").length;
    const revisaoTopics = topics.filter((t) => t.status === "revisao").length;
    const criticoTopics = topics.filter((t) => t.status === "critico").length;
    const totalCards = flashcards.length;
    const dominadoCards = flashcards.filter((c) => c.status === "dominado").length;
    const readinessPct =
      totalCards > 0
        ? Math.round((dominadoCards / totalCards) * 100)
        : totalTopics > 0
        ? Math.round((dominadoTopics / totalTopics) * 100)
        : 0;
    return {
      totalTopics,
      dominadoTopics,
      revisaoTopics,
      criticoTopics,
      totalCards,
      dominadoCards,
      readinessPct,
    };
  }, [topics, flashcards]);

  const value: QapContextValue = {
    activeTab,
    setActiveTab,
    subjectFilter,
    setSubjectFilter,
    statusFilter,
    setStatusFilter,
    topics,
    flashcards,
    doubts,
    sabatinaHistory,
    selectedTopicId,
    setSelectedTopicId,
    filteredTopics,
    filteredFlashcards,
    readinessSummary,
    addTopics,
    updateTopicStatus,
    saveTopicLesson,
    addFlashcards,
    updateFlashcardStatus,
    deleteFlashcard,
    addDoubt,
    addSabatinaTurn,
    restoreBackup,
    resetToSeedData,
    settings,
    updateSettings,
    audioUnlocked,
    unlockAudioNow,
    pomodoroMode,
    pomodoroPhase,
    pomodoroSecondsLeft,
    pomodoroRunning,
    pomodoroStats,
    setPomodoroMode,
    togglePomodoro,
    resetPomodoro,
    syncStatus,
    forceSyncNow,
    hydrated,
  };

  return <QapContext.Provider value={value}>{children}</QapContext.Provider>;
}

export function useQap() {
  const ctx = useContext(QapContext);
  if (!ctx) throw new Error("useQap deve ser usado dentro de QapProvider");
  return ctx;
}
