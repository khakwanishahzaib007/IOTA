/* Small DOM helpers shared by both games. */
(function (root) {
  class Aborted extends Error {}

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function cardHTML(card, opts = {}) {
    const cls = ['card'];
    if (opts.small) cls.push('small');
    if (opts.faceDown || !card) {
      cls.push('back');
      return `<div class="${cls.join(' ')}"></div>`;
    }
    if (Cards.isRed(card)) cls.push('red');
    if (opts.selectable) cls.push('selectable');
    if (opts.selected) cls.push('selected');
    if (opts.win) cls.push('win');
    if (opts.dim) cls.push('dim');
    return `<div class="${cls.join(' ')}" data-id="${card.id}" ${opts.selectable ? 'role="button" tabindex="0"' : ''} aria-label="${Cards.rankName(card.rank, 1)} of ${card.suit}">
      <span class="corner tl">${card.rank}<br>${card.suit}</span>
      <span class="pip">${card.suit}</span>
      <span class="corner br">${card.rank}<br>${card.suit}</span>
    </div>`;
  }

  function slotHTML() {
    return '<div class="card slot"></div>';
  }

  function refs(rootEl) {
    const out = {};
    rootEl.querySelectorAll('[data-ref]').forEach((e) => { out[e.dataset.ref] = e; });
    return out;
  }

  function overlay(rootEl, { title, text, buttons }) {
    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.innerHTML = `<div class="overlay-box"><h2>${title}</h2><p>${text}</p><div class="row"></div></div>`;
    const row = wrap.querySelector('.row');
    for (const b of buttons) {
      const btn = document.createElement('button');
      btn.textContent = b.label;
      btn.className = b.primary ? 'primary' : '';
      btn.onclick = () => { wrap.remove(); b.onClick(); };
      row.appendChild(btn);
    }
    rootEl.appendChild(wrap);
  }

  root.UI = { Aborted, sleep, cardHTML, slotHTML, refs, overlay };
})(this);
