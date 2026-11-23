"""
Synthesizes sound effects and the ending music from scratch with numpy: damped resonators,
filtered noise, buzzes and simple instruments.

The game uses two of them: the wrong-answer buzz and the ending music. The other effects in
public/sounds/ are free CC0 sounds from freesound.org, which the owner chose to keep (sources in
README.md); their generators stay here for reference and only ever write `<name>_new.<ext>`
files, so they can be listened to side by side but never replace the free ones.

Output defaults to `<name>_new.<ext>`; --final writes the real file names of the sounds the
game uses from here.

Usage: python scripts/generate-sfx.py [--only name,name] [--final] [--seed N]
"""
import argparse
import math
import subprocess
import wave
import zlib
from pathlib import Path
from typing import Callable

import numpy as np

SR = 44100
OUT = Path(__file__).resolve().parent.parent / 'public' / 'sounds'


# ---------------------------------------------------------------- helpers

def stable_rng(seed: int, *parts: object) -> np.random.Generator:
    return np.random.default_rng([seed, zlib.crc32(repr(parts).encode())])


def t_axis(seconds: float) -> np.ndarray:
    return np.arange(int(seconds * SR)) / SR


def spectral(x: np.ndarray, gain: Callable[[np.ndarray], np.ndarray]) -> np.ndarray:
    spectrum = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return np.fft.irfft(spectrum * gain(f), len(x))


def lowpass(x: np.ndarray, cutoff: float, order: int = 2) -> np.ndarray:
    return spectral(x, lambda f: 1 / np.sqrt(1 + (f / cutoff) ** (2 * order)))


def highpass(x: np.ndarray, cutoff: float, order: int = 2) -> np.ndarray:
    return spectral(x, lambda f: 1 / np.sqrt(1 + (cutoff / (f + 1e-9)) ** (2 * order)))


def band(x: np.ndarray, lo: float, hi: float) -> np.ndarray:
    """Smooth log-gaussian band between lo and hi."""
    centre, width = math.log(math.sqrt(lo * hi)), math.log(hi / lo) / 2
    return spectral(x, lambda f: np.exp(-0.5 * ((np.log(f + 1) - centre) / width) ** 2))


def noise(rng: np.random.Generator, seconds: float) -> np.ndarray:
    return rng.standard_normal(int(seconds * SR))


def modes(t: np.ndarray, partials: list[tuple[float, float, float]], rng: np.random.Generator) -> np.ndarray:
    """Sum of damped sines: (frequency, amplitude, decay time constant in s)."""
    out = np.zeros_like(t)
    for f, a, tau in partials:
        out += a * np.exp(-t / tau) * np.sin(2 * np.pi * f * t + rng.uniform(0, 2 * np.pi))
    return out


def env(t: np.ndarray, points: list[tuple[float, float]]) -> np.ndarray:
    xs, ys = zip(*points)
    return np.interp(t, xs, ys)


def place(dest: np.ndarray, sound: np.ndarray, at: float, gain: float = 1.0) -> None:
    i = int(at * SR)
    n = min(len(sound), len(dest) - i)
    if n > 0:
        dest[i:i + n] += gain * sound[:n]


def make_ir(rng: np.random.Generator, seconds: float, decay: float, cutoff: float = 4000) -> np.ndarray:
    n = int(seconds * SR)
    ir = lowpass(rng.standard_normal(n) * np.exp(-np.arange(n) / SR / decay), cutoff)
    return ir / np.sqrt((ir ** 2).sum())


def convolve(x: np.ndarray, ir: np.ndarray, looped: bool = False) -> np.ndarray:
    size = 1 << int(np.ceil(np.log2(len(x) + len(ir))))
    wet = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)
    out = wet[:len(x)].copy()
    if looped:
        tail = wet[len(x):len(x) + len(ir)]
        out[:len(tail)] += tail
    return out


def reverb(x: np.ndarray, ir: np.ndarray, mix: float, looped: bool = False) -> np.ndarray:
    return (1 - mix) * x + mix * convolve(x, ir, looped)


def fade(x: np.ndarray, fade_in: float = 0.002, fade_out: float = 0.01) -> np.ndarray:
    x = x.copy()
    a, b = int(fade_in * SR), int(fade_out * SR)
    if a:
        x[:a] *= np.linspace(0, 1, a)
    if b:
        x[-b:] *= np.linspace(1, 0, b)
    return x


