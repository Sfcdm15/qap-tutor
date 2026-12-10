import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import type { QapBackupPayload, SyncConnectionState, SyncProvider } from "@/types/qap";

export interface SyncStatusInfo {
  provider: SyncProvider;
  state: SyncConnectionState;
  syncCode: string;
  lastSyncedAt: number | null;
  connectedDevices: number;
  errorMessage?: string;
}

export interface RemoteSyncEnvelope {
  syncCode: string;
  updatedAt: number;
  senderDeviceId: string;
  payload: QapBackupPayload;
}

const DEVICE_ID_KEY = "qap_tutor_device_id_v1";

export function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "ssr";
  try {
    let id = window.localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      window.localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return `dev-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function normalizeClientSyncCode(raw: string): string {
  const clean = (raw || "QAP-PRINCIPAL")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "");
  return clean.slice(0, 32) || "QAP-PRINCIPAL";
}

export function resolveSupabaseConfig(customUrl?: string, customAnonKey?: string): {
  url: string;
  anonKey: string;
} | null {
  const url = (customUrl || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const anonKey = (customAnonKey || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
  if (!url || !anonKey || !url.startsWith("http")) return null;
  return { url, anonKey };
}

export class QapRealtimeSyncClient {
  private deviceId = getOrCreateDeviceId();
  private provider: SyncProvider = "local";
  private syncCode = "QAP-PRINCIPAL";
  private eventSource: EventSource | null = null;
  private supabase: SupabaseClient | null = null;
  private supabaseChannel: RealtimeChannel | null = null;
  private onRemotePayload?: (envelope: RemoteSyncEnvelope) => void;
  private onStatus?: (status: Partial<SyncStatusInfo>) => void;

  public getDeviceId(): string {
    return this.deviceId;
  }

  public getProvider(): SyncProvider {
    return this.provider;
  }

  public disconnect() {
    if (this.eventSource) {
      try {
        this.eventSource.close();
      } catch {
        // ignore
      }
      this.eventSource = null;
    }
    if (this.supabase && this.supabaseChannel) {
      try {
        this.supabase.removeChannel(this.supabaseChannel);
      } catch {
        // ignore
      }
      this.supabaseChannel = null;
    }
    this.supabase = null;
  }

  public async connect(params: {
    syncCode: string;
    supabaseUrl?: string;
    supabaseAnonKey?: string;
    onRemotePayload: (envelope: RemoteSyncEnvelope) => void;
    onStatus: (status: Partial<SyncStatusInfo>) => void;
  }): Promise<RemoteSyncEnvelope | null> {
    this.disconnect();
    this.syncCode = normalizeClientSyncCode(params.syncCode);
    this.onRemotePayload = params.onRemotePayload;
    this.onStatus = params.onStatus;

    const supaCfg = resolveSupabaseConfig(params.supabaseUrl, params.supabaseAnonKey);

    if (supaCfg) {
      this.provider = "supabase";
      this.onStatus({
        provider: "supabase",
        state: "connecting",
        syncCode: this.syncCode,
        errorMessage: undefined,
      });
      return this.connectSupabase(supaCfg.url, supaCfg.anonKey);
    }

    this.provider = "local";
    this.onStatus({
      provider: "local",
      state: "connecting",
      syncCode: this.syncCode,
      errorMessage: undefined,
    });
    return this.connectLocal();
  }

  private async connectLocal(): Promise<RemoteSyncEnvelope | null> {
    let initialSnapshot: RemoteSyncEnvelope | null = null;
    try {
      const res = await fetch(`/api/sync?code=${encodeURIComponent(this.syncCode)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as {
          snapshot: RemoteSyncEnvelope | null;
          connectedDevices: number;
        };
        initialSnapshot = data.snapshot;
        this.onStatus?.({
          provider: "local",
          state: "connected",
          connectedDevices: Math.max(1, data.connectedDevices || 1),
          lastSyncedAt: data.snapshot?.updatedAt || Date.now(),
        });
      }
    } catch {
      this.onStatus?.({
        provider: "local",
        state: "offline",
        errorMessage: "Servidor local offline. Alterações salvas no aparelho.",
      });
    }

    if (typeof window !== "undefined" && typeof EventSource !== "undefined") {
      const es = new EventSource(`/api/sync/stream?code=${encodeURIComponent(this.syncCode)}`);

      es.addEventListener("connected", (evt) => {
        try {
          const d = JSON.parse((evt as MessageEvent).data) as { connectedDevices?: number };
          this.onStatus?.({
            provider: "local",
            state: "connected",
            connectedDevices: Math.max(1, d.connectedDevices || 1),
            errorMessage: undefined,
          });
        } catch {
          this.onStatus?.({ provider: "local", state: "connected" });
        }
      });

      es.addEventListener("ping", (evt) => {
        try {
          const d = JSON.parse((evt as MessageEvent).data) as { connectedDevices?: number };
          if (typeof d.connectedDevices === "number") {
            this.onStatus?.({ connectedDevices: Math.max(1, d.connectedDevices) });
          }
        } catch {
          // ignore
        }
      });

      es.addEventListener("sync", (evt) => {
        try {
          const envelope = JSON.parse((evt as MessageEvent).data) as RemoteSyncEnvelope;
          if (envelope.senderDeviceId === this.deviceId) return;
          this.onStatus?.({
            state: "connected",
            lastSyncedAt: envelope.updatedAt || Date.now(),
          });
          this.onRemotePayload?.(envelope);
        } catch {
          // ignore
        }
      });

      es.onerror = () => {
        this.onStatus?.({ state: "offline" });
      };

      this.eventSource = es;
    }

    return initialSnapshot;
  }

  private async connectSupabase(
    url: string,
    anonKey: string
  ): Promise<RemoteSyncEnvelope | null> {
    try {
      const client = createClient(url, anonKey, {
        realtime: { params: { eventsPerSecond: 5 } },
      });
      this.supabase = client;

      let initialSnapshot: RemoteSyncEnvelope | null = null;
      const { data, error } = await client
        .from("qap_sync_workspaces")
        .select("sync_code, payload, updated_at")
        .eq("sync_code", this.syncCode)
        .maybeSingle();

      if (error) {
        this.onStatus?.({
          provider: "supabase",
          state: "error",
          errorMessage: `Supabase: ${error.message}. Verifique se executou o arquivo supabase/schema.sql.`,
        });
        return null;
      }

      if (data?.payload) {
        const env = data.payload as RemoteSyncEnvelope;
        if (env && env.payload) {
          initialSnapshot = env;
        }
      }

      const channel = client
        .channel(`qap-sync-${this.syncCode}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "qap_sync_workspaces",
            filter: `sync_code=eq.${this.syncCode}`,
          },
          (change) => {
            const row = change.new as { payload?: RemoteSyncEnvelope } | null;
            const env = row?.payload;
            if (!env || !env.payload || env.senderDeviceId === this.deviceId) return;
            this.onStatus?.({
              provider: "supabase",
              state: "connected",
              lastSyncedAt: env.updatedAt || Date.now(),
            });
            this.onRemotePayload?.(env);
          }
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            this.onStatus?.({
              provider: "supabase",
              state: "connected",
              lastSyncedAt: initialSnapshot?.updatedAt || Date.now(),
              errorMessage: undefined,
            });
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            this.onStatus?.({
              provider: "supabase",
              state: "error",
              errorMessage: "Canal Realtime do Supabase desconectado. Tentando reconectar...",
            });
          }
        });

      this.supabaseChannel = channel;
      return initialSnapshot;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Erro ao conectar ao Supabase.";
      this.onStatus?.({
        provider: "supabase",
        state: "error",
        errorMessage: msg,
      });
      return null;
    }
  }

  public async push(payload: QapBackupPayload): Promise<number | null> {
    const updatedAt = Date.now();
    const envelope: RemoteSyncEnvelope = {
      syncCode: this.syncCode,
      updatedAt,
      senderDeviceId: this.deviceId,
      payload,
    };

    this.onStatus?.({ state: "syncing" });

    if (this.provider === "supabase" && this.supabase) {
      const { error } = await this.supabase.from("qap_sync_workspaces").upsert(
        {
          sync_code: this.syncCode,
          payload: envelope,
          updated_at: new Date(updatedAt).toISOString(),
        },
        { onConflict: "sync_code" }
      );

      if (error) {
        this.onStatus?.({
          state: "error",
          errorMessage: `Falha ao salvar no Supabase: ${error.message}`,
        });
        return null;
      }

      this.onStatus?.({
        state: "connected",
        lastSyncedAt: updatedAt,
        errorMessage: undefined,
      });
      return updatedAt;
    }

    // Local real-time server sync
    try {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(envelope),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as { updatedAt: number; connectedDevices?: number };
      this.onStatus?.({
        state: "connected",
        lastSyncedAt: data.updatedAt || updatedAt,
        connectedDevices: Math.max(1, data.connectedDevices || 1),
        errorMessage: undefined,
      });
      return data.updatedAt || updatedAt;
    } catch {
      this.onStatus?.({ state: "offline" });
      return null;
    }
  }
}
