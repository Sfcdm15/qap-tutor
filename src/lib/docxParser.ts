import JSZip from "jszip";
import mammoth from "mammoth";
import type { ContentBlock, NotebookTopic, SubjectName } from "@/types/qap";

export interface RawDocxElement {
  order: number;
  type: "paragraph" | "table" | "image";
  text?: string;
  imageBase64?: string;
  mimeType?: string;
  imageName?: string;
}

export interface ParsedDocxResult {
  elements: RawDocxElement[];
  totalParagraphs: number;
  totalTables: number;
  totalImages: number;
}

const SUBJECT_HEADER_PATTERNS: Array<{ subject: SubjectName; regex: RegExp }> = [
  {
    subject: "Direito Constitucional",
    regex: /^(direito\s+constitucional|poder\s+judici[aá]rio|direitos\s+sociais|direitos\s+pol[ií]ticos|administra[cç][aã]o\s+p[uú]blica|art\.\s*144|seguran[cç]a\s+p[uú]blica)$/i,
  },
  {
    subject: "História de Pernambuco",
    regex: /^(hist[oó]ria\s+de\s+pernambuco|recife\s+e\s+olinda|invas[oõ]es\s+holandesas|revolu[cç][aã]o\s+pernambucana|confedera[cç][aã]o\s+do\s+equador|revolu[cç][aã]o\s+praieira)$/i,
  },
  {
    subject: "Direitos Humanos",
    regex: /^(direitos\s+humanos|declara[cç][aã]o\s+universal|dudh|a\s+carta\s+magna|m[ií]nimo\s+existencial|direitos\s+humanos\s+vs\s+fundamentais)$/i,
  },
  {
    subject: "Legislação Especial",
    regex: /^(legisla[cç][aã]o\s+especial|lei\s+de\s+drogas|lei\s+de\s+abuso\s+de\s+autoridade|crimes\s+hediondos|crimes\s+ambientais|estatuto\s+dos\s+policiais\s+militares)/i,
  },
  {
    subject: "Informática",
    regex: /^(inform[aá]tica|excel|word|powerpoint|windows|tipos\s+de\s+backups?|sistema\s+e\s+seguran[cç]a|seguran[cç]a\s+da\s+informa[cç][aã]o)$/i,
  },
];

const SUBJECT_KEYWORDS: Record<Exclude<SubjectName, "Outros">, RegExp[]> = {
  "Direito Constitucional": [
    /\b(cf\/88|crfb|constitui[cç][aã]o\s+federal|stf|stj|cnj|tst|stm|tse|tcu|senado\s+federal|c[aâ]mara\s+dos\s+deputados|medida\s+provis[oó]ria|estado\s+de\s+defesa|estado\s+de\s+s[ií]tio|habeas\s+corpus|habeas\s+data|mandado\s+de\s+seguran[cç]a|mandado\s+de\s+injun[cç][aã]o|a[cç][aã]o\s+popular|limpe|improbidade|rpps|rgps|minist[eé]rio\s+p[uú]blico|cnmp|art\.\s*(1|5|6|7|8|14|15|37|39|40|53|70|80|84|92|93|103|129|136|138|142|144)º?)\b/i,
  ],
  "História de Pernambuco": [
    /\b(pernambuco|olinda|recife|nassau|maur[ií]cio\s+de\s+nassau|duarte\s+coelho|frei\s+caneca|padre\s+miguelinho|guararapes|mascates|praieira|gabirus|beberibe|suassunas|calabar|wic|companhia\s+das\s+[ií]ndias|kahal\s+zur\s+israel|cinco\s+pontas|forte\s+do\s+brum|friburgo|xucuru|rosismo|iphan|maracatu|frevo|bacamarte|bolo\s+souza\s+le[aã]o|confedera[cç][aã]o\s+do\s+equador|1817|1824|1848|1630|1654)\b/i,
  ],
  "Direitos Humanos": [
    /\b(direitos\s+humanos|dudh|declara[cç][aã]o\s+universal|pacto\s+de\s+s[aã]o\s+jos[eé]|supralegal|rito\s+especial|carta\s+magna|m[ií]nimo\s+existencial|reserva\s+do\s+poss[ií]vel|efic[aá]cia\s+vertical|efic[aá]cia\s+horizontal|efic[aá]cia\s+diagonal|cidh|corte\s+interamericana|oea|onu|historicidade|inalienabilidade|indivisibilidade|imprescritibilidade|universalidade|1[ªa]\s+gera[cç][aã]o|2[ªa]\s+gera[cç][aã]o|3[ªa]\s+gera[cç][aã]o)\b/i,
  ],
  "Legislação Especial": [
    /\b(lei\s+de\s+drogas|11\.343|sisnad|conad|interna[cç][aã]o\s+involunt[aá]ria|abuso\s+de\s+autoridade|13\.869|crimes\s+hediondos|3th|equiparados|crimes\s+ambientais|estatuto\s+dos\s+policiais\s+militares|agrega[cç][aã]o|deser[cç][aã]o|extravio|revers[aã]o|excedente|nota\s+de\s+culpa|furto\s+com\s+explosivo|efeitos\s+extrapenais)\b/i,
  ],
  Informática: [
    /\b(inform[aá]tica|cidan|c\.i\.d\.a\.n|confidencialidade|integridade|disponibilidade|autenticidade|n[aã]o[\s-]rep[uú]dio|adware|trojan|spyware|ransomware|worm|rootkit|keylogger|scareware|botnet|ddos|firewall|proxy|ids|ips|hash|sha-256|raid\s*1|assinatura\s+digital|icp|excel|libreoffice|calc|procv|proch|somarproduto|cont\.se|cont\.n[uú]m|word|powerpoint|slide\s+mestre|backup\s+incremental|backup\s+diferencial|windows\s+10|windows\s+11|ctrl\s*\+|win\s*\+|msconfig|desfragmentar|lixeira|caracteres\s+proibidos|sabida)\b/i,
  ],
};

