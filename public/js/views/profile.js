import { $, api, html, icon, mount, toast, errorToast } from '../lib.js';
import { logout, refreshUser, state } from '../app.js';
import { bindDelete, resourceItem } from './course.js';

export async function profileView(el) {
  async function draw() {
    const u = state.user;
    const uploads = await api('GET', '/me/uploads');
    mount(el, html`
      <div class="container narrow">
        <h1>Your profile</h1>
        <section class="card profile-card">
          <dl class="profile-grid">
            <div><dt>Email</dt><dd>${u.email} <span class="badge badge-ok">${icon('shield')} Verified FASTian</span></dd></div>
            <div><dt>Campus</dt><dd>${u.campus || '—'}</dd></div>
            <div><dt>Department</dt><dd>${u.department_name}</dd></div>
            <div><dt>Degree</dt><dd>${u.stream_name} (${u.stream_code})</dd></div>
            <div><dt>Courses</dt><dd>${u.course_count}</dd></div>
            ${u.is_admin ? html`<div><dt>Role</dt><dd>Admin</dd></div>` : ''}
          </dl>
          <form id="name-form" class="inline-form">
            <label class="field grow"><span>Display name</span>
              <input name="name" maxlength="80" value="${u.name || ''}" placeholder="Shown on your uploads"></label>
            <button class="btn">Save</button>
          </form>
          <div class="profile-actions">
            <a class="btn btn-ghost" href="#/onboarding">Change department, degree or courses</a>
            <button class="btn btn-ghost danger-text" id="signout">${icon('logout')} Sign out</button>
          </div>
        </section>

        <h2>Your uploads</h2>
        ${uploads.length
          ? html`<ul class="resources card">${uploads.map((r) => resourceItem(r, { showCourse: true }))}</ul>`
          : html`<div class="empty card"><p class="muted">You haven't shared anything yet. Open a course and hit “Upload material”.</p></div>`}
      </div>`);

    $('#signout', el).addEventListener('click', logout);
    $('#name-form', el).addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('PUT', '/me/profile', { name: e.target.name.value, department_id: u.department_id, stream_id: u.stream_id });
        await refreshUser();
        toast('Name saved.', 'success');
      } catch (err) { errorToast(err); }
    });
    bindDelete(el, async () => { await draw(); });
  }
  await draw();
}
