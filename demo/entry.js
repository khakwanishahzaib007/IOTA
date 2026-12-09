// Standalone demo: installs the in-browser API, then starts the real app unchanged.
import { bumpViews, resetDemo } from './mock-api.js';
import { html, icon, openModal, fmtSize, confirmDialog } from '../public/js/lib.js';
import '../public/js/app.js';

const bar = document.createElement('div');
bar.className = 'demo-bar';
bar.innerHTML = `<span><strong>Demo version.</strong> No emails are sent: your code appears on screen. Data stays in this browser, sample uploads are placeholders, and every account is an admin so you can try approvals.</span>
  <button type="button" class="demo-reset">Reset demo</button>`;
document.body.prepend(bar);
bar.querySelector('.demo-reset').addEventListener('click', async () => {
  if (!(await confirmDialog('Erase everything you did in this demo and start again?', { confirmLabel: 'Reset', danger: true }))) return;
  resetDemo();
  location.hash = '';
  location.reload();
});

// Files aren't really stored in the demo, so "Open" and "Download" show a stand-in.
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="/api/resources/"]');
  if (!a) return;
  e.preventDefault();
  const r = bumpViews(Number(a.getAttribute('href').split('/')[3]));
  openModal(html`
    <header class="modal-head"><h2>${r?.title || 'File'}</h2>
      <button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></header>
    <div class="demo-file">${icon('notes')}<div><strong>${r?.file_name || ''}</strong><br>
      <span class="muted">${fmtSize(r?.file_size)}</span></div></div>
    <p class="muted">In the real app this opens the file in a new tab (PDFs and images) or downloads it. The demo doesn't store file contents.</p>
    <div class="modal-actions"><button class="btn btn-primary" data-close>OK</button></div>`);
});
