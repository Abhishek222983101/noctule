"""Makes every sound of the site from nothing but arithmetic, so there is nothing to licence. Run: python3 sound/make.py
night.mp3 and morning.mp3 are loops: the file holds one round and a little more, and the page loops inside it."""
import json, os, subprocess, sys
import numpy as np

R = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "public", "sound")
rng = np.random.default_rng(7)

def band(noise_len, low, high, slope=1.0):
    """Circular noise between two pitches: it fits its own beginning."""
    spec = np.fft.rfft(rng.standard_normal(noise_len))
    f = np.fft.rfftfreq(noise_len, 1 / R)
    keep = 1 / (1 + (low / np.maximum(f, 1)) ** 4) / (1 + (f / high) ** 4) / np.maximum(f, 20) ** (slope / 2)
    out = np.fft.irfft(spec * keep, noise_len)
    return out / np.abs(out).max()

def ring(x, at, one):
    """Adds a sound to a loop. What runs over the end comes in again at the start."""
    ix = (int(at * R) + np.arange(len(one))) % x.shape[-1]
    np.add.at(x, ix, one)

def hall(x, seconds=2.6, wet=0.4, seed=1):
    n = x.shape[-1]
    r = np.random.default_rng(seed)
    t = np.arange(int(seconds * R)) / R
    tail = np.zeros(n)
    tail[: len(t)] = r.standard_normal(len(t))[:n] * np.exp(-t * 6.9 / seconds)
    spec = np.fft.rfft(tail)
    f = np.fft.rfftfreq(n, 1 / R)
    spec *= 1 / (1 + (f / 2600) ** 2) * (f > 160)
    wetness = np.fft.irfft(np.fft.rfft(x) * spec, n)
    return x * (1 - wet * 0.5) + wetness / (np.sqrt((tail ** 2).sum())) * wet * 1.6

def felt(pitch, length=4.0, loud=1.0):
    """A piano with a cloth between hammer and string."""
    t = np.arange(int(length * R)) / R
    x = sum(a * np.sin(2 * np.pi * pitch * k * (1 + 0.0004 * k * k) * t) * np.exp(-t * (0.9 + 0.75 * k)) for k, a in [(1, 1), (2, 0.42), (3, 0.16), (4, 0.07), (5, 0.03)])
    knock = np.random.default_rng(int(pitch)).standard_normal(len(t)) * np.exp(-t * 90)
    knock = np.convolve(knock, np.ones(40) / 40, "same") * 0.35
    fade = np.minimum(1, t / 0.006) * np.minimum(1, (length - t) / 0.4)
    return (x + knock) * fade * loud

def pad(n, chord, start, length, bright=1.0):
    t = np.arange(int(length * R)) / R
    swell = np.sin(np.pi * np.clip(t / length, 0, 1)) ** 1.3
    x = np.zeros(len(t))
    for m, p in enumerate(chord):
        for k, a in [(1, 1), (2, 0.3 * bright), (3, 0.1 * bright)]:
            for d in (-0.6, 0.7):
                x += a * np.sin(2 * np.pi * (p * k + d * (0.4 + 0.1 * m)) * t + m * 1.7 + k + d)
    return x * swell / len(chord) / 2

hz = lambda note: 440 * 2 ** ((note - 69) / 12)

def loop(name, seconds, chords, tune, extra, bright):
    n = int(seconds * R)
    left, right = np.zeros(n), np.zeros(n)
    part = seconds / len(chords)
    for k, chord in enumerate(chords):
        one = pad(n, [hz(c) for c in chord], 0, part * 1.7, bright) * 0.15
        ring(left, k * part, one)
        ring(right, k * part + 0.013, one)
    for at, note, loud in tune:
        one = felt(hz(note), 4.5, loud * 0.17)
        side = 0.5 + 0.22 * np.sin(note * 2.1)
        ring(left, at, one * (1 - side) * 1.6)
        ring(right, at + 0.004, one * side * 1.6)
    left, right = hall(left, 3.2, 0.5, 1), hall(right, 3.2, 0.5, 2)
    extra(left, right, n)
    write(name, np.stack([left, right]), 0.62, round_trip=True, kbps=80)

