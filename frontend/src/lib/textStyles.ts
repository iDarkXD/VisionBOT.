export type UnicodeFontId =
  | "plain"
  | "small_caps"
  | "bold_serif"
  | "bold_sans"
  | "sans_regular"
  | "italic_sans"
  | "bold_italic"
  | "bold_italic_sans"
  | "script_bold"
  | "script_light"
  | "fraktur"
  | "bold_fraktur"
  | "double_struck"
  | "monospace"
  | "circled"
  | "circled_filled"
  | "squared_filled"
  | "fullwidth";

export interface UnicodeFontDef {
  id: UnicodeFontId;
  label: string;
  preview: string;
}

const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LOWER = "abcdefghijklmnopqrstuvwxyz";
const DIGITS = "0123456789";

interface AlphabetSpec {
  upper: string[];
  lower: string[];
  digits?: string[];
}

function fromCodePoints(startUpper: number, startLower: number, startDigit?: number): AlphabetSpec {
  const upper = Array.from({ length: 26 }, (_, i) => String.fromCodePoint(startUpper + i));
  const lower = Array.from({ length: 26 }, (_, i) => String.fromCodePoint(startLower + i));
  const digits =
    startDigit !== undefined
      ? Array.from({ length: 10 }, (_, i) => String.fromCodePoint(startDigit + i))
      : undefined;
  return { upper, lower, digits };
}

const SMALL_CAPS_MAP: AlphabetSpec = {
  upper: Array.from("ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘQʀꜱᴛᴜᴠᴡxʏᴢ"),
  lower: Array.from("ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ"),
};

const DOUBLE_STRUCK_EXCEPTIONS: Record<string, string> = {
  C: "ℂ",
  H: "ℍ",
  N: "ℕ",
  P: "ℙ",
  Q: "ℚ",
  R: "ℝ",
  Z: "ℤ",
};

const FRAKTUR_EXCEPTIONS: Record<string, string> = {
  C: "ℭ",
  H: "ℌ",
  I: "ℑ",
  R: "ℜ",
  Z: "ℨ",
};

const SCRIPT_LIGHT_UPPER_EXCEPTIONS: Record<string, string> = {
  B: "ℬ",
  E: "ℰ",
  F: "ℱ",
  H: "ℋ",
  I: "ℐ",
  L: "ℒ",
  M: "ℳ",
  R: "ℛ",
};

const SCRIPT_LIGHT_LOWER_EXCEPTIONS: Record<string, string> = {
  e: "ℯ",
  g: "ℊ",
  o: "ℴ",
};

const DOUBLE_STRUCK: AlphabetSpec = (() => {
  const base = fromCodePoints(0x1d538, 0x1d552, 0x1d7d8);
  base.upper = base.upper.map((ch, idx) => DOUBLE_STRUCK_EXCEPTIONS[UPPER[idx]] ?? ch);
  return base;
})();

const FRAKTUR: AlphabetSpec = (() => {
  const base = fromCodePoints(0x1d504, 0x1d51e);
  base.upper = base.upper.map((ch, idx) => FRAKTUR_EXCEPTIONS[UPPER[idx]] ?? ch);
  return base;
})();

const SCRIPT_LIGHT: AlphabetSpec = (() => {
  const base = fromCodePoints(0x1d49c, 0x1d4b6);
  base.upper = base.upper.map((ch, idx) => SCRIPT_LIGHT_UPPER_EXCEPTIONS[UPPER[idx]] ?? ch);
  base.lower = base.lower.map((ch, idx) => SCRIPT_LIGHT_LOWER_EXCEPTIONS[LOWER[idx]] ?? ch);
  return base;
})();

const CIRCLED_FILLED: AlphabetSpec = {
  upper: Array.from({ length: 26 }, (_, i) => String.fromCodePoint(0x1f150 + i)),
  lower: Array.from({ length: 26 }, (_, i) => String.fromCodePoint(0x1f150 + i)),
};

const SQUARED_FILLED: AlphabetSpec = {
  upper: Array.from("🅰🅱🅲🅳🅴🅵🅶🅷🅸🅹🅺🅻🅼🅽🅾🅿🆀🆁🆂🆃🆄🆅🆆🆇🆈🆉"),
  lower: Array.from("🅰🅱🅲🅳🅴🅵🅶🅷🅸🅹🅺🅻🅼🅽🅾🅿🆀🆁🆂🆃🆄🆅🆆🆇🆈🆉"),
};

