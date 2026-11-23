"""
Synthesizes the in-game music: a dark, cinematic drone loop in A (license-free
replacement for music__ingame.mp3).

130 BPM, 3 sections of 16 bars (64 beats, ~29.5 s each), loops seamlessly. Ten layers ("stems"),
each with a few instrument variants to choose from in the mixer (the first is the default):
  - kick:    the heartbeat on every beat, leaning slightly to alternating sides (+ quiet A drone floor)
  - tatata:  every hit opens with four hits an eighth apart - the ta-ta-ta-ta
  - offbeat: a pulse halfway between the heartbeats, sliding left <-> right over 4 bars
  - pad:     an A3 voice far back in the room, swelling in bars 1-4, creeping back in over beats 18-31
  - drone:   a dark, steady A/E bed under everything, drifting against the offbeat
  - hits:    impacts - every 4 bars in the first half of a section, every 2 bars in the second
  - stinger: a short note late in each half of sections 2 and 3 (default E4; the original's F4 is
             a minor sixth over A and sounds odd against the drone)
  - risers:  4-beat builds into the half-section turns
  - air:     a quiet background bed
  - grind:   a dark, steady texture
A mid/side widener opens up everything above ~150 Hz.

Usage: python scripts/generate-music.py [output.wav|output.mp3] [--seed N]
                                        [--stems public/stems] [--mix mix.json]
  --stems  also writes every variant of every layer as its own MP3, the shared reverb room (room.wav)
           and stems.json, for the mixer page (public/mixer.html)
  --mix    applies the settings saved from the mixer:
           {"pad": {"variant": "strings", "db": -3, "reverb": 0.4}, ...}
           (a plain number per layer is read as its level in dB)
(.mp3 output needs ffmpeg on PATH)
"""
import argparse
import json
import os
import subprocess
import tempfile
import wave
import zlib
from typing import Callable

import numpy as np

SR = 44100
BEAT = 60 / 129.7  # 0.4626 s
SECTION_BEATS = 64
SECTIONS = 3
SECTION_LEN = SECTION_BEATS * BEAT
TOTAL = int(SECTIONS * SECTION_LEN * SR)
A1 = 55.0
HIT_BEATS = (0, 16, 32, 40, 48, 56)          # impacts within a section
BIG_HIT_BEATS = (0, 16, 32, 48)
TARGET_RMS = 0.08                            # the original's master level (RMS over both channels)


# ---------------------------------------------------------------------------------------------
# DSP helpers
# ---------------------------------------------------------------------------------------------

def saw(phase: np.ndarray, freq: np.ndarray | float, max_hz: float) -> np.ndarray:
    """Band-limited sawtooth via additive harmonics up to max_hz."""
    out = np.zeros_like(phase)
    base = float(np.max(freq))
    n = 1
    while base * n < max_hz:
        out += np.sin(n * phase) / n
        n += 1
    return out


def lowpass(x: np.ndarray, cutoff: float, order: int = 2) -> np.ndarray:
    spectrum = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(len(x), 1 / SR)
    spectrum /= np.sqrt(1 + (freqs / cutoff) ** (2 * order))
    return np.fft.irfft(spectrum, len(x))


def highpass(x: np.ndarray, cutoff: float, order: int = 2) -> np.ndarray:
    spectrum = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(len(x), 1 / SR)
    spectrum /= np.sqrt(1 + (cutoff / (freqs + 1e-9)) ** (2 * order))
    return np.fft.irfft(spectrum, len(x))


def bandpass_noise(n: int, lo: float, hi: float, rng: np.random.Generator) -> np.ndarray:
    spectrum = np.fft.rfft(rng.standard_normal(n))
    freqs = np.fft.rfftfreq(n, 1 / SR)
    spectrum /= np.sqrt(1 + (lo / (freqs + 1)) ** 4) * np.sqrt(1 + (freqs / hi) ** 4)
    out = np.fft.irfft(spectrum, n)
    return out / np.abs(out).max()


def resonate(x: np.ndarray, centre: float, width: float) -> np.ndarray:
    """Gaussian band (in log frequency) around `centre` Hz: a formant / resonance."""
    spectrum = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(len(x), 1 / SR)
    spectrum *= np.exp(-0.5 * (np.log((freqs + 1) / centre) / width) ** 2)
    return np.fft.irfft(spectrum, len(x))


def fade_edges(x: np.ndarray, attack: float, release: float) -> np.ndarray:
    tt = np.arange(len(x)) / SR
    return x * np.clip(tt / attack, 0, 1) * np.clip((len(x) / SR - tt) / release, 0, 1)


def place_looped(out: np.ndarray, sound: np.ndarray, at: float, gain: float = 1.0) -> None:
    """Add `sound` into `out` at time `at` (s); anything past the end wraps to the start (seamless loop)."""
    start = int(at * SR) % len(out)
    end = min(len(out), start + len(sound))
    out[start:end] += gain * sound[: end - start]
    if start + len(sound) > len(out):
        out[: start + len(sound) - len(out)] += gain * sound[end - start:]


def make_ir(rng: np.random.Generator, seconds: float = 3.0, decay: float = 0.6) -> np.ndarray:
    """A noise-burst room impulse response, dark and normalised."""
    n = int(seconds * SR)
    ir = rng.standard_normal(n) * np.exp(-np.arange(n) / SR / decay)
    # Flatten the random spectrum (smoothed over ~1/3 octave), so the left and right IRs carry
    # the same energy in every band; otherwise deep tones lean to whichever side got more.
    spectrum = np.fft.rfft(ir)
    freqs = np.fft.rfftfreq(n, 1 / SR)
    power = np.abs(spectrum) ** 2
    cum = np.concatenate([[0], np.cumsum(power)])
    lo = np.searchsorted(freqs, freqs / 2 ** (1 / 6))
    hi = np.maximum(np.searchsorted(freqs, freqs * 2 ** (1 / 6)), lo + 1)
    smooth = np.sqrt((cum[hi] - cum[lo]) / (hi - lo)) + 1e-12
    ir = np.fft.irfft(spectrum / smooth, n)
    ir = lowpass(ir, 2500)
    return ir / np.sqrt((ir ** 2).sum())


