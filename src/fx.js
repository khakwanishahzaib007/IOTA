// Visual effects: flames, embers, smoke layer, fire glow lights, extinguisher discharge.
import * as THREE from 'three';
import { W, H, CEIL, idx, cellDef } from './building.js';

function spriteTex(stops, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function puffTex(size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  for (let i = 0; i < 18; i++) {
    const x = size / 2 + (Math.random() - 0.5) * size * 0.4, y = size / 2 + (Math.random() - 0.5) * size * 0.4, r = size * (0.15 + Math.random() * 0.2);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, size, size);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Simple pooled particle system built on Points with per-particle size/colour/alpha via a small shader.
class ParticlePool {
  constructor(scene, max, tex, blending, sizeScale = 1) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.life = new Float32Array(max);
    this.life0 = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.kind = new Uint8Array(max);
    this.n = 0; this.next = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, scale: { value: 600 * sizeScale } },
      vertexShader: `attribute float size; attribute vec4 color; varying vec4 vC; uniform float scale;
        void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*scale/max(0.1,-mv.z); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec4 vC;
        void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(vC.rgb*t.rgb, vC.a*t.a); if(gl_FragColor.a<0.004) discard; }`,
      transparent: true, depthWrite: false, blending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, life, size, grow, r, g, b, a, kind = 0) {
    const i = this.next; this.next = (this.next + 1) % this.max;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3);
    this.col.set([r, g, b, a], i * 4);
    this.life[i] = this.life0[i] = life; this.size[i] = size; this.grow[i] = grow; this.kind[i] = kind;
  }
  update(dt, fn) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.col[i * 4 + 3] = 0; continue; }
      this.life[i] -= dt;
      const t = 1 - this.life[i] / this.life0[i];
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] += this.grow[i] * dt;
      fn(i, t, dt);
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.color.needsUpdate = a.size.needsUpdate = true;
  }
}

