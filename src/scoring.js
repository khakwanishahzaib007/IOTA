// Assessment: records every action with a timestamp and turns it into a scored report.
import { EXT } from './equipment.js';

export const RUBRIC = {
  alarm: 'Raised the alarm',
  decision: 'Fight-or-flight decision',
  technique: 'Extinguisher selection & technique',
  movement: 'Moving safely through smoke & heat',
  evacuation: 'Evacuation & reporting',
  others: 'Colleagues & building',
};

export class Assessment {
  constructor(scenario, settings) {
    this.sc = scenario; this.settings = settings;
    this.log = [];
    this.flags = new Set();
    this.m = {
      alarmTime: null, firstSpray: null, sprayTime: 0, baseTime: 0, sweepAcc: 0, agents: new Set(), wrongAgent: false,
      smokeTime: 0, smokeLowTime: 0, heatDamage: 0, smokeDamage: 0, doorsClosedBehind: 0, hotDoorsOpened: 0, doorChecks: 0,
      lift: false, bag: false, called: null, assembly: null, extinguished: null, exit: null, foughtLarge: false,
      unawareAlerted: 0, npcAlerted: 0,
    };
  }
  add(t, kind, text, pts = 0, key = null) {
    if (key) { if (this.flags.has(key)) return false; this.flags.add(key); }
    this.log.push({ t, kind, text, pts });
    return true;
  }

  finish(t, outcome, ctx) {
    const sc = this.sc, m = this.m, fight = sc.type === 'fight';
    const cat = {};
    // A. alarm
    if (m.alarmTime == null) cat.alarm = [0, 'The alarm was never raised'];
    else {
      const a = m.alarmTime;
      const v = a <= 20 ? 20 : a <= 60 ? 16 : a <= 120 ? 10 : 5;
      cat.alarm = [v, `Raised after ${fmt(a)}${a <= 20 ? ' — excellent' : a <= 60 ? '' : ' — too slow'}`];
    }
    // B. decision
    if (fight) {
      if (m.extinguished != null) cat.decision = [m.alarmTime != null && (m.firstSpray == null || m.alarmTime <= m.firstSpray) ? 20 : 14, m.alarmTime != null && m.alarmTime <= (m.firstSpray ?? Infinity) ? 'Raised the alarm, then tackled a small fire' : 'Tackled the fire before raising the alarm'];
      else if (m.assembly != null && m.firstSpray == null) cat.decision = [14, 'Evacuated instead of tackling a small fire — safe, but the fire could have been stopped early'];
      else cat.decision = [6, 'The fire was not brought under control'];
    } else {
      cat.decision = m.firstSpray == null ? [20, 'Correctly chose not to fight a fire beyond its early stage'] : [4, 'Tried to fight a fire that was too large'];
    }
    // C. technique (fight) or movement (evacuate)
    if (fight) {
      if (m.firstSpray == null) cat.technique = [m.assembly != null ? 8 : 0, 'No extinguisher used'];
      else {
        const used = [...m.agents];
        const right = used.some((a) => sc.correct.includes(a)) && !m.wrongAgent;
        const base = m.sprayTime > 0 ? m.baseTime / m.sprayTime : 0;
        const sweep = m.sprayTime > 0 ? m.sweepAcc / m.sprayTime : 0;
        let v = (right ? 10 : 0) + Math.round(base * 6) + (sweep > 0.25 ? 4 : sweep > 0.1 ? 2 : 0);
        cat.technique = [Math.min(20, v), `${used.map((a) => EXT[a].name).join(', ')} · aimed at the base ${Math.round(base * 100)}% of the time · ${sweep > 0.25 ? 'good sweeping' : sweep > 0.1 ? 'some sweeping' : 'little sweeping'}`];
      }
    } else {
      const lowShare = m.smokeTime > 0 ? m.smokeLowTime / m.smokeTime : 1;
      let v = Math.round(10 * lowShare) + (m.lift ? 0 : 5) + (m.hotDoorsOpened ? 0 : 5);
      cat.technique = [v, `Stayed low ${Math.round(lowShare * 100)}% of the time in smoke · ${m.lift ? 'tried to use the lift' : 'avoided the lift'} · ${m.hotDoorsOpened ? 'opened a hot door' : 'no hot doors opened'}`];
    }
    // D. evacuation & reporting
    if (m.assembly != null) {
      let v = 12 + (m.called != null ? 4 : 0) + (m.assembly < (sc.timeLimit * 0.6) ? 4 : 2);
      cat.evacuation = [Math.min(20, v), `Reached the assembly point at ${fmt(m.assembly)}${m.exit ? ` via ${m.exit}` : ''}${m.called != null ? ' · emergency services called' : ' · emergency services not called'}`];
    } else if (fight && m.extinguished != null) {
      cat.evacuation = [m.called != null ? 20 : 14, `Fire put out at ${fmt(m.extinguished)}${m.called != null ? ' · emergency services called' : ' · the fire service should still be called to check the scene'}`];
    } else cat.evacuation = [0, outcome === 'incapacitated' ? 'Overcome by smoke and heat inside the building' : 'Did not reach the assembly point'];
    // E. others
    const npcs = ctx.npcs;
    const safe = npcs.filter((n) => n.state === 'safe' || (fight && m.extinguished != null && n.state !== 'casualty')).length;
    const unaware = npcs.filter((n) => !n.aware).length;
    let ev = npcs.length ? Math.round(12 * safe / npcs.length) : 12;
    ev += unaware ? Math.round(4 * m.unawareAlerted / unaware) : 4;
    ev += fight && m.extinguished != null ? 4 : Math.min(4, m.doorsClosedBehind * 2);
    cat.others = [Math.min(20, ev), `${safe} of ${npcs.length} colleagues safe${unaware ? ` · warned ${m.unawareAlerted} of ${unaware} who could not hear the alarm` : ''} · closed ${m.doorsClosedBehind} door${m.doorsClosedBehind === 1 ? '' : 's'} behind you`];

    const order = fight ? ['alarm', 'decision', 'technique', 'evacuation', 'others'] : ['alarm', 'decision', 'technique', 'evacuation', 'others'];
    const labels = { ...RUBRIC }; if (!fight) labels.technique = RUBRIC.movement;
    const raw = order.reduce((s, k) => s + cat[k][0], 0);
    const deductions = this.log.filter((e) => e.kind === 'mistake').reduce((s, e) => s + e.pts, 0);
    const score = Math.max(0, Math.min(100, raw - deductions));
    const criticals = this.log.filter((e) => e.kind === 'critical');
    const survived = outcome !== 'incapacitated';
    const passed = survived && criticals.length === 0 && score >= this.settings.passMark;
    return {
      scenario: sc.id, title: sc.title, outcome, time: t, score, raw, deductions, passed, criticals: criticals.length,
      categories: order.map((k) => ({ key: k, label: labels[k], pts: cat[k][0], note: cat[k][1] })),
      log: this.log.slice().sort((a, b) => a.t - b.t), health: Math.round(ctx.health),
      npcs: npcs.map((n) => ({ name: n.name, role: n.role, state: n.state, alerted: n.alertedByPlayer })),
    };
  }
}

export function fmt(t) { const s = Math.max(0, Math.round(t)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
