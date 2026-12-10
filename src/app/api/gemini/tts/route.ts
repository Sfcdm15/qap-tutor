import { NextResponse } from "next/server";
import { resolveGeminiApiKey } from "@/lib/geminiServer";
import { DEFAULT_GEMINI_VOICE, GEMINI_VOICE_OPTIONS } from "@/lib/geminiVoices";

/**
 * Wraps raw signed 16-bit Little-Endian PCM audio from Gemini TTS
 * into a standard RIFF/WAVE header playable across Desktop, Android, and iOS Safari.
 */
function pcm16ToWav(pcmBuffer: Buffer, sampleRate = 24000, channels = 1): Buffer {
  const bitsPerSample = 16;
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;

  const header = Buffer.alloc(44);
  header.write("RIFF", 0, 4, "ascii");
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8, 4, "ascii");
  header.write("fmt ", 12, 4, "ascii");
  header.writeUInt32LE(16, 16); // PCM subchunk size
  header.writeUInt16LE(1, 20); // AudioFormat: 1 = PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36, 4, "ascii");
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

function parseSampleRateFromMime(mimeType: string | undefined): number {
  if (!mimeType) return 24000;
  const match = mimeType.match(/rate=(\d+)/i);
  if (match) {
    const parsed = parseInt(match[1], 10);
    if (parsed >= 8000 && parsed <= 48000) return parsed;
  }
  return 24000;
}

export async function POST(req: Request) {
  try {
    const apiKey = resolveGeminiApiKey(req);
    if (!apiKey) {
      return NextResponse.json(
        { error: "Chave GEMINI_API_KEY não configurada." },
        { status: 400 }
      );
    }

    const body = (await req.json()) as {
      text?: string;
      voiceName?: string;
    };

    const text = (body.text || "").trim();
    if (!text) {
      return NextResponse.json({ error: "Texto vazio para síntese de voz." }, { status: 400 });
    }

    const validIds = new Set(GEMINI_VOICE_OPTIONS.map((v) => v.id));
    const voiceName =
      body.voiceName && validIds.has(body.voiceName) ? body.voiceName : DEFAULT_GEMINI_VOICE;

    const model = process.env.GEMINI_TTS_MODEL?.trim() || "gemini-2.5-flash-preview-tts";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    // Direct expressive Brazilian Portuguese prompt for natural, warm, human classroom cadence
    const spokenPrompt = `Fale em português brasileiro natural, fluido, expressivo e acolhedor, como um excelente mentor explicando ao vivo para seu aluno, com boa dicção e pausas naturais. Leia apenas o texto a seguir sem adicionar comentários extras:\n\n${text}`;

    const payload = {
      contents: [
        {
          role: "user",
          parts: [{ text: spokenPrompt }],
        },
      ],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName,
            },
          },
        },
      },
    };

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      console.error("[QAP Tutor Gemini TTS]", response.status, errText.slice(0, 260));
      return NextResponse.json(
        { error: `Gemini TTS HTTP ${response.status}: ${errText.slice(0, 180)}` },
        { status: response.status === 429 ? 429 : 502 }
      );
    }

    const json = (await response.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            inlineData?: { mimeType?: string; data?: string };
            inline_data?: { mime_type?: string; data?: string };
          }>;
        };
      }>;
    };

    const parts = json.candidates?.[0]?.content?.parts || [];
    let audioBase64 = "";
    let mimeType = "audio/L16;codec=pcm;rate=24000";

    for (const part of parts) {
      const inline = part.inlineData || part.inline_data;
      if (inline?.data) {
        audioBase64 = inline.data;
        mimeType =
          ("mimeType" in inline ? inline.mimeType : undefined) ||
          ("mime_type" in inline ? inline.mime_type : undefined) ||
          mimeType;
        break;
      }
    }

    if (!audioBase64) {
      return NextResponse.json(
        { error: "Modelo Gemini TTS não retornou áudio." },
        { status: 502 }
      );
    }

    const rawBuf = Buffer.from(audioBase64, "base64");
    const isAlreadyWavOrMp3 =
      mimeType.toLowerCase().includes("wav") ||
      mimeType.toLowerCase().includes("mpeg") ||
      mimeType.toLowerCase().includes("mp3") ||
      mimeType.toLowerCase().includes("ogg");

    const finalBuf = isAlreadyWavOrMp3
      ? rawBuf
      : pcm16ToWav(rawBuf, parseSampleRateFromMime(mimeType), 1);

    const outMime = isAlreadyWavOrMp3 ? mimeType : "audio/wav";

    return new Response(new Uint8Array(finalBuf), {
      status: 200,
      headers: {
        "Content-Type": outMime,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro ao sintetizar voz Gemini.";
    console.error("[QAP Tutor Gemini TTS Exception]", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