const FONT_SPECS: Record<Exclude<UnicodeFontId, "plain">, AlphabetSpec> = {
  small_caps: SMALL_CAPS_MAP,
  bold_serif: fromCodePoints(0x1d400, 0x1d41a, 0x1d7ce),
  bold_sans: fromCodePoints(0x1d5d4, 0x1d5ee, 0x1d7ec),
  sans_regular: fromCodePoints(0x1d5a0, 0x1d5ba, 0x1d7e2),
  italic_sans: fromCodePoints(0x1d608, 0x1d622),
  bold_italic: fromCodePoints(0x1d468, 0x1d482),
  bold_italic_sans: fromCodePoints(0x1d63c, 0x1d656),
  script_bold: fromCodePoints(0x1d4d0, 0x1d4ea),
  script_light: SCRIPT_LIGHT,
  fraktur: FRAKTUR,
  bold_fraktur: fromCodePoints(0x1d56c, 0x1d586),
  double_struck: DOUBLE_STRUCK,
  monospace: fromCodePoints(0x1d670, 0x1d68a, 0x1d7f6),
  circled: fromCodePoints(0x24b6, 0x24d0, 0x2460),
  circled_filled: CIRCLED_FILLED,
  squared_filled: SQUARED_FILLED,
  fullwidth: fromCodePoints(0xff21, 0xff41, 0xff10),
};

// Prebuild reverse lookup to normalize stylized text back to clean ASCII before applying a new style.
const REVERSE_CHAR_MAP = new Map<string, string>();
for (const spec of Object.values(FONT_SPECS)) {
  spec.upper.forEach((glyph, idx) => {
    if (!REVERSE_CHAR_MAP.has(glyph)) {
      REVERSE_CHAR_MAP.set(glyph, UPPER[idx]);
    }
  });
  spec.lower.forEach((glyph, idx) => {
    if (!REVERSE_CHAR_MAP.has(glyph)) {
      REVERSE_CHAR_MAP.set(glyph, LOWER[idx]);
    }
  });
  spec.digits?.forEach((glyph, idx) => {
    if (!REVERSE_CHAR_MAP.has(glyph)) {
      REVERSE_CHAR_MAP.set(glyph, DIGITS[idx]);
    }
  });
}

export const UNICODE_FONT_STYLES: readonly UnicodeFontDef[] = [
  { id: "plain", label: "Normal (Clean)", preview: "General Chat" },
  { id: "small_caps", label: "Small Caps (Universo)", preview: "ɢᴇɴᴇʀᴀʟ ᴄʜᴀᴛ" },
  { id: "bold_sans", label: "Bold Sans", preview: "𝗚𝗲𝗻𝗲𝗿𝗮𝗹 𝗖𝗵𝗮𝘁" },
  { id: "sans_regular", label: "Clean Sans", preview: "𝖦𝖾𝗇𝖾𝗋𝖺𝗅 𝖢𝗁𝖺𝗍" },
  { id: "bold_serif", label: "Bold Serif", preview: "𝐆𝐞𝐧𝐞𝐫𝐚𝐥 𝐂𝐡𝐚𝐭" },
  { id: "italic_sans", label: "Italic Clean", preview: "𝘎𝘦𝘯𝘦𝘳𝘢𝘭 𝘊𝘩𝘢𝘵" },
  { id: "bold_italic", label: "Bold Italic Serif", preview: "𝑮𝒆𝒏𝒆𝒓𝒂𝒍 𝑪𝒉𝒂𝒕" },
  { id: "bold_italic_sans", label: "Bold Italic Sans", preview: "𝙂𝙚𝙣𝙚𝙧𝙖𝙡 𝘾𝙝𝙖𝙩" },
  { id: "script_bold", label: "Script (LetrasBonitas)", preview: "𝓖𝓮𝓷𝓮𝓻𝓪𝓵 𝓒𝓱𝓪𝓽" },
  { id: "script_light", label: "Cursive Elegant", preview: "𝒢ℯ𝓃ℯ𝓇𝒶𝓁 𝒞𝒽𝒶𝓉" },
  { id: "fraktur", label: "Gothic / Fraktur", preview: "𝔊𝔢𝔫𝔢𝔯𝔞𝔩 ℭ𝔥𝔞𝔱" },
  { id: "bold_fraktur", label: "Bold Gothic", preview: "𝕲𝖊𝖓𝖊𝖗𝖆𝖑 𝕮𝖍𝖆𝖙" },
  { id: "double_struck", label: "Double-Struck", preview: "𝔾𝕖𝕟𝕖𝕣𝕒𝕝 ℂ𝕙𝕒𝕥" },
  { id: "monospace", label: "Monospace Tech", preview: "𝙶𝚎𝚗𝚎𝚛𝚊𝚕 𝙲𝚑𝚊𝚝" },
  { id: "circled", label: "Circled", preview: "Ⓖⓔⓝⓔⓡⓐⓛ" },
  { id: "circled_filled", label: "Dark Bubbles", preview: "🅖🅔🅝🅔🅡🅐🅛" },
  { id: "squared_filled", label: "Squared", preview: "🅶🅴🅽🅴🆁🅰🅻" },
  { id: "fullwidth", label: "Fullwidth Aesthetic", preview: "Ｇｅｎｅｒａｌ" },
] as const;

