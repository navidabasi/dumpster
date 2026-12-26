const PLAYED = "dumpster:lights-on";

function played(): boolean {
  try {
    return sessionStorage.getItem(PLAYED) !== null;
  } catch {
    return false;
  }
}

function remember(): void {
  try {
    sessionStorage.setItem(PLAYED, "1");
  } catch {
    // storage is blocked: then it is once per page load
  }
}

/**
 * The light being switched on, once per session: refreshing or coming back in the same tab stays
 * silent. Browsers keep a page silent until the first click or key press, so there it gets that
 * one, and never another.
 */
export function playStartup(): () => void {
  if (played()) return () => {};
  const sound = new Audio("/sounds/startup.mp3");
  sound.volume = 0.75;
  const stop = () => {
    window.removeEventListener("click", onFirst, true);
    window.removeEventListener("keydown", onFirst, true);
  };
  const done = () => {
    stop();
    remember();
  };
  const onFirst = () => {
    done();
    sound.play().catch(() => {});
  };
  window.addEventListener("click", onFirst, true);
  window.addEventListener("keydown", onFirst, true);
  sound.play().then(done, () => {});
  return stop;
}
