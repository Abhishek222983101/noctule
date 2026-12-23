"""Reads the handover out: Fish Audio's free model is the person at the desk, and what the screen reader said is said by eSpeak, the
voice the reader really has. It writes <out>.mp3, and <out>.json with when each line starts and how loud every moment is.
FISH_API_KEY=… python3 -I sound/handover.py <lines.json> <espeak image> <voice id> <out without ending>"""
import array, json, math, os, pathlib, re, subprocess, sys, tempfile, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor

lines, image, voice, out = json.load(open(sys.argv[1])), sys.argv[2], sys.argv[3], pathlib.Path(sys.argv[4])
here, work, RATE = pathlib.Path(__file__).parent.resolve(), pathlib.Path(tempfile.mkdtemp(prefix="handover-", dir=os.environ.get("TMPDIR"))), 44100
CLEAN = "silenceremove=start_periods=1:start_threshold=-46dB:start_silence=0.03,areverse,silenceremove=start_periods=1:start_threshold=-46dB:start_silence=0.1,areverse,highpass=f=70,loudnorm=I=-17:TP=-1.5:LRA=8"
MOOD = {"needs you": "calm, warm", "opened up": "warm, pleased", "heard": "calm, curious", "refused": "dry, matter of fact", "read more": "warm, smiling"}

def fish(text, mood):
    body = json.dumps({"text": f"[{mood}] {text}", "reference_id": voice, "format": "wav", "sample_rate": RATE, "temperature": 0.7, "top_p": 0.8, "prosody": {"speed": 0.97, "normalize_loudness": True}, "normalize": True}).encode()
    head = {"Authorization": f"Bearer {os.environ['FISH_API_KEY']}", "Content-Type": "application/json", "model": "s2.1-pro-free"}
    for n in range(6):
        try:
            return urllib.request.urlopen(urllib.request.Request("https://api.fish.audio/v1/tts", body, head), timeout=60).read()
        except urllib.error.HTTPError as error:
            last = error.code
            time.sleep(1.5 + n)
    raise SystemExit(f"the voice service said {last}")

def samples(source, *how):
    raw = subprocess.run(["ffmpeg", "-v", "error", *how, "-i", str(source), "-af", CLEAN, "-ac", "1", "-ar", str(RATE), "-f", "s16le", "-"], check=True, capture_output=True).stdout
    return array.array("h", raw)

# "Last night the screen reader said: …" has two voices in it.
parts = []
for n, line in enumerate(lines):
    told = re.match(r"(.*screen reader said:|This morning it says:)\s*(.*)$", line["says"], re.S)
    parts += [(n, "desk", told[1], line["part"]), (n, "reader", told[2], line["part"])] if told and line["part"] == "heard" else [(n, "desk", line["says"], line["part"])]
quotes = [text.replace("…", ",") for _, who, text, _ in parts if who == "reader"]
said = None
if quotes:
    (work / "lines.json").write_text(json.dumps(quotes))
    subprocess.run(["docker", "run", "--rm", "--network", "none", "-u", f"{os.getuid()}:{os.getgid()}", "-v", f"{here}:/code:ro", "-v", f"{work}:/work", "--entrypoint", "python3", image, "/code/say.py", "175"], check=True, stdout=subprocess.DEVNULL)
    said = json.load(open(work / "said.json"))
with ThreadPoolExecutor(3) as pool:
    takes = list(pool.map(lambda part: fish(part[2], MOOD[part[3]]) if part[1] == "desk" else None, parts))
sound, starts, reader = array.array("h"), {}, 0
for (n, who, _, _), take in zip(parts, takes):
    if take is None:
        cut = said["lines"][reader]
        reader += 1
        whole = (work / "said.raw").read_bytes()
        (work / "part.raw").write_bytes(whole[cut["from"] * 2 : cut["to"] * 2])
        piece = samples(work / "part.raw", "-f", "s16le", "-ar", str(said["rate"]), "-ac", "1")
    else:
        (work / "part.wav").write_bytes(take)
        piece = samples(work / "part.wav")
    starts.setdefault(n, round(len(sound) / RATE, 2))
    sound.extend(piece)
    sound.extend(array.array("h", bytes(2 * int(RATE * (0.2 if who == "desk" and quotes and n + 1 <= len(lines) and lines[n]["part"] == "heard" else 0.42)))))
(work / "all.raw").write_bytes(sound.tobytes())
out.parent.mkdir(parents=True, exist_ok=True)
subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "s16le", "-ar", str(RATE), "-ac", "1", "-i", str(work / "all.raw"), "-b:a", "96k", f"{out}.mp3"], check=True)
BARS = 120
step = len(sound) // BARS
loud = [math.sqrt(sum(x * x for x in sound[k * step : (k + 1) * step : 7]) / (step / 7)) for k in range(BARS)]
json.dump({"seconds": round(len(sound) / RATE, 2), "starts": [starts[n] for n in range(len(lines))], "loud": [round(max(0.06, x / max(loud)), 2) for x in loud]}, open(f"{out}.json", "w"))
print(round(len(sound) / RATE, 1), "s", starts)