def saw(t: np.ndarray, freq: np.ndarray | float, top: float = 8000) -> np.ndarray:
    """Band-limited saw from summed harmonics (freq may vary over time)."""
    freq = np.broadcast_to(np.asarray(freq, dtype=float), t.shape)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    out = np.zeros_like(t)
    for k in range(1, int(top / freq.min()) + 1):
        out += np.where(k * freq < top, np.sin(k * phase) / k, 0)
    return out


# ---------------------------------------------------------------- the sounds
# Each builder returns (left, right) arrays.

def button_press(rng):
    """Firm plastic click: a bright 1.3-2.4 kHz snap over a small body thump."""
    t = t_axis(0.09)
    snap = band(noise(rng, 0.09), 1200, 2800) * np.exp(-t / 0.01)
    body = modes(t, [(410, 0.15, 0.01), (1290, 0.45, 0.012), (1570, 0.3, 0.01), (2100, 0.5, 0.01)], rng)
    x = fade(snap * 2.2 + body, 0.0005, 0.01)
    return x, x


def button_release(rng):
    """The spring returning: a softer, lower click 10 ms in."""
    t = t_axis(0.07)
    x = np.zeros_like(t)
    click_t = t_axis(0.06)
    click = band(noise(rng, 0.06), 650, 2100) * np.exp(-click_t / 0.01)
    click += modes(click_t, [(740, 0.4, 0.015), (980, 0.3, 0.012), (2000, 0.15, 0.006)], rng)
    place(x, click, 0.008)
    x = fade(x, 0.0005, 0.01)
    return x, x


def switch(rng):
    """Relay clack: a tiny pre-click, the main high snap and a hollow low knock."""
    t = t_axis(0.14)
    x = np.zeros_like(t)
    hit_t = t_axis(0.12)
    for at, g, lo, hi in [(0.004, 0.25, 4000, 6000), (0.02, 1.0, 3800, 7000)]:
        snap = band(noise(rng, 0.12), lo, hi) * np.exp(-hit_t / 0.006)
        place(x, snap, at, g * 3.0)
    knock = modes(hit_t, [(420, 0.25, 0.03), (520, 0.12, 0.025), (221, 0.1, 0.04),
                          (4050, 0.35, 0.03), (4550, 0.25, 0.025)], rng)
    place(x, knock, 0.022)
    sides = [fade(x + 0.15 * band(noise(rng, 0.14), 3000, 9000) * np.exp(-t / 0.02)) for _ in range(2)]
    return sides[0], sides[1]


def countdown(rng):
    """Hollow wooden tick (C#5-ish block) with a short ring; the two sides differ slightly."""
    t = t_axis(0.27)
    sides = []
    for side in range(2):
        r = stable_rng(1, 'countdown', side)
        tone = modes(t, [(554, 1.0, 0.07), (657, 0.55, 0.05), (748, 0.75, 0.045), (1001, 0.25, 0.02)], r)
        tick = band(r.standard_normal(len(t)), 500, 1200) * np.exp(-t / 0.004) * 0.6
        sides.append(fade(tone + tick, 0.0005, 0.02))
    return sides[0], sides[1]


def correct(rng):
    """A small glassy chime: A-major triad struck as a quick upward roll, with a long faint tail."""
    t = t_axis(1.54)
    ir = make_ir(rng, 1.2, 0.35, 6000)
    sides = []
    for side, pan in enumerate((0.8, 1.0)):
        x = np.zeros_like(t)
        for i, (f, a) in enumerate([(880, 0.8), (1108.7, 0.9), (1318.5, 1.0), (1975.5, 0.35)]):
            nt = t_axis(1.5)
            # fast initial decay plus a long quiet ring, like a struck glass
            note = a * (0.75 * np.exp(-nt / 0.09) + 0.25 * np.exp(-nt / 0.45)) * np.sin(2 * np.pi * f * nt)
            note += 0.12 * a * np.exp(-nt / 0.05) * np.sin(2 * np.pi * f * 2.76 * nt)  # inharmonic shimmer
            gain = pan if i % 2 == side else 1.0
            place(x, note, 0.018 * i, gain)
        sides.append(fade(reverb(x, ir, 0.25), 0.001, 0.05))
    return sides[0], sides[1]


