import { $, $$, api, html, mount, toast, errorToast } from '../lib.js';
import { bindDelete, resourceItem } from './course.js';

export async function adminView(el) {
  const s = { status: 'pending' };
  const departments = await api('GET', '/departments');

  async function draw() {
    const [stats, items] = await Promise.all([api('GET', '/admin/stats'), api('GET', `/admin/resources?status=${s.status}`)]);
    mount(el, html`
      <div class="container">
        <h1>Admin</h1>
        <div class="stats">
          ${[['Users', stats.users], ['With courses', stats.onboarded], ['Courses', stats.courses],
             ['Published', stats.approved], ['Pending', stats.pending], ['Views', stats.downloads]]
            .map(([l, n]) => html`<div class="stat card"><span class="stat-n">${n}</span><span class="stat-l">${l}</span></div>`)}
        </div>

        <h2>Uploads</h2>
        <nav class="tabs">
          ${['pending', 'approved', 'rejected'].map((st) => html`
            <button class="tab ${s.status === st ? 'active' : ''}" data-status="${st}">${st[0].toUpperCase() + st.slice(1)}
              ${st === 'pending' ? html`<span class="count">${stats.pending}</span>` : ''}</button>`)}
        </nav>
        ${items.length
          ? html`<ul class="resources card">${items.map((r) => resourceItem(r, { showCourse: true, admin: true }))}</ul>`
          : html`<div class="empty card"><p class="muted">${s.status === 'pending' ? 'All caught up: nothing waiting for review.' : `No ${s.status} uploads.`}</p></div>`}

        <h2>Add a course</h2>
        <form id="course-form" class="card stack admin-form">
          <div class="row">
            <label class="field"><span>Code</span><input name="code" required placeholder="CS4099" maxlength="12"></label>
            <label class="field grow"><span>Title</span><input name="title" required maxlength="120" placeholder="Course title"></label>
            <label class="field"><span>Credit hours</span><input name="credit_hours" type="number" min="0" max="6" value="3"></label>
          </div>
          <div class="row">
            <label class="field grow"><span>Add to stream roadmap <em>(optional)</em></span>
              <select name="stream_id"><option value="">— none —</option>
                ${departments.map((d) => html`<optgroup label="${d.name}">${d.streams.map((x) => html`<option value="${x.id}">${x.code}: ${x.name}</option>`)}</optgroup>`)}
              </select></label>
            <label class="field"><span>Semester</span>
              <select name="semester">${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => html`<option>${n}</option>`)}</select></label>
          </div>
          <div><button class="btn btn-primary">Add course</button></div>
        </form>
      </div>`);

    $$('[data-status]', el).forEach((b) => b.addEventListener('click', () => { s.status = b.dataset.status; draw().catch(errorToast); }));
    const setStatus = async (id, status) => {
      try {
        await api('POST', `/admin/resources/${id}/status`, { status });
        toast(status === 'approved' ? 'Approved and published.' : 'Rejected.', 'success');
        await draw();
      } catch (err) { errorToast(err); }
    };
    $$('[data-approve]', el).forEach((b) => b.addEventListener('click', () => setStatus(b.dataset.approve, 'approved')));
    $$('[data-reject]', el).forEach((b) => b.addEventListener('click', () => setStatus(b.dataset.reject, 'rejected')));
    bindDelete(el, () => draw().catch(errorToast));

    $('#course-form', el).addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        const c = await api('POST', '/admin/courses', {
          code: f.code.value, title: f.title.value, credit_hours: f.credit_hours.value,
          stream_id: f.stream_id.value || undefined, semester: f.semester.value,
        });
        toast(`${c.code} added.`, 'success');
        f.reset();
        await draw();
      } catch (err) { errorToast(err); }
    });
  }

  await draw();
}
