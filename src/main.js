// FireReady — game loop, interactions and assessment wiring.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { W, H, CEIL, idx, ch, cellDef, zoneAt, FIXTURES, validateMap } from './building.js';
import { World, makeExtinguisherMesh, drawPlan } from './world.js';
import { FireSim } from './fire.js';
import { FireFX } from './fx.js';
import { EXT, hazardFor } from './equipment.js';
import { Player } from './player.js';
import { NPC, makeWarden, distanceField, downhill, walkable } from './agents.js';
import { loadModels, furniture, Models } from './models.js';
import { Audio } from './audio.js';
import { SCENARIOS } from './scenarios.js';
import { Assessment, fmt } from './scoring.js';
import { $, esc, settings, show, renderCards, renderLearn, renderSettings, renderRecords, renderReport, renderCert, addRecord } from './ui.js';

const mapErrs = validateMap();
if (mapErrs.length) console.error('Building map errors:', mapErrs);

// ---------- renderer ----------
const canvas = $('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 220);
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const audio = new Audio();
const v3 = new THREE.Vector3();

// ---------- game state ----------
const G = {
  state: 'menu', scenario: SCENARIOS[0], mode: 'guided', trainee: { name: '', empId: '', dept: '' },
  scene: null, world: null, sim: null, fx: null, player: null, npcs: [], A: null,
  t: 0, acc: 0, fieldT: 0, field: null, alarm: false, held: null, spraying: false, mouseDown: false,
  lastYaw: 0, checkedDoors: new Set(), lastDoor: null, outTime: null, extTimer: 0, toastQ: [],
  wasIndoor: true, torch: null, hudT: 0, scorch: null, scorchT: 0, mapOpen: false, ended: false,
};
window.__fireready = G; // exposed for automated tests

function buildScene(sc, forMenu = false) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(sc.night ? '#05070b' : '#a9c4dc');
  scene.environment = envTex;
  scene.environmentIntensity = sc.night ? 0.04 : 0.35;
  scene.fog = new THREE.FogExp2(sc.night ? '#05070b' : '#a9c4dc', 0.004);
  const world = new World(scene, { shadows: settings.quality === 'high' && !forMenu });
  if (sc.night) world.setNight(true);
  for (const [k, v] of Object.entries(sc.doors || {})) {
    const [x, y] = k.split(',').map(Number);
    const d = world.doorByCell.get(idx(x, y));
    if (d) { d.closed = v === 'closed'; d.anim = d.closed ? 0 : 1; d.hinge.rotation.y = d.baseRot + d.swing * d.anim; }
  }
  const sim = new FireSim(sc.fire, (i) => world.isClosed(i));
  for (const f of sc.ignite) sim.ignite(f.x, f.y, f.I, 1.8);
  if (sc.preSmoke) { const [x0, y0, x1, y1] = sc.preSmoke.r; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) sim.smoke[idx(x, y)] = sc.preSmoke.v; }
  const fx = new FireFX(scene, settings.quality);
  // directional exit signs follow the real routes to the assembly point
  const assembly = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (ch(x, y) === 'P') assembly.push([x, y]);
  const base = distanceField(assembly, null);
  for (const [x, y] of FIXTURES.exitSigns) {
    const n = downhill(base, x, y);
    if (n) world.addDirectionalSign(x, y, n[0] - x, n[1] - y);
  }
  // the fire warden waits beside the assembly point, facing the people gathering there
  const warden = makeWarden(scene, 8.5, 2.5, Math.PI);
  if (sc.prop?.kind === 'bin') {
    const real = furniture('bin');
    if (real) {
      real.scale.setScalar(0.42 / real.userData.size.y);
      real.position.set(sc.prop.x + 0.5, 0, sc.prop.y + 0.5); scene.add(real);
    } else {
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.42, 16, 1, true), new THREE.MeshStandardMaterial({ color: '#555b60', metalness: 0.6, roughness: 0.4, side: THREE.DoubleSide }));
    bin.position.set(sc.prop.x + 0.5, 0.21, sc.prop.y + 0.5); scene.add(bin);
    }
  }
  return { scene, world, sim, fx, assembly, warden };
}

// ---------- menu backdrop: orbiting view of the building ----------
let menuScene = null;
function setupMenuScene(sc) {
  menuScene = buildScene(sc, true);
  menuScene.scene.fog.density = 0.002;
  // cut-away look: hide the roof & ceiling so we can see inside
  menuScene.scene.traverse((o) => { if (o.isMesh && o.position.y >= CEIL - 0.02 && o.geometry?.parameters?.width >= 40) o.visible = false; });
  menuScene.t = 0;
  menuScene.sc = sc;
  // colleagues at work in the backdrop
  menuScene.npcs = Models.ready ? sc.npcs.map((d, k) => new NPC(menuScene.scene, d, k, menuScene.world)) : [];
  camera.removeFromParent();
}

// ---------- start / end ----------
function startScenario() {
  const sc = G.scenario;
  camera.clearViewOffset(); resize();
  if (G.scene) disposeScene(G.scene);
  const b = buildScene(sc);
  Object.assign(G, b, { npcs: [], t: 0, acc: 0, fieldT: 0, alarm: false, held: null, spraying: false, ended: false, lastDoor: null, outTime: null, checkedDoors: new Set(), toastQ: [], wasIndoor: true, mapOpen: false, hintTarget: null });
  G.player = new Player(camera, G.world);
  G.player.sens = settings.sens;
  G.player.place(sc.start.x, sc.start.y, sc.start.yaw);
  G.lastYaw = G.player.yaw;
  G.scene.add(camera);
  camera.children.slice().forEach((c) => camera.remove(c));
  G.torch = new THREE.SpotLight('#fff4dd', sc.night ? 14 : 0, 18, 0.42, 0.5, 1.4);
  G.torch.position.set(0.15, -0.1, 0); G.torch.target.position.set(0, 0, -1);
  camera.add(G.torch, G.torch.target);
  G.torch.visible = !!sc.night;
  G.npcs = sc.npcs.map((d, k) => new NPC(G.scene, d, k, G.world));
  G.A = new Assessment(sc, settings);
  G.scorch = new Float32Array(W * H);
  if (sc.bag) {
    const bag = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.12), new THREE.MeshStandardMaterial({ color: '#23262b', roughness: 0.8 }));
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.015, 6, 12, Math.PI), m.material); h.position.y = 0.15;
    bag.add(m, h); bag.position.set(sc.bag.x + 0.5, 0.91, sc.bag.y + 0.5); bag.rotation.y = 0.5;
    G.scene.add(bag); G.bag = bag;
  } else G.bag = null;
  G.field = computeField();
  audio.init(); audio.resume(); audio.setVolume(settings.vol); audio.alarm(false);
  $('#hScen').textContent = sc.title;
  $('#alarmBadge').style.display = 'none';
  $('#toasts').innerHTML = '';
  $('#hint').style.display = 'none';
  renderObjectives();
  updateHeldHud();
  show(null);
  $('#hud').classList.add('on');
  G.state = 'play';
  lockPointer();
  toast('info', sc.type === 'fight' ? 'You notice smoke and flames. Decide what to do.' : 'You smell smoke. Something is very wrong.');
}

