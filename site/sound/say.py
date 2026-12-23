"""Has eSpeak say every recorded line, at the pace Orca uses. It runs inside the Ear's own image, where eSpeak is:
docker run --rm --network none -v "$PWD/sound":/code:ro -v <folder with lines.json>:/work --entrypoint python3 <image> /code/say.py"""
import ctypes, json, sys

lib = ctypes.CDLL("libespeak-ng.so.1")
CALL = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.POINTER(ctypes.c_short), ctypes.c_int, ctypes.c_void_p)
pcm = bytearray()

@CALL
def take(wave, count, _events):
    if wave and count > 0:
        pcm.extend(ctypes.string_at(wave, count * 2))
    return 0

rate = lib.espeak_Initialize(2, 0, None, 0)
assert rate > 0, "eSpeak does not start"
lib.espeak_SetSynthCallback(take)
assert lib.espeak_SetVoiceByName(b"en-us") == 0
lib.espeak_SetParameter(1, int(sys.argv[1]) if len(sys.argv) > 1 else 215, 0)
made = []
for text in json.load(open("/work/lines.json")):
    start = len(pcm) // 2
    raw = text.encode()
    assert lib.espeak_Synth(raw, len(raw) + 1, 0, 1, 0, 1, None, None) == 0
    lib.espeak_Synchronize()
    made.append({"text": text, "from": start, "to": len(pcm) // 2})
open("/work/said.raw", "wb").write(pcm)
json.dump({"rate": rate, "lines": made}, open("/work/said.json", "w"))
print(rate, len(made), round(len(pcm) / 2 / rate, 1), "s")
