"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  MessageSquare,
  Mic,
  MicOff,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Send,
  Sparkles,
  Square,
} from "lucide-react";
import { useQap } from "@/context/QapContext";
import type { LessonScript, RadioState, ReadinessStatus } from "@/types/qap";
import { AudioWaveform } from "@/components/AudioWaveform";
import { askInstructorDoubt, generateTacticalLesson } from "@/lib/geminiClient";
import { radioAudio } from "@/lib/radioAudio";
import { isSpeechRecognitionSupported, speechEngine } from "@/lib/speechEngine";
import { GEMINI_VOICE_OPTIONS } from "@/lib/geminiVoices";

const STATUS_BADGE: Record<ReadinessStatus, { label: string; cls: string }> = {
  dominado: {
    label: "DOMINADO",
    cls: "border-tactical-radar/50 bg-tactical-radar/15 text-tactical-radar",
  },
  revisao: {
    label: "EM REVISÃO",
    cls: "border-tactical-amber/50 bg-tactical-amber/15 text-tactical-amber",
  },
  critico: {
    label: "CRÍTICO",
    cls: "border-tactical-danger/50 bg-tactical-danger/15 text-tactical-danger",
  },
};

function buildFluidLessonSpeech(topicTitle: string, subject: string, lesson: LessonScript): string {
  const parts = [
    `Olá! Vamos conversar agora sobre ${topicTitle}, em ${subject}. Presta bastante atenção porque esse assunto cai muito em prova.`,
    lesson.didacticExplanation,
    lesson.bizusAndMnemonics.length > 0
      ? `Agora anota os bizus para nunca mais esquecer na hora da prova. ${lesson.bizusAndMnemonics.join(". ")}`
      : "",
    lesson.practicalExamples.length > 0
      ? `Pra ficar bem claro na prática, olha esses exemplos. ${lesson.practicalExamples.join(". ")}`
      : "",
    lesson.examTrapAlert ? `Cuidado com a pegadinha da banca! ${lesson.examTrapAlert}` : "",
    lesson.retentionQuestion
      ? `Antes de a gente avançar, me responde rápido: ${lesson.retentionQuestion}`
      : "",
  ];
  return parts.filter(Boolean).join(" ");
}