def write(name, x, peak, round_trip=False, kbps=64):
    x = np.atleast_2d(x)
    x = np.tanh(x / np.abs(x).max() * 1.15) * peak
    if round_trip:
        more = int(0.4 * R)
        x = np.concatenate([x, x[:, :more]], axis=1)
    raw = (x.T * 32767).astype("<i2").tobytes()
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "s16le", "-ar", str(R), "-ac", str(x.shape[0]), "-i", "-", "-c:a", "libmp3lame", "-b:a", f"{kbps}k", os.path.join(OUT, name)], input=raw, check=True)

# ---------- the night: wind in the street, crickets far off, a slow piano ----------
def street(left, right, n):
    t = np.arange(n) / R
    long = n / R
    for side, x in enumerate((left, right)):
        wind = band(n, 90, 520, 1.6)
        x += wind * 0.07 * (0.6 + 0.4 * np.sin(2 * np.pi * (3 * t / long + side * 0.18)))
        for who in range(3):
            pitch = 4100 + 260 * who + 90 * side
            beat = np.clip(np.sin(2 * np.pi * round((1.1 + 0.17 * who) * long) * t / long), 0, 1) ** 2 * np.clip(np.sin(2 * np.pi * round(27 * long) * t / long), 0, 1)
            x += np.sin(2 * np.pi * round(pitch * long) * t / long) * beat * 0.0042 * (1 if (who + side) % 2 else 0.5)

def garden(left, right, n):
    for x in (left, right):
        x += band(n, 200, 1500, 1.4) * 0.02
    for k in range(26):
        at = rng.uniform(0, n / R)
        base = rng.choice([2900, 3500, 4200, 5000])
        count = rng.integers(2, 6)
        side = rng.uniform(0.2, 0.8)
        for m in range(count):
            t = np.arange(int(0.085 * R)) / R
            bend = base * (1 + 0.16 * np.sin(np.pi * t / 0.085 + m) - 0.05 * m)
            chirp = np.sin(2 * np.pi * np.cumsum(bend) / R) * np.sin(np.pi * t / 0.085) ** 2 * 0.02
            ring(left, at + m * 0.115, chirp * (1 - side))
            ring(right, at + m * 0.115 + 0.0003, chirp * side)

NIGHT = [[45, 52, 57, 60], [41, 48, 57, 60], [48, 52, 55, 64], [43, 50, 55, 59]]
TUNE = [(0.4, 76, 0.8), (1.9, 72, 0.6), (4.6, 71, 0.55), (6.2, 72, 0.5), (8.3, 69, 0.85), (10.1, 72, 0.5), (12.9, 76, 0.55), (16.4, 79, 0.75), (17.9, 76, 0.6), (20.6, 74, 0.55), (22.1, 72, 0.5), (24.4, 74, 0.8), (26.3, 71, 0.55), (28.9, 67, 0.6), (30.4, 71, 0.4)]
MORNING = [[48, 55, 64, 67], [41, 53, 57, 65], [45, 52, 60, 64], [43, 55, 59, 62]]
SUN = [(0.3, 79, 0.8), (1.1, 84, 0.6), (2.6, 83, 0.6), (4.2, 79, 0.6), (6.3, 81, 0.8), (7.1, 84, 0.55), (8.7, 77, 0.6), (12.3, 76, 0.8), (13.1, 79, 0.6), (14.6, 84, 0.6), (18.3, 74, 0.75), (19.1, 79, 0.6), (20.6, 83, 0.6), (22.2, 86, 0.45)]

# ---------- the small sounds: one file, a list of where each begins ----------
def t_(s): return np.arange(int(s * R)) / R
def hiss(s, low, high): return band(int(s * R), low, high, 0)
def key(n):
    t = t_(0.13)
    return hiss(0.13, 1500, 6500) * np.exp(-t * 260) * 0.7 + np.sin(2 * np.pi * (176 + 14 * n) * t) * np.exp(-t * 62) * 0.8 + np.roll(hiss(0.13, 900, 4200) * np.exp(-t * 190), int(0.055 * R)) * 0.22 * (t > 0.055)
def lamp():
    t = t_(0.3)
    tick = lambda at, p, a: a * (t > at) * np.exp(-np.maximum(0, t - at) * 120) * (np.sin(2 * np.pi * p * (t - at)) + 0.5 * np.sin(2 * np.pi * p * 2.76 * (t - at)))
    return tick(0.0, 1750, 0.5) + tick(0.05, 1180, 1) + hiss(0.3, 2000, 8000) * np.exp(-t * 200) * 0.4
