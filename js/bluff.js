/*
 * Bluff (also known as "Cheat" / "I Doubt It").
 *
 * Rules used here:
 *  - The whole deck is dealt out. First to get rid of all their cards wins.
 *  - The leader of a round places 1–4 cards face down and claims a rank.
 *  - Following players must claim that same rank (1–4 cards) or pass.
 *  - After any play, other players may call "Bluff!". The cards are revealed:
 *      lie  -> the player who played takes the whole pile
 *      true -> the challenger takes the whole pile
 *    The winner of the challenge leads a new round.
 *  - If everyone else passes, the pile is discarded and the last player
 *    to play leads a new round.
 *  - You only win once your final play survives (or isn't challenged).
 */
(function (root) {
  const BOTS = [
    ['Ava', '🦊'], ['Max', '🐻'], ['Luna', '🐼'], ['Leo', '🦁'], ['Zara', '🐯'],
  ];

  class BluffGame {
    constructor(rootEl, opts = {}) {
      this.root = rootEl;
      this.onExit = opts.onExit || (() => {});
      this.alive = true;
      const n = opts.opponents ?? 3;
      this.players = [{ name: 'You', avatar: '🙂', human: true, hand: [], say: '' }];
      for (let i = 0; i < n; i++) {
        this.players.push({
          name: BOTS[i][0], avatar: BOTS[i][1], human: false, hand: [], say: '',
          bluffy: 0.3 + Math.random() * 0.35,
          suspicion: 0.75 + Math.random() * 0.6,
        });
      }
      this.pile = [];
      this.discarded = 0;
      this.currentRank = null;
      this.roundClaims = 0;
      this.lastPlay = null;
      this.turn = -1;
      this.mode = 'idle';
      this.status = '';
      this.selected = new Set();
      this.claimRank = 'A';
      this.reveal = null;
      this.pending = null;

      this.deal();
      this.build();
      this.render();
      this.run().catch((e) => { if (!(e instanceof UI.Aborted)) console.error(e); });
    }

    get me() { return this.players[0]; }
    destroy() { this.alive = false; }
    next(i) { return (i + 1) % this.players.length; }

    async wait(ms) {
      await UI.sleep(ms);
      if (!this.alive) throw new UI.Aborted();
    }

    deal() {
      const deck = Cards.shuffle(Cards.makeDeck());
      deck.forEach((c, i) => this.players[i % this.players.length].hand.push(c));
      this.players.forEach((p) => Cards.sortByValue(p.hand));
    }

    // ---------------------------------------------------------------- flow

    async run() {
      let turn = Math.floor(Math.random() * this.players.length);
      let passes = 0;
      this.log(`<b>${this.players[turn].name}</b> ${this.players[turn].human ? 'lead' : 'leads'} the first round.`);

      while (this.alive) {
        this.turn = turn;
        const p = this.players[turn];
        const leading = this.currentRank === null;
        this.status = p.human ? '' : `${p.name} is thinking…`;
        this.render();

        const action = p.human ? await this.humanTurn() : await this.botTurn(p, leading);

        if (action.pass) {
          this.say(turn, 'Pass');
          this.log(`${p.name} ${p.human ? 'pass' : 'passes'}.`);
          passes++;
          if (passes >= this.players.length - 1) {
            const leader = this.lastPlay.player;
            await this.wait(700);
            this.log(`Everyone passed — ${this.pile.length} cards are discarded. <b>${this.players[leader].name}</b> ${leader === 0 ? 'lead' : 'leads'} a new round.`);
            this.discarded += this.pile.length;
            this.newRound();
            passes = 0;
            turn = leader;
            this.render();
            await this.wait(900);
            continue;
          }
          turn = this.next(turn);
          await this.wait(350);
          continue;
        }

        // A play.
        const { cards, rank } = action;
        p.hand = p.hand.filter((c) => !cards.includes(c));
        this.pile.push(...cards);
        this.lastPlay = { player: turn, cards, rank, count: cards.length };
        this.currentRank = rank;
        this.roundClaims += cards.length;
        passes = 0;
        const claim = `${cards.length} × ${Cards.rankName(rank, cards.length)}`;
        this.say(turn, claim);
        this.log(`${p.name} ${p.human ? 'play' : 'plays'} <b>${claim}</b>.`);
        this.render();
        await this.wait(500);

        const challenger = await this.challengePhase(turn);

        if (challenger === null) {
          if (p.hand.length === 0) return this.finish(turn);
          turn = this.next(turn);
          continue;
        }

        // Resolve the challenge.
        const c = this.players[challenger];
        const truthful = cards.every((x) => x.rank === rank);
        const loser = truthful ? challenger : turn;
        const winner = truthful ? turn : challenger;
        this.say(challenger, 'Bluff!');
        this.reveal = { cards, truthful, text: truthful
          ? `Truth! ${c.name} ${challenger === 0 ? 'take' : 'takes'} the pile.`
          : `Caught bluffing! ${p.name} ${turn === 0 ? 'take' : 'takes'} the pile.` };
        this.status = '';
        this.mode = 'idle';
        this.render();
        await this.wait(2400);

        const taken = this.pile.length;
        this.players[loser].hand.push(...this.pile);
        Cards.sortByValue(this.players[loser].hand);
        this.log(`${c.name} ${challenger === 0 ? 'call' : 'calls'} bluff on ${p.name}: ${truthful ? 'it was <b>true</b>' : 'it was a <b>lie</b>'}. ` +
          `${this.players[loser].name} ${loser === 0 ? 'pick' : 'picks'} up ${taken} cards.`);
        this.reveal = null;
        this.newRound();
        this.render();

        if (truthful && p.hand.length === 0) return this.finish(turn);
        turn = winner;
        await this.wait(600);
      }
    }

    newRound() {
      this.pile = [];
      this.currentRank = null;
      this.roundClaims = 0;
      this.lastPlay = null;
    }

    async challengePhase(playerIdx) {
      // The human (if not the player) decides first, then the bots in seat order.
      if (playerIdx !== 0) {
        const call = await this.humanChallenge();
        if (call) return 0;
      }
      for (let k = 1; k < this.players.length; k++) {
        const i = (playerIdx + k) % this.players.length;
        if (i === 0) continue;
        await this.wait(180);
        if (this.botShouldCall(this.players[i])) return i;
      }
      return null;
    }

    finish(winner) {
      this.mode = 'over';
      this.turn = -1;
      this.render();
      const w = this.players[winner];
      this.log(`<b>${w.name} ${winner === 0 ? 'win' : 'wins'} the game!</b>`);
      UI.overlay(this.root, {
        title: winner === 0 ? '🎉 You win!' : `${w.avatar} ${w.name} wins`,
        text: winner === 0 ? 'You got rid of every card without getting caught.' : 'Better luck next time — they emptied their hand first.',
        buttons: [
          { label: 'Play again', primary: true, onClick: () => this.onExit('again') },
          { label: 'Main menu', onClick: () => this.onExit('menu') },
        ],
      });
    }

    // ---------------------------------------------------------------- bots

    groups(hand) {
      const g = {};
      for (const c of hand) (g[c.rank] = g[c.rank] || []).push(c);
      return g;
    }

    // Pick throwaway cards for a bluff: prefer ranks we hold few of.
    junk(p, exclude, k) {
      const g = this.groups(p.hand);
      const pool = p.hand
        .filter((c) => c.rank !== exclude)
        .sort((a, b) => g[a.rank].length - g[b.rank].length || Math.random() - 0.5);
      return pool.slice(0, k);
    }

    async botTurn(p, leading) {
      await this.wait(650 + Math.random() * 650);
      const g = this.groups(p.hand);

      if (leading) {
        const ranks = Object.keys(g).sort((a, b) => g[b].length - g[a].length || Math.random() - 0.5);
        const rank = ranks[0];
        const cards = g[rank].slice(0, 4);
        if (cards.length < 4 && p.hand.length > cards.length + 1 && Math.random() < p.bluffy * 0.5) {
          cards.push(...this.junk(p, rank, 1));
        }
        return { cards, rank };
      }

      const rank = this.currentRank;
      const have = (g[rank] || []).slice(0, 4);
      if (have.length) {
        const cards = have.slice();
        if (cards.length < 4 && p.hand.length > cards.length + 1 &&
            this.roundClaims + cards.length < 4 && Math.random() < p.bluffy * 0.35) {
          cards.push(...this.junk(p, rank, 1));
        }
        return { cards, rank };
      }

      // Nothing to play honestly: bluff or pass.
      const k = p.hand.length >= 3 && Math.random() < 0.3 ? 2 : 1;
      const plausible = this.roundClaims + k <= 4;
      const urge = p.bluffy + (p.hand.length <= 3 ? 0.15 : 0) - Math.min(0.2, this.pile.length * 0.01);
      if (plausible && Math.random() < urge) {
        return { cards: this.junk(p, rank, k), rank };
      }
      return { pass: true };
    }

    botShouldCall(q) {
      const lp = this.lastPlay;
      const mine = q.hand.filter((c) => c.rank === lp.rank).length;
      if (mine + lp.count > 4) return true; // provably a lie
      const claimer = this.players[lp.player];
      let prob = 0.06 + 0.11 * mine + 0.05 * (lp.count - 1);
      if (this.roundClaims + mine > 4) prob += 0.25;
      if (claimer.hand.length === 0) prob += 0.55;
      else if (claimer.hand.length <= 2) prob += 0.12;
      prob -= Math.min(0.08, this.pile.length * 0.006);
      prob *= q.suspicion;
      return Math.random() < Math.min(0.95, Math.max(0.02, prob));
    }

    // ---------------------------------------------------------------- human

    humanTurn() {
      this.mode = 'play';
      this.selected.clear();
      this.render();
      return new Promise((res) => { this.pending = res; });
    }

    humanChallenge() {
      this.mode = 'challenge';
      this.render();
      return new Promise((res) => { this.pending = res; });
    }

    resolve(value) {
      const res = this.pending;
      this.pending = null;
      this.mode = 'idle';
      if (res) res(value);
    }

    onClick(e) {
      const cardEl = e.target.closest('.hand .card.selectable');
      if (cardEl && this.mode === 'play') {
        const id = cardEl.dataset.id;
        if (this.selected.has(id)) this.selected.delete(id);
        else if (this.selected.size < 4) {
          this.selected.add(id);
          if (this.currentRank === null) this.claimRank = id.slice(0, -1);
        }
        this.render();
        return;
      }
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'play' && this.mode === 'play') {
        const cards = this.me.hand.filter((c) => this.selected.has(c.id));
        if (cards.length < 1 || cards.length > 4) return;
        const rank = this.currentRank ?? this.claimRank;
        this.selected.clear();
        this.resolve({ cards, rank });
      } else if (act === 'pass' && this.mode === 'play' && this.currentRank !== null) {
        this.selected.clear();
        this.resolve({ pass: true });
      } else if (act === 'call' && this.mode === 'challenge') {
        this.resolve(true);
      } else if (act === 'allow' && this.mode === 'challenge') {
        this.resolve(false);
      }
    }

    // ---------------------------------------------------------------- view

    say(i, text) {
      this.players[i].say = text;
      const stamp = (this.players[i].sayStamp = Date.now());
      setTimeout(() => {
        if (this.players[i].sayStamp === stamp) { this.players[i].say = ''; if (this.alive) this.render(); }
      }, 2600);
    }

    log(html) {
      const li = document.createElement('li');
      li.innerHTML = html;
      this.ref.log.prepend(li);
      while (this.ref.log.children.length > 80) this.ref.log.lastChild.remove();
    }

    build() {
      this.root.innerHTML = `
        <div class="game bluff">
          <div class="seats" data-ref="seats"></div>
          <div class="felt">
            <div class="pile-area">
              <div class="pile" data-ref="pile"></div>
              <div class="claim" data-ref="claim"></div>
            </div>
            <div class="reveal" data-ref="reveal"></div>
          </div>
          <div class="me-bar" data-ref="me"></div>
          <div class="controls" data-ref="controls"></div>
          <div class="hand" data-ref="hand"></div>
          <details class="log-wrap"><summary>Game log</summary><ol class="log" data-ref="log"></ol></details>
        </div>`;
      this.ref = UI.refs(this.root);
      this.root.querySelector('.game').addEventListener('click', (e) => this.onClick(e));
      this.root.querySelector('.game').addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('selectable')) {
          e.preventDefault();
          e.target.click();
        }
      });
      this.root.querySelector('.game').addEventListener('change', (e) => {
        if (e.target.matches('select[data-claim]')) { this.claimRank = e.target.value; this.render(); }
      });
    }

    render() {
      if (!this.alive) return;
      const { seats, pile, claim, reveal, me, controls, hand } = this.ref;

      seats.innerHTML = this.players.slice(1).map((p, k) => {
        const i = k + 1;
        const backs = Math.min(p.hand.length, 8);
        return `<div class="seat ${this.turn === i ? 'active' : ''}">
          <div class="avatar">${p.avatar}</div>
          <div class="seat-name">${p.name}</div>
          <div class="seat-sub">${p.hand.length} card${p.hand.length === 1 ? '' : 's'}</div>
          <div class="fan">${'<div class="card small back"></div>'.repeat(backs)}</div>
          ${p.say ? `<div class="bubble">${p.say}</div>` : ''}
        </div>`;
      }).join('');

      const shown = Math.min(this.pile.length, 12);
      let stack = '';
      for (let i = 0; i < shown; i++) {
        const rot = ((i * 37) % 24) - 12;
        const dx = ((i * 53) % 14) - 7;
        stack += `<div class="card back" style="transform: translate(${dx}px, ${-i * 1.5}px) rotate(${rot}deg)"></div>`;
      }
      pile.innerHTML = stack || '<div class="card slot"></div>';
      pile.setAttribute('data-count', this.pile.length);

      if (this.currentRank) {
        const lp = this.lastPlay;
        claim.innerHTML = `<div class="claim-rank">${Cards.rankName(this.currentRank)}</div>
          <div class="muted">${this.pile.length} in pile · ${this.roundClaims} claimed this round</div>
          ${lp ? `<div class="muted">Last: ${this.players[lp.player].name} — ${lp.count} card${lp.count > 1 ? 's' : ''}</div>` : ''}`;
      } else {
        claim.innerHTML = `<div class="claim-rank muted">New round</div>
          <div class="muted">The leader may claim any rank</div>
          <div class="muted">${this.discarded} cards discarded so far</div>`;
      }

      if (this.reveal) {
        reveal.innerHTML = `<div class="reveal-box ${this.reveal.truthful ? 'good' : 'bad'}">
          <div class="cards-row">${this.reveal.cards.map((c) => UI.cardHTML(c, { dim: c.rank !== this.lastPlay.rank })).join('')}</div>
          <div class="verdict">${this.reveal.text}</div></div>`;
      } else reveal.innerHTML = '';

      me.className = `me-bar ${this.turn === 0 ? 'active' : ''}`;
      me.innerHTML = `<span class="avatar">🙂</span><b>You</b><span class="muted">${this.me.hand.length} cards</span>
        ${this.me.say ? `<span class="bubble inline">${this.me.say}</span>` : ''}`;

      hand.innerHTML = this.me.hand.map((c) => UI.cardHTML(c, {
        selectable: this.mode === 'play', selected: this.selected.has(c.id),
      })).join('');
      hand.classList.toggle('dense', this.me.hand.length > 16);

      controls.innerHTML = this.controlsHTML();
    }

    controlsHTML() {
      if (this.mode === 'play') {
        const n = this.selected.size;
        const leading = this.currentRank === null;
        const rank = leading ? this.claimRank : this.currentRank;
        const label = n ? `Play ${n} as ${Cards.rankName(rank, n)}` : 'Select 1–4 cards';
        const picker = leading
          ? `<label class="claim-pick">Claim <select data-claim>${Cards.RANKS.map((r) =>
              `<option value="${r}" ${r === rank ? 'selected' : ''}>${Cards.rankName(r)}</option>`).join('')}</select></label>`
          : `<span>Claim must be <b>${Cards.rankName(rank)}</b></span>`;
        return `<div class="prompt">Your turn — ${leading ? 'you lead this round.' : 'follow or pass.'} You may lie!</div>
          <div class="row">${picker}
          <button class="primary" data-act="play" ${n ? '' : 'disabled'}>${label}</button>
          ${leading ? '' : '<button data-act="pass">Pass</button>'}</div>`;
      }
      if (this.mode === 'challenge') {
        const lp = this.lastPlay;
        const p = this.players[lp.player];
        const mine = this.me.hand.filter((c) => c.rank === lp.rank).length;
        return `<div class="prompt">${p.avatar} <b>${p.name}</b> claims <b>${lp.count} × ${Cards.rankName(lp.rank, lp.count)}</b>.
          <span class="muted">(You hold ${mine}. ${p.hand.length} cards left in their hand.)</span></div>
          <div class="row"><button class="danger" data-act="call">Bluff!</button>
          <button data-act="allow">Believe it</button></div>`;
      }
      if (this.mode === 'over') return '<div class="prompt">Game over.</div>';
      return `<div class="prompt muted">${this.status || '&nbsp;'}</div>`;
    }
  }

  root.BluffGame = BluffGame;
})(this);
