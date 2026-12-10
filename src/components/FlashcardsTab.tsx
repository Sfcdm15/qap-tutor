"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Layers,
  Plus,
  RotateCw,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { useQap } from "@/context/QapContext";
import { ALL_SUBJECTS, type Flashcard, type ReadinessStatus, type SubjectName } from "@/types/qap";
import { generateFlashcardsForTopic } from "@/lib/geminiClient";
import { radioAudio } from "@/lib/radioAudio";
import { speechEngine } from "@/lib/speechEngine";

const TYPE_LABEL: Record<Flashcard["type"], string> = {
  pergunta: "PERGUNTA DIRETA",
  certo_errado: "CERTO OU ERRADO",
  prazo_formula_bizu: "PRAZO / FÓRMULA / BIZU",
};

const STATUS_STYLE: Record<ReadinessStatus, { label: string; cls: string }> = {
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

export function FlashcardsTab() {
  const {
    filteredFlashcards,
    flashcards,
    topics,
    subjectFilter,
    setSubjectFilter,
    statusFilter,
    setStatusFilter,
    updateFlashcardStatus,
    addFlashcards,
    deleteFlashcard,
    settings,
    unlockAudioNow,
  } = useQap();

  // Session queue supports re-queuing cards marked "ERREI - CRÍTICO"
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [cursor, setCursor] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [generatingExtra, setGeneratingExtra] = useState(false);
  const [extraStatus, setExtraStatus] = useState("");
  const [manualModalOpen, setManualModalOpen] = useState(false);

  // Manual Card Form
  const [newSubject, setNewSubject] = useState<SubjectName>(
    subjectFilter !== "Todas" ? subjectFilter : "Direito Constitucional"
  );
  const [newType, setNewType] = useState<Flashcard["type"]>("pergunta");
  const [newFront, setNewFront] = useState("");
  const [newBack, setNewBack] = useState("");
  const [newBizu, setNewBizu] = useState("");
  const [newExample, setNewExample] = useState("");

  // Sync queue when filter changes
  const filteredIdSignature = useMemo(
    () => filteredFlashcards.map((c) => c.id).join("|"),
    [filteredFlashcards]
  );

  useEffect(() => {
    setQueueIds(filteredFlashcards.map((c) => c.id));
    setCursor(0);
    setFlipped(false);
  }, [filteredIdSignature]); // eslint-disable-line react-hooks/exhaustive-deps

  const cardMap = useMemo(() => {
    const map = new Map<string, Flashcard>();
    for (const c of flashcards) map.set(c.id, c);
    return map;
  }, [flashcards]);

  const currentCard: Flashcard | null = useMemo(() => {
    if (queueIds.length === 0) return null;
    const id = queueIds[Math.min(cursor, queueIds.length - 1)];
    return cardMap.get(id) || null;
  }, [queueIds, cursor, cardMap]);

  const dominatedPct = useMemo(() => {
    if (filteredFlashcards.length === 0) return 0;
    const dom = filteredFlashcards.filter((c) => c.status === "dominado").length;
    return Math.round((dom / filteredFlashcards.length) * 100);
  }, [filteredFlashcards]);

  const handleFlip = useCallback(() => {
    unlockAudioNow();
    radioAudio.playTacticalClick();
    setFlipped((f) => !f);
  }, [unlockAudioNow]);

  const handleRate = useCallback(
    (rating: ReadinessStatus) => {
      if (!currentCard) return;
      unlockAudioNow();
      speechEngine.cancelSpeech();

      updateFlashcardStatus(currentCard.id, rating);

      if (rating === "dominado") {
        radioAudio.playRogerBeep();
      } else {
        radioAudio.playTacticalClick();
      }

      if (rating === "critico") {
        // Re-queue current card later in the active session
        setQueueIds((prev) => {
          const next = [...prev];
          const insertPos = Math.min(next.length, cursor + 3);
          next.splice(insertPos, 0, currentCard.id);
          return next;
        });
      }

      setFlipped(false);
      setCursor((prev) => {
        const nextTotal = rating === "critico" ? queueIds.length + 1 : queueIds.length;
        return prev + 1 < nextTotal ? prev + 1 : 0;
      });
    },
    [currentCard, cursor, queueIds.length, unlockAudioNow, updateFlashcardStatus]
  );

  const handleSpeakCard = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!currentCard) return;
    await unlockAudioNow();
    radioAudio.playTacticalClick();

    const textToRead = flipped
      ? `Resposta: ${currentCard.back}. Bizu tático: ${currentCard.bizu}. Exemplo: ${currentCard.example}`
      : `${currentCard.subject}. ${currentCard.front}`;

    speechEngine.speak(textToRead, {
      rate: settings.speechRate,
      voiceEngine: settings.voiceEngine,
      geminiVoiceName: settings.geminiVoiceName,
      apiKey: settings.apiKey,
      voiceUri: settings.preferredVoiceUri,
    });
  };

  // Desktop keyboard shortcuts: Space to flip, 1 / 2 / 3 to rate, Arrows to navigate
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (manualModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        handleFlip();
      } else if (flipped && e.key === "1") {
        e.preventDefault();
        handleRate("critico");
      } else if (flipped && e.key === "2") {
        e.preventDefault();
        handleRate("revisao");
      } else if (flipped && e.key === "3") {
        e.preventDefault();
        handleRate("dominado");
      } else if (e.key === "ArrowRight") {
        setFlipped(false);
        setCursor((c) => (queueIds.length > 0 ? (c + 1) % queueIds.length : 0));
      } else if (e.key === "ArrowLeft") {
        setFlipped(false);
        setCursor((c) =>
          queueIds.length > 0 ? (c - 1 + queueIds.length) % queueIds.length : 0
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [flipped, handleFlip, handleRate, manualModalOpen, queueIds.length]);

  const handleGenerateExtraCards = async () => {
    const targetTopics =
      subjectFilter === "Todas"
        ? topics
        : topics.filter((t) => t.subject === subjectFilter);
    const chosenTopic =
      (currentCard && topics.find((t) => t.id === currentCard.topicId)) || targetTopics[0];

    if (!chosenTopic) return;
    setGeneratingExtra(true);
    setExtraStatus(`Gerando flashcards extras sobre "${chosenTopic.title}"...`);

    const res = await generateFlashcardsForTopic(chosenTopic, settings.apiKey, true);
    if (res.cards.length > 0) {
      addFlashcards(res.cards);
      setExtraStatus(
        `${res.cards.length} novos flashcards adicionados (${
          res.usedGemini ? "Gemini 2.5 Flash" : "Gerador Local"
        })!`
      );
    } else {
      setExtraStatus("Não foi possível gerar novos cartões agora.");
    }
    setGeneratingExtra(false);
    window.setTimeout(() => setExtraStatus(""), 4500);
  };

  const handleCreateManualCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFront.trim() || !newBack.trim()) return;
    const linkedTopic = topics.find((t) => t.subject === newSubject) || topics[0];
    const card: Flashcard = {
      id: `fc-manual-${Date.now()}`,
      topicId: linkedTopic?.id || "manual",
      subject: newSubject,
      type: newType,
      front: newFront.trim(),
      back: newBack.trim(),
      bizu: newBizu.trim() || "Revise a palavra-chave central do cartão.",
      example: newExample.trim() || "Aplicação direta em questão objetiva.",
      status: "revisao",
      reviewCount: 0,
      createdAt: new Date().toISOString(),
    };
    addFlashcards([card]);
    setNewFront("");
    setNewBack("");
    setNewBizu("");
    setNewExample("");
    setManualModalOpen(false);
  };

  return (
    <div className="space-y-4 max-w-4xl mx-auto min-w-0">
      {/* Top Session Telemetry Bar */}
      <div className="tactical-card-surface p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-tactical-sand shrink-0" />
            <h2 className="font-tactical text-sm sm:text-base font-bold uppercase tracking-wider text-tactical-sand truncate">
              Baralho Tático — {subjectFilter}
            </h2>
          </div>
          <p className="text-xs sm:text-sm font-mono text-tactical-text mt-1">
            {queueIds.length > 0 ? (
              <>
                Cartão{" "}
                <strong className="text-tactical-sand">
                  {Math.min(cursor + 1, queueIds.length)}
                </strong>{" "}
                de <strong>{queueIds.length}</strong>{" "}
                <span className="text-tactical-border mx-1">|</span>{" "}
                <strong className="text-tactical-radar">{dominatedPct}% Dominados</strong>
              </>
            ) : (
              "Nenhum cartão corresponde aos filtros atuais."
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleGenerateExtraCards}
            disabled={generatingExtra || topics.length === 0}
            className="min-h-[44px] px-3 py-2 rounded border border-tactical-sand/60 bg-tactical-sand/15 hover:bg-tactical-sand/25 text-tactical-sand text-xs font-tactical font-bold uppercase flex items-center gap-1.5 touch-manipulation select-none disabled:opacity-50"
          >
            <Sparkles className={`w-4 h-4 ${generatingExtra ? "animate-spin" : ""}`} />
            <span>{generatingExtra ? "Gerando..." : "+ Cards Extras IA"}</span>
          </button>

          <button
            type="button"
            onClick={() => setManualModalOpen(true)}
            className="min-h-[44px] px-3 py-2 rounded border border-tactical-border bg-tactical-olive hover:border-tactical-sand text-tactical-text text-xs font-tactical font-bold uppercase flex items-center gap-1.5 touch-manipulation select-none"
          >
            <Plus className="w-4 h-4" />
            <span>Card Manual</span>
          </button>
        </div>
      </div>

      {extraStatus && (
        <div className="rounded bg-tactical-olive border border-tactical-sand/50 px-3.5 py-2 text-xs text-tactical-sandLight">
          {extraStatus}
        </div>
      )}

      {/* Simple 1-Click Inline Filters (Subject + Status) */}
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Filtrar matéria dos flashcards"
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value as typeof subjectFilter)}
          className="min-h-[42px] px-3 py-1.5 rounded bg-tactical-olive border border-tactical-border focus:border-tactical-sand text-xs font-medium text-tactical-text outline-none"
        >
          <option value="Todas">Todas as matérias ({flashcards.length})</option>
          {ALL_SUBJECTS.map((subj) => (
            <option key={subj} value={subj}>
              {subj} ({flashcards.filter((c) => c.subject === subj).length})
            </option>
          ))}
        </select>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "todos", label: "Todos" },
              { id: "critico", label: "Crítico" },
              { id: "revisao", label: "Revisar" },
              { id: "dominado", label: "Dominado" },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              className={`min-h-[42px] px-3 rounded text-xs font-tactical font-bold uppercase border transition-colors touch-manipulation select-none ${
                statusFilter === st.id
                  ? "border-tactical-sand bg-tactical-sand/20 text-tactical-sandLight"
                  : "border-tactical-border bg-tactical-olive text-tactical-muted hover:text-tactical-text"
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* Progress Bar */}
      {queueIds.length > 0 && (
        <div className="h-2 w-full rounded-full bg-[#161B13] border border-tactical-border/60 overflow-hidden">
          <div
            className="h-full bg-tactical-sand transition-all duration-300"
            style={{
              width: `${Math.round(((cursor + 1) / Math.max(1, queueIds.length)) * 100)}%`,
            }}
          />
        </div>
      )}

      {/* 3D INTERACTIVE FLASHCARD */}
      {currentCard ? (
        <div className="space-y-4">
          <div
            className="perspective-1200 w-full cursor-pointer select-none touch-manipulation"
            onClick={handleFlip}
            role="button"
            tabIndex={0}
            aria-label="Virar cartão tático"
          >
            <div
              className={`relative w-full min-h-[390px] sm:min-h-[420px] transition-transform duration-500 preserve-3d ${
                flipped ? "rotate-y-180" : ""
              }`}
            >
              {/* FRONT FACE */}
              <div className="absolute inset-0 backface-hidden tactical-card p-5 sm:p-7 flex flex-col justify-between">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-1 rounded bg-tactical-surface border border-tactical-sand/50 text-[11px] font-tactical font-bold uppercase tracking-wider text-tactical-sand">
                      {currentCard.subject}
                    </span>
                    <span className="px-2 py-1 rounded bg-[#11140F] border border-tactical-border text-[10px] font-mono uppercase text-tactical-muted">
                      {TYPE_LABEL[currentCard.type]}
                    </span>
                  </div>
                  <span
                    className={`px-2 py-1 rounded text-[10px] font-tactical font-bold uppercase border ${
                      STATUS_STYLE[currentCard.status].cls
                    }`}
                  >
                    {STATUS_STYLE[currentCard.status].label}
                  </span>
                </div>

                <div className="my-auto py-6 text-center space-y-3">
                  <p className="text-[11px] font-tactical uppercase tracking-widest text-tactical-muted">
                    FRENTE — DESAFIO TÁTICO
                  </p>
                  <p className="text-lg sm:text-2xl font-semibold text-tactical-text leading-relaxed">
                    {currentCard.front}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-tactical-border/70">
                  <button
                    type="button"
                    onClick={handleSpeakCard}
                    className="min-h-[44px] px-3.5 py-2 rounded border border-tactical-sand/60 bg-tactical-sand/15 hover:bg-tactical-sand/25 text-tactical-sand text-xs font-tactical font-bold uppercase flex items-center gap-1.5 touch-manipulation select-none"
                  >
                    <Volume2 className="w-4 h-4" />
                    <span>Ouvir Cartão</span>
                  </button>

                  <span className="text-xs font-tactical uppercase tracking-wider text-tactical-muted flex items-center gap-1.5">
                    <RotateCw className="w-3.5 h-3.5 text-tactical-sand" />
                    Toque ou [Espaço] para virar
                  </span>
                </div>
              </div>

              {/* BACK FACE */}
              <div className="absolute inset-0 backface-hidden rotate-y-180 tactical-card p-5 sm:p-7 flex flex-col justify-between overflow-y-auto">
                <div className="flex items-center justify-between gap-2 border-b border-tactical-border/70 pb-2.5">
                  <span className="text-xs font-tactical font-bold uppercase tracking-widest text-tactical-radar">
                    VERSO — GABARITO & BIZU
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleSpeakCard}
                      className="min-h-[40px] px-3 py-1.5 rounded border border-tactical-sand/60 bg-tactical-sand/15 text-tactical-sand text-xs font-tactical font-bold uppercase flex items-center gap-1.5 touch-manipulation select-none"
                    >
                      <Volume2 className="w-4 h-4" />
                      <span>Ouvir Resposta</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (window.confirm("Remover este flashcard do baralho?")) {
                          deleteFlashcard(currentCard.id);
                          setFlipped(false);
                        }
                      }}
                      title="Excluir flashcard"
                      className="min-h-[40px] min-w-[40px] rounded border border-tactical-border bg-[#11140F] text-tactical-muted hover:text-tactical-danger flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="my-auto py-4 space-y-3.5">
                  <p className="text-sm sm:text-base text-tactical-text leading-relaxed font-medium">
                    {currentCard.back}
                  </p>

                  {/* BIZU Highlight Box in Areia #C8A962 */}
                  <div className="rounded bg-tactical-sand/15 border border-tactical-sand p-3 space-y-1">
                    <p className="text-[11px] font-tactical font-bold uppercase tracking-widest text-tactical-sand">
                      BIZU / MNEMÔNICO
                    </p>
                    <p className="text-xs sm:text-sm text-tactical-sandLight font-semibold leading-snug">
                      {currentCard.bizu}
                    </p>
                  </div>

                  {/* Practical Example */}
                  <div className="rounded bg-[#11140F] border border-tactical-border/70 p-3 space-y-1">
                    <p className="text-[10px] font-tactical font-bold uppercase tracking-widest text-tactical-muted">
                      APLICAÇÃO EM PROVA
                    </p>
                    <p className="text-xs sm:text-sm text-tactical-text/90 leading-snug">
                      {currentCard.example}
                    </p>
                  </div>
                </div>

                <p className="text-[11px] text-center font-mono text-tactical-muted">
                  Avalie abaixo • Desktop: teclas [1] Crítico · [2] Revisar · [3] Dominado
                </p>
              </div>
            </div>
          </div>

          {/* THUMB-ZONE EVALUATION BUTTONS (>= 48px height, select-none, touch-manipulation) */}
          {flipped ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => handleRate("critico")}
                className="min-h-[54px] px-4 py-3 rounded border-2 border-tactical-danger/80 bg-tactical-danger/15 hover:bg-tactical-danger/25 text-tactical-danger font-tactical font-bold text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 touch-manipulation select-none transition-colors"
              >
                <span className="hidden sm:inline font-mono text-xs px-1.5 py-0.5 rounded bg-tactical-danger/20">
                  1
                </span>
                <span>ERREI — CRÍTICO</span>
              </button>

              <button
                type="button"
                onClick={() => handleRate("revisao")}
                className="min-h-[54px] px-4 py-3 rounded border-2 border-tactical-amber/80 bg-tactical-amber/15 hover:bg-tactical-amber/25 text-tactical-amber font-tactical font-bold text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 touch-manipulation select-none transition-colors"
              >
                <span className="hidden sm:inline font-mono text-xs px-1.5 py-0.5 rounded bg-tactical-amber/20">
                  2
                </span>
                <span>REVISAR</span>
              </button>

              <button
                type="button"
                onClick={() => handleRate("dominado")}
                className="min-h-[54px] px-4 py-3 rounded border-2 border-tactical-radar/80 bg-tactical-radar/15 hover:bg-tactical-radar/25 text-tactical-radar font-tactical font-bold text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 touch-manipulation select-none transition-colors"
              >
                <span className="hidden sm:inline font-mono text-xs px-1.5 py-0.5 rounded bg-tactical-radar/20">
                  3
                </span>
                <CheckCircle2 className="w-4 h-4" />
                <span>DOMINADO — QAP</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setFlipped(false);
                  setCursor((c) => (c - 1 + queueIds.length) % queueIds.length);
                }}
                className="min-h-[48px] px-4 rounded border border-tactical-border bg-tactical-olive hover:border-tactical-sand text-tactical-text text-xs font-tactical font-bold uppercase flex items-center gap-1 touch-manipulation select-none"
              >
                <ChevronLeft className="w-4 h-4" />
                Anterior
              </button>

              <button
                type="button"
                onClick={handleFlip}
                className="flex-1 min-h-[48px] px-5 rounded bg-tactical-sand hover:bg-tactical-sandLight text-[#11140F] font-tactical font-bold text-sm uppercase tracking-wider touch-manipulation select-none shadow-sandGlow"
              >
                Virar Cartão (Ver Resposta)
              </button>

              <button
                type="button"
                onClick={() => {
                  setFlipped(false);
                  setCursor((c) => (c + 1) % queueIds.length);
                }}
                className="min-h-[48px] px-4 rounded border border-tactical-border bg-tactical-olive hover:border-tactical-sand text-tactical-text text-xs font-tactical font-bold uppercase flex items-center gap-1 touch-manipulation select-none"
              >
                Próximo
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="tactical-card p-8 text-center space-y-3">
          <p className="font-tactical text-base uppercase text-tactical-sand">
            Nenhum flashcard neste filtro.
          </p>
          <p className="text-sm text-tactical-muted">
            Altere os filtros de matéria/status, importe seu .DOCX ou crie um cartão manual acima.
          </p>
        </div>
      )}

      {/* MANUAL FLASHCARD CREATOR MODAL */}
      {manualModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form
            onSubmit={handleCreateManualCard}
            className="w-full max-w-lg tactical-card p-5 space-y-3.5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-tactical-border pb-2.5">
              <h3 className="font-tactical text-sm font-bold uppercase tracking-wider text-tactical-sand">
                Criar Flashcard Tático Manual
              </h3>
              <button
                type="button"
                onClick={() => setManualModalOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded border border-tactical-border bg-[#11140F] flex items-center justify-center text-tactical-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-tactical uppercase text-tactical-sand mb-1">
                  Matéria
                </label>
                <select
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value as SubjectName)}
                  className="w-full px-3 py-2 rounded bg-[#11140F] border border-tactical-border text-sm text-tactical-text"
                >
                  {ALL_SUBJECTS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-tactical uppercase text-tactical-sand mb-1">
                  Formato
                </label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as Flashcard["type"])}
                  className="w-full px-3 py-2 rounded bg-[#11140F] border border-tactical-border text-sm text-tactical-text"
                >
                  <option value="pergunta">Pergunta Direta</option>
                  <option value="certo_errado">Certo ou Errado</option>
                  <option value="prazo_formula_bizu">Prazo / Fórmula / Bizu</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-tactical uppercase text-tactical-sand mb-1">
                Frente (Pergunta ou Assertiva) *
              </label>
              <textarea
                required
                rows={3}
                value={newFront}
                onChange={(e) => setNewFront(e.target.value)}
                placeholder="Ex.: Qual o prazo máximo do Estado de Defesa?"
                className="w-full px-3 py-2 rounded bg-[#11140F] border border-tactical-border text-sm text-tactical-text outline-none focus:border-tactical-sand"
              />
            </div>

            <div>
              <label className="block text-[11px] font-tactical uppercase text-tactical-sand mb-1">
                Verso (Resposta Completa) *
              </label>
              <textarea
                required
                rows={3}
                value={newBack}
                onChange={(e) => setNewBack(e.target.value)}
                placeholder="Ex.: Até 30 dias, prorrogáveis uma única vez por até 30 dias (máx 60 dias)."
                className="w-full px-3 py-2 rounded bg-[#11140F] border border-tactical-border text-sm text-tactical-text outline-none focus:border-tactical-sand"
              />
            </div>

            <div>
              <label className="block text-[11px] font-tactical uppercase text-tactical-sand mb-1">
                Bizu / Mnemônico
              </label>
              <input
                type="text"
                value={newBizu}
                onChange={(e) => setNewBizu(e.target.value)}
                placeholder="Ex.: DEFESA = DECRETA e RESTRINGE (30+30)"
                className="w-full px-3 py-2 rounded bg-[#11140F] border border-tactical-border text-sm text-tactical-text outline-none focus:border-tactical-sand"
              />
            </div>

            <div>
              <label className="block text-[11px] font-tactical uppercase text-tactical-sand mb-1">
                Exemplo Curto de Aplicação
              </label>
              <input
                type="text"
                value={newExample}
                onChange={(e) => setNewExample(e.target.value)}
                placeholder="Ex.: Se não resolver após 60 dias, converte-se em Estado de Sítio."
                className="w-full px-3 py-2 rounded bg-[#11140F] border border-tactical-border text-sm text-tactical-text outline-none focus:border-tactical-sand"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setManualModalOpen(false)}
                className="min-h-[44px] px-4 rounded border border-tactical-border bg-[#11140F] text-xs font-tactical uppercase text-tactical-muted"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded bg-tactical-sand text-[#11140F] font-tactical font-bold text-xs uppercase tracking-wider"
              >
                Salvar Cartão
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
