export interface GeminiVoiceOption {
  id: string;
  name: string;
  gender: "Masculina" | "Feminina";
  style: string;
}

export const GEMINI_VOICE_OPTIONS: GeminiVoiceOption[] = [
  {
    id: "Orus",
    name: "Orus",
    gender: "Masculina",
    style: "Firme e didática (Instrutor Tático)",
  },
  {
    id: "Charon",
    name: "Charon",
    gender: "Masculina",
    style: "Grave, calma e informativa",
  },
  {
    id: "Puck",
    name: "Puck",
    gender: "Masculina",
    style: "Dinâmica, leve e envolvente",
  },
  {
    id: "Fenrir",
    name: "Fenrir",
    gender: "Masculina",
    style: "Marcante e motivadora",
  },
  {
    id: "Kore",
    name: "Kore",
    gender: "Feminina",
    style: "Firme, clara e objetiva",
  },
  {
    id: "Aoede",
    name: "Aoede",
    gender: "Feminina",
    style: "Suave, natural e fluida",
  },
  {
    id: "Zephyr",
    name: "Zephyr",
    gender: "Feminina",
    style: "Brilhante, acolhedora e clara",
  },
  {
    id: "Leda",
    name: "Leda",
    gender: "Feminina",
    style: "Jovem, expressiva e didática",
  },
];

export const DEFAULT_GEMINI_VOICE = "Orus";