function guessMimeType(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".bmp")) return "image/bmp";
  return "image/png";
}

function getAllElementsByLocalName(node: Element | Document, localName: string): Element[] {
  const result: Element[] = [];
  const all = node.getElementsByTagName("*");
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (el.localName === localName) {
      result.push(el);
    }
  }
  return result;
}

function extractParagraphText(pEl: Element): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === 1) {
      const el = node as Element;
      const ln = el.localName;
      if (ln === "t") {
        parts.push(el.textContent || "");
        return;
      }
      if (ln === "tab") {
        parts.push(" ");
        return;
      }
      if (ln === "br" || ln === "cr") {
        parts.push("\n");
        return;
      }
      for (let i = 0; i < el.childNodes.length; i++) {
        walk(el.childNodes[i]);
      }
    }
  };
  walk(pEl);
  return parts
    .join("")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractImageRelIds(el: Element): string[] {
  const ids: string[] = [];
  const blips = getAllElementsByLocalName(el, "blip");
  for (const blip of blips) {
    const embed =
      blip.getAttribute("r:embed") ||
      blip.getAttributeNS(
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
        "embed"
      );
    if (embed && !ids.includes(embed)) ids.push(embed);
  }
  const vImages = getAllElementsByLocalName(el, "imagedata");
  for (const vImg of vImages) {
    const rid =
      vImg.getAttribute("r:id") ||
      vImg.getAttributeNS(
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
        "id"
      );
    if (rid && !ids.includes(rid)) ids.push(rid);
  }
  return ids;
}

function extractTableText(tblEl: Element): string {
  const rows = Array.from(tblEl.childNodes).filter(
    (n) => n.nodeType === 1 && (n as Element).localName === "tr"
  ) as Element[];

  const lines: string[] = [];
  for (const row of rows) {
    const cells = Array.from(row.childNodes).filter(
      (n) => n.nodeType === 1 && (n as Element).localName === "tc"
    ) as Element[];
    const cellTexts = cells.map((cell) => {
      const ps = getAllElementsByLocalName(cell, "p");
      return ps
        .map((p) => extractParagraphText(p))
        .filter(Boolean)
        .join(" / ");
    });
    if (cellTexts.some((t) => t.trim().length > 0)) {
      lines.push(cellTexts.join(" | "));
    }
  }
  return lines.join("\n").trim();
}

/**
 * Parses a .docx file keeping EXACT sequential order between paragraphs,
 * tables, and embedded images via JSZip + internal XML. Uses Mammoth.js as fallback.
 */
