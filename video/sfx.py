"""Soft ambient bed and UI sounds, made locally (no stock audio)."""
import numpy as np, wave
SR = 44100
def save(name, x):
    x = np.clip(x, -1, 1)
    st = np.stack([x[0], x[1]], 1) if x.ndim == 2 else np.stack([x, x], 1)
    with wave.open(f"public/{name}", "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((st * 32767).astype(np.int16).tobytes())

# click: short filtered tick
t = np.arange(int(SR * 0.06)) / SR
click = (np.sin(2 * np.pi * 1800 * t) * 0.5 + np.random.randn(len(t)) * 0.15) * np.exp(-t * 90)
save("click.wav", click * 0.6)

# whoosh: filtered noise swell
t = np.arange(int(SR * 0.7)) / SR
n = np.random.randn(len(t)); k = np.ones(40) / 40; n = np.convolve(n, k, "same")
env = np.sin(np.pi * t / t[-1]) ** 2
save("whoosh.wav", n * env * 0.5)

# ambient pad: Am9 - Fmaj9 - Cmaj9 - G6/9, 8 s each, slow attack, warm partials
def midi(m): return 440 * 2 ** ((m - 69) / 12)
chords = [[45, 57, 60, 64, 67, 71], [41, 57, 60, 64, 65, 67], [48, 55, 59, 62, 64, 67], [43, 55, 59, 62, 64, 69]]
L = 8.0; total = 250
N = int(SR * total)
out = np.zeros((2, N))
tt = np.arange(int(SR * (L + 3))) / SR
for i in range(int(total / L) + 1):
    ch = chords[i % 4]
    seg = np.zeros((2, len(tt)))
    for j, m in enumerate(ch):
        f = midi(m)
        ph = np.random.rand() * 6.28
        v = np.sin(2 * np.pi * f * tt + ph) + 0.25 * np.sin(2 * np.pi * 2 * f * tt + ph) + 0.08 * np.sin(2 * np.pi * 3 * f * tt)
        v *= (1 + 0.15 * np.sin(2 * np.pi * 0.2 * tt + j))
        pan = 0.5 + 0.35 * np.sin(j * 1.7)
        g = 0.5 if m < 50 else 0.22
        seg[0] += v * g * (1 - pan); seg[1] += v * g * pan
    env = np.minimum(1, tt / 2.5) * np.minimum(1, np.maximum(0, (L + 3 - tt) / 3))
    seg *= env
    a = int(i * L * SR); b = min(N, a + len(tt))
    if a >= N: break
    out[:, a:b] += seg[:, : b - a]
# gentle lowpass + normalise
k = np.ones(12) / 12
out = np.stack([np.convolve(c, k, "same") for c in out])
out /= np.abs(out).max()
fade = np.minimum(1, np.arange(N) / (SR * 3)) * np.minimum(1, (N - np.arange(N)) / (SR * 4))
save("pad.wav", out * fade * 0.8)
print("ok")
