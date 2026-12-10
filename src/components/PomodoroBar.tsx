"use client";

import React from "react";
import {
  Cloud,
  Download,
  Filter,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Volume2,
  VolumeX,
  Wifi,
} from "lucide-react";
import { useQap } from "@/context/QapContext";

interface PomodoroBarProps {
  onOpenMobileFilters: () => void;
  onOpenSettings: () => void;
  onOpenInstall: () => void;
  onOpenSync: () => void;
  isAppInstalled: boolean;
  canNativeInstall: boolean;
  activeFiltersCount: number;
}

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function PomodoroBar({
  onOpenMobileFilters,
  onOpenSettings,
  onOpenInstall,
  onOpenSync,
  isAppInstalled,
  canNativeInstall,
  activeFiltersCount,
}: PomodoroBarProps) {
  const {
    pomodoroMode,
    pomodoroPhase,
    pomodoroSecondsLeft,
    pomodoroRunning,
    pomodoroStats,
    setPomodoroMode,
    togglePomodoro,
    resetPomodoro,
    settings,
    updateSettings,
    unlockAudioNow,
    syncStatus,
  } = useQap();

  const isOperation = pomodoroPhase === "operacao";

  const handleToggleSfx = () => {
    unlockAudioNow();
    updateSettings({ sfxEnabled: !settings.sfxEnabled });
  };

  return (
    <header className="sticky top-0 z-30 w-full border-b border-tactical-border bg-[#171D14]/95 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2 px-3 py-2 lg:px-5 lg:py-2.5 min-w-0">
        {/* Mobile Brand + Compact Title */}
        <div className="flex items-center gap-2 lg:hidden min-w-0">
          <img
            src="/icons/logo.png"
            alt="Emblema QAP Tutor"
            className="h-9 w-9 shrink-0 rounded-full object-cover border border-tactical-sand/70 bg-[#11140F]"
          />
          <div className="min-w-0 leading-tight">
            <p className="font-tactical text-xs font-bold tracking-wider uppercase text-tactical-sand truncate">
              QAP TUTOR
            </p>
            <p className="text-[10px] font-mono text-tactical-muted truncate">
              {isOperation ? "OP. ATIVA" : "PAUSA"}
            </p>
          </div>
        </div>

        {/* Desktop Command Status Label */}
        <div className="hidden lg:flex items-center gap-3 min-w-0">
          <span
            className={`px-2.5 py-1 rounded text-xs font-tactical font-bold tracking-wider uppercase border ${
              isOperation
                ? "border-tactical-radar/50 bg-tactical-radar/10 text-tactical-radar"
                : "border-tactical-amber/60 bg-tactical-amber/15 text-tactical-amber"
            }`}
          >
            [{isOperation ? "OPERAÇÃO ATIVA" : "PAUSA TÁTICA"}]
          </span>

          <div className="flex items-center rounded border border-tactical-border bg-tactical-olive p-0.5">
            <button
              type="button"
              onClick={() => setPomodoroMode("25/5")}
              className={`px-2 py-1 text-xs font-mono font-semibold rounded transition-colors ${
                pomodoroMode === "25/5"
                  ? "bg-tactical-sand text-[#11140F]"
                  : "text-tactical-muted hover:text-tactical-text"
              }`}
            >
              25/5
            </button>
            <button
              type="button"
              onClick={() => setPomodoroMode("50/10")}
              className={`px-2 py-1 text-xs font-mono font-semibold rounded transition-colors ${
                pomodoroMode === "50/10"
                  ? "bg-tactical-sand text-[#11140F]"
                  : "text-tactical-muted hover:text-tactical-text"
              }`}
            >
              50/10
            </button>
          </div>

          <span className="text-xs font-mono text-tactical-muted">
            Ciclos hoje:{" "}
            <strong className="text-tactical-sand">{pomodoroStats.completedToday}</strong>
          </span>
        </div>

        {/* Digital Military Pomodoro Clock + Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Mobile mode switcher compact */}
          <button
            type="button"
            onClick={() => setPomodoroMode(pomodoroMode === "25/5" ? "50/10" : "25/5")}
            title="Alternar modo Pomodoro (25/5 ou 50/10)"
            className="lg:hidden px-1.5 py-1 rounded border border-tactical-border bg-tactical-olive text-[10px] font-mono text-tactical-muted touch-manipulation select-none"
          >
            {pomodoroMode}
          </button>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#0E110C] border border-tactical-sand/40 shadow-inner">
            <span
              className={`h-2 w-2 rounded-full ${
                pomodoroRunning
                  ? isOperation
                    ? "bg-tactical-radar animate-pulse"
                    : "bg-tactical-amber animate-pulse"
                  : "bg-tactical-border"
              }`}
            />
            <span className="font-mono text-base sm:text-lg font-bold tracking-widest text-tactical-sand tabular-nums">
              {formatClock(pomodoroSecondsLeft)}
            </span>
          </div>

          <button
            type="button"
            onClick={togglePomodoro}
            aria-label={pomodoroRunning ? "Pausar Pomodoro" : "Iniciar Pomodoro"}
            className="h-9 w-9 sm:h-9 sm:w-auto sm:px-2.5 rounded border border-tactical-sand/60 bg-tactical-sand/15 hover:bg-tactical-sand/25 text-tactical-sand flex items-center justify-center gap-1 text-xs font-tactical font-bold uppercase touch-manipulation select-none transition-colors"
          >
            {pomodoroRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span className="hidden sm:inline">{pomodoroRunning ? "Pausar" : "Iniciar"}</span>
          </button>

          <button
            type="button"
            onClick={resetPomodoro}
            aria-label="Resetar Pomodoro"
            title="Resetar cronômetro"
            className="h-9 w-9 rounded border border-tactical-border bg-tactical-olive hover:border-tactical-sand/60 text-tactical-muted hover:text-tactical-text flex items-center justify-center touch-manipulation select-none transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          {/* Radio SFX Mute / Unmute */}
          <button
            type="button"
            onClick={handleToggleSfx}
            aria-label={settings.sfxEnabled ? "Mutar efeitos de rádio" : "Ativar efeitos de rádio"}
            title={settings.sfxEnabled ? "Áudio do Rádio: LIGADO" : "Áudio do Rádio: MUTADO"}
            className={`h-9 w-9 rounded border flex items-center justify-center touch-manipulation select-none transition-colors ${
              settings.sfxEnabled
                ? "border-tactical-radar/50 bg-tactical-radar/10 text-tactical-radar"
                : "border-tactical-danger/50 bg-tactical-danger/10 text-tactical-danger"
            }`}
          >
            {settings.sfxEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {/* Mobile Filters Drawer Button */}
          <button
            type="button"
            onClick={onOpenMobileFilters}
            aria-label="Abrir filtros de matéria e status"
            className="lg:hidden relative h-9 w-9 rounded border border-tactical-border bg-tactical-surface text-tactical-text flex items-center justify-center touch-manipulation select-none"
          >
            <Filter className="w-4 h-4" />
            {activeFiltersCount > 0 && (
              <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-tactical-sand text-[#11140F] text-[10px] font-bold flex items-center justify-center">
                {activeFiltersCount}
              </span>
            )}
          </button>

          {/* Real-Time Sync Status Pill (PC <-> Mobile) */}
          <button
            type="button"
            onClick={onOpenSync}
            title="Sincronização em Tempo Real (PC ↔ Celular)"
            className={`h-9 px-2.5 rounded border flex items-center justify-center gap-1.5 text-[11px] font-tactical font-bold uppercase touch-manipulation select-none transition-colors ${
              syncStatus.state === "connected"
                ? "border-tactical-radar/60 bg-tactical-radar/10 text-tactical-radar"
                : syncStatus.state === "syncing" || syncStatus.state === "connecting"
                ? "border-tactical-sand/60 bg-tactical-sand/15 text-tactical-sand"
                : "border-tactical-danger/50 bg-tactical-danger/10 text-tactical-danger"
            }`}
          >
            {syncStatus.provider === "supabase" ? (
              <Cloud className="w-4 h-4 shrink-0" />
            ) : (
              <Wifi className="w-4 h-4 shrink-0" />
            )}
            <span className="hidden xl:inline">
              {syncStatus.state === "syncing"
                ? "Sincronizando"
                : syncStatus.provider === "supabase"
                ? "Sync Nuvem"
                : "Sync Live"}
            </span>
          </button>

          {/* Install App Button (Desktop + Mobile) */}
          {!isAppInstalled && (
            <button
              type="button"
              onClick={onOpenInstall}
              title="Instalar QAP Tutor como aplicativo no Desktop ou Celular"
              className={`h-9 px-2.5 rounded border flex items-center justify-center gap-1.5 text-xs font-tactical font-bold uppercase touch-manipulation select-none transition-colors ${
                canNativeInstall
                  ? "border-tactical-sand bg-tactical-sand text-[#11140F] shadow-sandGlow"
                  : "border-tactical-sand/60 bg-tactical-sand/15 hover:bg-tactical-sand/25 text-tactical-sand"
              }`}
            >
              <Download className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline">Instalar App</span>
            </button>
          )}

          {/* Settings / API Key Button */}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Configurações táticas e chave Gemini"
            title="Configurações & API Gemini"
            className="h-9 w-9 rounded border border-tactical-border bg-tactical-olive hover:border-tactical-sand/60 text-tactical-muted hover:text-tactical-sand flex items-center justify-center touch-manipulation select-none transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
