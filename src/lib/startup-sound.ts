/**
 * The light being switched on, once each time the site opens. Browsers keep a page silent until
 * the first click or key press, so there it waits for that one.
 */
export function playStartup(): () => void {
  const sound = new Audio("/sounds/startup.mp3");
  sound.volume = 0.75;
  const play = () => sound.play().then(stop, () => {});
  const stop = () => {
    window.removeEventListener("click", play, true);
    window.removeEventListener("keydown", play, true);
  };
  window.addEventListener("click", play, true);
  window.addEventListener("keydown", play, true);
  void play();
  return stop;
}