export async function parseDocxSequentially(arrayBuffer: ArrayBuffer): Promise<ParsedDocxResult> {
  const zip = await JSZip.loadAsync(arrayBuffer);
  const docXmlFile = zip.file("word/document.xml");

  const elements: RawDocxElement[] = [];
  let order = 0;
  let totalParagraphs = 0;
  let totalTables = 0;
  let totalImages = 0;

  // Map relationships rId -> target path
  const relMap = new Map<string, string>();
  const relsFile = zip.file("word/_rels/document.xml.rels");
  if (relsFile) {
    const relsXml = await relsFile.async("string");
    const parser = new DOMParser();
    const relsDoc = parser.parseFromString(relsXml, "application/xml");
    const rels = getAllElementsByLocalName(relsDoc, "Relationship");
    for (const rel of rels) {
      const id = rel.getAttribute("Id");
      const target = rel.getAttribute("Target");
      if (id && target) {
        const normalized = target.startsWith("/")
          ? target.slice(1)
          : target.startsWith("word/")
          ? target
          : `word/${target.replace(/^\.\.\//, "")}`;
        relMap.set(id, normalized);
      }
    }
  }

  const pushImagesFromElement = async (el: Element) => {
    const relIds = extractImageRelIds(el);
    for (const rId of relIds) {
      const mediaPath = relMap.get(rId);
      if (!mediaPath) continue;
      const imgFile = zip.file(mediaPath);
      if (!imgFile) continue;

      // Skip vector metafile formats that Gemini vision may reject (wmf/emf)
      const lower = mediaPath.toLowerCase();
      if (lower.endsWith(".wmf") || lower.endsWith(".emf")) continue;

      const base64 = await imgFile.async("base64");
      elements.push({
        order: order++,
        type: "image",
        imageBase64: base64,
        mimeType: guessMimeType(mediaPath),
        imageName: mediaPath.split("/").pop() || `imagem_${totalImages + 1}`,
      });
      totalImages += 1;
    }
  };

  if (docXmlFile) {
    const docXml = await docXmlFile.async("string");
    const parser = new DOMParser();
    const doc = parser.parseFromString(docXml, "application/xml");
    const bodies = getAllElementsByLocalName(doc, "body");
    const body = bodies[0];

    if (body) {
      for (let i = 0; i < body.childNodes.length; i++) {
        const node = body.childNodes[i];
        if (node.nodeType !== 1) continue;
        const el = node as Element;
        const ln = el.localName;

        if (ln === "p") {
          const text = extractParagraphText(el);
          if (text) {
            elements.push({
              order: order++,
              type: "paragraph",
              text,
            });
            totalParagraphs += 1;
          }
          await pushImagesFromElement(el);
        } else if (ln === "tbl") {
          const tableText = extractTableText(el);
          if (tableText) {
            elements.push({
              order: order++,
              type: "table",
              text: `[TABELA]\n${tableText}`,
            });
            totalTables += 1;
          }
          await pushImagesFromElement(el);
        } else if (ln === "sdt") {
          // Structured document tags (content controls)
          const text = extractParagraphText(el);
          if (text) {
            elements.push({
              order: order++,
              type: "paragraph",
              text,
            });
            totalParagraphs += 1;
          }
          await pushImagesFromElement(el);
        }
      }
    }
  }

  // Fallback with Mammoth.js if XML extraction yielded no text
  if (totalParagraphs === 0 && totalTables === 0) {
    try {
      const mammothRes = await mammoth.extractRawText({ arrayBuffer });
      const lines = mammothRes.value
        .split(/\n+/)
        .map((l) => l.trim())
        .filter(Boolean);
      for (const line of lines) {
        elements.push({
          order: order++,
          type: "paragraph",
          text: line,
        });
        totalParagraphs += 1;
      }
    } catch {
      // keep what we have
    }
  }

  return {
    elements,
    totalParagraphs,
    totalTables,
    totalImages,
  };
}

export function detectExplicitSubjectHeader(text: string): SubjectName | null {
  const clean = text.replace(/[:\-–—_]+$/g, "").trim();
  if (clean.length > 70) return null;
  for (const item of SUBJECT_HEADER_PATTERNS) {
    if (item.regex.test(clean)) {
      return item.subject;
    }
  }
  return null;
}

export function classifySubject(text: string, currentSectionSubject?: SubjectName): SubjectName {
  const headerHit = detectExplicitSubjectHeader(text);
  if (headerHit) return headerHit;

  let bestSubject: SubjectName = currentSectionSubject || "Outros";
  let bestScore = 0;

  (Object.keys(SUBJECT_KEYWORDS) as Array<Exclude<SubjectName, "Outros">>).forEach((subject) => {
    let score = 0;
    for (const rx of SUBJECT_KEYWORDS[subject]) {
      const matches = text.match(new RegExp(rx.source, "gi"));
      if (matches) score += matches.length;
    }
    if (score > bestScore) {
      bestScore = score;
      bestSubject = subject;
    }
  });

  if (bestScore === 0 && currentSectionSubject) {
    return currentSectionSubject;
  }

  return bestSubject;
}

