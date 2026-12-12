# Code reference

Sections 1–3 tested with three 0.187 (ES modules) in headless Chromium: 46,782 seats, hover highlight and fly-to-seat all work. `import * as THREE from 'three'`.

## 1. Seats as one InstancedMesh, each instance knows its seat

```js
// Elliptical bowl: tiers -> blocks (angular sectors) -> rows -> seats.
export function buildSeats(scene, {
  rx = 60, rz = 40,                // inner ellipse (pitch edge)
  tiers = [ { rows: 20, rise: 0.45, depth: 0.8, gapBefore: 0 },
            { rows: 18, rise: 0.55, depth: 0.8, gapBefore: 4 },
            { rows: 16, rise: 0.65, depth: 0.8, gapBefore: 4 } ],
  blocks = 24, aisleDeg = 1.2, seatW = 0.5,
} = {}) {
  const units = [];                              // units[i] <-> instance i
  const xforms = [];
  let base = 0, baseY = 1;
  tiers.forEach((t, ti) => {
    base += t.gapBefore; baseY += t.gapBefore * 0.6;
    for (let r = 0; r < t.rows; r++) {
      const off = base + r * t.depth, y = baseY + r * t.rise;
      const a = rx + off, b = rz + off;
      const perim = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
      const per = Math.floor(perim / seatW);
      for (let s = 0; s < per; s++) {
        const th = (s / per) * Math.PI * 2;
        const block = Math.floor(th / (Math.PI * 2) * blocks);
        const local = th - block * (Math.PI * 2 / blocks);
        if (local < THREE.MathUtils.degToRad(aisleDeg)) continue;   // aisle gap
        const x = a * Math.cos(th), z = b * Math.sin(th);
        xforms.push({ x, y, z, rotY: -Math.atan2(z * a * a, x * b * b) - Math.PI / 2 });
        units.push({ tier: ti, block: ti * 100 + block + 1, row: r + 1, seat: 0,
                     price: [1250, 900, 600][ti], sold: Math.random() < 0.15 });
      }
    }
    base += t.rows * t.depth; baseY += t.rows * t.rise;
  });
  // number seats within each (block,row)
  const count = {};
  for (const u of units) { const k = u.block + ':' + u.row; u.seat = count[k] = (count[k] || 0) + 1; }

  const geo = new THREE.BoxGeometry(0.42, 0.45, 0.42);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.4 });
  const mesh = new THREE.InstancedMesh(geo, mat, units.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const RED = new THREE.Color(0xb3121b), BLUE = new THREE.Color(0x1f3fbf), GREY = new THREE.Color(0x777777);
  xforms.forEach((t, i) => {
    q.setFromEuler(e.set(0, t.rotY, 0));
    m.compose(new THREE.Vector3(t.x, t.y, t.z), q, new THREE.Vector3(1, 1, 1));
    mesh.setMatrixAt(i, m);
    const u = units[i];
    u.color = u.sold ? GREY : ((u.block * 7 + u.row * 3 + u.seat) % 11 === 0 ? BLUE : RED);
    mesh.setColorAt(i, u.color);
  });
  mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
  mesh.userData.units = units;
  scene.add(mesh);
  return mesh;
}
```

## 2. Hover and pick (instanceId = seat)

```js
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const ORANGE = new THREE.Color(0xff7a00);
let hoverBlock = null;

function setBlockColor(mesh, block, color) {
  const units = mesh.userData.units;
  for (let i = 0; i < units.length; i++)
    if (units[i].block === block && !units[i].sold) mesh.setColorAt(i, color ?? units[i].color);
  mesh.instanceColor.needsUpdate = true;
}

renderer.domElement.addEventListener('pointermove', (ev) => {
  const r = renderer.domElement.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObject(seats)[0];
  const u = hit && seats.userData.units[hit.instanceId];
  const next = u && !u.sold ? u.block : null;
  if (next !== hoverBlock) {
    if (hoverBlock !== null) setBlockColor(seats, hoverBlock, null);
    if (next !== null) setBlockColor(seats, next, ORANGE);
    hoverBlock = next;
  }
  showCard(u, ev);          // your DOM tooltip: "Block 232 · Row 10 · Seat 8 · 1,250"
});
```

For 100k+ seats, precompute `blockIndex = Map<block, Int32Array>` instead of scanning,
and raycast against a low-poly invisible "block hull" mesh first, then seats only inside it.
Use `mesh.computeBoundingSphere()` after setting matrices or raycasts may miss.

