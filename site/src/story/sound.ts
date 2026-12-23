// Off until someone turns it on. Every sound also has its words on the screen.
let on = false;
let audio: AudioContext | null = null;

function tap(pitch: number, length: number, loud: number): void {
  if (!on) return;
  audio ??= new AudioContext();
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  tone.type = "triangle";
  tone.frequency.value = pitch;
  volume.gain.setValueAtTime(loud, audio.currentTime);
  volume.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + length);
  tone.connect(volume).connect(audio.destination);
  tone.start();
  tone.stop(audio.currentTime + length);
}

export const sound = {
  key: (): void => tap(190, 0.05, 0.12),
  click: (): void => tap(520, 0.08, 0.16),
  down: (): void => tap(58, 0.9, 0.5),
  /** The visitor's own browser voice reads the recorded words. */
  say(words: string): void {
    if (!on || words === "" || !("speechSynthesis" in window)) return;
    speechSynthesis.cancel();
    const line = new SpeechSynthesisUtterance(words);
    line.lang = "en";
    line.rate = 1.5;
    speechSynthesis.speak(line);
  },
  /** The switch is in the bar; the M key does the same. */
  start(): void {
    const set = (next: boolean): void => {
      on = next;
      if (!on && "speechSynthesis" in window) speechSynthesis.cancel();
      sound.click();
      dispatchEvent(new CustomEvent("noctule:sound", { detail: on }));
    };
    addEventListener("noctule:ask-sound", (event) => set((event as CustomEvent<boolean>).detail));
    addEventListener("noctule:stamp", () => tap(90, 0.16, 0.4));
    addEventListener("keydown", (event) => {
      const typing = event.target instanceof HTMLInputElement;
      if (event.key.toLowerCase() === "m" && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) set(!on);
    });
  },
};
