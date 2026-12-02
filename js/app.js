/* Menu + navigation between games. */
(function () {
  const screens = ['menu', 'bluff', 'poker', 'online'];
  const back = document.getElementById('backBtn');
  let current = null;
  let currentKind = null;

  function show(name) {
    for (const s of screens) document.getElementById(s).hidden = s !== name;
    back.hidden = name === 'menu';
    window.scrollTo(0, 0);
  }

  function stop() {
    if (current) current.destroy();
    current = null;
    for (const s of ['bluff', 'poker', 'online']) document.getElementById(s).innerHTML = '';
  }

  function start(kind, opts = {}) {
    stop();
    currentKind = kind;
    const root = document.getElementById(kind);
    const onExit = (what) => (what === 'again' ? start(kind) : goMenu());
    if (kind === 'online') {
      current = new OnlineClient(root, { code: opts.code, onExit: () => goMenu() });
    } else if (kind === 'bluff') {
      current = new BluffGame(root, { opponents: +document.getElementById('bluffOpp').value, onExit });
    } else {
      current = new PokerGame(root, {
        opponents: +document.getElementById('pokerOpp').value,
        chips: +document.getElementById('pokerChips').value,
        onExit,
      });
    }
    show(kind);
  }

  function goMenu() {
    stop();
    try { if (location.search) history.replaceState(null, '', location.pathname); } catch { /* sandboxed */ }
    currentKind = null;
    show('menu');
  }

  document.querySelectorAll('[data-start]').forEach((b) => b.addEventListener('click', () => start(b.dataset.start)));
  back.addEventListener('click', () => {
    if (!currentKind) return goMenu();
    if (currentKind === 'online') return goMenu(); // seat is kept; the invite link rejoins
    if (document.querySelector('.overlay')) return;
    UI.overlay(document.getElementById(currentKind), {
      title: 'Leave this game?',
      text: 'Your progress in this game will be lost.',
      buttons: [
        { label: 'Leave', primary: true, onClick: goMenu },
        { label: 'Keep playing', onClick: () => {} },
      ],
    });
  });
  const room = new URLSearchParams(location.search).get('room');
  if (room) start('online', { code: room });
  else show('menu');
})();
