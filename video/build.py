#!/usr/bin/env python3
"""Assembles docs/demo/rinde-demo.mp4 from out/slides (rendered slides), out/rec (live app
recording) and out/vo (ElevenLabs narration). Each scene lasts as long as its narration; app
clips are fitted to it piece by piece (long keeper waits are fast-forwarded and labelled)."""
import json, os, subprocess
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
FINAL = os.path.join(HERE, "..", "docs", "demo", "rinde-demo.mp4")
LEAD, TAIL, XF = 0.3, 0.45, 0.35           # silence before/after each line, crossfade length
TEMPO = float(os.environ.get("TEMPO", "1.15"))  # narration pace (keeps the video under 3 minutes)
PH_X, PH_Y, PH_W, PH_H = 1270, 70, 434, 940  # phone screen inside the bezel

cfg = json.load(open(os.path.join(HERE, "scenes.json")))
marks = json.load(open(os.path.join(OUT, "rec", "marks.json")))


def dur(f):
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]))


def ff(*args):
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", *args], check=True)


def t(m):
    """A mark name, optionally with an offset: "partial+3". completed_ui = when step 5 turned green
    in the recording (record.mjs waited on a "Completed" label that the guided demo hides)."""
    for sign in "+-":
        if sign in m[1:]:
            name, off = m.rsplit(sign, 1)
            return marks[name] + (float(off) if sign == "+" else -float(off))
    return marks[m]


def badge(text, path):
    font = ImageFont.truetype("/System/Library/Fonts/HelveticaNeue.ttc", 30, index=1)
    w = int(font.getlength(text)) + 56
    im = Image.new("RGBA", (w, 58), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, w - 1, 57], radius=29, fill=(5, 30, 21, 225), outline=(59, 227, 160, 255), width=2)
    d.text((28, 12), text, font=font, fill=(59, 227, 160, 255))
    im.save(path)


os.makedirs(os.path.join(OUT, "parts"), exist_ok=True)
os.makedirs(os.path.join(OUT, "vo_fit"), exist_ok=True)


def fit_vo(sid):
    """Trim the take's leading/trailing silence and set the pace."""
    src, dst = os.path.join(OUT, "vo", f"{sid}.mp3"), os.path.join(OUT, "vo_fit", f"{sid}.wav")
    trim = "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05"
    ff("-i", src, "-af", f"{trim},areverse,{trim},areverse,atempo={TEMPO},aresample=48000", dst)
    return dst

parts = []
for i, s in enumerate(cfg["scenes"]):
    vo = fit_vo(s["id"])
    d = round(LEAD + dur(vo) + TAIL + s.get("hold", 0) + XF, 3)
    out = os.path.join(OUT, "parts", f"{i:02d}-{s['id']}.mp4")
    bg = os.path.join(OUT, "slides", f"{s['slide']}.mp4")
    audio = (f"[1:a]adelay={int(LEAD * 1000)}|{int(LEAD * 1000)},apad,atrim=0:{d},"
             f"aformat=sample_rates=48000:channel_layouts=stereo[a]")
    ins = ["-i", bg, "-i", vo]
    if "clip" not in s:
        vf = f"[0:v]tpad=stop_mode=clone:stop_duration={d},trim=0:{d},setpts=PTS-STARTPTS,fps=30,format=yuv420p[v]"
    else:
        # pieces: [[from, to, share], ...] or one [from, to]; shares split the scene's duration
        pieces = s.get("pieces") or [[s["clip"][0], s["clip"][1], 1]]
        total_share = sum(p[2] for p in pieces)
        chains, labels, maxsp = [], [], 1
        for k, (a, b, share) in enumerate(pieces):
            ca, cb = t(a), t(b)
            L, want = cb - ca, d * share / total_share
            sp = L / want
            maxsp = max(maxsp, sp)
            pts = f"(PTS-STARTPTS)/{sp:.5f}" if sp > 1 else "PTS-STARTPTS"
            pad = "" if sp > 1 else f",tpad=stop_mode=clone:stop_duration={want - L + 0.1:.3f}"
            chains.append(f"[2:v]trim={ca:.3f}:{cb:.3f},setpts={pts},fps=30{pad},trim=0:{want:.3f},setpts=PTS-STARTPTS[p{k}]")
            labels.append(f"[p{k}]")
        clip = ";".join(chains) + f";{''.join(labels)}concat=n={len(pieces)}:v=1:a=0,scale={PH_W}:{PH_H}:flags=lanczos,format=rgba[c0];[c0][4:v]alphamerge[ph]"
        ins += ["-i", os.path.join(OUT, "rec", "app.mp4"), "-loop", "1", "-t", str(d), "-i", os.path.join(OUT, "slides", "bezel.png"),
                "-loop", "1", "-t", str(d), "-i", os.path.join(OUT, "slides", "mask.png")]
        vf = (f"{clip};[0:v]tpad=stop_mode=clone:stop_duration={d},trim=0:{d},setpts=PTS-STARTPTS[bgv];"
              f"[bgv][ph]overlay={PH_X}:{PH_Y}:shortest=0[b0];[b0][3:v]overlay=0:0[b1]")
        if s.get("speedup_label") and maxsp > 2:
            bp = os.path.join(OUT, "parts", f"badge-{s['id']}.png")
            badge(f"▶▶  up to {round(maxsp)}×  ·  real keeper timing", bp)
            ins += ["-loop", "1", "-t", str(d), "-i", bp]
            vf += f";[b1][5:v]overlay=90:H-150[b2]"
            last = "b2"
        else:
            last = "b1"
        vf += f";[{last}]trim=0:{d},fps=30,format=yuv420p[v]"
    ff(*ins, "-filter_complex", vf + ";" + audio, "-map", "[v]", "-map", "[a]", "-t", str(d),
       "-c:v", "libx264", "-crf", "16", "-preset", "medium", "-r", "30", "-c:a", "pcm_s16le", out.replace(".mp4", ".mov"))
    parts.append((out.replace(".mp4", ".mov"), d))
    print(f"{s['id']:10s} {d:6.2f}s")

# chain with short crossfades (video xfade + audio acrossfade)
ins, vf, af = [], [], []
for p, _ in parts:
    ins += ["-i", p]
off, vlast, alast = 0.0, "[0:v]", "[0:a]"
for k in range(1, len(parts)):
    off += parts[k - 1][1] - XF
    vf.append(f"{vlast}[{k}:v]xfade=transition=fade:duration={XF}:offset={off:.3f}[v{k}]")
    af.append(f"{alast}[{k}:a]acrossfade=d={XF}:c1=tri:c2=tri[a{k}]")
    vlast, alast = f"[v{k}]", f"[a{k}]"
n = len(parts) - 1
ff(*ins, "-filter_complex", ";".join(vf + af) + f";[a{n}]loudnorm=I=-16:TP=-1.5:LRA=11[ao]",
   "-map", f"[v{n}]", "-map", "[ao]", "-c:v", "libx264", "-crf", "18", "-preset", "slow", "-pix_fmt", "yuv420p",
   "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", FINAL)
print("total", round(dur(FINAL), 2), "s →", os.path.relpath(FINAL, HERE))