export function SalaInstrucaoTab() {
  const {
    filteredTopics,
    topics,
    selectedTopicId,
    setSelectedTopicId,
    saveTopicLesson,
    updateTopicStatus,
    doubts,
    addDoubt,
    settings,
    updateSettings,
    unlockAudioNow,
  } = useQap();

  const activeList = filteredTopics.length > 0 ? filteredTopics : topics;
  const currentTopic = useMemo(() => {
    return activeList.find((t) => t.id === selectedTopicId) || activeList[0] || null;
  }, [activeList, selectedTopicId]);

  const [radioState, setRadioState] = useState<RadioState>("idle");
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [wakeWordEnabled, setWakeWordEnabled] = useState(true);
  const [wakeWordRunning, setWakeWordRunning] = useState(false);
  const [lessonProgress, setLessonProgress] = useState({ current: 0, total: 0 });
  const [savedResumeChunk, setSavedResumeChunk] = useState<number | null>(null);
  const [awaitingResume, setAwaitingResume] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [textQuestion, setTextQuestion] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [lastAnswer, setLastAnswer] = useState<{ q: string; a: string } | null>(null);
  const [isGeneratingLesson, setIsGeneratingLesson] = useState(false);
  const [sttSupported, setSttSupported] = useState(true);

  const lessonSpeechRef = useRef<string>("");
  const awaitingResumeRef = useRef(false);
  const savedResumeChunkRef = useRef<number | null>(null);
  const currentTopicRef = useRef(currentTopic);
  const radioStateRef = useRef<RadioState>("idle");

  useEffect(() => {
    setSttSupported(isSpeechRecognitionSupported());
  }, []);

  useEffect(() => {
    awaitingResumeRef.current = awaitingResume;
  }, [awaitingResume]);

  useEffect(() => {
    savedResumeChunkRef.current = savedResumeChunk;
  }, [savedResumeChunk]);

  useEffect(() => {
    currentTopicRef.current = currentTopic;
  }, [currentTopic]);

  useEffect(() => {
    radioStateRef.current = radioState;
  }, [radioState]);

  // Keep screen awake during voice instruction
  useEffect(() => {
    let active = true;
    const syncWakeLock = async () => {
      if (radioState === "speaking") {
        const ok = await speechEngine.requestWakeLock();
        if (active) setWakeLockActive(ok);
      } else {
        await speechEngine.releaseWakeLock();
        if (active) setWakeLockActive(false);
      }
    };
    syncWakeLock();

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && radioState === "speaking") {
        speechEngine.requestWakeLock().then((ok) => {
          if (active) setWakeLockActive(ok);
        });
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [radioState]);

  // Clean up speech & continuous wake-word mic on unmount
  useEffect(() => {
    return () => {
      speechEngine.cancelSpeech();
      speechEngine.stopListening();
      speechEngine.stopWakeWordSession();
      speechEngine.releaseWakeLock();
    };
  }, []);

  const speakLessonFromChunk = useCallback(
    (topicTitle: string, subject: string, lesson: LessonScript, startChunk = 0) => {
      const fullText = buildFluidLessonSpeech(topicTitle, subject, lesson);
      lessonSpeechRef.current = fullText;
      setAwaitingResume(false);
      setRadioState("speaking");
      setStatusMessage(
        wakeWordEnabled
          ? 'Aula em andamento — diga "Professor" + sua pergunta a qualquer hora para interromper.'
          : "Aula em andamento."
      );

      speechEngine.speak(fullText, {
        rate: settings.speechRate,
        voiceEngine: settings.voiceEngine,
        geminiVoiceName: settings.geminiVoiceName,
        apiKey: settings.apiKey,
        voiceUri: settings.preferredVoiceUri,
        startChunk,
        onChunkChange: (idx, total) => {
          setLessonProgress({ current: idx + 1, total });
        },
        onFallbackToBrowser: (reason) => {
          setStatusMessage(reason);
        },
        onEnd: () => {
          radioAudio.playRogerBeep();
          setRadioState("idle");
          setSavedResumeChunk(null);
          setStatusMessage('Aula concluída! Diga "Professor" para tirar dúvidas ou avance o tópico.');
        },
        onError: (err) => {
          setRadioState("paused");
          setStatusMessage(err);
        },
      });
    },
    [
      settings.apiKey,
      settings.geminiVoiceName,
      settings.preferredVoiceUri,
      settings.speechRate,
      settings.voiceEngine,
      wakeWordEnabled,
    ]
  );

  const submitQuestionToInstructor = useCallback(
    async (questionText: string) => {
      const clean = questionText.trim();
      const topic = currentTopicRef.current;
      if (!clean || !topic) return;

      // Check voice command to resume immediately
      if (
        awaitingResumeRef.current &&
        /^(sim|positivo|qap|pode\s+continuar|continua|continuar|retomar|retoma|segue|beleza)/i.test(
          clean
        )
      ) {
        if (topic.lesson) {
          radioAudio.playRogerBeep();
          speakLessonFromChunk(topic.title, topic.subject, topic.lesson, savedResumeChunkRef.current ?? 0);
          return;
        }
      }

      radioAudio.playRogerBeep();
      setRadioState("processing");
      setInterimTranscript("");
      setStatusMessage(`Respondendo: "${clean}"`);

      const res = await askInstructorDoubt({
        topic,
        question: clean,
        lessonContext: lessonSpeechRef.current.slice(0, 750),
        apiKey: settings.apiKey,
      });

      setLastAnswer({ q: clean, a: res.answer });
      addDoubt({
        id: `doubt-${Date.now()}`,
        topicId: topic.id,
        topicTitle: topic.title,
        subject: topic.subject,
        question: clean,
        answer: res.answer,
        createdAt: new Date().toISOString(),
      });

      setRadioState("speaking");
      setStatusMessage("Respondendo sua dúvida...");
      speechEngine.speak(res.answer, {
        rate: settings.speechRate,
        voiceEngine: settings.voiceEngine,
        geminiVoiceName: settings.geminiVoiceName,
        apiKey: settings.apiKey,
        voiceUri: settings.preferredVoiceUri,
        onFallbackToBrowser: (reason) => setStatusMessage(reason),
        onEnd: () => {
          radioAudio.playRogerBeep();
          setRadioState("paused");
          setAwaitingResume(true);
          setStatusMessage(
            'Ficou claro? Diga "Pode continuar" ou toque em Continuar Aula (ou chame "Professor" novamente).'
          );
        },
        onError: (err) => {
          setRadioState("paused");
          setAwaitingResume(true);
          setStatusMessage(err);
        },
      });
    },
    [
      addDoubt,
      settings.apiKey,
      settings.geminiVoiceName,
      settings.preferredVoiceUri,
      settings.speechRate,
      settings.voiceEngine,
      speakLessonFromChunk,
    ]
  );

  /**
   * Starts simultaneous "Professor" wake-word listening so the user can interrupt
   * the teacher at any millisecond simply by saying "Professor ..."
   */
  const activateWakeWordListener = useCallback(() => {
    if (!sttSupported) return;
    if (speechEngine.isWakeWordActive()) return;

    speechEngine.startWakeWordSession({
      onListeningChange: (active) => {
        setWakeWordRunning(active);
      },
      onWakeWordDetected: () => {
        // Bookmark exact sentence where teacher was interrupted
        if (radioStateRef.current === "speaking") {
          const progress = speechEngine.getProgress();
          if (progress.totalChunks > 0) {
            setSavedResumeChunk(progress.currentChunk);
          }
        }
        radioAudio.playPttOpen();
        setRadioState("listening");
        setInterimTranscript("");
        setStatusMessage('Ouvi "Professor"! Pode falar sua pergunta agora...');
      },
      onInterimQuestion: (partial) => {
        setInterimTranscript(partial);
        if (!partial && radioStateRef.current === "listening") {
          setRadioState("paused");
          setStatusMessage('Pode falar sua dúvida dizendo "Professor" + a pergunta.');
        }
      },
      onQuestionCaptured: (question) => {
        submitQuestionToInstructor(question);
      },
      onResumeCommand: () => {
        const topic = currentTopicRef.current;
        if (topic?.lesson) {
          radioAudio.playRogerBeep();
          speakLessonFromChunk(
            topic.title,
            topic.subject,
            topic.lesson,
            savedResumeChunkRef.current ?? 0
          );
        }
      },
      onError: (msg) => {
        setWakeWordEnabled(false);
        setWakeWordRunning(false);
        setStatusMessage(msg);
      },
      isAwaitingResume: () => awaitingResumeRef.current,
    });
  }, [speakLessonFromChunk, sttSupported, submitQuestionToInstructor]);

  const handleToggleWakeWord = async () => {
    await unlockAudioNow();
    if (wakeWordEnabled && wakeWordRunning) {
      speechEngine.stopWakeWordSession();
      setWakeWordEnabled(false);
      setWakeWordRunning(false);
      setStatusMessage('Escuta automática "Professor" desativada. Use o botão Falar ou o texto.');
    } else {
      setWakeWordEnabled(true);
      activateWakeWordListener();
      setStatusMessage('Escuta "Professor" ativada! Basta dizer "Professor" + sua pergunta.');
    }
  };

  const handleSelectTopic = (id: string) => {
    speechEngine.cancelSpeech();
    setRadioState("idle");
    setSavedResumeChunk(null);
    setAwaitingResume(false);
    setLastAnswer(null);
    setStatusMessage("");
    setSelectedTopicId(id);
  };

  const navigateTopic = (delta: number) => {
    if (!currentTopic || activeList.length <= 1) return;
    const idx = activeList.findIndex((t) => t.id === currentTopic.id);
    const nextIdx = (idx + delta + activeList.length) % activeList.length;
    handleSelectTopic(activeList[nextIdx].id);
  };

  const handlePrimaryPlayPause = async (forceRegenerate = false) => {
    if (!currentTopic) return;
    await unlockAudioNow();

    // If currently speaking -> pause
    if (!forceRegenerate && radioState === "speaking") {
      speechEngine.pauseSpeech();
      setRadioState("paused");
      setStatusMessage("Aula pausada.");
      return;
    }

    // If paused -> resume cleanly
    if (!forceRegenerate && radioState === "paused") {
      if (wakeWordEnabled) activateWakeWordListener();
      if (awaitingResume && currentTopic.lesson) {
        speakLessonFromChunk(
          currentTopic.title,
          currentTopic.subject,
          currentTopic.lesson,
          savedResumeChunk ?? 0
        );
      } else {
        speechEngine.resumeSpeech();
        setRadioState("speaking");
        setStatusMessage(
          wakeWordEnabled
            ? 'Retomando aula — diga "Professor" + sua dúvida quando quiser.'
            : "Retomando aula."
        );
      }
      return;
    }

    // Otherwise start / generate lesson
    speechEngine.cancelSpeech();
    setStatusMessage("");

    let lesson = currentTopic.lesson;
    if (!lesson || forceRegenerate) {
      setIsGeneratingLesson(true);
      setRadioState("processing");
      setStatusMessage("Preparando explicação fluida da aula...");
      lesson = await generateTacticalLesson(currentTopic, settings.apiKey);
      saveTopicLesson(currentTopic.id, lesson);
      setIsGeneratingLesson(false);
    }

    // Turn on simultaneous "Professor" wake-word listening automatically!
    if (wakeWordEnabled && sttSupported) {
      activateWakeWordListener();
    }

    radioAudio.playPttOpen();
    speakLessonFromChunk(currentTopic.title, currentTopic.subject, lesson, 0);
  };

  const handleStopLesson = () => {
    speechEngine.cancelSpeech();
    speechEngine.stopListening();
    setRadioState("idle");
    setSavedResumeChunk(null);
    setAwaitingResume(false);
    setStatusMessage("Aula encerrada.");
  };

  // Manual fallback PTT button
  const handleManualPtt = async () => {
    await unlockAudioNow();

    if (radioState === "listening") {
      speechEngine.stopListening();
      return;
    }

    if (radioState === "speaking") {
      const progress = speechEngine.getProgress();
      if (progress.totalChunks > 0) {
        setSavedResumeChunk(progress.currentChunk);
      }
      speechEngine.cancelSpeech();
    }

    // Pause wake-word briefly while one-shot PTT runs, then restore after
    const hadWake = wakeWordRunning;
    if (hadWake) speechEngine.stopWakeWordSession();

    radioAudio.playPttOpen();
    setInterimTranscript("");
    setStatusMessage("Pode falar sua pergunta agora...");

    const started = speechEngine.startListening({
      onStart: () => setRadioState("listening"),
      onInterim: (txt) => setInterimTranscript(txt),
      onFinal: async (finalText) => {
        await submitQuestionToInstructor(finalText);
        if (hadWake && wakeWordEnabled) activateWakeWordListener();
      },
      onError: (reason) => {
        setRadioState("paused");
        setStatusMessage(reason);
        if (hadWake && wakeWordEnabled) activateWakeWordListener();
      },
      onEnd: () => {
        setRadioState((prev) => (prev === "listening" ? "paused" : prev));
        if (hadWake && wakeWordEnabled) activateWakeWordListener();
      },
    });

    if (!started) {
      setRadioState("paused");
      if (hadWake && wakeWordEnabled) activateWakeWordListener();
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textQuestion.trim()) return;
    await unlockAudioNow();

    if (radioState === "speaking") {
      const progress = speechEngine.getProgress();
      if (progress.totalChunks > 0) {
        setSavedResumeChunk(progress.currentChunk);
      }
      speechEngine.cancelSpeech();
    }
    const q = textQuestion;
    setTextQuestion("");
    await submitQuestionToInstructor(q);
  };

  if (!currentTopic) {
    return (
      <div className="tactical-card p-6 text-center space-y-2">
        <p className="font-tactical text-base uppercase text-tactical-sand">
          Nenhum tópico encontrado neste filtro.
        </p>
        <p className="text-sm text-tactical-muted">
          Limpe os filtros ou importe seu caderno na aba Importar.
        </p>
      </div>
    );
  }

  const lesson = currentTopic.lesson;
  const topicDoubts = doubts.filter((d) => d.topicId === currentTopic.id).slice(0, 5);

  return (
    <div className="space-y-4 min-w-0">
      {/* Clean Simple Topic Bar */}
      <div className="tactical-card-surface p-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => navigateTopic(-1)}
          aria-label="Tópico anterior"
          className="min-h-[44px] min-w-[44px] shrink-0 rounded border border-tactical-border bg-tactical-olive hover:border-tactical-sand text-tactical-text flex items-center justify-center touch-manipulation select-none"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <div className="min-w-0 flex-1">
          <select
            aria-label="Selecionar tópico da aula"
            value={currentTopic.id}
            onChange={(e) => handleSelectTopic(e.target.value)}
            className="w-full min-h-[44px] bg-[#11140F] border border-tactical-border rounded px-3 py-2 text-xs sm:text-sm font-medium text-tactical-text outline-none focus:border-tactical-sand truncate"
          >
            {activeList.map((t, i) => (
              <option key={t.id} value={t.id}>
                {i + 1}/{activeList.length} • {t.subject} — {t.title}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => navigateTopic(1)}
          aria-label="Próximo tópico"
          className="min-h-[44px] min-w-[44px] shrink-0 rounded border border-tactical-border bg-tactical-olive hover:border-tactical-sand text-tactical-text flex items-center justify-center touch-manipulation select-none"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* MAIN GRID: On mobile Radio Panel comes FIRST so user taps Play immediately; on desktop side-by-side */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* PAINEL DE VOZ SIMPLIFICADO (5 cols desktop, top on mobile) */}
        <section className="order-1 lg:order-2 lg:col-span-5 tactical-card p-4 sm:p-5 space-y-3.5 min-w-0 lg:sticky lg:top-20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-tactical text-sm font-bold uppercase tracking-widest text-tactical-sand flex items-center gap-1.5">
              <Radio className="w-4 h-4" />
              Aula por Voz
            </h3>
            <div className="flex items-center gap-2">
              <select
                aria-label="Escolher voz do professor"
                value={
                  settings.voiceEngine === "browser"
                    ? "browser"
                    : `gemini:${settings.geminiVoiceName}`
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === "browser") {
                    updateSettings({ voiceEngine: "browser" });
                  } else {
                    updateSettings({
                      voiceEngine: "gemini",
                      geminiVoiceName: val.replace("gemini:", ""),
                    });
                  }
                }}
                className="min-h-[34px] px-2 py-1 rounded bg-[#11140F] border border-tactical-border focus:border-tactical-sand text-[11px] font-mono text-tactical-sand outline-none"
              >
                <optgroup label="Vozes Gemini IA (Humanizadas)">
                  {GEMINI_VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={`gemini:${v.id}`}>
                      Gemini • {v.name} ({v.gender === "Masculina" ? "M" : "F"})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Alternativa Offline">
                  <option value="browser">Navegador (Offline)</option>
                </optgroup>
              </select>

              {lessonProgress.total > 0 && (
                <span className="text-[11px] font-mono text-tactical-muted">
                  {lessonProgress.current}/{lessonProgress.total}
                </span>
              )}
            </div>
          </div>

          <AudioWaveform state={radioState} wakeLockActive={wakeLockActive} />

          {/* 1-CLICK HERO PLAY / PAUSE BUTTON */}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => handlePrimaryPlayPause(false)}
              disabled={isGeneratingLesson || radioState === "processing"}
              className="flex-1 min-h-[56px] px-4 py-3 rounded-lg bg-tactical-sand hover:bg-tactical-sandLight text-[#11140F] font-tactical font-bold text-sm sm:text-base uppercase tracking-wider flex items-center justify-center gap-2 shadow-sandGlow transition-colors touch-manipulation select-none disabled:opacity-60"
            >
              {radioState === "speaking" ? (
                <>
                  <Pause className="w-5 h-5" />
                  <span>Pausar Aula</span>
                </>
              ) : (
                <>
                  <Play className="w-5 h-5 fill-current" />
                  <span>
                    {isGeneratingLesson
                      ? "Preparando Aula..."
                      : radioState === "paused"
                      ? "Continuar Aula"
                      : "Ouvir Aula"}
                  </span>
                </>
              )}
            </button>

            {radioState !== "idle" && (
              <button
                type="button"
                onClick={handleStopLesson}
                aria-label="Parar aula"
                title="Encerrar aula"
                className="min-h-[56px] min-w-[52px] rounded-lg border border-tactical-border bg-[#11140F] hover:border-tactical-danger text-tactical-muted hover:text-tactical-danger flex items-center justify-center touch-manipulation select-none"
              >
                <Square className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* HANDS-FREE "PROFESSOR" WAKE WORD CARD */}
          <div
            className={`rounded-lg border p-3.5 transition-colors space-y-2 ${
              wakeWordRunning
                ? "border-tactical-radar/70 bg-tactical-radar/10"
                : "border-tactical-border bg-[#161C13]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                    wakeWordRunning ? "bg-tactical-radar animate-pulse" : "bg-tactical-muted"
                  }`}
                />
                <span className="font-tactical text-xs font-bold uppercase tracking-wider text-tactical-text truncate">
                  Interromper dizendo &ldquo;Professor&rdquo;
                </span>
              </div>

              <button
                type="button"
                onClick={handleToggleWakeWord}
                disabled={!sttSupported}
                className={`min-h-[38px] px-3 rounded text-[11px] font-tactical font-bold uppercase border transition-colors touch-manipulation select-none disabled:opacity-40 ${
                  wakeWordRunning
                    ? "border-tactical-radar bg-tactical-radar text-[#11140F]"
                    : "border-tactical-sand/60 bg-tactical-sand/15 text-tactical-sand"
                }`}
              >
                {wakeWordRunning ? "Ativo" : "Ativar"}
              </button>
            </div>

            <p className="text-xs text-tactical-muted leading-snug">
              Basta falar{" "}
              <strong className="text-tactical-sand">&ldquo;Professor, ...&rdquo;</strong> e fazer
              sua pergunta em seguida — ele para na hora para te ouvir.
            </p>

            {radioState === "listening" && (
              <div className="rounded bg-[#11140F] border border-tactical-danger/60 px-3 py-2 text-xs text-tactical-text">
                <span className="text-tactical-danger font-bold uppercase mr-1.5">Ouvindo:</span>
                {interimTranscript || "Pode fazer sua pergunta..."}
              </div>
            )}
          </div>

          {/* Quick Resume Button after answering doubt */}
          {awaitingResume && currentTopic.lesson && (
            <button
              type="button"
              onClick={() =>
                speakLessonFromChunk(
                  currentTopic.title,
                  currentTopic.subject,
                  currentTopic.lesson!,
                  savedResumeChunk ?? 0
                )
              }
              className="w-full min-h-[48px] px-4 rounded-lg border border-tactical-radar bg-tactical-radar/15 hover:bg-tactical-radar/25 text-tactical-radar font-tactical font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 touch-manipulation select-none"
            >
              <CheckCircle2 className="w-4 h-4" />
              Continuar de Onde Paramos
            </button>
          )}

          {/* Simple Secondary Controls: Manual Mic Button + Text Input */}
          <form onSubmit={handleTextSubmit} className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleManualPtt}
              disabled={radioState === "processing"}
              title="Falar dúvida manualmente (PTT)"
              aria-label="Falar dúvida manualmente"
              className={`min-h-[48px] min-w-[48px] px-3 rounded-lg border flex items-center justify-center touch-manipulation select-none transition-colors ${
                radioState === "listening"
                  ? "border-tactical-danger bg-tactical-danger/20 text-tactical-danger"
                  : "border-tactical-sand/60 bg-tactical-surface text-tactical-sand hover:bg-tactical-sand/20"
              }`}
            >
              {radioState === "listening" ? (
                <MicOff className="w-5 h-5" />
              ) : (
                <Mic className="w-5 h-5" />
              )}
            </button>

            <input
              type="text"
              value={textQuestion}
              onChange={(e) => setTextQuestion(e.target.value)}
              placeholder="Ou digite uma pergunta..."
              className="flex-1 min-w-0 min-h-[48px] px-3 rounded-lg bg-[#11140F] border border-tactical-border focus:border-tactical-sand outline-none text-sm text-tactical-text"
            />

            <button
              type="submit"
              disabled={!textQuestion.trim() || radioState === "processing"}
              aria-label="Enviar pergunta"
              className="min-h-[48px] min-w-[48px] rounded-lg bg-tactical-sand text-[#11140F] flex items-center justify-center disabled:opacity-45 touch-manipulation select-none"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>

          {statusMessage && (
            <p className="text-xs text-tactical-sandLight bg-[#11140F] border border-tactical-border/80 rounded px-3 py-2">
              {statusMessage}
            </p>
          )}

          {lastAnswer && (
            <div className="rounded-lg bg-[#171D14] border border-tactical-sand/40 p-3 space-y-1.5">
              <p className="text-xs text-tactical-muted">
                <strong className="text-tactical-sand">Você:</strong> {lastAnswer.q}
              </p>
              <p className="text-sm text-tactical-text leading-relaxed">{lastAnswer.a}</p>
            </div>
          )}

          {topicDoubts.length > 0 && (
            <details className="pt-1 border-t border-tactical-border/70">
              <summary className="text-xs font-tactical uppercase tracking-wider text-tactical-muted cursor-pointer select-none flex items-center gap-1.5 py-1">
                <MessageSquare className="w-3.5 h-3.5" />
                Histórico de Dúvidas ({topicDoubts.length})
              </summary>
              <div className="mt-2 space-y-1.5 max-h-40 overflow-y-auto">
                {topicDoubts.map((d) => (
                  <div
                    key={d.id}
                    className="rounded bg-[#11140F] border border-tactical-border/60 p-2 text-xs space-y-1"
                  >
                    <p className="text-tactical-sand font-medium">P: {d.question}</p>
                    <p className="text-tactical-muted line-clamp-3">R: {d.answer}</p>
                  </div>
                ))}
              </div>
            </details>
          )}
        </section>

        {/* QUADRO TÁTICO (7 cols desktop, below voice panel on mobile) */}
        <section className="order-2 lg:order-1 lg:col-span-7 tactical-card p-4 sm:p-5 space-y-4 min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-tactical-border pb-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-tactical-surface border border-tactical-sand/40 text-[11px] font-tactical font-bold uppercase text-tactical-sand">
                  {currentTopic.subject}
                </span>
                <div className="flex items-center gap-1">
                  {(["critico", "revisao", "dominado"] as ReadinessStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => updateTopicStatus(currentTopic.id, st)}
                      className={`px-2 py-0.5 rounded text-[10px] font-tactical font-bold uppercase border transition-colors touch-manipulation select-none ${
                        currentTopic.status === st
                          ? STATUS_BADGE[st].cls
                          : "border-tactical-border/60 bg-[#11140F] text-tactical-muted"
                      }`}
                    >
                      {st === "dominado" ? "QAP" : st === "revisao" ? "Revisão" : "Crítico"}
                    </button>
                  ))}
                </div>
              </div>
              <h2 className="font-tactical text-lg sm:text-xl font-bold uppercase tracking-wide text-tactical-text leading-snug">
                {currentTopic.title}
              </h2>
            </div>

            {lesson && (
              <button
                type="button"
                onClick={() => handlePrimaryPlayPause(true)}
                disabled={isGeneratingLesson}
                title="Gerar nova explicação com IA"
                className="min-h-[38px] px-2.5 rounded border border-tactical-border bg-[#11140F] hover:border-tactical-sand text-xs font-tactical uppercase text-tactical-muted hover:text-tactical-sand flex items-center gap-1.5 touch-manipulation select-none"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isGeneratingLesson ? "animate-spin" : ""}`} />
                <span>Regerar</span>
              </button>
            )}
          </div>

          {lesson ? (
            <div className="space-y-3.5">
              <div className="rounded bg-[#171D14] border border-tactical-border/80 p-3.5 space-y-1.5">
                <h3 className="font-tactical text-xs font-bold uppercase tracking-widest text-tactical-sand flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4" />
                  Explicação da Aula
                </h3>
                <p className="text-sm text-tactical-text leading-relaxed whitespace-pre-line">
                  {lesson.didacticExplanation}
                </p>
              </div>

              {lesson.bizusAndMnemonics.length > 0 && (
                <div className="rounded bg-tactical-sand/10 border border-tactical-sand/60 p-3.5 space-y-1.5">
                  <h3 className="font-tactical text-xs font-bold uppercase tracking-widest text-tactical-sand flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" />
                    Bizus & Mnemônicos
                  </h3>
                  <ul className="space-y-1.5">
                    {lesson.bizusAndMnemonics.map((b, i) => (
                      <li key={i} className="text-sm text-tactical-sandLight leading-snug flex gap-2">
                        <span className="text-tactical-sand">▸</span>
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded bg-[#171D14] border border-tactical-border/80 p-3.5 space-y-1.5">
                  <h3 className="font-tactical text-xs font-bold uppercase tracking-widest text-tactical-radar flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Exemplos Práticos
                  </h3>
                  <ul className="space-y-1.5 text-sm text-tactical-text/95">
                    {lesson.practicalExamples.map((ex, i) => (
                      <li key={i} className="leading-relaxed">
                        • {ex}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded bg-tactical-danger/10 border border-tactical-danger/50 p-3.5 space-y-1.5">
                  <h3 className="font-tactical text-xs font-bold uppercase tracking-widest text-tactical-danger flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    Pegadinha de Banca
                  </h3>
                  <p className="text-sm text-tactical-text leading-relaxed">
                    {lesson.examTrapAlert}
                  </p>
                </div>
              </div>

              <div className="rounded bg-tactical-surface/60 border border-tactical-sand/50 p-3.5 space-y-1.5">
                <h3 className="font-tactical text-xs font-bold uppercase tracking-widest text-tactical-sand flex items-center gap-1.5">
                  <HelpCircle className="w-4 h-4" />
                  Pergunta de Fixação
                </h3>
                <p className="text-sm font-medium text-tactical-text leading-relaxed">
                  {lesson.retentionQuestion}
                </p>
                {lesson.expectedShortAnswer && (
                  <details className="pt-1">
                    <summary className="text-xs font-tactical uppercase text-tactical-sand cursor-pointer select-none">
                      Ver gabarito
                    </summary>
                    <p className="mt-1.5 text-xs text-tactical-muted bg-[#11140F] p-2.5 rounded border border-tactical-border">
                      {lesson.expectedShortAnswer}
                    </p>
                  </details>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {currentTopic.bizus.length > 0 && (
                <div className="rounded bg-tactical-sand/10 border border-tactical-sand/50 p-3.5 space-y-1.5">
                  <p className="text-xs font-tactical font-bold uppercase tracking-wider text-tactical-sand flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" />
                    Bizus Principais do Tópico
                  </p>
                  {currentTopic.bizus.map((b, i) => (
                    <p key={i} className="text-sm text-tactical-sandLight">
                      ▸ {b}
                    </p>
                  ))}
                </div>
              )}

              <div className="rounded bg-[#171D14] border border-tactical-border/70 p-3.5 text-sm text-tactical-text/95 leading-relaxed whitespace-pre-line">
                {currentTopic.rawText}
              </div>
            </div>
          )}

          {/* Collapsible Original Notes & OCR to keep interface clean */}
          {(lesson || currentTopic.ocrNotes.length > 0) && (
            <details className="pt-2 border-t border-tactical-border/70">
              <summary className="text-xs font-tactical uppercase tracking-wider text-tactical-muted cursor-pointer select-none py-1">
                Ver anotações originais do caderno e prints OCR ({currentTopic.ocrNotes.length})
              </summary>
              <div className="mt-2.5 space-y-2.5">
                {lesson && (
                  <div className="rounded bg-[#11140F] border border-tactical-border/70 p-3 text-xs sm:text-sm text-tactical-text/85 leading-relaxed whitespace-pre-line max-h-60 overflow-y-auto">
                    {currentTopic.rawText}
                  </div>
                )}
                {currentTopic.ocrNotes.map((note, idx) => (
                  <p
                    key={idx}
                    className="text-xs font-mono text-tactical-text/90 bg-[#11140F] p-2.5 rounded border border-tactical-border/60 whitespace-pre-line"
                  >
                    {note}
                  </p>
                ))}
              </div>
            </details>
          )}
        </section>
      </div>
    </div>
  );
}
