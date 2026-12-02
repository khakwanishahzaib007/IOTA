// Server-side no-limit Texas Hold'em for human players. Pure state machine.
import Cards from '../js/cards.js';
import PokerEval from '../js/poker-eval.js';

export const TURN_MS = 45_000;
export const HANDOVER_MS = 7_000;
const BLIND_LEVEL_HANDS = 10;

function log(s, text) {
  s.log.push(text);
  if (s.log.length > 60) s.log.shift();
}

const inHand = (s) => s.players.filter((p) => !p.folded);
const actors = (s) => s.players.filter((p) => !p.folded && !p.allIn);
const pot = (s) => s.players.reduce((t, p) => t + p.total, 0);

function nextIdx(s, i, pred = () => true) {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const j = (i + k) % n;
    if (pred(s.players[j])) return j;
  }
  return -1;
}

export function create(players, opts, now) {
  const chips = [500, 1000, 2000].includes(opts?.chips) ? opts.chips : 1000;
  const s = {
    kind: 'poker',
    players: players.map((p) => ({
      id: p.id, name: p.name, chips, hole: [], bet: 0, total: 0,
      folded: true, allIn: false, acted: false, action: '', out: false, show: false, best: null,
    })),
    sb: 10, bb: 20,
    dealer: Math.floor(Math.random() * players.length),
    sbI: -1, bbI: -1,
    handNo: 0, board: [], deck: [],
    currentBet: 0, minRaise: 20,
    turn: -1, phase: 'betting', deadline: null,
    winIds: [], status: '', log: [], winner: null,
  };
  startHand(s, now);
  return s;
}

function put(p, amt) {
  p.chips -= amt;
  p.bet += amt;
  p.total += amt;
  if (p.chips === 0) p.allIn = true;
}

function startHand(s, now) {
  const alive = s.players.filter((p) => p.chips > 0);
  if (alive.length <= 1) {
    s.phase = 'over';
    s.turn = -1;
    s.deadline = null;
    s.winner = s.players.indexOf(alive[0]);
    s.status = `${alive[0].name} wins the table!`;
    log(s, s.status);
    return;
  }
  s.handNo++;
  if (s.handNo > 1 && (s.handNo - 1) % BLIND_LEVEL_HANDS === 0) {
    s.sb *= 2;
    s.bb *= 2;
    log(s, `Blinds go up to ${s.sb}/${s.bb}.`);
  }
  for (const p of s.players) {
    Object.assign(p, { hole: [], bet: 0, total: 0, folded: p.chips <= 0, allIn: false, acted: false, action: '', show: false, best: null, out: p.chips <= 0 });
  }
  s.winIds = [];
  s.status = '';
  s.board = [];
  s.phase = 'betting';
  s.dealer = nextIdx(s, s.dealer, (p) => !p.out);
  s.deck = Cards.shuffle(Cards.makeDeck());
  for (let r = 0; r < 2; r++) for (const p of s.players) if (!p.out) p.hole.push(s.deck.pop());
  const live = s.players.filter((p) => !p.out).length;
  s.sbI = live === 2 ? s.dealer : nextIdx(s, s.dealer, (p) => !p.out);
  s.bbI = nextIdx(s, s.sbI, (p) => !p.out);
  log(s, `Hand #${s.handNo}. ${s.players[s.dealer].name} has the button.`);
  for (const [i, amt, label] of [[s.sbI, s.sb, 'SB'], [s.bbI, s.bb, 'BB']]) {
    const p = s.players[i];
    const a = Math.min(amt, p.chips);
    put(p, a);
    p.action = `${label} ${a}`;
  }
  s.currentBet = s.bb;
  s.minRaise = s.bb;
  continueBetting(s, nextIdx(s, s.bbI), now);
}

function roundOver(s) {
  if (inHand(s).length <= 1) return true;
  const a = actors(s);
  if (a.length === 0) return true;
  if (a.every((p) => p.acted && p.bet === s.currentBet)) return true;
  if (a.length === 1 && a[0].bet >= s.currentBet) return true;
  return false;
}

