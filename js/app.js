/* Menu + navigation between games. */
(function () {
  const screens = ['menu', 'bluff', 'poker'];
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
    for (const s of ['bluff', 'poker']) document.getElementById(s).innerHTML = '';
  }

  function start(kind) {
    stop();
    currentKind = kind;
    const root = document.getElementById(kind);
    const onExit = (what) => (what === 'again' ? start(kind) : goMenu());
    if (kind === 'bluff') {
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
    currentKind = null;
    show('menu');
  }

  document.querySelectorAll('[data-start]').forEach((b) => b.addEventListener('click', () => start(b.dataset.start)));
  back.addEventListener('click', () => {
    if (!currentKind) return goMenu();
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
  show('menu');
})();
