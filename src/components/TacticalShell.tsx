"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Download,
  Key,
  Layers,
  Mic,
  RotateCcw,
  Shield,
  Target,
  Upload,
  X,
} from "lucide-react";
import { useQap, type StatusFilter, type SubjectFilter } from "@/context/QapContext";
import { ALL_SUBJECTS, type NavTab } from "@/types/qap";
import { PomodoroBar } from "@/components/PomodoroBar";
import { InstallAppModal, usePwaInstall } from "@/components/InstallAppModal";
import { SyncModal } from "@/components/SyncModal";
import { createBackupJson, parseBackupJson, triggerBackupDownload } from "@/lib/storage";
import { getBrazilianVoices, speechEngine } from "@/lib/speechEngine";
import { GEMINI_VOICE_OPTIONS } from "@/lib/geminiVoices";

const NAV_ITEMS: Array<{
  id: NavTab;
  fullLabel: string;
  shortLabel: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "instrucao",
    fullLabel: "Sala de Instrução",
    shortLabel: "Instrução",
    subtitle: "Aula por Voz + PTT",
    icon: Mic,
  },
  {
    id: "flashcards",
    fullLabel: "Flashcards Táticos",
    shortLabel: "Cards",
    subtitle: "Revisão 100% 3D",
    icon: Layers,
  },
  {
    id: "sabatina",
    fullLabel: "Sabatina Oral",
    shortLabel: "Sabatina",
    subtitle: "Active Recall",
    icon: Target,
  },
  {
    id: "importar",
    fullLabel: "Importar Caderno",
    shortLabel: "Importar",
    subtitle: ".DOCX + OCR Estrito",
    icon: Upload,
  },
];

const STATUS_OPTIONS: Array<{
  id: StatusFilter;
  label: string;
  dot: string;
}> = [
  { id: "todos", label: "Todos", dot: "bg-tactical-text" },
  { id: "critico", label: "Crítico", dot: "bg-tactical-danger" },
  { id: "revisao", label: "Em Revisão", dot: "bg-tactical-amber" },
  { id: "dominado", label: "Dominado", dot: "bg-tactical-radar" },
];

