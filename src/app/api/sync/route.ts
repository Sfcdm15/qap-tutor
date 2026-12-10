import { NextResponse } from "next/server";
import {
  countRoomSubscribers,
  getRoomSnapshot,
  normalizeSyncCode,
  saveAndBroadcastRoom,
  type SyncEnvelope,
} from "@/lib/localSyncServer";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const code = normalizeSyncCode(searchParams.get("code"));
  const snapshot = getRoomSnapshot(code);
  const connectedDevices = countRoomSubscribers(code);

  return NextResponse.json({
    syncCode: code,
    connectedDevices,
    snapshot,
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Partial<SyncEnvelope>;
    if (!body || !body.payload || !Array.isArray(body.payload.topics)) {
      return NextResponse.json({ error: "Payload de sincronização inválido." }, { status: 400 });
    }

    const code = normalizeSyncCode(body.syncCode);
    const saved = saveAndBroadcastRoom({
      syncCode: code,
      updatedAt: typeof body.updatedAt === "number" ? body.updatedAt : Date.now(),
      senderDeviceId: body.senderDeviceId || "unknown",
      payload: body.payload,
    });

    return NextResponse.json({
      ok: true,
      syncCode: code,
      updatedAt: saved.updatedAt,
      connectedDevices: countRoomSubscribers(code),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao salvar sincronização.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
