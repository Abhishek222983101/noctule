// Off until someone turns it on. Every sound also has its words on the screen, and nothing is loaded before it is wanted.
// The files are our own: sound/make.py makes them. The voice is eSpeak, which Orca speaks with, saying the recorded lines.
import where from "../../sound/where.json";

type Marks = Record<string, number[]>;
const MARKS: { small: Marks; voice: Marks } = where;
/** The loops hold a little more than one round, so the seam is never heard. */
const ROUND = { night: 32, morning: 24 } as const;
type Bed = keyof typeof ROUND;

let on = false;
let audio: AudioContext | null = null;
let out: GainNode | null = null;
const files = new Map<string, Promise<AudioBuffer | null>>();
const beds = new Map<Bed, GainNode>();
let bed: Bed = "night";
let voice: AudioBufferSourceNode | null = null;

/** The bytes can come early; only a click may turn them into sound. */
const early = new Map<string, Promise<ArrayBuffer>>();
const bytes = (name: string): Promise<ArrayBuffer> => {
  let one = early.get(name);
  if (one === undefined) {
    // The films wait while a sound is on its way.
    dispatchEvent(new CustomEvent("noctule:first", { detail: 1 }));
    one = fetch(`/sound/${name}.mp3`, { priority: "high" })
      .then((answer) => (answer.ok ? answer.arrayBuffer() : Promise.reject(new Error(String(answer.status)))))
      .finally(() => dispatchEvent(new CustomEvent("noctule:first", { detail: -1 })));
    early.set(name, one);
    one.catch(() => early.delete(name));
  }
  return one;
};
const file = (name: string): Promise<AudioBuffer | null> => {
  let one = files.get(name);
  if (one === undefined) {
    one = bytes(name)
      .then((raw) => audio?.decodeAudioData(raw.slice(0)) ?? null)
      .catch(() => {
        files.delete(name);
        return null;
      });
    files.set(name, one);
  }
  return one;
};

/** Plays a piece of one of the two files with many short sounds. */
const play = async (from: "small" | "voice", name: string, loud = 1): Promise<void> => {
  const mark = MARKS[from][name];
  if (!on || audio === null || out === null || mark === undefined) return;
  const sounds = await file(from);
  if (sounds === null || !on) return;
  const one = audio.createBufferSource();
  const volume = audio.createGain();
  volume.gain.value = loud;
  one.buffer = sounds;
  one.connect(volume).connect(out);
  if (from === "voice") {
    voice?.stop();
    voice = one;
    // The music steps back while somebody speaks.
    const music = beds.get(bed)?.gain;
    music?.cancelScheduledValues(audio.currentTime);
    music?.setTargetAtTime(0.12, audio.currentTime, 0.06);
    music?.setTargetAtTime(0.5, audio.currentTime + (mark[1] ?? 0) + 0.6, 0.6);
  }
  one.start(0, mark[0] ?? 0, mark[1] ?? 0);
};

const setBed = async (which: Bed): Promise<void> => {
  bed = which;
  if (!on || audio === null || out === null) return;
  if (!beds.has(which)) {
    const volume = audio.createGain();
    volume.gain.value = 0;
    volume.connect(out);
    beds.set(which, volume);
    const music = await file(which);
    if (music === null) {
      beds.delete(which);
      return;
    }
    const one = audio.createBufferSource();
    Object.assign(one, { buffer: music, loop: true, loopStart: 0.1, loopEnd: 0.1 + ROUND[which] });
    one.connect(volume);
    one.start(0, 0.1);
  }
  for (const [name, volume] of beds) volume.gain.setTargetAtTime(name === bed ? 0.5 : 0, audio.currentTime, 0.9);
};

/** The switch. It has to happen inside the click itself, or the browser keeps quiet. */
const set = (next: boolean): void => {
  on = next;
  if (on && audio === null) {
    audio = new AudioContext({ latencyHint: "interactive" });
    out = audio.createGain();
    out.gain.value = 0;
    out.connect(audio.destination);
  }
  if (audio !== null && out !== null) {
    if (on) {
      void audio.resume();
      out.gain.setTargetAtTime(0.9, audio.currentTime, 0.12);
      void setBed(bed);
      void play("small", "lamp", 0.7);
      void file("voice");
    } else {
      out.gain.setTargetAtTime(0, audio.currentTime, 0.12);
      const quiet = audio;
      setTimeout(() => {
        if (!on) void quiet.suspend();
      }, 700);
    }
  }
  dispatchEvent(new CustomEvent("noctule:sound", { detail: on }));
};

export const sound = {
  key: (): void => void play("small", `key${Math.floor(Math.random() * 3)}`, 0.8),
  click: (): void => void play("small", "lamp"),
  down(): void {
    void play("small", "down");
    // The music goes with the power, and comes back with it.
    if (audio !== null) for (const volume of beds.values()) volume.gain.setTargetAtTime(0, audio.currentTime, 0.25);
  },
  up(): void {
    void play("small", "up");
    void setBed(bed);
  },
  crew: (n: number): void => void play("small", `crew${n}`),
  ping: (): void => void play("small", "ping", 0.7),
  /** What the screen reader says at this place, in its own voice. */
  say: (words: string): void => void play("voice", words, 1),
  /** Fetches the voice when it is about to be wanted, so that a click is answered at once. */
  soon: (): void => void bytes("voice").catch(() => undefined),
  /** Resolves when the voice can speak, or when it is clear that it can't. */
  ready: (): Promise<unknown> => file("voice"),
  /** With the sound on, a line gets the time it takes to say it. */
  lasts: (words: string): number => (on ? (MARKS.voice[words]?.[1] ?? 0) * 1000 + 160 : 0),
  /** Night until the window opens, then morning. */
  hour(which: Bed): void {
    if (which !== bed) void setBed(which);
  },
  /** The switch is in the bar; the M key does the same. */
  start(): void {
    addEventListener("noctule:ask-sound", (event) => set((event as CustomEvent<boolean>).detail));
    addEventListener("noctule:stamp", () => void play("small", "stamp"));
    addEventListener("keydown", (event) => {
      const typing = event.target instanceof HTMLInputElement;
      if (event.key.toLowerCase() === "m" && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) set(!on);
    });
    document.addEventListener("visibilitychange", () => {
      if (audio === null || !on) return;
      if (document.hidden) void audio.suspend();
      else void audio.resume();
    });
  },
};
