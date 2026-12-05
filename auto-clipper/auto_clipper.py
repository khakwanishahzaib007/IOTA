#!/usr/bin/env python3
"""
Auto Clipper - turn a long video (podcast, stream VOD, interview) into
ready-to-post vertical short clips with big burned-in captions.

Pipeline:
  1. Transcribe the video with Whisper (faster-whisper, runs locally, free).
  2. Find the best moments:
       - default: local scoring (hooks, energy/loudness, pace, keywords)
       - --ai:    ask Claude to pick the most viral moments (needs an API key)
  3. Cut each moment to 9:16 (1080x1920), burn in word-by-word captions,
     normalize loudness, and export MP4s + a CSV with suggested post captions.

Usage (Windows):
  python auto_clipper.py "C:\\Videos\\podcast.mp4"
  python auto_clipper.py podcast.mp4 --clips 15 --layout blur --keywords money,business
  python auto_clipper.py podcast.mp4 --ai --niche "business podcast"

Run `python auto_clipper.py --help` for all options.
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path

# Windows consoles can choke on unicode in transcripts; never crash on print.
try:
    sys.stdout.reconfigure(errors="replace")
    sys.stderr.reconfigure(errors="replace")
except Exception:
    pass

OUT_W, OUT_H = 1080, 1920
DEFAULT_AI_MODEL = "claude-opus-5-5"


# --------------------------------------------------------------------------- #
# Small helpers
# --------------------------------------------------------------------------- #

def log(msg: str) -> None:
    print(msg, flush=True)


def die(msg: str) -> None:
    print(f"\nERROR: {msg}", file=sys.stderr, flush=True)
    sys.exit(1)


def fmt_ts(seconds: float) -> str:
    seconds = max(0.0, seconds)
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = seconds % 60
    return f"{h}:{m:02d}:{s:04.1f}" if h else f"{m}:{s:04.1f}"


def check_ffmpeg() -> None:
    missing = [b for b in ("ffmpeg", "ffprobe") if shutil.which(b) is None]
    if missing:
        die(
            f"{' and '.join(missing)} not found on PATH.\n"
            "  Windows: open PowerShell and run:  winget install Gyan.FFmpeg\n"
            "  then close and reopen your terminal."
        )


def probe(video: Path) -> dict:
    cmd = [
        "ffprobe", "-v", "error", "-print_format", "json",
        "-show_streams", "-show_format", str(video),
    ]
    try:
        out = subprocess.run(cmd, capture_output=True, check=True, text=True).stdout
    except subprocess.CalledProcessError as e:
        die(f"Could not read video file: {video}\n{e.stderr}")
    info = json.loads(out)
    vstream = next((s for s in info["streams"] if s.get("codec_type") == "video"), None)
    has_audio = any(s.get("codec_type") == "audio" for s in info["streams"])
    if vstream is None:
        die("No video stream found in that file.")
    width, height = int(vstream["width"]), int(vstream["height"])
    # Respect phone-style rotation metadata.
    rotation = 0
    for sd in vstream.get("side_data_list", []) or []:
        if "rotation" in sd:
            rotation = int(sd["rotation"])
    if abs(rotation) in (90, 270):
        width, height = height, width
    duration = float(info["format"].get("duration") or vstream.get("duration") or 0)
    return {"width": width, "height": height, "duration": duration, "has_audio": has_audio}


# --------------------------------------------------------------------------- #
# 1. Transcription
# --------------------------------------------------------------------------- #

def load_audio_16k(video: Path):
    """Decode audio with ffmpeg to 16 kHz mono float32 (what Whisper expects).

    Doing this ourselves avoids faster-whisper's PyAV decoder, which breaks
    whenever pip installs a mismatched PyAV version.
    """
    import numpy as np
    cmd = ["ffmpeg", "-v", "error", "-i", str(video), "-vn", "-ac", "1",
           "-ar", "16000", "-f", "s16le", "-"]
    try:
        raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    except subprocess.CalledProcessError as e:
        die(f"Could not decode the audio: {e.stderr.decode(errors='replace')[-500:]}")
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0


def transcribe(video: Path, cache: Path, model_size: str, language: str | None,
               use_gpu: bool, duration: float) -> list[dict]:
    if cache.exists():
        log(f"[1/3] Using cached transcript: {cache.name}")
        return json.loads(cache.read_text(encoding="utf-8"))["segments"]

    try:
        from faster_whisper import WhisperModel
    except ImportError:
        die("faster-whisper is not installed. Run:  pip install -r requirements.txt")

    device, compute = ("cuda", "float16") if use_gpu else ("cpu", "int8")
    log(f"[1/3] Transcribing with Whisper '{model_size}' on {device.upper()} "
        "(first run downloads the model; this is the slow part)...")
    try:
        model = WhisperModel(model_size, device=device, compute_type=compute)
    except Exception as e:  # download failure, missing CUDA libs, bad model name...
        hint = ("Try without --gpu." if use_gpu else
                "Check your internet connection (the model downloads from huggingface.co "
                "on first run) and the --model name.")
        die(f"Could not load Whisper model '{model_size}': {e}\n  {hint}")
    seg_iter, info = model.transcribe(
        load_audio_16k(video), word_timestamps=True, vad_filter=True, language=language,
    )

    segments: list[dict] = []
    last_pct = -10
    for seg in seg_iter:
        words = [
            {"start": float(w.start), "end": float(w.end), "word": w.word.strip()}
            for w in (seg.words or []) if w.word.strip()
        ]
        segments.append({
            "start": float(seg.start), "end": float(seg.end),
            "text": seg.text.strip(), "words": words,
        })
        if duration:
            pct = int(seg.end / duration * 100)
            if pct >= last_pct + 10:
                last_pct = pct - pct % 10
                log(f"      ...{min(pct, 100)}% ({fmt_ts(seg.end)} / {fmt_ts(duration)})")

    cache.write_text(json.dumps(
        {"language": info.language, "segments": segments}, ensure_ascii=False, indent=1,
    ), encoding="utf-8")
    log(f"      Done: {len(segments)} segments. Saved transcript to {cache.name}")
    return segments


# --------------------------------------------------------------------------- #
# Audio energy (used to find loud / excited moments)
# --------------------------------------------------------------------------- #

def audio_energy(video: Path, hop: float = 0.5, rate: int = 4000):
    """Return (z-scored loudness per `hop` seconds, hop) or None."""
    try:
        import numpy as np
    except ImportError:
        return None
    cmd = ["ffmpeg", "-v", "error", "-i", str(video), "-vn", "-ac", "1",
           "-ar", str(rate), "-f", "s16le", "-"]
    try:
        raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    except subprocess.CalledProcessError:
        return None
    samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32)
    frame = int(rate * hop)
    n = len(samples) // frame
    if n < 4:
        return None
    frames = samples[: n * frame].reshape(n, frame)
    rms = np.sqrt((frames ** 2).mean(axis=1)) + 1.0
    db = 20 * np.log10(rms)
    voiced = db[db > np.percentile(db, 20)]  # ignore silence when normalizing
    mu, sd = float(voiced.mean()), float(voiced.std() or 1.0)
    return (db - mu) / sd, hop


# --------------------------------------------------------------------------- #
# 2a. Local highlight scoring
# --------------------------------------------------------------------------- #

HOOK_PHRASES = [
    "the truth", "nobody", "no one", "never", "secret", "the reason", "here's why",
    "here's the thing", "the problem", "the biggest", "the worst", "the best",
    "you need", "you have to", "you should", "stop ", "don't ", "if you", "what if",
    "how to", "how i", "why ", "the only", "the most", "i quit", "i lost", "i made",
    "nobody talks", "people don't", "everyone thinks", "the mistake", "imagine",
    "let me tell you", "the craziest", "true story", "biggest mistake", "number one",
]
STRONG_WORDS = set("""
crazy insane wild unbelievable shocking terrifying hilarious ridiculous genius
never always worst best secret truth lie lied lying fake scam broke rich million
millions billion billions money dollars fired quit died dead death kill killed
fight hate love obsessed addicted destroyed changed wrong mistake regret failed
failure success famous viral illegal banned exposed honestly literally seriously
""".split())
FILLER_STARTS = ("and ", "so ", "but ", "um", "uh", "like ", "yeah", "you know",
                 "i mean", "okay", "ok ", "right", "anyway", "also ", "because ")
# Intros/outros/sponsor reads make terrible clips.
DEAD_PHRASES = ("welcome back", "welcome to", "thanks for listening", "thanks for watching",
                "see you next", "subscribe", "sponsored by", "this episode is brought",
                "link in the description", "let me get settled", "let's get into it")
LAUGH_RE = re.compile(r"\b(haha+|lol|laugh(s|ing|ter)?)\b|\[laughter\]|\(laughs\)", re.I)


@dataclass
class Clip:
    start: float
    end: float
    score: float = 0.0
    title: str = ""
    hook: str = ""
    caption: str = ""
    reason: str = ""
    text: str = ""
    words: list = field(default_factory=list)

    @property
    def duration(self) -> float:
        return self.end - self.start


def window_text(segments: list[dict], i: int, j: int) -> str:
    return " ".join(s["text"].strip() for s in segments[i: j + 1]).strip()


def score_window(segments, i, j, energy, keywords, target_len) -> float:
    start, end = segments[i]["start"], segments[j]["end"]
    dur = max(end - start, 0.1)
    text = window_text(segments, i, j)
    low = text.lower()
    words = re.findall(r"[a-z0-9']+", low)
    n_words = max(len(words), 1)

    # Hook: how strong are the first ~15 words?
    first = " ".join(segments[i]["text"].lower().split()[:15])
    hook = 0.0
    if "?" in segments[i]["text"]:
        hook += 0.4
    hook += min(0.9, 0.3 * sum(p in first for p in HOOK_PHRASES))
    if re.search(r"\d", first):
        hook += 0.2
    if first.startswith(FILLER_STARTS):
        hook -= 1.0
    dead = sum(p in low for p in DEAD_PHRASES)

    strong = min(1.0, sum(w in STRONG_WORDS for w in words) / n_words * 20)
    kw = min(1.0, sum(low.count(k) for k in keywords) / n_words * 25) if keywords else 0.0
    laugh = 0.5 if LAUGH_RE.search(text) else 0.0

    wps = n_words / dur
    pace = max(0.0, 1 - abs(wps - 3.0) / 3.0)
    ending = 0.3 if segments[j]["text"].rstrip().endswith((".", "!", "?")) else 0.0
    dur_pref = max(0.0, 1 - abs(dur - target_len) / target_len * 0.5)

    loud = 0.0
    if energy is not None:
        z, hop = energy
        a, b = int(start / hop), max(int(end / hop), int(start / hop) + 1)
        chunk = z[a:b]
        if len(chunk):
            mean_z = float(chunk.mean())
            peak_z = float(sorted(chunk)[int(len(chunk) * 0.9)])
            loud = max(0.0, min(1.0, (mean_z + 0.5 * peak_z + 1) / 3))

    return (1.5 * hook + 1.0 * strong + 1.2 * loud + 0.6 * pace + 0.4 * ending
            + 1.2 * kw + 0.5 * laugh + 0.3 * dur_pref - 1.5 * dead)


def pick_local(segments, n, min_len, max_len, energy, keywords, gap=1.0) -> list[Clip]:
    target = (min_len + max_len) / 2
    candidates: list[Clip] = []
    for i in range(len(segments)):
        for j in range(i, len(segments)):
            dur = segments[j]["end"] - segments[i]["start"]
            if dur > max_len:
                break
            if dur < min_len:
                continue
            s = score_window(segments, i, j, energy, keywords, target)
            candidates.append(Clip(segments[i]["start"], segments[j]["end"], s,
                                   text=window_text(segments, i, j)))
    candidates.sort(key=lambda c: c.score, reverse=True)

    chosen: list[Clip] = []
    for c in candidates:
        if all(c.end + gap <= o.start or c.start >= o.end + gap for o in chosen):
            chosen.append(c)
            if len(chosen) >= n:
                break
    for c in chosen:
        first_sentence = re.split(r"(?<=[.!?])\s", c.text, maxsplit=1)[0]
        c.title = first_sentence[:80]
    return chosen


# --------------------------------------------------------------------------- #
# 2b. AI highlight picking (Claude)
# --------------------------------------------------------------------------- #

def pick_ai(segments, n, min_len, max_len, niche, model) -> list[Clip] | None:
    try:
        import anthropic
        from pydantic import BaseModel
    except ImportError:
        log("      'anthropic' package not installed (pip install anthropic). "
            "Using local scoring instead.")
        return None

    class AIClip(BaseModel):
        start: float
        end: float
        title: str
        hook: str
        caption: str
        reason: str

    class AIClips(BaseModel):
        clips: list[AIClip]

    lines = "\n".join(f"[{s['start']:.1f}-{s['end']:.1f}] {s['text']}" for s in segments)
    prompt = f"""You are an expert short-form video editor who makes viral TikTok / YouTube Shorts / Reels clips.