## 3. Named cameras and a fly-to

```js
// cameras.json — the single source of truth for renders, clips and the page
// { "top": {"pos":[0,180,1],"target":[0,0,0],"fov":40}, "longStand": {...}, ... }

function flyTo(camera, controls, { pos, target, fov }, ms = 2500) {
  const p0 = camera.position.clone(), t0 = controls.target.clone(), f0 = camera.fov;
  const p1 = new THREE.Vector3(...pos), t1 = new THREE.Vector3(...target);
  const start = performance.now();
  return new Promise((done) => (function step(now) {
    const k = Math.min(1, (now - start) / ms);
    const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;   // easeInOutCubic
    camera.position.lerpVectors(p0, p1, e);
    controls.target.lerpVectors(t0, t1, e);
    camera.fov = f0 + (fov - f0) * e; camera.updateProjectionMatrix();
    controls.update();
    k < 1 ? requestAnimationFrame(step) : done();
  })(start));
}

// The camera for a seat: eye height above the seat, looking at the centre spot.
function seatCamera(mesh, i) {
  const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m);
  const p = new THREE.Vector3().setFromMatrixPosition(m);
  return { pos: [p.x, p.y + 1.2, p.z], target: [0, 0, 0], fov: 55 };
}
```

## 4. Export frames, record the camera move

```js
// Still for the image model (set renderer.setPixelRatio(1) and size first)
renderer.render(scene, camera);
renderer.domElement.toBlob((b) => download(b, `${name}.png`), 'image/png');
// requires new THREE.WebGLRenderer({ preserveDrawingBuffer: true }) or call inside the same frame

// 3D video of the move, used as motion reference for the clip model
const rec = new MediaRecorder(renderer.domElement.captureStream(30), { mimeType: 'video/webm' });
const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data);
rec.start(); await flyTo(camera, controls, cams.longStand, 4000); rec.stop();
rec.onstop = () => download(new Blob(chunks, { type: 'video/webm' }), 'top-to-long.webm');
```

Headless alternative: open the scene page in Playwright with `?cam=longStand&mask=1`
and `page.screenshot()` the canvas for every camera.

## 5. ID mask render (same camera, flat colours)

```js
// Swap to an unlit material that encodes the block id; disable tone mapping and AA.
const maskMat = new THREE.MeshBasicMaterial();
const idColor = (block) => new THREE.Color(((block * 2654435761) >>> 8) & 0xffffff); // spread ids
units.forEach((u, i) => seats.setColorAt(i, idColor(u.block)));
seats.material = maskMat; scene.background = new THREE.Color(0x000000);
renderer.toneMapping = THREE.NoToneMapping;
// hide everything that is not a pickable unit, render, export PNG, then restore
```

Store a lookup `colorHex -> block` alongside the PNG.

## 6. Highlight a photo or video through the mask (keeps the light)

```html
<canvas id="view"></canvas>
<script type="module">
const gl = view.getContext('webgl2');
// fragment shader:
// uniform sampler2D photo, mask; uniform vec3 pick; uniform vec3 tint;
// void main(){
//   vec3 c = texture(photo, uv).rgb;
//   vec3 id = texture(mask, uv).rgb;
//   float hit = step(distance(id, pick), 0.01);
//   float lum = dot(c, vec3(.299,.587,.114));
//   vec3 tinted = tint * lum * 1.9;                 // keep shading, swap hue
//   out = vec4(mix(c, tinted, hit), 1.0);
// }
// For video: texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, videoEl) each frame
// and use a mask video rendered along the same 3D path.
</script>
```

Hit-testing on the photo: draw the mask PNG to a hidden 2D canvas once,
`getImageData` at the pointer, map the colour to a block.

## 7. Scroll-scrubbed descent

```js
const v = document.querySelector('video');   // encoded with short GOP for smooth seeking
v.pause();
addEventListener('scroll', () => {
  const k = scrollY / (document.body.scrollHeight - innerHeight);
  if (v.duration) v.currentTime = k * v.duration;
}, { passive: true });
```

Chapter marks (`{ top: 0, longStand: 4, block232: 8 }` seconds) let a click play from the
current mark to the target mark and pause, which is the "one continuous shot" fly-down.

## 8. Ticket card

HTML, not an image, so it stays sharp and the data is live: view-from-seat image on the left,
`ZONE · TIER` label, block, row/seat/gate in large numerals, price, a CSS/SVG barcode
(`repeating-linear-gradient`), and an upsell button. Sold-out: disable the button and grey the card.