function endScenario(outcome) {
  if (G.ended) return;
  G.ended = true; G.state = 'report';
  audio.alarm(false); audio.spray(false); audio.fireLevel(0);
  document.exitPointerLock?.();
  $('#hud').classList.remove('on'); $('#clickToPlay').style.display = 'none'; $('#mapov').style.display = 'none';
  ['#vign', '#flash', '#smokeov'].forEach((s) => ($(s).style.opacity = 0));
  const res = G.A.finish(G.t, outcome, { npcs: G.npcs, health: G.player.health });
  res.mode = G.mode;
  addRecord({ date: new Date().toISOString(), name: G.trainee.name, empId: G.trainee.empId, dept: G.trainee.dept, company: settings.company, scenario: res.scenario, title: res.title, mode: G.mode, outcome, time: G.t, score: res.score, passed: res.passed, criticals: res.criticals });
  G.lastResult = res;
  renderReport(res, G.trainee, {
    onRetry: () => openBrief(), onMenu: () => goMenu(),
    onCert: () => renderCert(res, G.trainee, () => show('report')),
  });
}

function goMenu() {
  G.state = 'menu';
  camera.removeFromParent();
  if (G.scene) { disposeScene(G.scene); G.scene = null; }
  setupMenuScene(G.scenario);
  show('home');
}

function disposeScene(scene) {
  scene.traverse((o) => {
    if (o.userData.shared) return; // loaded models are reused by every scene
    if (o.geometry) o.geometry.dispose();
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of ms) { for (const k of ['map', 'emissiveMap']) m[k]?.dispose?.(); m.dispose(); }
  });
}

// ---------- pointer lock & input ----------
let lockFailed = false, lockWorked = false;
function lockPointer() {
  if (lockFailed) { $('#clickToPlay').style.display = 'none'; return; }
  const fail = () => {
    // after Esc, browsers refuse a new lock for about a second: ask for another click instead
    if (lockWorked) { setTimeout(() => { if (G.state === 'play' && document.pointerLockElement !== canvas) pause(); }, 50); return; }
    lockFailed = true;
    toast('info', 'Mouse capture is not available here: drag with the mouse to look around, hold the right button or Space to discharge.', 8000);
  };
  try {
    const p = canvas.requestPointerLock?.();
    if (p && p.catch) p.catch(fail);
  } catch { fail(); }
}
document.addEventListener('pointerlockchange', () => {
  if (G.state !== 'play' && G.state !== 'paused') return;
  if (document.pointerLockElement === canvas) { lockWorked = true; G.state = 'play'; $('#clickToPlay').style.display = 'none'; audio.resume(); }
  else if (G.state === 'play' && !G.ended && !lockFailed) pause();
});
document.addEventListener('pointerlockerror', () => { if (!lockWorked) lockFailed = true; });
function pause() { G.state = 'paused'; G.mouseDown = false; G.player?.keys.clear(); $('#clickToPlay').style.display = 'grid'; $('#pauseText').textContent = `${G.scenario.title} · ${fmt(G.t)} elapsed. The fire is frozen while paused.`; audio.spray(false); audio.suspend(); }
function resume() { $('#clickToPlay').style.display = 'none'; G.state = 'play'; audio.resume(); lockPointer(); }
$('#resumeBtn').onclick = resume;
$('#endBtn').onclick = () => { $('#clickToPlay').style.display = 'none'; G.A.add(G.t, 'info', 'Ended the exercise early'); endScenario('abandoned'); };
$('#planBtn').onclick = () => toggleMap(true);
$('#mapov').onclick = () => toggleMap(false);

