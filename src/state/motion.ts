import { ICONS } from "@/lib/icons";
import { calm, find, frame, rig } from "./rig";
import type { State, View } from "./store";

const EASE = "cubic-bezier(.22,1,.3,1)";
const KEPT_DATA = new Set(["data-n", "data-v", "data-on"]);

function copyOf(node: HTMLElement, box: DOMRect, zoom: number): HTMLElement {
  const at = node.getBoundingClientRect();
  const copy = node.cloneNode(true) as HTMLElement;
  const wrap = document.createElement("div");
  const texts = node.querySelectorAll("textarea");
  for (const part of [copy, ...copy.querySelectorAll("*")]) {
    part.removeAttribute("id");
    for (const { name } of [...part.attributes]) {
      if (name.startsWith("data-") && !KEPT_DATA.has(name)) part.removeAttribute(name);
    }
  }
  copy.querySelectorAll("textarea").forEach((text, k) => {
    text.value = texts[k].value;
  });
  wrap.style.cssText = "position:absolute;inset:0;overflow:visible;background:none";
  wrap.className = node.closest(".o")?.className ?? "";
  Object.assign(copy.style, {
    position: "absolute",
    margin: "0",
    right: "auto",
    bottom: "auto",
    left: `${(at.left - box.left) / zoom}px`,
    top: `${(at.top - box.top) / zoom}px`,
    width: `${at.width / zoom}px`,
    height: `${at.height / zoom}px`,
  });
  wrap.appendChild(copy);
  return wrap;
}

/** The month drifts off as a copy of itself, while the page is already back behind it. */
export function beforeMove(s: State, to: View, dir: 1 | -1): void {
  const { root } = rig;
  const ghosts = find(".ghosts");
  if (!root || !ghosts || calm() || s.view !== "month" || to === "month") return;
  const { box, zoom } = frame(root);
  ghosts.textContent = "";
  for (const node of root.querySelectorAll<HTMLElement>(".shell .overlay, .shell .mo")) {
    const wrap = copyOf(node, box, zoom);
    const scroller = node.querySelector(".calScroll");
    ghosts.appendChild(wrap);
    if (scroller) wrap.querySelector(".calScroll")!.scrollTop = scroller.scrollTop;
    wrap.animate(
      [
        { opacity: 1, transform: "none" },
        { opacity: 0, transform: `translateY(${-dir * 54}px)` },
      ],
      { duration: 300, easing: "cubic-bezier(.5,0,.85,.45)", fill: "forwards" },
    ).onfinish = () => wrap.remove();
  }
}

/** The month comes in. */
export function afterMove(s: State, from: View): void {
  if (s.view !== "month" || from === "month" || calm()) return;
  find(".shell .mo")?.animate(
    [
      { opacity: 0, transform: "translateY(66px)" },
      { opacity: 1, transform: "none" },
    ],
    {
      duration: 620,
      easing: EASE,
    },
  );
}

const HEART = `<svg class="hrt" viewBox="0 0 24 24" width="100%" height="100%"><path d="${ICONS.heart}"></path></svg>`;

/** Hearts fly out of the button, and in the default theme the light blushes. */
export function burst(from: Element): void {
  const { root } = rig;
  const layer = find(".fx");
  if (!root || !layer || calm()) return;
  const { box, zoom } = frame(root);
  const at = from.getBoundingClientRect();
  const x = (at.left + at.width / 2 - box.left) / zoom;
  const y = (at.top + at.height / 2 - box.top) / zoom;
  const place = (dx: number, dy: number, scale: number, turn = 0) =>
    `translate(${x + dx}px,${y + dy}px) scale(${scale}) rotate(${turn}deg)`;
  const add = (cls: string, html: string, size: number, frames: Keyframe[], timing: KeyframeAnimationOptions) => {
    const node = document.createElement("i");
    node.className = cls;
    node.innerHTML = html;
    if (size) {
      node.style.width = node.style.height = `${size}px`;
      node.style.margin = `${-size / 2}px`;
    }
    layer.appendChild(node);
    node.animate(frames, { fill: "both", ...timing }).onfinish = () => node.remove();
  };

  add(
    "ring",
    "",
    0,
    [
      { transform: place(0, 0, 0.2), opacity: 0.95 },
      { transform: place(0, 0, 1.7), opacity: 0 },
    ],
    { duration: 560, easing: "cubic-bezier(.15,.7,.3,1)" },
  );
  for (let k = 0; k < 11; k++) {
    const angle = -Math.PI / 2 + (k - 5) * 0.44 + (Math.random() - 0.5) * 0.3;
    const far = 46 + Math.random() * 62;
    const dx = Math.cos(angle) * far;
    const dy = Math.sin(angle) * far;
    const turn = (Math.random() - 0.5) * 70;
    add(
      "",
      HEART,
      9 + Math.random() * 13,
      [
        { transform: place(0, 0, 0.2), opacity: 1 },
        { transform: place(dx, dy, 1, turn * 0.6), opacity: 1, offset: 0.38, easing: "cubic-bezier(.4,0,.7,.5)" },
        { transform: place(dx * 1.25, dy + 34 - (k % 3) * 26, 0.7, turn), opacity: 0 },
      ],
      { duration: 900 + Math.random() * 500, easing: "cubic-bezier(.1,.8,.3,1)" },
    );
  }
  find(".flush")?.animate([{ opacity: 0 }, { opacity: 1, offset: 0.22 }, { opacity: 0 }], {
    duration: 1500,
    easing: "ease-out",
  });
}

/** After the greeting, your face flies up to its place in the header. */
export function flyHome(): void {
  const { root } = rig;
  const face = find(".helloFace");
  const home = find(".shell .accountAvatar, .shell .face");
  if (!root || !face || !home || calm()) return;
  const { zoom } = frame(root);
  const a = face.getBoundingClientRect();
  const b = home.getBoundingClientRect();
  const x = (b.left + b.width / 2 - a.left - a.width / 2) / zoom;
  const y = (b.top + b.height / 2 - a.top - a.height / 2) / zoom;
  find(".hello")?.classList.add("off");
  face.animate([{ transform: "none" }, { transform: `translate(${x}px,${y}px) scale(${b.width / a.width})` }], {
    duration: 640,
    easing: "cubic-bezier(.5,0,.15,1)",
    fill: "forwards",
  });
}
