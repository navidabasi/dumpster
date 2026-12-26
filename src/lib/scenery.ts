import type { Aim } from "./stage";
import type { ThemeName } from "./themes";

type Rgb = readonly [number, number, number];
type WaxAim = Extract<Aim, { kind: "wax" }>;
type WaxLook = Omit<WaxAim, "lava" | "free" | "pool" | "lead">;

// where the lava sits, as shares of the screen: x, y, rx, ry, pace
const LAVA = [
  [0.045, 0.36, 152, 190, 0.3],
  [0.02, 0.94, 120, 150, 0.26],
  [0.95, 0.82, 196, 232, 0.23],
  [0.88, 0.31, 88, 108, 0.34],
  [0.73, 0.21, 70, 64, 0.29],
  [0.15, 0.72, 80, 86, 0.25],
];
const LAVA_ON_PHONES = [
  [0.0, 0.3, 190, 230, 0.3],
  [-0.04, 0.8, 150, 190, 0.26],
  [1.04, 0.68, 210, 260, 0.23],
  [0.96, 0.24, 130, 160, 0.34],
  [0.4, 0.5, 90, 90, 0.29],
  [0.5, 0.6, 90, 90, 0.25],
];
// loose blobs: lane, radius, height ratio, starting height, starting warmth
const LOOSE = [
  [0.07, 50, 1.18, 0.56, 0.2],
  [0.03, 21, 1.18, 0.3, 0.75],
  [0.935, 60, 1.18, 0.62, 0.3],
  [0.978, 19, 1.18, 0.28, 0.85],
  [0.105, 14, 1.15, 0.78, 0.5],
  [0.9, 15, 1.15, 0.8, 0.1],
];

const MINT: Rgb = [140, 234, 203];
const HOT: Rgb = [255, 226, 170];
const MID: Rgb = [255, 182, 120];
const COOL: Rgb = [231, 130, 130];

const WAX: Partial<Record<ThemeName, WaxLook>> = {
  spotlight: {
    kind: "wax",
    id: 4,
    top: [15, 9, 19],
    bot: [34, 17, 24],
    spot: 0.1,
    follow: 0.55,
    fs: 0,
    touch: 5,
    smear: 0.7,
    focus: 0,
    back: { a: 1, edge: 26, glow: 0.5, hot: HOT, mid: [244, 164, 106], cool: [204, 108, 108], rim: MINT },
    front: {
      k: 60,
      R: 140,
      glow: 0.1,
      fall: 90,
      halo: [214, 140, 104],
      hot: [112, 76, 66],
      mid: [68, 47, 56],
      cool: [44, 32, 46],
      rim: [255, 236, 214],
      shine: 0.82,
    },
  },
  "lights on": {
    kind: "wax",
    id: 2,
    spot: 1,
    follow: 0,
    top: [34, 31, 43],
    bot: [104, 50, 66],
    fs: 0,
    touch: 4,
    smear: 0.5,
    focus: 1,
    back: { a: 1, edge: 26, glow: 0.5, hot: HOT, mid: MID, cool: COOL, rim: MINT },
    front: {
      k: 60,
      R: 110,
      glow: 0.3,
      fall: 70,
      halo: [255, 158, 112],
      hot: [70, 40, 58],
      mid: [44, 29, 44],
      cool: [32, 23, 36],
      rim: [255, 190, 150],
      shine: 0.7,
    },
  },
  wax: {
    kind: "wax",
    id: 3,
    spot: 1,
    follow: 0,
    top: [34, 31, 43],
    bot: [112, 54, 66],
    fs: 1,
    touch: 6,
    smear: 1,
    focus: 0,
    back: { a: 0, edge: 26, glow: 0, hot: HOT, mid: MID, cool: COOL, rim: MINT },
    front: {
      k: 52,
      R: 170,
      glow: 0.55,
      fall: 120,
      halo: [236, 112, 104],
      hot: HOT,
      mid: MID,
      cool: COOL,
      rim: MINT,
      shine: 0.62,
    },
  },
};

type Scene = {
  theme: ThemeName;
  month: boolean;
  writing: boolean;
  /** The photo viewer is open. */
  viewing: boolean;
  /** The sign-up page is open; it always sits in the default theme's light. */
  gate: boolean;
};

/** What the motion engine should draw right now. */
export function aimFor(
  { theme, month, writing, viewing, gate }: Scene,
  width: number,
  sec: (card: number) => void,
): Aim {
  const wax = WAX[theme];
  if (theme === "landfill" && !gate) return { kind: "land" };
  if (gate || !wax) return { kind: "theatre", lead: true, sec };
  const phone = width <= 760;
  const dim = month ? (wax.spot < 1 ? 0.6 : 0.4) : 1;
  return {
    ...wax,
    spot: month && wax.spot < 1 ? 0.3 : wax.spot,
    back: { ...wax.back, a: (wax.back.a ?? 0) * dim },
    lava: phone ? LAVA_ON_PHONES : LAVA,
    free: LOOSE,
    fs: phone || (month && !viewing) ? 0 : wax.fs,
    pool: viewing ? 0 : phone ? 74 : writing ? 96 : 0,
    lead: true,
    front: { ...wax.front, k: month ? (phone ? 9 : 34) : wax.front.k },
  };
}
