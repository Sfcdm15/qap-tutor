import fs from "fs";
import path from "path";
import type { QapBackupPayload } from "@/types/qap";

export interface SyncEnvelope {
  syncCode: string;
  updatedAt: number;
  senderDeviceId: string;
  payload: QapBackupPayload;
}

type SyncListener = (envelope: SyncEnvelope) => void;

interface GlobalSyncState {
  rooms: Map<string, SyncEnvelope>;
  listeners: Map<string, Set<SyncListener>>;
  loadedFromDisk: boolean;
}

const DATA_DIR = path.join(process.cwd(), "data");
const STORE_FILE = path.join(DATA_DIR, "qap-sync-store.json");

function getGlobalState(): GlobalSyncState {
  const g = globalThis as unknown as { __qapSyncState?: GlobalSyncState };
  if (!g.__qapSyncState) {
    g.__qapSyncState = {
      rooms: new Map(),
      listeners: new Map(),
      loadedFromDisk: false,
    };
  }
  if (!g.__qapSyncState.loadedFromDisk) {
    g.__qapSyncState.loadedFromDisk = true;
    try {
      if (fs.existsSync(STORE_FILE)) {
        const raw = fs.readFileSync(STORE_FILE, "utf8");
        const parsed = JSON.parse(raw) as Record<string, SyncEnvelope>;
        for (const [code, env] of Object.entries(parsed)) {
          if (env && env.payload) {
            g.__qapSyncState.rooms.set(code, env);
          }
        }
      }
    } catch {
      // Ignore corrupt/missing disk cache
    }
  }
  return g.__qapSyncState;
}

function persistToDisk(rooms: Map<string, SyncEnvelope>) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const obj: Record<string, SyncEnvelope> = {};
    rooms.forEach((v, k) => {
      obj[k] = v;
    });
    fs.writeFileSync(STORE_FILE, JSON.stringify(obj), "utf8");
  } catch {
    // On read-only serverless platforms (e.g. Vercel), Supabase cloud sync handles persistence
  }
}

export function normalizeSyncCode(raw: string | null | undefined): string {
  const clean = (raw || "QAP-PRINCIPAL")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "");
  return clean.slice(0, 32) || "QAP-PRINCIPAL";
}

export function getRoomSnapshot(rawCode: string): SyncEnvelope | null {
  const code = normalizeSyncCode(rawCode);
  return getGlobalState().rooms.get(code) || null;
}

export function saveAndBroadcastRoom(envelope: SyncEnvelope): SyncEnvelope {
  const code = normalizeSyncCode(envelope.syncCode);
  const state = getGlobalState();
  const existing = state.rooms.get(code);

  // Protect against stale updates overwriting newer changes
  if (existing && existing.updatedAt > envelope.updatedAt) {
    return existing;
  }

  const normalized: SyncEnvelope = {
    ...envelope,
    syncCode: code,
  };

  state.rooms.set(code, normalized);
  persistToDisk(state.rooms);

  const subs = state.listeners.get(code);
  if (subs) {
    subs.forEach((fn) => {
      try {
        fn(normalized);
      } catch {
        // Ignore dead listener
      }
    });
  }

  return normalized;
}

export function subscribeRoom(rawCode: string, listener: SyncListener): () => void {
  const code = normalizeSyncCode(rawCode);
  const state = getGlobalState();
  let set = state.listeners.get(code);
  if (!set) {
    set = new Set();
    state.listeners.set(code, set);
  }
  set.add(listener);

  return () => {
    set?.delete(listener);
    if (set && set.size === 0) {
      state.listeners.delete(code);
    }
  };
}

export function countRoomSubscribers(rawCode: string): number {
  const code = normalizeSyncCode(rawCode);
  return getGlobalState().listeners.get(code)?.size || 0;
}