// Give the turn to the next player (starting at `from`) who still needs to act.
function continueBetting(s, from, now) {
  if (!roundOver(s)) {
    const n = s.players.length;
    for (let k = 0; k < n; k++) {
      const i = (from + k) % n;
      const p = s.players[i];
      if (!p.folded && !p.allIn && !(p.acted && p.bet === s.currentBet)) {
        s.turn = i;
        s.deadline = now + TURN_MS;
        return;
      }
    }
  }
  endStreet(s, now);
}

function endStreet(s, now) {
  s.turn = -1;
  s.deadline = null;
  while (inHand(s).length > 1 && s.board.length < 5) {
    for (const p of s.players) {
      p.bet = 0;
      p.acted = false;
      if (!p.folded && !p.allIn) p.action = '';
    }
    s.currentBet = 0;
    s.minRaise = s.bb;
    s.deck.pop(); // burn
    const k = s.board.length === 0 ? 3 : 1;
    for (let i = 0; i < k; i++) s.board.push(s.deck.pop());
    log(s, `${['Flop', 'Turn', 'River'][s.board.length - 3]}: ${s.board.map((c) => c.rank + c.suit).join(' ')}`);
    if (actors(s).length >= 2) return continueBetting(s, nextIdx(s, s.dealer), now);
    for (const p of inHand(s)) p.show = true; // all-in: run it out face up
  }
  showdown(s, now);
}

function computePots(s) {
  const P = s.players;
  const levels = [...new Set(P.filter((p) => p.total > 0).map((p) => p.total))].sort((a, b) => a - b);
  const pots = [];
  let prev = 0;
  for (const L of levels) {
    let amount = 0;
    for (const p of P) amount += Math.max(0, Math.min(p.total, L) - prev);
    const eligible = P.filter((p) => !p.folded && p.total >= L);
    const last = pots[pots.length - 1];
    if (last && (eligible.length === 0 || last.eligible.length === eligible.length)) last.amount += amount;
    else pots.push({ amount, eligible });
    prev = L;
  }
  return pots.filter((p) => p.amount > 0 && p.eligible.length > 0);
}

function seatFromButton(s, p) {
  const n = s.players.length;
  return (s.players.indexOf(p) - s.dealer - 1 + n) % n;
}

function showdown(s, now) {
  s.turn = -1;
  const contenders = inHand(s);
  if (contenders.length === 1) {
    const w = contenders[0];
    const amount = pot(s);
    w.chips += amount;
    w.action = `Wins ${amount}`;
    s.status = `${w.name} wins ${amount}. Everyone else folded.`;
  } else {
    for (const p of contenders) {
      p.show = true;
      p.best = PokerEval.best(p.hole.concat(s.board));
      p.action = p.best.name;
    }
    const won = new Map();
    const messages = [];
    const pots = computePots(s);
    pots.forEach((pt, k) => {
      const top = Math.max(...pt.eligible.map((p) => p.best.score));
      const winners = pt.eligible.filter((p) => p.best.score === top);
      winners.sort((a, b) => seatFromButton(s, a) - seatFromButton(s, b));
      const share = Math.floor(pt.amount / winners.length);
      let rem = pt.amount - share * winners.length;
      for (const w of winners) {
        const got = share + (rem-- > 0 ? 1 : 0);
        w.chips += got;
        won.set(w, (won.get(w) || 0) + got);
        for (const c of w.best.cards) if (!s.winIds.includes(c.id)) s.winIds.push(c.id);
      }
      const label = pots.length > 1 ? (k === 0 ? 'the main pot' : `side pot ${k}`) : 'the pot';
      messages.push(`${winners.map((w) => w.name).join(' & ')} ${winners.length > 1 ? 'split' : 'wins'} ${label} (${pt.amount}) with ${winners[0].best.name}`);
    });
    for (const [p, amt] of won) p.action = `Wins ${amt} · ${p.best.name}`;
    s.status = messages.join('. ') + '.';
  }
  for (const p of s.players) { p.total = 0; p.bet = 0; }
  log(s, s.status);
  s.phase = 'handover';
  s.deadline = now + HANDOVER_MS;
}

