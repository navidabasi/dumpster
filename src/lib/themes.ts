export type ThemeName =
  "in the light" | "prints" | "daylight" | "daylight prints" | "spotlight" | "lights on" | "wax" | "landfill";

export const DEFAULT_THEME: ThemeName = "in the light";

export type Theme = {
  /** One light on a page of cards, instead of wax or soil. */
  theatre: boolean;
  /** The page's dumps are photos in white frames. */
  print: boolean;
  /** Dark words on a bright page. */
  day: boolean;
  cls: string;
  bg: string;
  /** The colour along the bottom edge on a phone. */
  floor: string;
  ink: string;
  soft: string;
  out: string;
  outSoft: string;
  btn: string;
  btnInk: string;
  navN: string;
  panel: string;
  pInk: string;
  pSoft: string;
  heart: string;
  font: string;
  hand: string;
  fw: number;
  ls: string;
  lh: number;
  caret: string;
  /** Corner radius of buttons. */
  br: string;
  /** Opacity of the canvas the wax is drawn on. */
  lamp: 0 | 1;
  /** Shape of the main blob; none where nothing is wax. */
  wax?: string;
  gap: string;
  /** Shape of the wax between two dumps; a thin line where it is not wax. */
  cordWax?: string;
  bar: string;
  /** The mark on the tab you are on: its colour, corners and words, and its colour on a phone. */
  indBg: string;
  indR: string;
  tabOn: string;
  indN: string;
  dot: string;
  wash: string;
};

// Vazirmatn has the Persian and Arabic letters, which none of these do
const FIGTREE = "'Figtree Variable', Figtree, 'Vazirmatn Variable', 'Avenir Next', 'Segoe UI', sans-serif";
const INTER = "'Inter Variable', Inter, 'Vazirmatn Variable', 'Avenir Next', 'Segoe UI', sans-serif";
const GABARITO = "'Gabarito Variable', Gabarito, 'Vazirmatn Variable', 'Avenir Next', 'Segoe UI', sans-serif";

const DARK: Theme = {
  theatre: false,
  print: false,
  day: false,
  cls: "",
  bg: "#0f0913",
  floor: "#5b3e3b",
  ink: "#fefef2",
  soft: "#e6d8cc",
  outSoft: "#d2c3bd",
  btn: "#f8f3e9",
  btnInk: "#2f2c2a",
  dot: "",
  heart: "#ff6b62",
  out: "#fefef2",
  panel: "#33222f",
  pInk: "#fefef2",
  pSoft: "#d9c3c4",
  font: FIGTREE,
  hand: "inherit",
  fw: 600,
  ls: "-.018em",
  lh: 1.27,
  caret: "#8ceacb",
  br: "27px",
  lamp: 1,
  wax: "3",
  gap: "0px",
  navN: "#fefef2",
  bar: "transparent",
  indBg: "#f8f3e9",
  indR: "20px",
  tabOn: "#2f2c2a",
  indN: "rgba(255,255,255,.16)",
  wash: "transparent",
};

const LIGHT: Theme = {
  ...DARK,
  theatre: true,
  cls: "orig",
  bg: "#0f0a10",
  floor: "#0a080c",
  panel: "#1d1218",
  font: INTER,
  br: "12px",
  lamp: 0,
  wax: undefined,
  indBg: "rgba(254,254,242,.14)",
  tabOn: "inherit",
  dot: "radial-gradient(circle at 50% 50%, #c98a5e 0 24%, #2a1a1d 74%)",
  wash: "rgba(8,4,10,.3)",
};

const DAYLIGHT: Theme = {
  ...LIGHT,
  day: true,
  out: "#2a1d27",
  outSoft: "#5f4c59",
  ink: "#2a1d27",
  soft: "#5f4c59",
  bg: "#d9cddc",
  floor: "#ddc9ce",
  wash: "rgba(120,98,120,.18)",
  heart: "#d93a34",
  navN: "#2a1d27",
  indBg: "rgba(42,29,39,.12)",
  indN: "rgba(42,29,39,.12)",
};

