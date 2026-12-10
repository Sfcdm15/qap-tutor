import { NextResponse } from "next/server";
import { callGeminiFlash, extractJsonSafely, resolveGeminiApiKey } from "@/lib/geminiServer";
import type { LessonScript } from "@/types/qap";

interface LessonJson {
  didacticExplanation: string;
  bizusAndMnemonics: string[];
  practicalExamples: string[];
  examTrapAlert: string;
  retentionQuestion: string;
  expectedShortAnswer: string;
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
      topicId: string;
      title: string;
      subject: string;
      rawText: string;
      ocrNotes?: string[];
      bizus?: string[];
    };

    const ocrBlock =
      body.ocrNotes && body.ocrNotes.length > 0
        ? `\nANOTAÇÕES OCR DAS IMAGENS DO CADERNO:\n${body.ocrNotes.join("\n---\n")}`
        : "";

    const prompt = `
Você é um excelente mentor de concursos brasileiros conversando ao vivo por voz com seu aluno.
Seu estilo de fala precisa ser MUITO FLUIDO, HUMANO, NATURAL e ENVOLVENTE — como um mentor carismático explicando cara a cara num cursinho presencial, com frases bem pontuadas, ritmo leve, transições naturais ("Olha só como faz sentido...", "Presta atenção nesse detalhe aqui...", "Pensa comigo...") e ZERO cara de leitura robótica ou lista seca.

REGRAS DE ORALIDADE OBRIGATÓRIAS:
- Escreva exatamente como se fala em português brasileiro natural.
- Nunca use asteriscos, hashtags, barras verticais, setas ou siglas secas sem explicar (escreva "Artigo", "parágrafo", "Constituição Federal").
- Nunca use a palavra "professor" no texto falado (para não acionar o microfone por eco).

MATÉRIA: ${body.subject}
TÓPICO: ${body.title}
TEXTO DO CADERNO DO ALUNO:
${body.rawText}${ocrBlock}
BIZUS JÁ ANOTADOS: ${(body.bizus || []).join(" | ") || "Nenhum explícito"}

ROTEIRO OBRIGATÓRIO (4 PILARES):
1) didacticExplanation: Explicação didática completa, fluida e aprofundada. Explique o porquê da regra com clareza e conexão lógica, como uma ótima aula presencial.
2) bizusAndMnemonics: Array com 2 a 4 bizus e mnemônicos falados de forma natural (resgate os macetes do caderno e crie associações memoráveis).
3) practicalExamples: Array com 2 exemplos práticos do dia a dia ou casos concretos policiais/administrativos contados de forma leve e clara.
4) examTrapAlert: Alerta de Pegadinha de Banca explicando com naturalidade onde a banca costuma tentar derrubar o candidato.
5) retentionQuestion: 1 pergunta rápida e direta de fixação ao final antes de avançarmos.
6) expectedShortAnswer: Gabarito curto e claro da pergunta de fixação.

Retorne EXCLUSIVAMENTE JSON válido com as chaves:
{
  "didacticExplanation": "...",
  "bizusAndMnemonics": ["...", "..."],
  "practicalExamples": ["...", "..."],
  "examTrapAlert": "...",
  "retentionQuestion": "...",
  "expectedShortAnswer": "..."
}
`;

    const raw = await callGeminiFlash({
      apiKey,
      expectJson: true,
      temperature: 0.55,
      parts: [{ text: prompt }],
    });

    const parsed = extractJsonSafely<LessonJson>(raw);
    const lesson: LessonScript = {
      topicId: body.topicId,
      didacticExplanation: parsed.didacticExplanation,
      bizusAndMnemonics: parsed.bizusAndMnemonics || [],
      practicalExamples: parsed.practicalExamples || [],
      examTrapAlert: parsed.examTrapAlert || "",
      retentionQuestion: parsed.retentionQuestion || "",
      expectedShortAnswer: parsed.expectedShortAnswer || "",
      generatedAt: new Date().toISOString(),
      source: "gemini",
    };

    return NextResponse.json({ lesson });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao gerar aula tática via Gemini.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
