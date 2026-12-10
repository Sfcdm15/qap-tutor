import { NextResponse } from "next/server";
import { callGeminiFlash, extractJsonSafely, resolveGeminiApiKey } from "@/lib/geminiServer";

interface GeneratedCardPayload {
  cards: Array<{
    type: "pergunta" | "certo_errado" | "prazo_formula_bizu";
    front: string;
    back: string;
    bizu: string;
    example: string;
  }>;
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
      title: string;
      subject: string;
      rawText: string;
      ocrNotes?: string[];
      bizus?: string[];
      extraMode?: boolean;
    };

    const ocrBlock =
      body.ocrNotes && body.ocrNotes.length > 0
        ? `\n\n[CONTEÚDO OCR EXTRAÍDO DE IMAGENS DO CADERNO]:\n${body.ocrNotes.join("\n---\n")}`
        : "";

    const prompt = `
Você é um especialista em elaboração de Flashcards Táticos para concursos policiais e carreiras públicas no Brasil (bancas AOCP, CESPE/CEBRASPE, FGV, FCC).
MATÉRIA: ${body.subject}
TÓPICO: ${body.title}

CONTEÚDO INTEGRAL DO LOTE DO CADERNO (COBERTURA OBRIGATÓRIA DE 100% — NÃO RESUMA NEM OMITA NENHUM SUBTÓPICO, PRAZO, EXCEÇÃO, FÓRMULA, ARTIGO OU BIZU):
${body.rawText}${ocrBlock}

INSTRUÇÕES:
${
  body.extraMode
    ? "Gere de 4 a 6 flashcards EXTRAS inéditos focados em pegadinhas difíceis, casos práticos e detalhes sutis deste tópico."
    : "Percorra TODOS os parágrafos, tabelas e textos OCR acima e gere tantos flashcards quantos forem necessários (mínimo 3, máximo 12 por lote) para cobrir 100% dos fatos, regras, prazos, artigos, fórmulas, datas, exceções e mnemônicos presentes."
}
Alterne entre os tipos:
- "pergunta": pergunta direta de prova
- "certo_errado": assertiva estilo banca para julgar CERTO ou ERRADO (indique claramente CERTO ou ERRADO + fundamento no verso)
- "prazo_formula_bizu": desafio específico de prazo, idade, número, fórmula, atalho ou mnemônico.

Responda EXCLUSIVAMENTE em JSON válido no formato:
{
  "cards": [
    {
      "type": "pergunta" | "certo_errado" | "prazo_formula_bizu",
      "front": "Frente objetiva e clara do cartão",
      "back": "Resposta completa, precisa e direta ao ponto",
      "bizu": "Bizu ou mnemônico do caderno (ou associação forte criada para fixação)",
      "example": "Exemplo prático curto de aplicação em prova ou caso concreto"
    }
  ]
}
`;

    const raw = await callGeminiFlash({
      apiKey,
      expectJson: true,
      temperature: 0.35,
      parts: [{ text: prompt }],
    });

    const parsed = extractJsonSafely<GeneratedCardPayload>(raw);
    return NextResponse.json({ cards: parsed.cards || [] });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao gerar flashcards via Gemini.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
