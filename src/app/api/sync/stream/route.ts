import {
  countRoomSubscribers,
  normalizeSyncCode,
  subscribeRoom,
} from "@/lib/localSyncServer";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const code = normalizeSyncCode(searchParams.get("code"));

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const sendEvent = (eventName: string, data: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          // Stream closed
        }
      };

      cleanup = subscribeRoom(code, (envelope) => {
        sendEvent("sync", envelope);
      });

      sendEvent("connected", {
        syncCode: code,
        connectedDevices: countRoomSubscribers(code),
        at: Date.now(),
      });

      heartbeat = setInterval(() => {
        sendEvent("ping", {
          connectedDevices: countRoomSubscribers(code),
          at: Date.now(),
        });
      }, 20000);
    },
    cancel() {
      if (heartbeat) clearInterval(heartbeat);
      if (cleanup) cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
