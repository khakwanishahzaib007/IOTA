// Menus, settings, training records, the assessment report and the certificate.
import { EXT } from './equipment.js';
import { SCENARIOS } from './scenarios.js';
import { fmt } from './scoring.js';

export const $ = (s) => document.querySelector(s);
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const store = {
  get(k, d) { try { const v = localStorage.getItem('fireready.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('fireready.' + k, JSON.stringify(v)); return true; } catch { return false; } },
};

export const DEFAULTS = { company: 'Your organisation', phone: '1122', passMark: 70, sens: 1, vol: 0.7, quality: 'high' };
export const settings = Object.assign({}, DEFAULTS, store.get('settings', {}));
export const saveSettings = () => store.set('settings', settings);
export const records = () => store.get('records', []);
export function addRecord(r) { const all = records(); all.unshift(r); store.set('records', all.slice(0, 500)); }

export function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('on', s.id === id));
}

const ICON = {
  bin: ['#b5651d', 'BIN<br>FIRE'], server: ['#1f2937', 'ELEC-<br>TRICAL'], kitchen: ['#c99a06', 'OIL<br>FIRE'],
  major: ['#d0141f', 'EVAC-<br>UATE'], night: ['#0b3d1f', 'NIGHT<br>SMOKE'],
};

export function renderCards(selected, onPick) {
  $('#cards').innerHTML = SCENARIOS.map((s) => `
    <button type="button" class="card" data-id="${s.id}" aria-pressed="${s.id === selected}">
      <span class="ic" style="background:${ICON[s.id][0]}">${ICON[s.id][1]}</span>
      <span><span class="ct">${esc(s.title)}</span><p><span class="tag">${s.level}</span>${esc(s.place)} · about ${s.minutes} min</p></span>
    </button>`).join('');
  $('#cards').onclick = (e) => { const b = e.target.closest('.card'); if (b) onPick(b.dataset.id); };
}

export function renderLearn() {
  const cls = ['A', 'B', 'E', 'F'];
  const nm = { A: 'Paper, wood, fabric', B: 'Flammable liquids', E: 'Live electrical', F: 'Cooking oil' };
  $('#extGrid').innerHTML = Object.entries(EXT).map(([k, e]) => `
    <div class="ext-card"><div class="can"><i style="background:${e.band}"></i></div>
      <b>${esc(e.name)}</b><p class="small mute" style="margin:2px 0 8px">${esc(e.note)}</p>
      ${cls.map((c) => `<div class="small">${nm[c]}: ${e.eff[c] >= 0.8 && !(k === 'water' && c === 'E') ? '<span class="ok">Yes</span>' : '<span class="no">No</span>'}</div>`).join('')}
    </div>`).join('');
}

export function renderSettings(onChange) {
  const f = { sCompany: 'company', sPhone: 'phone', sPass: 'passMark', sSens: 'sens', sVol: 'vol', sQual: 'quality' };
  for (const [id, k] of Object.entries(f)) {
    const el = document.getElementById(id);
    el.value = settings[k];
    el.oninput = el.onchange = () => {
      settings[k] = el.type === 'range' || el.type === 'number' ? Number(el.value) : el.value;
      if (k === 'passMark') settings[k] = Math.max(40, Math.min(100, settings[k] || 70));
      saveSettings(); onChange?.(k);
    };
  }
  $('#setForm').onsubmit = (e) => e.preventDefault();
}

export function renderRecords() {
  const all = records();
  const passed = all.filter((r) => r.passed).length;
  const people = new Set(all.map((r) => (r.name + '|' + r.empId).toLowerCase())).size;
  const avg = all.length ? Math.round(all.reduce((s, r) => s + r.score, 0) / all.length) : 0;
  $('#recSummary').innerHTML = all.length ? [['Attempts', all.length], ['Trainees', people], ['Pass rate', Math.round(100 * passed / all.length) + '%'], ['Average score', avg]]
    .map(([l, v]) => `<div><div class="mute small">${l}</div><div style="font:700 30px 'Barlow Condensed'">${v}</div></div>`).join('') : '';
  $('#recTable').innerHTML = all.length ? `<thead><tr><th>Date</th><th>Trainee</th><th>Department</th><th>Scenario</th><th>Mode</th><th class="num">Time</th><th class="num">Score</th><th>Result</th></tr></thead><tbody>${all.map((r) => `
    <tr><td>${esc(new Date(r.date).toLocaleString())}</td><td>${esc(r.name)}${r.empId ? `<div class="mute small">${esc(r.empId)}</div>` : ''}</td><td>${esc(r.dept)}</td><td>${esc(r.title)}</td><td>${r.mode === 'assessment' ? 'Assessment' : 'Guided'}</td>
    <td class="num">${fmt(r.time)}</td><td class="num">${r.score}</td><td><span class="pill ${r.passed ? 'pass' : 'fail'}">${r.passed ? 'Pass' : 'Not yet'}</span></td></tr>`).join('')}</tbody>`
    : '<tbody><tr><td class="mute">No attempts yet. Completed scenarios appear here with their scores.</td></tr></tbody>';
  $('#copyCsv').onclick = async () => {
    const head = ['date', 'name', 'employee_id', 'department', 'organisation', 'scenario', 'mode', 'outcome', 'time_s', 'score', 'passed', 'critical_errors'];
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [head.join(','), ...all.map((r) => [r.date, r.name, r.empId, r.dept, r.company, r.title, r.mode, r.outcome, Math.round(r.time), r.score, r.passed, r.criticals].map(q).join(','))].join('\n');
    try { await navigator.clipboard.writeText(csv); $('#recNote').textContent = `Copied ${all.length} records to the clipboard.`; }
    catch { $('#recNote').textContent = 'Copy was blocked by the browser. Select the table and copy it instead.'; }
  };
  let armed = false;
  $('#clearRec').textContent = 'Clear all';
  $('#clearRec').onclick = () => {
    if (!armed) { armed = true; $('#clearRec').textContent = 'Click again to delete all'; return; }
    store.set('records', []); renderRecords();
  };
}

function dial(score, passed) {
  const r = 54, c = 2 * Math.PI * r, col = passed ? '#0a8a3a' : '#d0141f';
  return `<svg class="dial" viewBox="0 0 132 132"><circle cx="66" cy="66" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".12" stroke-width="12"/>
    <circle cx="66" cy="66" r="${r}" fill="none" stroke="${col}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${c * score / 100} ${c}" transform="rotate(-90 66 66)"/>
    <text x="66" y="74" text-anchor="middle" font-family="Barlow Condensed" font-weight="700" font-size="40" fill="currentColor">${score}</text></svg>`;
}

const OUTCOME = {
  assembly: 'Reached the assembly point', extinguished: 'Fire extinguished', incapacitated: 'Overcome by smoke and heat',
  timeout: 'Time ran out', abandoned: 'Exercise ended early',
};

export function renderReport(res, trainee, { onRetry, onMenu, onCert }) {
  const mistakes = res.log.filter((e) => e.kind === 'mistake' || e.kind === 'critical');
  const verdict = res.passed ? 'Passed' : res.criticals ? 'Not passed — critical safety error' : res.outcome === 'incapacitated' ? 'Not passed — you did not get out' : `Not passed — below the ${settings.passMark}% pass mark`;
  $('#reportBody').innerHTML = `
    <header><div><span class="tag">${res.mode === 'assessment' ? 'Assessment' : 'Guided practice'}</span><span class="tag">${esc(OUTCOME[res.outcome] || res.outcome)}</span>
      <h2 style="margin-top:8px">${esc(res.title)}: ${esc(verdict)}</h2>
      <p class="mute" style="margin:4px 0 0">${esc(trainee.name)}${trainee.dept ? ' · ' + esc(trainee.dept) : ''} · ${new Date().toLocaleString()} · time ${fmt(res.time)} · health left ${res.health}%</p></div></header>
    <div class="score">${dial(res.score, res.passed)}
      <div style="flex:1 1 280px"><p style="margin:0;font-size:18px">${res.score} out of 100. ${res.deductions ? `${res.deductions} points were deducted for mistakes. ` : ''}${res.criticals ? `<b class="no">${res.criticals} critical error${res.criticals > 1 ? 's' : ''}</b> mean${res.criticals > 1 ? '' : 's'} this attempt cannot pass, whatever the score.` : ''}</p>
      <div class="row" style="margin-top:14px">${res.passed ? '<button class="btn go" id="rCert">View certificate</button>' : ''}<button class="btn ${res.passed ? '' : 'go'}" id="rRetry">Try again</button><button class="btn" id="rMenu">Main menu</button></div></div>
    </div>
    <div class="two" style="margin-top:22px">
      <div><h3>Scores by area</h3>${res.categories.map((c) => `<div class="cat"><b>${esc(c.label)}</b><span class="num">${c.pts}/20</span><div class="meter"><i style="width:${c.pts * 5}%;${c.pts < 10 ? 'background:#e08a00' : ''}"></i></div><p>${esc(c.note)}</p></div>`).join('')}
        ${mistakes.length ? `<h3 style="margin-top:22px">What to do differently</h3><ul style="padding-left:20px;margin:8px 0 0">${mistakes.map((m) => `<li style="margin-bottom:6px"><b class="${m.kind === 'critical' ? 'no' : ''}">${esc(m.text)}</b>${m.pts ? ` <span class="mute">(−${m.pts})</span>` : ''}${m.kind === 'critical' ? ' <span class="pill fail">critical</span>' : ''}</li>`).join('')}</ul>` : ''}
        <h3 style="margin-top:22px">Colleagues</h3>
        <table class="small"><tbody>${res.npcs.map((n) => `<tr><td>${esc(n.name)}<div class="mute">${esc(n.role)}</div></td><td>${{ safe: 'Safe at assembly point', casualty: '<b class="no">Casualty</b>', trapped: '<b class="no">Trapped</b>', working: res.outcome === 'extinguished' ? 'Stayed at work (fire out)' : '<b class="no">Still inside the building</b>', evacuating: 'Still evacuating', reacting: 'Still reacting' }[n.state] || esc(n.state)}${n.alerted ? ' · warned by you' : ''}</td></tr>`).join('')}</tbody></table>
      </div>
      <div><h3>Timeline</h3><ol class="tl">${res.log.map((e) => `<li class="${e.kind}"><time>${fmt(e.t)}</time><span class="dot"></span><span>${esc(e.text)}</span><span class="mute">${e.pts ? (e.kind === 'good' ? '' : '−' + e.pts) : ''}</span></li>`).join('') || '<li>No actions recorded.</li>'}</ol></div>
    </div>`;
  $('#rRetry').onclick = onRetry; $('#rMenu').onclick = onMenu;
  if (res.passed) $('#rCert').onclick = onCert;
  show('report');
}

export function renderCert(res, trainee, onBack) {
  $('#cert').innerHTML = `
    <div class="row noprint" style="justify-content:center;padding:16px 0 0"><button class="btn go" id="cPrint">Print or save as PDF</button><button class="btn" id="cBack">Back to report</button></div>
    <p class="note noprint" id="cNote" style="text-align:center"></p>
    <div class="sheet">
      <p style="font:600 15px Barlow;letter-spacing:.5px;margin:0">${esc(settings.company)}</p>
      <h1 style="margin-top:12px">Certificate of completion</h1>
      <p style="margin:18px 0 0">This certifies that</p>
      <div class="who">${esc(trainee.name)}</div>
      <p style="max-width:560px;margin:0 auto">has successfully completed the simulated fire safety exercise<br><b style="font-size:20px">${esc(res.title)}</b><br>in ${res.mode === 'assessment' ? 'assessment' : 'guided practice'} mode with a score of <b>${res.score}%</b>.</p>
      <div class="meta"><div>${new Date().toLocaleDateString()}<br><span class="mute">Date</span></div><div>${esc(trainee.empId || '—')}<br><span class="mute">Employee ID</span></div><div>&nbsp;<br><span class="mute">Fire safety officer</span></div></div>
    </div>`;
  $('#cPrint').onclick = () => { try { window.print(); } catch { $('#cNote').textContent = 'Printing is not available here. Open the simulator in its own browser tab to print.'; } };
  $('#cBack').onclick = onBack;
  show('cert');
}