export const THEMES: Record<ThemeName, Theme> = {
  "in the light": LIGHT,
  prints: { ...LIGHT, print: true },
  daylight: DAYLIGHT,
  "daylight prints": { ...DAYLIGHT, print: true },
  spotlight: {
    ...DARK,
    cls: "spot",
    soft: "#dfc9c2",
    outSoft: "#cbb8ba",
    dot: "radial-gradient(circle, #ffb678 0 30%, #1a0f1c 72%)",
  },
  "lights on": {
    ...DARK,
    cls: "lights",
    bg: "#2a2130",
    floor: "#3a2332",
    soft: "#ffd9b0",
    outSoft: "#e6d3d4",
    btn: "#ffb678",
    btnInk: "#2a1622",
    dot: "#e7857f",
    gap: "10px",
    indBg: "#ffb678",
    tabOn: "#2a1622",
  },
  wax: {
    ...DARK,
    heart: "#b8143c",
    cls: "waxy",
    bg: "#4b2b38",
    floor: "#fecd8e",
    ink: "#2a1622",
    soft: "#4a2030",
    outSoft: "#ead6d6",
    btn: "#2a1622",
    btnInk: "#ffe6b4",
    navN: "#2a1622",
    caret: "#2a1622",
    dot: "linear-gradient(#e78582, #ffb678 55%, #ffe2aa)",
    cordWax: "2",
    indBg: "linear-gradient(#f0a07c, #ffce93)",
    indN: "rgba(42,22,34,.16)",
    tabOn: "#2a1622",
  },
  landfill: {
    ...DARK,
    heart: "#c4203f",
    cls: "land",
    bg: "#8ceacb",
    floor: "#30182e",
    out: "#2a1622",
    ink: "#2a1622",
    soft: "#5d3329",
    outSoft: "#1f4a3b",
    btn: "#2a1622",
    btnInk: "#fff1e2",
    navN: "#fff1e2",
    panel: "#ffe6b4",
    pInk: "#2a1622",
    pSoft: "#6a3d33",
    font: GABARITO,
    fw: 700,
    lh: 1.2,
    caret: "#a5475a",
    br: "10px",
    lamp: 0,
    dot: "linear-gradient(#8ceacb 45%, #ffb678 45% 70%, #a5475a 70%)",
    gap: "8px",
    bar: "#30182e",
    indBg: "#ffb678",
    indR: "10px",
    tabOn: "#2a1622",
  },
};

export const isTheme = (name: unknown): name is ThemeName => typeof name === "string" && name in THEMES;

/** Soil colours of the landfill, top to bottom, each with its text colour. */
export const SOIL: readonly (readonly [string, string])[] = [
  ["#ffb678", "#2a1622"],
  ["#ec8d84", "#2a1622"],
  ["#a5475a", "#fff1e2"],
  ["#74304b", "#fff1e2"],
  ["#4b213c", "#fff1e2"],
  ["#30182e", "#fff1e2"],
];

export type ThemePicture = {
  name: ThemeName;
  /** The little drawing: background, blobs, card, corner of the card, height of the soil. */
  bg: string;
  blob: string;
  card: string;
  corner: string;
  soil: string;
};

const LAMP = "radial-gradient(ellipse at 50% 50%, #8a5a42 0 26%, #2b1a1c 60%, #0b070c 82%)";
const PALE = "radial-gradient(ellipse at 50% 50%, #fffaf2 0 20%, #f6dcca 52%, #dccbd6 88%)";
const lines = (ink: string): string =>
  `linear-gradient(${ink} 0 0) 0 24%/62% 9% no-repeat, linear-gradient(${ink} 0 0) 0 52%/44% 9% no-repeat`;
const WORDS = { blob: "transparent", corner: "10px", soil: "0" };
const PRINT = { blob: "transparent", card: "#fffdf6", corner: "2px", soil: "0" };

/** The theme picker, in order. */
export const THEME_PICTURES: readonly ThemePicture[] = [
  { name: "in the light", bg: LAMP, card: lines("#fefef2"), ...WORDS },
  { name: "daylight", bg: PALE, card: lines("#2a1d27"), ...WORDS },
  { name: "prints", bg: LAMP, ...PRINT },
  { name: "daylight prints", bg: PALE, ...PRINT },
  {
    name: "spotlight",
    bg: "radial-gradient(ellipse at 50% 50%, #5a2f30 0 20%, #150b14 74%)",
    blob: "#7d4a3d",
    card: "#5a4149",
    corner: "48%",
    soil: "0",
  },
  { name: "lights on", bg: "#5b2e3c", blob: "#ffb678", card: "#33222f", corner: "48%", soil: "0" },
  { name: "wax", bg: "#5b2e3c", blob: "#8f4350", card: "#ffb678", corner: "48%", soil: "0" },
  { name: "landfill", bg: "#8ceacb", blob: "transparent", card: "#ffe6b4", corner: "48%", soil: "34%" },
];
