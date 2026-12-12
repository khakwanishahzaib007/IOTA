---
name: immersive-3d-site
description: Build an immersive, cinematic website from a 3D scene written in code: a venue, product, building, car, room or map that the visitor flies into, hovers, picks parts of (seats, units, rooms, options) and gets a result card for. Covers the three.js scene, locked-camera renders, AI photo and video passes, mask-based highlights in post, and the interactive page. Use when asked for a "stadium/arena/venue seat picker", "3D product configurator", "fly-through landing page", "pick your seat/room/apartment" site, a scroll-driven cinematic site, or anything "like the stadium blueprint".
---

# Immersive 3D site: the "stadium method"

One method, five steps. The 3D scene is the **single source of truth**: every
photo, video, mask and click target comes from it with the camera locked, so
everything lines up pixel for pixel.

```
 3D in code ──► locked-camera renders ──► AI photo per view ──► AI clips start→end
      │                                                            │
      └──► ID masks (same cameras) ──► highlight in post ──► page: hover, pick, fly, ticket
```

Generalise "stadium / stand / block / row / seat" to whatever the client sells:
concert hall, theatre, cinema, hotel floors, apartment tower, car trims, office
desks, campsite pitches. The hierarchy is always *zone → group → row → unit*.

## Tools

| Job | Tool |
|---|---|
| Scene, picking, camera paths | **three.js** (`InstancedMesh`, `Raycaster`, `OrbitControls`), Vite for dev/build |
| Camera animation | GSAP or a hand-written ease on `CatmullRomCurve3` |
| Frame export | `renderer.domElement.toBlob()` per camera, or Playwright to screenshot headless |
| 3D video of the camera move | `canvas.captureStream()` + `MediaRecorder` (webm), or render PNG frames and `ffmpeg` them |
| Photoreal stills | an image-edit model that takes a reference image (Nano Banana / Gemini image, GPT Image, Flux Kontext, Seedream) |
| Clips | an image-to-video model with **first and last frame** and optional motion reference (Kling, Veo, Runway, Luma, Seedance; Higgsfield hosts several) |
| Joining and encoding | `ffmpeg` (concat, `-movflags +faststart`, H.264 + a WebM/AV1 fallback, a poster frame) |
| Highlights in post | ID masks from the same 3D camera, recoloured in a canvas or WebGL shader that keeps the photo's luminance |
| Page | plain HTML/CSS/JS or React; scroll-driven `<video>` scrubbing; the ticket is HTML, not an image |
| Hosting | any static host (Netlify, Vercel, Cloudflare Pages). Videos on a CDN with byte-range support |

## Step 1: the scene in code

- Build the geometry procedurally: an elliptical bowl from rings of `ShapeGeometry`/`ExtrudeGeometry`,
  tiers as offset rings with rake (each row higher and further back), aisles as gaps in angle,
  skyboxes as glass boxes between tiers, a membrane roof as a `TubeGeometry` ring plus a lofted surface,
  ground/park as a plane with instanced trees.
- **Draw all the units (seats) as one `InstancedMesh`.** Keep a parallel array
  `units[i] = { zone, group, row, n, price, sold }` so instance index `i` *is* the seat ID.
  108k seats in one draw call is fine; 108k meshes is not.
- Colour per instance with `setColorAt` (red/blue pattern, sold = grey).
- Name the cameras: `top`, `longStand`, `behindGoal`, one per block if needed. Store them as
  `{ position, target, fov }` in a JSON file; this file drives the renders, the clips and the page.

Starter prompt (adapt the nouns):
> Build an open-air football stadium in three.js: an oval bowl with three tiers of red and blue
> seats, aisles, glass skyboxes, a white membrane roof and a green park around it. Draw all the
> seats as one InstancedMesh, so every seat knows its tier, row and number.

See `reference.md` for the instanced seat layout, picking and camera code.

## Step 2: every view with the camera locked

Render each named camera at the final aspect ratio (e.g. 1920×1080 and a 1080×1920 mobile
crop), then turn each frame into a photo with an image model. The 3D frame is the **only**
reference and the prompt says only what changes:

> Turn this 3D render into an ultra-photorealistic drone photograph of the same stadium, same
> camera, same framing. Change only materials and light, add nothing: glossy deep red seats with
> scattered royal blue, concrete steps, natural grass, warm late afternoon sun. No CGI look, no
> people, no text.

Check every output by overlaying it on the 3D frame at 50% opacity: rows, aisles and roof edges
must line up. Reject and regenerate anything that drifts; the masks depend on it.

## Step 3: the clips, start and end

For each move (sky → top view → long stand → block → seat):
1. Record the 3D camera move as a video (same path the page will use), 4 s each.
2. Give the video model the **photo of the start camera as first frame**, the **photo of the end
   camera as last frame**, and the 3D video as motion reference.
3. The last frame of clip N is the first frame of clip N+1, so the joined descent never cuts.

> Smooth straight drone descent from the top-down view of the stadium to the long stand,
> following the reference video exactly, no rotation. The first frame is the start image, the
> last frame is the end image. Keep everything as in the images, no people, no warping.

Check: first and last frames match the stills (diff them), no morphing seats, no rotation.
Join with `ffmpeg -f concat`, encode with `-movflags +faststart`, keyframe every ~0.25 s
(`-g 8` at 30 fps) if the page scrubs the video by scroll.

## Step 4: the choice in post

Never ask the image or video model to paint the highlight. Keep photos and clips clean.
- Re-render each camera from the 3D as an **ID mask**: every zone/group in a flat, unique colour
  (or the instance index packed into RGB), no lighting, no antialiasing.
- On the page, hover = look up the mask pixel under the cursor → group ID → tint those pixels
  orange in a shader that multiplies by the photo's luminance, so light, shadow and reflections
  stay the photo's.
- Sold-out seats go grey the same way (desaturate through the mask), one by one if animated.

## Step 5: pick, fly, ticket

- Hover on a zone/group/unit: highlight + a small card with its name and price.
- Click: play the clip(s) down to that view (or `currentTime` to a chapter mark), then show the
  ticket: the *view from that seat* image, zone/block/row/seat/gate, price, a barcode, and an
  upsell (e.g. "Upgrade +2,500 AED" to the VIP box).
- Sold units: grey and not clickable. Add an auto tour that plays the whole descent on idle.
- Mobile: tap instead of hover, vertical crops of every still and clip.

## Delivery checklist

- [ ] `cameras.json` is the one place camera positions live
- [ ] Every photo aligns with its 3D frame at 50% overlay
- [ ] Clip boundaries are identical frames (no jump on join)
- [ ] Masks render from the same cameras at the same resolution as the photos
- [ ] Videos: H.264 MP4 + WebM, faststart, poster images, `playsinline muted`
- [ ] Lighthouse: LCP under 2.5 s with the poster, videos lazy-loaded after first paint
- [ ] Keyboard: zones focusable, Enter picks, Esc goes back; reduced-motion skips the flights
- [ ] Prices and sold state come from data (JSON or API), not baked into images

## Working example

`example/index.html` is a complete, single-file seat picker built this way (three.js 0.147 UMD
from a CDN, no build step): 37k instanced seats in 96 blocks, 24 skyboxes, hover prices,
sold seats in grey, fly-down camera, a ticket with a live render of the view from the seat,
a VIP upgrade into a furnished box, an auto tour, and phone layout. It is the 3D-only version
(steps 1 and 5). Swap the live renders for AI photos and clips (steps 2–4) when the client
wants photoreal output. Start from it rather than from scratch.
