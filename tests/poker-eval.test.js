const assert = require('node:assert/strict');
const { test } = require('node:test');
const E = require('../js/poker-eval.js');

const parse = (s) => s.split(' ').map((t) => {
  const rank = t.slice(0, -1);
  const suit = { s: '♠', h: '♥', d: '♦', c: '♣' }[t.slice(-1)];
  const value = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'].indexOf(rank) + 2;
  return { rank, suit, value, id: rank + suit };
});
const best = (s) => E.best(parse(s));

test('names every category', () => {
  assert.equal(best('As Ks Qs Js 10s 2d 3c').name, 'Royal Flush');
  assert.equal(best('9h 8h 7h 6h 5h Ad Ac').name, 'Straight Flush');
  assert.equal(best('7c 7d 7h 7s Kd 2c 3h').name, 'Four of a Kind');
  assert.equal(best('Qc Qd Qh 4s 4d 2c 9h').name, 'Full House');
  assert.equal(best('2d 8d Jd Kd 4d As Ac').name, 'Flush');
  assert.equal(best('5c 6d 7h 8s 9d Ac Kh').name, 'Straight');
  assert.equal(best('Ac 2d 3h 4s 5d Kc 9h').name, 'Straight');
  assert.equal(best('Jc Jd Jh 2s 5d 9c Kh').name, 'Three of a Kind');
  assert.equal(best('Jc Jd 2h 2s 5d 9c Kh').name, 'Two Pair');
  assert.equal(best('Jc Jd 3h 2s 5d 9c Kh').name, 'One Pair');
  assert.equal(best('Jc 7d 3h 2s 5d 9c Kh').name, 'High Card');
});

test('compares hands correctly', () => {
  const s = (h) => E.score5(parse(h));
  assert.ok(s('Ac 2d 3h 4s 5d') < s('2c 3d 4h 5s 6d'), 'wheel is the lowest straight');
  assert.ok(s('Kc Kd 9h 9s 2d') > s('Kh Ks 8h 8c Ad'), 'second pair breaks tie');
  assert.ok(s('Ac Ad 9h 7s 3d') > s('Ah As 9c 7d 2c'), 'kicker decides');
  assert.equal(s('Ac Ad 9h 7s 3d'), s('Ah As 9c 7d 3c'), 'identical ranks tie');
  assert.ok(s('3c 3d 3h 2s 2d') > s('Ac Kc Qc Jc 9c'), 'full house beats flush');
  assert.ok(s('Ac Kc Qc Jc 9c') > s('Ad Kh Qs Jd 10c'), 'flush beats straight');
});

test('best 5 of 7 uses the board', () => {
  const r = best('2c 3d Ah Kh Qh Jh 10h');
  assert.equal(r.name, 'Royal Flush');
  assert.equal(r.cards.length, 5);
});

test('equity is sensible', () => {
  const aces = E.equity(parse('As Ah'), [], 1, 1500);
  const junk = E.equity(parse('7c 2d'), [], 1, 1500);
  assert.ok(aces > 0.78 && aces < 0.9, `AA ~85% (got ${aces})`);
  assert.ok(junk > 0.25 && junk < 0.42, `72o ~35% (got ${junk})`);
  assert.equal(E.equity(parse('As Ah'), parse('Ac Ad Kh'), 3, 50), 1);
});
