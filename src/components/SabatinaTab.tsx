"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Award,
  CheckCircle2,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  Sparkles,
  Target,
  Volume2,
} from "lucide-react";
import { useQap } from "@/context/QapContext";
import type { RadioState, ReadinessStatus, SabatinaTurn } from "@/types/qap";
import { AudioWaveform } from "@/components/AudioWaveform";
import { evaluateSabatinaAnswer, requestSabatinaQuestion } from "@/lib/geminiClient";
import { radioAudio } from "@/lib/radioAudio";
import { speechEngine } from "@/lib/speechEngine";

const VERDICT_META = {
  correto: {
    label: "QAP — RESPOSTA CORRETA",
    cls: "border-tactical-radar bg-tactical-radar/15 text-tactical-radar",
  },
  parcial: {
    label: "PARCIAL — REFORÇAR DETALHES",
    cls: "border-tactical-amber bg-tactical-amber/15 text-tactical-amber",
  },
  incorreto: {
    label: "ALERTA CRÍTICO — REVISAR",
    cls: "border-tactical-danger bg-tactical-danger/15 text-tactical-danger",
  },
};

export function SabatinaTab() {
  const {
    filteredTopics,
    topics,
    sabatinaHistory,
    addSabatinaTurn,
    updateTopicStatus,
    settings,
    unlockAudioNow,
  } = useQap();

  // Prioritize critico -> revisao -> dominado
  const prioritizedTopics = useMemo(() => {
    const base = filteredTopics.length > 0 ? filteredTopics : topics;
    const rank: Record<ReadinessStatus, number> = { critico: 0, revisao: 1, dominado: 2 };
    return [...base].sort((a, b) => rank[a.status] - rank[b.status]);
  }, [filteredTopics, topics]);

  const [questionType, setQuestionType] = useState<"aberta" | "certo_errado">("aberta");
  const [radioState, setRadioState] = useState<RadioState>("idle");
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [activeTurn, setActiveTurn] = useState<SabatinaTurn | null>(null);
  const [studentInput, setStudentInput] = useState("");
  const [interimText, setInterimText] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let mounted = true;
    if (radioState === "speaking") {
      speechEngine.requestWakeLock().then((ok) => {
        if (mounted) setWakeLockActive(ok);
      });
    } else {
      speechEngine.releaseWakeLock().then(() => {
        if (mounted) setWakeLockActive(false);
      });
    }
    return () => {
      mounted = false;
    };
  }, [radioState]);

  useEffect(() => {
    return () => {
      speechEngine.cancelSpeech();
      speechEngine.stopListening();
      speechEngine.releaseWakeLock();
    };
  }, []);

  const pickNextTopic = () => {
    if (prioritizedTopics.length === 0) return null;
    // Rotate among top critical/review topics
    const topPool = prioritizedTopics.slice(0, Math.min(5, prioritizedTopics.length));
    const filteredPool =
      activeTurn && topPool.length > 1
        ? topPool.filter((t) => t.id !== activeTurn.topicId)
        : topPool;
    return filteredPool[Math.floor(Math.random() * filteredPool.length)] || topPool[0];
  };

  const handleDrawQuestion = async () => {
    const topic = pickNextTopic();
    if (!topic) return;

    await unlockAudioNow();
    speechEngine.cancelSpeech();
    setNotice("Examinador formulando questão baseada no seu caderno de erros...");
    setRadioState("processing");
    setStudentInput("");
    setInterimText("");

    const generated = await requestSabatinaQuestion(topic, questionType, settings.apiKey);
    const turn: SabatinaTurn = {
      id: `sab-${Date.now()}`,
      topicId: topic.id,
      topicTitle: topic.title,
      subject: topic.subject,
      questionType: generated.questionType,
      question: generated.question,
      expectedKeyPoints: generated.expectedKeyPoints,
      createdAt: new Date().toISOString(),
    };
    setActiveTurn(turn);
    setNotice("Ouça a pergunta e responda pelo botão PTT ou pelo campo de texto.");

    radioAudio.playPttOpen();
    setRadioState("speaking");
    speechEngine.speak(generated.question, {
      rate: settings.speechRate,
      voiceEngine: settings.voiceEngine,
      geminiVoiceName: settings.geminiVoiceName,
      apiKey: settings.apiKey,
      voiceUri: settings.preferredVoiceUri,
      onEnd: () => {
        radioAudio.playRogerBeep();
        setRadioState("idle");
      },
      onError: () => {
        setRadioState("idle");
      },
    });
  };

  const submitStudentAnswer = async (rawAnswer: string) => {
    const answer = rawAnswer.trim();
    if (!answer || !activeTurn) return;

    const topic = topics.find((t) => t.id === activeTurn.topicId);
    if (!topic) return;

    radioAudio.playRogerBeep();
    setRadioState("processing");
    setInterimText("");
    setNotice("Examinador corrigindo sua resposta e verificando bizus...");

    const evaluation = await evaluateSabatinaAnswer({
      topic,
      question: activeTurn.question,
      expectedKeyPoints: activeTurn.expectedKeyPoints,
      studentAnswer: answer,
      apiKey: settings.apiKey,
    });

    const completed: SabatinaTurn = {
      ...activeTurn,
      studentAnswer: answer,
      verdict: evaluation.verdict,
      correction: evaluation.correction,
      bizuReinforcement: evaluation.bizuReinforcement,
      suggestedStatus: evaluation.suggestedStatus,
    };

    setActiveTurn(completed);
    addSabatinaTurn(completed);
    updateTopicStatus(topic.id, evaluation.suggestedStatus);
    setNotice(
      `Status global do tópico atualizado automaticamente para: ${evaluation.suggestedStatus.toUpperCase()}.`
    );

    const feedbackSpeech = `${evaluation.correction}. Bizu para não esquecer: ${evaluation.bizuReinforcement}`;
    setRadioState("speaking");
    speechEngine.speak(feedbackSpeech, {
      rate: settings.speechRate,
      voiceEngine: settings.voiceEngine,
      geminiVoiceName: settings.geminiVoiceName,
      apiKey: settings.apiKey,
      voiceUri: settings.preferredVoiceUri,
      onEnd: () => {
        radioAudio.playRogerBeep();
        setRadioState("idle");
      },
      onError: () => {
        setRadioState("idle");
      },
    });
  };

  const handlePttAnswer = async () => {
    if (!activeTurn) return;
    await unlockAudioNow();

    if (radioState === "listening") {
      speechEngine.stopListening();
      return;
    }

    speechEngine.cancelSpeech();
    radioAudio.playPttOpen();
    setInterimText("");
    setNotice("Microfone aberto! Dite sua resposta completa...");

    const ok = speechEngine.startListening({
      onStart: () => setRadioState("listening"),
      onInterim: (txt) => setInterimText(txt),
      onFinal: (finalText) => {
        setStudentInput(finalText);
        submitStudentAnswer(finalText);
      },
      onError: (err) => {
        setRadioState("idle");
        setNotice(err);
      },
      onEnd: () => {
        setRadioState((prev) => (prev === "listening" ? "idle" : prev));
      },
    });
    if (!ok) setRadioState("idle");
  };

  const handleTextFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentInput.trim() || !activeTurn) return;
    await unlockAudioNow();
    const ans = studentInput;
    setStudentInput("");
    await submitStudentAnswer(ans);
  };

  return (
    <div className="space-y-4 max-w-5xl mx-auto min-w-0">
      {/* Header Controls */}
      <div className="tactical-card-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-tactical text-base sm:text-lg font-bold uppercase tracking-wider text-tactical-sand flex items-center gap-2">
            <Target className="w-5 h-5" />
            Sabatina Oral — Active Recall
          </h2>
          <p className="text-xs text-tactical-muted mt-0.5">
            O examinador prioriza seus tópicos Críticos e Em Revisão, corrige sua resposta falada e
            atualiza sua prontidão.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded border border-tactical-border bg-[#11140F] p-0.5">
            <button
              type="button"
              onClick={() => setQuestionType("aberta")}
              className={`px-3 py-1.5 rounded text-xs font-tactical font-bold uppercase touch-manipulation select-none ${
                questionType === "aberta"
                  ? "bg-tactical-sand text-[#11140F]"
                  : "text-tactical-muted"
              }`}
            >
              Aberta
            </button>
            <button
              type="button"
              onClick={() => setQuestionType("certo_errado")}
              className={`px-3 py-1.5 rounded text-xs font-tactical font-bold uppercase touch-manipulation select-none ${
                questionType === "certo_errado"
                  ? "bg-tactical-sand text-[#11140F]"
                  : "text-tactical-muted"
              }`}
            >
              Certo / Errado
            </button>
          </div>

          <button
            type="button"
            onClick={handleDrawQuestion}
            disabled={radioState === "processing" || prioritizedTopics.length === 0}
            className="min-h-[46px] px-4 py-2 rounded bg-tactical-sand hover:bg-tactical-sandLight text-[#11140F] font-tactical font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 shadow-sandGlow touch-manipulation select-none disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${radioState === "processing" ? "animate-spin" : ""}`} />
            <span>{activeTurn ? "Próxima Pergunta" : "Iniciar Sabatina"}</span>
          </button>
        </div>
      </div>

      {/* Main Arena Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Examiner Question & Verdict */}
        <section className="lg:col-span-7 tactical-card p-4 sm:p-5 space-y-4 min-w-0">
          {activeTurn ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-tactical-border pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-tactical-surface border border-tactical-sand/50 text-[11px] font-tactical font-bold uppercase text-tactical-sand">
                    {activeTurn.subject}
                  </span>
                  <span className="text-xs font-mono text-tactical-muted">
                    {activeTurn.questionType === "certo_errado" ? "CERTO / ERRADO" : "QUESTÃO ABERTA"}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    unlockAudioNow();
                    setRadioState("speaking");
                    speechEngine.speak(activeTurn.question, {
                      rate: settings.speechRate,
                      voiceEngine: settings.voiceEngine,
                      geminiVoiceName: settings.geminiVoiceName,
                      apiKey: settings.apiKey,
                      voiceUri: settings.preferredVoiceUri,
                      onEnd: () => setRadioState("idle"),
                    });
                  }}
                  className="min-h-[38px] px-2.5 rounded border border-tactical-border bg-[#11140F] text-xs font-tactical uppercase text-tactical-sand flex items-center gap-1"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Repetir
                </button>
              </div>

              <div className="rounded bg-[#171D14] border border-tactical-sand/40 p-4 space-y-2">
                <p className="text-[11px] font-tactical uppercase tracking-widest text-tactical-muted">
                  Banca Examinadora • Tópico: {activeTurn.topicTitle}
                </p>
                <p className="text-base sm:text-lg font-semibold text-tactical-text leading-relaxed">
                  {activeTurn.question}
                </p>
              </div>

              {/* Evaluation Feedback */}
              {activeTurn.verdict && (
                <div className="space-y-3 pt-1">
                  <div
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded border text-xs font-tactical font-bold uppercase tracking-wider ${
                      VERDICT_META[activeTurn.verdict].cls
                    }`}
                  >
                    <Award className="w-4 h-4" />
                    {VERDICT_META[activeTurn.verdict].label}
                  </div>

                  {activeTurn.studentAnswer && (
                    <div className="rounded bg-[#11140F] border border-tactical-border/70 p-3 text-xs text-tactical-muted">
                      <strong className="text-tactical-sand">SUA RESPOSTA:</strong>{" "}
                      {activeTurn.studentAnswer}
                    </div>
                  )}

                  <div className="rounded bg-[#171D14] border border-tactical-border p-3.5 space-y-1.5">
                    <p className="text-[11px] font-tactical font-bold uppercase tracking-wider text-tactical-radar flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      Correção do Examinador
                    </p>
                    <p className="text-sm text-tactical-text leading-relaxed">
                      {activeTurn.correction}
                    </p>
                  </div>

                  {activeTurn.bizuReinforcement && (
                    <div className="rounded bg-tactical-sand/15 border border-tactical-sand p-3.5 space-y-1">
                      <p className="text-[11px] font-tactical font-bold uppercase tracking-wider text-tactical-sand flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4" />
                        Reforço do Bizu
                      </p>
                      <p className="text-sm font-medium text-tactical-sandLight">
                        {activeTurn.bizuReinforcement}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="py-10 text-center space-y-3">
              <Target className="w-10 h-10 text-tactical-sand mx-auto opacity-80" />
              <h3 className="font-tactical text-base uppercase text-tactical-sand">
                Pronto para a Sabatina Oral?
              </h3>
              <p className="text-sm text-tactical-muted max-w-md mx-auto">
                Clique em <strong>Iniciar Sabatina</strong> para receber uma pergunta falada sobre
                seus tópicos críticos e treinar recuperação ativa (Active Recall).
              </p>
            </div>
          )}
        </section>

        {/* Right: Radio PTT Answer Panel */}
        <section className="lg:col-span-5 tactical-card p-4 sm:p-5 space-y-4 min-w-0">
          <AudioWaveform state={radioState} wakeLockActive={wakeLockActive} />

          <button
            type="button"
            onClick={handlePttAnswer}
            disabled={!activeTurn || radioState === "processing"}
            className={`w-full min-h-[76px] px-4 py-4 rounded-lg border-2 font-tactical font-bold uppercase tracking-wider flex flex-col items-center justify-center gap-1 transition-all touch-manipulation select-none disabled:opacity-45 ${
              radioState === "listening"
                ? "border-tactical-danger bg-tactical-danger/20 text-tactical-danger animate-pulse"
                : "border-tactical-sand bg-gradient-to-b from-tactical-surface to-tactical-olive text-tactical-sand"
            }`}
          >
            <div className="flex items-center gap-2 text-sm sm:text-base">
              {radioState === "listening" ? (
                <MicOff className="w-6 h-6" />
              ) : (
                <Mic className="w-6 h-6" />
              )}
              <span>
                {radioState === "listening"
                  ? "GRAVANDO RESPOSTA (TOQUE P/ ENVIAR)"
                  : "BOTÃO PTT — RESPONDER POR VOZ"}
              </span>
            </div>
            <span className="text-[11px] font-sans font-normal text-tactical-muted normal-case">
              {radioState === "listening"
                ? interimText || "Fale sua resposta com clareza..."
                : "Fale a resposta + justificativa como na prova oral"}
            </span>
          </button>

          {/* Discreet Text Answer Alternative */}
          <form onSubmit={handleTextFormSubmit} className="space-y-1.5">
            <label
              htmlFor="sabatina-text-answer"
              className="block text-[11px] font-tactical uppercase tracking-wider text-tactical-muted"
            >
              Responder por Texto (Ambiente barulhento / Fallback)
            </label>
            <div className="flex gap-2">
              <input
                id="sabatina-text-answer"
                type="text"
                disabled={!activeTurn || radioState === "processing"}
                value={studentInput}
                onChange={(e) => setStudentInput(e.target.value)}
                placeholder="Digite sua resposta e justificativa..."
                className="flex-1 min-w-0 min-h-[46px] px-3 rounded bg-[#11140F] border border-tactical-border focus:border-tactical-sand outline-none text-sm text-tactical-text disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!activeTurn || !studentInput.trim() || radioState === "processing"}
                className="min-h-[46px] min-w-[48px] px-3 rounded bg-tactical-sand text-[#11140F] flex items-center justify-center disabled:opacity-50 touch-manipulation select-none"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>

          {notice && (
            <p className="rounded bg-[#11140F] border border-tactical-border px-3 py-2 text-xs text-tactical-sandLight">
              {notice}
            </p>
          )}

          {/* Recent Sabatina History */}
          {sabatinaHistory.length > 0 && (
            <div className="pt-2 border-t border-tactical-border space-y-2">
              <p className="text-[11px] font-tactical uppercase tracking-wider text-tactical-muted">
                Últimas Sabatinas ({sabatinaHistory.length})
              </p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {sabatinaHistory.slice(0, 6).map((item) => (
                  <div
                    key={item.id}
                    className="rounded bg-[#11140F] border border-tactical-border/60 p-2.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-tactical uppercase text-tactical-sand truncate">
                        {item.subject}
                      </span>
                      {item.verdict && (
                        <span
                          className={`text-[10px] font-mono uppercase ${
                            item.verdict === "correto"
                              ? "text-tactical-radar"
                              : item.verdict === "parcial"
                              ? "text-tactical-amber"
                              : "text-tactical-danger"
                          }`}
                        >
                          {item.verdict}
                        </span>
                      )}
                    </div>
                    <p className="text-tactical-muted line-clamp-2">{item.question}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
