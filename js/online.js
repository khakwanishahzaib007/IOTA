/* Online play with friends: room entry, lobby, and both game tables.
 * The server owns the game; this file only renders what it sends and posts actions. */
(function (root) {
  const POLL_MS = 1200;
  const POLL_HIDDEN_MS = 5000;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
  };
  const tokenKey = (code) => `bp-room-${code}`;
  const AVATARS = ['🦊', '🐻', '🐼', '🦁', '🐯', '🐸'];

  function shareUrl(code) {
    const u = new URL(location.href);
    u.search = `?room=${code}`;
    u.hash = '';
    return u.toString();
  }

  class OnlineClient {
    constructor(rootEl, opts = {}) {
      this.root = rootEl;
      this.onExit = opts.onExit || (() => {});
      this.alive = true;
      this.view = null;
      this.sel = new Set();
      this.claimRank = 'A';
      this.raiseTo = null;
      this.raiseKey = '';
      this.busy = false;
      this.pollSeq = 0;
      this.lastRevealId = undefined;
      this.revealUntil = 0;
      this.root.innerHTML = '<div class="online" data-ref="main"></div><div class="toast" data-ref="toast" hidden></div>';
      this.ref = UI.refs(this.root);
      this.root.addEventListener('click', (e) => this.onClick(e));
      this.root.addEventListener('change', (e) => this.onChange(e));
      this.root.addEventListener('input', (e) => {
        if (e.target.matches('input[data-raise]')) this.setRaise(+e.target.value);
      });
      this.root.addEventListener('submit', (e) => { e.preventDefault(); this.onSubmit(e.target); });
      this.countdown = setInterval(() => this.tickCountdowns(), 500);

      const code = (opts.code || '').toUpperCase();
      const tok = code && store.get(tokenKey(code));
      if (code && tok) {
        this.code = code;
        this.token = tok;
        this.renderMessage('Reconnecting…');
        this.poll();
      } else {
        this.renderEntry(code);
      }
    }

    destroy() {
      this.alive = false;
      clearTimeout(this.timer);
      clearInterval(this.countdown);
    }

    // ------------------------------------------------------------ network

    async api(route, body) {
      let res;
      try {
        res = await fetch(`/api/${route}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
      } catch {
        const e = new Error('No connection. Retrying…');
        e.status = 0;
        throw e;
      }
      const data = await res.json().catch(() => ({ error: 'The server sent a bad reply.' }));
      if (!res.ok) {
        const e = new Error(data.error || 'Something went wrong.');
        e.status = res.status;
        throw e;
      }
      return data;
    }

    async poll() {
      if (!this.alive || !this.token) return;
      clearTimeout(this.timer);
      const seq = ++this.pollSeq;
      try {
        const d = await this.api('state', { code: this.code, token: this.token, v: this.view?.v });
        if (!this.alive || seq !== this.pollSeq) return; // a newer poll owns the loop
        // Never step backwards: a slow reply may be older than a move we just made.
        if (!d.same && !(this.view && d.v < this.view.v)) this.setView(d);
        this.hideToast('net');
      } catch (e) {
        if (!this.alive || seq !== this.pollSeq) return;
        if (e.status === 403 || e.status === 404) {
          store.del(tokenKey(this.code));
          this.token = null;
          this.view = null;
          this.renderEntry('', e.status === 404 ? 'That room has closed.' : 'You are no longer in that room.');
          return;
        }
        this.toast(e.message, 'net');
      }
      this.timer = setTimeout(() => this.poll(), document.hidden ? POLL_HIDDEN_MS : POLL_MS);
    }

    async send(action) {
      if (this.busy) return;
      this.busy = true;
      this.root.querySelectorAll('.controls button, .lobby button').forEach((b) => { b.disabled = true; });
      try {
        const d = await this.api('action', { code: this.code, token: this.token, action });
        if (d.left) {
          store.del(tokenKey(this.code));
          this.destroy();
          this.onExit('menu');
          return;
        }
        if (!(this.view && d.v < this.view.v)) this.setView(d);
      } catch (e) {
        this.toast(e.message);
        this.render();
        if (e.status === 400 || e.status === 409) setTimeout(() => this.poll(), 0); // our screen was stale
      } finally {
        this.busy = false;
      }
    }

    enterRoom(d) {
      this.code = d.code;
      this.token = d.token;
      store.set(tokenKey(d.code), d.token);
      try { history.replaceState(null, '', `?room=${d.code}`); } catch { /* sandboxed */ }
      this.setView(d);
      this.timer = setTimeout(() => this.poll(), POLL_MS);
    }

    setView(d) {
      const g = d.game;
      if (g?.kind === 'bluff') {
        const id = g.reveal?.id ?? null;
        if (this.lastRevealId !== undefined && id !== null && id !== this.lastRevealId) {
          this.revealUntil = Date.now() + 3800;
          setTimeout(() => this.alive && this.render(), 3900);
        }
        this.lastRevealId = id;
      }
      this.view = d;
      this.receivedAt = Date.now();
      this.render();
    }

    // ------------------------------------------------------------ input

    async onSubmit(form) {
      const name = this.root.querySelector('#onName')?.value.trim() || '';
      store.set('bp-name', name);
      const btn = form.querySelector('button[type=submit]');
      if (btn) btn.disabled = true;
      try {
        if (form.dataset.form === 'create') {
          this.enterRoom(await this.api('create', { name }));
        } else {
          const code = (form.querySelector('#onCode')?.value || '').toUpperCase().trim();
          this.enterRoom(await this.api('join', { code, name, token: store.get(tokenKey(code)) || undefined }));
        }
      } catch (e) {
        this.toast(e.message);
        if (btn) btn.disabled = false;
      }
    }

    onChange(e) {
      const t = e.target;
      if (t.matches('#onName')) store.set('bp-name', t.value.trim());
      if (t.matches('input[name=game]')) this.send({ type: 'settings', game: t.value });
      if (t.matches('#onChips')) this.send({ type: 'settings', chips: +t.value });
      if (t.matches('select[data-claim]')) { this.claimRank = t.value; this.render(); }
    }

    onClick(e) {
      const card = e.target.closest('.hand .card.selectable');
      if (card) {
        const id = card.dataset.id;
        if (this.sel.has(id)) this.sel.delete(id);
        else if (this.sel.size < 4) {
          this.sel.add(id);
          if (!this.view.game.currentRank) this.claimRank = id.slice(0, -1);
        }
        this.render();
        return;
      }
      const btn = e.target.closest('button[data-act]');
      if (!btn || btn.disabled) return;
      const act = btn.dataset.act;
      const g = this.view?.game;
      switch (act) {
        case 'copy': return this.copyLink();
        case 'start': return this.send({ type: 'start' });
        case 'end': return this.send({ type: 'end' });
        case 'leave': return this.send({ type: 'leave' });
        case 'kick': return this.send({ type: 'kick', id: btn.dataset.id });
        case 'play': {
          const cards = g.hand.filter((c) => this.sel.has(c.id)).map((c) => c.id);
          if (!cards.length) return;
          this.sel.clear();
          return this.send({ type: 'play', cards, rank: g.currentRank || this.claimRank });
        }
        case 'pass': this.sel.clear(); return this.send({ type: 'pass' });
        case 'call': return this.send({ type: 'call' });
        case 'believe': return this.send({ type: 'believe' });
        case 'fold': return this.send({ type: 'fold' });
        case 'check': return this.send({ type: 'check' });
        case 'pcall': return this.send({ type: 'call' });
        case 'raise': return this.send({ type: 'raise', to: this.raiseTo });
        case 'allin': return this.send({ type: 'raise', to: g.limits.maxTo });
        default:
          if (act.startsWith('size-')) {
            const f = parseFloat(act.slice(5));
            this.setRaise(g.currentBet + Math.max(g.limits.minTo - g.currentBet, Math.round(g.pot * f)));
          }
      }
    }

    setRaise(v) {
      const L = this.view?.game?.limits;
      if (!L) return;
      this.raiseTo = Math.max(L.minTo, Math.min(L.maxTo, Math.round(v)));
      const slider = this.root.querySelector('input[data-raise]');
      if (slider) slider.value = this.raiseTo;
      const b = this.root.querySelector('button[data-act="raise"]');
      if (b) b.textContent = `${this.view.game.currentBet === 0 ? 'Bet' : 'Raise to'} ${this.raiseTo}`;
    }

    async copyLink() {
      const url = shareUrl(this.code);
      try {
        await navigator.clipboard.writeText(url);
        this.toast('Link copied. Send it to your friends!');
      } catch {
        const box = this.root.querySelector('.share-url');
        if (box) {
          const r = document.createRange();
          r.selectNodeContents(box);
          getSelection().removeAllRanges();
          getSelection().addRange(r);
        }
        this.toast('Copy the highlighted link and send it to your friends.');
      }
    }

    // ------------------------------------------------------------ feedback

    toast(msg, tag = 'msg') {
      const t = this.ref.toast;
      t.textContent = msg;
      t.dataset.tag = tag;
      t.hidden = false;
      clearTimeout(this.toastTimer);
      if (tag !== 'net') this.toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
    }

    hideToast(tag) {
      if (this.ref.toast.dataset.tag === tag) this.ref.toast.hidden = true;
    }

    deadlineAttr() {
      const g = this.view?.game;
      if (!g || g.deadlineIn == null) return '';
      return `data-deadline="${this.receivedAt + g.deadlineIn}"`;
    }

    tickCountdowns() {
      for (const el of this.root.querySelectorAll('[data-deadline]')) {
        const s = Math.max(0, Math.ceil((+el.dataset.deadline - Date.now()) / 1000));
        el.textContent = `${s}s`;
        el.classList.toggle('urgent', s <= 10);
      }
    }

    // ------------------------------------------------------------ views

    renderMessage(text) {
      this.ref.main.innerHTML = `<div class="panel center"><p>${esc(text)}</p></div>`;
    }

    renderEntry(code = '', note = '') {
      const name = esc(store.get('bp-name') || '');
      this.ref.main.innerHTML = `
        <div class="entry">
          ${note ? `<p class="panel center">${esc(note)}</p>` : ''}
          <div class="panel">
            <label class="field">Your name
              <input id="onName" maxlength="16" autocomplete="nickname" placeholder="e.g. Sam" value="${name}">
            </label>
          </div>
          <div class="entry-grid">
            <form class="panel" data-form="join">
              <h3>Join friends</h3>
              <p class="muted">Enter the 4-letter code from the person who made the room.</p>
              <label class="field">Room code
                <input id="onCode" maxlength="4" autocapitalize="characters" autocomplete="off" placeholder="ABCD" value="${esc(code)}" class="code-input">
              </label>
              <button type="submit" class="primary big">Join room</button>
            </form>
            <form class="panel" data-form="create">
              <h3>Start a room</h3>
              <p class="muted">You get a link to send to up to 5 friends. You pick the game.</p>
              <button type="submit" class="primary big">Create room</button>
            </form>
          </div>
        </div>`;
      if (code) this.ref.main.querySelector('#onName').focus();
    }

    render() {
      if (!this.alive || !this.view) return;
      const g = this.view.game;
      if (!g) return this.renderLobby();
      if (g.kind === 'bluff') return this.renderBluff();
      return this.renderPoker();
    }

    renderLobby() {
      const v = this.view;
      const hostName = v.players.find((p) => p.host)?.name || 'the host';
      const url = shareUrl(v.code);
      const game = v.settings.game;
      this.ref.main.innerHTML = `
        <div class="lobby">
          <div class="panel invite">
            <div class="muted">Room code</div>
            <div class="room-code">${esc(v.code)}</div>
            <div class="share-url">${esc(url)}</div>
            <button class="primary" data-act="copy">Copy invite link</button>
          </div>
          <div class="panel">
            <h3>Players <span class="muted">${v.players.length}/6</span></h3>
            <ul class="player-list">
              ${v.players.map((p, i) => `<li><span class="avatar">${AVATARS[i % AVATARS.length]}</span>
                <b>${esc(p.name)}</b>${p.host ? ' <span class="badge">host</span>' : ''}${p.id === v.me ? ' <span class="muted">(you)</span>' : ''}
                ${v.host && p.id !== v.me ? `<button class="ghost small" data-act="kick" data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">Remove</button>` : ''}</li>`).join('')}
            </ul>
            ${v.players.length < 2 ? '<p class="muted">Waiting for friends to join…</p>' : ''}
          </div>
          <div class="panel">
            <h3>Game</h3>
            ${v.host ? `
              <div class="choice">
                <label><input type="radio" name="game" value="bluff" ${game === 'bluff' ? 'checked' : ''}> 🃏 Bluff</label>
                <label><input type="radio" name="game" value="poker" ${game === 'poker' ? 'checked' : ''}> ♦️ Texas Hold'em</label>
              </div>
              ${game === 'poker' ? `<label class="field inline">Starting chips
                <select id="onChips">${[500, 1000, 2000].map((c) => `<option ${c === v.settings.chips ? 'selected' : ''}>${c}</option>`).join('')}</select></label>` : ''}
              <button class="primary big" data-act="start" ${v.players.length < 2 ? 'disabled' : ''}>Start ${game === 'poker' ? "Hold'em" : 'Bluff'}</button>`
            : `<p>${esc(hostName)} will start <b>${game === 'poker' ? "Texas Hold'em" : 'Bluff'}</b> when everyone is here.</p>`}
          </div>
          <div class="row"><button data-act="leave">Leave room</button></div>
        </div>`;
    }

    // Order seats so the table reads clockwise from the player after me.
    others(players, me) {
      const n = players.length;
      const out = [];
      for (let k = 1; k < n; k++) out.push((me + k) % n);
      return out;
    }

    overBar(text) {
      const v = this.view;
      return `<div class="prompt"><b>${esc(text)}</b></div>
        <div class="row">${v.host
          ? '<button class="primary" data-act="start">Play again</button><button data-act="end">Back to lobby</button>'
          : '<span class="muted">Waiting for the host to start the next game…</span>'}</div>`;
    }

    hostEnd() {
      return this.view.host ? '<button class="ghost small end-btn" data-act="end">End game for everyone</button>' : '';
    }

    logHTML(lines) {
      return `<details class="log-wrap"><summary>Game log</summary><ol class="log">${lines.slice().reverse().map((l) => `<li>${esc(l)}</li>`).join('')}</ol></details>`;
    }

    renderBluff() {
      const g = this.view.game;
      const me = g.me;
      const ids = new Set(g.hand.map((c) => c.id));
      for (const id of [...this.sel]) if (!ids.has(id)) this.sel.delete(id);
      if (!(g.phase === 'play' && g.turn === me)) this.sel.clear();

      const seats = this.others(g.players, me).map((i) => {
        const p = g.players[i];
        const isClaimer = g.phase === 'challenge' && g.lastPlay?.seat === i;
        const bubble = g.phase === 'challenge' && p.believed ? 'Believes' : isClaimer ? `${g.lastPlay.count} × ${Cards.rankName(g.lastPlay.rank, g.lastPlay.count)}` : '';
        return `<div class="seat ${g.turn === i || isClaimer ? 'active' : ''}">
          <div class="avatar">${AVATARS[i % AVATARS.length]}</div>
          <div class="seat-name">${esc(p.name)}</div>
          <div class="seat-sub">${p.count} card${p.count === 1 ? '' : 's'}</div>
          <div class="fan">${'<div class="card small back"></div>'.repeat(Math.min(p.count, 8))}</div>
          ${bubble ? `<div class="bubble">${esc(bubble)}</div>` : ''}
        </div>`;
      }).join('');

      let stack = '';
      for (let i = 0; i < Math.min(g.pileCount, 12); i++) {
        stack += `<div class="card back" style="transform: translate(${((i * 53) % 14) - 7}px, ${-i * 1.5}px) rotate(${((i * 37) % 24) - 12}deg)"></div>`;
      }
      const lp = g.lastPlay;
      const claim = g.currentRank
        ? `<div class="claim-rank">${Cards.rankName(g.currentRank)}</div>
           <div class="muted">${g.pileCount} in pile · ${g.roundClaims} claimed this round</div>
           ${lp ? `<div class="muted">Last: ${esc(g.players[lp.seat].name)}, ${lp.count} card${lp.count > 1 ? 's' : ''}</div>` : ''}`
        : `<div class="claim-rank muted">New round</div><div class="muted">The leader may claim any rank</div><div class="muted">${g.discarded} cards discarded so far</div>`;

      const r = g.reveal;
      const showReveal = r && Date.now() < this.revealUntil;
      const reveal = showReveal ? `<div class="reveal"><div class="reveal-box ${r.truthful ? 'good' : 'bad'}">
          <div class="cards-row">${r.cards.map((c) => UI.cardHTML(c, { dim: c.rank !== r.rank })).join('')}</div>
          <div class="verdict">${esc(r.caller)} called bluff: ${r.truthful ? 'it was true!' : 'caught lying!'} ${esc(r.loser)} ${r.loser === g.players[me]?.name ? 'take' : 'takes'} ${r.taken} cards.</div>
        </div></div>` : '';

      const myTurn = g.phase === 'play' && g.turn === me;
      const hand = g.hand.map((c) => UI.cardHTML(c, { selectable: myTurn, selected: this.sel.has(c.id) })).join('');
      const timer = `<span class="timer" ${this.deadlineAttr()}></span>`;

      let controls;
      if (g.phase === 'over') {
        controls = this.overBar(g.winner === me ? '🎉 You win! You emptied your hand.' : `${g.players[g.winner].name} wins the game!`);
      } else if (myTurn) {
        const n = this.sel.size;
        const leading = !g.currentRank;
        const rank = leading ? this.claimRank : g.currentRank;
        const picker = leading
          ? `<label class="claim-pick">Claim <select data-claim>${Cards.RANKS.map((x) => `<option value="${x}" ${x === rank ? 'selected' : ''}>${Cards.rankName(x)}</option>`).join('')}</select></label>`
          : `<span>Claim must be <b>${Cards.rankName(rank)}</b></span>`;
        controls = `<div class="prompt">Your turn ${timer}. ${leading ? 'You lead this round.' : 'Follow or pass.'} You may lie!</div>
          <div class="row">${picker}
            <button class="primary" data-act="play" ${n ? '' : 'disabled'}>${n ? `Play ${n} as ${Cards.rankName(rank, n)}` : 'Select 1–4 cards'}</button>
            ${leading ? '' : '<button data-act="pass">Pass</button>'}</div>`;
      } else if (g.phase === 'challenge' && g.canChallenge) {
        const p = g.players[lp.seat];
        controls = `<div class="prompt"><b>${esc(p.name)}</b> claims <b>${lp.count} × ${Cards.rankName(lp.rank, lp.count)}</b> ${timer}
          <span class="muted">(You hold ${g.myCountOfRank}. They have ${p.count} left.)</span></div>
          <div class="row"><button class="danger" data-act="call">Bluff!</button><button data-act="believe">Believe it</button></div>`;
      } else if (g.phase === 'challenge') {
        controls = `<div class="prompt muted">${lp.seat === me ? 'Will anyone call your bluff?' : 'Waiting for the others to decide…'} ${timer}</div>`;
      } else {
        controls = `<div class="prompt muted">${esc(g.players[g.turn].name)} is choosing… ${timer}</div>`;
      }

      this.ref.main.innerHTML = `
        <div class="game bluff">
          <div class="seats">${seats}</div>
          <div class="felt">
            <div class="pile-area">
              <div class="pile" data-count="${g.pileCount}">${stack || '<div class="card slot"></div>'}</div>
              <div class="claim">${claim}</div>
            </div>
            ${reveal}
          </div>
          <div class="me-bar ${g.turn === me && g.phase === 'play' ? 'active' : ''}">
            <span class="avatar">${AVATARS[me % AVATARS.length]}</span><b>${esc(g.players[me].name)} (you)</b>
            <span class="muted">${g.hand.length} cards</span>
          </div>
          <div class="controls">${controls}</div>
          <div class="hand ${g.hand.length > 16 ? 'dense' : ''}">${hand}</div>
          ${this.logHTML(g.log)}
          ${this.hostEnd()}
        </div>`;
      this.tickCountdowns();
    }

    renderPoker() {
      const g = this.view.game;
      const me = g.me;
      const badges = (i) => [
        i === g.dealer ? '<span class="badge dealer">D</span>' : '',
        i === g.sbI && g.players.filter((p) => !p.out).length > 2 ? '<span class="badge">SB</span>' : '',
        i === g.bbI ? '<span class="badge">BB</span>' : '',
      ].join('');
      const win = new Set(g.winIds);

      const seats = this.others(g.players, me).map((i) => {
        const p = g.players[i];
        const cards = p.out ? '' : p.hole
          ? p.hole.map((c) => UI.cardHTML(c, { small: true, win: win.has(c.id) })).join('')
          : '<div class="card small back"></div>'.repeat(p.holeCount);
        return `<div class="seat ${g.turn === i ? 'active' : ''} ${p.folded ? 'folded' : ''} ${p.out ? 'out' : ''}">
          <div class="avatar">${AVATARS[i % AVATARS.length]}</div>
          <div class="seat-name">${esc(p.name)} ${badges(i)}</div>
          <div class="seat-sub">${p.out ? 'Busted' : `💰 ${p.chips}`}</div>
          <div class="fan">${cards}</div>
          <div class="seat-action">${esc(p.action) || '&nbsp;'}</div>
          ${p.bet > 0 ? `<div class="chip-bet">${p.bet}</div>` : ''}
        </div>`;
      }).join('');

      let board = g.board.map((c) => UI.cardHTML(c, { win: win.has(c.id) })).join('');
      for (let i = g.board.length; i < 5; i++) board += UI.slotHTML();
      const m = g.players[me];
      const timer = `<span class="timer" ${this.deadlineAttr()}></span>`;

      let controls;
      if (g.phase === 'over') {
        controls = this.overBar(g.winner === me ? '🏆 You won every chip!' : `${g.players[g.winner].name} wins the table!`);
      } else if (g.phase === 'handover') {
        controls = `<div class="prompt muted">Next hand in ${timer}</div>`;
      } else if (g.limits) {
        const L = g.limits;
        const key = `${g.handNo}-${g.board.length}-${g.currentBet}`;
        if (key !== this.raiseKey || this.raiseTo == null) { this.raiseKey = key; this.raiseTo = L.minTo; }
        const canSize = L.canRaise && L.maxTo > L.minTo;
        controls = `<div class="prompt">Your move${L.toCall > 0 ? `: <b>${L.toCall}</b> to call` : ''} ${timer}</div>
          <div class="row">
            ${L.toCall > 0 ? '<button class="danger" data-act="fold">Fold</button>' : ''}
            <button data-act="${L.toCall > 0 ? 'pcall' : 'check'}">${L.toCall > 0 ? `Call ${L.toCall}${L.toCall >= m.chips ? ' (all-in)' : ''}` : 'Check'}</button>
            ${canSize ? `<button class="primary" data-act="raise">${g.currentBet === 0 ? 'Bet' : 'Raise to'} ${this.raiseTo}</button>` : ''}
            ${L.canRaise ? `<button data-act="allin">All-in ${L.maxTo}</button>` : ''}
          </div>
          ${canSize ? `<div class="row raise-row">
            <input type="range" data-raise min="${L.minTo}" max="${L.maxTo}" step="5" value="${this.raiseTo}" aria-label="Raise amount">
            <button data-act="size-0.5">½ pot</button><button data-act="size-1">Pot</button></div>` : ''}`;
      } else if (g.turn >= 0) {
        controls = `<div class="prompt muted">${esc(g.players[g.turn].name)} is thinking… ${timer}</div>`;
      } else {
        controls = '<div class="prompt muted">&nbsp;</div>';
      }

      this.ref.main.innerHTML = `
        <div class="game poker">
          <div class="seats">${seats}</div>
          <div class="felt">
            <div class="board">${board}</div>
            <div class="pot">Pot <b>${g.pot}</b> <span class="muted">· Blinds ${g.sb}/${g.bb} · Hand #${g.handNo}</span></div>
            <div class="status">${esc(g.status)}</div>
          </div>
          <div class="me-bar ${g.turn === me ? 'active' : ''} ${m.folded && !m.out ? 'folded' : ''}">
            <span class="avatar">${AVATARS[me % AVATARS.length]}</span><b>${esc(m.name)} (you)</b> ${badges(me)}
            <span>${m.out ? 'Busted' : `💰 ${m.chips}`}</span>
            ${m.bet > 0 ? `<span class="chip-bet inline">${m.bet}</span>` : ''}
            ${m.action ? `<span class="muted">${esc(m.action)}</span>` : ''}
            ${g.handName ? `<span class="hand-name">${esc(g.handName)}</span>` : ''}
          </div>
          <div class="hand hole">${(m.hole || []).map((c) => UI.cardHTML(c, { win: win.has(c.id), dim: m.folded })).join('')}</div>
          <div class="controls">${controls}</div>
          ${this.logHTML(g.log)}
          ${this.hostEnd()}
        </div>`;
      this.tickCountdowns();
    }
  }

  root.OnlineClient = OnlineClient;
})(this);