export interface DecoratorDef {
  id: string;
  label: string;
  prefix: string;
  suffix: string;
  uppercaseInner?: boolean;
}

export const CATEGORY_DECORATORS: readonly DecoratorDef[] = [
  { id: "none", label: "None (Clean)", prefix: "", suffix: "" },
  {
    id: "universo_frame",
    label: "UniversoCraft Frame",
    prefix: "═══❖「 ",
    suffix: " 」❖═══",
    uppercaseInner: true,
  },
  {
    id: "heavy_banner",
    label: "Heavy Network Banner",
    prefix: "┏╋━━━ ",
    suffix: " ━━━╋┓",
    uppercaseInner: true,
  },
  { id: "cyber_bracket", label: "Cyber Brackets", prefix: "◢◤【 ", suffix: " 】◥◣", uppercaseInner: true },
  { id: "double_angle", label: "Royal Angle", prefix: "《 ", suffix: " 》" },
  { id: "japanese_corner", label: "Japanese Corners", prefix: "『 ", suffix: " 』" },
  { id: "sparkle_divider", label: "Aesthetic Sparkle", prefix: "✧ ── ", suffix: " ── ✧" },
  { id: "gothic_scroll", label: "Gothic Scroll", prefix: "༺═── ", suffix: " ──═༻" },
  { id: "clean_line", label: "Minimal Divider", prefix: "─「 ", suffix: " 」─", uppercaseInner: true },
  { id: "star_bar", label: "Star Rail", prefix: "★━━ ", suffix: " ━━★", uppercaseInner: true },
  { id: "diamond_edge", label: "Diamond Edge", prefix: "◈═ ", suffix: " ═◈", uppercaseInner: true },
  { id: "bolt_frame", label: "Volt Banner", prefix: "⚡━━「 ", suffix: " 」━━⚡", uppercaseInner: true },
] as const;

export const CHANNEL_DECORATORS: readonly DecoratorDef[] = [
  { id: "none", label: "None (Clean)", prefix: "", suffix: "" },
  { id: "universo_bar", label: "UniversoBar (┃・)", prefix: "┃・", suffix: "" },
  { id: "simple_bar", label: "Bar Separator (┃ )", prefix: "┃ ", suffix: "" },
  { id: "bullet_dot", label: "Bullet Dot (・)", prefix: "・", suffix: "" },
  { id: "sparkle_dot", label: "Sparkle Dot (✧・)", prefix: "✧・", suffix: "" },
  { id: "chevron", label: "Chevron (» )", prefix: "» ", suffix: "" },
  { id: "corner_wrap", label: "Corners (「 」)", prefix: "「", suffix: "」" },
  { id: "double_bar", label: "Double Pipe (║ )", prefix: "║ ", suffix: "" },
  { id: "bracket_tag", label: "Soft Bracket (〔 〕)", prefix: "〔", suffix: "〕" },
  { id: "star_lead", label: "Star Lead (✦┃)", prefix: "✦┃", suffix: "" },
  { id: "diamond_lead", label: "Diamond Lead (◈・)", prefix: "◈・", suffix: "" },
  { id: "arrow_lead", label: "Arrow Pipe (›┃)", prefix: "›┃", suffix: "" },
] as const;

export const ROLE_DECORATORS: readonly DecoratorDef[] = [
  { id: "none", label: "None (Clean)", prefix: "", suffix: "" },
  { id: "universo_role", label: "UniversoTag (✦「 」)", prefix: "✦「 ", suffix: " 」" },
  { id: "diamond", label: "Diamond (◈ )", prefix: "◈ ", suffix: "" },
  { id: "flower", label: "Aesthetic (✿ )", prefix: "✿ ", suffix: "" },
  { id: "bracket_role", label: "Brackets (【 】)", prefix: "【 ", suffix: " 】" },
  { id: "shield", label: "Rank Tag (┃ )", prefix: "┃ ", suffix: "" },
  { id: "crown_tag", label: "Royal Tag (👑┃)", prefix: "👑┃", suffix: "" },
  { id: "spark_wrap", label: "Sparkle Wrap (✧ ✧)", prefix: "✧ ", suffix: " ✧" },
  { id: "bolt_tag", label: "Volt Tag (⚡ )", prefix: "⚡ ", suffix: "" },
  { id: "wing_wrap", label: "Ornate Wings (༺ ༻)", prefix: "༺ ", suffix: " ༻" },
  { id: "chevron_role", label: "Chevron Tag (» «)", prefix: "» ", suffix: " «" },
  { id: "star_tag", label: "Star Tag (★ )", prefix: "★ ", suffix: "" },
] as const;

