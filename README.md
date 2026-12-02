# Bluff & Poker

Two card games in the browser: play with friends online, or practise solo against computer opponents.

Live: https://bluff-and-poker-cards.netlify.app

## Play online with friends

1. Open the site, choose **Play online**, enter your name and **Create room**.
2. Send the invite link (or the 4-letter code) to up to 5 friends. They open it and join.
3. The host picks Bluff or Texas Hold'em and starts. Everyone plays on their own phone or computer.

Turns have a 45-second timer (12 seconds to call a bluff) so one absent player can't stall the table.
If you close the tab, the same link puts you back in your seat.

## Play solo

Solo games run entirely in the browser. Open `index.html`, or serve the folder:

```sh
npm start        # http://localhost:8080 (solo only; online needs the Netlify function)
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
| `js/online.js` | Online client: room entry, lobby, both game tables |
| `server/bluff-engine.mjs`, `server/poker-engine.mjs` | Server-side game rules (the server deals, so nobody can see other hands) |
| `server/rooms.mjs` | Rooms, players, host controls, turn timers |
| `netlify/functions/api.mjs` | `/api/*` endpoint on Netlify Functions, rooms stored in Netlify Blobs |

Each room version is saved under its own key with create-only writes, so two moves made at the same
instant can never overwrite each other. Browsers check for updates about once a second.

```sh
npm test         # hand evaluator + room/engine tests, including random full games
npm run build    # copies the static site to public/ (Netlify runs this on deploy)
```
