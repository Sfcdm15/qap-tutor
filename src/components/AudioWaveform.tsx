"use client";

import React from "react";
import type { RadioState } from "@/types/qap";

interface AudioWaveformProps {
  state: RadioState;
  wakeLockActive?: boolean;
}

const BAR_HEIGHTS = [24, 52, 78, 42, 92, 66, 36, 86, 98, 56, 74, 44, 88, 60, 32, 70, 48, 28];

const STATE_META: Record<
  RadioState,
  { label: string; badgeClass: string; barColor: string; animated: boolean }
> = {
  speaking: {
    label: "INSTRUTOR EXPLICANDO",
    badgeClass: "border-tactical-sand/60 bg-tactical-sand/15 text-tactical-sand",
    barColor: "bg-tactical-sand",
    animated: true,
  },
  listening: {
    label: "ESCUTANDO ALUNO - TX",
    badgeClass: "border-tactical-danger/70 bg-tactical-danger/15 text-tactical-danger",
    barColor: "bg-tactical-danger",
    animated: true,
  },
  processing: {
    label: "PROCESSANDO",
    badgeClass: "border-tactical-amber/60 bg-tactical-amber/15 text-tactical-amber",
    barColor: "bg-tactical-amber",
    animated: true,
  },
  paused: {
    label: "PAUSADO",
    badgeClass: "border-tactical-border bg-tactical-olive text-tactical-muted",
    barColor: "bg-tactical-border",
    animated: false,
  },
  idle: {
    label: "QAP — PRONTO PARA TRANSMISSÃO",
    badgeClass: "border-tactical-radar/50 bg-tactical-radar/10 text-tactical-radar",
    barColor: "bg-tactical-surface",
    animated: false,
  },
};

export function AudioWaveform({ state, wakeLockActive }: AudioWaveformProps) {
  const meta = STATE_META[state];

  return (
    <div className="rounded border border-tactical-border bg-[#161B13] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <span
          className={`inline-flex items-center gap-2 px-2.5 py-1 rounded text-[11px] font-tactical font-bold tracking-wider uppercase border ${meta.badgeClass}`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              state === "listening"
                ? "bg-tactical-danger animate-ping"
                : state === "speaking"
                ? "bg-tactical-sand animate-pulse"
                : state === "processing"
                ? "bg-tactical-amber animate-pulse"
                : state === "idle"
                ? "bg-tactical-radar"
                : "bg-tactical-muted"
            }`}
          />
          [{meta.label}]
        </span>

        {wakeLockActive && (
          <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-tactical-surface border border-tactical-border text-tactical-radar">
            TELA ATIVA
          </span>
        )}
      </div>

      {/* Tactical Waveform Bars */}
      <div
        className="flex items-center justify-between gap-1 h-14 px-2 rounded bg-[#11140F] border border-tactical-border/50 overflow-hidden"
        aria-label={`Estado do rádio: ${meta.label}`}
      >
        {BAR_HEIGHTS.map((h, idx) => (
          <div
            key={idx}
            className={`flex-1 max-w-[10px] rounded-full transition-all duration-200 ${
              meta.animated ? `${meta.barColor} animate-wave-bar` : "bg-tactical-surface/80"
            }`}
            style={{
              height: meta.animated ? `${h}%` : `${Math.max(14, Math.round(h * 0.25))}%`,
              animationDelay: `${(idx % 6) * 0.11}s`,
              animationDuration: state === "processing" ? "0.55s" : "0.85s",
            }}
          />
        ))}
      </div>
    </div>
  );
}
