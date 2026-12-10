/**
 * Server-side Gemini 2.5 Flash REST API helper.
 * Supports both process.env.GEMINI_API_KEY and optional x-gemini-api-key header,
 * with automatic 429 retry and model fallback.
 */

export interface GeminiPart {
  text?: string;
  inline_data?: {
    mime_type: string;
    data: string;
  };
}

export function resolveGeminiApiKey(req: Request): string | null {
  const headerKey = req.headers.get("x-gemini-api-key")?.trim();
  const envKey = process.env.GEMINI_API_KEY?.trim();
  const key = (headerKey || envKey || "").replace(/^["']|["']$/g, "");
  if (!key || key === "sua_chave_gemini_aqui") return null;
  return key;
}

async function fetchGeminiModel(
  model: string,
  params: {
    apiKey: string;
    systemInstruction?: string;
    parts: GeminiPart[];
    expectJson?: boolean;
    temperature?: number;
  }
): Promise<Response> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

  const body: Record<string, unknown> = {
    contents: [
      {
        role: "user",
        parts: params.parts,
      },
    ],
    generationConfig: {
      temperature: params.temperature ?? 0.45,
      ...(params.expectJson ? { responseMimeType: "application/json" } : {}),
    },
  };

  if (params.systemInstruction) {
    body.systemInstruction = {
      parts: [{ text: params.systemInstruction }],
    };
  }

  return fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function callGeminiFlash(params: {
  apiKey: string;
  systemInstruction?: string;
  parts: GeminiPart[];
  expectJson?: boolean;
  temperature?: number;
}): Promise<string> {
  const primaryModel = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const candidateModels =
    primaryModel === "gemini-2.5-flash"
      ? ["gemini-2.5-flash", "gemini-2.0-flash"]
      : [primaryModel, "gemini-2.5-flash", "gemini-2.0-flash"];

  let lastError = "Erro desconhecido na API Gemini.";

  for (const model of candidateModels) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await fetchGeminiModel(model, params);

      if (response.ok) {
        const json = (await response.json()) as {
          candidates?: Array<{
            content?: {
              parts?: Array<{ text?: string; thought?: boolean }>;
            };
          }>;
        };

        const text = json.candidates?.[0]?.content?.parts
          ?.filter((p) => !p.thought)
          ?.map((p) => p.text || "")
          .join("")
          .trim();

        if (!text) {
          throw new Error("Resposta vazia do modelo Gemini.");
        }
        return text;
      }

      const errBody = await response.text().catch(() => "");
      lastError = `Gemini (${model}) HTTP ${response.status}: ${errBody.slice(0, 260)}`;
      console.error("[QAP Tutor Gemini]", lastError);

      // Retry gently on rate limit or transient overload
      if ((response.status === 429 || response.status === 503) && attempt === 0) {
        await new Promise((r) => setTimeout(r, 1400));
        continue;
      }

      // If model not found (404), try next fallback model; otherwise stop retrying this model
      if (response.status === 404) {
        break;
      }
      throw new Error(lastError);
    }
  }

  throw new Error(lastError);
}

export function extractJsonSafely<T>(rawText: string): T {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error("Formato JSON inválido retornado pelo Gemini.");
  }
}
