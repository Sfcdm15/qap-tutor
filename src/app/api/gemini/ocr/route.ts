import { NextResponse } from "next/server";
import { callGeminiFlash, resolveGeminiApiKey } from "@/lib/geminiServer";

const STRICT_OCR_PROMPT =
  "Extraia APENAS o texto, tabelas, fórmulas, setas lógicas e anotações escritas dentro desta imagem, mantendo a estrutura de tópicos/colunas. NÃO descreva elementos visuais, fotos, ícones, cores ou layout da imagem.";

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
      imageBase64?: string;
      mimeType?: string;
      imageName?: string;
    };

    if (!body.imageBase64) {
      return NextResponse.json({ error: "Imagem base64 ausente." }, { status: 400 });
    }

    const extracted = await callGeminiFlash({
      apiKey,
      temperature: 0.1,
      parts: [
        { text: STRICT_OCR_PROMPT },
        {
          inline_data: {
            mime_type: body.mimeType || "image/png",
            data: body.imageBase64,
          },
        },
      ],
    });

    return NextResponse.json({ text: extracted });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao processar OCR na API Gemini.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