function limits(s, p) {
  const maxTo = p.bet + p.chips;
  return {
    toCall: Math.min(s.currentBet - p.bet, p.chips),
    maxTo,
    minTo: Math.min(s.currentBet + s.minRaise, maxTo),
    canRaise: maxTo > s.currentBet,
  };
}

function apply(s, seat, a, now) {
  const p = s.players[seat];
  const L = limits(s, p);
  const before = s.currentBet;
  if (a.type === 'fold') {
    p.folded = true;
    p.action = 'Fold';
    log(s, `${p.name} folds.`);
  } else if (a.type === 'check') {
    if (L.toCall > 0) throw new Error('You cannot check, there is a bet.');
    p.action = 'Check';
    log(s, `${p.name} checks.`);
  } else if (a.type === 'call') {
    if (L.toCall <= 0) throw new Error('Nothing to call.');
    put(p, L.toCall);
    p.action = p.allIn ? 'All-in' : 'Call';
    log(s, `${p.name} calls ${p.bet}${p.allIn ? ' (all-in)' : ''}.`);
  } else if (a.type === 'raise') {
    const to = Math.floor(Number(a.to));
    if (!L.canRaise) throw new Error('You cannot raise.');
    if (!Number.isFinite(to) || to > L.maxTo || to <= s.currentBet || (to < L.minTo && to !== L.maxTo)) {
      throw new Error(`Raise must be between ${L.minTo} and ${L.maxTo}.`);
    }
    put(p, to - p.bet);
    if (to - s.currentBet >= s.minRaise) s.minRaise = to - s.currentBet;
    for (const q of s.players) if (q !== p) q.acted = false;
    s.currentBet = to;
    p.action = p.allIn ? `All-in ${p.bet}` : `${before === 0 ? 'Bet' : 'Raise to'} ${to}`;
    log(s, `${p.name} ${before === 0 ? 'bets' : 'raises to'} ${to}${p.allIn ? ' (all-in)' : ''}.`);
  } else {
    throw new Error('Unknown action.');
  }
  p.acted = true;
  continueBetting(s, (seat + 1) % s.players.length, now);
}

export function act(s, seat, a, now) {
  if (s.phase !== 'betting' || s.turn !== seat) throw new Error('It is not your turn.');
  apply(s, seat, a, now);
}

export function advance(s, now) {
  if (!s.deadline || now < s.deadline) return false;
  if (s.phase === 'betting' && s.turn >= 0) {
    const p = s.players[s.turn];
    log(s, `${p.name} ran out of time.`);
    apply(s, s.turn, { type: limits(s, p).toCall > 0 ? 'fold' : 'check' }, now);
    return true;
  }
  if (s.phase === 'handover') {
    startHand(s, now);
    return true;
  }
  return false;
}

export function view(s, seat, now) {
  const me = s.players[seat];
  const myTurn = s.phase === 'betting' && s.turn === seat;
  let handName = '';
  if (me && !me.folded && me.hole.length && s.board.length >= 3) handName = PokerEval.best(me.hole.concat(s.board)).name;
  return {
    kind: 'poker',
    me: seat,
    phase: s.phase,
    turn: s.turn,
    dealer: s.dealer, sbI: s.sbI, bbI: s.bbI,
    sb: s.sb, bb: s.bb, handNo: s.handNo,
    board: s.board,
    pot: pot(s),
    currentBet: s.currentBet,
    players: s.players.map((p, i) => ({
      name: p.name, chips: p.chips, bet: p.bet, action: p.action,
      folded: p.folded, allIn: p.allIn, out: p.out,
      hole: i === seat || p.show ? p.hole : null,
      holeCount: p.hole.length,
    })),
    limits: myTurn ? limits(s, me) : null,
    handName,
    winIds: s.winIds,
    status: s.status,
    winner: s.winner,
    deadlineIn: s.deadline ? Math.max(0, s.deadline - now) : null,
    log: s.log.slice(-30),
  };
}