def wrong(rng):
    """Low two-part error buzz: a growl at ~39 Hz, then a louder, lower ~32 Hz blast."""
    t = t_axis(0.67)
    first = (t < 0.29)
    second = (t >= 0.29) & (t < 0.6)
    freq = np.where(t < 0.29, 39.0, 32.5)
    buzz = saw(t, freq, top=2500)
    # Formants: first part nasal (156/468 Hz), second part darker (97/129/226 Hz).
    f1 = band(buzz, 120, 520) * 2.2 + lowpass(buzz, 90) * 0.6
    f2 = band(buzz, 90, 280) * 2.4 + lowpass(buzz, 70) * 0.8
    level = first * 0.55 + second * 1.0
    x = (f1 * first + f2 * second) * level
    x = np.tanh(2.0 * x / np.abs(x).max()) * env(t, [(0, 0), (0.005, 1), (0.58, 1), (0.6, 0), (0.67, 0)])
    l = x
    r = 0.9 * x + 0.1 * band(rng.standard_normal(len(t)), 100, 400) * (first | second) * 0.3
    return l, r


def scare(rng):
    """Jump scare: a heavy low hit, then a shrieking, wavering dissonant cluster that dies quickly."""
    t = t_axis(1.48)
    hit = modes(t, [(64, 1.2, 0.12), (361, 0.8, 0.06), (436, 0.6, 0.05), (732, 0.4, 0.04)], rng)
    hit += band(noise(rng, 1.48), 200, 3000) * np.exp(-t / 0.03) * 1.2
    shriek_env = env(t, [(0, 0), (0.06, 1.0), (0.3, 0.8), (0.55, 0.45), (0.85, 0.0), (1.48, 0)])
    sides = []
    for side in range(2):
        r = stable_rng(2, 'scare', side)
        cluster = np.zeros_like(t)
        for f, a in [(587, 0.8), (622, 0.5), (991, 0.6), (1400, 1.0), (1480, 0.9), (1760, 0.5), (1975, 0.3)]:
            wobble = 1 + 0.012 * np.sin(2 * np.pi * r.uniform(5, 8) * t + r.uniform(0, 6))
            phase = 2 * np.pi * np.cumsum(f * wobble) / SR
            cluster += a * (np.sin(phase) + 0.3 * np.sin(2 * phase))
        scratch = band(r.standard_normal(len(t)), 1200, 4500) * 0.5
        x = hit + (cluster * 0.35 + scratch) * shriek_env
        sides.append(fade(x, 0.0005, 0.05))
    return sides[0], sides[1]


def spider(rng):
    """Skittering legs: dense, irregular chitin clicks in the 3.5-6 kHz range."""
    t = t_axis(2.19)
    x = np.zeros_like(t)
    at = 0.0
    click_t = t_axis(0.012)
    while at < 1.9:
        f = rng.uniform(3300, 6200)
        click = np.sin(2 * np.pi * f * click_t) * np.exp(-click_t / rng.uniform(0.0015, 0.004))
        burst = 0.6 + 0.4 * math.sin(2 * math.pi * 3.1 * at) ** 2  # scurry in waves
        place(x, click, at, rng.uniform(0.3, 1.0) * burst)
        at += rng.exponential(1 / 130)
    hiss = band(noise(rng, 2.19), 2500, 7500) * 0.12
    x = (x + hiss) * env(t, [(0, 0), (0.01, 1), (1.75, 0.9), (1.92, 0), (2.19, 0)])
    x = highpass(x, 1500)
    return x, x


