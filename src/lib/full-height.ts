/**
 * Opened from an iPhone's home screen, the page can lose a strip at the bottom, as high as the status
 * bar, once the keyboard or another app has been up (bugs.webkit.org 254868 and 313800). Three things
 * against it: html[data-home] in app.css, taking the page out and putting it back so the phone measures
 * again, and where neither helps, giving the strip the colour of the bottom of the page.
 */
export function keepFullHeight(root: HTMLElement): () => void {
  const home = (navigator as { standalone?: boolean }).standalone === true;
  document.documentElement.toggleAttribute("data-home", home);
  const missing = () => innerWidth === screen.width && screen.height - innerHeight > 4;
  const writing = () => document.activeElement?.matches("input, textarea") ?? false;
  let gaveUpAt = 0;
  // phones that don't know dvh count the browser's own bars as part of 100vh
  const old = !CSS.supports("height", "100dvh");
  const fit = () => root.style.setProperty("--H", `${innerHeight}px`);
  if (old) fit();

  const check = () => {
    if (writing()) return;
    // the phone pushes the page up to show the box above the keyboard, and may leave it there
    if (root.offsetHeight <= innerHeight + 80) window.scrollTo(0, 0);
    if (!home) return;
    if (missing() && innerHeight !== gaveUpAt) {
      putBack(root);
      gaveUpAt = innerHeight;
    }
    if (!missing()) gaveUpAt = 0;
    document.documentElement.toggleAttribute("data-short", missing());
  };

  let timers: number[] = [];
  const soon = () => {
    if (old) fit();
    timers.forEach(clearTimeout);
    // the keyboard takes a moment to leave
    timers = [150, 700].map((ms) => window.setTimeout(check, ms));
  };
  soon();
  window.addEventListener("resize", soon);
  window.addEventListener("focusout", soon);
  document.addEventListener("visibilitychange", soon);
  return () => {
    timers.forEach(clearTimeout);
    window.removeEventListener("resize", soon);
    window.removeEventListener("focusout", soon);
    document.removeEventListener("visibilitychange", soon);
  };
}

function putBack(root: HTMLElement): void {
  const focused = document.activeElement;
  const scrolled = [...root.querySelectorAll("*")]
    .filter((node) => node.scrollTop || node.scrollLeft)
    .map((node) => ({ node, top: node.scrollTop, left: node.scrollLeft }));
  root.style.display = "none";
  void root.offsetHeight;
  root.style.display = "";
  // nobody should notice: same place, same focus, and nothing makes its entrance again
  for (const { node, top, left } of scrolled) node.scrollTo({ top, left, behavior: "instant" });
  if (focused instanceof HTMLElement && root.contains(focused)) focused.focus({ preventScroll: true });
  for (const animation of root.getAnimations({ subtree: true }))
    if (animation instanceof CSSAnimation && animation.effect?.getComputedTiming().endTime !== Infinity)
      animation.finish();
}
