// Server-side Bluff for human players. Pure state machine: no I/O, no timers.
// Time-based steps (challenge window, turn timeout) run lazily in advance().
import Cards from '../js/cards.js';

export const TURN_MS = 45_000;
export const CHALLENGE_MS = 12_000;

const name = (s, seat) => s.players[seat].name;
const next = (s, i) => (i + 1) % s.players.length;

function log(s, text) {
  s.log.push(text);
  if (s.log.length > 40) s.log.shift();
}

export function create(players, now) {
  const deck = Cards.shuffle(Cards.makeDeck());
  const s = {
    kind: 'bluff',
    players: players.map((p) => ({ id: p.id, name: p.name, hand: [] })),
    turn: Math.floor(Math.random() * players.length),
    pile: [],
    currentRank: null,
    roundClaims: 0,
    lastPlay: null,
    passes: 0,
    phase: 'play',
    challenge: null,
    deadline: now + TURN_MS,
    reveal: null,
    log: [],
    winner: null,
    discarded: 0,
  };
  deck.forEach((c, i) => s.players[i % s.players.length].hand.push(c));
  s.players.forEach((p) => Cards.sortByValue(p.hand));
  log(s, `${name(s, s.turn)} leads the first round.`);
  return s;
}

function newRound(s) {
  s.pile = [];
  s.currentRank = null;
  s.roundClaims = 0;
  s.lastPlay = null;
  s.passes = 0;
}

function startTurn(s, seat, now) {
  s.turn = seat;
  s.phase = 'play';
  s.challenge = null;
  s.deadline = now + TURN_MS;
}

function play(s, seat, ids, rank, now) {
  const p = s.players[seat];
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 4) throw new Error('Play 1 to 4 cards.');
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate cards.');
  const cards = ids.map((id) => p.hand.find((c) => c.id === id));
  if (cards.some((c) => !c)) throw new Error('You do not hold those cards.');
  if (s.currentRank !== null) rank = s.currentRank;
  if (!Cards.RANKS.includes(rank)) throw new Error('Pick a rank to claim.');
  p.hand = p.hand.filter((c) => !ids.includes(c.id));
  s.pile.push(...cards);
  s.lastPlay = { seat, cards, rank, count: cards.length };
  s.currentRank = rank;
  s.roundClaims += cards.length;
  s.passes = 0;
  log(s, `${p.name} plays ${cards.length} × ${Cards.rankName(rank, cards.length)}.`);
  s.phase = 'challenge';
  s.challenge = { believed: [] };
  s.deadline = now + CHALLENGE_MS;
}

function pass(s, seat, now) {
  if (s.currentRank === null) throw new Error('The leader cannot pass.');
  log(s, `${name(s, seat)} passes.`);
  s.passes++;
  if (s.passes >= s.players.length - 1) {
    const leader = s.lastPlay.seat;
    log(s, `Everyone passed: ${s.pile.length} cards discarded. ${name(s, leader)} leads.`);
    s.discarded += s.pile.length;
    newRound(s);
    startTurn(s, leader, now);
  } else {
    startTurn(s, next(s, seat), now);
  }
}

function noChallenge(s, now) {
  const lp = s.lastPlay;
  if (s.players[lp.seat].hand.length === 0) return finish(s, lp.seat);
  startTurn(s, next(s, lp.seat), now);
}

function callBluff(s, caller, now) {
  const lp = s.lastPlay;
  const truthful = lp.cards.every((c) => c.rank === lp.rank);
  const loser = truthful ? caller : lp.seat;
  const winner = truthful ? lp.seat : caller;
  const taken = s.pile.length;
  s.players[loser].hand.push(...s.pile);
  Cards.sortByValue(s.players[loser].hand);
  s.reveal = {
    id: (s.reveal?.id || 0) + 1,
    caller: name(s, caller),
    player: name(s, lp.seat),
    cards: lp.cards,
    rank: lp.rank,
    truthful,
    loser: name(s, loser),
    taken,
  };
  log(s, `${name(s, caller)} calls bluff on ${name(s, lp.seat)}: it was ${truthful ? 'TRUE' : 'a LIE'}. ${name(s, loser)} picks up ${taken} cards.`);
  newRound(s);
  if (truthful && s.players[lp.seat].hand.length === 0) return finish(s, lp.seat);
  startTurn(s, winner, now);
}

function finish(s, seat) {
  s.phase = 'over';
  s.winner = seat;
  s.turn = -1;
  s.deadline = null;
  log(s, `${name(s, seat)} wins the game!`);
}

export function act(s, seat, a, now) {
  if (s.phase === 'over') throw new Error('The game is over.');
  switch (a.type) {
    case 'play':
      if (s.phase !== 'play' || s.turn !== seat) throw new Error('It is not your turn.');
      return play(s, seat, a.cards, a.rank, now);
    case 'pass':
      if (s.phase !== 'play' || s.turn !== seat) throw new Error('It is not your turn.');
      return pass(s, seat, now);
    case 'call':
      if (s.phase !== 'challenge' || seat === s.lastPlay.seat) throw new Error('Too late: that play was already settled.');
      return callBluff(s, seat, now);
    case 'believe':
      if (s.phase !== 'challenge' || seat === s.lastPlay.seat) throw new Error('Too late: that play was already settled.');
      if (!s.challenge.believed.includes(seat)) s.challenge.believed.push(seat);
      if (s.challenge.believed.length >= s.players.length - 1) noChallenge(s, now);
      return;
    default:
      throw new Error('Unknown action.');
  }
}

// Apply any steps whose time has come. Returns true if the state changed.
export function advance(s, now) {
  if (!s.deadline || now < s.deadline || s.phase === 'over') return false;
  if (s.phase === 'challenge') {
    noChallenge(s, now);
  } else if (s.phase === 'play') {
    const p = s.players[s.turn];
    log(s, `${p.name} ran out of time.`);
    if (s.currentRank === null) play(s, s.turn, [p.hand[0].id], p.hand[0].rank, now);
    else pass(s, s.turn, now);
  }
  return true;
}

export function view(s, seat, now) {
  const lp = s.lastPlay;
  return {
    kind: 'bluff',
    me: seat,
    phase: s.phase,
    turn: s.turn,
    players: s.players.map((p, i) => ({
      name: p.name,
      count: p.hand.length,
      believed: s.challenge?.believed.includes(i) || false,
    })),
    hand: seat >= 0 ? s.players[seat].hand : [],
    pileCount: s.pile.length,
    currentRank: s.currentRank,
    roundClaims: s.roundClaims,
    lastPlay: lp ? { seat: lp.seat, rank: lp.rank, count: lp.count } : null,
    myCountOfRank: lp && seat >= 0 ? s.players[seat].hand.filter((c) => c.rank === lp.rank).length : 0,
    canChallenge: s.phase === 'challenge' && seat >= 0 && seat !== lp.seat && !s.challenge.believed.includes(seat),
    reveal: s.reveal,
    discarded: s.discarded,
    winner: s.winner,
    deadlineIn: s.deadline ? Math.max(0, s.deadline - now) : null,
    log: s.log.slice(-25),
  };
}