def creak(rng):
    """A ship's hull straining: stick-slip friction pulses driving wood/metal resonances."""
    seconds = 4.88
    t = t_axis(seconds)
    resonances = [(105, 0.6, 0.06), (167, 0.5, 0.05), (210, 0.5, 0.04), (608, 0.8, 0.03),
                  (904, 0.8, 0.025), (1384, 0.7, 0.02), (2050, 0.6, 0.012), (2700, 0.35, 0.008)]
    # One long main groan, then smaller settling creaks.
    events = [(0.22, 1.35, 9, 26, 1.0, 1.0), (1.7, 0.6, 14, 8, 0.45, 0.4), (2.1, 0.9, 7, 18, 0.5, 0.7),
              (2.8, 0.5, 20, 12, 0.4, 0.8), (3.3, 0.55, 10, 15, 0.45, 0.9), (3.9, 0.6, 6, 9, 0.3, 0.2)]
    sides = []
    for side in range(2):
        r = stable_rng(3, 'creak', side)
        x = np.zeros_like(t)
        for start, length, rate0, rate1, gain, bright in events:
            pos = start
            while pos < start + length:
                k = (pos - start) / length
                rate = rate0 + (rate1 - rate0) * k + r.uniform(-2, 2)
                pulse_t = t_axis(0.15)
                partials = [(f * r.uniform(0.97, 1.03), a * (bright if f > 500 else 1), tau)
                            for f, a, tau in resonances]
                amp = gain * math.sin(math.pi * min(1, k * 1.2)) ** 0.6 * r.uniform(0.6, 1.0)
                place(x, modes(pulse_t, partials, r), pos + r.uniform(0, 0.004) * side, amp)
                pos += 1 / max(4, rate)
        rumble = lowpass(r.standard_normal(len(t)), 40) * 1.5 * env(t, [(0, 0.2), (0.4, 1), (1.6, 0.7), (4.88, 0.2)])
        sides.append(fade(x + rumble, 0.01, 0.15))
    return sides[0], sides[1]


def flood(rng):
    """Water bursting in: a swelling roar of low noise with churning gurgles, about 20 s."""
    seconds = 20.17
    t = t_axis(seconds)
    shape = env(t, [(0, 0.15), (1, 0.5), (3, 1.0), (17.5, 0.95), (18.6, 0.6), (19.8, 0.1), (seconds, 0)])
    sides = []
    for side in range(2):
        r = stable_rng(4, 'flood', side)
        roar = band(r.standard_normal(len(t)), 60, 260) * 1.0 + band(r.standard_normal(len(t)), 250, 1500) * 0.25
        roar += band(r.standard_normal(len(t)), 1500, 5000) * 0.05
        # slow surges
        surge = 1 + 0.25 * lowpass(r.standard_normal(len(t)), 0.6) / 0.05
        surge = np.clip(surge, 0.6, 1.5)
        gurgle = np.zeros_like(t)
        at = 0.5
        while at < seconds - 1:
            bt = t_axis(0.08)
            f0 = r.uniform(120, 600)
            chirp = np.sin(2 * np.pi * np.cumsum(f0 * (1 + 2.5 * bt / 0.08)) / SR) * np.exp(-bt / 0.02)
            place(gurgle, chirp, at, r.uniform(0.2, 1.0))
            at += r.exponential(0.05)
        sides.append(fade((roar * surge + 0.25 * gurgle) * shape, 0.02, 0.3))
    l, r_ = sides
    mid = (l + r_) / 2
    return 0.6 * l + 0.4 * mid, 0.6 * r_ + 0.4 * mid


def surface(rng):
    """Breaking the surface: a splash, water running off, a ragged gasp for air, drips."""
    seconds = 3.56
    t = t_axis(seconds)
    x = np.zeros_like(t)
    splash_t = t_axis(1.2)
    splash = band(noise(rng, 1.2), 120, 600) * np.exp(-splash_t / 0.25) + \
        band(noise(rng, 1.2), 600, 3000) * np.exp(-splash_t / 0.12) * 0.4
    place(x, splash * env(splash_t, [(0, 0), (0.03, 1), (1.2, 1)]), 0.42)
    # Gasp: breath noise through a vocal-tract-ish resonance, rising then falling.
    gasp_t = t_axis(0.6)
    breath = noise(rng, 0.6)
    gasp = band(breath, 230, 380) * 1.2 + band(breath, 700, 1300) * 0.35
    gasp *= env(gasp_t, [(0, 0), (0.12, 1), (0.35, 0.8), (0.6, 0)])
    place(x, gasp, 1.68, 0.8)
    # Drips: small bubbly plinks.
    for at in rng.uniform(2.2, 3.4, 9):
        dt = t_axis(0.06)
        f = rng.uniform(250, 900)
        plink = np.sin(2 * np.pi * np.cumsum(f * (1 + 1.5 * dt / 0.06)) / SR) * np.exp(-dt / 0.015)
        place(x, plink, at, rng.uniform(0.05, 0.2))
    x = lowpass(x, 3500) * env(t, [(0, 0.3), (0.3, 1), (seconds, 1)])
    return x, x


