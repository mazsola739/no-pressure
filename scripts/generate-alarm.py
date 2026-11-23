"""
Synthesizes a futuristic buzzer alarm (license-free alternative to sound__alarm.wav;
writes sound__alarm_new.wav by default so the original is never overwritten).

One ~2.1 s cycle, repeated 5 times:
  - a steady 55 Hz buzz (pulse train) whose harmonics are loudest around 450-1500 Hz,
    which gives the nasal, horn-like timbre;
  - a rough noise band at 250-500 Hz under it, fluttering in the second half;
  - on release the upper harmonics fade first, so the sound "closes" as it dies.

Usage: python scripts/generate-alarm.py [output.wav] [--seed N]
"""
import argparse
import wave

import numpy as np

SR = 44100
CYCLE = 2.08
CYCLES = 5
F0 = 55.0
LEAD_IN = 0.05  # silence before each blast
HOLD_END = 1.5  # release starts here
FLUTTER_START = 0.95


def envelope(t: np.ndarray) -> np.ndarray:
    """Loudness of one cycle, shaped after the original's RMS curve."""
    return np.interp(
        t,
        [0, LEAD_IN, LEAD_IN + 0.06, 0.35, 0.9, FLUTTER_START, HOLD_END, 1.9, 2.05, CYCLE],
        [0, 0, 1.0, 1.0, 0.7, 0.9, 0.85, 0.6, 0, 0],
    )


def cutoff(t: np.ndarray) -> np.ndarray:
    """Brightness: harmonics above this frequency are rolled off; it drops sharply when the release starts."""
    return np.interp(t, [0, HOLD_END, HOLD_END + 0.06, CYCLE], [3500, 3500, 850, 750])


def formant_gain(f: float) -> float:
    """Static spectral shape of the buzz: some bass, a broad hump around 250-900 Hz, rolling off above."""
    low = 1 / (1 + (170 / f) ** 2)
    high = 1 / (1 + (f / 750) ** 2)
    return low * high


def buzz(t: np.ndarray, detune: float, rng: np.random.Generator) -> np.ndarray:
    f0 = F0 * detune
    # Tiny pitch drift so it is not perfectly sterile.
    drift = 1 + 0.0015 * np.sin(2 * np.pi * 0.7 * t + rng.uniform(0, 6.28))
    phase = 2 * np.pi * np.cumsum(f0 * drift) / SR
    bright = cutoff(t)
    out = np.zeros_like(t)
    k = 1
    while f0 * k < 6000:
        f = f0 * k
        rolloff = 1 / (1 + (f / bright) ** 4)
        out += formant_gain(f) * rolloff * np.sin(k * phase + rng.uniform(0, 6.28))
        k += 1
    return out


def band_noise(n: int, lo: float, hi: float, rng: np.random.Generator) -> np.ndarray:
    spectrum = np.fft.rfft(rng.standard_normal(n))
    freqs = np.fft.rfftfreq(n, 1 / SR)
    spectrum *= np.exp(-0.5 * ((np.log(freqs + 1) - np.log(np.sqrt(lo * hi))) / (np.log(hi / lo) / 2.5)) ** 2)
    out = np.fft.irfft(spectrum, n)
    return out / np.abs(out).max()


def rough_noise(t: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Two narrow noise bands: ~500 Hz leads in the first half, ~290 Hz takes over (fluttering) in the second."""
    high_band = band_noise(len(t), 455, 545, rng)
    low_band = band_noise(len(t), 260, 320, rng)

    second_half = np.clip((t - FLUTTER_START) / 0.05, 0, 1)
    high_level = 1.0 - 0.35 * second_half
    low_level = 0.55 + 0.45 * second_half

    # Grainy amplitude: random wobble every 30 ms, plus a ~22 Hz flutter in the second half.
    knots = np.arange(0, CYCLE + 0.03, 0.03)
    grain = np.interp(t, knots, rng.uniform(0.55, 1.0, len(knots)))
    flutter = 1 - second_half * 0.4 * (np.sin(2 * np.pi * 22 * t) > 0)

    return (high_level * high_band + low_level * low_band) * grain * flutter


def cycle(rng: np.random.Generator, detune: float) -> np.ndarray:
    t = np.arange(int(CYCLE * SR)) / SR
    tone = buzz(t, detune, rng)
    tone /= np.abs(tone).max()
    noise = rough_noise(t, rng)
    mix = 0.75 * tone + 0.9 * noise
    return np.tanh(2.2 * mix * envelope(t)) / np.tanh(2.2)


def reverb(x: np.ndarray, rng: np.random.Generator, seconds: float = 2.0, decay: float = 0.4, mix: float = 0.35) -> np.ndarray:
    n = int(seconds * SR)
    ir = rng.standard_normal(n) * np.exp(-np.arange(n) / SR / decay)
    ir /= np.sqrt((ir ** 2).sum())
    size = 1 << int(np.ceil(np.log2(len(x) + n)))
    wet = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[: len(x)]
    return (1 - mix) * x + mix * wet


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('output', nargs='?', default='public/sounds/sound__alarm_new.wav')
    parser.add_argument('--seed', type=int, default=7)
    args = parser.parse_args()
    rng = np.random.default_rng(args.seed)

    channels = []
    for detune in (0.998, 1.002):  # each side gets its own noise and a hair of detune
        sig = np.concatenate([cycle(rng, detune) for _ in range(CYCLES)])
        sig = np.concatenate([sig, np.zeros(int(1.0 * SR))])
        channels.append(reverb(sig, rng))

    stereo = np.stack(channels, axis=1)
    stereo *= 0.87 / np.abs(stereo).max()

    with wave.open(args.output, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((stereo * 32767).astype(np.int16).tobytes())
    print(f'wrote {args.output}: {len(stereo) / SR:.2f}s')


if __name__ == '__main__':
    main()
