import { NextResponse } from "next/server";
import { callGeminiFlash, extractJsonSafely, resolveGeminiApiKey } from "@/lib/geminiServer";
import type { ReadinessStatus } from "@/types/qap";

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
      action: "generate" | "evaluate";
      questionType?: "aberta" | "certo_errado";
      topicTitle: string;
      subject: string;
      rawText: string;
      ocrNotes?: string[];
      bizus?: string[];
      question?: string;
      expectedKeyPoints?: string;
      studentAnswer?: string;
    };

    if (body.action === "generate") {
      const qType = body.questionType || "aberta";
      const prompt = `
Você é um Examinador de Banca em uma Sabatina Oral (Active Recall) do QAP Tutor.
MATÉRIA: ${body.subject}
TÓPICO: ${body.topicTitle}
CONTEÚDO DO CADERNO DE ERROS DO ALUNO:
${body.rawText}
${body.ocrNotes?.length ? `OCR: ${body.ocrNotes.join("\n")}` : ""}

Crie UMA pergunta ${
        qType === "certo_errado"
          ? "de CERTO ou ERRADO (estilo banca, podendo conter uma pegadinha clássica ou assertiva fiel) pedindo ao aluno para dizer se está certo ou errado e justificar"
          : "ABERTA e direta exigindo que o aluno explique o conceito, prazo, exceção ou bizu com as próprias palavras"
      }.
Escreva de forma natural para ser falada em voz alta (sem markdown).

Retorne EXCLUSIVAMENTE JSON válido:
{
  "question": "Pergunta falada pelo examinador",
  "expectedKeyPoints": "Gabarito completo com os pontos obrigatórios que o aluno precisa citar"
}
`;

      const raw = await callGeminiFlash({
        apiKey,
        expectJson: true,
        temperature: 0.5,
        parts: [{ text: prompt }],
      });
      const parsed = extractJsonSafely<{ question: string; expectedKeyPoints: string }>(raw);
      return NextResponse.json(parsed);
    }

    // action === "evaluate"
    const evalPrompt = `
Você é o Examinador Tático de Sabatina Oral do QAP Tutor avaliando a resposta do aluno.
MATÉRIA: ${body.subject}
TÓPICO: ${body.topicTitle}
CADERNO DO ALUNO: ${body.rawText}
BIZUS: ${(body.bizus || []).join(" | ")}
PERGUNTA FEITA: ${body.question}
GABARITO ESPERADO: ${body.expectedKeyPoints}
RESPOSTA DO ALUNO: "${body.studentAnswer}"

Avalie com rigor didático e encorajamento tático (sem markdown, texto limpo para voz):
- verdict: "correto" (acertou o núcleo e justificativa), "parcial" (acertou parte mas faltou detalhe/exceção) ou "incorreto" (errou ou fugiu do ponto).
- correction: Feedback direto em áudio explicando o que acertou, corrigindo o que faltou e fixando a regra exata.
- bizuReinforcement: O bizu/mnemônico mais forte para nunca mais errar isso na prova.
- suggestedStatus: "dominado" se correto, "revisao" se parcial, "critico" se incorreto.

Retorne EXCLUSIVAMENTE JSON válido:
{
  "verdict": "correto" | "parcial" | "incorreto",
  "correction": "...",
  "bizuReinforcement": "...",
  "suggestedStatus": "dominado" | "revisao" | "critico"
}
`;

    const raw = await callGeminiFlash({
      apiKey,
      expectJson: true,
      temperature: 0.3,
      parts: [{ text: evalPrompt }],
    });

    const parsed = extractJsonSafely<{
      verdict: "correto" | "parcial" | "incorreto";
      correction: string;
      bizuReinforcement: string;
      suggestedStatus: ReadinessStatus;
    }>(raw);

    return NextResponse.json(parsed);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro na sabatina oral via Gemini.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
