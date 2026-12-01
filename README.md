# Bluff & Poker

Two card games in the browser — you against computer opponents. No build step and no dependencies.

## Play

Open `index.html` in a browser, or serve the folder:

```sh
npm start        # http://localhost:8080
```

## Games

**Bluff** (a.k.a. Cheat / I Doubt It) — 2–5 opponents
- All 52 cards are dealt. Empty your hand to win.
- The round leader plays 1–4 cards face down and claims a rank; others must claim the same rank or pass.
- After any play anyone may call **Bluff!** — a liar takes the pile; a wrong accuser takes it instead. The winner of the challenge leads the next round.
- If everyone passes, the pile is discarded and the last player to play leads.
- Bots track what they hold (e.g. if they hold 2 Kings, a claim of 3 Kings must be a lie) and each has its own bluffing and suspicion levels.

**Texas Hold'em** — 1–5 opponents, no-limit
- Blinds 10/20, doubling every 10 hands. Supports all-ins and side pots.
- Bots estimate their odds of winning by simulating the rest of the hand (Monte Carlo) and compare them to the pot odds. Each bot plays loose or tight, and passive or aggressive, to its own degree.

## Code

| File | Purpose |
| --- | --- |
| `js/cards.js` | Deck, shuffle, card names |
| `js/poker-eval.js` | Hand evaluator (best 5 of 7) and equity simulation |
| `js/bluff.js` | Bluff game engine, bots and UI |
| `js/poker.js` | Hold'em engine, betting, side pots, bots and UI |
| `js/ui.js`, `js/app.js` | Shared helpers and menu navigation |

```sh
npm test         # hand-evaluator tests (Node 18+)
```