def down():
    t = t_(1.9)
    fall = 118 * np.exp(-t * 1.5) + 22
    hum = sum(a * np.sin(k * 2 * np.pi * np.cumsum(fall) / R) for k, a in [(1, 1), (2, 0.6), (3, 0.35), (5, 0.16)]) * np.exp(-t * 1.7)
    clunk = np.sin(2 * np.pi * 64 * t) * np.exp(-t * 17) * 2 + hiss(1.9, 300, 3200) * np.exp(-t * 55) * 1.5
    return (hum * 0.55 + clunk) * np.minimum(1, (1.9 - t) / 0.3)
def up():
    t = t_(1.3)
    rise = 30 + 90 * (1 - np.exp(-t * 4))
    hum = sum(a * np.sin(k * 2 * np.pi * np.cumsum(rise) / R) for k, a in [(1, 1), (2, 0.6), (3, 0.3)]) * np.minimum(1, t * 3) * np.exp(-np.maximum(0, t - 0.35) * 3.4)
    return (hum * 0.6 + hiss(1.3, 400, 4200) * np.exp(-t * 80)) * np.minimum(1, (1.3 - t) / 0.3)
def stamp():
    t = t_(0.5)
    return np.sin(2 * np.pi * (96 - 60 * np.minimum(t, 0.3)) * t) * np.exp(-t * 19) * 1.6 + hiss(0.5, 180, 1800) * np.exp(-t * 48) + np.roll(hiss(0.5, 900, 5000) * np.exp(-t * 60), int(0.19 * R)) * 0.16 * (t > 0.19)
def ping():
    t = t_(1.4)
    one = np.sin(2 * np.pi * (1480 - 90 * t) * t) * np.exp(-t * 7)
    return one * 0.6 + np.roll(one, int(0.24 * R)) * 0.26 * (t > 0.24) + np.roll(one, int(0.5 * R)) * 0.1 * (t > 0.5)

def small():
    made = {f"key{n}": (key(n), 0.62) for n in range(3)} | {"lamp": (lamp(), 0.6), "down": (down(), 0.95), "up": (up(), 0.7), "stamp": (stamp(), 0.95), "ping": (ping(), 0.4)}
    # One tone for each of the crew.
    for n, note in enumerate([69, 72, 74, 76, 79, 81, 84]):
        x = np.concatenate([felt(hz(note), 1.6), np.zeros(int(0.6 * R))])
        made[f"crew{n}"] = (hall(x, 1.4, 0.35), 0.42)
    return made

def sprite(name, made, kbps, rate=R):
    gap = np.zeros(int(0.12 * rate))
    row, at, where = [gap], 0.12, {}
    for key_, (x, loud) in made.items():
        x = x / max(1e-9, np.abs(x).max()) * loud
        where[key_] = [round(at, 4), round(len(x) / rate, 4)]
        row += [x, gap]
        at += len(x) / rate + 0.12
    raw = (np.concatenate(row) * 32767).astype("<i2").tobytes()
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "s16le", "-ar", str(rate), "-ac", "1", "-i", "-", "-c:a", "libmp3lame", "-b:a", f"{kbps}k", os.path.join(OUT, name)], input=raw, check=True)
    return where

if __name__ == "__main__":
    loop("night.mp3", 32, NIGHT, TUNE, street, 0.7)
    loop("morning.mp3", 24, MORNING, SUN, garden, 1.2)
    where = {"small": sprite("small.mp3", small(), 80)}
    said = os.path.join(HERE, "said.raw")
    if len(sys.argv) > 1:
        # The voice of Orca on Linux is eSpeak. sound/say.py has it say the recorded lines, inside the box the Ear works in.
        lines = json.load(open(os.path.join(sys.argv[1], "said.json")))
        rate = lines["rate"]
        pcm = np.fromfile(os.path.join(sys.argv[1], "said.raw"), "<i2").astype(float)
        where["voice"] = sprite("voice.mp3", {one["text"]: (pcm[one["from"]: one["to"]], 0.7) for one in lines["lines"]}, 40, rate)
    json.dump(where, open(os.path.join(HERE, "where.json"), "w"), indent=1)
    print({k: len(v) for k, v in where.items()})