def convolve_looped(x: np.ndarray, ir: np.ndarray) -> np.ndarray:
    """Reverb tail only; the part past the end wraps to the start, so the loop point is seamless."""
    n = len(ir)
    size = 1 << int(np.ceil(np.log2(len(x) + n)))
    wet = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)
    looped = wet[: len(x)].copy()
    tail = wet[len(x): len(x) + n]
    looped[: len(tail)] += tail
    return looped


def reverb(x: np.ndarray, ir: np.ndarray, mix: float = 0.3) -> np.ndarray:
    return (1 - mix) * x + mix * convolve_looped(x, ir)


def widen(stereo: np.ndarray) -> np.ndarray:
    """Mid/side widener: boost the side (L-R) signal above ~150 Hz (about x2.2).
    The mid (mono) signal is untouched, so nothing cancels in mono and the bass stays centred."""
    mid = (stereo[:, 0] + stereo[:, 1]) / 2
    side = (stereo[:, 0] - stereo[:, 1]) / 2
    spectrum = np.fft.rfft(side)
    freqs = np.fft.rfftfreq(len(side), 1 / SR)
    gain = 1 + 1.2 / (1 + (150 / (freqs + 1)) ** 4)
    side = np.fft.irfft(spectrum * gain, len(side))
    return np.stack([mid + side, mid - side], axis=1)


