/* Poker hand evaluation + Monte Carlo equity (browser and Node). */
(function (root) {
  const Cards = (typeof module !== 'undefined' && module.exports) ? require('./cards.js') : root.Cards;

  const CATEGORY_NAMES = [
    'High Card', 'One Pair', 'Two Pair', 'Three of a Kind', 'Straight',
    'Flush', 'Full House', 'Four of a Kind', 'Straight Flush',
  ];
  const BASE = 15 ** 5;

  // Score exactly five cards. Higher score = better hand.
  function score5(cards) {
    const vals = cards.map((c) => c.value).sort((a, b) => b - a);
    const flush = cards.every((c) => c.suit === cards[0].suit);
    const counts = {};
    for (const v of vals) counts[v] = (counts[v] || 0) + 1;
    const groups = Object.entries(counts)
      .map(([v, n]) => [n, +v])
      .sort((a, b) => b[0] - a[0] || b[1] - a[1]);

    let straightHigh = 0;
    if (groups.length === 5) {
      if (vals[0] - vals[4] === 4) straightHigh = vals[0];
      else if (vals[0] === 14 && vals[1] === 5) straightHigh = 5; // wheel A-2-3-4-5
    }

    let cat;
    let kick;
    if (straightHigh && flush) { cat = 8; kick = [straightHigh]; }
    else if (groups[0][0] === 4) { cat = 7; kick = groups.map((g) => g[1]); }
    else if (groups[0][0] === 3 && groups[1][0] === 2) { cat = 6; kick = groups.map((g) => g[1]); }
    else if (flush) { cat = 5; kick = vals; }
    else if (straightHigh) { cat = 4; kick = [straightHigh]; }
    else if (groups[0][0] === 3) { cat = 3; kick = groups.map((g) => g[1]); }
    else if (groups[0][0] === 2 && groups[1][0] === 2) { cat = 2; kick = groups.map((g) => g[1]); }
    else if (groups[0][0] === 2) { cat = 1; kick = groups.map((g) => g[1]); }
    else { cat = 0; kick = vals; }

    let score = cat;
    for (let i = 0; i < 5; i++) score = score * 15 + (kick[i] || 0);
    return score;
  }

  function categoryOf(score) {
    return Math.floor(score / BASE);
  }

  function nameOf(score) {
    const cat = categoryOf(score);
    if (cat === 8 && Math.floor(score / 15 ** 4) % 15 === 14) return 'Royal Flush';
    return CATEGORY_NAMES[cat];
  }

  // Best five-card hand from 5–7 cards.
  function best(cards) {
    const n = cards.length;
    let bestScore = -1;
    let bestCards = null;
    for (let a = 0; a < n - 4; a++)
      for (let b = a + 1; b < n - 3; b++)
        for (let c = b + 1; c < n - 2; c++)
          for (let d = c + 1; d < n - 1; d++)
            for (let e = d + 1; e < n; e++) {
              const hand = [cards[a], cards[b], cards[c], cards[d], cards[e]];
              const s = score5(hand);
              if (s > bestScore) { bestScore = s; bestCards = hand; }
            }
    return { score: bestScore, cards: bestCards, name: nameOf(bestScore), category: categoryOf(bestScore) };
  }

  function bestScore(cards) {
    return best(cards).score;
  }

  // Probability-weighted share of the pot vs `numOpp` random hands.
  function equity(hole, board, numOpp, iterations = 250) {
    if (numOpp <= 0) return 1;
    const used = new Set([...hole, ...board].map((c) => c.id));
    const rest = Cards.makeDeck().filter((c) => !used.has(c.id));
    const needBoard = 5 - board.length;
    const need = needBoard + numOpp * 2;
    let total = 0;
    for (let it = 0; it < iterations; it++) {
      for (let i = 0; i < need; i++) {
        const j = i + Math.floor(Math.random() * (rest.length - i));
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      const fullBoard = board.concat(rest.slice(0, needBoard));
      const mine = bestScore(hole.concat(fullBoard));
      let lost = false;
      let ties = 0;
      for (let o = 0; o < numOpp; o++) {
        const k = needBoard + o * 2;
        const s = bestScore([rest[k], rest[k + 1]].concat(fullBoard));
        if (s > mine) { lost = true; break; }
        if (s === mine) ties++;
      }
      if (!lost) total += 1 / (ties + 1);
    }
    return total / iterations;
  }

  const api = { score5, best, bestScore, equity, nameOf, categoryOf, CATEGORY_NAMES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PokerEval = api;
})(this);