export function TacticalShell({ children }: { children: React.ReactNode }) {
  const {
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
    pomodoroStats,
    readinessSummary,
    restoreBackup,
    resetToSeedData,
    settings,
    updateSettings,
    unlockAudioNow,
  } = useQap();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string>("");
  const [testingVoice, setTestingVoice] = useState<string | null>(null);
  const [voiceTestMsg, setVoiceTestMsg] = useState<string>("");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const { canNativeInstall, isInstalled, platform, triggerNativeInstall } = usePwaInstall();

  const handleInstallClick = async () => {
    if (canNativeInstall) {
      const result = await triggerNativeInstall();
      if (result === "unavailable") {
        setInstallOpen(true);
      }
      return;
    }
    setInstallOpen(true);
  };

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const refreshVoices = () => setVoices(getBrazilianVoices());
    refreshVoices();
    window.speechSynthesis.addEventListener?.("voiceschanged", refreshVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", refreshVoices);
    };
  }, []);

  const activeFiltersCount =
    (subjectFilter !== "Todas" ? 1 : 0) + (statusFilter !== "todos" ? 1 : 0);

  const handleExportBackup = () => {
    const json = createBackupJson({
      topics,
      flashcards,
      doubts,
      sabatinaHistory,
      pomodoroStats,
    });
    triggerBackupDownload(json);
    setBackupNotice("Backup .json exportado! Envie para seu celular ou PC para sincronizar.");
    window.setTimeout(() => setBackupNotice(""), 4500);
  };

  const handleImportBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseBackupJson(text);
      restoreBackup(parsed);
      setBackupNotice(
        `Backup restaurado: ${parsed.topics.length} tópicos e ${parsed.flashcards.length} flashcards.`
      );
    } catch (err) {
      setBackupNotice(
        err instanceof Error ? err.message : "Erro ao importar arquivo de backup .json."
      );
    } finally {
      e.target.value = "";
      window.setTimeout(() => setBackupNotice(""), 5000);
    }
  };

  const renderFiltersAndBackup = (compact = false) => (
    <div className="space-y-4">
      {/* Readiness HUD Meter */}
      <div className="rounded border border-tactical-border bg-tactical-olive p-3">
        <div className="flex items-center justify-between text-xs font-tactical uppercase tracking-wider mb-1.5">
          <span className="text-tactical-muted flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-tactical-sand" />
            Nível de Prontidão
          </span>
          <span className="font-mono font-bold text-tactical-sand">
            {readinessSummary.readinessPct}%
          </span>
        </div>
        <div className="h-2 w-full rounded-full bg-[#11140F] overflow-hidden border border-tactical-border/60">
          <div
            className="h-full bg-gradient-to-r from-tactical-sandDark via-tactical-sand to-tactical-radar transition-all duration-500"
            style={{ width: `${readinessSummary.readinessPct}%` }}
          />
        </div>
        <div className="grid grid-cols-3 gap-1.5 mt-2.5 text-center text-[11px] font-mono">
          <div className="rounded bg-[#11140F] py-1 border border-tactical-danger/30">
            <span className="block text-tactical-danger font-bold">
              {readinessSummary.criticoTopics}
            </span>
            <span className="text-[9px] text-tactical-muted uppercase">Crítico</span>
          </div>
          <div className="rounded bg-[#11140F] py-1 border border-tactical-amber/30">
            <span className="block text-tactical-amber font-bold">
              {readinessSummary.revisaoTopics}
            </span>
            <span className="text-[9px] text-tactical-muted uppercase">Revisão</span>
          </div>
          <div className="rounded bg-[#11140F] py-1 border border-tactical-radar/30">
            <span className="block text-tactical-radar font-bold">
              {readinessSummary.dominadoTopics}
            </span>
            <span className="text-[9px] text-tactical-muted uppercase">QAP</span>
          </div>
        </div>
      </div>

      {/* Subject Filters */}
      <div>
        <p className="text-[11px] font-tactical font-bold uppercase tracking-widest text-tactical-sand mb-2 flex items-center gap-1.5">
          <BookOpen className="w-3.5 h-3.5" />
          Matérias do Caderno
        </p>
        <div className="space-y-1">
          {(["Todas", ...ALL_SUBJECTS] as SubjectFilter[]).map((subj) => {
            const count =
              subj === "Todas"
                ? topics.length
                : topics.filter((t) => t.subject === subj).length;
            const active = subjectFilter === subj;
            return (
              <button
                key={subj}
                type="button"
                onClick={() => {
                  setSubjectFilter(subj);
                  if (compact) setMobileDrawerOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded text-xs text-left transition-colors touch-manipulation select-none ${
                  active
                    ? "bg-tactical-sand/20 border border-tactical-sand text-tactical-sandLight font-semibold"
                    : "bg-tactical-olive/70 border border-transparent hover:border-tactical-border text-tactical-text"
                }`}
              >
                <span className="truncate">{subj}</span>
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#11140F] text-tactical-muted shrink-0">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Status Filters */}
      <div>
        <p className="text-[11px] font-tactical font-bold uppercase tracking-widest text-tactical-sand mb-2">
          Status de Prontidão
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          {STATUS_OPTIONS.map((opt) => {
            const active = statusFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setStatusFilter(opt.id);
                  if (compact) setMobileDrawerOpen(false);
                }}
                className={`flex items-center gap-2 px-2.5 py-2 rounded text-xs border transition-colors touch-manipulation select-none ${
                  active
                    ? "border-tactical-sand bg-tactical-sand/20 text-tactical-sandLight font-semibold"
                    : "border-tactical-border/70 bg-tactical-olive text-tactical-text hover:border-tactical-sand/50"
                }`}
              >
                <span className={`h-2 w-2 rounded-full shrink-0 ${opt.dot}`} />
                <span className="truncate">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Backup Sync Section */}
      <div className="pt-2 border-t border-tactical-border/70 space-y-2">
        <p className="text-[11px] font-tactical font-bold uppercase tracking-widest text-tactical-muted">
          Sincronização Desktop / Celular
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleExportBackup}
            className="min-h-[42px] px-2.5 py-2 rounded border border-tactical-border bg-tactical-olive hover:border-tactical-sand text-tactical-text hover:text-tactical-sand text-xs font-tactical font-semibold uppercase flex items-center justify-center gap-1.5 transition-colors touch-manipulation select-none"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Exportar</span>
          </button>
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="min-h-[42px] px-2.5 py-2 rounded border border-tactical-border bg-tactical-olive hover:border-tactical-sand text-tactical-text hover:text-tactical-sand text-xs font-tactical font-semibold uppercase flex items-center justify-center gap-1.5 transition-colors touch-manipulation select-none"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span>Importar</span>
          </button>
        </div>
        {backupNotice && (
          <p className="text-[11px] text-tactical-radar bg-[#11140F] border border-tactical-radar/40 rounded px-2.5 py-1.5">
            {backupNotice}
          </p>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex w-full max-w-[100vw] overflow-x-hidden">
      {/* Hidden Backup File Input */}
      <input
        ref={backupInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportBackupFile}
      />

      {/* DESKTOP FIXED SIDEBAR (>= 1024px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-72 lg:shrink-0 lg:fixed lg:inset-y-0 lg:left-0 bg-tactical-surface border-r border-tactical-border z-40">
        {/* Brand Header */}
        <div className="p-4 border-b border-tactical-border bg-[#24301E]">
          <div className="flex items-center gap-3">
            <img
              src="/icons/logo.png"
              alt="Emblema QAP Tutor"
              className="h-14 w-14 shrink-0 rounded-full object-cover border-2 border-tactical-sand/70 shadow-sandGlow bg-[#11140F]"
            />
            <div className="min-w-0">
              <h1 className="font-tactical text-lg font-bold tracking-wider uppercase text-tactical-sand leading-none">
                QAP TUTOR
              </h1>
              <p className="text-[11px] font-mono text-tactical-muted uppercase tracking-wider mt-1">
                Instrução Tática
              </p>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="p-3 border-b border-tactical-border space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  unlockAudioNow();
                  setActiveTab(item.id);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded text-left transition-all touch-manipulation select-none ${
                  active
                    ? "bg-tactical-sand text-[#11140F] font-bold shadow-sandGlow"
                    : "bg-tactical-olive/80 text-tactical-text border border-tactical-border/60 hover:border-tactical-sand/60"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <span className="block font-tactical text-xs uppercase tracking-wider truncate">
                    {item.fullLabel}
                  </span>
                  <span
                    className={`block text-[10px] truncate ${
                      active ? "text-[#11140F]/80 font-medium" : "text-tactical-muted"
                    }`}
                  >
                    {item.subtitle}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Scrollable Filters + Readiness + Backup */}
        <div className="flex-1 overflow-y-auto p-3.5">{renderFiltersAndBackup(false)}</div>
      </aside>

      {/* MAIN AREA */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-72">
        <PomodoroBar
          onOpenMobileFilters={() => setMobileDrawerOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenInstall={handleInstallClick}
          onOpenSync={() => setSyncOpen(true)}
          isAppInstalled={isInstalled}
          canNativeInstall={canNativeInstall}
          activeFiltersCount={activeFiltersCount}
        />

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 py-3 sm:px-5 sm:py-5 bottom-nav-spacer lg:pb-8 min-w-0">
          {children}
        </main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR (< 1024px) */}
      <nav
        aria-label="Navegação Principal Mobile"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#1B2317]/95 backdrop-blur-md border-t border-tactical-border pb-safe"
      >
        <div className="grid grid-cols-4 gap-1 px-1.5 pt-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  unlockAudioNow();
                  setActiveTab(item.id);
                }}
                className={`min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded px-1 py-1.5 transition-colors touch-manipulation select-none ${
                  active
                    ? "bg-tactical-sand/20 text-tactical-sand border border-tactical-sand/60"
                    : "text-tactical-muted hover:text-tactical-text border border-transparent"
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="font-tactical text-[10px] font-bold uppercase tracking-wide leading-none">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* MOBILE RETRACTABLE FILTER DRAWER (< 1024px) */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative z-10 w-[86vw] max-w-sm h-full bg-tactical-surface border-l border-tactical-border flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-tactical-border bg-tactical-olive">
              <div>
                <h2 className="font-tactical text-sm font-bold uppercase tracking-wider text-tactical-sand">
                  Filtros & Prontidão
                </h2>
                <p className="text-[11px] font-mono text-tactical-muted">
                  Ciclos Pomodoro hoje: {pomodoroStats.completedToday}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Fechar filtros"
                className="min-h-[44px] min-w-[44px] rounded border border-tactical-border bg-[#11140F] text-tactical-text flex items-center justify-center touch-manipulation select-none"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">{renderFiltersAndBackup(true)}</div>
          </div>
        </div>
      )}

      {/* REAL-TIME SYNC MODAL (PC <-> CELULAR) */}
      <SyncModal open={syncOpen} onClose={() => setSyncOpen(false)} />

      {/* INSTALL APP MODAL (DESKTOP / ANDROID / IOS) */}
      <InstallAppModal
        open={installOpen}
        onClose={() => setInstallOpen(false)}
        canNativeInstall={canNativeInstall}
        isInstalled={isInstalled}
        platform={platform}
        onNativeInstall={triggerNativeInstall}
      />

      {/* SETTINGS / GEMINI API KEY MODAL */}
      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-lg tactical-card p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-tactical-border pb-3">
              <div className="flex items-center gap-2">
                <Key className="w-5 h-5 text-tactical-sand" />
                <h2 className="font-tactical text-base font-bold uppercase tracking-wider text-tactical-sand">
                  Central de Configurações & Gemini 2.5 Flash
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded border border-tactical-border bg-[#11140F] flex items-center justify-center text-tactical-muted hover:text-tactical-text"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-tactical font-bold uppercase tracking-wider text-tactical-sand mb-1">
                  Chave da API Google Gemini (Opcional se já configurada no .env.local)
                </label>
                <input
                  type="password"
                  value={settings.apiKey}
                  onChange={(e) => updateSettings({ apiKey: e.target.value })}
                  placeholder="AIzaSy..."
                  className="w-full px-3 py-2.5 rounded bg-[#11140F] border border-tactical-border focus:border-tactical-sand outline-none text-sm font-mono text-tactical-text"
                />
                <p className="text-[11px] text-tactical-muted mt-1">
                  Usada para OCR estrito de prints no .DOCX, geração de 100% dos flashcards,
                  aulas completas por voz e Sabatina Oral (modelo{" "}
                  <code className="text-tactical-sand">gemini-2.5-flash</code>). Fica salva apenas
                  no seu LocalStorage.
                </p>
              </div>

              <div>
                <label className="block text-xs font-tactical font-bold uppercase tracking-wider text-tactical-sand mb-1">
                  Velocidade da Voz do Instrutor: {settings.speechRate.toFixed(2)}x
                </label>
                <input
                  type="range"
                  min={0.8}
                  max={1.45}
                  step={0.05}
                  value={settings.speechRate}
                  onChange={(e) => updateSettings({ speechRate: parseFloat(e.target.value) })}
                  className="w-full accent-tactical-sand"
                />
              </div>

              {/* Voice Engine Mode: Gemini Neural vs Browser */}
              <div className="space-y-2.5 pt-1 border-t border-tactical-border/70">
                <label className="block text-xs font-tactical font-bold uppercase tracking-wider text-tactical-sand">
                  Motor de Voz do Instrutor
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => updateSettings({ voiceEngine: "gemini" })}
                    className={`min-h-[46px] px-3 py-2 rounded border text-left transition-colors ${
                      settings.voiceEngine === "gemini"
                        ? "border-tactical-sand bg-tactical-sand/20 text-tactical-sandLight"
                        : "border-tactical-border bg-[#11140F] text-tactical-muted"
                    }`}
                  >
                    <span className="block font-tactical text-xs font-bold uppercase">
                      Vozes Gemini IA
                    </span>
                    <span className="block text-[10px] opacity-85">
                      Ultra-humanas (8 vozes)
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSettings({ voiceEngine: "browser" })}
                    className={`min-h-[46px] px-3 py-2 rounded border text-left transition-colors ${
                      settings.voiceEngine === "browser"
                        ? "border-tactical-sand bg-tactical-sand/20 text-tactical-sandLight"
                        : "border-tactical-border bg-[#11140F] text-tactical-muted"
                    }`}
                  >
                    <span className="block font-tactical text-xs font-bold uppercase">
                      Voz do Navegador
                    </span>
                    <span className="block text-[10px] opacity-85">
                      Instantânea / Offline
                    </span>
                  </button>
                </div>

                {settings.voiceEngine === "gemini" ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-tactical uppercase text-tactical-muted">
                        Escolha uma das 8 vozes do Gemini:
                      </span>
                      <button
                        type="button"
                        disabled={Boolean(testingVoice)}
                        onClick={() => {
                          unlockAudioNow();
                          setTestingVoice(settings.geminiVoiceName);
                          setVoiceTestMsg(`Carregando voz ${settings.geminiVoiceName}...`);
                          speechEngine.speak(
                            "Olá! Tudo pronto para nossa aula. Quando quiser tirar uma dúvida, basta dizer o meu nome e fazer sua pergunta.",
                            {
                              rate: settings.speechRate,
                              voiceEngine: "gemini",
                              geminiVoiceName: settings.geminiVoiceName,
                              apiKey: settings.apiKey,
                              voiceUri: settings.preferredVoiceUri,
                              onFallbackToBrowser: (msg) => setVoiceTestMsg(msg),
                              onEnd: () => {
                                setTestingVoice(null);
                                setVoiceTestMsg("");
                              },
                              onError: (err) => {
                                setTestingVoice(null);
                                setVoiceTestMsg(err);
                              },
                            }
                          );
                        }}
                        className="px-3 py-1.5 rounded border border-tactical-sand bg-tactical-sand/20 text-tactical-sand text-[11px] font-tactical font-bold uppercase"
                      >
                        {testingVoice ? "Carregando..." : "Testar Voz"}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {GEMINI_VOICE_OPTIONS.map((v) => {
                        const active = settings.geminiVoiceName === v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => updateSettings({ geminiVoiceName: v.id })}
                            className={`p-2 rounded border text-left transition-colors ${
                              active
                                ? "border-tactical-sand bg-tactical-sand/20 text-tactical-sandLight"
                                : "border-tactical-border/70 bg-[#11140F] text-tactical-text hover:border-tactical-sand/50"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-tactical text-xs font-bold uppercase">
                                {v.name}
                              </span>
                              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-tactical-olive text-tactical-muted">
                                {v.gender === "Masculina" ? "M" : "F"}
                              </span>
                            </div>
                            <span className="block text-[10px] text-tactical-muted mt-0.5 leading-tight">
                              {v.style}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {voiceTestMsg && (
                      <p className="text-[11px] text-tactical-sandLight bg-[#11140F] border border-tactical-border rounded px-2.5 py-1.5">
                        {voiceTestMsg}
                      </p>
                    )}
                  </div>
                ) : (
                  voices.length > 0 && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-tactical font-bold uppercase tracking-wider text-tactical-sand">
                        Voz do Navegador (PT-BR)
                      </label>
                      <div className="flex gap-2">
                        <select
                          value={settings.preferredVoiceUri}
                          onChange={(e) => updateSettings({ preferredVoiceUri: e.target.value })}
                          className="flex-1 min-w-0 px-3 py-2.5 rounded bg-[#11140F] border border-tactical-border focus:border-tactical-sand outline-none text-sm text-tactical-text"
                        >
                          <option value="">
                            Automática (Mais natural: {voices[0]?.name || "PT-BR"})
                          </option>
                          {voices.map((v) => (
                            <option key={v.voiceURI} value={v.voiceURI}>
                              {v.name} ({v.lang})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            unlockAudioNow();
                            speechEngine.speak(
                              "Olá! Tudo pronto para nossa aula. Quando quiser tirar uma dúvida, basta dizer o meu nome e fazer sua pergunta.",
                              {
                                rate: settings.speechRate,
                                voiceEngine: "browser",
                                voiceUri: settings.preferredVoiceUri,
                              }
                            );
                          }}
                          className="px-3 rounded border border-tactical-sand/60 bg-tactical-sand/15 text-tactical-sand text-xs font-tactical font-bold uppercase shrink-0"
                        >
                          Testar
                        </button>
                      </div>
                    </div>
                  )
                )}
              </div>

              <div className="pt-3 border-t border-tactical-border flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Restaurar o Caderno Base PMPE pré-carregado? (Exporte seu backup antes se desejar guardar alterações.)"
                      )
                    ) {
                      resetToSeedData();
                      setSettingsOpen(false);
                    }
                  }}
                  className="px-3 py-2 rounded border border-tactical-danger/50 bg-tactical-danger/10 text-tactical-danger text-xs font-tactical font-bold uppercase flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Restaurar Caderno Base
                </button>

                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="min-h-[44px] px-5 py-2 rounded bg-tactical-sand text-[#11140F] font-tactical font-bold text-xs uppercase tracking-wider"
                >
                  QAP — Salvar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
