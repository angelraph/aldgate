// Turns narration.json + the word timings from voice.py into src/timeline.json:
// per scene its length in frames, the words (for syncing shots) and caption lines
// with punctuation restored from the script. Also writes captions.srt.
import fs from "node:fs";

const FPS = 30;
const LEAD = 14; // frames of picture before the voice starts
const TAIL = 22; // frames after the last word
const scenes = JSON.parse(fs.readFileSync("narration.json", "utf8"));
const out = [];
const srt = [];
let clock = 0; // seconds into the video where each scene's audio starts (approx, ignores transition overlap)
const TRANSITION = 15;

const fix = (t) => t.replace(/C K B/g, "CKB");

for (const s of scenes) {
  const words = JSON.parse(fs.readFileSync(`public/voice/${s.id}.json`, "utf8"));
  // Align each spoken word with the script so captions keep punctuation.
  const text = s.text;
  let cur = 0;
  const starts = words.map((w) => {
    const i = text.toLowerCase().indexOf(w.w.toLowerCase(), cur);
    const at = i >= 0 ? i : cur;
    cur = at + (i >= 0 ? w.w.length : 0);
    return at;
  });
  const tokens = words.map((w, k) => ({
    t: w.t / 1000,
    e: (w.t + w.d) / 1000,
    w: w.w,
    s: text.slice(starts[k], k + 1 < words.length ? starts[k + 1] : text.length).trim(),
  }));
  // Caption lines: one per sentence; long sentences split into even parts,
  // preferring to break after a comma.
  const sentences = [];
  let sent = [];
  for (const tk of tokens) { sent.push(tk); if (/[.!?:]$/.test(tk.s)) { sentences.push(sent); sent = []; } }
  if (sent.length) sentences.push(sent);
  const lines = [];
  for (const se of sentences) {
    const n = Math.ceil(se.length / 9);
    const target = se.length / n;
    let line = [];
    se.forEach((tk, k) => {
      line.push(tk);
      const left = se.length - k - 1;
      if (!left) return;
      const comma = /[,;]$/.test(tk.s);
      if (left >= 3 && (line.length >= Math.round(target) || (comma && line.length >= target - 2))) { lines.push(line); line = []; }
    });
    if (line.length) lines.push(line);
  }
  const caps = lines.map((l) => ({
    start: l[0].t,
    end: l[l.length - 1].e,
    // spelled letters ("C K B") become one word
    words: l.reduce((acc, tk) => {
      const prev = acc[acc.length - 1];
      if (prev && /^[A-Z]+$/.test(prev.s) && prev.s.length < 3 && /^[A-Z][.,]?$/.test(tk.s) && /^[A-Z]$/.test(prev.s.slice(-1)) && (prev.s.length > 1 || tk.s.length >= 1) && "CKB".includes(prev.s)) { prev.s += tk.s; return acc; }
      acc.push({ t: tk.t, s: tk.s });
      return acc;
    }, []),
  }));
  const voiceEnd = tokens[tokens.length - 1].e;
  const lead = s.lead ?? LEAD;
  const frames = lead + Math.ceil(voiceEnd * FPS) + (s.tail ?? TAIL);
  out.push({ id: s.id, frames, lead, voiceEnd, words: tokens.map(({ t, w }) => ({ t, w })), caps });
  for (const c of caps) srt.push({ a: clock + lead / FPS + c.start, b: clock + lead / FPS + c.end, text: c.words.map((w) => w.s).join(" ") });
  clock += (frames - TRANSITION) / FPS;
}

const ts = (x) => {
  const ms = Math.round(x * 1000);
  const p = (n, l = 2) => String(n).padStart(l, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};
fs.mkdirSync("src", { recursive: true });
fs.writeFileSync("src/timeline.json", JSON.stringify(out));
fs.writeFileSync("captions.srt", srt.map((c, i) => `${i + 1}\n${ts(c.a)} --> ${ts(c.b)}\n${c.text}\n`).join("\n"));
const total = out.reduce((a, s) => a + s.frames, 0) - TRANSITION * (out.length - 1);
console.log(out.map((s) => `${s.id}:${s.frames}`).join(" "));
console.log("total", total, "frames =", (total / FPS).toFixed(1), "s");
