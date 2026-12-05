# Auto Clipper

Turns a long video (podcast, stream VOD, interview) into **ready-to-post vertical clips** for TikTok, YouTube Shorts, and Instagram Reels:

- Transcribes the video locally with Whisper (free, no account needed).
- Finds the best moments: strong hooks, loud or excited parts, and your keywords. Add `--ai` to let Claude pick them, which gives much better results.
- Cuts each moment to 1080x1920 and burns in big word-by-word captions, highlighting the word being spoken.
- Normalizes loudness for social media.
- Writes `clips.csv` with timestamps and a suggested post caption for every clip.

> Only clip creators who have hired you, or who are running a clipping campaign with clear rules. Reposting other people's content without permission gets accounts struck, and you won't be paid.

---

## One-time setup (Windows)

1. **Install Python 3.10 or newer** from <https://www.python.org/downloads/>.
   On the first installer screen, **tick "Add python.exe to PATH"**.
2. **Download this folder.** On GitHub click **Code → Download ZIP**, then unzip it somewhere such as `C:\auto-clipper`.
3. **Double-click `setup.bat`.** It installs the Python packages and FFmpeg (through `winget`).
4. Close the window when it finishes. If it just installed FFmpeg, open a new terminal afterwards so Windows can find it.

## Making clips

**Easiest:** drag your video file onto `clip.bat`.

**From a terminal**, for more control (open the folder, type `cmd` in the address bar, and press Enter):

```bat
python auto_clipper.py "C:\Videos\podcast.mp4"
```

The clips are saved in a new folder next to the video, for example `podcast_clips\clip_01.mp4`, along with `clips.csv`.

### Useful options

| What you want | Add this |
|---|---|
| More clips | `-n 20` |
| Shorter or longer clips | `--min 15 --max 35` |
| Boost certain topics | `--keywords money,business,gym` |
| Two people side by side (don't crop anyone out) | `--layout blur` |
| Streamer with a facecam (facecam on top, gameplay below) | `--layout split` (adjust the facecam box with `--cam x,y,w,h`, fractions of the frame) |
| Speaker is on the left or right of the frame | `--crop-x 0.3` (0 = left edge, 1 = right edge) |
| Better transcription (slower) | `--model medium` |
| Non-English video | `--language es` (or let it auto-detect) |
| NVIDIA GPU (much faster) | `--gpu` (needs CUDA 12 + cuDNN installed) |
| Just see which moments it would pick | `--plan-only` |
| Add a campaign's required hashtags to every caption | `--hashtags "#fortnitecreative #uefn"` |
| Render your own hand-picked moments | `--plan my_clips.json` (list of `{"start", "end", "title", "caption"}` in seconds) |
| Different caption style | `--highlight green --words-per-line 2 --font "Impact"` |
| No title at the top | `--title-secs 0` |

Run `python auto_clipper.py --help` for every option.

Example:

```bat
python auto_clipper.py "C:\Videos\ep42.mp4" -n 15 --min 20 --max 40 --layout blur --keywords money,startup
```

The transcript is cached after the first run, so trying different options on the same video is fast.

## AI mode (recommended once you're earning)

The default picker uses simple rules. With `--ai`, Claude reads the whole transcript and picks moments that hook in the first two seconds, stand on their own, and end on a punchline. It also writes a title, a post caption, and hashtags for each clip.

1. Create an API key at <https://console.anthropic.com/> (this is paid per use; one long podcast typically costs a few cents to tens of cents).
2. Set the key once in a terminal, then reopen the terminal:
   ```bat
   setx ANTHROPIC_API_KEY "your-key-here"
   ```
3. Run:
   ```bat
   python auto_clipper.py "C:\Videos\ep42.mp4" --ai --niche "business podcast" -n 15
   ```

If the key is missing or the API fails, the script falls back to the free picker.

## How long it takes

On a typical laptop CPU with the default `small` model, transcription takes roughly a third to half of the video's length. For example, a 1-hour podcast takes about 20 to 30 minutes, and only the first time, because the transcript is cached. Each clip then takes a few seconds to render. Use `--model base` for speed or `--gpu` if you have an NVIDIA card.

## Tips for clipping campaigns

- **Always review clips before posting.** The script gets you 80% of the way. Delete weak ones and trim starts in CapCut if needed.
- Post **3 to 5 clips a day** on each platform. Volume wins.
- Follow each campaign's rules (required tags, hashtags, watermarks) exactly, or you won't get paid.
- Track which titles and topics get views, then pass those words to `--keywords`.

## Troubleshooting

| Problem | Fix |
|---|---|
| `ffmpeg not found` | Run `winget install Gyan.FFmpeg`, then open a new terminal. |
| `python is not recognized` | Reinstall Python and tick **Add python.exe to PATH**. |
| Model download fails | Check your internet connection. The first run downloads the Whisper model from huggingface.co. |
| `--gpu` errors | Run without `--gpu`, or install CUDA 12 and cuDNN 9. |
| Captions in the wrong font | Use a font installed on Windows, e.g. `--font "Impact"` or `--font "Arial Black"`. |
| Someone is cut off the frame | Use `--layout blur` or adjust `--crop-x`. |
