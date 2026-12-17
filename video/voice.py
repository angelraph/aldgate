"""Generate the narration: one mp3 per scene plus word timings, an SRT and a transcript."""
import asyncio, json, sys
import edge_tts

VOICE = "en-US-AndrewNeural"
RATE = "-3%"
ONLY = sys.argv[1:]


def ts(ms):
    h, ms = divmod(int(ms), 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02},{ms:03}"


async def one(scene):
    c = edge_tts.Communicate(scene["text"], VOICE, rate=RATE, boundary="WordBoundary")
    words = []
    with open(f"public/voice/{scene['id']}.mp3", "wb") as f:
        async for chunk in c.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                words.append({"t": chunk["offset"] / 10000, "d": chunk["duration"] / 10000, "w": chunk["text"]})
    json.dump(words, open(f"public/voice/{scene['id']}.json", "w"), indent=0)
    print(scene["id"], len(words), "words", round((words[-1]["t"] + words[-1]["d"]) / 1000, 1), "s")


async def main():
    scenes = json.load(open("narration.json"))
    for s in scenes:
        if not ONLY or s["id"] in ONLY:
            for attempt in range(4):
                try:
                    await one(s)
                    break
                except Exception as e:
                    print("retry", s["id"], e)
                    await asyncio.sleep(3)
    with open("transcript.md", "w", encoding="utf-8") as t:
        t.write("# Aldgate demo video: transcript\n\n")
        for s in scenes:
            t.write(s["text"] + "\n\n")


asyncio.run(main())