let drag = null;
canvas.addEventListener('mousedown', (e) => {
  if (G.state !== 'play') return;
  if (document.pointerLockElement === canvas) { if (e.button === 0) G.mouseDown = true; }
  else if (lockFailed) { drag = { x: e.clientX, y: e.clientY }; if (e.button === 2) G.mouseDown = true; }
  else lockPointer();
});
addEventListener('mouseup', (e) => { if (e.button === 0 || e.button === 2) G.mouseDown = false; drag = null; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => {
  if (G.state !== 'play' || !G.player) return;
  if (document.pointerLockElement === canvas) G.player.look(e.movementX, e.movementY);
  else if (drag) { G.player.look(e.clientX - drag.x, e.clientY - drag.y); drag = { x: e.clientX, y: e.clientY }; }
});
addEventListener('keydown', (e) => {
  if (G.state === 'paused' && e.code === 'Escape') { resume(); return; }
  if (G.state !== 'play' || !G.player) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  G.player.keys.add(e.code);
  if (e.repeat) return;
  switch (e.code) {
    case 'KeyE': interact(); break;
    case 'KeyQ': feelDoor(); break;
    case 'KeyC': case 'ControlLeft': G.player.crouch = !G.player.crouch; break;
    case 'KeyR': pullPin(); break;
    case 'KeyG': dropHeld(); break;
    case 'KeyF': G.torch.visible = !G.torch.visible; G.torch.intensity = 14; break;
    case 'KeyM': toggleMap(); break;
    case 'KeyP': callEmergency(); break;
    case 'Space': G.mouseDown = true; break;
    case 'Escape': if (lockFailed) pause(); break;
  }
});
addEventListener('keyup', (e) => { G.player?.keys.delete(e.code); if (e.code === 'Space') G.mouseDown = false; });
addEventListener('blur', () => { G.player?.keys.clear(); G.mouseDown = false; });

function toggleMap(force) {
  G.mapOpen = force ?? !G.mapOpen;
  $('#mapov').style.display = G.mapOpen ? 'grid' : 'none';
  if (G.mapOpen && G.player) drawPlan($('#mapCanvas'), 900, 640, { you: [G.player.cx, G.player.cy], yaw: G.player.yaw });
}

// ---------- toasts / log ----------
function toast(kind, text, ms = 4200) {
  const el = document.createElement('div');
  el.className = 'toast ' + kind; el.textContent = text;
  const box = $('#toasts'); box.prepend(el);
  while (box.children.length > 5) box.lastChild.remove();
  setTimeout(() => el.remove(), ms);
}
function record(kind, text, pts = 0, key = null, show = true) {
  const added = G.A.add(G.t, kind, text, pts, key);
  if (added && show) toast(kind, kind === 'mistake' && pts ? `${text} (−${pts})` : text, kind === 'critical' ? 7000 : 4200);
  return added;
}

// ---------- interactions ----------
function interactables() {
  const list = [];
  const w = G.world;
  for (const c of w.callPoints) list.push({ pos: c.pos, r: 1.9, label: G.alarm ? 'Alarm already sounding' : 'Raise the alarm — push the call point', act: () => raiseAlarm(c) });
  for (const e of w.extinguishers) if (!e.taken) list.push({ pos: e.pos, r: 1.9, label: `${G.held ? 'Swap for' : 'Pick up'} ${e.def.label} extinguisher`, act: () => takeExt(e) });
  for (const d of w.doors) list.push({ pos: d.pos, r: 1.8, door: d, label: d.closed ? `Open ${d.name.toLowerCase()}` : `Close ${d.name.toLowerCase()}`, act: () => toggleDoor(d) });
  for (const l of w.lifts) list.push({ pos: l.pos, r: 1.8, label: 'Call the lift', act: () => useLift() });
  for (const n of G.npcs) if (n.state === 'working' || n.state === 'reacting' || n.state === 'trapped') list.push({ pos: n.pos, r: 2.4, label: `Warn ${n.name}: “Fire! Get out now!”`, act: () => warnNpc(n) });
  if (G.bag && G.bag.visible) list.push({ pos: G.bag.position, r: 1.8, label: 'Pick up your laptop bag', act: () => takeBag() });
  return list;
}
function target() {
  const cam = camera.position, f = G.player.forward();
  let best = null, bestScore = Infinity;
  for (const it of interactables()) {
    v3.copy(it.pos).sub(cam);
    const d = v3.length();
    if (d > it.r) continue;
    const ang = v3.normalize().angleTo(f);
    const tol = Math.atan2(0.45, d) + 0.08;
    if (ang < tol && ang * d < bestScore) { best = it; bestScore = ang * d; }
  }
  return best;
}
function interact() { const t = target(); if (t) t.act(); }

function raiseAlarm(cp) {
  if (G.alarm) return;
  G.alarm = true; G.A.m.alarmTime = G.t; cp.used = true;
  audio.click(); audio.alarm(true);
  $('#alarmBadge').style.display = 'block';
  const z = zoneAt(cp.x, cp.y);
  record('good', `Raised the alarm at the ${z ? z.name.toLowerCase() : ''} call point`);
  for (const n of G.npcs) if (n.aware) n.startEvacuating(1.5 + Math.random() * 6);
}
function warnNpc(n) {
  if (n.alertedByPlayer) return;
  n.alertedByPlayer = true; G.A.m.npcAlerted++;
  if (!n.aware) { G.A.m.unawareAlerted++; record('good', `Warned ${n.name}, who could not hear the alarm`); }
  else record('good', `Warned ${n.name} to evacuate`);
  n.state = n.state === 'trapped' ? 'evacuating' : n.state; n.startEvacuating(0.6);
}
function useLift() {
  G.A.m.lift = true;
  record('mistake', 'Tried to use the lift during a fire — lifts can fail or open onto the fire floor', 15, 'lift');
  toast('info', 'Lift is in fire-service mode. Use the stairs.');
}
function takeBag() {
  G.bag.visible = false; G.A.m.bag = true;
  record('mistake', 'Stopped to collect belongings', 5, 'bag');
}

function farSide(d) {
  const p = G.player.pos;
  if (d.alongX) return p.z < d.y + 0.5 ? [d.x, d.y + 1] : [d.x, d.y - 1];
  return p.x < d.x + 0.5 ? [d.x + 1, d.y] : [d.x - 1, d.y];
}
function doorHeat(d) {
  const [fx, fy] = farSide(d);
  return { heat: G.sim.maxHeatNear(fx, fy, 1), smoke: G.sim.smoke[idx(fx, fy)], far: [fx, fy] };
}
function feelDoor() {
  const t = target();
  if (!t || !t.door) { toast('info', 'Look at a door and press Q to feel it with the back of your hand.'); return; }
  const d = t.door;
  if (!d.closed) { toast('info', 'The door is open. Close it (E) to slow the fire and smoke.'); return; }
  const { heat, smoke } = doorHeat(d);
  G.checkedDoors.add(d.i); G.A.m.doorChecks++;
  record('good', 'Checked a door for heat before opening it', 0, 'check-door', false);
  if (heat > 0.15 || smoke > 0.85) toast('critical', 'The door is HOT. Do not open it — fire is on the other side. Use another route.', 5000);
  else if (heat > 0.02 || smoke > 0.45) toast('mistake', 'The door is warm and smoke is seeping round it. Be ready to close it again.');
  else toast('good', 'The door is cool to the touch.');
}
function toggleDoor(d) {
  // never close a door on yourself or a colleague standing in the doorway
  if (!d.closed) {
    if (G.player.cx === d.x && G.player.cy === d.y) { toast('info', 'Step through the doorway first.'); return; }
    if (G.npcs.some((n) => n.cx === d.x && n.cy === d.y && n.state !== 'casualty')) { toast('info', 'Someone is in the doorway.'); return; }
    d.closed = true; audio.thud();
    if (G.lastDoor && G.lastDoor.i === d.i && G.t - G.lastDoor.t < 12 && (G.sim.burning > 0 || G.sim.smoke[d.i] > 0.1)) {
      if (record('good', `Closed the ${d.name.toLowerCase()} behind you`, 0, 'close-' + d.i)) G.A.m.doorsClosedBehind++;
    }
    return;
  }
  const { heat, smoke, far } = doorHeat(d);
  d.closed = false; audio.thud();
  if (heat > 0.15 || smoke > 0.85) {
    const checked = G.checkedDoors.has(d.i);
    G.A.m.hotDoorsOpened++;
    record('mistake', checked ? 'Opened a door after finding it hot' : 'Opened a hot door without checking it first', 10, 'hotdoor-' + d.i);
    G.sim.flare(far[0], far[1], 1);
    G.sim.ignite(d.x, d.y, 0.7);
    G.sim.smoke[idx(G.player.cx, G.player.cy)] = 1;
    hurt(18, 'heat'); audio.whoosh();
  } else if (G.checkedDoors.has(d.i)) record('good', 'Checked the door was cool before opening it', 0, 'cooldoor');
}

function takeExt(e) {
  if (G.held) dropHeld(true);
  e.taken = true; e.mesh.visible = false;
  const m = makeExtinguisherMesh(e.def);
  m.scale.setScalar(1.15);
  m.position.set(0.3, -0.42, -0.55); m.rotation.set(0.15, 0.4, 0.05);
  camera.add(m);
  G.held = { ext: e, type: e.type, def: e.def, left: e.def.duration, pin: false, model: m };
  audio.click();
  toast('info', `${e.def.label}: ${e.def.note}`, 6000);
  updateHeldHud();
}
function dropHeld(silent) {
  if (!G.held) return;
  const h = G.held;
  camera.remove(h.model);
  if (h.left > 0.5 * h.def.duration && !h.pin) { h.ext.taken = false; h.ext.mesh.visible = true; } // returned unused
  else { // leave it on the floor where you are
    const m = makeExtinguisherMesh(h.def); m.position.set(G.player.pos.x, 0.25, G.player.pos.z); m.rotation.z = 1.4; G.scene.add(m);
  }
  G.held = null; audio.spray(false);
  if (!silent) toast('info', 'Put the extinguisher down.');
  updateHeldHud();
}
function pullPin() {
  if (!G.held) { toast('info', 'You are not holding an extinguisher.'); return; }
  if (G.held.pin) return;
  G.held.pin = true; G.held.model.userData.pin.visible = false; audio.click();
  record('good', 'P — pulled the safety pin', 0, 'pin', false);
  toast('good', 'Pin pulled. Aim at the base of the fire and squeeze.');
  updateHeldHud();
}
function callEmergency() {
  if (G.A.m.called != null) { toast('info', 'You have already called the emergency services.'); return; }
  G.A.m.called = G.t;
  const z = zoneAt(G.scenario.ignite[0].x, G.scenario.ignite[0].y);
  record('good', `Called ${settings.phone}: “Fire at our office, level 1, ${z ? z.name.toLowerCase() : ''}”`);
}

// ---------- extinguisher discharge ----------
const nozzle = new THREE.Vector3();
function updateSpray(dt) {
  const h = G.held, want = G.mouseDown && !!h;
  if (want && !h.pin) { if (!G.pinWarned || G.t - G.pinWarned > 3) { toast('mistake', 'The safety pin is still in. Press R to pull it.'); G.pinWarned = G.t; } }
  const on = want && h.pin && h.left > 0;
  if (!on) { if (G.spraying) audio.spray(false); G.spraying = false; return; }
  if (!G.spraying) audio.spray(true, h.type);
  G.spraying = true;
  h.left -= dt;
  if (h.left <= 0) { h.left = 0; toast('info', 'The extinguisher is empty.'); audio.spray(false); }
  const cam = camera.position, dir = G.player.forward();
  h.model.localToWorld(nozzle.set(-0.11, -0.2, 0));
  const sprayDir = dir.clone();
  G.fx.discharge(nozzle, sprayDir, h.type, dt);
  // where does the stream land?
  const range = h.def.range;
  let p, base = false;
  const hd = Math.hypot(dir.x, dir.z) || 1;
  if (dir.y < -0.04) {
    const tt = -cam.y / dir.y; const hit = cam.clone().addScaledVector(dir, tt);
    const dist = Math.hypot(hit.x - cam.x, hit.z - cam.z);
    if (dist <= range + 0.3) { p = hit; base = true; }
    else p = new THREE.Vector3(cam.x + dir.x / hd * range, 0, cam.z + dir.z / hd * range);
  } else p = new THREE.Vector3(cam.x + dir.x / hd * Math.min(range, 2.2), 0, cam.z + dir.z / hd * Math.min(range, 2.2));
  // stream is stopped by walls and closed doors
  const steps = 16; let px = cam.x, pz = cam.z;
  for (let s = 1; s <= steps; s++) {
    const x = cam.x + (p.x - cam.x) * s / steps, z = cam.z + (p.z - cam.z) * s / steps;
    const cx = Math.floor(x), cz = Math.floor(z), d = cellDef(cx, cz);
    if (d.wall || (d.door && G.world.isClosed(idx(cx, cz)))) break;
    px = x; pz = z;
  }
  p.set(px, 0, pz);
  // sweeping = steady side-to-side movement
  const yawVel = Math.abs(G.player.yaw - G.lastYaw) / Math.max(dt, 1e-3);
  const sweeping = yawVel > 0.18 && yawVel < 4;
  const sweepBonus = sweeping ? 1.25 : 0.85;
  const radius = h.type === 'co2' || h.type === 'powder' ? 1.25 : 0.95;
  const sim = G.sim;
  let nearFire = false, affected = 0;
  const x0 = Math.floor(p.x - radius - 1), x1 = Math.floor(p.x + radius + 1), z0 = Math.floor(p.z - radius - 1), z1 = Math.floor(p.z + radius + 1);
  for (let y = z0; y <= z1; y++) for (let x = x0; x <= x1; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const i = idx(x, y);
    const d = Math.hypot(x + 0.5 - p.x, y + 0.5 - p.z);
    if (sim.I[i] > 0 && d < radius + 0.8) nearFire = true;
    if (d > radius + 0.25) continue;
    const fall = Math.max(0.25, 1 - d / (radius + 0.25));
    const cls = sim.cls[i];
    if (sim.I[i] > 0) {
      affected++;
      const hz = hazardFor(h.type, cls);
      if (hz) applyHazard(hz, x, y);
      if (h.type === 'co2' && cls === 'A') record('info', 'CO₂ has almost no cooling effect on solids: the fire may re-ignite', 0, 'co2-a');
      if (h.type === 'powder') record('info', 'Powder works, but the cloud cuts visibility and is harmful to breathe indoors', 0, 'powder-in');
    }
    const eff = h.def.eff[cls] ?? 0;
    const power = 0.62 * eff * (base ? 1 : 0.35) * sweepBonus * fall * (h.left > 0 ? 1 : 0);
    sim.suppress(i, power, dt, h.def.cool);
  }
  // also knock down flames in the cells along the stream's path near the nozzle (helps close-range use)
  const m = G.A.m;
  const fireInRange = G.sim.maxHeatNear(G.player.cx, G.player.cy, Math.ceil(range) + 1) > 0;
  if (fireInRange) {
    m.sprayTime += dt;
    if (base && nearFire) m.baseTime += dt;
    if (sweeping) m.sweepAcc += dt;
  }
  if (affected) {
    if (m.firstSpray == null) {
      m.firstSpray = G.t;
      record('good', `Started using the ${h.def.name} extinguisher`, 0, null, false);
      if (!G.alarm) record('info', 'You tackled the fire before raising the alarm. Raise the alarm first.', 0, 'pre-alarm');
      if (!escapeRouteBehind()) record('mistake', 'The fire was between you and your way out while you fought it', 5, 'no-escape');
      if (G.scenario.type === 'evacuate' || sim.burning > 14) { m.foughtLarge = true; record('mistake', 'Attempted to fight a fire beyond its early stage', 15, 'too-big'); }
    }
    m.agents.add(h.type);
    if (!base) record('info', 'Aim at the base of the fire, not the flames', 0, 'aim-base');
  }
  updateHeldHud();
}
function applyHazard(hz, x, y) {
  if (hz.key === 'water-electric') {
    if (record('critical', hz.text, 0, hz.key)) { hurt(45, 'shock'); audio.zap(); flash(); G.A.m.wrongAgent = true; }
    else hurt(12 * 0.016, 'shock');
  } else if (hz.key === 'water-oil') {
    if (record('critical', hz.text, 0, hz.key)) { G.sim.flare(x, y, 2); hurt(30, 'heat'); audio.whoosh(); flash('#ffb060'); G.A.m.wrongAgent = true; }
  } else if (record('mistake', hz.text, 5, hz.key)) { G.A.m.wrongAgent = true; }
}
function escapeRouteBehind() {
  const sim = G.sim;
  const f = distanceField(G.assembly, (j) => (sim.maxHeatNear(j % W, (j / W) | 0, 1) > 0.05 ? Infinity : 0));
  return f[idx(G.player.cx, G.player.cy)] < Infinity;
}

// ---------- hazards ----------
function hurt(amount, kind) {
  G.player.health = Math.max(0, G.player.health - amount);
  if (kind === 'heat') G.A.m.heatDamage += amount; else if (kind === 'smoke') G.A.m.smokeDamage += amount;
  G.vign = Math.min(1, (G.vign || 0) + amount / 25);
}
function flash(col = '#ffffff') { const f = $('#flash'); f.style.background = col; f.style.transition = 'none'; f.style.opacity = 0.9; requestAnimationFrame(() => { f.style.transition = 'opacity 1.2s'; f.style.opacity = 0; }); }

function computeField() {
  const sim = G.sim;
  return distanceField(G.assembly, (j) => {
    if (sim.I[j] > 0.05) return 80;
    return sim.smoke[j] * 3 + (sim.maxHeatNear(j % W, (j / W) | 0, 1) > 0.2 ? 10 : 0);
  });
}

// ---------- main update ----------
function update(dt) {
  const P = G.player, sim = G.sim, m = G.A.m;
  G.t += dt;
  P.update(dt);
  // fire simulation at a fixed 10 Hz
  G.acc += dt;
  while (G.acc >= 0.1) { sim.step(0.1); G.acc -= 0.1; }
  updateSpray(dt);
  G.lastYaw = P.yaw;
  // routes refresh
  G.fieldT -= dt;
  if (G.fieldT <= 0) { G.field = computeField(); G.fieldT = 1; }
  for (const n of G.npcs) n.update(dt, G.field, sim);
  G.warden?.update(dt, false, 0, false);
  // doors swing
  for (const d of G.world.doors) {
    const target = d.closed ? 0 : 1;
    if (d.anim !== target) { d.anim += Math.sign(target - d.anim) * Math.min(Math.abs(target - d.anim), dt * 3); d.hinge.rotation.y = d.baseRot + d.swing * d.anim; }
  }
  // where is the trainee
  const cx = P.cx, cy = P.cy, i = idx(cx, cy), cd = cellDef(cx, cy);
  if (cd.door && (!G.lastDoor || G.lastDoor.i !== i || G.t - G.lastDoor.t > 1)) G.lastDoor = { i, t: G.t };
  if (cd.outdoor && G.wasIndoor) {
    G.wasIndoor = false;
    const ex = G.world.doors.filter((d) => d.exit).sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0];
    const exitName = ex ? (ex.y === 3 ? 'the north stair exit' : ex.x === 3 ? 'the west exit' : 'the main entrance') : 'an exit';
    m.exit = exitName;
    record('good', `Left the building by ${exitName}`);
  }
  if (!cd.outdoor) G.wasIndoor = true;
  if (cd.assembly && m.assembly == null) {
    m.assembly = G.t;
    record('good', 'Reached the fire assembly point');
    toast('good', 'You are at the assembly point. The fire warden is taking a roll call…', 6000);
    G.outTime = G.t;
  }
  // smoke & heat exposure
  const layer = sim.layerBottom(i, CEIL);
  const exposure = cd.outdoor ? 0 : Math.max(0, Math.min(1, (P.headY - layer) / 0.6)) * sim.smoke[i];
  if (exposure > 0.12) {
    m.smokeTime += dt; if (P.crouch) m.smokeLowTime += dt;
    hurt(exposure * (P.crouch ? 2.5 : 5.5) * dt, 'smoke');
    if (Math.random() < exposure * dt * 1.2) audio.cough();
    if (!P.crouch && m.smokeTime - m.smokeLowTime > 8) record('mistake', 'Stayed upright in thick smoke — crouch to breathe cleaner air', 5, 'upright');
  }
  let heat = 0;
  for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 2; x <= cx + 2; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const I = sim.I[idx(x, y)]; if (!I) continue;
    const d = Math.hypot(x + 0.5 - P.pos.x, y + 0.5 - P.pos.z);
    heat = Math.max(heat, I * Math.max(0, 1 - d / 2.4));
  }
  if (heat > 0.18) hurt(heat * 16 * dt, 'heat');
  if (heat > 0.7) record('mistake', 'Got too close to the fire', 5, 'too-close');
  if (sim.I[i] > 0.3) hurt(18 * dt, 'heat');
  // atmosphere
  const fogTarget = (G.scenario.night ? 0.03 : 0.004) + exposure * 0.55 + sim.smoke[i] * 0.06 * (cd.outdoor ? 0 : 1);
  G.scene.fog.density += (fogTarget - G.scene.fog.density) * Math.min(1, dt * 3);
  G.scene.fog.color.set(exposure > 0.05 ? '#38352f' : G.scenario.night ? '#05070b' : '#a9c4dc');
  $('#smokeov').style.opacity = Math.min(0.85, exposure * 0.9).toFixed(2);
  G.vign = Math.max(0, (G.vign || 0) - dt * 0.8);
  $('#vign').style.opacity = Math.max(G.vign, P.health < 35 ? (35 - P.health) / 50 : 0).toFixed(2);
  // nearby fire sound
  let near = 0;
  for (let y = cy - 8; y <= cy + 8; y++) for (let x = cx - 8; x <= cx + 8; x++) { if (x < 0 || y < 0 || x >= W || y >= H) continue; const I = sim.I[idx(x, y)]; if (I) near += I / (1 + Math.hypot(x - cx, y - cy) ** 2 * 0.3); }
  audio.fireLevel(Math.min(1, near * 0.25));
  // scorch marks
  G.scorchT -= dt;
  if (G.scorchT <= 0) {
    G.scorchT = 0.8;
    for (let k = 0; k < W * H; k++) {
      if (!sim.everBurnt[k]) continue;
      const burnt = 1 - sim.fuel[k] / Math.max(0.01, sim.fuel0[k]);
      if (burnt - G.scorch[k] > 0.12) { G.world.scorchCell(k % W, (k / W) | 0, (burnt - G.scorch[k]) * 0.9); G.scorch[k] = burnt; }
    }
    if (G.world.floorDirty) { G.world.floorTex.needsUpdate = true; G.world.floorDirty = false; }
  }
  // end conditions
  if (P.health <= 0) { record('critical', 'Overcome by smoke and heat'); endScenario('incapacitated'); return; }
  if (G.outTime != null) {
    // roll call: wait (fast-forwarded) until every colleague is accounted for, or two minutes pass
    const pending = G.npcs.filter((n) => n.state !== 'safe' && n.state !== 'casualty');
    if ((pending.length === 0 && G.t - G.outTime > 2) || G.t - G.outTime > 120) {
      const missing = pending.map((n) => n.name);
      if (missing.length) record('info', `Roll call: ${missing.join(', ')} unaccounted for — reported to the fire service`, 0, null, false);
      else record('good', 'Roll call: everyone accounted for', 0, null, false);
      endScenario('assembly'); return;
    }
  }
  if (G.scenario.type === 'fight') {
    if (sim.burning === 0 && G.t > 2) { G.outCount = (G.outCount || 0) + dt; if (G.outCount > 2.5 && m.extinguished == null) { m.extinguished = G.t; record('good', 'The fire is out'); endScenario('extinguished'); return; } }
    else G.outCount = 0;
    if (sim.burning > 16) record('info', 'The fire is now too big to fight. Get out and close the doors.', 0, 'too-big-now');
  }
  if (G.t > G.scenario.timeLimit) { record('mistake', 'Ran out of time', 0, 'timeout'); endScenario('timeout'); }
}