def pan_gains(pan: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Equal-power pan: -1 = hard left, 0 = centre, +1 = hard right."""
    angle = (pan + 1) * np.pi / 4
    return np.cos(angle), np.sin(angle)


def karplus_strong(freq: float, seconds: float, rng: np.random.Generator, damping: float = 0.996) -> np.ndarray:
    """Plucked string."""
    n = int(seconds * SR)
    period = int(round(SR / freq))
    buf = rng.uniform(-1, 1, period)
    out = np.empty(n)
    for i in range(n):
        out[i] = buf[i % period]
        buf[i % period] = damping * 0.5 * (buf[i % period] + buf[(i + 1) % period])
    return out / np.abs(out).max()


# ---------------------------------------------------------------------------------------------
# Single sounds (one hit / one note)
# ---------------------------------------------------------------------------------------------

def kick_deep(n: int, rng: np.random.Generator) -> np.ndarray:
    """Deep, punchy sub boom on A1: 55 Hz sits ~14 dB above 110 Hz (measured off the original);
    the pitch falls 110 -> 55 Hz in ~10 ms, heard as punch rather than a sweep."""
    tt = np.arange(n) / SR
    phase = 2 * np.pi * np.cumsum(A1 + A1 * np.exp(-tt / 0.01)) / SR
    sub = np.sin(phase) * np.exp(-tt / 0.32)
    thud = bandpass_noise(n, 60, 250, rng) * np.exp(-tt / 0.015) * 0.5
    out = np.tanh(1.1 * (sub + thud)) / np.tanh(1.1)
    return lowpass(out * np.clip(tt / 0.002, 0, 1), 180) * np.clip((n / SR - tt) / 0.05, 0, 1)


def kick_heart(n: int, rng: np.random.Generator) -> np.ndarray:
    """Muffled, round heartbeat thump: soft attack, no click."""
    tt = np.arange(n) / SR
    phase = 2 * np.pi * np.cumsum(A1 + 15 * np.exp(-tt / 0.015)) / SR
    sub = np.sin(phase) * np.exp(-tt / 0.2)
    body = (0.7 * np.sin(2 * phase) + 0.3 * np.sin(3 * phase)) * np.exp(-tt / 0.1)
    out = np.tanh(0.6 * (sub + body)) / np.tanh(0.6)
    return lowpass(out * np.clip(tt / 0.008, 0, 1), 400) * np.clip((n / SR - tt) / 0.03, 0, 1)


def kick_808(n: int, rng: np.random.Generator) -> np.ndarray:
    """Punchy 808-style kick with body harmonics and a short dark crack."""
    tt = np.arange(n) / SR
    phase = 2 * np.pi * np.cumsum(A1 + 35 * np.exp(-tt / 0.008)) / SR
    sub = np.sin(phase) * np.exp(-tt / 0.12)
    meat = (0.85 * np.sin(2 * phase) + 0.45 * np.sin(3 * phase)) * np.exp(-tt / 0.08)
    crack = bandpass_noise(n, 250, 1100, rng) * np.exp(-tt / 0.007)
    out = np.tanh(0.7 * (sub + meat + 0.7 * crack)) / np.tanh(0.7)
    return out * np.clip(tt / 0.001, 0, 1) * np.clip((n / SR - tt) / 0.02, 0, 1)


def kick_taiko(n: int, rng: np.random.Generator) -> np.ndarray:
    """Big low drum (taiko-like): a skin tone around 70 Hz plus a dark noisy body."""
    tt = np.arange(n) / SR
    phase = 2 * np.pi * np.cumsum(68 + 25 * np.exp(-tt / 0.03)) / SR
    skin = (np.sin(phase) + 0.4 * np.sin(1.6 * phase)) * np.exp(-tt / 0.28)
    body = bandpass_noise(n, 70, 500, rng) * np.exp(-tt / 0.06)
    out = np.tanh(1.2 * (skin + 0.7 * body)) / np.tanh(1.2)
    return lowpass(out * np.clip(tt / 0.002, 0, 1), 900) * np.clip((n / SR - tt) / 0.05, 0, 1)


def hit_deep(n: int, rng: np.random.Generator) -> np.ndarray:
    """Deep, heavy hit: A1 boom (125 -> 55 Hz in ~15 ms) with an A0 sub-octave and a low thud."""
    tt = np.arange(n) / SR
    phase = 2 * np.pi * np.cumsum(A1 + 70 * np.exp(-tt / 0.015)) / SR
    boom = np.sin(phase) * np.exp(-tt / 0.25)
    sub_octave = 0.45 * np.sin(phase / 2) * np.exp(-tt / 0.3)
    thud = bandpass_noise(n, 50, 250, rng) * np.exp(-tt / 0.03)
    out = np.tanh(1.9 * (boom + sub_octave + 0.6 * thud)) / np.tanh(1.9)
    return lowpass(out * np.clip(tt / 0.0015, 0, 1), 300) * np.clip((n / SR - tt) / 0.04, 0, 1)


def hit_chord(n: int, rng: np.random.Generator) -> np.ndarray:
    """Noisy A-chord stab (A2/E3/A3) - the original's own colour."""
    tt = np.arange(n) / SR
    chord = sum(g * saw(2 * np.pi * f * tt + rng.uniform(0, 6.28), f, 3000)
                for f, g in ((110, 1.0), (165, 0.7), (220, 0.8), (330, 0.4)))
    chord = lowpass(chord / np.abs(chord).max(), 1200)
    grit = bandpass_noise(n, 150, 1500, rng) * 0.7
    out = np.tanh(1.6 * (chord + grit)) * np.exp(-tt / 0.06)
    return fade_edges(out, 0.002, 0.03)


def hit_metal(n: int, rng: np.random.Generator) -> np.ndarray:
    """Metallic clang: inharmonic partials over A, with a noisy strike."""
    tt = np.arange(n) / SR
    partials = sum(g * np.sin(2 * np.pi * 110 * r * tt + rng.uniform(0, 6.28)) * np.exp(-tt / d)
                   for r, g, d in ((1.0, 1.0, 0.2), (2.76, 0.6, 0.14), (5.40, 0.4, 0.1), (8.93, 0.25, 0.07)))
    strike = bandpass_noise(n, 400, 3000, rng) * np.exp(-tt / 0.01) * 0.4
    return fade_edges(np.tanh(1.3 * (partials + strike)), 0.001, 0.03)


def hit_tom(n: int, rng: np.random.Generator) -> np.ndarray:
    """Deep floor tom: a skin tone around 85 Hz with a short head noise."""
    tt = np.arange(n) / SR
    phase = 2 * np.pi * np.cumsum(82 + 30 * np.exp(-tt / 0.02)) / SR
    skin = np.sin(phase) * np.exp(-tt / 0.18)
    head = bandpass_noise(n, 100, 700, rng) * np.exp(-tt / 0.03)
    out = np.tanh(1.3 * (skin + 0.5 * head)) / np.tanh(1.3)
    return fade_edges(lowpass(out, 1500), 0.002, 0.04)


# ---------------------------------------------------------------------------------------------
# The variant system: each layer = an instrument function per variant, plus shared processing
# ---------------------------------------------------------------------------------------------

def stable_rng(*parts: object) -> np.random.Generator:
    """Deterministic per (seed, layer, variant, side): variants don't depend on render order."""
    return np.random.default_rng(zlib.crc32(':'.join(map(str, parts)).encode()))


class Ctx:
    def __init__(self, seed: int):
        self.seed = seed
        self.t = np.arange(TOTAL) / SR
        self.local = self.t % SECTION_LEN
        self._cache: dict[tuple, np.ndarray] = {}
        # Rooms are fixed per seed and side, so every variant (and the mixer) uses the same room.
        self.room = [make_ir(stable_rng(seed, 'room', s)) for s in (0, 1)]
        self.hall = [make_ir(stable_rng(seed, 'hall', s), seconds=4.0, decay=1.1) for s in (0, 1)]
        # Stereo movement measured off the original: the upbeat slides between the ears over 4 bars,
        # the drone drifts the other way.
        lfo = np.sin(2 * np.pi * self.t / (16 * BEAT))
        self.offbeat_pan = pan_gains(0.85 * lfo)
        self.drone_pan = pan_gains(-0.9 * lfo)
        self.tatata_pan = pan_gains(0.1 * np.cos(np.pi * np.floor(self.t / (BEAT / 2))))

    def shared(self, key: tuple, make: Callable[[], np.ndarray]) -> np.ndarray:
        """Side-independent parts are computed once and used by both channels (no mono cancellation)."""
        if key not in self._cache:
            self._cache[key] = make()
        return self._cache[key]


# -- kick ---------------------------------------------------------------------------------------

KICK_ACCENTS = {0: 1.15, 32: 1.15}
KICK_PAN = 0.12


def kick_layer(sound: Callable) -> Callable:
    def build(c: Ctx, side: int, rng: np.random.Generator) -> np.ndarray:
        out = np.zeros(TOTAL)
        template = sound(int(1.2 * SR), rng)
        near = np.sqrt(2) * np.sin((1 + KICK_PAN) * np.pi / 4)
        far = np.sqrt(2) * np.cos((1 + KICK_PAN) * np.pi / 4)
        for b in range(int(TOTAL / SR / BEAT)):
            lean = near if (b % 2 == 0) == (side == 1) else far
            place_looped(out, template, b * BEAT, KICK_ACCENTS.get(b % SECTION_BEATS, 1.0) * lean)
        # Quiet drone floor under the kicks (same phase both sides).
        floor = 0.05 * np.sin(2 * np.pi * A1 * c.t)
        fifth = 0.06 * np.sin(2 * np.pi * A1 * 3 * c.t) * (0.6 + 0.4 * np.sin(2 * np.pi * c.t / (BEAT * 16)))
        return 0.9 * (out + floor + fifth)
    return build


# -- tatata -------------------------------------------------------------------------------------

def tatata_layer(sound: Callable, variant: str) -> Callable:
    def make_track(c: Ctx) -> np.ndarray:
        rng = stable_rng(c.seed, 'tatata', variant)
        out = np.zeros(TOTAL)
        eighth = BEAT / 2
        hit_len = int(eighth * SR)  # each hit dies before the next, so the four stay separate
        for s in range(SECTIONS):
            for beat in HIT_BEATS:
                big = 1.0 if beat in BIG_HIT_BEATS else 0.75
                for k, g in enumerate((1.0, 0.8, 0.65, 0.5)):
                    place_looped(out, sound(hit_len, rng), s * SECTION_LEN + beat * BEAT + k * eighth, big * g)
        return out

    def build(c: Ctx, side: int, rng: np.random.Generator) -> np.ndarray:
        track = c.shared(('tatata', variant), lambda: make_track(c))
        return 2.6 * np.sqrt(2) * c.tatata_pan[side] * track
    return build


# -- offbeat ------------------------------------------------------------------------------------

def offbeat_layer(note: Callable, variant: str) -> Callable:
    """`note(rng)` returns one note; it is placed halfway between every two heartbeats."""
    def make_track(c: Ctx) -> np.ndarray:
        rng = stable_rng(c.seed, 'offbeat', variant)
        sound = note(rng)
        out = np.zeros(TOTAL)
        for b in range(int(TOTAL / SR / BEAT)):
            place_looped(out, sound, (b + 0.5) * BEAT)
        return out

    def build(c: Ctx, side: int, rng: np.random.Generator) -> np.ndarray:
        track = c.shared(('offbeat', variant), lambda: make_track(c))
        return 0.28 * np.sqrt(2) * c.offbeat_pan[side] * track
    return build


def offbeat_soft(rng):
    tt = np.arange(int(BEAT * SR)) / SR
    tone = 0.8 * np.sin(2 * np.pi * 164.81 * tt) + np.sin(2 * np.pi * 220 * tt) + 0.25 * np.sin(2 * np.pi * 330 * tt)
    return fade_edges(lowpass(tone * np.exp(-tt / 0.18), 500), 0.01, 0.03)


def offbeat_pluck(rng):
    n = int(BEAT * SR)
    note = 0.8 * karplus_strong(164.81, BEAT, rng) + karplus_strong(220.0, BEAT, rng, damping=0.994)
    return fade_edges(lowpass(note, 1200), 0.002, 0.03)[:n]


def offbeat_piano(rng):
    tt = np.arange(int(BEAT * SR)) / SR
    tone = sum(np.sin(2 * np.pi * f * k * tt) * np.exp(-tt * (2 + 3 * k)) / k
               for f in (110.0, 164.81) for k in range(1, 7))
    return fade_edges(lowpass(tone, 1500), 0.003, 0.03)


def offbeat_synth(rng):
    tt = np.arange(int(BEAT * SR)) / SR
    tone = saw(2 * np.pi * 110 * tt, 110, 3000) + 0.6 * saw(2 * np.pi * 164.81 * tt, 164.81, 3000)
    cutoff_env = np.exp(-tt / 0.08)
    return fade_edges(lowpass(tone, 700) * (0.3 + 0.7 * cutoff_env) * np.exp(-tt / 0.15), 0.003, 0.03)


# -- pad ----------------------------------------------------------------------------------------

def pad_swell(c: Ctx) -> np.ndarray:
    """Swells in bars 1-4; creeps back in from almost nothing over beats 18-31."""
    bar = BEAT * 4
    swell = np.interp(c.local, [0, 0.25, bar * 3.6, bar * 4, bar * 7.8, bar * 8, SECTION_LEN],
                      [0, 0.55, 1.0, 0.0, 0.65, 0.0, 0.0])
    ramp = np.clip((c.local - 18 * BEAT) / (13 * BEAT), 0, 1) ** 2.2
    second = (c.local >= 18 * BEAT) & (c.local < bar * 7.8)
    return np.where(second, 0.65 * ramp, swell)


def pad_layer(tone: Callable) -> Callable:
    """`tone(c, rng)` returns a sustained A3 voice; it gets the shared swell and the hall."""
    def build(c: Ctx, side: int, rng: np.random.Generator) -> np.ndarray:
        voice = tone(c, rng)
        return 0.32 * voice / np.abs(voice).max() * pad_swell(c)
    return build


def pad_dark(c, rng):
    voice = np.zeros(TOTAL)
    for detune in (0.999, 1.001):
        phase = 2 * np.pi * 220.0 * detune * c.t + rng.uniform(0, 6.28)
        n = 1
        while 220 * n < 2700:
            voice += np.sin(n * phase) / n ** 1.2
            n += 1
    return lowpass(voice, 1400)


def pad_strings(c, rng):
    voice = np.zeros(TOTAL)
    for detune in (0.996, 0.998, 1.0, 1.002, 1.004):
        vib = 1 + 0.003 * np.sin(2 * np.pi * (5 + rng.uniform(-0.4, 0.4)) * c.t + rng.uniform(0, 6.28))
        phase = 2 * np.pi * np.cumsum(220.0 * detune * vib) / SR
        voice += saw(phase, 220, 3500)
    return lowpass(voice, 2200)


def pad_choir(c, rng):
    source = np.zeros(TOTAL)
    for detune in (0.997, 1.0, 1.003):
        vib = 1 + 0.004 * np.sin(2 * np.pi * 5.5 * c.t + rng.uniform(0, 6.28))
        source += saw(2 * np.pi * np.cumsum(220.0 * detune * vib) / SR, 220, 4000)
    # "Aah" formants
    return (resonate(source, 700, 0.18) + 0.6 * resonate(source, 1150, 0.15) + 0.25 * resonate(source, 2450, 0.1))


def pad_organ(c, rng):
    return sum(g * np.sin(2 * np.pi * 220.0 * k * c.t) for k, g in ((0.5, 0.5), (1, 1.0), (2, 0.6), (3, 0.35), (4, 0.25), (6, 0.1)))


# -- drone --------------------------------------------------------------------------------------

def drone_layer(tone: Callable, variant: str) -> Callable:
    def build(c: Ctx, side: int, rng: np.random.Generator) -> np.ndarray:
        bed = c.shared(('drone', variant), lambda: tone(c, stable_rng(c.seed, 'drone', variant)))
        return 0.22 * np.sqrt(2) * c.drone_pan[side] * bed
    return build


def drone_ae(c, rng):
    out = np.zeros(TOTAL)
    for f, g, off in ((110.0, 1.0, 0.0), (164.81, 0.5, 1.7), (220.0, 0.3, 3.1)):
        phase = 2 * np.pi * f * c.t + off
        tone = np.sin(phase) + 0.3 * np.sin(2 * phase) + 0.1 * np.sin(3 * phase)
        out += g * tone * (0.9 + 0.1 * np.sin(2 * np.pi * c.t / 19.0 + off))
    return lowpass(out / np.abs(out).max(), 700)


def drone_cello(c, rng):
    out = np.zeros(TOTAL)
    for f, g in ((110.0, 1.0), (164.81, 0.6)):
        vib = 1 + 0.004 * np.sin(2 * np.pi * 4.8 * c.t + rng.uniform(0, 6.28))
        out += g * saw(2 * np.pi * np.cumsum(f * vib) / SR, f, 2500)
    bow = bandpass_noise(TOTAL, 300, 1500, rng) * 0.08
    out = lowpass(out / np.abs(out).max() + bow, 1100)
    return out * (0.85 + 0.15 * np.sin(2 * np.pi * c.t / 11.0))


def drone_wind(c, rng):
    noise = rng.standard_normal(TOTAL)
    a = resonate(noise, 220, 0.12) * (0.6 + 0.4 * np.sin(2 * np.pi * c.t / 9.0))
    b = resonate(noise, 330, 0.1) * (0.6 + 0.4 * np.sin(2 * np.pi * c.t / 13.0 + 2))
    return lowpass(a + 0.7 * b, 900)


def drone_organ(c, rng):
    return lowpass(sum(g * np.sin(2 * np.pi * f * c.t) for f, g in ((55, 0.8), (110, 1.0), (164.81, 0.5), (220, 0.3))), 600)


# -- hits ---------------------------------------------------------------------------------------

def stinger_layer(freq: float, variant: str) -> Callable:
    """A short note late in each half of sections 2 and 3 (~42.6 s, ~57.4 s, ~72.2 s, ~87 s).
    The original uses F4 - a minor sixth over A, which sounds odd against the steady A drone."""
    def make_track(c: Ctx) -> np.ndarray:
        out = np.zeros(TOTAL)
        tt = np.arange(int(1.3 * SR)) / SR
        env = np.clip(tt / 0.02, 0, 1) * np.exp(-tt / 0.45) * np.clip((1.3 - tt) / 0.2, 0, 1)
        note = sum(np.sin(2 * np.pi * freq * n * tt) / n for n in range(1, 8)) * env
        for s in range(1, SECTIONS):
            for beat in (28, 60):
                place_looped(out, note, s * SECTION_LEN + beat * BEAT)
        return out

    def build(c: Ctx, side: int, rng: np.random.Generator) -> np.ndarray:
        return 0.021 * c.shared(('stinger', variant), lambda: make_track(c))
    return build


def hits_layer(sound: Callable) -> Callable:
    """`sound(n, big, rng)` is one impact; placed on HIT_BEATS (big ones on BIG_HIT_BEATS)."""
    def build(c: Ctx, side: int, rng: np.random.Generator) -> np.ndarray:
        out = np.zeros(TOTAL)
        n = int(4.0 * SR)
        for s in range(SECTIONS):
            for beat in HIT_BEATS:
                big = beat in BIG_HIT_BEATS
                place_looped(out, sound(n, big, rng), s * SECTION_LEN + beat * BEAT, 1.0 if big else 0.8)
        return 0.35 * out
    return build


def impact_wash(n, big, rng):
    tt = np.arange(n) / SR
    top = 2500 if big else 600
    low = bandpass_noise(n, 60, 700, rng) * np.exp(-tt / 0.45)
    mid = bandpass_noise(n, 220, 1300, rng) * np.exp(-tt / 0.35)
    sizzle = bandpass_noise(n, 700, top, rng) * np.exp(-tt / 0.3) * (0.08 if big else 0.0)
    return 0.8 * fade_edges(low + mid + sizzle, 0.004, 0.5)


def impact_gong(n, big, rng):
    tt = np.arange(n) / SR
    partials = sum(g * np.sin(2 * np.pi * 65 * r * tt + rng.uniform(0, 6.28)) * np.exp(-tt / d)
                   for r, g, d in ((1.0, 1.0, 1.6), (1.48, 0.7, 1.2), (2.02, 0.5, 0.9), (2.74, 0.35, 0.6), (3.9, 0.2, 0.4)))
    strike = bandpass_noise(n, 80, 600, rng) * np.exp(-tt / 0.05) * 0.5
    return fade_edges(lowpass(partials + strike, 2000 if big else 700), 0.003, 0.5)


def impact_braam(n, big, rng):
    tt = np.arange(n) / SR
    tone = sum(g * saw(2 * np.pi * f * tt + rng.uniform(0, 6.28), f, 2500) for f, g in ((55, 1.0), (110, 0.7), (164.81, 0.5)))
    env = np.clip(tt / 0.05, 0, 1) * np.exp(-tt / 0.9)
    bright = 400 + (1400 if big else 500) * np.exp(-tt / 0.6)
    # time-varying brightness approximated by blending a dark and a bright version
    dark, light = lowpass(tone, 400), lowpass(tone, 400 + (1400 if big else 500))
    mixw = np.clip((bright - 400) / (1400 if big else 500), 0, 1)
    return fade_edges(np.tanh(1.2 * (dark * (1 - mixw) + light * mixw)) * env, 0.003, 0.5)


def impact_metal(n, big, rng):
    tt = np.arange(n) / SR
    partials = sum(g * np.sin(2 * np.pi * 180 * r * tt + rng.uniform(0, 6.28)) * np.exp(-tt / d)
                   for r, g, d in ((1.0, 1.0, 0.9), (2.32, 0.6, 0.7), (4.25, 0.4, 0.5), (6.63, 0.25, 0.35)))
    scrape = bandpass_noise(n, 500, 4000 if big else 1500, rng) * np.exp(-tt / 0.2) * 0.3
    return fade_edges(partials + scrape, 0.002, 0.5)


# -- risers -------------------------------------------------------------------------------------

def risers_layer(shape: Callable) -> Callable:
    """`shape(n, rng)` is one 4-beat build ending on the hit; placed into beats 32 and 64."""
    def build(c: Ctx, side: int, rng: np.random.Generator) -> np.ndarray:
        out = np.zeros(TOTAL)
        n = int(4 * BEAT * SR)
        riser = shape(n, rng)
        for s in range(SECTIONS):
            for hit_beat in (32, 64):
                place_looped(out, riser, s * SECTION_LEN + hit_beat * BEAT - n / SR)
        return 0.22 * out
    return build


def riser_noise(n, rng):
    progress = np.arange(n) / (n - 1)
    out = np.zeros(n)
    for i, (lo, hi) in enumerate([(80, 300), (150, 600), (400, 1200)]):
        start = i / 3
        out += bandpass_noise(n, lo, hi, rng) * np.clip((progress - start) / (1 - start), 0, 1) ** 1.5
    return out * progress ** 3


def riser_strings(n, rng):
    tt = np.arange(n) / SR
    progress = tt / tt[-1]
    tone = sum(saw(2 * np.pi * f * tt + rng.uniform(0, 6.28), f, 3000) for f in (220.0, 329.63, 440.0))
    tremolo = 0.6 + 0.4 * np.sin(2 * np.pi * 12 * tt)
    return lowpass(tone, 1800) * tremolo * progress ** 2.5


def riser_reverse(n, rng):
    tt = np.arange(n) / SR
    progress = tt / tt[-1]
    noise = bandpass_noise(n, 300, 5000, rng)
    return noise * progress ** 5


# -- air & grind --------------------------------------------------------------------------------

def bed_layer(make: Callable, gain: float) -> Callable:
    def build(c: Ctx, side: int, rng: np.random.Generator) -> np.ndarray:
        return gain * make(c, rng)
    return build


def air_breath(c, rng):
    breath = 0.85 + 0.15 * np.cos(2 * np.pi * (c.t % (BEAT * 16)) / (BEAT * 16))
    return bandpass_noise(TOTAL, 120, 1100, rng) * breath


def air_wind(c, rng):
    noise = rng.standard_normal(TOTAL)
    sweep_a = resonate(noise, 500, 0.35) * (0.5 + 0.5 * np.sin(2 * np.pi * c.t / 7.0 + rng.uniform(0, 6.28)))
    sweep_b = resonate(noise, 900, 0.3) * (0.5 + 0.5 * np.sin(2 * np.pi * c.t / 11.0 + rng.uniform(0, 6.28)))
    out = sweep_a + 0.6 * sweep_b
    return out / np.abs(out).max()


def air_hum(c, rng):
    hum = 0.6 * np.sin(2 * np.pi * 55 * c.t) + 0.4 * np.sin(2 * np.pi * 110 * c.t) + 0.15 * np.sin(2 * np.pi * 165 * c.t)
    return hum * (0.8 + 0.2 * np.sin(2 * np.pi * c.t / 5.0)) + 0.2 * bandpass_noise(TOTAL, 150, 800, rng)


def grind_noise(c, rng):
    return bandpass_noise(TOTAL, 200, 1200, rng) * (0.75 + 0.25 * np.sin(2 * np.pi * c.t / 13.0 + rng.uniform(0, 6.28)))


def grind_crackle(c, rng):
    out = np.zeros(TOTAL)
    clicks = rng.random(TOTAL) < 25 / SR  # ~25 crackles a second
    out[clicks] = rng.uniform(-1, 1, clicks.sum())
    return lowpass(out, 2500) * 6


def grind_rumble(c, rng):
    return bandpass_noise(TOTAL, 30, 150, rng) * (0.7 + 0.3 * np.sin(2 * np.pi * c.t / 17.0))


# -- the catalogue ------------------------------------------------------------------------------
# layer id -> (label, processing, {variant id: (label, builder)}); the first variant is the default.
# processing: None = dry, ('room' | 'hall', wet mix) = baked-in reverb.

LAYERS: dict[str, tuple[str, tuple | None, dict[str, tuple[str, Callable]]]] = {
    'kick': ('Szívverés (lábdob)', None, {
        'deep': ('Mély szub', kick_layer(kick_deep)),
        'heart': ('Tompa szívverés', kick_layer(kick_heart)),
        '808': ('Ütős 808', kick_layer(kick_808)),
        'taiko': ('Nagydob (taiko)', kick_layer(kick_taiko)),
    }),
    'tatata': ('Ta-ta-ta-ta', None, {
        'deep': ('Mély ütés', tatata_layer(hit_deep, 'deep')),
        'chord': ('Zajos akkord', tatata_layer(hit_chord, 'chord')),
        'metal': ('Fémes csattanás', tatata_layer(hit_metal, 'metal')),
        'tom': ('Mély tom', tatata_layer(hit_tom, 'tom')),
    }),
    'offbeat': ('Ütésközi lüktetés', None, {
        'soft': ('Tompa lüktetés', offbeat_layer(offbeat_soft, 'soft')),
        'pluck': ('Pengetett húr', offbeat_layer(offbeat_pluck, 'pluck')),
        'piano': ('Mély zongora', offbeat_layer(offbeat_piano, 'piano')),
        'synth': ('Szinti pulzus', offbeat_layer(offbeat_synth, 'synth')),
    }),
    'pad': ('Pad (A3 hang)', ('hall', 0.6), {
        'dark': ('Sötét pad', pad_layer(pad_dark)),
        'strings': ('Vonósok', pad_layer(pad_strings)),
        'choir': ('Kórus („ááá”)', pad_layer(pad_choir)),
        'organ': ('Orgona', pad_layer(pad_organ)),
    }),
    'drone': ('Drone (A/E)', ('room', 0.35), {
        'ae': ('A/E zúgás', drone_layer(drone_ae, 'ae')),
        'cello': ('Mély cselló', drone_layer(drone_cello, 'cello')),
        'wind': ('Szél-zúgás', drone_layer(drone_wind, 'wind')),
        'organ': ('Sötét orgona', drone_layer(drone_organ, 'organ')),
    }),
    'hits': ('Becsapódások', ('room', 0.35), {
        'wash': ('Zajhullám', hits_layer(impact_wash)),
        'gong': ('Mély gong', hits_layer(impact_gong)),
        'braam': ('Filmes „braam”', hits_layer(impact_braam)),
        'metal': ('Fémcsapás', hits_layer(impact_metal)),
    }),
    'stinger': ('Stinger (rövid hang ~57 s-nál)', ('room', 0.35), {
        'e4': ('Tiszta E4 (kvint)', stinger_layer(329.63, 'e4')),
        'f4': ('Disszonáns F4 (eredeti)', stinger_layer(349.23, 'f4')),
        'a3': ('Mély A3 (oktáv)', stinger_layer(220.0, 'a3')),
    }),
    'risers': ('Felvezetések', ('room', 0.35), {
        'noise': ('Sötét zaj', risers_layer(riser_noise)),
        'strings': ('Vonós tremoló', risers_layer(riser_strings)),
        'reverse': ('Visszafelé cintányér', risers_layer(riser_reverse)),
    }),
    'air': ('Háttér-levegő', ('room', 0.35), {
        'breath': ('Lélegzés', bed_layer(air_breath, 0.12)),
        'wind': ('Szél', bed_layer(air_wind, 0.12)),
        'hum': ('Zümmögés', bed_layer(air_hum, 0.12)),
    }),
    'grind': ('Sötét zaj', None, {
        'noise': ('Sötét zaj', bed_layer(grind_noise, 0.03)),
        'crackle': ('Recsegés', bed_layer(grind_crackle, 0.03)),
        'rumble': ('Morajlás', bed_layer(grind_rumble, 0.03)),
    }),
}


def default_variant(layer: str) -> str:
    return next(iter(LAYERS[layer][2]))


def render_variant(c: Ctx, layer: str, variant: str) -> np.ndarray:
    """One layer in one instrument variant as a finished stereo stem (before the master gain)."""
    _, processing, variants = LAYERS[layer]
    build = variants[variant][1]
    sides = []
    for side in (0, 1):
        signal = build(c, side, stable_rng(c.seed, layer, variant, side))
        if processing is not None:
            room, mix = processing
            signal = reverb(signal, (c.room if room == 'room' else c.hall)[side], mix)
        sides.append(lowpass(signal, 2400))
    return widen(np.stack(sides, axis=1))


def render_all(seed: int, wanted: dict[str, list[str]] | None = None,
               on_variant: Callable[[str, str, np.ndarray], None] | None = None) -> tuple[Ctx, dict, float]:
    """Render the requested variants (default: every variant of every layer).
    Each variant is level-matched to its layer's default, so switching doesn't jump in volume.
    With `on_variant`, every finished variant is handed over (e.g. written to disk) and only the
    ones in `wanted` are kept in memory - rendering all variants at once would take ~2 GB.
    Returns (ctx, {layer: {variant: stem}}, master gain that makes the all-default mix hit TARGET_RMS).
    Stems handed to `on_variant` already include the master gain; returned stems do not."""
    def rms(x: np.ndarray) -> float:
        return max(float(np.sqrt((x.astype(np.float64) ** 2).mean())), 1e-12)

    c = Ctx(seed)
    # Pass 1: the defaults - they set each layer's reference level and the master gain.
    stems: dict[str, dict[str, np.ndarray]] = {}
    refs: dict[str, float] = {}
    for layer in LAYERS:
        d = default_variant(layer)
        stems[layer] = {d: render_variant(c, layer, d).astype(np.float32)}
        refs[layer] = rms(stems[layer][d])
    full = sum(stems[layer][default_variant(layer)].astype(np.float64) for layer in LAYERS)
    master = TARGET_RMS / np.sqrt((full ** 2).mean())

    # Pass 2: the other variants, one at a time.
    for layer, (_, _, variants) in LAYERS.items():
        d = default_variant(layer)
        keep = set(wanted.get(layer, [])) if wanted is not None else set(variants)
        names = list(variants) if on_variant else [v for v in variants if v in keep]
        for v in names:
            if v == d:
                stem = stems[layer][d]
            else:
                stem = render_variant(c, layer, v).astype(np.float32)
                stem *= refs[layer] / rms(stem)
                if v in keep:
                    stems[layer][v] = stem
            if on_variant:
                on_variant(layer, v, stem * master)
    return c, stems, master


def room_ir(c: Ctx) -> np.ndarray:
    """The reverb the mixer's 'Visszhang' sends into (stereo), same as the final render uses."""
    return np.stack(c.room, axis=1)


# ---------------------------------------------------------------------------------------------
# Mixing & output
# ---------------------------------------------------------------------------------------------

def normalise_settings(raw: dict) -> dict[str, dict]:
    out = {}
    for layer, value in raw.items():
        if layer not in LAYERS:
            raise SystemExit(f'unknown layer "{layer}"; known: {", ".join(LAYERS)}')
        s = {'db': float(value)} if isinstance(value, (int, float)) else dict(value)
        s.setdefault('variant', default_variant(layer))
        s.setdefault('db', 0.0)
        s.setdefault('reverb', 0.0)
        if s['variant'] not in LAYERS[layer][2]:
            raise SystemExit(f'unknown variant "{s["variant"]}" for {layer}; known: {", ".join(LAYERS[layer][2])}')
        out[layer] = s
    return out


def mix(c: Ctx, stems: dict, master: float, settings: dict[str, dict] | None = None) -> np.ndarray:
    settings = settings or {}
    ir = room_ir(c)
    total = np.zeros((TOTAL, 2))
    for layer in LAYERS:
        s = settings.get(layer, {'variant': default_variant(layer), 'db': 0.0, 'reverb': 0.0})
        stem = stems[layer][s['variant']].astype(np.float64) * master * 10 ** (s['db'] / 20)
        if s['reverb'] > 0:
            wet = np.stack([convolve_looped(stem[:, ch], ir[:, ch]) for ch in (0, 1)], axis=1)
            stem = stem + s['reverb'] * wet
        total += stem
    peak = np.abs(total).max()
    if peak > 0.95:
        print(f'note: mix peaked at {peak:.2f}, scaled down to avoid clipping')
        total *= 0.95 / peak
    return total


def write_wav(path: str, stereo: np.ndarray) -> None:
    with wave.open(path, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(stereo, -1, 1) * 32767).astype(np.int16).tobytes())


