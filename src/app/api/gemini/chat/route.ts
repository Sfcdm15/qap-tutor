import { NextResponse } from "next/server";
import { callGeminiFlash, resolveGeminiApiKey } from "@/lib/geminiServer";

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
      topicTitle: string;
      subject: string;
      rawText: string;
      ocrNotes?: string[];
      lessonContext?: string;
      question: string;
    };

    const prompt = `
Você é um mentor experiente e acolhedor de concursos conversando por voz com seu aluno.
O aluno acabou de te chamar dizendo "Professor" para interromper a aula e tirar uma dúvida ao vivo.

MATÉRIA: ${body.subject}
TÓPICO ATUAL: ${body.topicTitle}
CADERNO DO ALUNO:
${body.rawText}
${body.ocrNotes?.length ? `OCR DE PRINTS: ${body.ocrNotes.join("\n")}` : ""}
${body.lessonContext ? `TRECHO DA AULA EM ANDAMENTO: ${body.lessonContext}` : ""}

DÚVIDA DO ALUNO:
"${body.question}"

INSTRUÇÕES DE RESPOSTA:
- Fale de forma muito natural, fluida, humana e direta em português brasileiro (como numa conversa real, sem robótica, sem símbolos markdown e sem usar a palavra "professor").
- Comece acolhendo rapidamente ("Ótima pergunta!", "Boa dúvida, olha só..."), esclareça o porquê da regra com um exemplo simples e ligue com o bizu do caderno se houver.
- Seja conciso (cerca de 3 a 5 frases fluidas para ser agradável de ouvir).
- OBRIGATÓRIO: Encerre perguntando de forma natural se ficou claro e se pode continuar a aula de onde pararam (ex.: "Ficou mais claro assim? Posso continuar a aula de onde a gente parou?").
`;

    const answer = await callGeminiFlash({
      apiKey,
      temperature: 0.55,
      parts: [{ text: prompt }],
    });

    return NextResponse.json({ answer });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao responder dúvida via Gemini.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