def underwater(rng):
    """Sinking: a deep pressure rumble, a burst of rising bubbles, then a muffled low drone."""
    seconds = 6.79
    t = t_axis(seconds)
    rumble = lowpass(noise(rng, seconds), 45, 3) * 6
    drone = 0.35 * np.sin(2 * np.pi * 30 * t) + 0.2 * np.sin(2 * np.pi * 19.5 * t + 1) + 0.12 * np.sin(2 * np.pi * 39 * t)
    swell = env(t, [(0, 0.35), (0.6, 0.6), (1.05, 1.0), (1.6, 0.55), (3.2, 0.3), (seconds, 0.27)])
    bubbles = np.zeros_like(t)
    at = 0.3
    while at < 3.4:
        bt = t_axis(0.1)
        f = rng.uniform(90, 500)
        bub = np.sin(2 * np.pi * np.cumsum(f * (1 + 1.8 * bt / 0.1)) / SR) * np.exp(-bt / 0.025)
        density = 1.0 if at < 2.2 else 0.5
        place(bubbles, bub, at, rng.uniform(0.15, 0.6) * density)
        at += rng.exponential(0.035 if at < 2.6 else 0.12)
    x = (rumble + drone) * swell + lowpass(bubbles, 900) * 1.3
    x = fade(lowpass(x, 900), 0.05, 0.4)
    return x, x


def place_wrapped(dest: np.ndarray, sound: np.ndarray, at: float, gain: float = 1.0) -> None:
    """Like place(), but whatever runs past the end wraps to the start (for seamless loops)."""
    i = int(at * SR) % len(dest)
    first = min(len(sound), len(dest) - i)
    dest[i:i + first] += gain * sound[:first]
    rest = sound[first:]
    while len(rest):
        k = min(len(rest), len(dest))
        dest[:k] += gain * rest[:k]
        rest = rest[k:]


def pan_gains(p: np.ndarray | float) -> tuple:
    """Equal-power pan: -1 = left, 0 = centre, +1 = right."""
    angle = (np.asarray(p) + 1) * np.pi / 4
    return np.cos(angle), np.sin(angle)


def rhodes(f: float, dur: float, vel: float) -> np.ndarray:
    """Electric piano: FM bark that softens as it rings, plus a short metallic tine ping."""
    nt = t_axis(dur + 0.6)
    ph = 2 * np.pi * f * nt
    index = 1.3 * vel * np.exp(-nt / 0.2) + 0.25
    tone = np.sin(ph + index * np.sin(ph))
    tone += 0.12 * vel * np.sin(2 * np.pi * f * 7.1 * nt) * np.exp(-nt / 0.03)
    amp = vel * np.exp(-nt / 1.6) * env(nt, [(0, 0), (0.004, 1), (dur, 1), (dur + 0.5, 0), (dur + 0.6, 0)])
    return tone * amp


def vibes(f: float, dur: float, phase: float) -> np.ndarray:
    """Vibraphone: pure bar tone, a bright strike partial and the motor's tremolo."""
    nt = t_axis(dur + 1.2)
    tone = (np.sin(2 * np.pi * f * nt) + 0.2 * np.sin(2 * np.pi * f * 4 * nt) * np.exp(-nt / 0.15)
            + 0.06 * np.sin(2 * np.pi * f * 10 * nt) * np.exp(-nt / 0.03))
    tremolo = 1 - 0.3 * (0.5 + 0.5 * np.sin(2 * np.pi * 5.2 * nt + phase))
    amp = np.exp(-nt / 1.4) * env(nt, [(0, 0), (0.003, 1), (dur + 0.1, 1), (dur + 1.1, 0), (dur + 1.2, 0)])
    return tone * tremolo * amp