Below is a timestamped transcript of a long video{f' ({niche})' if niche else ''}. Each line is [start-end seconds] text.

Pick the {n} best moments to post as standalone vertical clips. Rules:
- Each clip must be between {min_len:.0f} and {max_len:.0f} seconds long.
- Use start/end times that match line boundaries in the transcript.
- The first 2 seconds must hook a scroller with no context: a bold claim, a question, conflict, a surprising number, or a strong emotion. Do not start mid-thought or on filler ("and", "so", "um").
- The clip must make sense on its own and end on a complete thought or a punchline.
- Prefer stories, hot takes, disagreements, specific advice, funny moments, and surprising facts.
- Clips must not overlap. Order them best first.

For each clip give:
- title: short on-screen headline, max 8 words, ALL CAPS optional, no emojis
- hook: why the first 2 seconds grab attention (one sentence)
- caption: a ready-to-post social caption, 1-2 sentences, with 3-5 relevant hashtags
- reason: why this clip should perform well (one sentence)

TRANSCRIPT:
{lines}"""

    log(f"      Asking Claude ({model}) to pick the best {n} moments...")
    try:
        client = anthropic.Anthropic()
        resp = client.messages.parse(
            model=model,
            max_tokens=16000,
            messages=[{"role": "user", "content": prompt}],
            output_format=AIClips,
        )
    except (anthropic.AuthenticationError, TypeError):  # TypeError = no credentials set at all
        log("      No valid Anthropic API key. Set ANTHROPIC_API_KEY (see README). "
            "Using local scoring instead.")
        return None
    except anthropic.RateLimitError:
        log("      Rate limited by the API. Using local scoring instead.")
        return None
    except anthropic.APIStatusError as e:
        log(f"      API error {e.status_code}: {e.message}. Using local scoring instead.")
        return None
    except anthropic.APIConnectionError:
        log("      Could not reach the Anthropic API. Using local scoring instead.")
        return None

    if resp.stop_reason == "refusal" or resp.parsed_output is None:
        log("      Claude did not return clips. Using local scoring instead.")
        return None

    starts = [s["start"] for s in segments]
    ends = [s["end"] for s in segments]

    def nearest(values, t):
        return min(range(len(values)), key=lambda k: abs(values[k] - t))

    clips: list[Clip] = []
    for c in resp.parsed_output.clips:
        i, j = nearest(starts, c.start), nearest(ends, c.end)
        if j < i:
            continue
        # Snap length into range by extending / trimming at segment boundaries.
        while j + 1 < len(segments) and ends[j] - starts[i] < min_len:
            j += 1
        while j > i and ends[j] - starts[i] > max_len:
            j -= 1
        clip = Clip(starts[i], ends[j], title=c.title, hook=c.hook,
                    caption=c.caption, reason=c.reason, text=window_text(segments, i, j))
        if all(clip.end <= o.start or clip.start >= o.end for o in clips):
            clips.append(clip)
    return clips[:n] or None


# --------------------------------------------------------------------------- #
# 3. Rendering: captions (ASS subtitles) + ffmpeg
# --------------------------------------------------------------------------- #

def words_in_range(segments, start, end) -> list[dict]:
    out = []
    for s in segments:
        if s["end"] < start or s["start"] > end:
            continue
        words = s.get("words") or []
        if not words:  # no word timings: spread the segment's words evenly
            toks = s["text"].split()
            step = (s["end"] - s["start"]) / max(len(toks), 1)
            words = [{"start": s["start"] + k * step, "end": s["start"] + (k + 1) * step,
                      "word": t} for k, t in enumerate(toks)]
        out.extend(w for w in words if w["end"] > start and w["start"] < end)
    return out


def ass_time(t: float) -> str:
    t = max(0.0, t)
    cs = int(round(t * 100))
    h, cs = divmod(cs, 360000)
    m, cs = divmod(cs, 6000)
    s, cs = divmod(cs, 100)
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def ass_escape(text: str) -> str:
    return text.replace("\\", "").replace("{", "(").replace("}", ")").replace("\n", " ")


def build_ass(clip: Clip, words: list[dict], args) -> str:
    font, size = args.font, args.font_size
    highlight = {"yellow": "&H0000FFFF&", "green": "&H0000FF00&", "red": "&H000000FF&",
                 "cyan": "&H00FFFF00&", "none": None}[args.highlight]
    margin_v = int(OUT_H * args.caption_pos)
    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {OUT_W}
PlayResY: {OUT_H}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,{font},{size},&H00FFFFFF,&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,7,3,2,70,70,{margin_v},1
Style: Title,{font},{int(size * 0.75)},&H00FFFFFF,&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,3,18,0,8,80,80,{int(OUT_H * 0.12)},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    events = []
    if args.title_secs > 0 and clip.title:
        title = ass_escape(clip.title.upper() if args.upper else clip.title)
        events.append(f"Dialogue: 1,{ass_time(0)},{ass_time(min(args.title_secs, clip.duration))},"
                      f"Title,,0,0,0,,{title}")

    # Group words into short chunks of 1-N words.
    rel = [{"start": max(0.0, w["start"] - clip.start), "end": max(0.0, w["end"] - clip.start),
            "word": ass_escape(w["word"].strip())} for w in words]
    rel = [w for w in rel if w["word"]]
    chunks, cur = [], []
    for w in rel:
        if cur and (len(cur) >= args.words_per_line
                    or w["start"] - cur[-1]["end"] > 0.6
                    or len(" ".join(x["word"] for x in cur)) + len(w["word"]) > 22):
            chunks.append(cur)
            cur = []
        cur.append(w)
        if w["word"].endswith((".", "!", "?", ",")):
            chunks.append(cur)
            cur = []
    if cur:
        chunks.append(cur)

    for ci, chunk in enumerate(chunks):
        next_start = chunks[ci + 1][0]["start"] if ci + 1 < len(chunks) else clip.duration
        chunk_end = min(next_start, chunk[-1]["end"] + 0.5, clip.duration)
        display = [x["word"].upper() if args.upper else x["word"] for x in chunk]
        for wi, w in enumerate(chunk):
            t0 = chunk[0]["start"] if wi == 0 else w["start"]
            t1 = chunk[wi + 1]["start"] if wi + 1 < len(chunk) else chunk_end
            if t1 <= t0:
                continue
            if highlight:
                parts = [f"{{\\c{highlight}}}{d}{{\\c&H00FFFFFF&}}" if k == wi else d
                         for k, d in enumerate(display)]
            else:
                parts = display
            pop = "{\\fscx108\\fscy108\\t(0,80,\\fscx100\\fscy100)}" if wi == 0 else ""
            events.append(f"Dialogue: 0,{ass_time(t0)},{ass_time(t1)},Cap,,0,0,0,,{pop}{' '.join(parts)}")
    return header + "\n".join(events) + "\n"


def video_filter(info: dict, layout: str, crop_x: float, ass_name: str,
                 cam=(0.017, 0.43, 0.183, 0.23)) -> str:
    w, h = info["width"], info["height"]
    if layout == "crop":
        cw = min(w, int(h * 9 / 16)) // 2 * 2
        ch = min(h, int(w * 16 / 9)) // 2 * 2
        x = int((w - cw) * crop_x)
        y = (h - ch) // 2
        base = f"[0:v]crop={cw}:{ch}:{x}:{y},scale={OUT_W}:{OUT_H},setsar=1[v0]"
    elif layout == "split":  # streamer style: facecam on top, gameplay below
        fx, fy, fw, fh = cam
        cx, cy = int(w * fx) // 2 * 2, int(h * fy) // 2 * 2
        cw, ch = int(w * fw) // 2 * 2, int(h * fh) // 2 * 2
        top_h = int(OUT_H * 0.38) // 2 * 2
        bot_h = OUT_H - top_h
        gw = min(w, int(h * OUT_W / bot_h)) // 2 * 2
        gx = int((w - gw) * crop_x)
        base = (f"[0:v]split=2[a][b];"
                f"[a]crop={cw}:{ch}:{cx}:{cy},"
                f"scale={OUT_W}:{top_h}:force_original_aspect_ratio=increase,"
                f"crop={OUT_W}:{top_h}[top];"
                f"[b]crop={gw}:{h}:{gx}:0,scale={OUT_W}:{bot_h}[bot];"
                f"[top][bot]vstack,setsar=1[v0]")
    else:  # blur: full frame centered over a blurred, zoomed copy
        base = (f"[0:v]split=2[a][b];"
                f"[a]scale={OUT_W}:{OUT_H}:force_original_aspect_ratio=increase,"
                f"crop={OUT_W}:{OUT_H},boxblur=25:3[bg];"
                f"[b]scale={OUT_W}:{OUT_H}:force_original_aspect_ratio=decrease[fg];"
                f"[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[v0]")
    return f"{base};[v0]subtitles=filename='{ass_name}'[v]"


def render_clip(video: Path, info: dict, clip: Clip, idx: int, outdir: Path, args) -> Path:
    stem = f"clip_{idx:02d}"
    ass_name = f"{stem}.ass"
    (outdir / ass_name).write_text(build_ass(clip, clip.words, args), encoding="utf-8")
    out_name = f"{stem}.mp4"
    cmd = ["ffmpeg", "-y", "-v", "error", "-stats",
           "-ss", f"{clip.start:.3f}", "-i", str(video.resolve()), "-t", f"{clip.duration:.3f}",
           "-filter_complex", video_filter(info, args.layout, args.crop_x, ass_name, args.cam),
           "-map", "[v]"]
    if info["has_audio"]:
        cmd += ["-map", "0:a:0", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
                "-c:a", "aac", "-b:a", "160k", "-ar", "48000"]
    cmd += ["-r", "30", "-c:v", "libx264", "-preset", args.preset, "-crf", "20",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart", out_name]
    # Run inside the output folder so the subtitle path needs no escaping
    # (Windows drive letters like C:\ break ffmpeg's subtitles filter).
    result = subprocess.run(cmd, cwd=outdir, capture_output=True, text=True)
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip()[-1500:])
    if not args.keep_ass:
        (outdir / ass_name).unlink(missing_ok=True)
    return outdir / out_name


# --------------------------------------------------------------------------- #
# Main
# --------------------------------------------------------------------------- #

def parse_args(argv=None):
    p = argparse.ArgumentParser(
        description="Turn a long video into vertical short clips with captions.",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    p.add_argument("video", help="Path to the long video (mp4, mkv, mov, ...)")
    p.add_argument("-o", "--out", help="Output folder (default: <video name>_clips next to the video)")
    p.add_argument("-n", "--clips", type=int, default=10, help="How many clips to make")
    p.add_argument("--min", dest="min_len", type=float, default=20, help="Minimum clip length (seconds)")
    p.add_argument("--max", dest="max_len", type=float, default=50, help="Maximum clip length (seconds)")
    p.add_argument("--keywords", default="", help="Comma-separated words that boost a moment (e.g. money,business)")

    g = p.add_argument_group("AI picking (optional, much better results)")
    g.add_argument("--ai", action="store_true", help="Use Claude to pick moments (needs ANTHROPIC_API_KEY)")
    g.add_argument("--niche", default="", help="Describe the content, e.g. 'fitness podcast'")
    g.add_argument("--ai-model", default=DEFAULT_AI_MODEL, help="Claude model ID")

    g = p.add_argument_group("Transcription")
    g.add_argument("--model", default="small",
                   help="Whisper size: tiny, base, small, medium, large-v3 (bigger = slower, more accurate)")
    g.add_argument("--language", default=None, help="Force language code, e.g. en (default: auto-detect)")
    g.add_argument("--gpu", action="store_true", help="Use an NVIDIA GPU (needs CUDA 12 + cuDNN)")

    g = p.add_argument_group("Look")
    g.add_argument("--layout", choices=["crop", "blur", "split"], default="crop",
                   help="crop = fill screen (one speaker); blur = whole frame over blurred background (two people); "
                        "split = facecam on top + gameplay below (streamers)")
    g.add_argument("--cam", type=lambda v: tuple(float(x) for x in v.split(",")),
                   default=(0.017, 0.43, 0.183, 0.23),
                   help="Facecam box for --layout split as x,y,width,height fractions of the frame "
                        "(0.017,0.43,0.183,0.23 = bottom-left webcam)")
    g.add_argument("--crop-x", type=float, default=0.5,
                   help="Horizontal crop position 0.0 (left) .. 1.0 (right), for --layout crop")
    g.add_argument("--font", default="Arial Black", help="Caption font (must be installed)")
    g.add_argument("--font-size", type=int, default=86)
    g.add_argument("--words-per-line", type=int, default=3)
    g.add_argument("--highlight", choices=["yellow", "green", "red", "cyan", "none"], default="yellow",
                   help="Color of the word currently being spoken")
    g.add_argument("--caption-pos", type=float, default=0.28,
                   help="Caption height from the bottom, as a fraction of the screen")
    g.add_argument("--no-upper", dest="upper", action="store_false", help="Don't UPPERCASE captions")
    g.add_argument("--title-secs", type=float, default=3.0,
                   help="Show the clip title at the top for N seconds (0 = off)")

    g = p.add_argument_group("Other")
    g.add_argument("--plan-only", action="store_true", help="Only list the chosen moments, don't render")
    g.add_argument("--plan", help="JSON file with hand-picked clips to render instead of auto-picking: "
                   '[{"start": 125.0, "end": 160.5, "title": "...", "caption": "..."}, ...]')
    g.add_argument("--hashtags", default="",
                   help="Hashtags added to every post caption, e.g. \"#fortnitecreative #uefn\"")
    g.add_argument("--preset", default="veryfast", help="x264 speed preset (ultrafast..slow)")
    g.add_argument("--keep-ass", action="store_true", help="Keep the .ass caption files")
    return p.parse_args(argv)


def main(argv=None) -> None:
    args = parse_args(argv)
    if args.min_len >= args.max_len:
        die("--min must be smaller than --max")
    check_ffmpeg()

    video = Path(args.video.strip('"')).expanduser()
    if not video.exists():
        die(f"File not found: {video}")
    outdir = Path(args.out) if args.out else video.with_name(f"{video.stem}_clips")
    outdir.mkdir(parents=True, exist_ok=True)

    info = probe(video)
    log(f"Video: {video.name}  {info['width']}x{info['height']}  {fmt_ts(info['duration'])}")
    if not info["has_audio"]:
        die("This video has no audio track, so there is nothing to transcribe.")

    # 1. Transcribe
    segments = transcribe(video, outdir / f"{video.stem}.transcript.json",
                          args.model, args.language, args.gpu, info["duration"])
    segments = [s for s in segments if s["text"].strip()]
    if not segments:
        die("No speech found in the video.")

    # 2. Pick moments
    log(f"[2/3] Finding the best {args.clips} moments...")
    clips = None
    if args.plan:
        raw = json.loads(Path(args.plan).read_text(encoding="utf-8"))
        clips = [Clip(float(c["start"]), float(c["end"]), title=c.get("title", ""),
                      caption=c.get("caption", ""), reason=c.get("reason", "")) for c in raw]
        for c in clips:
            c.text = " ".join(s["text"] for s in segments if s["end"] > c.start and s["start"] < c.end)
    elif args.ai:
        clips = pick_ai(segments, args.clips, args.min_len, args.max_len, args.niche, args.ai_model)
    if clips is None:
        energy = audio_energy(video)
        keywords = [k.strip().lower() for k in args.keywords.split(",") if k.strip()]
        clips = pick_local(segments, args.clips, args.min_len, args.max_len, energy, keywords)
    if not clips:
        die("Could not find any moments in the requested length range. Try lowering --min.")

    for c in clips:
        c.words = words_in_range(segments, c.start, c.end)
        if not c.caption:
            tags = " ".join(f"#{k.strip().replace(' ', '')}" for k in args.keywords.split(",") if k.strip())
            c.caption = f"{c.title} {tags}".strip()
        if args.hashtags and args.hashtags not in c.caption:
            c.caption = f"{c.caption} {args.hashtags}".strip()

    for k, c in enumerate(clips, 1):
        log(f"  #{k:02d}  {fmt_ts(c.start)} - {fmt_ts(c.end)}  ({c.duration:.0f}s)  {c.title[:70]}")

    # Save the plan for posting.
    with open(outdir / "clips.csv", "w", newline="", encoding="utf-8-sig") as f:
        wr = csv.writer(f)
        wr.writerow(["file", "start", "end", "seconds", "title", "post_caption", "why", "transcript"])
        for k, c in enumerate(clips, 1):
            wr.writerow([f"clip_{k:02d}.mp4", fmt_ts(c.start), fmt_ts(c.end), round(c.duration),
                         c.title, c.caption, c.reason or c.hook, c.text])

    if args.plan_only:
        log(f"\nPlan saved to {outdir / 'clips.csv'} (--plan-only, nothing rendered).")
        return

    # 3. Render
    log(f"[3/3] Rendering {len(clips)} clips to {outdir} ...")
    ok = 0
    for k, c in enumerate(clips, 1):
        log(f"  Rendering clip_{k:02d}.mp4 ({c.duration:.0f}s)...")
        try:
            render_clip(video, info, c, k, outdir, args)
            ok += 1
        except RuntimeError as e:
            log(f"  !! clip_{k:02d} failed:\n{e}")

    log(f"\nDone! {ok}/{len(clips)} clips saved in:\n  {outdir.resolve()}\n"
        f"Post captions and timestamps are in clips.csv.")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nStopped.")