def write_audio(path: str, stereo: np.ndarray) -> None:
    if path.endswith('.mp3'):
        with tempfile.TemporaryDirectory() as tmp:
            wav_path = os.path.join(tmp, 'audio.wav')
            write_wav(wav_path, stereo)
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav_path, '-b:a', '160k', path], check=True)
    else:
        write_wav(path, stereo)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('output', nargs='?', default='public/sounds/music__ingame_new.mp3')
    parser.add_argument('--seed', type=int, default=3)
    parser.add_argument('--mix', help='JSON settings saved from the mixer (variant, db, reverb per layer)')
    parser.add_argument('--stems', help='also write every variant of every layer + room.wav + stems.json here')
    args = parser.parse_args()

    settings = None
    if args.mix:
        with open(args.mix, encoding='utf-8') as f:
            settings = normalise_settings(json.load(f))

    # Only the variants the final mix uses stay in memory.
    wanted = {layer: [s['variant']] for layer, s in (settings or {}).items()}

    on_variant = None
    if args.stems:
        os.makedirs(args.stems, exist_ok=True)

        def on_variant(layer: str, v: str, stem: np.ndarray) -> None:
            print(f'  {layer}/{v}', flush=True)
            write_audio(os.path.join(args.stems, f'{layer}--{v}.mp3'), stem)

    c, stems, master = render_all(args.seed, wanted, on_variant)

    if args.stems:
        manifest = {'room': 'room.wav', 'layers': []}
        for layer, (label, _, variants) in LAYERS.items():
            entry = {'id': layer, 'label': label, 'default': default_variant(layer), 'variants': [
                {'id': v, 'label': v_label, 'file': f'{layer}--{v}.mp3'} for v, (v_label, _) in variants.items()
            ]}
            manifest['layers'].append(entry)
        ir = room_ir(c)
        write_wav(os.path.join(args.stems, 'room.wav'), ir / np.abs(ir).max() * 0.9)
        manifest['roomScale'] = float(np.abs(ir).max() / 0.9)  # undo the WAV headroom scaling
        with open(os.path.join(args.stems, 'stems.json'), 'w', encoding='utf-8') as f:
            json.dump(manifest, f, ensure_ascii=False, indent=2)
        print(f'wrote {sum(len(v[2]) for v in LAYERS.values())} stems + room.wav to {args.stems}')

    stereo = mix(c, stems, master, settings)
    write_audio(args.output, stereo)
    print(f'wrote {args.output}: {len(stereo) / SR:.2f}s')


if __name__ == '__main__':
    main()