export type DecoSymbolCategoryId =
  | "stars"
  | "hearts"
  | "borders"
  | "brackets"
  | "arrows"
  | "flowers_nature"
  | "gaming_music"
  | "geometric";

export interface DecoSymbolCategory {
  id: DecoSymbolCategoryId;
  label: string;
  symbols: readonly string[];
}

function dedupeSymbolCategories(
  rawCategories: ReadonlyArray<{ id: DecoSymbolCategoryId; label: string; raw: readonly string[] }>,
): readonly DecoSymbolCategory[] {
  const seen = new Set<string>();
  return rawCategories.map((cat) => {
    const unique: string[] = [];
    for (const sym of cat.raw) {
      const cleaned = sym.trim();
      if (!cleaned || seen.has(cleaned)) continue;
      seen.add(cleaned);
      unique.push(cleaned);
    }
    return { id: cat.id, label: cat.label, symbols: unique };
  });
}

export const DECO_SYMBOL_CATEGORIES: readonly DecoSymbolCategory[] = dedupeSymbolCategories([
  {
    id: "stars",
    label: "Stars & Sparkles",
    raw: [
      "✦",
      "✧",
      "★",
      "☆",
      "✩",
      "✪",
      "✫",
      "✬",
      "✭",
      "✮",
      "✯",
      "✰",
      "⋆",
      "∗",
      "⁎",
      "⁑",
      "⁂",
      "⟡",
      "❖",
      "☸",
      "✨",
      "⭐",
      "🌟",
      "💫",
    ],
  },
  {
    id: "hearts",
    label: "Hearts & Cute",
    raw: [
      "♡",
      "♥",
      "❤",
      "❥",
      "❣",
      "ღ",
      "❦",
      "❧",
      "დ",
      "۵",
      "ლ",
      "𐙚",
      "🤍",
      "🖤",
      "💜",
      "💙",
      "🩷",
      "💖",
      "💕",
      "💌",
    ],
  },
  {
    id: "borders",
    label: "Lines & Dividers",
    raw: [
      "═",
      "━",
      "─",
      "┃",
      "║",
      "│",
      "┄",
      "┈",
      "┅",
      "┉",
      "⎯",
      "⸻",
      "┏",
      "┓",
      "┗",
      "┛",
      "┣",
      "┫",
      "┳",
      "┻",
      "╋",
      "╭",
      "╮",
      "╰",
      "╯",
      "•",
      "・",
      "·",
      "∘",
      "◦",
      "~",
      "≈",
      "〰",
      "彡",
      "˚",
      "₊",
      "˙",
    ],
  },
  {
    id: "brackets",
    label: "Brackets & Frames",
    raw: [
      "「",
      "」",
      "『",
      "』",
      "【",
      "】",
      "〔",
      "〕",
      "《",
      "》",
      "〈",
      "〉",
      "〖",
      "〗",
      "〘",
      "〙",
      "〚",
      "〛",
      "༺",
      "༻",
      "꧁",
      "꧂",
      "꒰",
      "꒱",
      "୨",
      "୧",
      "⦃",
      "⦄",
      "⦅",
      "⦆",
    ],
  },
  {
    id: "arrows",
    label: "Arrows & Pointers",
    raw: [
      "»",
      "«",
      "›",
      "‹",
      "➔",
      "➜",
      "➞",
      "➛",
      "➤",
      "➢",
      "➣",
      "➥",
      "➦",
      "➵",
      "➶",
      "➷",
      "➸",
      "➹",
      "➺",
      "➻",
      "➼",
      "➽",
      "➾",
      "⟶",
      "⟵",
      "↔",
      "↕",
      "↗",
      "↘",
      "↙",
      "↖",
      "⇄",
      "⇌",
      "▸",
      "◂",
      "►",
      "◄",
    ],
  },
  {
    id: "flowers_nature",
    label: "Flowers & Weather",
    raw: [
      "✿",
      "❀",
      "❁",
      "❂",
      "❃",
      "✽",
      "✾",
      "❇",
      "❈",
      "❉",
      "❊",
      "❋",
      "✤",
      "✥",
      "✣",
      "🌸",
      "🌺",
      "🌷",
      "🌹",
      "🍀",
      "🌿",
      "☀",
      "☼",
      "☽",
      "☾",
      "☁",
      "☂",
      "❄",
      "❅",
      "❆",
      "☄",
      "⚡",
      "🔥",
      "💧",
      "🌊",
    ],
  },
  {
    id: "gaming_music",
    label: "Gaming & Music",
    raw: [
      "👑",
      "💎",
      "⚔",
      "🛡",
      "⚒",
      "⚓",
      "⚙",
      "⚖",
      "☠",
      "⚠",
      "⛔",
      "☢",
      "☣",
      "☮",
      "☯",
      "✝",
      "✞",
      "✟",
      "✠",
      "♔",
      "♕",
      "♚",
      "♛",
      "♠",
      "♣",
      "♦",
      "♤",
      "♧",
      "♢",
      "♩",
      "♪",
      "♫",
      "♬",
      "♭",
      "♮",
      "♯",
      "✓",
      "✔",
      "✗",
      "✘",
      "✕",
      "⌛",
      "⏳",
      "💬",
      "📢",
      "📜",
      "🎮",
      "🔊",
      "🎫",
    ],
  },
  {
    id: "geometric",
    label: "Geometric",
    raw: [
      "◈",
      "◇",
      "◆",
      "◊",
      "⬩",
      "⬪",
      "●",
      "○",
      "◎",
      "◉",
      "▪",
      "▫",
      "■",
      "□",
      "▢",
      "▣",
      "▤",
      "▥",
      "▦",
      "▧",
      "▨",
      "█",
      "▌",
      "▐",
      "▀",
      "▄",
      "◢",
      "◣",
      "◤",
      "◥",
      "▲",
      "△",
      "▼",
      "▽",
    ],
  },
]);

