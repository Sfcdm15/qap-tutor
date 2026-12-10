import os from "os";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const port = url.port || "3000";
  const interfaces = os.networkInterfaces();
  const addresses: string[] = [];

  for (const name of Object.keys(interfaces)) {
    const list = interfaces[name];
    if (!list) continue;
    for (const iface of list) {
      if (iface.family === "IPv4" && !iface.internal) {
        addresses.push(iface.address);
      }
    }
  }

  // Prefer typical Wi-Fi / LAN ranges (192.168.x.x or 10.x.x.x)
  const sorted = [...addresses].sort((a, b) => {
    const score = (ip: string) =>
      ip.startsWith("192.168.") ? 0 : ip.startsWith("10.") ? 1 : 2;
    return score(a) - score(b);
  });

  const primaryIp = sorted[0] || null;
  return NextResponse.json({
    primaryUrl: primaryIp ? `http://${primaryIp}:${port}` : null,
    allUrls: sorted.map((ip) => `http://${ip}:${port}`),
  });
}
