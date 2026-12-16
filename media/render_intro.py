from __future__ import annotations

import math
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont, ImageOps


ROOT = Path(__file__).resolve().parent.parent
OUT = Path(__file__).resolve().parent / "v2nonce_project_intro.mp4"
W, H, FPS, DURATION = 1280, 720, 24, 22
BG = (44, 44, 42)
FG = (235, 234, 226)
MUTED = (166, 165, 157)
DIM = (111, 111, 104)
RULE = (81, 81, 76)
ACCENT = (216, 197, 144)
GREEN = (168, 203, 176)


def font_from_woff(source: Path, dest: Path, size: int) -> ImageFont.FreeTypeFont:
    if not dest.exists():
        f = TTFont(source)
        f.flavor = None
        f.save(dest)
    return ImageFont.truetype(str(dest), size)


def clamp(x: float) -> float:
    return max(0.0, min(1.0, x))


def ease(x: float) -> float:
    x = clamp(x)
    return x * x * (3 - 2 * x)


def fade(t: float, start: float, end: float, fade_in: float = 0.45, fade_out: float = 0.45) -> float:
    return ease((t - start) / fade_in) * (1 - ease((t - (end - fade_out)) / fade_out))


def text(draw: ImageDraw.ImageDraw, xy: tuple[float, float], s: str, font, fill, opacity=1.0, anchor=None):
    color = tuple(round(c * opacity + BG[i] * (1 - opacity)) for i, c in enumerate(fill))
    draw.text((round(xy[0]), round(xy[1])), s, font=font, fill=color, anchor=anchor)


def line(draw, points, fill, width=1, progress=1.0):
    if progress <= 0:
        return
    if progress >= 1:
        draw.line(points, fill=fill, width=width, joint="curve")
        return
    total = 0.0
    lengths = []
    for a, b in zip(points, points[1:]):
        d = math.dist(a, b)
        total += d
        lengths.append(d)
    target = total * progress
    partial = [points[0]]
    for (a, b), d in zip(zip(points, points[1:]), lengths):
        if target >= d:
            partial.append(b)
            target -= d
        else:
            fraction = target / d if d else 0
            partial.append((a[0] + (b[0] - a[0]) * fraction, a[1] + (b[1] - a[1]) * fraction))
            break
    if len(partial) > 1:
        draw.line(partial, fill=fill, width=width, joint="curve")


def scene_overlay(base: Image.Image, alpha: float) -> Image.Image:
    if alpha >= 0.999:
        return base
    return Image.blend(Image.new("RGB", (W, H), BG), base, clamp(alpha))


