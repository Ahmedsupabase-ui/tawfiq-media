const normalize = (text) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u064B-\u065Fـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export function classifyPost(message) {
  const text = " " + normalize(String(message || "")) + " ";
  const rules = [
    {
      id: "cat-sports",
      words: [
        "رياضة",
        "المنتخب",
        "كرة القدم",
        "مباراة",
        "كرة السلة",
        "رياضي",
        "رياضية",
        "المرابطون",
        "المنتخبات",
        "كأس",
        "الدوري",
        "بطولة",
        "sport",
        "football",
        "match",
        "équipe nationale",
        "championnat",
      ],
    },
    {
      id: "cat-economy",
      words: [
        "اقتصاد",
        "اقتصادية",
        "البنك المركزي",
        "سعر الصرف",
        "استثمار",
        "تجارة",
        "أسعار",
        "ميزانية",
        "emploi",
        "économie",
        "banque",
        "investissement",
        "commerce",
        "prix",
        "budget",
      ],
    },
    {
      id: "cat-politics",
      words: [
        "سياسة",
        "سياسي",
        "الرئيس",
        "الوزير",
        "الحكومة",
        "البرلمان",
        "الجمعية الوطنية",
        "انتخابات",
        "سيادة",
        "politique",
        "président",
        "ministre",
        "gouvernement",
        "parlement",
        "élection",
      ],
    },
    {
      id: "cat-education",
      words: [
        "تعليم",
        "مدرسة",
        "جامعة",
        "طلاب",
        "تلاميذ",
        "امتحان",
        "البكالوريا","العام الجامعي","الجامعة","الطلاب","الجامعات","نتائج البكالوريا","شهادة ختم الدروس","التسجيل الجامعي","المدارس","المنح الجامعية",
        "التعليم",
        "éducation",
        "école",
        "université",
        "étudiants",
        "examen",
        "concours",
      ],
    },
    {
      id: "cat-culture",
      words: [
        "ثقافة",
        "ثقافي",
        "كتاب",
        "مهرجان",
        "فن",
        "موسيقى",
        "شعر",
        "culture",
        "livre",
        "festival",
        "art",
        "musique",
        "poésie",
      ],
    },
    {
      id: "cat-investigations",
      words: [
        "تحقيق",
        "تحقيقات",
        "ملف خاص",
        "تقرير معمق",
        "استقصائي",
        "enquête",
        "investigation",
        "dossier",
        "reportage approfondi",
      ],
    },
    {
      id: "cat-international",
      words: [
        "غرب إفريقيا",
        "السنغال",
        "كولاخ",
        "دولي",
        "دولية",
        "العالم",
        "الأمم المتحدة",
        "مجلس الأمن",
        "غزة",
        "فلسطين",
        "أوكرانيا",
        "international",
        "monde",
        "onu",
        "conseil de sécurité",
        "gaza",
        "palestine",
        "ukraine",
      ],
    },
    {
      id: "cat-society",
      words: [
        "انتهاك الخصوصية","حرية الصحافة","حرية التعبير","الخصوصية",
        "الصحافة",
        "العمل الصحفي",
        "مجتمع",
        "اجتماعي",
        "صحة",
        "مستشفى",
        "حريق",
        "حادث",
        "سكان",
        "مواطنون",
        "حملة",
        "société",
        "social",
        "santé",
        "hôpital",
        "incendie",
        "accident",
        "habitants",
      ],
    },
  ];
  let best = { id: "cat-national", score: 0 };
  for (const rule of rules) {
    const score = rule.words.reduce((total, word) => {
      const term = normalize(word);
      const forms = /^[ء-ي]/.test(term) ? ["", "ال", "و", "وال", "ب", "بال", "لل", "ل"] : [""];
      return (
        total +
        (forms.some((prefix) => text.includes(" " + prefix + term + " ")) ? (term.includes(" ") ? 3 : 1) : 0)
      );
    }, 0);
    if (score > best.score) best = { id: rule.id, score };
  }
  return best.id;
}

export const MAX_PHOTOS = 300;
export const MAX_TEXT = 100000;
export const MAX_VIDEO = 40 * 1024 * 1024;
export const VIDEO_TYPES = new Map([
  ["video/mp4", "mp4"],
  ["video/webm", "webm"],
  ["video/quicktime", "mov"],
]);
export const PHOTO_TYPES = ["image/jpeg", "image/webp", "image/png", "image/avif", "image/gif"];

export function fileProblem(file) {
  if (!file || !file.size) return "invalid_attachment";
  if (VIDEO_TYPES.has(file.type)) return file.size > MAX_VIDEO ? "video_too_large" : null;
  if (!PHOTO_TYPES.includes(file.type)) return "invalid_attachment";
  return file.size > 12 * 1024 * 1024 ? "media_file_too_large" : null;
}

function shorten(text, limit) {
  if (text.length <= limit) return text;
  const part = text.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, "");
  const boundary = part.lastIndexOf(" ");
  return (boundary > limit / 2 ? part.slice(0, boundary) : part).trimEnd() + "…";
}

// Keep the editor's body intact. Strip social formatting only in generated display copy.
export function editorialText(value) {
  return value
    .replace(/^\s*#(?:وصلنا|تابعونا|متابعة|صور|فيديو)\s*\n(?=\s*\S)/u, "")
    .replace(/(^|\s)#(?=[\p{L}\p{N}])/gu, "$1")
    .replace(/([a-zA-Z])([ء-ي])/g, "$1 $2")
    .replace(/([ء-ي])([a-zA-Z])/g, "$1 $2")
    .replace(/(^|\s)([\p{L}]+(?:_[\p{L}]+)+)(?=\s|$)/gu, (word) => word.replaceAll("_", " "))
    .trim();
}

export function describePost(value) {
  const text = editorialText(value) || value.trim();
  const line = text.split(/\r?\n/, 1)[0].trim().replace(/\s+/g, " ");
  const sentence = line.split(/(?<=[.؟!?])\s+/, 1)[0];
  const title = shorten(sentence.length < 8 ? line : sentence, 145);
  const compact = text.split(/\n\s*تابعونا(?:\s|$)/)[0].replace(/\s+/g, " ");
  const continuation = compact.startsWith(title)
    ? compact.slice(title.length)
    : compact.slice(title.length - 1);
  const excerpt = shorten(continuation.trim(), 210);
  return { title, excerpt, category: classifyPost(text).replace(/^cat-/, "") };
}

export function displayPost({legacy_intro, ...row}) {
  const raw = row.body || legacy_intro;
  if (!raw || row.slug !== "post-" + row.id || !row.title?.startsWith("#")) return row;
  const first = raw.split(/\r?\n/,1)[0].replace(/\s+/g," ").trim();
  // Older automatic titles were capped at 110 characters. Keep manually edited headlines.
  if (first !== row.title.trim() && !(row.title.endsWith("…") && first.startsWith(row.title.slice(0,-1)))) return row;
  const {title, excerpt} = describePost(raw);
  return {...row, title, excerpt:excerpt || null};
}