// ---------- HUD ----------
const AIR = [[0.05, 'Clear'], [0.25, 'Smoky'], [0.5, 'Thick smoke'], [2, 'Toxic — get low!']];
function updateHud(dt) {
  G.hudT -= dt; if (G.hudT > 0) return; G.hudT = 0.1;
  const P = G.player, sim = G.sim, i = idx(P.cx, P.cy);
  $('#hTime').textContent = fmt(G.t);
  const z = zoneAt(P.cx, P.cy);
  $('#hZone').textContent = cellDef(P.cx, P.cy).outdoor ? (cellDef(P.cx, P.cy).assembly ? 'Assembly point' : 'Outside') : z ? z.name : 'Doorway';
  $('#hHp').textContent = Math.round(P.health);
  $('#hHpBar').style.width = P.health + '%';
  $('#hHpBar').style.background = P.health > 60 ? '#29c46a' : P.health > 30 ? '#f0a336' : '#e5383b';
  const s = cellDef(P.cx, P.cy).outdoor ? 0 : sim.smoke[i];
  $('#hAir').textContent = AIR.find((a) => s < a[0])[1];
  $('#hAirBar').style.width = Math.max(4, 100 - s * 100) + '%';
  $('#hAirBar').style.background = s < 0.25 ? '#29c46a' : s < 0.5 ? '#f0a336' : '#e5383b';
  $('#hPosture').textContent = P.crouch ? 'Crouching (C) — below the smoke' : 'Standing (C to crouch)';
  // prompt
  const t = target();
  const pr = $('#prompt');
  if (t) { pr.style.display = 'block'; pr.innerHTML = `<kbd>E</kbd>${esc(t.label)}${t.door && t.door.closed ? ' &nbsp; <kbd>Q</kbd>Feel for heat' : ''}`; }
  else pr.style.display = 'none';
  renderObjectives();
  if (G.mode === 'guided' || G.outTime != null) renderHint(); else $('#hint').style.display = 'none';
}
function updateHeldHud() {
  const h = G.held;
  $('#hExtName').textContent = h ? h.def.label : 'Hands free';
  $('#hExtSub').textContent = h ? (h.left <= 0 ? 'Empty' : h.pin ? 'Pin out — hold mouse/Space to discharge' : 'Pin in — press R to pull') : 'Pick up a suitable extinguisher';
  $('#hSw').style.visibility = h ? 'visible' : 'hidden';
  if (h) $('#hSwBand').style.background = h.def.band;
  $('#hAgentWrap').style.display = h ? 'block' : 'none';
  if (h) $('#hAgent').style.width = (100 * h.left / h.def.duration) + '%';
}
function objectiveState() {
  const sc = G.scenario, m = G.A.m, fight = sc.type === 'fight';
  const o = [['Raise the alarm', m.alarmTime != null]];
  if (fight) {
    o.push([`Get a suitable extinguisher (${sc.correct.map((c) => EXT[c].name).join(' / ')})`, !!(G.held && sc.correct.includes(G.held.type)) || m.extinguished != null]);
    o.push(['Pull the pin, aim at the base, squeeze & sweep', m.extinguished != null]);
  } else {
    const un = G.npcs.filter((n) => !n.aware);
    if (un.length) o.push([`Warn colleagues who cannot hear the alarm (${m.unawareAlerted}/${un.length})`, m.unawareAlerted >= un.length]);
    o.push(['Leave by the nearest safe exit', m.exit != null]);
  }
  o.push([`Call ${settings.phone}`, m.called != null]);
  o.push(['Go to the assembly point', m.assembly != null]);
  return o;
}
let lastObj = '';
function renderObjectives() {
  const html = objectiveState().map(([t, d]) => `<li class="${d ? 'done' : ''}">${esc(t)}</li>`).join('');
  if (html !== lastObj) { $('#hObj').innerHTML = html; lastObj = html; }
}
function nearest(list) {
  const p = G.player.pos; let best = null, bd = Infinity;
  for (const it of list) { const d = Math.hypot(it.x + 0.5 - p.x, it.y + 0.5 - p.z); if (d < bd) { bd = d; best = it; } }
  return best;
}
function renderHint() {
  const sc = G.scenario, m = G.A.m, P = G.player;
  let text = '', tgt = null;
  const inSmoke = G.sim.smoke[idx(P.cx, P.cy)] > 0.35 && !P.crouch && !cellDef(P.cx, P.cy).outdoor;
  if (P.health < 50 && !cellDef(P.cx, P.cy).outdoor && sc.type === 'fight' && m.extinguished == null && G.sim.burning > 10) { text = 'The fire is out of control. Get out now — follow the green exit signs.'; }
  else if (inSmoke) text = 'Smoke is building up. Press C to crouch and stay below it.';
  else if (!G.alarm) { const c = nearest(FIXTURES.callPoints.map(([x, y]) => ({ x, y }))); text = 'Raise the alarm: push the nearest red FIRE ALARM call point.'; tgt = c; }
  else if (sc.type === 'fight' && m.extinguished == null && G.sim.burning <= 16) {
    if (!G.held || !sc.correct.includes(G.held.type)) {
      const ok = G.world.extinguishers.filter((e) => !e.taken && sc.correct.includes(e.type));
      const e = nearest(ok);
      text = G.held ? `${G.held.def.name} is the wrong type here. Press G to put it down and fetch ${sc.correct.map((c) => EXT[c].name).join(' or ')}.` : `Fetch a ${sc.correct.map((c) => EXT[c].name).join(' or ')} extinguisher.`;
      tgt = e;
    } else if (!G.held.pin) text = 'Press R to pull the safety pin.';
    else { text = 'Stand 2–3 m back. Aim LOW at the base of the fire, hold the mouse button, and sweep side to side.'; const f = hottest(); tgt = f; }
  } else {
    const un = G.npcs.find((n) => !n.aware && !n.alertedByPlayer && (n.state === 'working'));
    if (un && sc.type === 'evacuate' && m.exit == null) { text = `${un.name} (${un.role.split('·')[0].trim()}) may not hear the alarm. Warn them on your way out if it is safe.`; tgt = { x: un.cx, y: un.cy }; }
    else if (m.exit == null) { text = 'Leave by the nearest safe exit. Follow the green signs and close doors behind you.'; tgt = routeAhead(); }
    else if (m.called == null) text = `Press P to call the emergency services (${settings.phone}).`;
    else { text = 'Go to the fire assembly point.'; tgt = routeAhead(); }
  }
  const el = $('#hint');
  if (G.outTime != null) { text = `Roll call: ${G.npcs.filter((n) => n.state === 'safe').length} of ${G.npcs.length} colleagues at the assembly point. Waiting for the rest… (5× speed)`; tgt = null; }
  if (!text) { el.style.display = 'none'; return; }
  el.style.display = 'block'; $('#hintText').textContent = text;
  const arrow = $('#hintArrow');
  if (tgt) {
    const ang = Math.atan2(tgt.x + 0.5 - P.pos.x, tgt.y + 0.5 - P.pos.z); // world bearing
    const rel = -(ang - (P.yaw + Math.PI)) ;
    arrow.setAttribute('transform', `rotate(${(rel * 180 / Math.PI).toFixed(1)})`);
    arrow.style.display = '';
  } else arrow.style.display = 'none';
}
function hottest() {
  let b = null, bv = 0;
  for (let k = 0; k < W * H; k++) if (G.sim.I[k] > bv) { bv = G.sim.I[k]; b = { x: k % W, y: (k / W) | 0 }; }
  return b;
}
function routeAhead() {
  let x = G.player.cx, y = G.player.cy;
  for (let k = 0; k < 4; k++) { const n = downhill(G.field, x, y); if (!n) break; [x, y] = n; }
  return { x, y };
}

