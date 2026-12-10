"use client";

import React, { useRef, useState } from "react";
import {
  CheckCircle2,
  FileText,
  Layers,
  RefreshCw,
  Sparkles,
  Upload,
} from "lucide-react";
import { useQap } from "@/context/QapContext";
import { ALL_SUBJECTS, type ContentBlock, type SubjectName } from "@/types/qap";
import {
  buildNotebookTopicsFromBlocks,
  parseDocxSequentially,
  parseManualTextToBlocks,
} from "@/lib/docxParser";
import { generateFlashcardsForTopic, runStrictImageOcr } from "@/lib/geminiClient";
import { radioAudio } from "@/lib/radioAudio";

interface SubjectProgress {
  subject: SubjectName;
  doneTopics: number;
  totalTopics: number;
  cardsCreated: number;
}

export function ImportadorTab() {
  const { addTopics, addFlashcards, setActiveTab, settings, unlockAudioNow } = useQap();

  const [mode, setMode] = useState<"docx" | "paste">("docx");
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [manualText, setManualText] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [stageLabel, setStageLabel] = useState("");
  const [ocrProgress, setOcrProgress] = useState({ current: 0, total: 0 });
  const [subjectProgress, setSubjectProgress] = useState<SubjectProgress[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [summary, setSummary] = useState<{
    topicsCount: number;
    ocrCount: number;
    cardsCount: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const pushLog = (msg: string) => {
    setLogs((prev) => [...prev.slice(-18), `[${new Date().toLocaleTimeString("pt-BR")}] ${msg}`]);
  };

  const runChunkedFlashcardPipeline = async (
    newTopics: ReturnType<typeof buildNotebookTopicsFromBlocks>,
    ocrTotal: number
  ) => {
    setStageLabel("Gerando Flashcards 100% em lotes por matéria (sem omitir subtópicos)...");
    pushLog(`Iniciando gerador em lotes para ${newTopics.length} blocos/tópicos...`);

    // Initialize progress per subject present
    const subjectTotals = new Map<SubjectName, SubjectProgress>();
    for (const subj of ALL_SUBJECTS) {
      const count = newTopics.filter((t) => t.subject === subj).length;
      if (count > 0) {
        subjectTotals.set(subj, {
          subject: subj,
          doneTopics: 0,
          totalTopics: count,
          cardsCreated: 0,
        });
      }
    }
    setSubjectProgress(Array.from(subjectTotals.values()));

    let totalCardsCreated = 0;

    for (let i = 0; i < newTopics.length; i++) {
      const topic = newTopics[i];
      setStageLabel(
        `Gerando flashcards (${i + 1}/${newTopics.length}): ${topic.subject} — ${topic.title.slice(
          0,
          44
        )}`
      );

      const res = await generateFlashcardsForTopic(topic, settings.apiKey, false);
      if (res.cards.length > 0) {
        addFlashcards(res.cards);
        totalCardsCreated += res.cards.length;
      }

      const entry = subjectTotals.get(topic.subject);
      if (entry) {
        entry.doneTopics += 1;
        entry.cardsCreated += res.cards.length;
        setSubjectProgress(Array.from(subjectTotals.values()));
      }
    }

    radioAudio.playRogerBeep();
    setStageLabel("Missão cumprida! Caderno unificado e 100% coberto em flashcards.");
    pushLog(
      `CONCLUÍDO: ${newTopics.length} tópicos classificados, ${ocrTotal} imagens OCR e ${totalCardsCreated} flashcards gerados.`
    );
    setSummary({
      topicsCount: newTopics.length,
      ocrCount: ocrTotal,
      cardsCount: totalCardsCreated,
    });
  };

  const handleDocxFile = async (file: File) => {
    await unlockAudioNow();
    setIsProcessing(true);
    setSummary(null);
    setLogs([]);
    setSubjectProgress([]);
    setOcrProgress({ current: 0, total: 0 });

    try {
      setStageLabel(`Lendo XML interno de "${file.name}" mantendo ordem sequencial...`);
      pushLog(`Abrindo arquivo .DOCX: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`);

      const buffer = await file.arrayBuffer();
      const parsed = await parseDocxSequentially(buffer);
      pushLog(
        `Extração sequencial concluída: ${parsed.totalParagraphs} parágrafos, ${parsed.totalTables} tabelas e ${parsed.totalImages} imagens embutidas.`
      );

      const unifiedBlocks: ContentBlock[] = [];
      let ocrIndex = 0;
      setOcrProgress({ current: 0, total: parsed.totalImages });

      for (const el of parsed.elements) {
        if (el.type === "paragraph" || el.type === "table") {
          if (el.text?.trim()) {
            unifiedBlocks.push({
              id: `blk-${el.order}-${Date.now()}`,
              order: el.order,
              type: el.type,
              text: el.text.trim(),
            });
          }
        } else if (el.type === "image" && el.imageBase64) {
          ocrIndex += 1;
          setOcrProgress({ current: ocrIndex, total: parsed.totalImages });
          setStageLabel(
            `OCR Estrito via Gemini 2.5 Flash — Imagem ${ocrIndex} de ${parsed.totalImages} (${el.imageName})...`
          );
          pushLog(`Enviando imagem ${ocrIndex}/${parsed.totalImages} (${el.imageName}) para OCR estrito...`);

          const ocr = await runStrictImageOcr({
            imageBase64: el.imageBase64,
            mimeType: el.mimeType || "image/png",
            imageName: el.imageName || `img_${ocrIndex}`,
            apiKey: settings.apiKey,
          });

          if (ocr.text.trim()) {
            unifiedBlocks.push({
              id: `ocr-${el.order}-${Date.now()}`,
              order: el.order,
              type: "image_ocr",
              text: ocr.text.trim(),
              imageLabel: el.imageName,
            });
          }
        }
      }

      setStageLabel("Classificando automaticamente nas 6 matérias do edital...");
      const newTopics = buildNotebookTopicsFromBlocks(unifiedBlocks);
      if (newTopics.length === 0) {
        throw new Error("Nenhum conteúdo legível foi encontrado neste arquivo .docx.");
      }

      addTopics(newTopics, replaceExisting);
      pushLog(`${newTopics.length} tópicos unificados e salvos no LocalStorage.`);

      await runChunkedFlashcardPipeline(newTopics, parsed.totalImages);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao processar arquivo .DOCX.";
      pushLog(`ERRO: ${msg}`);
      setStageLabel(`Falha: ${msg}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualText.trim()) return;
    await unlockAudioNow();
    setIsProcessing(true);
    setSummary(null);
    setLogs([]);
    setSubjectProgress([]);

    try {
      pushLog("Processando texto colado manualmente...");
      const blocks = parseManualTextToBlocks(manualText);
      const newTopics = buildNotebookTopicsFromBlocks(blocks);
      if (newTopics.length === 0) {
        throw new Error("Cole pelo menos um parágrafo de estudo válido.");
      }

      addTopics(newTopics, replaceExisting);
      pushLog(`${newTopics.length} tópicos classificados automaticamente por matéria.`);
      await runChunkedFlashcardPipeline(newTopics, 0);
      setManualText("");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao processar texto manual.";
      pushLog(`ERRO: ${msg}`);
      setStageLabel(msg);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-4 max-w-4xl mx-auto min-w-0">
      {/* Header */}
      <div className="tactical-card-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-tactical text-base sm:text-lg font-bold uppercase tracking-wider text-tactical-sand flex items-center gap-2">
            <Upload className="w-5 h-5" />
            Importador Inteligente (.DOCX + OCR Estrito)
          </h2>
          <p className="text-xs text-tactical-muted mt-0.5">
            Lê o XML interno do .docx preservando ordem exata de parágrafos, tabelas e prints,
            executa OCR estrito via Gemini 2.5 Flash e gera flashcards cobrindo 100% do caderno.
          </p>
        </div>

        <div className="flex rounded border border-tactical-border bg-[#11140F] p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setMode("docx")}
            className={`px-3 py-1.5 rounded text-xs font-tactical font-bold uppercase touch-manipulation select-none ${
              mode === "docx" ? "bg-tactical-sand text-[#11140F]" : "text-tactical-muted"
            }`}
          >
            Arquivo .DOCX
          </button>
          <button
            type="button"
            onClick={() => setMode("paste")}
            className={`px-3 py-1.5 rounded text-xs font-tactical font-bold uppercase touch-manipulation select-none ${
              mode === "paste" ? "bg-tactical-sand text-[#11140F]" : "text-tactical-muted"
            }`}
          >
            Colar Texto
          </button>
        </div>
      </div>

      {/* Mode Toggle Option: Append vs Replace */}
      <div className="tactical-card p-4 space-y-4">
        <label className="flex items-center gap-2.5 text-xs text-tactical-text cursor-pointer select-none">
          <input
            type="checkbox"
            checked={replaceExisting}
            onChange={(e) => setReplaceExisting(e.target.checked)}
            className="h-4 w-4 accent-tactical-sand rounded"
          />
          <span>
            Substituir os tópicos atuais pelo novo caderno (desmarque para{" "}
            <strong className="text-tactical-sand">somar</strong> ao caderno existente)
          </span>
        </label>

        {mode === "docx" ? (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f && f.name.toLowerCase().endsWith(".docx") && !isProcessing) {
                handleDocxFile(f);
              }
            }}
            className="rounded-lg border-2 border-dashed border-tactical-sand/60 bg-[#151A12] p-6 sm:p-10 text-center space-y-4"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleDocxFile(f);
                e.target.value = "";
              }}
            />
            <div className="h-14 w-14 mx-auto rounded-full bg-tactical-surface border border-tactical-sand/60 flex items-center justify-center text-tactical-sand">
              <FileText className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <p className="font-tactical text-sm sm:text-base font-bold uppercase text-tactical-text">
                Arraste seu Caderno (.DOCX) ou toque para selecionar
              </p>
              <p className="text-xs text-tactical-muted max-w-md mx-auto">
                Compatível com PC, Android e iPhone. Prints, tabelas e anotações manuscritas serão
                extraídos com OCR estrito sem descrever elementos visuais.
              </p>
            </div>

            <button
              type="button"
              disabled={isProcessing}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[50px] px-6 py-3 rounded bg-tactical-sand hover:bg-tactical-sandLight text-[#11140F] font-tactical font-bold text-sm uppercase tracking-wider inline-flex items-center gap-2 shadow-sandGlow touch-manipulation select-none disabled:opacity-50"
            >
              {isProcessing ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              <span>{isProcessing ? "Processando Caderno..." : "Selecionar Arquivo .DOCX"}</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleManualSubmit} className="space-y-3">
            <label className="block text-xs font-tactical uppercase tracking-wider text-tactical-sand">
              Cole aqui anotações, artigos de lei, resumos ou tabelas:
            </label>
            <textarea
              rows={8}
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder="Cole seu caderno aqui... O sistema classificará automaticamente entre Direito Constitucional, História de Pernambuco, Direitos Humanos, Legislação Especial, Informática e Outros."
              className="w-full p-3.5 rounded bg-[#11140F] border border-tactical-border focus:border-tactical-sand outline-none text-sm text-tactical-text leading-relaxed"
            />
            <button
              type="submit"
              disabled={isProcessing || !manualText.trim()}
              className="min-h-[48px] px-5 py-2.5 rounded bg-tactical-sand hover:bg-tactical-sandLight text-[#11140F] font-tactical font-bold text-xs sm:text-sm uppercase tracking-wider inline-flex items-center gap-2 touch-manipulation select-none disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              <span>Classificar & Gerar Flashcards 100%</span>
            </button>
          </form>
        )}

        {/* LIVE TELEMETRY & PER-SUBJECT PROGRESS BARS */}
        {(isProcessing || subjectProgress.length > 0 || logs.length > 0) && (
          <div className="space-y-3 pt-3 border-t border-tactical-border">
            {stageLabel && (
              <div className="rounded bg-[#11140F] border border-tactical-sand/50 px-3.5 py-2.5 text-xs font-mono text-tactical-sand flex items-center gap-2">
                {isProcessing ? (
                  <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-tactical-radar shrink-0" />
                )}
                <span className="min-w-0 break-words">{stageLabel}</span>
              </div>
            )}

            {/* OCR Images Progress */}
            {ocrProgress.total > 0 && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-mono text-tactical-muted">
                  <span>OCR Estrito de Imagens Embutidas</span>
                  <span className="text-tactical-sand">
                    {ocrProgress.current}/{ocrProgress.total}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#11140F] border border-tactical-border overflow-hidden">
                  <div
                    className="h-full bg-tactical-sand transition-all duration-300"
                    style={{
                      width: `${Math.round((ocrProgress.current / ocrProgress.total) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Per-Subject Chunked Flashcard Generation Progress */}
            {subjectProgress.length > 0 && (
              <div className="rounded bg-[#161C13] border border-tactical-border p-3.5 space-y-2.5">
                <p className="text-xs font-tactical font-bold uppercase tracking-wider text-tactical-sand flex items-center gap-1.5">
                  <Layers className="w-4 h-4" />
                  Progresso de Geração 100% por Matéria
                </p>
                <div className="space-y-2">
                  {subjectProgress.map((sp) => {
                    const pct = Math.round((sp.doneTopics / Math.max(1, sp.totalTopics)) * 100);
                    return (
                      <div key={sp.subject} className="space-y-1">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="font-medium text-tactical-text truncate">
                            {sp.subject}
                          </span>
                          <span className="font-mono text-[11px] text-tactical-muted shrink-0">
                            {sp.doneTopics}/{sp.totalTopics} blocos •{" "}
                            <strong className="text-tactical-radar">
                              {sp.cardsCreated} cards
                            </strong>
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#11140F] border border-tactical-border/70 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-tactical-sand to-tactical-radar transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Summary CTA */}
            {summary && (
              <div className="rounded bg-tactical-radar/10 border border-tactical-radar/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs sm:text-sm text-tactical-text">
                  <strong className="text-tactical-radar">Operação Concluída!</strong>{" "}
                  {summary.topicsCount} tópicos, {summary.ocrCount} OCRs e{" "}
                  <strong>{summary.cardsCount} flashcards</strong> prontos.
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab("instrucao")}
                    className="min-h-[42px] px-3.5 rounded bg-tactical-sand text-[#11140F] font-tactical font-bold text-xs uppercase touch-manipulation select-none"
                  >
                    Ir para Aula por Voz
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("flashcards")}
                    className="min-h-[42px] px-3.5 rounded border border-tactical-radar text-tactical-radar font-tactical font-bold text-xs uppercase touch-manipulation select-none"
                  >
                    Abrir Flashcards
                  </button>
                </div>
              </div>
            )}

            {/* Telemetry Log */}
            {logs.length > 0 && (
              <div className="rounded bg-[#0E110C] border border-tactical-border/60 p-2.5 max-h-36 overflow-y-auto font-mono text-[11px] text-tactical-muted space-y-0.5">
                {logs.map((line, i) => (
                  <p key={i} className="break-words">
                    {line}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
