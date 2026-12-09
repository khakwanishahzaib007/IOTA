import { $, $$, api, html, icon, mount, toast, errorToast, debounce, plural } from '../lib.js';
import { navigate, refreshUser, state } from '../app.js';

export async function onboardingView(el) {
  const u = state.user;
  const [departments, myCourses] = await Promise.all([
    api('GET', '/departments'),
    u.course_count ? api('GET', '/me/courses') : [],
  ]);

  const s = {
    step: 1,
    deptId: u.department_id || null,
    streamId: u.stream_id || null,
    name: u.name || '',
    selected: new Map(myCourses.map((c) => [c.id, c])), // id → course
    streamCourses: null,
    streamCoursesFor: null,
    search: '',
    searchResults: [],
    saving: false,
  };
  const editing = u.onboarded;

  const dept = () => departments.find((d) => d.id === s.deptId);
  const stream = () => dept()?.streams.find((x) => x.id === s.streamId);

  async function loadStreamCourses() {
    if (s.streamCoursesFor === s.streamId) return;
    const { courses } = await api('GET', `/streams/${s.streamId}/courses`);
    s.streamCourses = courses;
    s.streamCoursesFor = s.streamId;
  }

  const steps = ['Department', 'Stream', 'Courses'];

  function draw() {
    mount(el, html`
      <div class="container narrow">
        <div class="onboard-head">
          <h1>${editing ? 'Update your courses' : `Welcome${s.name ? ', ' + s.name.split(' ')[0] : ''}! Let's set you up`}</h1>
          <p class="muted">Signed in as ${u.email}${u.campus ? ` · FAST ${u.campus}` : ''}</p>
          <ol class="stepper">
            ${steps.map((label, i) => html`
              <li class="${s.step === i + 1 ? 'current' : s.step > i + 1 ? 'done' : ''}">
                <span class="step-num">${s.step > i + 1 ? icon('check') : i + 1}</span>${label}
              </li>`)}
          </ol>
        </div>
        ${s.step === 1 ? stepDepartment() : s.step === 2 ? stepStream() : stepCourses()}
      </div>`);
    bind();
  }

  function stepDepartment() {
    return html`
      <h2 class="step-title">Which department are you in?</h2>
      <div class="choice-grid">
        ${departments.map((d) => html`
          <button class="choice ${s.deptId === d.id ? 'selected' : ''}" data-dept="${d.id}">
            <strong>${d.name}</strong>
            <span>${d.description}</span>
            <small>${plural(d.streams.length, 'degree')}</small>
          </button>`)}
      </div>`;
  }

  function stepStream() {
    return html`
      <h2 class="step-title">Which degree are you studying in ${dept().name}?</h2>
      <div class="choice-grid">
        ${dept().streams.map((x) => html`
          <button class="choice ${s.streamId === x.id ? 'selected' : ''}" data-stream="${x.id}">
            <span class="choice-code">${x.code}</span>
            <strong>${x.name}</strong>
            <small>${plural(x.course_count, 'course')} in roadmap</small>
          </button>`)}
      </div>
      <div class="step-actions">
        <button class="btn btn-ghost" data-go="1">${icon('arrowLeft')} Back</button>
      </div>`;
  }

  function stepCourses() {
    const bySem = new Map();
    for (const c of s.streamCourses) {
      if (!bySem.has(c.semester)) bySem.set(c.semester, []);
      bySem.get(c.semester).push(c);
    }
    const inRoadmap = new Set(s.streamCourses.map((c) => c.id));
    const extras = [...s.selected.values()].filter((c) => !inRoadmap.has(c.id));

    return html`
      <h2 class="step-title">Pick the courses you want to study</h2>
      <p class="muted">${stream().name} roadmap. Tick a whole semester or individual courses. You can change this any time.</p>

      <label class="field name-field">
        <span>Your name <em>(optional, shown on your uploads)</em></span>
        <input id="name" maxlength="80" value="${s.name}" placeholder="e.g. Ayesha Khan" autocomplete="name">
      </label>

      <div class="semesters">
        ${[...bySem.entries()].map(([sem, courses]) => {
          const all = courses.every((c) => s.selected.has(c.id));
          return html`
            <section class="semester card">
              <header>
                <h3>Semester ${sem}</h3>
                <button class="link-btn" data-sem="${sem}">${all ? 'Clear' : 'Select all'}</button>
              </header>
              ${courses.map((c) => html`
                <label class="course-check">
                  <input type="checkbox" data-course="${c.id}" ${s.selected.has(c.id) ? 'checked' : ''}>
                  <span class="code">${c.code}</span>
                  <span class="title">${c.title}</span>
                  ${c.credit_hours ? html`<span class="ch">${c.credit_hours} cr</span>` : ''}
                </label>`)}
            </section>`;
        })}
      </div>

      <section class="card extra-courses">
        <h3>Courses from other streams or electives</h3>
        ${extras.length ? html`<div class="chips">${extras.map((c) => html`
          <span class="chip">${c.code} · ${c.title}<button data-remove="${c.id}" aria-label="Remove ${c.code}">${icon('x')}</button></span>`)}</div>` : ''}
        <div class="input-icon">${icon('search')}<input id="search" placeholder="Search any course by code or title" value="${s.search}"></div>
        <div id="search-results" class="search-results">${searchResults()}</div>
      </section>

      <div class="step-actions sticky-actions">
        <button class="btn btn-ghost" data-go="2">${icon('arrowLeft')} Back</button>
        <span class="muted">${plural(s.selected.size, 'course')} selected</span>
        <button class="btn btn-primary" id="finish" ${s.saving || !s.selected.size ? 'disabled' : ''}>
          ${s.saving ? 'Saving…' : editing ? 'Save changes' : 'Start studying'}
        </button>
      </div>`;
  }

  function searchResults() {
    if (!s.search) return '';
    if (!s.searchResults.length) return html`<p class="muted small">No courses match “${s.search}”.</p>`;
    return html`${s.searchResults.map((c) => html`
      <div class="search-row">
        <span class="code">${c.code}</span><span class="title">${c.title}</span>
        ${s.selected.has(c.id)
          ? html`<button class="btn btn-sm btn-ghost" data-remove="${c.id}">${icon('check')} Added</button>`
          : html`<button class="btn btn-sm" data-add="${c.id}">${icon('plus')} Add</button>`}
      </div>`)}`;
  }

  function bind() {
    $$('[data-dept]', el).forEach((b) => b.addEventListener('click', () => {
      const id = Number(b.dataset.dept);
      if (s.deptId !== id) s.streamId = null;
      s.deptId = id;
      s.step = 2;
      draw();
    }));
    $$('[data-stream]', el).forEach((b) => b.addEventListener('click', async () => {
      s.streamId = Number(b.dataset.stream);
      try {
        await loadStreamCourses();
        s.step = 3;
        draw();
      } catch (err) { errorToast(err); }
    }));
    $$('[data-go]', el).forEach((b) => b.addEventListener('click', () => { s.step = Number(b.dataset.go); draw(); }));

    if (s.step !== 3) return;
    const keepScroll = (fn) => { const y = window.scrollY; fn(); draw(); window.scrollTo(0, y); };
    $('#name', el).addEventListener('input', (e) => { s.name = e.target.value; });
    $$('[data-course]', el).forEach((cb) => cb.addEventListener('change', () => {
      const c = s.streamCourses.find((x) => x.id === Number(cb.dataset.course));
      if (cb.checked) s.selected.set(c.id, c); else s.selected.delete(c.id);
      keepScroll(() => {});
    }));
    $$('[data-sem]', el).forEach((b) => b.addEventListener('click', () => keepScroll(() => {
      const courses = s.streamCourses.filter((c) => c.semester === Number(b.dataset.sem));
      const all = courses.every((c) => s.selected.has(c.id));
      courses.forEach((c) => (all ? s.selected.delete(c.id) : s.selected.set(c.id, c)));
    })));
    $$('[data-add]', el).forEach((b) => b.addEventListener('click', () => keepScroll(() => {
      const c = s.searchResults.find((x) => x.id === Number(b.dataset.add));
      s.selected.set(c.id, c);
    })));
    $$('[data-remove]', el).forEach((b) => b.addEventListener('click', () => keepScroll(() => {
      s.selected.delete(Number(b.dataset.remove));
    })));

    const search = $('#search', el);
    const runSearch = debounce(async () => {
      s.search = search.value.trim();
      s.searchResults = s.search ? await api('GET', `/courses?q=${encodeURIComponent(s.search)}`).catch(() => []) : [];
      mount($('#search-results', el), searchResults());
      bindResults();
    });
    search.addEventListener('input', runSearch);
    function bindResults() {
      $$('#search-results [data-add], #search-results [data-remove]', el).forEach((b) => b.addEventListener('click', () => {
        if (b.dataset.add) s.selected.set(Number(b.dataset.add), s.searchResults.find((x) => x.id === Number(b.dataset.add)));
        else s.selected.delete(Number(b.dataset.remove));
        keepScroll(() => {});
        $('#search', el).focus();
      }));
    }

    $('#finish', el).addEventListener('click', async () => {
      s.saving = true;
      draw();
      try {
        await api('PUT', '/me/profile', { name: s.name, department_id: s.deptId, stream_id: s.streamId });
        await api('PUT', '/me/courses', { course_ids: [...s.selected.keys()] });
        await refreshUser();
        toast(editing ? 'Your courses are updated.' : "You're all set!", 'success');
        navigate('/');
      } catch (err) {
        errorToast(err);
        s.saving = false;
        draw();
      }
    });
  }

  // Returning users editing their setup start at the course step.
  if (s.deptId && s.streamId && dept() && stream()) {
    await loadStreamCourses();
    s.step = 3;
  }
  draw();
}
