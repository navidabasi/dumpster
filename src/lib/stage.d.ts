type Rgb = readonly [number, number, number];

type Wax = {
  k?: number;
  R?: number;
  a?: number;
  edge?: number;
  glow: number;
  fall?: number;
  halo?: Rgb;
  hot: Rgb;
  mid: Rgb;
  cool: Rgb;
  rim: Rgb;
  shine?: number;
};

export type Aim =
  | { kind: "land"; sec: (card: number) => void }
  | { kind: "theatre"; lead: boolean; sec: (card: number) => void }
  | {
      kind: "wax";
      id: number;
      top: Rgb;
      bot: Rgb;
      spot: number;
      follow: number;
      fs: number;
      touch: number;
      smear: number;
      focus: number;
      back: Wax;
      front: Wax;
      lava: readonly (readonly number[])[];
      free: readonly (readonly number[])[];
      lead: boolean;
      sec: (card: number) => void;
    };

export type StageHandle = {
  /** Something on the page moved: measure again. */
  touch(): void;
  /** A key was pressed: the light and wax hold still while someone types. */
  tap(): void;
  /** A drop of wax with this radius falls out of the main shape. */
  drop(radius: number): void;
  /** The landfill's edges shake as a new layer lands. */
  thud(): void;
  stop(): void;
};

export function mount(root: HTMLElement, look: (width: number, height: number) => Aim): StageHandle;
