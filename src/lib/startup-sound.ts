let sound: HTMLAudioElement | null = null;

/** Gets the sound ready, so it plays the moment you click into the box. */
export function loadStartup(): void {
  sound = new Audio("/sounds/startup.mp3");
  sound.preload = "auto";
  sound.volume = 0.75;
}

export function playStartup(): void {
  if (!sound) return;
  sound.currentTime = 0;
  sound.play().catch(() => {});
}
