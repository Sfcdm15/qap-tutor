"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  Cloud,
  Copy,
  RefreshCw,
  Smartphone,
  Wifi,
  X,
} from "lucide-react";
import { useQap } from "@/context/QapContext";
import { normalizeClientSyncCode } from "@/lib/syncEngine";

const SUPABASE_SQL_SNIPPET = `create table if not exists public.qap_sync_workspaces (
  sync_code text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.qap_sync_workspaces enable row level security;
drop policy if exists "qap_sync_read_write" on public.qap_sync_workspaces;
create policy "qap_sync_read_write" on public.qap_sync_workspaces
  for all using (true) with check (true);
alter publication supabase_realtime add table public.qap_sync_workspaces;`;

interface SyncModalProps {
  open: boolean;
  onClose: () => void;
}

export function SyncModal({ open, onClose }: SyncModalProps) {
  const { settings, updateSettings, syncStatus, forceSyncNow } = useQap();

  const [codeDraft, setCodeDraft] = useState(settings.syncCode);
  const [supaUrlDraft, setSupaUrlDraft] = useState(settings.supabaseUrl);
  const [supaKeyDraft, setSupaKeyDraft] = useState(settings.supabaseAnonKey);
  const [lanUrl, setLanUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [syncingNow, setSyncingNow] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCodeDraft(settings.syncCode);
    setSupaUrlDraft(settings.supabaseUrl);
    setSupaKeyDraft(settings.supabaseAnonKey);

    fetch("/api/network")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { primaryUrl?: string | null } | null) => {
        setLanUrl(d?.primaryUrl || null);
      })
      .catch(() => setLanUrl(null));
  }, [open, settings.supabaseAnonKey, settings.supabaseUrl, settings.syncCode]);

  if (!open) return null;

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(label);
      window.setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      // ignore
    }
  };

  const handleSaveSync = () => {
    updateSettings({
      syncEnabled: true,
      syncCode: normalizeClientSyncCode(codeDraft),
      supabaseUrl: supaUrlDraft.trim(),
      supabaseAnonKey: supaKeyDraft.trim(),
    });
  };

  const handleManualSync = async () => {
    setSyncingNow(true);
    await forceSyncNow();
    setSyncingNow(false);
  };

  const isCloud = syncStatus.provider === "supabase";
  const lastSyncLabel = syncStatus.lastSyncedAt
    ? new Date(syncStatus.lastSyncedAt).toLocaleTimeString("pt-BR")
    : "Ainda não sincronizado";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-lg tactical-card p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-tactical-border pb-3">
          <div className="flex items-center gap-2">
            {isCloud ? (
              <Cloud className="w-5 h-5 text-tactical-radar" />
            ) : (
              <Wifi className="w-5 h-5 text-tactical-radar" />
            )}
            <h2 className="font-tactical text-base font-bold uppercase tracking-wider text-tactical-sand">
              Sincronização em Tempo Real (PC ↔ Celular)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar sincronização"
            className="min-h-[40px] min-w-[40px] rounded border border-tactical-border bg-[#11140F] flex items-center justify-center text-tactical-muted hover:text-tactical-text"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Status Banner */}
        <div className="rounded-lg border border-tactical-radar/50 bg-tactical-radar/10 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  syncStatus.state === "connected"
                    ? "bg-tactical-radar animate-pulse"
                    : syncStatus.state === "syncing" || syncStatus.state === "connecting"
                    ? "bg-tactical-sand animate-ping"
                    : "bg-tactical-danger"
                }`}
              />
              <span className="font-tactical text-xs font-bold uppercase tracking-wider text-tactical-text">
                {isCloud ? "Sync Nuvem (Supabase Realtime)" : "Sync Instantâneo (Wi-Fi Local)"}
              </span>
            </div>

            <button
              type="button"
              onClick={handleManualSync}
              disabled={syncingNow}
              className="min-h-[34px] px-2.5 rounded border border-tactical-radar/60 bg-[#11140F] text-tactical-radar text-[11px] font-tactical font-bold uppercase flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingNow ? "animate-spin" : ""}`} />
              Sincronizar
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-tactical-muted">
            <span>
              Sala: <strong className="text-tactical-sand">{syncStatus.syncCode}</strong>
            </span>
            <span>Último sync: {lastSyncLabel}</span>
            {!isCloud && (
              <span>
                Aparelhos conectados:{" "}
                <strong className="text-tactical-radar">{syncStatus.connectedDevices}</strong>
              </span>
            )}
          </div>

          {syncStatus.errorMessage && (
            <p className="text-xs text-tactical-danger bg-[#11140F] border border-tactical-danger/40 rounded px-2.5 py-1.5">
              {syncStatus.errorMessage}
            </p>
          )}
        </div>

        {/* Instant Wi-Fi Phone Link */}
        {lanUrl && (
          <div className="rounded-lg border border-tactical-sand/60 bg-[#171D14] p-3.5 space-y-2">
            <p className="font-tactical text-xs font-bold uppercase tracking-wider text-tactical-sand flex items-center gap-1.5">
              <Smartphone className="w-4 h-4" />
              Abrir AGORA no Celular (Mesmo Wi-Fi)
            </p>
            <p className="text-xs text-tactical-muted leading-snug">
              Abra este endereço no navegador do celular usando o mesmo{" "}
              <strong>Código de Sincronização</strong> abaixo — tudo o que fizer no PC aparece na
              hora no celular e vice-versa:
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 min-w-0 px-3 py-2 rounded bg-[#11140F] border border-tactical-border text-xs sm:text-sm font-mono text-tactical-sand truncate">
                {lanUrl}
              </code>
              <button
                type="button"
                onClick={() => copyText("lan", lanUrl)}
                className="min-h-[40px] px-3 rounded bg-tactical-sand text-[#11140F] font-tactical font-bold text-xs uppercase flex items-center gap-1 shrink-0"
              >
                {copiedKey === "lan" ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedKey === "lan" ? "Copiado" : "Copiar"}
              </button>
            </div>
          </div>
        )}

        {/* Sync Room Code */}
        <div className="space-y-1.5">
          <label className="block text-xs font-tactical font-bold uppercase tracking-wider text-tactical-sand">
            Código de Sincronização (use o mesmo no PC e no Celular)
          </label>
          <input
            type="text"
            value={codeDraft}
            onChange={(e) => setCodeDraft(e.target.value.toUpperCase())}
            placeholder="Ex.: QAP-PRINCIPAL"
            className="w-full px-3 py-2.5 rounded bg-[#11140F] border border-tactical-border focus:border-tactical-sand outline-none text-sm font-mono uppercase text-tactical-text"
          />
        </div>

        {/* Optional Supabase Cloud Realtime (for 4G/5G anywhere) */}
        <details className="rounded-lg border border-tactical-border bg-[#151A12] p-3.5">
          <summary className="font-tactical text-xs font-bold uppercase tracking-wider text-tactical-sand cursor-pointer select-none flex items-center gap-1.5">
            <Cloud className="w-4 h-4" />
            Opcional: Conectar Nuvem Supabase (Sincronizar no 4G/5G fora de casa)
          </summary>

          <div className="mt-3 space-y-3">
            <p className="text-xs text-tactical-muted leading-relaxed">
              No Wi-Fi de casa o sync já funciona automaticamente acima. Para sincronizar em
              qualquer lugar pela internet (4G/5G), cole a URL e a Anon Key do seu projeto gratuito
              no Supabase e rode o SQL abaixo uma única vez:
            </p>

            <div>
              <label className="block text-[11px] font-tactical uppercase text-tactical-sand mb-1">
                Supabase Project URL
              </label>
              <input
                type="url"
                value={supaUrlDraft}
                onChange={(e) => setSupaUrlDraft(e.target.value)}
                placeholder="https://xxxxx.supabase.co"
                className="w-full px-3 py-2 rounded bg-[#11140F] border border-tactical-border text-xs font-mono text-tactical-text outline-none focus:border-tactical-sand"
              />
            </div>

            <div>
              <label className="block text-[11px] font-tactical uppercase text-tactical-sand mb-1">
                Supabase Anon Public Key
              </label>
              <input
                type="password"
                value={supaKeyDraft}
                onChange={(e) => setSupaKeyDraft(e.target.value)}
                placeholder="eyJhbGciOi..."
                className="w-full px-3 py-2 rounded bg-[#11140F] border border-tactical-border text-xs font-mono text-tactical-text outline-none focus:border-tactical-sand"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-tactical-muted">
                Arquivo salvo também em <code className="text-tactical-sand">supabase/schema.sql</code>
              </span>
              <button
                type="button"
                onClick={() => copyText("sql", SUPABASE_SQL_SNIPPET)}
                className="px-2.5 py-1.5 rounded border border-tactical-border bg-[#11140F] hover:border-tactical-sand text-[11px] font-tactical uppercase text-tactical-sand flex items-center gap-1"
              >
                {copiedKey === "sql" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === "sql" ? "SQL Copiado" : "Copiar SQL"}
              </button>
            </div>
          </div>
        </details>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded border border-tactical-border bg-[#11140F] text-xs font-tactical uppercase text-tactical-muted"
          >
            Fechar
          </button>
          <button
            type="button"
            onClick={() => {
              handleSaveSync();
              onClose();
            }}
            className="min-h-[44px] px-5 rounded bg-tactical-sand text-[#11140F] font-tactical font-bold text-xs uppercase tracking-wider"
          >
            Salvar & Conectar
          </button>
        </div>
      </div>
    </div>
  );
}
