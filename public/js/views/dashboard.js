import { $, $$, api, html, icon, mount, plural } from '../lib.js';
import { state } from '../app.js';

export function courseCard(c) {
  const total = c.resource_count;
  return html`
    <a class="course-card card" href="#/course/${c.id}" data-filter="${(c.code + ' ' + c.title).toLowerCase()}">
      <div class="course-card-top">
        <span class="code">${c.code}</span>
        ${c.semester ? html`<span class="sem">Sem ${c.semester}</span>` : ''}
      </div>
      <h3>${c.title}</h3>
      <div class="counts">
        <span title="Lectures">${icon('lecture')}${c.lecture_count}</span>
        <span title="Notes">${icon('notes')}${c.notes_count}</span>
        <span title="Past papers">${icon('past_paper')}${c.past_paper_count}</span>
      </div>
      ${total === 0 ? html`<span class="badge badge-muted">No material yet: be the first to upload</span>` : ''}
    </a>`;
}

export async function dashboardView(el) {
  const u = state.user;
  const courses = await api('GET', '/me/courses');
  const totals = courses.reduce(
    (t, c) => ({ papers: t.papers + c.past_paper_count, notes: t.notes + c.notes_count, lectures: t.lectures + c.lecture_count }),
    { papers: 0, notes: 0, lectures: 0 },
  );

  mount(el, html`
    <div class="container">
      <section class="hero-strip">
        <div>
          <p class="eyebrow">${u.stream_name}${u.campus ? ` · FAST ${u.campus}` : ''}</p>
          <h1>Hi${u.name ? ', ' + u.name.split(' ')[0] : ''} 👋</h1>
          <p class="muted">${plural(courses.length, 'course')} on your list · ${plural(totals.papers, 'past paper')} · ${plural(totals.notes, 'note')} · ${plural(totals.lectures, 'lecture')}</p>
        </div>
        <div class="hero-actions">
          <a class="btn btn-ghost" href="#/onboarding">Edit my courses</a>
          <a class="btn btn-primary" href="#/browse">${icon('search')} Find a course</a>
        </div>
      </section>

      <div class="toolbar">
        <h2>My courses</h2>
        <div class="input-icon filter">${icon('search')}<input id="filter" placeholder="Filter my courses"></div>
      </div>

      ${courses.length ? html`
        <div class="course-grid" id="grid">${courses.map(courseCard)}</div>
        <p class="empty small" id="no-match" hidden>No course on your list matches that.</p>
      ` : html`
        <div class="empty card">
          <h3>Your list is empty</h3>
          <p class="muted">Add the courses you're taking to see their lectures, notes and past papers here.</p>
          <a class="btn btn-primary" href="#/onboarding">Choose courses</a>
        </div>`}
    </div>`);

  const filter = $('#filter', el);
  filter?.addEventListener('input', () => {
    const q = filter.value.trim().toLowerCase();
    let shown = 0;
    $$('#grid .course-card', el).forEach((card) => {
      const hit = card.dataset.filter.includes(q);
      card.hidden = !hit;
      if (hit) shown++;
    });
    const none = $('#no-match', el);
    if (none) none.hidden = shown > 0;
  });
}