function extractBizusFromText(text: string): string[] {
  const bizus: string[] = [];
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    if (
      /\b(bizu|macete|mnem[oô]nico|gatilho|pegadinha|rasteira|aten[cç][aã]o|n[aã]o\s+confunda|regra\s+de\s+ouro)\b/i.test(
        line
      ) ||
      /([A-Z]{2,}-[A-Z]{2,}|=>|→)/.test(line)
    ) {
      if (line.length >= 10 && line.length <= 260 && !bizus.includes(line)) {
        bizus.push(line);
      }
    }
  }
  return bizus.slice(0, 8);
}

function buildTopicTitle(blocks: ContentBlock[], subject: SubjectName, index: number): string {
  for (const b of blocks) {
    const firstLine = b.text.split("\n")[0]?.replace(/^\[TABELA\]\s*/i, "").trim() || "";
    if (firstLine.length >= 6 && firstLine.length <= 86 && !detectExplicitSubjectHeader(firstLine)) {
      return firstLine.replace(/[:.]+$/, "");
    }
  }
  const fallbackSnippet = blocks[0]?.text.slice(0, 65).trim() || `Bloco ${index + 1}`;
  return `${subject} — ${fallbackSnippet}${fallbackSnippet.length >= 65 ? "..." : ""}`;
}

/**
 * Unifies ordered paragraphs, tables, and OCR blocks into structured NotebookTopics
 * WITHOUT omitting or summarizing any content.
 */
export function buildNotebookTopicsFromBlocks(blocks: ContentBlock[]): NotebookTopic[] {
  const topics: NotebookTopic[] = [];
  let activeSectionSubject: SubjectName = "Outros";

  let currentBlocks: ContentBlock[] = [];
  let currentCharCount = 0;
  let currentSubject: SubjectName = "Outros";
  const MAX_TOPIC_CHARS = 1850;
  const now = new Date().toISOString();

  const flush = () => {
    if (currentBlocks.length === 0) return;
    const rawText = currentBlocks
      .filter((b) => b.type !== "image_ocr")
      .map((b) => b.text)
      .join("\n\n")
      .trim();
    const ocrNotes = currentBlocks
      .filter((b) => b.type === "image_ocr")
      .map((b) => b.text.trim())
      .filter(Boolean);

    const unifiedForClassify = [rawText, ...ocrNotes].join("\n");
    const finalSubject = classifySubject(unifiedForClassify, currentSubject);
    const bizus = extractBizusFromText(unifiedForClassify);

    topics.push({
      id: `topic-${Date.now()}-${topics.length}-${Math.random().toString(36).slice(2, 7)}`,
      title: buildTopicTitle(currentBlocks, finalSubject, topics.length),
      subject: finalSubject,
      status: "revisao",
      rawText: rawText || ocrNotes.join("\n\n"),
      ocrNotes,
      bizus,
      blocks: [...currentBlocks],
      createdAt: now,
      updatedAt: now,
    });

    currentBlocks = [];
    currentCharCount = 0;
  };

  for (const block of blocks) {
    const headerSubject = detectExplicitSubjectHeader(block.text);
    if (headerSubject) {
      flush();
      activeSectionSubject = headerSubject;
      currentSubject = headerSubject;
      continue;
    }

    const blockSubject = classifySubject(block.text, activeSectionSubject);

    // Start new topic if subject clearly shifted or topic size reached threshold
    const isShortHeading =
      block.type === "paragraph" &&
      block.text.length >= 4 &&
      block.text.length <= 68 &&
      (block.text === block.text.toUpperCase() || /^(art\.|lei\s|cap[ií]tulo|\d+\.\s+[A-Z])/i.test(block.text));

    if (
      currentBlocks.length > 0 &&
      (currentCharCount + block.text.length > MAX_TOPIC_CHARS ||
        (blockSubject !== currentSubject && currentCharCount > 400) ||
        (isShortHeading && currentCharCount > 650))
    ) {
      flush();
    }

    if (currentBlocks.length === 0) {
      currentSubject = blockSubject;
    }

    currentBlocks.push(block);
    currentCharCount += block.text.length;
  }

  flush();
  return topics;
}

/**
 * Converts manually pasted study text into structured NotebookTopics.
 */
export function parseManualTextToBlocks(text: string): ContentBlock[] {
  const chunks = text
    .split(/\n{2,}/)
    .map((c) => c.trim())
    .filter(Boolean);

  return chunks.map((chunk, idx) => ({
    id: `manual-${idx}-${Date.now()}`,
    order: idx,
    type: chunk.includes("|") && chunk.includes("\n") ? "table" : "paragraph",
    text: chunk,
  }));
}
