// Builds the 3D scene (walls, floors, furniture, doors, safety equipment, signage)
// from the ASCII building definition.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MAP, W, H, CEIL, CELL, ZONES, FIXTURES, idx, ch, cellDef, zoneAt, wallDir } from './building.js';
import { EXT } from './equipment.js';
import { Models, furniture } from './models.js';

const C = (x) => x + 0.5; // cell centre → world coordinate

export function canvasTex(w, h, draw, { repeat = null, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 8;
  return t;
}

function noise(g, w, h, base, amt, n = 4000, size = 2) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const v = (Math.random() - 0.5) * amt;
    g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    g.fillRect(Math.random() * w, Math.random() * h, size, size);
  }
}

// ---------- signage textures ----------
function runningMan(g, x, y, s, col = '#fff') {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.arc(14, -38, 8, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(8, -26); g.lineTo(-2, 0); g.stroke();             // torso
  g.beginPath(); g.moveTo(-2, 0); g.lineTo(12, 14); g.lineTo(6, 32); g.stroke(); // front leg
  g.beginPath(); g.moveTo(-2, 0); g.lineTo(-14, 12); g.lineTo(-28, 10); g.stroke(); // back leg
  g.beginPath(); g.moveTo(-14, -18); g.lineTo(6, -24); g.lineTo(18, -12); g.stroke(); // arms
  g.restore();
}

function arrow(g, x, y, s, dir) { // dir: 'left'|'right'|'up'|'down'
  g.save(); g.translate(x, y);
  g.rotate({ right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 }[dir] || 0);
  g.fillStyle = '#fff';
  g.beginPath(); g.moveTo(-s, -s * 0.28); g.lineTo(s * 0.1, -s * 0.28); g.lineTo(s * 0.1, -s * 0.7);
  g.lineTo(s, 0); g.lineTo(s * 0.1, s * 0.7); g.lineTo(s * 0.1, s * 0.28); g.lineTo(-s, s * 0.28); g.closePath(); g.fill();
  g.restore();
}

export function exitSignTex(dir) {
  return canvasTex(512, 192, (g, w, h) => {
    g.fillStyle = '#0a8a3a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
    // door
    g.fillStyle = '#fff'; g.fillRect(dir === 'left' ? 330 : 60, 40, 70, 115);
    g.fillStyle = '#0a8a3a'; g.fillRect(dir === 'left' ? 340 : 70, 50, 50, 105);
    runningMan(g, dir === 'left' ? 260 : 180, 112, 1.25);
    if (dir) arrow(g, dir === 'left' ? 90 : 420, 96, 52, dir === 'up' || dir === 'down' ? dir : dir);
    else { g.fillStyle = '#fff'; g.font = 'bold 64px Arial'; g.fillText('EXIT', 300, 120); }
  });
}

// ---------- scene ----------
export class World {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.opts = opts;
    this.doors = [];
    this.doorByCell = new Map();
    this.extinguishers = [];
    this.callPoints = [];
    this.lifts = [];
    this.signs = [];
    this.lightPanels = [];
    this.lightPanelMat = null;
    this.ledMats = [];
    this.chairs = []; // seats NPCs can sit on: { x, z, rot, obj }
    this.build();
  }

  build() {
    const s = this.scene;
    this.mats = {
      wall: new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, (g, w, h) => noise(g, w, h, '#e9e6df', 0.05, 3000), { repeat: [1, 3] }), roughness: 0.92 }),
      wallOut: new THREE.MeshStandardMaterial({ color: '#b9b2a5', roughness: 0.95 }),
      wood: new THREE.MeshStandardMaterial({ map: canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#b08a5e'; g.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(80,50,20,${Math.random() * 0.15})`; g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); g.bezierCurveTo(w / 3, y + 6, w / 2, y - 6, w, y + 3); g.stroke(); } }), roughness: 0.6 }),
      metal: new THREE.MeshStandardMaterial({ color: '#9aa1a8', metalness: 0.6, roughness: 0.35 }),
      darkMetal: new THREE.MeshStandardMaterial({ color: '#2b2f35', metalness: 0.5, roughness: 0.5 }),
      black: new THREE.MeshStandardMaterial({ color: '#141518', roughness: 0.4 }),
      fabric: new THREE.MeshStandardMaterial({ color: '#30343b', roughness: 1 }),
      fabricBlue: new THREE.MeshStandardMaterial({ color: '#4b5d73', roughness: 1 }),
      fabric2: new THREE.MeshStandardMaterial({ color: '#7a4a3a', roughness: 1 }),
      counter: new THREE.MeshStandardMaterial({ color: '#d8d4cc', roughness: 0.3 }),
      cabinet: new THREE.MeshStandardMaterial({ color: '#c9ccd1', metalness: 0.2, roughness: 0.5 }),
      door: new THREE.MeshStandardMaterial({ map: canvasTex(128, 256, (g, w, h) => { g.fillStyle = '#9c7650'; g.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(60,35,15,${Math.random() * 0.12})`; g.fillRect(Math.random() * w, 0, 2, h); } g.fillStyle = 'rgba(200,230,255,.55)'; g.fillRect(48, 40, 32, 70); }), roughness: 0.55 }),
      fireDoor: new THREE.MeshStandardMaterial({ map: canvasTex(128, 256, (g, w, h) => { g.fillStyle = '#c9cfd4'; g.fillRect(0, 0, w, h); g.fillStyle = '#2f6fb0'; g.beginPath(); g.arc(64, 60, 20, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = 'bold 9px Arial'; g.textAlign = 'center'; g.fillText('FIRE DOOR', 64, 57); g.fillText('KEEP SHUT', 64, 68); }), roughness: 0.5 }),
      exitDoor: new THREE.MeshStandardMaterial({ map: canvasTex(128, 256, (g, w, h) => { g.fillStyle = '#dfe3e6'; g.fillRect(0, 0, w, h); g.fillStyle = '#0a8a3a'; g.fillRect(14, 30, 100, 40); g.fillStyle = '#fff'; g.font = 'bold 15px Arial'; g.textAlign = 'center'; g.fillText('FIRE EXIT', 64, 48); g.font = '9px Arial'; g.fillText('KEEP CLEAR', 64, 62); g.fillStyle = '#888'; g.fillRect(8, 128, 112, 10); }), roughness: 0.45 }),
      frame: new THREE.MeshStandardMaterial({ color: '#6a6f75', roughness: 0.4, metalness: 0.4 }),
      red: new THREE.MeshStandardMaterial({ color: '#c1121f', roughness: 0.35 }),
      plant: new THREE.MeshStandardMaterial({ color: '#2f6b35', roughness: 0.9 }),
    };
    this.buildFloor();
    this.buildWalls();
    this.buildCeiling();
    this.buildFurniture();
    this.buildDoors();
    this.buildFixtures();
    this.buildOutdoors();
    this.buildLights();
  }

  // One canvas holds every cell's floor finish, so each room keeps its own material.
  buildFloor() {
    const P = 32;
    const c = document.createElement('canvas');
    c.width = W * P; c.height = H * P;
    const g = c.getContext('2d');
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = ch(x, y), z = zoneAt(x, y), px = x * P, py = y * P;
      let f = z?.floor || 'vinyl';
      if (k === ',') f = 'pave';
      if (k === 'P') f = 'assembly';
      if (k === 'X' || k === 'D' || k === 'o') f = 'vinyl';
      if (k === '#' || k === 'L') f = 'concrete';
      const base = { carpet: '#5d6777', tile: '#d9d6cf', vinyl: '#b7b2a8', concrete: '#8f8f8b', pave: '#7d7c78', assembly: '#2f8a4c' }[f];
      g.fillStyle = base; g.fillRect(px, py, P, P);
      for (let i = 0; i < 40; i++) {
        const v = (Math.random() - 0.5) * (f === 'carpet' ? 0.25 : 0.08);
        g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
        g.fillRect(px + Math.random() * P, py + Math.random() * P, f === 'carpet' ? 1 : 2, f === 'carpet' ? 1 : 2);
      }
      if (f === 'tile') { g.strokeStyle = 'rgba(90,90,90,.35)'; g.lineWidth = 1; g.strokeRect(px + 0.5, py + 0.5, P / 2, P / 2); g.strokeRect(px + P / 2 + 0.5, py + P / 2 + 0.5, P / 2 - 1, P / 2 - 1); }
      if (f === 'carpet') { g.strokeStyle = 'rgba(0,0,0,.05)'; g.strokeRect(px + 0.5, py + 0.5, P - 1, P - 1); }
      if (f === 'pave') { g.strokeStyle = 'rgba(0,0,0,.18)'; g.strokeRect(px + 0.5, py + 0.5, P - 1, P - 1); }
      if (f === 'assembly') { g.strokeStyle = '#fff'; g.lineWidth = 2; if (ch(x, y - 1) !== 'P') { g.beginPath(); g.moveTo(px, py + 2); g.lineTo(px + P, py + 2); g.stroke(); } if (ch(x, y + 1) !== 'P') { g.beginPath(); g.moveTo(px, py + P - 2); g.lineTo(px + P, py + P - 2); g.stroke(); } if (ch(x - 1, y) !== 'P') { g.beginPath(); g.moveTo(px + 2, py); g.lineTo(px + 2, py + P); g.stroke(); } if (ch(x + 1, y) !== 'P') { g.beginPath(); g.moveTo(px + P - 2, py); g.lineTo(px + P - 2, py + P); g.stroke(); } }
    }
    this.floorCtx = g; this.floorP = P;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    this.floorTex = tex;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
    m.rotation.x = -Math.PI / 2; m.position.set(W / 2, 0, H / 2); m.receiveShadow = true;
    this.scene.add(m);
  }

  scorchCell(x, y, amount) {
    const P = this.floorP;
    this.floorCtx.fillStyle = `rgba(20,14,10,${Math.min(0.5, amount * 0.6)})`;
    this.floorCtx.beginPath();
    this.floorCtx.ellipse(x * P + P / 2 + (Math.random() - 0.5) * 6, y * P + P / 2 + (Math.random() - 0.5) * 6, P * (0.4 + Math.random() * 0.2), P * (0.4 + Math.random() * 0.2), Math.random() * 3, 0, 7);
    this.floorCtx.fill();
    this.floorDirty = true;
  }

  buildWalls() {
    const cells = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (ch(x, y) === '#') cells.push([x, y]);
    const geo = new THREE.BoxGeometry(1, CEIL, 1);
    const inst = new THREE.InstancedMesh(geo, this.mats.wall, cells.length);
    const m = new THREE.Matrix4();
    cells.forEach(([x, y], i) => { m.makeTranslation(C(x), CEIL / 2, C(y)); inst.setMatrixAt(i, m); });
    inst.castShadow = true; inst.receiveShadow = true;
    this.scene.add(inst);
    // skirting board for a finished look
    const sk = new THREE.InstancedMesh(new THREE.BoxGeometry(1.02, 0.1, 1.02), new THREE.MeshStandardMaterial({ color: '#5b5a57' }), cells.length);
    cells.forEach(([x, y], i) => { m.makeTranslation(C(x), 0.05, C(y)); sk.setMatrixAt(i, m); });
    this.scene.add(sk);
  }

  buildCeiling() {
    const tex = canvasTex(128, 128, (g, w, h) => { noise(g, w, h, '#f1efe9', 0.06, 900, 1); g.strokeStyle = '#bdbab2'; g.lineWidth = 3; g.strokeRect(0, 0, w, h); }, { repeat: [40, 24] });
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(40, 24), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(23, CEIL, 15);
    this.scene.add(ceil);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(40.2, 0.3, 24.2), new THREE.MeshStandardMaterial({ color: '#6d6a64', roughness: 1 }));
    roof.position.set(23, CEIL + 0.15, 15);
    this.scene.add(roof);
    // recessed light panels
    this.lightPanelMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fffaf0', emissiveIntensity: 1.4 });
    const pg = new THREE.PlaneGeometry(0.6, 0.6);
    const spots = [];
    for (let y = 4; y < 26; y += 3) for (let x = 5; x < 42; x += 3) {
      const d = cellDef(x, y);
      if (!d.solid && !d.outdoor && !d.door) spots.push([x, y]);
      else if (d.solid && !d.wall && !cellDef(x, y + 1).solid) spots.push([x, y + 1]);
    }
    const inst = new THREE.InstancedMesh(pg, this.lightPanelMat, spots.length);
    const m = new THREE.Matrix4().makeRotationX(Math.PI / 2);
    const t = new THREE.Matrix4();
    spots.forEach(([x, y], i) => { t.makeTranslation(C(x), CEIL - 0.01, C(y)); inst.setMatrixAt(i, t.clone().multiply(m)); });
    this.scene.add(inst);
    this.lightSpots = spots;
  }

  box(w, h, d, mat, x, y, z, parent = this.scene, shadow = true) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    b.position.set(x, y, z);
    b.castShadow = shadow; b.receiveShadow = true;
    parent.add(b);
    return b;
  }

  // Place a scanned furniture model (front faces +Z before rotation). Returns null if not loaded.
  placeModel(name, x, z, rot = 0, scale = 1) {
    const m = furniture(name);
    if (!m) return null;
    m.position.set(x, 0, z);
    m.rotation.y = rot;
    if (scale !== 1) m.scale.setScalar(scale);
    this.scene.add(m);
    return m;
  }

  // Chairs around meeting / break-room / reception tables (edge cells only).
  tableChairs(x, y, zone) {
    const cx = C(x), cz = C(y);
    const name = zone === 'meeting' ? 'visitor_chair' : zone === 'kitchen' ? 'dining_chair' : 'office_chair';
    const sides = zone === 'lobby' ? [[0, -1]] : [[0, -1], [0, 1], [-1, 0], [1, 0]];
    for (const [dx, dy] of sides) {
      if (ch(x + dx, y + dy) === 'T') continue;
      if (dx && zone !== 'meeting') continue; // only the long sides elsewhere
      const d = zone === 'meeting' ? 0.78 : 0.68;
      const px = cx + dx * d, pz = cz + dy * d;
      const rot = Math.atan2(-dx, -dy) + (Math.random() - 0.5) * 0.25; // face the table
      const obj = this.placeModel(name, px, pz, rot);
      if (!obj) {
        const g = new THREE.Group();
        this.box(0.46, 0.06, 0.44, this.mats.fabric, 0, 0.46, 0, g);
        this.box(0.44, 0.45, 0.05, this.mats.fabric, 0, 0.72, -0.2, g);
        for (const [lx, lz] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) this.box(0.03, 0.44, 0.03, this.mats.darkMetal, lx, 0.22, lz, g);
        g.position.set(px, 0, pz); g.rotation.y = rot; this.scene.add(g);
        this.chairs.push({ x: px, z: pz, rot, obj: g });
      } else this.chairs.push({ x: px, z: pz, rot, obj });
    }
  }

  buildFurniture() {
    const M = this.mats;
    const screenMat = new THREE.MeshStandardMaterial({ color: '#0d0f12', emissive: '#1d3350', emissiveIntensity: 0.35, roughness: 0.15, metalness: 0.2 });
    const ledTex = canvasTex(64, 256, (g, w, h) => { g.fillStyle = '#121316'; g.fillRect(0, 0, w, h); for (let y = 6; y < h; y += 14) { g.fillStyle = '#2a2c31'; g.fillRect(4, y, w - 8, 10); for (let k = 0; k < 4; k++) { g.fillStyle = Math.random() < 0.7 ? '#36f07a' : '#f0a336'; g.fillRect(8 + k * 6, y + 3, 3, 3); } } });
    const rackMat = new THREE.MeshStandardMaterial({ map: ledTex, emissiveMap: ledTex, emissive: '#ffffff', emissiveIntensity: 0.6, roughness: 0.5 });
    this.ledMats.push(rackMat);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = ch(x, y), cx = C(x), cz = C(y);
      if (k === 'T') {
        const top = this.box(1.0, 0.04, 0.98, M.wood, cx, 0.74, cz);
        const z = zoneAt(x, y);
        if (z?.id === 'office' || z?.id === 'manager') {
          // legs at cluster corners only, a monitor per desk position
          for (const sx of [-1, 1]) {
            if (ch(x + sx, y) === 'T') continue; // legs only at the ends of a desk run
            for (const sz of [-0.42, 0.42]) this.box(0.045, 0.72, 0.045, M.metal, cx + sx * 0.45, 0.36, cz + sz);
          }
          // monitors face the inside of a desk cluster; the person sits on the aisle side
          const inner = ch(x, y + 1) === 'T' ? 1 : ch(x, y - 1) === 'T' ? -1 : 1;
          this.box(0.55, 0.34, 0.03, screenMat, cx, 1.0, cz + inner * 0.25);
          this.box(0.05, 0.2, 0.05, M.darkMetal, cx, 0.83, cz + inner * 0.27);
          this.box(0.42, 0.02, 0.14, M.black, cx, 0.77, cz - inner * 0.08);
          const exec = z.id === 'manager';
          const cxp = cx + (Math.random() - 0.5) * 0.1, czp = cz - inner * 0.62;
          const rot = (inner === 1 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.3;
          let chair = this.placeModel(exec ? 'exec_chair' : 'office_chair', cxp, czp, rot);
          if (!chair) {
            chair = new THREE.Group();
            this.box(0.48, 0.08, 0.46, M.fabric, 0, 0.46, 0, chair);
            this.box(0.46, 0.5, 0.06, M.fabric, 0, 0.75, -0.22, chair);
            this.box(0.05, 0.42, 0.05, M.darkMetal, 0, 0.22, 0, chair);
            chair.position.set(cxp, 0, czp); chair.rotation.y = rot;
            this.scene.add(chair);
          }
          this.chairs.push({ x: cxp, z: czp, rot, obj: chair });
          // drawer pedestal under alternate desks
          if ((x + y) % 2 === 0) this.placeModel('pedestal', cx + 0.28, cz + inner * 0.1, inner === 1 ? 0 : Math.PI, 0.96);
        } else if (z?.id === 'meeting' || z?.id === 'kitchen' || z?.id === 'lobby') {
          this.box(0.08, 0.72, 0.08, M.darkMetal, cx, 0.36, cz);
          this.tableChairs(x, y, z.id);
        } else {
          this.box(0.08, 0.72, 0.08, M.darkMetal, cx, 0.36, cz);
        }
        top.castShadow = true;
      } else if (k === 'S') {
        const zid = zoneAt(x, y)?.id;
        // back against the wall that runs along the row of units
        const vRun = ch(x, y - 1) === 'S' || ch(x, y + 1) === 'S';
        const walls = [[0, -1], [-1, 0], [1, 0], [0, 1]].filter(([dx, dy]) => cellDef(x + dx, y + dy).wall);
        const wd = walls.find(([dx]) => (dx !== 0) === vRun) || walls[0] || [0, -1];
        // fridge (kitchen) and washroom cupboards stay as simple units
        if (zid === 'kitchen' || zid === 'wc' || !this.placeModel('bookcase', cx + wd[0] * 0.3, cz + wd[1] * 0.3, Math.atan2(-wd[0], -wd[1]))) {
          this.box(0.95, 1.85, 0.6, M.cabinet, cx, 0.925, cz);
          for (let s = 0; s < 4; s++) this.box(0.9, 0.02, 0.02, M.darkMetal, cx, 0.3 + s * 0.45, cz + 0.31, this.scene, false);
        }
      } else if (k === 'B') {
        // sofas come in pairs of cells: one two-seater model per pair, back to the wall
        const vert = ch(x, y + 1) === 'B' || ch(x, y - 1) === 'B';
        const first = vert ? ch(x, y - 1) !== 'B' : ch(x - 1, y) !== 'B';
        let face;
        if (vert) { const wd = wallDir(x, y); face = [-(wd[0] || -1), 0]; }
        else face = cellDef(x, y - 1).wall ? [0, 1] : [0, -1];
        const ox = vert ? cx : cx + 0.5, oz = vert ? cz + 0.5 : cz;
        if (first) this.placeModel('sofa', ox, oz, Math.atan2(face[0], face[1]));
        if (!Models.furniture.sofa) {
          const sofaMat = zoneAt(x, y)?.id === 'lobby' ? M.fabric2 : M.fabricBlue;
          this.box(0.98, 0.42, 0.85, sofaMat, cx, 0.21, cz);
          const wd = wallDir(x, y);
          this.box(wd[0] ? 0.2 : 0.98, 0.45, wd[1] ? 0.2 : 0.85, sofaMat, cx + wd[0] * 0.38, 0.62, cz + wd[1] * 0.33);
        }
      } else if (k === 'K' || k === 'V') {
        this.box(0.98, 0.88, 0.7, M.cabinet, cx + 0.12, 0.44, cz);
        this.box(1.0, 0.04, 0.74, k === 'V' ? M.black : M.counter, cx + 0.12, 0.9, cz);
        if (k === 'V') {
          // deep fat fryer + extractor hood
          this.box(0.5, 0.25, 0.45, M.metal, cx + 0.05, 1.04, cz);
          this.box(0.42, 0.02, 0.36, new THREE.MeshStandardMaterial({ color: '#c49a2c', roughness: 0.1 }), cx + 0.05, 1.17, cz);
          this.box(0.9, 0.4, 0.8, M.metal, cx + 0.15, 2.4, cz);
        }
      } else if (k === 'R') {
        const r = this.box(0.7, 2.0, 0.95, rackMat, cx, 1.0, cz);
        r.rotation.y = Math.PI / 2;
      } else if (k === 'L') {
        // lift doors set into the wall
        this.box(0.3, CEIL, 1, M.wall, cx + 0.35, CEIL / 2, cz);
        this.box(0.06, 2.1, 0.98, M.metal, cx - 0.2, 1.05, cz);
        this.lifts.push({ x, y, pos: new THREE.Vector3(cx - 0.4, 1.2, cz) });
      }
    }
    // lift call panel & warning sign
    if (this.lifts.length) {
      const l = this.lifts[0];
      const tex = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#c1121f'; g.fillRect(0, 0, w, 70); g.fillStyle = '#fff'; g.font = 'bold 30px Arial'; g.textAlign = 'center'; g.fillText('IN CASE OF FIRE', w / 2, 46); g.fillStyle = '#111'; g.font = 'bold 34px Arial'; g.fillText('DO NOT USE', w / 2, 130); g.fillText('THE LIFT', w / 2, 172); g.font = '22px Arial'; g.fillText('Use the stairs', w / 2, 222); });
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshStandardMaterial({ map: tex }));
      s.position.set(C(l.x) - 0.47, 1.55, C(l.y) - 1.0); s.rotation.y = -Math.PI / 2;
      this.scene.add(s);
    }
    // low table in front of the reception sofa
    this.placeModel('coffee_table', 36.65, 23.0, Math.PI / 2);
    // plants for the lobby
    for (const [x, y] of [[40, 15], [36, 25], [4, 15], [13, 4]]) {
      this.box(0.4, 0.45, 0.4, M.darkMetal, C(x), 0.22, C(y));
      const p = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), M.plant);
      p.position.set(C(x), 0.85, C(y)); p.castShadow = true;
      this.scene.add(p);
    }
  }

  buildDoors() {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const d = cellDef(x, y);
      if (!d.door) continue;
      const blockLike = (k) => k === '#' || k === 'X' || k === 'L';
      const alongX = blockLike(ch(x - 1, y)) || blockLike(ch(x + 1, y)); // panel spans X, passage is along Z
      const cx = C(x), cz = C(y);
      // lintel above the opening
      this.box(alongX ? 1 : 0.24, CEIL - 2.1, alongX ? 0.24 : 1, this.mats.wall, cx, 2.1 + (CEIL - 2.1) / 2, cz, this.scene, false);
      const fireDoor = d.exit || ch(x, y) === 'D';
      const mat = d.exit ? this.mats.exitDoor : fireDoor ? this.mats.fireDoor : this.mats.door;
      const hinge = new THREE.Group();
      const panel = this.box(0.94, 2.06, 0.05, mat, 0.47, 1.03, 0, hinge);
      this.box(0.04, 0.04, 0.18, this.mats.metal, 0.85, 1.0, 0, hinge);
      // pair exits (double doors) hinge from opposite sides
      let flip = false;
      if (d.exit && ch(x - 1, y) === 'X') flip = true;
      if (alongX) {
        hinge.position.set(flip ? cx + 0.47 : cx - 0.47, 0, cz);
        hinge.rotation.y = flip ? Math.PI : 0;
      } else {
        hinge.position.set(cx, 0, flip ? cz + 0.47 : cz - 0.47);
        hinge.rotation.y = flip ? Math.PI / 2 : -Math.PI / 2;
      }
      // swing away from the interior for exits (outward), otherwise into the room
      const outdoorSide = cellDef(x, y + 1).outdoor ? 1 : cellDef(x, y - 1).outdoor ? -1 : cellDef(x + 1, y).outdoor ? 1 : cellDef(x - 1, y).outdoor ? -1 : 1;
      const door = {
        x, y, i: idx(x, y), exit: !!d.exit, fire: fireDoor, alongX,
        closed: !d.startOpen, hinge, panel,
        baseRot: hinge.rotation.y, swing: (flip ? -1 : 1) * (alongX ? -outdoorSide : outdoorSide) * Math.PI / 2 * 0.95,
        anim: d.startOpen ? 1 : 0,
        pos: new THREE.Vector3(cx, 1.1, cz),
        name: d.exit ? 'Fire exit' : (zoneNameAround(x, y) || 'Door'),
      };
      if (d.exit) {
        this.box(0.86, 0.05, 0.08, this.mats.metal, 0.47, 1.0, 0.06 * outdoorSide * -1, hinge); // push bar
      }
      hinge.rotation.y = door.baseRot + door.swing * door.anim;
      this.scene.add(hinge);
      this.doors.push(door);
      this.doorByCell.set(door.i, door);
      if (d.exit) this.addExitSign(x, y, null, outdoorSide, alongX);
    }
  }

  isClosed(i) { const d = this.doorByCell.get(i); return !!(d && d.closed); }

  addExitSign(x, y, dir, side, alongX) {
    const tex = exitSignTex(dir);
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.23, 0.05), [
      this.mats.frame, this.mats.frame, this.mats.frame, this.mats.frame,
      new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.9 }),
      new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.9 }),
    ]);
    if (alongX) { s.position.set(C(x) + (ch(x + 1, y) === 'X' ? 0.5 : ch(x - 1, y) === 'X' ? -0.5 : 0), 2.4, C(y) - side * 0.62); }
    else { s.position.set(C(x) - side * 0.62, 2.4, C(y)); s.rotation.y = Math.PI / 2; }
    if (ch(x - 1, y) === 'X') return; // one sign per double door
    this.scene.add(s);
    this.signs.push(s);
  }

  // Ceiling-hung directional sign. dirVec = world direction to travel to reach the exit.
  addDirectionalSign(x, y, dx, dz) {
    const g = new THREE.Group();
    // sign faces along the axis perpendicular to travel so the arrow reads left/right
    const alongZ = Math.abs(dz) > Math.abs(dx);
    const mk = (dir) => { const t = exitSignTex(dir); return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.9 }); };
    let front, back;
    if (alongZ) { front = mk('up'); back = mk('up'); }
    else { front = mk(dx > 0 ? 'right' : 'left'); back = mk(dx > 0 ? 'left' : 'right'); }
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.23, 0.04), [this.mats.frame, this.mats.frame, this.mats.frame, this.mats.frame, front, back]);
    g.add(s);
    this.box(0.01, 0.35, 0.01, this.mats.metal, -0.25, 0.29, 0, g, false);
    this.box(0.01, 0.35, 0.01, this.mats.metal, 0.25, 0.29, 0, g, false);
    g.position.set(C(x), CEIL - 0.6, C(y));
    if (alongZ) g.rotation.y = dz > 0 ? Math.PI : 0; // facing the walker; 'up' arrow = straight ahead
    this.scene.add(g);
    this.signs.push(s);
  }

  buildFixtures() {
    const M = this.mats;
    const cpTex = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#d0141f'; g.fillRect(0, 0, w, h); g.fillStyle = '#f4f4f4'; g.fillRect(22, 22, 84, 84); g.fillStyle = '#d0141f'; g.font = 'bold 15px Arial'; g.textAlign = 'center'; g.fillText('FIRE', 64, 50); g.font = 'bold 12px Arial'; g.fillText('PUSH', 64, 72); g.fillText('HERE', 64, 88); });
    const cpMat = new THREE.MeshStandardMaterial({ map: cpTex, roughness: 0.3 });
    for (const [x, y] of FIXTURES.callPoints) {
      const [dx, dy] = wallDir(x, y);
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.06), [M.red, M.red, M.red, M.red, cpMat, cpMat]);
      m.position.set(C(x) + dx * 0.47, 1.4, C(y) + dy * 0.47);
      m.rotation.y = Math.atan2(-dx, -dy);
      this.scene.add(m);
      this.wallSign(x, y, 1.65, 0.24, 0.1, (g, w, h) => { g.fillStyle = '#d0141f'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 40px Arial'; g.textAlign = 'center'; g.fillText('FIRE ALARM', w / 2, 70); }, 512, 104);
      this.callPoints.push({ x, y, mesh: m, pos: m.position.clone(), used: false });
    }
    for (const e of FIXTURES.extinguishers) {
      const def = EXT[e.type];
      const [dx, dy] = wallDir(e.x, e.y);
      const g = makeExtinguisherMesh(def);
      g.position.set(C(e.x) + dx * 0.36, 0.3, C(e.y) + dy * 0.36);
      this.scene.add(g);
      // identification sign above
      this.wallSign(e.x, e.y, 1.3, 0.22, 0.3, (c, w, h) => {
        c.fillStyle = '#c1121f'; c.fillRect(0, 0, w, h);
        c.fillStyle = def.band; c.fillRect(0, h * 0.62, w, h * 0.38);
        c.fillStyle = '#fff'; c.font = 'bold 30px Arial'; c.textAlign = 'center'; c.fillText('FIRE EXTINGUISHER', w / 2, 60);
        c.fillStyle = e.type === 'foam' || e.type === 'wetchem' ? '#111' : '#fff'; c.font = 'bold 44px Arial'; c.fillText(def.name.toUpperCase(), w / 2, h * 0.88);
      }, 256 * 2, 256 * 1.3);
      this.extinguishers.push({ ...e, mesh: g, pos: new THREE.Vector3(g.position.x, 0.6, g.position.z), taken: false, def });
    }
    // evacuation plans
    for (const [x, y] of FIXTURES.plans) {
      const [dx, dy] = wallDir(x, y);
      const tex = new THREE.CanvasTexture(drawPlan(null, 512, 360, { you: [x, y] }));
      tex.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.6), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
      m.position.set(C(x) + dx * 0.48, 1.5, C(y) + dy * 0.48);
      m.rotation.y = Math.atan2(-dx, -dy);
      this.scene.add(m);
    }
  }

  wallSign(x, y, height, w, h, draw, cw = 512, chh = 256) {
    const [dx, dy] = wallDir(x, y);
    const tex = canvasTex(cw, chh, draw);
    // keep the texture's aspect ratio: width follows from the requested height
    const m = new THREE.Mesh(new THREE.PlaneGeometry(h * (cw / chh), h), new THREE.MeshStandardMaterial({ map: tex }));
    m.position.set(C(x) + dx * 0.49, height, C(y) + dy * 0.49);
    m.rotation.y = Math.atan2(-dx, -dy);
    this.scene.add(m);
    return m;
  }

  buildOutdoors() {
    const grassTex = canvasTex(256, 256, (g, w, h) => noise(g, w, h, '#4d6b3a', 0.18, 6000, 2), { repeat: [60, 60] });
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }));
    grass.rotation.x = -Math.PI / 2; grass.position.set(W / 2, -0.02, H / 2); grass.receiveShadow = true;
    this.scene.add(grass);
    // assembly point sign
    const [ax, ay] = FIXTURES.assemblyLabel;
    this.box(0.08, 2.2, 0.08, this.mats.metal, C(ax), 1.1, C(ay) - 0.6);
    const tex = canvasTex(512, 384, (g, w, h) => {
      g.fillStyle = '#0a8a3a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 10; g.strokeRect(12, 12, w - 24, h - 24);
      g.fillStyle = '#fff'; g.font = 'bold 54px Arial'; g.textAlign = 'center'; g.fillText('FIRE', w / 2, 90); g.fillText('ASSEMBLY POINT', w / 2, 150);
      for (const [px, py] of [[150, 270], [256, 260], [362, 270]]) { g.beginPath(); g.arc(px, py - 40, 16, 0, 7); g.fill(); g.fillRect(px - 16, py - 20, 32, 60); }
      g.strokeStyle = '#fff'; g.lineWidth = 6;
      for (let a = 0; a < 4; a++) { g.save(); g.translate(256, 250); g.rotate(a * Math.PI / 2); g.beginPath(); g.moveTo(0, -105); g.lineTo(0, -80); g.stroke(); g.restore(); }
    });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.9, 0.04), [this.mats.frame, this.mats.frame, this.mats.frame, this.mats.frame, new THREE.MeshStandardMaterial({ map: tex }), new THREE.MeshStandardMaterial({ map: tex })]);
    sign.position.set(C(ax), 2.4, C(ay) - 0.6);
    this.scene.add(sign);
    this.assemblySign = sign;
    // a few trees and a car park line for context
    const trunk = new THREE.MeshStandardMaterial({ color: '#5a4030' });
    const leaves = new THREE.MeshStandardMaterial({ color: '#3d6b32', roughness: 1 });
    for (const [x, z] of [[-6, -4], [16, -6], [28, -5], [50, 4], [51, 18], [-5, 20], [20, 34], [44, 35], [-8, 32], [36, -7]]) {
      this.box(0.3, 2.2, 0.3, trunk, x, 1.1, z);
      const l = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6, 1), leaves);
      l.position.set(x, 3.2, z); l.castShadow = true; this.scene.add(l);
    }
  }

  buildLights() {
    const s = this.scene;
    this.hemi = new THREE.HemisphereLight('#f4f1ea', '#8a8378', 1.2);
    s.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff6e8', 1.4);
    this.sun.position.set(W / 2 + 8, 30, H / 2 + 6);
    this.sun.target.position.set(W / 2, 0, H / 2);
    this.sun.castShadow = !!this.opts.shadows;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -30, right: 30, top: 22, bottom: -22, near: 1, far: 60 });
    this.sun.shadow.bias = -0.0008;
    s.add(this.sun, this.sun.target);
  }

  setNight(night) {
    this.night = night;
    this.hemi.intensity = night ? 0.09 : 1.2;
    this.sun.intensity = night ? 0.05 : 1.4;
    this.lightPanelMat.emissiveIntensity = night ? 0.0 : 1.4;
    this.lightPanelMat.color.set(night ? '#333' : '#fff');
    if (night && !this.emergency) {
      // battery-backed emergency luminaires near exits and stairs
      this.emergency = [];
      for (const [x, y] of [[8, 12], [20, 13], [32, 9], [38, 22], [15, 19], [30, 19], [33, 12], [4, 12]]) {
        const l = new THREE.PointLight('#e8f2ff', 2.2, 9, 1.6);
        l.position.set(C(x), CEIL - 0.3, C(y));
        this.scene.add(l); this.emergency.push(l);
      }
    }
    if (this.emergency) for (const l of this.emergency) l.visible = night;
  }
}

function zoneNameAround(x, y) {
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    const z = zoneAt(x + dx, y + dy);
    if (z && z.id !== 'corridor') return z.name + ' door';
  }
  return null;
}

export function makeExtinguisherMesh(def) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.5, 20), new THREE.MeshStandardMaterial({ color: def.body, roughness: 0.25, metalness: 0.1 }));
  body.position.y = 0;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.087, 0.087, 0.09, 20), new THREE.MeshStandardMaterial({ color: def.band, roughness: 0.4 }));
  band.position.y = 0.12;
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.08, 12), new THREE.MeshStandardMaterial({ color: '#222', metalness: 0.7, roughness: 0.3 }));
  head.position.y = 0.29;
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.03), new THREE.MeshStandardMaterial({ color: '#333', metalness: 0.7 }));
  handle.position.set(0.03, 0.35, 0);
  const hose = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 8), new THREE.MeshStandardMaterial({ color: '#111' }));
  hose.position.set(-0.1, 0.12, 0); hose.rotation.z = 0.1;
  const horn = new THREE.Mesh(new THREE.CylinderGeometry(def.name === 'CO₂' ? 0.04 : 0.015, 0.012, 0.12, 10), new THREE.MeshStandardMaterial({ color: '#111' }));
  horn.position.set(-0.11, -0.12, 0);
  const pin = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.004, 6, 12), new THREE.MeshStandardMaterial({ color: '#ddd', metalness: 0.9 }));
  pin.position.set(0.05, 0.31, 0.03);
  g.add(body, band, head, handle, hose, horn, pin);
  g.userData.pin = pin;
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// Evacuation floor plan (used on wall posters and the in-game map).
export function drawPlan(canvas, w, h, opts = {}) {
  const c = canvas || document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const x0 = 3, y0 = 0, x1 = 43, y1 = 27;
  const s = Math.min((w - 20) / (x1 - x0), (h - 46) / (y1 - y0));
  const ox = (w - (x1 - x0) * s) / 2, oy = 36;
  const P = (x, y) => [ox + (x - x0) * s, oy + (y - y0) * s];
  g.fillStyle = '#fbfbf8'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#0a8a3a'; g.fillRect(0, 0, w, 28);
  g.fillStyle = '#fff'; g.font = `bold ${Math.round(w / 34)}px Arial`; g.textAlign = 'left'; g.fillText('FIRE EVACUATION PLAN — LEVEL 1', 10, 20);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const k = ch(x, y); const [px, py] = P(x, y);
    let col = null;
    if (k === '#') col = '#2b2b2b';
    else if (k === 'P') col = '#2f8a4c';
    else if (k === 'X') col = '#0a8a3a';
    else if (k === 'L') col = '#999';
    else if ('TSBKVR'.includes(k)) col = '#d8d2c6';
    else if (k === 'D' || k === 'o') col = '#c79a5a';
    else if (k === ',') col = '#eef0ea';
    if (opts.heat && opts.heat[idx(x, y)] > 0) col = `rgba(230,${120 - opts.heat[idx(x, y)] * 100 | 0},20,1)`;
    if (col) { g.fillStyle = col; g.fillRect(px, py, s + 0.5, s + 0.5); }
  }
  g.font = `${Math.max(9, Math.round(s * 0.62))}px Arial`; g.fillStyle = '#333'; g.textAlign = 'center';
  for (const z of ZONES) { const [a, b, cc, d] = z.r; const [px, py] = P((a + cc + 1) / 2, (b + d + 1) / 2); g.fillText(z.name.replace(' & break room', ''), px, py); }
  const dot = (x, y, col, r) => { const [px, py] = P(x + 0.5, y + 0.5); g.fillStyle = col; g.beginPath(); g.arc(px, py, r, 0, 7); g.fill(); };
  for (const [x, y] of FIXTURES.callPoints) dot(x, y, '#d0141f', s * 0.32);
  for (const e of FIXTURES.extinguishers) { const [px, py] = P(e.x + 0.2, e.y + 0.2); g.fillStyle = EXT[e.type].body; g.fillRect(px, py, s * 0.6, s * 0.6); g.fillStyle = EXT[e.type].band; g.fillRect(px, py + s * 0.35, s * 0.6, s * 0.25); }
  g.fillStyle = '#fff'; g.font = `bold ${Math.max(8, Math.round(s * 0.5))}px Arial`;
  const [ax, ay] = P(8.5, 1); g.fillText('ASSEMBLY', ax, ay + 3);
  if (opts.you) {
    const [px, py] = P(opts.you[0] + 0.5, opts.you[1] + 0.5);
    g.fillStyle = '#1d4ed8'; g.beginPath(); g.arc(px, py, s * 0.55, 0, 7); g.fill();
    if (opts.yaw !== undefined) { g.strokeStyle = '#1d4ed8'; g.lineWidth = 3; g.beginPath(); g.moveTo(px, py); g.lineTo(px - Math.sin(opts.yaw) * s * 1.6, py - Math.cos(opts.yaw) * s * 1.6); g.stroke(); }
    g.fillStyle = '#1d4ed8'; g.font = `bold ${Math.max(9, Math.round(s * 0.6))}px Arial`; g.fillText('YOU ARE HERE', px, py - s * 0.9);
  }
  // legend
  g.textAlign = 'left'; g.font = `${Math.max(9, Math.round(w / 52))}px Arial`;
  const ly = h - 6; let lx = 10;
  const leg = (col, txt) => { g.fillStyle = col; g.fillRect(lx, ly - 9, 10, 10); g.fillStyle = '#222'; g.fillText(txt, lx + 14, ly); lx += g.measureText(txt).width + 30; };
  leg('#0a8a3a', 'Fire exit'); leg('#d0141f', 'Alarm call point'); leg('#c1121f', 'Extinguisher'); leg('#2f8a4c', 'Assembly point');
  return c;
}