def upright(f: float, dur: float) -> np.ndarray:
    """Round, plucked bass."""
    nt = t_axis(dur + 0.08)
    tone = np.sin(2 * np.pi * f * nt) + 0.4 * np.sin(4 * np.pi * f * nt) + 0.12 * np.sin(6 * np.pi * f * nt)
    return tone * np.exp(-nt / 0.7) * env(nt, [(0, 0), (0.006, 1), (dur, 0.9), (dur + 0.08, 0)])


def music_ending(rng):
    """Elevator music: a lazy 96 BPM bossa in F major, 8 bars (20 s), looping seamlessly.
    Electric piano comping with auto-pan, vibraphone tune, upright bass, rim clicks and a shaker."""
    bpm = 96
    beat = 60 / bpm
    bar = 4 * beat
    seconds = 8 * bar
    t = t_axis(seconds)
    hz = lambda midi: 440 * 2 ** ((midi - 69) / 12)  # noqa: E731

    # (bass root, electric piano voicing) per bar: Fmaj7 Dm9 Gm9 C13 Am7 D7b9 Gm9 C9sus4
    chords = [
        (41, [53, 57, 60, 64]),
        (38, [50, 53, 57, 60, 64]),
        (43, [53, 57, 58, 62]),
        (36, [52, 57, 58, 62]),
        (45, [55, 57, 60, 64]),
        (38, [54, 57, 60, 63]),
        (43, [53, 57, 58, 62]),
        (36, [53, 55, 58, 62]),
    ]
    # (bar, beat, length in beats, midi)
    melody = [
        (0, 0, 1.5, 69), (0, 1.5, 0.5, 72), (0, 2, 2, 76),
        (1, 0, 1, 74), (1, 1, 0.5, 72), (1, 1.5, 2.5, 69),
        (2, 0, 1.5, 70), (2, 1.5, 0.5, 74), (2, 2, 1.5, 77), (2, 3.5, 0.5, 76),
        (3, 0, 3, 76),
        (4, 0, 1.5, 72), (4, 1.5, 0.5, 76), (4, 2, 2, 79),
        (5, 0, 1, 78), (5, 1, 1, 75), (5, 2, 2, 72),
        (6, 0, 1.5, 74), (6, 1.5, 0.5, 70), (6, 2, 1, 69), (6, 3, 1, 67),
        (7, 0, 2, 70), (7, 2, 1, 69), (7, 3, 1, 67),
    ]
    comp = [(0, 1.4, 1.0), (1.5, 0.9, 0.7), (3, 0.9, 0.6)]  # (beat, length, velocity) each bar

    keys = np.zeros_like(t)
    vibe = np.zeros_like(t)
    bass = np.zeros_like(t)
    shaker = np.zeros_like(t)
    rim = np.zeros_like(t)
    kick = np.zeros_like(t)

    for i, (root, voicing) in enumerate(chords):
        start = i * bar
        for b, length, vel in comp:
            for m in voicing:
                v = vel * rng.uniform(0.85, 1.0)
                place_wrapped(keys, rhodes(hz(m), length * beat, v), start + b * beat + rng.uniform(0, 0.012))
        for b, length, m in [(0, 1.45, root), (1.5, 0.45, root), (2, 1.45, root + 7), (3.5, 0.45, root + 7)]:
            place_wrapped(bass, upright(hz(m), length * beat), start + b * beat)
        for b in (0, 2):
            kt = t_axis(0.3)
            thump = np.sin(2 * np.pi * np.cumsum(50 + 40 * np.exp(-kt / 0.02)) / SR) * np.exp(-kt / 0.12)
            place_wrapped(kick, thump, start + b * beat)

    for b, beat_in_bar, length, m in melody:
        place_wrapped(vibe, vibes(hz(m), length * beat, rng.uniform(0, 6)), b * bar + beat_in_bar * beat)

    sixteenth = beat / 4
    shake_t = t_axis(0.06)
    for k in range(int(round(seconds / sixteenth))):
        hit = band(rng.standard_normal(len(shake_t)), 5000, 11000) * np.exp(-shake_t / 0.018)
        place_wrapped(shaker, hit, k * sixteenth, (0.5, 0.3, 0.85, 0.3)[k % 4] * rng.uniform(0.8, 1.0))
    rim_t = t_axis(0.08)
    for two_bars in range(4):
        for k in (0, 6, 12, 20, 26):  # bossa clave, in sixteenths over two bars
            click = modes(rim_t, [(1700, 1.0, 0.012), (2600, 0.5, 0.008), (450, 0.4, 0.02)], rng)
            click += band(rng.standard_normal(len(rim_t)), 1500, 5000) * np.exp(-rim_t / 0.004)
            place_wrapped(rim, click, two_bars * 2 * bar + k * sixteenth)

    # Mix: the electric piano drifts across the stereo field (one cycle every 2 beats).
    keys_pan = pan_gains(0.35 * np.sin(2 * np.pi * t / (2 * beat)))
    parts = [
        (keys, 0.16, keys_pan),
        (vibe, 0.34, pan_gains(0.25)),
        (lowpass(bass, 800), 0.42, pan_gains(0.0)),
        (lowpass(kick, 200), 0.35, pan_gains(0.0)),
        (shaker, 0.05, pan_gains(-0.4)),
        (rim, 0.10, pan_gains(0.3)),
    ]
    sides = []
    for side in range(2):
        x = sum(sig * gain * pans[side] for sig, gain, pans in parts)
        ir = make_ir(stable_rng(5, 'ending-room', side), 1.8, 0.45, 6000)
        sides.append(lowpass(reverb(x, ir, 0.22, looped=True), 9000))
    return sides[0], sides[1]


