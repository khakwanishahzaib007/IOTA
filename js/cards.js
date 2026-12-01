/* Shared deck utilities (works in the browser and in Node for tests). */
(function (root) {
  const SUITS = ['♠', '♥', '♦', '♣'];
  const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const RANK_VALUE = Object.fromEntries(RANKS.map((r, i) => [r, i + 2]));

  function makeDeck() {
    const deck = [];
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        deck.push({ rank, suit, value: RANK_VALUE[rank], id: rank + suit });
      }
    }
    return deck;
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function sortByValue(cards) {
    return cards.sort((a, b) => a.value - b.value || SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit));
  }

  const NAMES = { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack' };
  function rankName(rank, n = 2) {
    const base = NAMES[rank] || rank;
    return n === 1 ? base : base + 's';
  }

  const isRed = (c) => c.suit === '♥' || c.suit === '♦';

  const api = { SUITS, RANKS, RANK_VALUE, makeDeck, shuffle, sortByValue, rankName, isRed };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Cards = api;
})(this);
