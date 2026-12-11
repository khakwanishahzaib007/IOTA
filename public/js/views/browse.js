import { $, $$, api, html, icon, mount, toast, errorToast, debounce } from '../lib.js';
import { refreshUser, state } from '../app.js';

export async function browseView(el) {
  const [departments, mine] = await Promise.all([api('GET', '/departments'), api('GET', '/me/courses')]);
  const myIds = new Set(mine.map((c) => c.id));
  const s = { q: '', streamId: state.user.stream_id, results: null, streamCourses: null };

  async function loadStream() {
    s.streamCourses = (await api('GET', `/streams/${s.streamId}/courses`)).courses;
  }

  const row = (c) => html`
    <li class="browse-row">
      <a href="#/course/${c.id}" class="browse-link">
        <span class="code">${c.code}</span>
        <span class="title">${c.title}</span>
        <span class="muted small">${c.resource_count ? `${c.past_paper_count} papers · ${c.notes_count} notes · ${c.lecture_count} lectures` : 'No material yet'}</span>
      </a>
      ${myIds.has(c.id)
        ? html`<button class="btn btn-sm btn-ghost" data-toggle="${c.id}">${icon('check')} On my list</button>`
        : html`<button class="btn btn-sm" data-toggle="${c.id}">${icon('plus')} Add</button>`}
    </li>`;

  function body() {
    if (s.q) {
      if (!s.results) return html`<div class="center-load"><span class="spinner"></span></div>`;
      if (!s.results.length) return html`<div class="empty"><p class="muted">No courses match “${s.q}”.</p></div>`;
      return html`<ul class="browse-list card">${s.results.map(row)}</ul>`;
    }
    const bySem = new Map();
    for (const c of s.streamCourses) {
      if (!bySem.has(c.semester)) bySem.set(c.semester, []);
      bySem.get(c.semester).push(c);
    }
    return html`${[...bySem.entries()].map(([sem, list]) => html`
      <h3 class="sem-title">Semester ${sem}</h3>
      <ul class="browse-list card">${list.map(row)}</ul>`)}`;
  }

  function draw() {
    mount(el, html`
      <div class="container">
        <div class="toolbar">
          <h1>Browse courses</h1>
        </div>
        <div class="browse-controls">
          <div class="input-icon grow">${icon('search')}<input id="q" placeholder="Search all courses by code or title, e.g. CS2001 or Algorithms" value="${s.q}"></div>
          <select id="stream" ${s.q ? 'disabled' : ''} aria-label="Stream roadmap">
            ${departments.map((d) => html`<optgroup label="${d.name}">
              ${d.streams.map((x) => html`<option value="${x.id}" ${x.id === s.streamId ? 'selected' : ''}>${x.code}: ${x.name}</option>`)}
            </optgroup>`)}
          </select>
        </div>
        <div id="browse-body">${body()}</div>
      </div>`);
    bind();
  }

  function drawBody() {
    mount($('#browse-body', el), body());
    $('#stream', el).disabled = !!s.q;
    bindRows();
  }

  function bindRows() {
    $$('[data-toggle]', el).forEach((b) => b.addEventListener('click', async () => {
      const id = Number(b.dataset.toggle);
      const on = myIds.has(id);
      try {
        await api(on ? 'DELETE' : 'POST', `/me/courses/${id}`);
        on ? myIds.delete(id) : myIds.add(id);
        toast(on ? 'Removed from your courses.' : 'Added to your courses.', 'success');
        refreshUser();
        drawBody();
      } catch (err) { errorToast(err); }
    }));
  }

  function bind() {
    const q = $('#q', el);
    q.addEventListener('input', debounce(async () => {
      s.q = q.value.trim();
      s.results = null;
      drawBody();
      if (!s.q) return;
      const asked = s.q;
      const results = await api('GET', `/courses?q=${encodeURIComponent(asked)}`).catch(() => []);
      if (asked !== s.q) return;
      s.results = results;
      drawBody();
    }));
    $('#stream', el).addEventListener('change', async (e) => {
      s.streamId = Number(e.target.value);
      try { await loadStream(); drawBody(); } catch (err) { errorToast(err); }
    });
    bindRows();
  }

  await loadStream();
  draw();
}