# name: (builder, extension, target mono RMS of the original, peak ceiling)
SOUNDS: dict[str, tuple[Callable, str, float, float]] = {
    'sound__button_press': (button_press, 'wav', 0.063, 0.7),
    'sound__button_release': (button_release, 'wav', 0.027, 0.3),
    'sound__switch': (switch, 'wav', 0.116, 0.98),
    'sound__countdown': (countdown, 'wav', 0.049, 0.5),
    'sound__correct': (correct, 'wav', 0.060, 0.6),
    'sound__wrong': (wrong, 'wav', 0.092, 0.6),
    'sound__scare': (scare, 'wav', 0.088, 0.9),
    'sound__spider': (spider, 'wav', 0.118, 0.95),
    'sound__creak': (creak, 'wav', 0.083, 0.95),
    'sound__flood': (flood, 'mp3', 0.166, 0.97),
    'sound__surface': (surface, 'wav', 0.046, 0.6),
    'sound__underwater': (underwater, 'wav', 0.076, 0.6),
    'music__ending': (music_ending, 'wav', 0.13, 0.95),
}


def finish(left: np.ndarray, right: np.ndarray, target_rms: float, ceiling: float) -> np.ndarray:
    stereo = np.stack([left, right], axis=1)
    rms = np.sqrt((stereo.mean(1) ** 2).mean())
    stereo *= target_rms / (rms + 1e-12)
    peak = np.abs(stereo).max()
    if peak > ceiling:
        stereo *= ceiling / peak
    return stereo


def write(path: Path, stereo: np.ndarray) -> None:
    pcm = (np.clip(stereo, -1, 1) * 32767).astype(np.int16)
    if path.suffix == '.mp3':
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-',
                        '-b:a', '160k', str(path)], input=pcm.tobytes(), check=True)
        return
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


# The sounds the game plays from this script; the rest of public/sounds/ are free CC0 sounds.
IN_GAME = {'sound__wrong', 'music__ending'}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--only', help='comma-separated sound names (without extension)')
    parser.add_argument('--final', action='store_true', help='write the real file names (only for the sounds the game uses from here)')
    parser.add_argument('--seed', type=int, default=11)
    args = parser.parse_args()

    names = args.only.split(',') if args.only else list(SOUNDS)
    for name in names:
        build, ext, target, ceiling = SOUNDS[name]
        left, right = build(stable_rng(args.seed, name))
        stereo = finish(left, right, target, ceiling)
        final = args.final and name in IN_GAME
        if args.final and not final:
            print(f'  {name}: the game keeps the free CC0 file; writing {name}_new.{ext} instead')
        path = OUT / (f'{name}.{ext}' if final else f'{name}_new.{ext}')
        write(path, stereo)
        print(f'wrote {path.name}: {len(stereo) / SR:.2f}s, peak {np.abs(stereo).max():.2f}')


if __name__ == '__main__':
    main()