// test hook: fast-forward the simulation without rendering
G.advance = (sec) => { for (let k = 0; k < sec / 0.05 && G.state === 'play'; k++) { update(0.05); if (G.state === 'play') G.fx.update(0.05, G.sim, camera.position); } updateHud(1); };

// ---------- loop ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (G.state === 'play' && !G.mapOpen) {
    update(dt);
    if (G.outTime != null) for (let k = 0; k < 4 && G.state === 'play'; k++) update(dt); // roll call runs at 5× speed
    if (G.state === 'play') { updateHud(dt); G.fx.update(dt, G.sim, camera.position); }
    renderer.render(G.scene, camera);
  } else if ((G.state === 'paused' || G.mapOpen) && G.scene) {
    renderer.render(G.scene, camera);
  } else if (menuScene && (G.state === 'menu' || G.state === 'brief')) {
    menuScene.t += dt;
    const ms = menuScene;
    for (let k = 0; k < 3; k++) ms.sim.step(dt / 3);
    ms.fx.update(dt, ms.sim, camera.position);
    for (const n of ms.npcs) n.body.update(dt, false, 0, false);
    ms.warden?.update(dt, false, 0, false);
    // slow orbit around the fire's origin, framed in the area right of the menu panel
    const a = ms.t * 0.05 + 0.9, f = ms.sc.ignite[0];
    const fx = f.x + 0.5, fz = f.y + 0.5;
    camera.position.set(fx + Math.cos(a) * 15, 15, fz + Math.sin(a) * 12);
    camera.lookAt(fx, 0, fz);
    const side = innerWidth > 860 ? 560 : 0;
    camera.aspect = (innerWidth + side) / innerHeight;
    if (side) camera.setViewOffset(innerWidth + side, innerHeight, 0, 0, innerWidth, innerHeight); else { camera.clearViewOffset(); camera.updateProjectionMatrix(); }
    // keep the demo fire alive and contained
    if (ms.sim.burning < 2 || ms.sim.burning > 26) { const s = ms.sc; ms.sim = new FireSim(s.fire, (i) => ms.world.isClosed(i)); for (const f of s.ignite) ms.sim.ignite(f.x, f.y, f.I, 1.8); }
    renderer.render(ms.scene, camera);
  }
}