def make_audio(path: Path):
    sr = 24000
    n = int(DURATION * sr)
    t = np.arange(n, dtype=np.float64) / sr
    signal = np.zeros(n, dtype=np.float64)
    # Sparse original ambient bed; no sampled or licensed music.
    for hz, amp in [(110.0, 0.025), (164.81, 0.011), (220.0, 0.008), (293.66, 0.004)]:
        signal += amp * np.sin(2 * np.pi * hz * t + 0.12 * np.sin(2 * np.pi * 0.07 * t))
    signal *= np.minimum(1, t / 1.4) * np.minimum(1, (DURATION - t) / 1.8)
    for at in [3.5, 7.0, 10.8, 14.5, 18.1]:
        s = int(at * sr)
        length = int(0.35 * sr)
        k = np.arange(length) / sr
        pulse = 0.027 * np.sin(2 * np.pi * (520 * k - 310 * k * k)) * np.exp(-17 * k)
        signal[s:s + length] += pulse
    signal = np.clip(signal, -1, 1)
    with wave.open(str(path), "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(sr)
        wav.writeframes((signal * 32767).astype("<i2").tobytes())


with tempfile.TemporaryDirectory(prefix="v2nonce-video-", ignore_cleanup_errors=True) as tmp_dir:
    tmp = Path(tmp_dir)
    serif = font_from_woff(ROOT / "fonts/eb-garamond-regular.woff2", tmp / "garamond.ttf", 76)
    serif_mid = font_from_woff(ROOT / "fonts/eb-garamond-regular.woff2", tmp / "garamond.ttf", 59)
    serif_small = font_from_woff(ROOT / "fonts/eb-garamond-regular.woff2", tmp / "garamond.ttf", 42)
    mono = font_from_woff(ROOT / "fonts/jetbrains-mono-regular.woff2", tmp / "mono.ttf", 17)
    mono_small = font_from_woff(ROOT / "fonts/jetbrains-mono-regular.woff2", tmp / "mono.ttf", 13)
    mono_large = font_from_woff(ROOT / "fonts/jetbrains-mono-regular.woff2", tmp / "mono.ttf", 24)

    logo_source = Image.open(ROOT / "v2nonce.png").convert("RGB")
    logo_mask = ImageOps.grayscale(logo_source)
    logo = Image.new("RGBA", logo_source.size, FG + (0,))
    logo.putalpha(logo_mask)
    logo_big = logo.resize((430, 430), Image.Resampling.LANCZOS)
    logo_small = logo.resize((250, 250), Image.Resampling.LANCZOS)

    wav_path = tmp / "sound.wav"
    make_audio(wav_path)
    log_path = tmp / "ffmpeg.log"
    command = [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "pipe:0",
        "-i", str(wav_path), "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k",
        "-movflags", "+faststart", "-shortest", str(OUT),
    ]
    with log_path.open("wb") as log:
        process = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=log)
        assert process.stdin is not None
        for frame in range(FPS * DURATION):
            t = frame / FPS
            image = Image.new("RGB", (W, H), BG)
            draw = ImageDraw.Draw(image)

            # 01 / identity
            a = fade(t, 0, 3.7, 0.75, 0.5)
            if a > 0:
                layer = Image.new("RGB", (W, H), BG)
                ld = ImageDraw.Draw(layer)
                z = ease((t - 0.1) / 2.3)
                layer.paste(logo_big, (425, round(95 - 12 * (1 - z))), logo_big)
                text(ld, (640, 524), "v2/nonce", serif, FG, anchor="mt")
                image = Image.blend(image, layer, a)
                draw = ImageDraw.Draw(image)

            # 02 / bound identity
            a = fade(t, 3.3, 7.2, 0.6, 0.6)
            if a > 0:
                layer = Image.new("RGB", (W, H), BG)
                ld = ImageDraw.Draw(layer)
                shift = round(24 * (1 - ease((t - 3.3) / 0.9)))
                text(ld, (86, 169 + shift), "an identity.", serif, FG)
                text(ld, (86, 258 + shift), "a task.", serif, FG)
                text(ld, (86, 347 + shift), "a finite budget.", serif, ACCENT)
                text(ld, (88, 527), "A DIGITAL LIFE WITH LIMITS", mono_small, MUTED)
                ld.rectangle((779, 177, 1178, 513), outline=RULE, width=1)
                text(ld, (807, 207), "AGENT / 001", mono, ACCENT)
                ld.line((807, 259, 1150, 259), fill=RULE, width=1)
                for i, (label, value) in enumerate([("TASK", "produce useful work"), ("MEMORY", "learn from outcomes"), ("BUDGET", "bounded compute")]):
                    y = 294 + i * 66
                    text(ld, (807, y), label, mono_small, DIM)
                    text(ld, (807, y + 24), value, mono, FG)
                image = Image.blend(image, layer, a)
                draw = ImageDraw.Draw(image)

            # 03 / economics
            a = fade(t, 6.8, 11.0, 0.55, 0.65)
            if a > 0:
                layer = Image.new("RGB", (W, H), BG)
                ld = ImageDraw.Draw(layer)
                text(ld, (86, 157), "work earns.", serif, FG)
                text(ld, (86, 247), "compute costs.", serif, FG)
                text(ld, (88, 352), "CUDA GPU TIME IS A REAL EXPENSE.", mono, ACCENT)
                text(ld, (88, 386), "USEFUL OUTPUT EXTENDS THE RUNWAY.", mono, MUTED)
                ld.rectangle((705, 166, 1179, 492), outline=RULE, width=1)
                text(ld, (733, 188), "AGENT RUNWAY", mono_small, MUTED)
                for y in [262, 331, 400]:
                    ld.line((734, y, 1148, y), fill=RULE, width=1)
                points = [(735, 407), (765, 395), (798, 378), (831, 389), (865, 351), (903, 332), (943, 346), (979, 315), (1012, 298), (1048, 312), (1082, 278), (1148, 251)]
                line(ld, points, GREEN, 3, ease((t - 7.2) / 2.8))
                ld.ellipse((1143, 246, 1153, 256), fill=GREEN)
                text(ld, (733, 447), "REVENUE  /  GPU COST  /  RUNWAY", mono_small, DIM)
                image = Image.blend(image, layer, a)
                draw = ImageDraw.Draw(image)

            # 04 / treasury
            a = fade(t, 10.6, 14.8, 0.55, 0.6)
            if a > 0:
                layer = Image.new("RGB", (W, H), BG)
                ld = ImageDraw.Draw(layer)
                text(ld, (87, 182), "a treasury for", serif, FG)
                text(ld, (87, 272), "agent work.", serif, FG)
                text(ld, (88, 392), "PAYMENT DETAILS CAN STAY PRIVATE.", mono, ACCENT)
                text(ld, (88, 427), "SPENDING LIMITS STAY CLEAR.", mono, MUTED)
                ld.rectangle((772, 181, 1179, 505), outline=RULE, width=1)
                text(ld, (800, 209), "TREASURY / PRIVACY RINGS", mono_small, ACCENT)
                for i, (left, right) in enumerate([("01", "REQUEST"), ("02", "SETTLE"), ("03", "RECORD")]):
                    y = 276 + i * 72
                    ld.line((800, y - 13, 1150, y - 13), fill=RULE)
                    text(ld, (800, y), left, mono, DIM)
                    text(ld, (870, y), right, mono, FG)
                    ld.ellipse((1126, y + 5, 1134, y + 13), fill=ACCENT)
                image = Image.blend(image, layer, a)
                draw = ImageDraw.Draw(image)

            # 05 / bounded survival
            a = fade(t, 14.4, 18.4, 0.55, 0.65)
            if a > 0:
                layer = Image.new("RGB", (W, H), BG)
                ld = ImageDraw.Draw(layer)
                text(ld, (86, 195), "earn the next hour", serif, FG)
                text(ld, (86, 288), "of thought.", serif, FG)
                text(ld, (88, 418), "WHEN RUNWAY ENDS, COMPUTE STOPS.", mono, ACCENT)
                text(ld, (88, 453), "THE AGENT SLEEPS UNTIL IT CAN WORK AGAIN.", mono, MUTED)
                ld.rectangle((844, 202, 1178, 464), outline=RULE, width=1)
                text(ld, (872, 237), "RUNWAY", mono_small, MUTED)
                level = 1 - ease((t - 15.0) / 2.6)
                ld.rectangle((872, 287, 1148, 318), outline=RULE, width=1)
                ld.rectangle((875, 290, 875 + round(270 * level), 315), fill=ACCENT)
                text(ld, (872, 369), "SLEEPING" if level < 0.06 else "ACTIVE", mono_large, DIM if level < 0.06 else GREEN)
                image = Image.blend(image, layer, a)
                draw = ImageDraw.Draw(image)

            # 06 / close
            a = fade(t, 18.0, 22.0, 0.7, 1.1)
            if a > 0:
                layer = Image.new("RGB", (W, H), BG)
                ld = ImageDraw.Draw(layer)
                layer.paste(logo_small, (515, 132), logo_small)
                text(ld, (640, 390), "v2/nonce", serif, FG, anchor="mt")
                text(ld, (640, 495), "A LAUNCHPAD FOR DIGITAL LIFE.", mono, ACCENT, anchor="mt")
                text(ld, (640, 548), "dellmodrun.github.io/v2-nonce", mono_small, MUTED, anchor="mt")
                image = Image.blend(image, layer, a)

            # Keep the opening silent visually: the small frame labels begin in scene two.
            frame_labels = ease((t - 3.45) / 0.5)
            if frame_labels > 0:
                draw = ImageDraw.Draw(image)
                rule = tuple(round(BG[i] * (1 - frame_labels) + RULE[i] * frame_labels) for i in range(3))
                draw.line((70, 74, 1210, 74), fill=rule, width=1)
                draw.line((70, 639, 1210, 639), fill=rule, width=1)
                text(draw, (70, 40), "V2 / NONCE", mono_small, ACCENT, frame_labels)
                text(draw, (1210, 40), "AN AGENT ECONOMY", mono_small, MUTED, frame_labels, anchor="ra")
                text(draw, (70, 660), "A COIN WITH A REASON TO EXIST", mono_small, DIM, frame_labels)
                text(draw, (1210, 660), f"{min(6, int(t / 3.6) + 1):02d} / 06", mono_small, DIM, frame_labels, anchor="ra")

            process.stdin.write(image.tobytes())
            if frame % (FPS * 4) == 0:
                print(f"rendered {t:.0f}/{DURATION}s", flush=True)
        process.stdin.close()
        return_code = process.wait()
    if return_code:
        raise RuntimeError(f"ffmpeg failed: {log_path.read_text(errors='replace')[-2000:]}")

print(f"saved: {OUT} ({OUT.stat().st_size / 1024 / 1024:.1f} MB)")