export const LEFT_SYMBOL_PALETTE: readonly string[] = DECO_SYMBOL_CATEGORIES.flatMap(
  (c) => c.symbols,
);

export const RIGHT_SYMBOL_PALETTE: readonly string[] = DECO_SYMBOL_CATEGORIES.flatMap(
  (c) => c.symbols,
);

export interface WordSeparatorOption {
  id: string;
  label: string;
  value: string;
}

export const WORD_SEPARATOR_OPTIONS: readonly WordSeparatorOption[] = [
  { id: "space", label: "Space", value: " " },
  { id: "dash", label: "Dash (-)", value: "-" },
  { id: "middle_dot", label: "Dot (・)", value: "・" },
  { id: "pipe", label: "Bar (┃)", value: "┃" },
  { id: "bullet", label: "Bullet (•)", value: "•" },
  { id: "small_dot", label: "Point (·)", value: "·" },
  { id: "underscore", label: "Under (_)", value: "_" },
  { id: "star", label: "Star (✦)", value: "✦" },
] as const;

const RAW_MIRROR_PAIRS: readonly { label: string; left: string; right: string }[] = [
  { label: "「 」", left: "「 ", right: " 」" },
  { label: "『 』", left: "『 ", right: " 』" },
  { label: "【 】", left: "【 ", right: " 】" },
  { label: "《 》", left: "《 ", right: " 》" },
  { label: "〔 〕", left: "〔 ", right: " 〕" },
  { label: "〖 〗", left: "〖 ", right: " 〗" },
  { label: "〘 〙", left: "〘 ", right: " 〙" },
  { label: "꒰ ꒱", left: "꒰ ", right: " ꒱" },
  { label: "꒰ა ໒꒱", left: "꒰ა ", right: " ໒꒱" },
  { label: "༺ ༻", left: "༺ ", right: " ༻" },
  { label: "꧁ ꧂", left: "꧁ ", right: " ꧂" },
  { label: "★彡 彡★", left: "★彡 ", right: " 彡★" },
  { label: "══❖「 」❖══", left: "═══❖「 ", right: " 」❖═══" },
  { label: "┏╋━ ━╋┓", left: "┏╋━━━ ", right: " ━━━╋┓" },
  { label: "◢◤ ◥◣", left: "◢◤【 ", right: " 】◥◣" },
  { label: "✧ ── ── ✧", left: "✧ ── ", right: " ── ✧" },
  { label: "⎯⎯ ୨୧ ⎯⎯", left: "⎯⎯ ୨୧ ", right: " ୨୧ ⎯⎯" },
  { label: "═∘◦ ◦∘═", left: "═∘◦ ", right: " ◦∘═" },
  { label: "⟡ ─── ─── ⟡", left: "⟡ ─── ", right: " ─── ⟡" },
  { label: "» «", left: "» ", right: " «" },
  { label: "★━━ ━━★", left: "★━━ ", right: " ━━★" },
  { label: "╭─ ─╮", left: "╭─ ", right: " ─╮" },
];

