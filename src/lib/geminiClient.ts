import type {
  Flashcard,
  LessonScript,
  NotebookTopic,
  ReadinessStatus,
  SabatinaTurn,
} from "@/types/qap";

function buildHeaders(apiKey?: string): HeadersInit {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey?.trim()) {
    headers["x-gemini-api-key"] = apiKey.trim();
  }
  return headers;
}

/**
 * Strict Image OCR via Gemini 2.5 Flash
 */
export async function runStrictImageOcr(params: {
  imageBase64: string;
  mimeType: string;
  imageName: string;
  apiKey?: string;
}): Promise<{ text: string; usedGemini: boolean; warning?: string }> {
  try {
    const res = await fetch("/api/gemini/ocr", {
      method: "POST",
      headers: buildHeaders(params.apiKey),
      body: JSON.stringify({
        imageBase64: params.imageBase64,
        mimeType: params.mimeType,
        imageName: params.imageName,
      }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return {
        text: `[OCR PENDENTE — ${params.imageName}] Configure sua chave Gemini 2.5 Flash nas Configurações (ícone de engrenagem) para transcrever automaticamente esta imagem.`,
        usedGemini: false,
        warning: data.error || "Chave Gemini ausente",
      };
    }

    const data = (await res.json()) as { text: string };
    return { text: data.text || "", usedGemini: true };
  } catch {
    return {
      text: `[OCR OFFLINE — ${params.imageName}] Imagem preservada na posição original.`,
      usedGemini: false,
      warning: "Falha de conexão com a API Gemini",
    };
  }
}

/**
 * Generate full 4-part spoken tactical lesson for a topic
 */
export async function generateTacticalLesson(
  topic: NotebookTopic,
  apiKey?: string
): Promise<LessonScript> {
  try {
    const res = await fetch("/api/gemini/lesson", {
      method: "POST",
      headers: buildHeaders(apiKey),
      body: JSON.stringify({
        topicId: topic.id,
        title: topic.title,
        subject: topic.subject,
        rawText: topic.rawText,
        ocrNotes: topic.ocrNotes,
        bizus: topic.bizus,
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as { lesson: LessonScript };
      if (data.lesson) return data.lesson;
    }
  } catch {
    // Fall back to rich local didactic generator below
  }

  return buildLocalFallbackLesson(topic);
}

/**
 * Chunked flashcard generation covering 100% of a topic's content
 */
export async function generateFlashcardsForTopic(
  topic: NotebookTopic,
  apiKey?: string,
  extraMode = false
): Promise<{ cards: Flashcard[]; usedGemini: boolean }> {
  try {
    const res = await fetch("/api/gemini/flashcards", {
      method: "POST",
      headers: buildHeaders(apiKey),
      body: JSON.stringify({
        topicId: topic.id,
        title: topic.title,
        subject: topic.subject,
        rawText: topic.rawText,
        ocrNotes: topic.ocrNotes,
        bizus: topic.bizus,
        extraMode,
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        cards: Array<{
          type: "pergunta" | "certo_errado" | "prazo_formula_bizu";
          front: string;
          back: string;
          bizu: string;
          example: string;
        }>;
      };
      if (Array.isArray(data.cards) && data.cards.length > 0) {
        const now = new Date().toISOString();
        return {
          usedGemini: true,
          cards: data.cards.map((c, idx) => ({
            id: `fc-${topic.id}-${Date.now()}-${idx}`,
            topicId: topic.id,
            subject: topic.subject,
            type: c.type || "pergunta",
            front: c.front,
            back: c.back,
            bizu: c.bizu || topic.bizus[0] || "Revise a palavra-chave central do dispositivo.",
            example: c.example || "Aplicação direta em questões objetivas de concurso.",
            status: "revisao",
            reviewCount: 0,
            createdAt: now,
          })),
        };
      }
    }
  } catch {
    // fallback below
  }

  return {
    usedGemini: false,
    cards: buildLocalFallbackCards(topic),
  };
}

/**
 * Real-time PTT doubt answer during a voice lesson (Barge-in)
 */
export async function askInstructorDoubt(params: {
  topic: NotebookTopic;
  question: string;
  lessonContext?: string;
  apiKey?: string;
}): Promise<{ answer: string; usedGemini: boolean }> {
  try {
    const res = await fetch("/api/gemini/chat", {
      method: "POST",
      headers: buildHeaders(params.apiKey),
      body: JSON.stringify({
        topicTitle: params.topic.title,
        subject: params.topic.subject,
        rawText: params.topic.rawText,
        ocrNotes: params.topic.ocrNotes,
        lessonContext: params.lessonContext || "",
        question: params.question,
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as { answer: string };
      if (data.answer) return { answer: data.answer, usedGemini: true };
    }
  } catch {
    // fallback
  }

  const bizuHint = params.topic.bizus[0]
    ? ` Lembra do bizu do seu caderno: ${params.topic.bizus[0]}.`
    : "";
  return {
    usedGemini: false,
    answer: `Boa pergunta! Sobre "${params.topic.title}", olha o ponto principal no seu caderno de ${params.topic.subject}: ${params.topic.rawText.slice(
      0,
      340
    )}.${bizuHint} Ficou mais claro assim? Posso continuar a aula de onde a gente parou?`,
  };
}

/**
 * Sabatina Oral: generate examiner question or evaluate student answer
 */
export async function requestSabatinaQuestion(
  topic: NotebookTopic,
  questionType: "aberta" | "certo_errado",
  apiKey?: string
): Promise<Pick<SabatinaTurn, "question" | "expectedKeyPoints" | "questionType">> {
  try {
    const res = await fetch("/api/gemini/sabatina", {
      method: "POST",
      headers: buildHeaders(apiKey),
      body: JSON.stringify({
        action: "generate",
        questionType,
        topicTitle: topic.title,
        subject: topic.subject,
        rawText: topic.rawText,
        ocrNotes: topic.ocrNotes,
        bizus: topic.bizus,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        question: string;
        expectedKeyPoints: string;
      };
      if (data.question) {
        return {
          questionType,
          question: data.question,
          expectedKeyPoints: data.expectedKeyPoints,
        };
      }
    }
  } catch {
    // fallback
  }

  if (questionType === "certo_errado") {
    return {
      questionType,
      question: `Julgue o item sobre ${topic.title} (${topic.subject}) — CERTO ou ERRADO e justifique: "${topic.rawText
        .split("\n")[0]
        ?.slice(0, 180)}"`,
      expectedKeyPoints: topic.rawText.slice(0, 420),
    };
  }
  return {
    questionType,
    question: `Sabatina Oral de ${topic.subject}: Explique com suas palavras o fundamento, a regra principal e o bizu de "${topic.title}".`,
    expectedKeyPoints: topic.rawText.slice(0, 420),
  };
}

export async function evaluateSabatinaAnswer(params: {
  topic: NotebookTopic;
  question: string;
  expectedKeyPoints: string;
  studentAnswer: string;
  apiKey?: string;
}): Promise<{
  verdict: "correto" | "parcial" | "incorreto";
  correction: string;
  bizuReinforcement: string;
  suggestedStatus: ReadinessStatus;
}> {
  try {
    const res = await fetch("/api/gemini/sabatina", {
      method: "POST",
      headers: buildHeaders(params.apiKey),
      body: JSON.stringify({
        action: "evaluate",
        topicTitle: params.topic.title,
        subject: params.topic.subject,
        rawText: params.topic.rawText,
        bizus: params.topic.bizus,
        question: params.question,
        expectedKeyPoints: params.expectedKeyPoints,
        studentAnswer: params.studentAnswer,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        verdict: "correto" | "parcial" | "incorreto";
        correction: string;
        bizuReinforcement: string;
        suggestedStatus: ReadinessStatus;
      };
      if (data.correction) return data;
    }
  } catch {
    // fallback
  }

  const answerNorm = params.studentAnswer.toLowerCase();
  const keyWords = params.expectedKeyPoints
    .toLowerCase()
    .split(/[^a-zà-ú0-9]+/i)
    .filter((w) => w.length >= 5)
    .slice(0, 14);
  const hits = keyWords.filter((w) => answerNorm.includes(w)).length;
  const ratio = keyWords.length > 0 ? hits / keyWords.length : 0;

  const verdict = ratio >= 0.4 ? "correto" : ratio >= 0.18 ? "parcial" : "incorreto";
  const suggestedStatus: ReadinessStatus =
    verdict === "correto" ? "dominado" : verdict === "parcial" ? "revisao" : "critico";

  return {
    verdict,
    correction:
      verdict === "correto"
        ? `QAP! Resposta alinhada ao padrão de prova. Pontos-chave confirmados: ${params.expectedKeyPoints.slice(0, 260)}.`
        : `Atenção na revisão deste ponto! Gabarito esperado pelo caderno: ${params.expectedKeyPoints.slice(0, 320)}. Reforce os termos exatos cobrados pela banca.`,
    bizuReinforcement:
      params.topic.bizus[0] || `Associe "${params.topic.title}" diretamente à regra central do caderno.`,
    suggestedStatus,
  };
}

function buildLocalFallbackLesson(topic: NotebookTopic): LessonScript {
  const combinedOcr = topic.ocrNotes.length > 0 ? ` Além disso, olha o que temos nas anotações das suas imagens: ${topic.ocrNotes.join(". ")}` : "";
  return {
    topicId: topic.id,
    didacticExplanation: `Vamos entender com calma "${topic.title}", em ${topic.subject}. Mais importante do que decorar palavras soltas é compreender a lógica da regra para acertar qualquer questão da banca. ${topic.rawText}${combinedOcr}`,
    bizusAndMnemonics:
      topic.bizus.length > 0
        ? topic.bizus
        : [
            `Guarde as palavras-chave de "${topic.title}" associando sempre a um exemplo prático do dia a dia.`,
          ],
    practicalExamples: [
      `Na prática de prova, a banca costuma montar uma historinha envolvendo ${topic.title} tentando inverter a regra principal ou trocar prazos e competências. Aplicando o critério do seu caderno, você acerta direto.`,
    ],
    examTrapAlert: `Fique ligado na pegadinha clássica: a banca adora trocar palavras como "sempre", "exclusivamente" ou "obrigatório" por "facultativo", além de misturar prazos e órgãos em ${topic.title}.`,
    retentionQuestion: `Antes de avançarmos, me diz com suas palavras qual é a regra principal e a maior pegadinha sobre "${topic.title}"?`,
    expectedShortAnswer: topic.bizus[0] || topic.rawText.slice(0, 180),
    generatedAt: new Date().toISOString(),
    source: "local",
  };
}

function buildLocalFallbackCards(topic: NotebookTopic): Flashcard[] {
  const now = new Date().toISOString();
  const paragraphs = [
    ...topic.rawText.split(/\n{2,}/).map((p) => p.trim()),
    ...topic.ocrNotes.map((o) => o.trim()),
  ].filter((p) => p.length >= 20);

  const sourceList = paragraphs.length > 0 ? paragraphs : [topic.rawText];

  return sourceList.map((segment, idx) => {
    const cleanLine = segment.split("\n")[0]?.slice(0, 120) || topic.title;
    return {
      id: `fc-local-${topic.id}-${Date.now()}-${idx}`,
      topicId: topic.id,
      subject: topic.subject,
      type: idx % 3 === 1 ? "certo_errado" : idx % 3 === 2 ? "prazo_formula_bizu" : "pergunta",
      front:
        idx === 0
          ? `[${topic.title}] Qual a regra central e os detalhes cobrados em prova sobre este tópico?`
          : `[${topic.title} — Ponto ${idx + 1}] Explique ou valide o comando referente a: "${cleanLine}..."`,
      back: segment,
      bizu: topic.bizus[idx % Math.max(1, topic.bizus.length)] || `Revise os termos literais de ${topic.title}.`,
      example: `Caso cobrado em ${topic.subject}: atenção às exceções e prazos literais desse dispositivo.`,
      status: "revisao",
      reviewCount: 0,
      createdAt: now,
    };
  });
}
