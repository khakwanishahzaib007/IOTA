/*
 * No-limit Texas Hold'em against computer opponents.
 * Supports blinds that rise over time, all-ins and side pots.
 */
(function (root) {
  const BOTS = [
    ['Ava', '🦊', { loose: 0.6, aggr: 0.7 }],
    ['Max', '🐻', { loose: 0.3, aggr: 0.3 }],
    ['Luna', '🐼', { loose: 0.5, aggr: 0.5 }],
    ['Leo', '🦁', { loose: 0.8, aggr: 0.8 }],
    ['Zara', '🐯', { loose: 0.2, aggr: 0.6 }],
  ];
  const BLIND_LEVEL_HANDS = 10;

  class PokerGame {
    constructor(rootEl, opts = {}) {
      this.root = rootEl;
      this.onExit = opts.onExit || (() => {});
      this.alive = true;
      const n = opts.opponents ?? 3;
      const chips = opts.chips ?? 1000;
      this.players = [{ name: 'You', avatar: '🙂', human: true, chips }];
      for (let i = 0; i < n; i++) {
        this.players.push({ name: BOTS[i][0], avatar: BOTS[i][1], human: false, chips, style: BOTS[i][2] });
      }
      for (const p of this.players) Object.assign(p, { hole: [], bet: 0, total: 0, folded: true, allIn: false, acted: false, action: '', show: false });
      this.sb = 10;
      this.bb = 20;
      this.dealer = Math.floor(Math.random() * this.players.length);
      this.handNo = 0;
      this.board = [];
      this.currentBet = 0;
      this.minRaise = this.bb;
      this.turn = -1;
      this.mode = 'idle';
      this.status = '';
      this.winIds = new Set();
      this.raiseTo = null;
      this.pending = null;
      this.build();
      this.render();
      this.run().catch((e) => { if (!(e instanceof UI.Aborted)) console.error(e); });
    }

    get me() { return this.players[0]; }
    destroy() { this.alive = false; }

    async wait(ms) {
      await UI.sleep(ms);
      if (!this.alive) throw new UI.Aborted();
    }

    nextIdx(i, pred = () => true) {
      const n = this.players.length;
      for (let k = 1; k <= n; k++) {
        const j = (i + k) % n;
        if (pred(this.players[j])) return j;
      }
      return -1;
    }

    inHand() { return this.players.filter((p) => !p.folded); }
    actors() { return this.players.filter((p) => !p.folded && !p.allIn); }
    pot() { return this.players.reduce((s, p) => s + p.total, 0); }

    // ---------------------------------------------------------------- flow

    async run() {
      while (this.alive) {
        if (this.me.chips <= 0) return this.finish(false);
        if (this.players.filter((p) => p.chips > 0).length === 1) return this.finish(true);
        this.handNo++;
        if (this.handNo > 1 && (this.handNo - 1) % BLIND_LEVEL_HANDS === 0) {
          this.sb *= 2;
          this.bb *= 2;
          this.log(`<b>Blinds go up to ${this.sb}/${this.bb}.</b>`);
        }
        await this.playHand();
        if (this.me.chips <= 0 || this.players.filter((p) => p.chips > 0).length === 1) {
          await this.wait(1500);
          continue;
        }
        this.mode = 'next';
        this.render();
        await new Promise((res) => { this.pending = res; });
      }
    }

    async playHand() {
      const P = this.players;
      for (const p of P) {
        Object.assign(p, { hole: [], bet: 0, total: 0, folded: p.chips <= 0, allIn: false, acted: false, action: '', show: false, best: null });
        p.out = p.chips <= 0;
      }
      this.winIds = new Set();
      this.board = [];
      this.dealer = this.nextIdx(this.dealer, (p) => !p.out);
      this.deck = Cards.shuffle(Cards.makeDeck());
      for (let r = 0; r < 2; r++) for (const p of P) if (!p.out) p.hole.push(this.deck.pop());

      const live = P.filter((p) => !p.out).length;
      const sbI = live === 2 ? this.dealer : this.nextIdx(this.dealer, (p) => !p.out);
      const bbI = this.nextIdx(sbI, (p) => !p.out);
      this.sbI = sbI;
      this.bbI = bbI;
      this.log(`<hr>Hand #${this.handNo} — ${P[this.dealer].name} ${this.dealer === 0 ? 'have' : 'has'} the button.`);
      this.post(P[sbI], this.sb, 'SB');
      this.post(P[bbI], this.bb, 'BB');
      this.currentBet = this.bb;
      this.minRaise = this.bb;
      this.status = '';
      this.render();
      await this.wait(500);

      await this.bettingRound(this.nextIdx(bbI));

      const streets = [['Flop', 3], ['Turn', 1], ['River', 1]];
      for (const [name, k] of streets) {
        if (this.inHand().length <= 1) break;
        for (const p of P) {
          p.bet = 0;
          p.acted = false;
          if (!p.folded && !p.allIn) p.action = '';
        }
        this.currentBet = 0;
        this.minRaise = this.bb;
        this.turn = -1;
        this.deck.pop(); // burn
        for (let i = 0; i < k; i++) this.board.push(this.deck.pop());
        this.log(`${name}: ${this.board.map((c) => c.rank + c.suit).join(' ')}`);
        if (this.actors().length < 2) for (const p of this.inHand()) p.show = true; // all-in run-out
        this.render();
        await this.wait(this.actors().length < 2 ? 1300 : 700);
        if (this.actors().length >= 2) await this.bettingRound(this.nextIdx(this.dealer));
      }
      await this.showdown();
    }

    post(p, amount, label) {
      const amt = Math.min(amount, p.chips);
      this.put(p, amt);
      p.action = `${label} ${amt}`;
      this.log(`${p.name} ${p.human ? 'post' : 'posts'} ${label === 'SB' ? 'small' : 'big'} blind ${amt}.`);
    }

    put(p, amt) {
      p.chips -= amt;
      p.bet += amt;
      p.total += amt;
      if (p.chips === 0) p.allIn = true;
    }

    async bettingRound(start) {
      let idx = start;
      while (this.alive) {
        if (this.inHand().length <= 1) return;
        const actors = this.actors();
        if (actors.length === 0) return;
        if (actors.every((p) => p.acted && p.bet === this.currentBet)) return;
        if (actors.length === 1 && actors[0].bet >= this.currentBet) return;

        const p = this.players[idx];
        if (!p.folded && !p.allIn && !(p.acted && p.bet === this.currentBet)) {
          this.turn = idx;
          this.status = p.human ? '' : `${p.name} is thinking…`;
          this.render();
          const action = p.human ? await this.humanAct() : await this.botAct(p);
          this.apply(p, action);
          this.render();
          await this.wait(250);
        }
        idx = (idx + 1) % this.players.length;
      }
    }

    apply(p, a) {
      const before = this.currentBet;
      if (a.type === 'fold') {
        p.folded = true;
        p.action = 'Fold';
      } else if (a.type === 'check') {
        p.action = 'Check';
      } else if (a.type === 'call') {
        this.put(p, Math.min(this.currentBet - p.bet, p.chips));
        p.action = p.allIn ? 'All-in' : 'Call';
      } else if (a.type === 'raise') {
        const to = Math.min(a.to, p.bet + p.chips);
        const raiseBy = to - this.currentBet;
        this.put(p, to - p.bet);
        if (raiseBy >= this.minRaise) this.minRaise = raiseBy;
        if (to > this.currentBet) {
          for (const q of this.players) if (q !== p) q.acted = false;
          this.currentBet = to;
        }
        p.action = p.allIn ? `All-in ${p.bet}` : `${before === 0 ? 'Bet' : 'Raise to'} ${to}`;
      }
      p.acted = true;
      const verb = { fold: 'folds', check: 'checks', call: 'calls', raise: before === 0 ? 'bets' : 'raises to' }[a.type];
      const amt = a.type === 'raise' ? ` ${p.bet}` : a.type === 'call' ? ` ${p.bet}` : '';
      this.log(`${p.name} ${p.human ? verb.replace(/s( |$)/, '$1') : verb}${amt}${p.allIn ? ' (all-in)' : ''}.`);
    }

    computePots() {
      const P = this.players;
      const levels = [...new Set(P.filter((p) => p.total > 0).map((p) => p.total))].sort((a, b) => a - b);
      const pots = [];
      let prev = 0;
      for (const L of levels) {
        let amount = 0;
        for (const p of P) amount += Math.max(0, Math.min(p.total, L) - prev);
        const eligible = P.filter((p) => !p.folded && p.total >= L);
        const last = pots[pots.length - 1];
        if (eligible.length === 0 && last) last.amount += amount;
        else if (last && last.eligible.length === eligible.length) last.amount += amount; // same contenders
        else pots.push({ amount, eligible });
        prev = L;
      }
      return pots.filter((p) => p.amount > 0 && p.eligible.length > 0);
    }

    async showdown() {
      this.turn = -1;
      const contenders = this.inHand();
      if (contenders.length === 1) {
        const w = contenders[0];
        const amount = this.pot();
        w.chips += amount;
        for (const p of this.players) { p.total = 0; p.bet = 0; }
        w.action = `Wins ${amount}`;
        this.status = `${w.name} ${w.human ? 'win' : 'wins'} ${amount} — everyone else folded.`;
        this.log(`<b>${this.status}</b>`);
        this.render();
        return;
      }

      for (const p of contenders) {
        p.show = true;
        p.best = PokerEval.best(p.hole.concat(this.board));
        p.action = p.best.name;
      }
      const pots = this.computePots();
      const messages = [];
      pots.forEach((pot, k) => {
        const top = Math.max(...pot.eligible.map((p) => p.best.score));
        const winners = pot.eligible.filter((p) => p.best.score === top);
        // Odd chips go to the first winner left of the button.
        winners.sort((a, b) => this.seatFromButton(a) - this.seatFromButton(b));
        const share = Math.floor(pot.amount / winners.length);
        let rem = pot.amount - share * winners.length;
        for (const w of winners) {
          const got = share + (rem-- > 0 ? 1 : 0);
          w.chips += got;
          w.won = (w.won || 0) + got;
          for (const c of w.best.cards) this.winIds.add(c.id);
        }
        const label = pots.length > 1 ? (k === 0 ? 'main pot' : `side pot ${k}`) : 'the pot';
        const names = winners.map((w) => w.name).join(' & ');
        const verb = winners.length > 1 ? 'split' : winners[0].human ? 'win' : 'wins';
        messages.push(`${names} ${verb} ${label} (${pot.amount}) with ${winners[0].best.name}`);
      });
      for (const p of this.players) { if (p.won) p.action = `Wins ${p.won} · ${p.best.name}`; p.won = 0; p.total = 0; p.bet = 0; }
      this.status = messages.join('. ') + '.';
      this.log(`<b>${this.status}</b>`);
      this.render();
      await this.wait(400);
    }

    seatFromButton(p) {
      const n = this.players.length;
      return (this.players.indexOf(p) - this.dealer - 1 + n) % n;
    }

    finish(won) {
      this.mode = 'over';
      this.render();
      UI.overlay(this.root, {
        title: won ? '🏆 You won the table!' : '💸 You are out of chips',
        text: won ? `You took every chip in ${this.handNo} hands.` : `You lasted ${this.handNo} hands. Shuffle up and try again?`,
        buttons: [
          { label: 'Play again', primary: true, onClick: () => this.onExit('again') },
          { label: 'Main menu', onClick: () => this.onExit('menu') },
        ],
      });
    }

    // ---------------------------------------------------------------- bots

    async botAct(p) {
      await this.wait(550 + Math.random() * 700);
      const opp = this.inHand().length - 1;
      const eq = PokerEval.equity(p.hole, this.board, opp, 220);
      const toCall = this.currentBet - p.bet;
      const pot = this.pot();
      const potOdds = toCall > 0 ? toCall / (pot + toCall) : 0;
      const rel = eq * (opp + 1); // 1.0 = average hand at this table
      const s = p.style;
      const r = Math.random();
      const maxTo = p.bet + p.chips;
      const canRaise = maxTo > this.currentBet;
      const minTo = Math.min(this.currentBet + this.minRaise, maxTo);
      const sizeTo = (f) => {
        const raw = this.currentBet + Math.max(this.minRaise, pot * f);
        return Math.max(minTo, Math.min(maxTo, Math.round(raw / 5) * 5));
      };
      // Don't keep re-raising forever with marginal hands.
      const raisesSeen = this.currentBet / this.bb;

      if (canRaise && rel > 1.9 - s.aggr * 0.4 && r < 0.7 + s.aggr * 0.25) {
        return { type: 'raise', to: sizeTo(0.5 + Math.random() * 0.7) };
      }
      if (canRaise && rel > 1.35 && raisesSeen < 6 && r < 0.12 + 0.25 * s.aggr) {
        return { type: 'raise', to: sizeTo(0.5) };
      }
      if (canRaise && toCall === 0 && r < 0.05 + 0.1 * s.aggr) {
        return { type: 'raise', to: sizeTo(0.4 + Math.random() * 0.4) }; // bluff / probe
      }
      if (toCall === 0) return { type: 'check' };
      if (eq >= potOdds * (1.15 - s.loose * 0.35)) return { type: 'call' };
      if (this.board.length === 0 && toCall <= this.bb && rel > 0.75 - s.loose * 0.3) return { type: 'call' };
      if (r < 0.03 * s.loose) return { type: 'call' };
      return { type: 'fold' };
    }

    // ---------------------------------------------------------------- human

    humanAct() {
      this.mode = 'act';
      this.raiseTo = null;
      this.render();
      return new Promise((res) => { this.pending = res; });
    }

    resolve(v) {
      const res = this.pending;
      this.pending = null;
      this.mode = 'idle';
      if (res) res(v);
    }

    limits() {
      const p = this.me;
      const maxTo = p.bet + p.chips;
      return {
        toCall: Math.min(this.currentBet - p.bet, p.chips),
        maxTo,
        minTo: Math.min(this.currentBet + this.minRaise, maxTo),
        canRaise: maxTo > this.currentBet,
      };
    }

    onClick(e) {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'next' && this.mode === 'next') return this.resolve();
      if (this.mode !== 'act') return;
      const L = this.limits();
      if (act === 'fold') this.resolve({ type: 'fold' });
      else if (act === 'call') this.resolve({ type: L.toCall > 0 ? 'call' : 'check' });
      else if (act === 'raise' && L.canRaise) this.resolve({ type: 'raise', to: this.raiseTo });
      else if (act === 'allin' && L.canRaise) this.resolve({ type: 'raise', to: L.maxTo });
      else if (act.startsWith('size-')) {
        const f = parseFloat(act.slice(5));
        const want = this.currentBet + Math.max(this.minRaise, Math.round(this.pot() * f));
        this.setRaise(want);
      }
    }

    setRaise(v) {
      const L = this.limits();
      this.raiseTo = Math.max(L.minTo, Math.min(L.maxTo, Math.round(v)));
      const slider = this.root.querySelector('input[data-raise]');
      if (slider) slider.value = this.raiseTo;
      const b = this.root.querySelector('button[data-act="raise"]');
      if (b) b.textContent = `${this.currentBet === 0 ? 'Bet' : 'Raise to'} ${this.raiseTo}`;
    }

    // ---------------------------------------------------------------- view

    log(html) {
      const li = document.createElement('li');
      li.innerHTML = html;
      this.ref.log.prepend(li);
      while (this.ref.log.children.length > 120) this.ref.log.lastChild.remove();
    }

    build() {
      this.root.innerHTML = `
        <div class="game poker">
          <div class="seats" data-ref="seats"></div>
          <div class="felt">
            <div class="board" data-ref="board"></div>
            <div class="pot" data-ref="pot"></div>
            <div class="status" data-ref="status"></div>
          </div>
          <div class="me-bar" data-ref="me"></div>
          <div class="hand hole" data-ref="hand"></div>
          <div class="controls" data-ref="controls"></div>
          <details class="log-wrap"><summary>Hand history</summary><ol class="log" data-ref="log"></ol></details>
        </div>`;
      this.ref = UI.refs(this.root);
      const g = this.root.querySelector('.game');
      g.addEventListener('click', (e) => this.onClick(e));
      g.addEventListener('input', (e) => {
        if (e.target.matches('input[data-raise]')) this.setRaise(+e.target.value);
      });
    }

    badges(i) {
      const b = [];
      if (i === this.dealer) b.push('<span class="badge dealer">D</span>');
      if (this.handNo && i === this.sbI && this.players.filter((p) => !p.out).length > 2) b.push('<span class="badge">SB</span>');
      if (this.handNo && i === this.bbI) b.push('<span class="badge">BB</span>');
      return b.join('');
    }

    render() {
      if (!this.alive) return;
      const { seats, board, pot, status, me, hand, controls } = this.ref;

      seats.innerHTML = this.players.slice(1).map((p, k) => {
        const i = k + 1;
        const cards = p.out ? '' : p.hole.map((c) => UI.cardHTML(c, { small: true, faceDown: !p.show, win: this.winIds.has(c.id) })).join('');
        return `<div class="seat ${this.turn === i ? 'active' : ''} ${p.folded ? 'folded' : ''} ${p.out ? 'out' : ''}">
          <div class="avatar">${p.avatar}</div>
          <div class="seat-name">${p.name} ${this.badges(i)}</div>
          <div class="seat-sub">${p.out ? 'Busted' : `💰 ${p.chips}`}</div>
          <div class="fan">${cards}</div>
          <div class="seat-action">${p.action || '&nbsp;'}</div>
          ${p.bet > 0 ? `<div class="chip-bet">${p.bet}</div>` : ''}
        </div>`;
      }).join('');

      let b = this.board.map((c) => UI.cardHTML(c, { win: this.winIds.has(c.id) })).join('');
      for (let i = this.board.length; i < 5; i++) b += UI.slotHTML();
      board.innerHTML = b;
      pot.innerHTML = `Pot <b>${this.pot()}</b> <span class="muted">· Blinds ${this.sb}/${this.bb} · Hand #${this.handNo}</span>`;
      status.textContent = this.status;

      const m = this.me;
      let handName = '';
      if (m.hole.length && !m.folded && this.board.length >= 3) handName = PokerEval.best(m.hole.concat(this.board)).name;
      me.className = `me-bar ${this.turn === 0 ? 'active' : ''} ${m.folded && !m.out ? 'folded' : ''}`;
      me.innerHTML = `<span class="avatar">🙂</span><b>You</b> ${this.badges(0)}
        <span>💰 ${m.chips}</span>
        ${m.bet > 0 ? `<span class="chip-bet inline">${m.bet}</span>` : ''}
        ${m.action ? `<span class="muted">${m.action}</span>` : ''}
        ${handName ? `<span class="hand-name">${handName}</span>` : ''}`;
      hand.innerHTML = m.hole.map((c) => UI.cardHTML(c, { win: this.winIds.has(c.id), dim: m.folded })).join('');

      controls.innerHTML = this.controlsHTML();
    }

    controlsHTML() {
      if (this.mode === 'next') {
        return `<div class="row"><button class="primary" data-act="next">Deal next hand</button></div>`;
      }
      if (this.mode !== 'act') return `<div class="prompt muted">${this.turn > 0 ? `${this.players[this.turn].name} is thinking…` : '&nbsp;'}</div>`;
      const L = this.limits();
      if (this.raiseTo == null) this.raiseTo = L.minTo;
      const callLabel = L.toCall > 0 ? `Call ${L.toCall}${L.toCall >= this.me.chips ? ' (all-in)' : ''}` : 'Check';
      const raiseRow = L.canRaise && L.maxTo > L.minTo ? `
        <div class="row raise-row">
          <input type="range" data-raise min="${L.minTo}" max="${L.maxTo}" step="5" value="${this.raiseTo}" aria-label="Raise amount">
          <button data-act="size-0.5">½ pot</button>
          <button data-act="size-1">Pot</button>
        </div>` : '';
      return `<div class="prompt">Your move${L.toCall > 0 ? ` — <b>${L.toCall}</b> to call` : ''}.</div>
        <div class="row">
          ${L.toCall > 0 ? '<button class="danger" data-act="fold">Fold</button>' : ''}
          <button data-act="call">${callLabel}</button>
          ${L.canRaise && L.maxTo > L.minTo ? `<button class="primary" data-act="raise">${this.currentBet === 0 ? 'Bet' : 'Raise to'} ${this.raiseTo}</button>` : ''}
          ${L.canRaise ? `<button data-act="allin">All-in ${L.maxTo}</button>` : ''}
        </div>${raiseRow}`;
    }
  }

  root.PokerGame = PokerGame;
})(this);