// ---------- menus ----------
function pick(id) {
  G.scenario = SCENARIOS.find((s) => s.id === id) || SCENARIOS[0];
  renderCards(G.scenario.id, pick);
  $('#stageTitle').textContent = G.scenario.title;
  $('#stageText').textContent = G.scenario.summary;
  if (menuScene) disposeScene(menuScene.scene);
  setupMenuScene(G.scenario); menuScene.sc = G.scenario;
}
function openBrief() {
  const f = $('#who');
  G.trainee = { name: $('#fName').value.trim(), empId: $('#fId').value.trim(), dept: $('#fDept').value.trim() };
  if (!G.trainee.name) { show('home'); f.reportValidity(); $('#fName').focus(); return; }
  try { localStorage.setItem('fireready.trainee', JSON.stringify(G.trainee)); } catch {}
  const sc = G.scenario;
  $('#bTitle').textContent = sc.title; $('#bPlace').textContent = sc.place;
  $('#bLevel').textContent = sc.level; $('#bMode').textContent = G.mode === 'guided' ? 'Guided practice' : 'Assessment';
  $('#bSummary').textContent = sc.summary;
  $('#bObj').innerHTML = sc.objectives.map((o) => `<li>${esc(o)}</li>`).join('');
  if (G.state !== 'menu') { if (G.scene) { disposeScene(G.scene); G.scene = null; } if (!menuScene) setupMenuScene(sc); }
  camera.removeFromParent();
  if (menuScene?.sc !== sc) { pick(sc.id); }
  G.state = 'brief';
  show('brief');
}
$('#startBtn').onclick = openBrief;
$('#who').onsubmit = (e) => { e.preventDefault(); openBrief(); };
$('#goBtn').onclick = () => startScenario();
document.querySelectorAll('.seg button').forEach((b) => (b.onclick = () => {
  G.mode = b.dataset.mode;
  document.querySelectorAll('.seg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
}));
document.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => {
  const id = b.dataset.open;
  if (id === 'records') renderRecords();
  show(id);
}));
document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = () => { G.state = 'menu'; show('home'); }));
try { const t = JSON.parse(localStorage.getItem('fireready.trainee') || 'null'); if (t) { $('#fName').value = t.name || ''; $('#fId').value = t.empId || ''; $('#fDept').value = t.dept || ''; } } catch {}

renderLearn();
renderSettings((k) => { if (k === 'vol') audio.setVolume(settings.vol); });
pick(SCENARIOS[0].id);
requestAnimationFrame(frame);

// realistic people and furniture load in the background; the simple stand-ins are used until then
{
  const btn = $('#startBtn'), label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Loading 3D people & furniture… 0%';
  loadModels((f) => { btn.textContent = `Loading 3D people & furniture… ${Math.round(f * 100)}%`; })
    .catch((e) => console.warn('3D models unavailable, using simple shapes', e))
    .finally(() => {
      btn.disabled = false; btn.textContent = label;
      if (Models.ready && (G.state === 'menu' || G.state === 'brief')) pick(G.scenario.id);
    });
}