export class FireFX {
  constructor(scene, quality) {
    this.scene = scene;
    this.q = quality === 'low' ? 0.5 : 1;
    const flameTex = spriteTex([[0, 'rgba(255,255,230,1)'], [0.25, 'rgba(255,200,90,0.9)'], [0.6, 'rgba(255,90,20,0.35)'], [1, 'rgba(255,40,0,0)']]);
    this.flames = new ParticlePool(scene, Math.round(1400 * this.q), flameTex, THREE.AdditiveBlending);
    this.smokePuffs = new ParticlePool(scene, Math.round(700 * this.q), puffTex(), THREE.NormalBlending);
    this.spray = new ParticlePool(scene, 900, puffTex(64), THREE.NormalBlending);
    // fire glow lights (re-assigned to the biggest nearby fires each frame)
    this.lights = [];
    for (let k = 0; k < 4; k++) {
      const l = new THREE.PointLight('#ff8a2a', 0, 12, 1.5);
      l.position.set(0, 1.2, 0);
      scene.add(l); this.lights.push(l);
    }
    // ceiling smoke layer: a smooth surface hanging from the ceiling whose depth follows the
    // simulated smoke, plus drifting puffs underneath it for texture
    const geo = new THREE.PlaneGeometry(W, H, W, H);
    geo.rotateX(Math.PI / 2);
    geo.translate(W / 2, CEIL, H / 2);
    this.layerCol = new Float32Array((W + 1) * (H + 1) * 4);
    geo.setAttribute('color', new THREE.BufferAttribute(this.layerCol, 4).setUsage(THREE.DynamicDrawUsage));
    geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.layer = new THREE.Mesh(geo, mat);
    this.layer.frustumCulled = false;
    this.layer.renderOrder = 1;
    scene.add(this.layer);
    this.haze = new ParticlePool(scene, Math.round(500 * this.q), puffTex(), THREE.NormalBlending);
    this.emitAcc = new Float32Array(W * H);
    this.baseY = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) this.baseY[idx(x, y)] = cellDef(x, y).flameY || 0.03;
    this.t = 0;
  }

  update(dt, sim, camPos) {
    this.t += dt;
    const I = sim.I;
    // emit flames & smoke
    const lightCands = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = idx(x, y);
      if (I[i] <= 0) continue;
      const v = I[i];
      const dx = x + 0.5 - camPos.x, dz = y + 0.5 - camPos.z;
      const d2 = dx * dx + dz * dz;
      lightCands.push([d2 / (v + 0.1), x, y, v]);
      const lod = d2 > 400 ? 0.35 : 1;
      this.emitAcc[i] += dt * (10 + 60 * v) * this.q * lod;
      while (this.emitAcc[i] >= 1) {
        this.emitAcc[i] -= 1;
        const h = 0.6 + v * 1.8;
        const by = this.baseY[i];
        this.flames.emit(x + 0.15 + Math.random() * 0.7, by + Math.random() * 0.2, y + 0.15 + Math.random() * 0.7,
          (Math.random() - 0.5) * 0.3, 0.9 + Math.random() * h, (Math.random() - 0.5) * 0.3,
          0.45 + Math.random() * 0.4 * (0.5 + v), 0.35 + v * 0.45, -0.3, 1, 0.6 + Math.random() * 0.3, 0.3, 0.9, 0);
        if (Math.random() < 0.06) this.flames.emit(x + Math.random(), by + 0.3, y + Math.random(), (Math.random() - 0.5) * 0.8, 1.8 + Math.random() * 1.5, (Math.random() - 0.5) * 0.8, 1.6, 0.04, 0, 1, 0.55, 0.15, 1, 1); // ember
        if (Math.random() < 0.18 + v * 0.2) this.smokePuffs.emit(x + 0.2 + Math.random() * 0.6, by + 0.9 + v, y + 0.2 + Math.random() * 0.6, (Math.random() - 0.5) * 0.3, 0.8 + Math.random() * 0.6, (Math.random() - 0.5) * 0.3, 3.5, 0.6, 0.5, 0.12, 0.11, 0.1, 0.5, 0);
      }
    }
    this.flames.update(dt, (i, t) => {
      const c = this.flames.col;
      if (this.flames.kind[i] === 1) { c[i * 4 + 3] = 1 - t; return; }
      c[i * 4 + 1] = Math.max(0.15, 0.85 - t * 0.9);
      c[i * 4 + 2] = Math.max(0, 0.35 - t);
      c[i * 4 + 3] = (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85) * 0.85;
      this.flames.vel[i * 3] += (Math.random() - 0.5) * 0.08;
    });
    this.smokePuffs.update(dt, (i, t) => {
      const p = this.smokePuffs.pos;
      if (p[i * 3 + 1] > CEIL - 0.3) { p[i * 3 + 1] = CEIL - 0.3; this.smokePuffs.vel[i * 3 + 1] = 0; this.smokePuffs.vel[i * 3] *= 1.02; }
      this.smokePuffs.col[i * 4 + 3] = (t < 0.1 ? t / 0.1 : 1 - t) * 0.5;
    });
    this.spray.update(dt, (i, t) => {
      const v = this.spray.vel;
      v[i * 3 + 1] -= (this.spray.kind[i] === 1 ? 6 : 0.6) * dt; // water falls, gas/powder drifts
      if (this.spray.pos[i * 3 + 1] < 0.03) { this.spray.pos[i * 3 + 1] = 0.03; v[i * 3] *= 0.6; v[i * 3 + 1] = 0; v[i * 3 + 2] *= 0.6; }
      this.spray.col[i * 4 + 3] = (1 - t) * (this.spray.kind[i] === 1 ? 0.5 : 0.35);
    });
    // glow lights on the nearest large fires
    lightCands.sort((a, b) => a[0] - b[0]);
    this.lights.forEach((l, k) => {
      const c = lightCands[k];
      if (!c) { l.intensity = 0; return; }
      l.position.set(c[1] + 0.5, 1.0 + c[3] * 0.6, c[2] + 0.5);
      l.intensity = (4 + c[3] * 14) * (0.8 + 0.25 * Math.sin(this.t * 17 + k * 3) + 0.15 * Math.sin(this.t * 31 + k));
    });
    // smoke layer surface (vertex = average of the surrounding open cells)
    const sm = sim.smoke, pos = this.layer.geometry.attributes.position.array, col = this.layerCol;
    for (let vy = 0; vy <= H; vy++) for (let vx = 0; vx <= W; vx++) {
      let sum = 0, n = 0;
      for (const [cx, cy] of [[vx - 1, vy - 1], [vx, vy - 1], [vx - 1, vy], [vx, vy]]) {
        if (cx < 0 || cy < 0 || cx >= W || cy >= H) continue;
        const i = idx(cx, cy);
        if (sim.blocked[i] || sim.outdoor[i]) continue;
        sum += sm[i]; n++;
      }
      const v = n ? sum / n : 0, k = vy * (W + 1) + vx;
      pos[k * 3 + 1] = CEIL - 0.02 - v * (CEIL - 0.3);
      const shade = 0.16 - v * 0.08;
      col[k * 4] = shade; col[k * 4 + 1] = shade * 0.97; col[k * 4 + 2] = shade * 0.93;
      col[k * 4 + 3] = v < 0.02 ? 0 : Math.min(0.92, 0.25 + v * 0.9);
    }
    this.layer.geometry.attributes.position.needsUpdate = true;
    this.layer.geometry.attributes.color.needsUpdate = true;
    // billowing puffs under the layer near the viewer
    const cx0 = Math.floor(camPos.x), cz0 = Math.floor(camPos.z);
    for (let k = 0; k < 6 * this.q; k++) {
      const x = cx0 + Math.floor((Math.random() - 0.5) * 24), y = cz0 + Math.floor((Math.random() - 0.5) * 24);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const i = idx(x, y), v = sm[i];
      if (v < 0.12 || sim.blocked[i] || sim.outdoor[i]) continue;
      const bottom = CEIL - v * (CEIL - 0.3);
      this.haze.emit(x + Math.random(), bottom + Math.random() * 0.3, y + Math.random(), (Math.random() - 0.5) * 0.15, (Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.15,
        5 + Math.random() * 4, 1.4 + v, 0.15, 0.2, 0.19, 0.18, 0.55 * Math.min(1, v * 1.5), 0);
    }
    this.haze.update(dt, (i, t) => { this.haze.col[i * 4 + 3] = Math.sin(Math.PI * t) * 0.45; });
  }

  // agent discharge particles from nozzle along dir
  discharge(origin, dir, type, dt) {
    const rate = { water: 160, foam: 150, co2: 200, powder: 220, wetchem: 140 }[type] * dt;
    const col = { water: [0.75, 0.85, 1], foam: [1, 1, 0.97], co2: [0.95, 0.97, 1], powder: [0.92, 0.92, 0.88], wetchem: [0.96, 0.96, 0.9] }[type];
    const speed = { water: 8, foam: 7, co2: 6, powder: 7, wetchem: 4.5 }[type];
    const spread = { water: 0.05, foam: 0.09, co2: 0.2, powder: 0.16, wetchem: 0.12 }[type];
    for (let k = 0; k < rate; k++) {
      const vx = dir.x + (Math.random() - 0.5) * spread * 2, vy = dir.y + (Math.random() - 0.5) * spread * 2, vz = dir.z + (Math.random() - 0.5) * spread * 2;
      const sp = speed * (0.8 + Math.random() * 0.4);
      this.spray.emit(origin.x, origin.y, origin.z, vx * sp, vy * sp, vz * sp, 0.6 + Math.random() * 0.5,
        type === 'water' ? 0.05 : 0.12, type === 'water' ? 0.1 : type === 'co2' || type === 'powder' ? 1.6 : 0.5,
        col[0], col[1], col[2], 1, type === 'water' || type === 'wetchem' ? 1 : 0);
    }
  }
}