export const MIRROR_PAIR_PALETTE: readonly { label: string; left: string; right: string }[] = (() => {
  const seen = new Set<string>();
  return RAW_MIRROR_PAIRS.filter((pair) => {
    const key = `${pair.left}|${pair.right}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
})();

const MIRROR_CHAR_PAIRS: Record<string, string> = {
  "「": "」",
  "」": "「",
  "『": "』",
  "』": "『",
  "【": "】",
  "】": "【",
  "《": "》",
  "》": "《",
  "〈": "〉",
  "〉": "〈",
  "〔": "〕",
  "〕": "〔",
  "〖": "〗",
  "〗": "〖",
  "〘": "〙",
  "〙": "〘",
  "〚": "〛",
  "〛": "〚",
  "⦃": "⦄",
  "⦄": "⦃",
  "⦅": "⦆",
  "⦆": "⦅",
  "꧁": "꧂",
  "꧂": "꧁",
  "꒰": "꒱",
  "꒱": "꒰",
  "╭": "╮",
  "╮": "╭",
  "╰": "╯",
  "╯": "╰",
  "┣": "┫",
  "┫": "┣",
  "┗": "┛",
  "┛": "┗",
  "►": "◄",
  "◄": "►",
  "▸": "◂",
  "◂": "▸",
  "୨": "୧",
  "୧": "୨",
  "»": "«",
  "«": "»",
  "‹": "›",
  "›": "‹",
  "┏": "┓",
  "┓": "┏",
  "◢": "◣",
  "◣": "◢",
  "◤": "◥",
  "◥": "◤",
  "༺": "༻",
  "༻": "༺",
  "(": ")",
  ")": "(",
  "[": "]",
  "]": "[",
  "{": "}",
  "}": "{",
};

export function mirrorPrefixToSuffix(prefix: string): string {
  const chars = Array.from(prefix);
  return chars
    .reverse()
    .map((ch) => MIRROR_CHAR_PAIRS[ch] ?? ch)
    .join("");
}

const KNOWN_WRAPPERS: readonly DecoratorDef[] = [
  ...CATEGORY_DECORATORS,
  ...CHANNEL_DECORATORS,
  ...ROLE_DECORATORS,
];

const LEADING_EMOJI_RE = /^[\p{Extended_Pictographic}\uFE0F\u200D]+\s*(?:[・┃•»|-]\s*)?/u;
const OUTER_DECOR_EDGE_RE =
  /^[•・┃║═━─│┄┈┅┉⎯⸻┏┓┗┛┣┫┳┻╋╭╮╰╯❖✦✧◈◇◆◊★☆✩✪✫✬✭✮✯✰⋆∗⁎⁑⁂⟡☸»«›‹「」『』【】〔〕《》〈〉〖〗〘〙〚〛༺༻꧁꧂꒰꒱୨୧⦃⦄⦅⦆◢◤◣◥✿❀❁❂❃✽✾❇❈❉❊❋✤✥✣~≈〰彡˚₊˙\s]+|[•・┃║═━─│┄┈┅┉⎯⸻┏┓┗┛┣┫┳┻╋╭╮╰╯❖✦✧◈◇◆◊★☆✩✪✫✬✭✮✯✰⋆∗⁎⁑⁂⟡☸»«›‹「」『』【】〔〕《》〈〉〖〗〘〙〚〛༺༻꧁꧂꒰꒱୨୧⦃⦄⦅⦆◢◤◣◥✿❀❁❂❃✽✾❇❈❉❊❋✤✥✣~≈〰彡˚₊˙\s]+$/gu;

export function normalizeToPlainText(input: string): string {
  let current = input.trim();

  for (let pass = 0; pass < 3; pass += 1) {
    let changed = false;
    for (const dec of KNOWN_WRAPPERS) {
      if (!dec.prefix && !dec.suffix) continue;
      if (
        (dec.prefix === "" || current.startsWith(dec.prefix)) &&
        (dec.suffix === "" || current.endsWith(dec.suffix))
      ) {
        current = current.slice(
          dec.prefix.length,
          dec.suffix.length > 0 ? current.length - dec.suffix.length : current.length,
        );
        current = current.trim();
        changed = true;
      }
    }
    if (!changed) break;
  }

  current = current.replace(OUTER_DECOR_EDGE_RE, "").trim();
  current = current.replace(LEADING_EMOJI_RE, "").trim();

  let decoded = "";
  for (const ch of current) {
    if (ch === "・" || ch === "┃" || ch === "•" || ch === "✦") {
      decoded += " ";
      continue;
    }
    decoded += REVERSE_CHAR_MAP.get(ch) ?? ch;
  }
  return decoded.replace(/\s+/g, " ").trim();
}

export function applyUnicodeFont(text: string, font: UnicodeFontId): string {
  const plain = normalizeToPlainText(text);
  if (font === "plain") {
    return plain;
  }
  const spec = FONT_SPECS[font];
  let out = "";
  for (const ch of plain) {
    const upperIdx = UPPER.indexOf(ch);
    if (upperIdx !== -1) {
      out += spec.upper[upperIdx] ?? ch;
      continue;
    }
    const lowerIdx = LOWER.indexOf(ch);
    if (lowerIdx !== -1) {
      out += spec.lower[lowerIdx] ?? ch;
      continue;
    }
    const digitIdx = DIGITS.indexOf(ch);
    if (digitIdx !== -1 && spec.digits) {
      out += spec.digits[digitIdx] ?? ch;
      continue;
    }
    out += ch;
  }
  return out;
}

const KEYWORD_EMOJIS: readonly [RegExp, string][] = [
  [/anuncio|announce|news|novedad/i, "📢"],
  [/regla|rule|norma|ley/i, "📜"],
  [/bienvenid|welcome|entrada/i, "👋"],
  [/general|chat|charla|lobby|plaza/i, "💬"],
  [/soporte|ticket|ayuda|help|support/i, "🎫"],
  [/staff|mod|admin|equipo|owner|fundador/i, "🛡️"],
  [/voz|voice|call|llamada|talk/i, "🔊"],
  [/music|radio|dj|canci/i, "🎵"],
  [/vip|boost|nitro|donat|patron|premium/i, "💎"],
  [/game|juego|roblox|minecraft|pvp|arena|play/i, "🎮"],
  [/event|torneo|sorteo|giveaway|premi/i, "🎉"],
  [/tienda|shop|store|econom|coin|bank/i, "🛒"],
  [/bot|cmd|comand|command/i, "🤖"],
  [/log|audit|registro|report/i, "📋"],
  [/meme|media|clip|video|foto|art|dise/i, "🎨"],
  [/suger|suggest|idea|feedback|bug/i, "💡"],
  [/afk|chill|relax|offtopic/i, "☕"],
  [/stream|live|directo|twitch|youtube/i, "📡"],
  [/clan|guild|team|faccion/i, "⚔️"],
];

export function inferEmojiForName(rawName: string, fallback = "✨"): string {
  const plain = normalizeToPlainText(rawName);
  for (const [pattern, emoji] of KEYWORD_EMOJIS) {
    if (pattern.test(plain)) {
      return emoji;
    }
  }
  return fallback;
}

export interface StyleTransformOptions {
  font: UnicodeFontId;
  decoratorId: string;
  decorators: readonly DecoratorDef[];
  includeEmoji?: boolean;
  emojiFallback?: string;
  joinWordsWithMiddleDot?: boolean;
}

export function formatStyledName(rawName: string, options: StyleTransformOptions): string {
  const decorator =
    options.decorators.find((item) => item.id === options.decoratorId) ?? options.decorators[0];
  let clean = normalizeToPlainText(rawName);
  if (!clean) {
    return rawName;
  }
  if (decorator?.uppercaseInner) {
    clean = clean.toUpperCase();
  }
  let styled = applyUnicodeFont(clean, options.font);
  if (options.joinWordsWithMiddleDot) {
    styled = styled.replace(/\s+/g, "・");
  }
  const emojiPrefix = options.includeEmoji
    ? `${inferEmojiForName(clean, options.emojiFallback ?? "✨")}・`
    : "";
  const prefix = decorator?.prefix ?? "";
  const suffix = decorator?.suffix ?? "";
  const combined = `${prefix}${emojiPrefix}${styled}${suffix}`.trim();
  return combined.slice(0, 100);
}

export type TextCaseMode = "keep" | "upper" | "lower" | "title";

export interface CustomStyleSpec {
  font: UnicodeFontId;
  prefix: string;
  suffix: string;
  wordSeparator: string;
  caseMode: TextCaseMode;
  includeEmoji: boolean;
  spacedLetters: boolean;
}

function applyCaseMode(text: string, caseMode: TextCaseMode): string {
  switch (caseMode) {
    case "upper":
      return text.toUpperCase();
    case "lower":
      return text.toLowerCase();
    case "title":
      return text.replace(/\b\w/g, (ch) => ch.toUpperCase());
    default:
      return text;
  }
}

export function formatCustomStyledName(
  rawName: string,
  spec: CustomStyleSpec,
  alreadyPlain = false,
): string {
  const base = alreadyPlain ? rawName.trim() : normalizeToPlainText(rawName);
  if (!base) {
    return rawName;
  }

  const cased = applyCaseMode(base, spec.caseMode);
  const words = cased.split(/\s+/).filter(Boolean);
  const transformedWords = words.map((word) => {
    const glyphWord = applyUnicodeFont(word, spec.font);
    if (!spec.spacedLetters) {
      return glyphWord;
    }
    return Array.from(glyphWord).join(" ");
  });

  const body = transformedWords.join(spec.wordSeparator);
  const emojiPrefix = spec.includeEmoji ? `${inferEmojiForName(base, "✨")}・` : "";
  const combined = `${spec.prefix}${emojiPrefix}${body}${spec.suffix}`.trim();
  return (combined || base).slice(0, 100);
}

export interface DesignThemePreset {
  id: string;
  name: string;
  tagline: string;
  categoryFont: UnicodeFontId;
  categoryDecorator: string;
  channelFont: UnicodeFontId;
  channelDecorator: string;
  channelAutoEmoji: boolean;
  roleFont: UnicodeFontId;
  roleDecorator: string;
  roleAutoEmoji: boolean;
}

export const DESIGN_THEME_PRESETS: readonly DesignThemePreset[] = [
  {
    id: "universocraft",
    name: "UniversoCraft Network",
    tagline: "Classic Minecraft/Gaming network style with bold framed categories and bar channels.",
    categoryFont: "small_caps",
    categoryDecorator: "universo_frame",
    channelFont: "small_caps",
    channelDecorator: "universo_bar",
    channelAutoEmoji: true,
    roleFont: "bold_sans",
    roleDecorator: "universo_role",
    roleAutoEmoji: false,
  },
  {
    id: "letrasbonitas",
    name: "LetrasBonitas Aesthetic",
    tagline: "Calligraphic script typography with soft sparkles and floral role badges.",
    categoryFont: "script_bold",
    categoryDecorator: "sparkle_divider",
    channelFont: "italic_sans",
    channelDecorator: "bullet_dot",
    channelAutoEmoji: true,
    roleFont: "script_bold",
    roleDecorator: "flower",
    roleAutoEmoji: false,
  },
  {
    id: "cyberpunk",
    name: "Cyberpunk Neon",
    tagline: "Technical monospace & heavy tactical brackets with sharp emoji prefixes.",
    categoryFont: "monospace",
    categoryDecorator: "cyber_bracket",
    channelFont: "monospace",
    channelDecorator: "simple_bar",
    channelAutoEmoji: true,
    roleFont: "double_struck",
    roleDecorator: "diamond",
    roleAutoEmoji: false,
  },
  {
    id: "royal_gothic",
    name: "Royal Gothic",
    tagline: "High-contrast Fraktur display font wrapped in ornate royal borders.",
    categoryFont: "bold_fraktur",
    categoryDecorator: "gothic_scroll",
    channelFont: "bold_serif",
    channelDecorator: "chevron",
    channelAutoEmoji: true,
    roleFont: "bold_fraktur",
    roleDecorator: "bracket_role",
    roleAutoEmoji: true,
  },
  {
    id: "clean_minimal",
    name: "Minimal Pro",
    tagline: "Ultra-clean small caps with subtle vertical bars and zero visual clutter.",
    categoryFont: "small_caps",
    categoryDecorator: "clean_line",
    channelFont: "plain",
    channelDecorator: "simple_bar",
    channelAutoEmoji: false,
    roleFont: "small_caps",
    roleDecorator: "shield",
    roleAutoEmoji: false,
  },
  {
    id: "reset_plain",
    name: "Reset to Plain ASCII",
    tagline: "Strips Unicode styling, borders, and auto-emojis back to clean readable names.",
    categoryFont: "plain",
    categoryDecorator: "none",
    channelFont: "plain",
    channelDecorator: "none",
    channelAutoEmoji: false,
    roleFont: "plain",
    roleDecorator: "none",
    roleAutoEmoji: false,
  },
] as const;
