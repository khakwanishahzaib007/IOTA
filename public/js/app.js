import { $, api, html, icon, mount, errorToast } from './lib.js';
import { loginView } from './views/login.js';
import { onboardingView } from './views/onboarding.js';
import { dashboardView } from './views/dashboard.js';
import { courseView } from './views/course.js';
import { browseView } from './views/browse.js';
import { profileView } from './views/profile.js';
import { adminView } from './views/admin.js';

export const state = { user: null, config: { appName: 'IOTA', emailDomain: 'nu.edu.pk', maxUploadMb: 25 } };

const ROUTES = [
  { path: /^\/login$/, view: loginView, public: true },
  { path: /^\/onboarding$/, view: onboardingView, allowIncomplete: true },
  { path: /^\/$/, view: dashboardView },
  { path: /^\/course\/(\d+)$/, view: courseView },
  { path: /^\/browse$/, view: browseView },
  { path: /^\/profile$/, view: profileView },
  { path: /^\/admin$/, view: adminView, admin: true },
];

export function navigate(path) {
  if (location.hash === '#' + path) render();
  else location.hash = path;
}

export async function refreshUser() {
  const { user } = await api('GET', '/me');
  state.user = user;
  renderTopbar();
  return user;
}

function currentPath() {
  const p = location.hash.replace(/^#/, '') || '/';
  return p.split('?')[0];
}

let renderSeq = 0;
async function render() {
  const seq = ++renderSeq;
  const path = currentPath();
  const route = ROUTES.find((r) => r.path.test(path));
  const app = $('#app');

  if (!route) return navigate('/');
  if (!state.user && !route.public) return navigate('/login');
  if (state.user && route.public) return navigate('/');
  if (state.user && !state.user.onboarded && !route.public && !route.allowIncomplete) return navigate('/onboarding');
  if (route.admin && !state.user?.is_admin) return navigate('/');

  renderTopbar();
  const params = path.match(route.path).slice(1);
  try {
    // Views render into a detached container so a slow view can't overwrite a newer one.
    const el = document.createElement('div');
    el.className = 'view';
    await route.view(el, ...params);
    if (seq !== renderSeq) return;
    app.replaceChildren(el);
    window.scrollTo(0, 0);
  } catch (err) {
    if (seq !== renderSeq) return;
    if (err.status === 401) return;
    mount(app, html`<div class="empty"><h2>Couldn't load this page</h2><p>${err.message}</p>
      <a class="btn btn-primary" href="#/">Go home</a></div>`);
  }
}

function renderTopbar() {
  const bar = $('#topbar');
  const u = state.user;
  bar.hidden = !u;
  if (!u) return;
  const path = currentPath();
  const link = (href, label, match) =>
    html`<a href="#${href}" class="nav-link ${match ? 'active' : ''}">${label}</a>`;
  mount(bar, html`
    <div class="topbar-inner">
      <a href="#/" class="brand">${raw_logo()}<span>${state.config.appName}</span></a>
      ${u.onboarded ? html`
        <nav class="nav">
          ${link('/', 'My courses', path === '/' || path.startsWith('/course'))}
          ${link('/browse', 'Browse', path === '/browse')}
          ${u.is_admin ? link('/admin', 'Admin', path === '/admin') : ''}
        </nav>` : html`<span class="nav"></span>`}
      <div class="nav-right">
        <a href="#/profile" class="avatar-link ${path === '/profile' ? 'active' : ''}" title="Your profile">
          <span class="avatar">${initials(u)}</span>
          <span class="avatar-name">${u.name || u.email.split('@')[0]}</span>
        </a>
        <button class="icon-btn" id="logout" title="Sign out">${icon('logout')}</button>
      </div>
    </div>`);
  $('#logout', bar).addEventListener('click', logout);
}

export function raw_logo() {
  return html`<svg class="logo" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" fill="currentColor"/><circle cx="32" cy="17" r="5" fill="#fff"/><path d="M27 27h9v19c0 2 1 3 3 3h2v6H36c-6 0-9-3-9-9V33h-3v-6z" fill="#fff"/></svg>`;
}

function initials(u) {
  const src = u.name || u.email;
  const parts = src.split(/[\s@.]+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (u.name ? parts[1]?.[0] || '' : '')).toUpperCase();
}

export async function logout() {
  try {
    await api('POST', '/auth/logout');
  } catch (err) {
    errorToast(err);
  }
  state.user = null;
  navigate('/login');
}

window.addEventListener('iota:unauthorized', () => {
  if (state.user) {
    state.user = null;
    navigate('/login');
  }
});
window.addEventListener('hashchange', render);

(async function boot() {
  try {
    const [config, me] = await Promise.all([api('GET', '/config'), api('GET', '/me')]);
    state.config = config;
    state.user = me.user;
    document.title = `${config.appName} — lectures, notes & past papers for FASTians`;
  } catch (err) {
    errorToast(err);
  }
  render();
})();
