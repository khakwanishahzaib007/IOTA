import { $, $$, api, html, icon, mount, toast, errorToast, openModal, closeModal, confirmDialog,
  TYPE_LABEL, TYPE_PLURAL, EXAM_LABEL, fmtSize, fmtDate, plural } from '../lib.js';
import { refreshUser, state } from '../app.js';

const TABS = ['all', 'past_paper', 'notes', 'lecture', 'other'];

export function resourceItem(r, { showCourse = false, admin = false } = {}) {
  const meta = [
    r.type === 'past_paper' && r.exam ? EXAM_LABEL[r.exam] : null,
    r.term || r.year ? [r.term, r.year].filter(Boolean).join(' ') : null,
    r.instructor ? `Instructor: ${r.instructor}` : null,
  ].filter(Boolean);
  const fileUrl = `/api/resources/${r.id}/file`;
  return html`
    <li class="resource" data-id="${r.id}">
      <span class="resource-icon type-${r.type}">${icon(r.type)}</span>
      <div class="resource-main">
        <div class="resource-title">
          ${showCourse ? html`<a class="code" href="#/course/${r.course_id}">${r.course_code}</a>` : ''}
          <strong>${r.title}</strong>
          ${r.status === 'pending' ? html`<span class="badge badge-warn">${icon('clock')} Awaiting review</span>` : ''}
          ${r.status === 'rejected' ? html`<span class="badge badge-danger">Rejected</span>` : ''}
        </div>
        ${meta.length ? html`<div class="resource-meta">${showCourse ? html`<span class="tag">${TYPE_LABEL[r.type]}</span>` : ''}${meta.map((m) => html`<span class="tag">${m}</span>`)}</div>` : ''}
        ${r.description ? html`<p class="resource-desc">${r.description}</p>` : ''}
        <div class="resource-foot">
          <span>by ${r.uploader}${admin && r.uploader_email ? ` (${r.uploader_email})` : ''}</span>
          <span>${fmtDate(r.created_at)}</span>
          ${r.has_file ? html`<span>${r.file_name} · ${fmtSize(r.file_size)}</span>` : ''}
          ${r.status === 'approved' ? html`<span>${plural(r.downloads, 'view')}</span>` : ''}
        </div>
      </div>
      <div class="resource-actions">
        ${r.has_file ? html`
          <a class="btn btn-sm" href="${fileUrl}" target="_blank" rel="noopener">${icon('external')} Open</a>
          <a class="icon-btn" href="${fileUrl}?download=1" title="Download">${icon('download')}</a>` : ''}
        ${r.url ? html`<a class="btn btn-sm" href="${r.url}" target="_blank" rel="noopener noreferrer nofollow">${icon('link')} Link</a>` : ''}
        ${admin && r.status !== 'approved' ? html`<button class="btn btn-sm btn-success" data-approve="${r.id}">${icon('check')} Approve</button>` : ''}
        ${admin && r.status !== 'rejected' ? html`<button class="btn btn-sm btn-ghost" data-reject="${r.id}">${icon('x')} Reject</button>` : ''}
        ${r.can_delete ? html`<button class="icon-btn danger" data-delete="${r.id}" title="Delete">${icon('trash')}</button>` : ''}
      </div>
    </li>`;
}

export function bindDelete(root, onDone) {
  $$('[data-delete]', root).forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmDialog('Delete this upload permanently?', { confirmLabel: 'Delete', danger: true }))) return;
    try {
      await api('DELETE', `/resources/${b.dataset.delete}`);
      toast('Deleted.', 'success');
      onDone();
    } catch (err) { errorToast(err); }
  }));
}

export async function courseView(el, id) {
  const s = { tab: 'all', exam: '', year: '' };
  let course;

  async function load() {
    course = await api('GET', `/courses/${id}`);
  }

  function draw() {
    const res = course.resources;
    const counts = Object.fromEntries(TABS.map((t) => [t, t === 'all' ? res.length : res.filter((r) => r.type === t).length]));
    let list = s.tab === 'all' ? res : res.filter((r) => r.type === s.tab);
    if (s.tab === 'past_paper') {
      if (s.exam) list = list.filter((r) => r.exam === s.exam);
      if (s.year) list = list.filter((r) => String(r.year) === s.year);
    }
    const years = [...new Set(res.filter((r) => r.type === 'past_paper' && r.year).map((r) => r.year))].sort((a, b) => b - a);
    const exams = [...new Set(res.filter((r) => r.type === 'past_paper' && r.exam).map((r) => r.exam))];
    const mine = course.streams.find((x) => x.id === state.user.stream_id);

    mount(el, html`
      <div class="container">
        <a class="link-btn back" href="#/">${icon('arrowLeft')} My courses</a>
        <section class="course-head">
          <div>
            <p class="eyebrow">${course.code}${course.credit_hours ? ` · ${plural(course.credit_hours, 'credit hour')}` : ''}${mine ? ` · Semester ${mine.semester} in ${mine.code}` : ''}</p>
            <h1>${course.title}</h1>
            ${course.streams.length ? html`<p class="muted small">Part of: ${course.streams.map((x) => x.code).join(', ')}</p>` : ''}
          </div>
          <div class="hero-actions">
            <button class="btn btn-ghost" id="toggle-enrol">${course.enrolled ? html`${icon('check')} On my list` : html`${icon('plus')} Add to my courses`}</button>
            <button class="btn btn-primary" id="upload">${icon('upload')} Upload material</button>
          </div>
        </section>

        <nav class="tabs" role="tablist">
          ${TABS.map((t) => html`
            <button role="tab" class="tab ${s.tab === t ? 'active' : ''}" data-tab="${t}" aria-selected="${s.tab === t}">
              ${t === 'all' ? 'All' : TYPE_PLURAL[t]} <span class="count">${counts[t]}</span>
            </button>`)}
        </nav>

        ${s.tab === 'past_paper' && counts.past_paper ? html`
          <div class="filters">
            <select id="f-exam"><option value="">All exams</option>
              ${exams.map((e) => html`<option value="${e}" ${s.exam === e ? 'selected' : ''}>${EXAM_LABEL[e]}</option>`)}</select>
            <select id="f-year"><option value="">All years</option>
              ${years.map((y) => html`<option value="${y}" ${s.year === String(y) ? 'selected' : ''}>${y}</option>`)}</select>
          </div>` : ''}

        ${list.length ? html`<ul class="resources card">${list.map((r) => resourceItem(r))}</ul>` : html`
          <div class="empty card">
            <h3>${res.length ? 'Nothing here yet' : 'No material for this course yet'}</h3>
            <p class="muted">Have ${s.tab === 'all' ? 'slides, notes or past papers' : TYPE_PLURAL[s.tab].toLowerCase()} for ${course.code}? Share them with your batch.</p>
            <button class="btn btn-primary" data-upload-empty>${icon('upload')} Upload material</button>
          </div>`}
      </div>`);
    bind();
  }

  function bind() {
    $$('[data-tab]', el).forEach((b) => b.addEventListener('click', () => { s.tab = b.dataset.tab; s.exam = ''; s.year = ''; draw(); }));
    $('#f-exam', el)?.addEventListener('change', (e) => { s.exam = e.target.value; draw(); });
    $('#f-year', el)?.addEventListener('change', (e) => { s.year = e.target.value; draw(); });
    $('#upload', el).addEventListener('click', () => openUpload(course, s.tab === 'all' ? 'past_paper' : s.tab, reload));
    $('[data-upload-empty]', el)?.addEventListener('click', () => openUpload(course, s.tab === 'all' ? 'past_paper' : s.tab, reload));
    $('#toggle-enrol', el).addEventListener('click', async () => {
      try {
        await api(course.enrolled ? 'DELETE' : 'POST', `/me/courses/${course.id}`);
        course.enrolled = !course.enrolled;
        toast(course.enrolled ? `${course.code} added to your courses.` : `${course.code} removed from your courses.`, 'success');
        refreshUser();
        draw();
      } catch (err) { errorToast(err); }
    });
    bindDelete(el, reload);
  }

  async function reload() {
    await load();
    draw();
  }

  await load();
  draw();
}

function openUpload(course, initialType, onDone) {
  const years = [];
  for (let y = new Date().getFullYear(); y >= 2010; y--) years.push(y);
  const max = state.config.maxUploadMb;

  const dlg = openModal(html`
    <header class="modal-head">
      <h2>Upload to ${course.code}</h2>
      <button class="icon-btn" data-close aria-label="Close">${icon('x')}</button>
    </header>
    <form id="upload-form" class="stack" novalidate>
      <fieldset class="segmented">
        <legend>What are you sharing?</legend>
        ${['past_paper', 'notes', 'lecture', 'other'].map((t) => html`
          <label><input type="radio" name="type" value="${t}" ${t === initialType ? 'checked' : ''}><span>${icon(t)}${TYPE_LABEL[t]}</span></label>`)}
      </fieldset>

      <label class="field"><span>Title</span>
        <input name="title" required maxlength="150" placeholder="e.g. Final exam with solution"></label>

      <div class="row paper-only">
        <label class="field"><span>Exam</span>
          <select name="exam">
            ${Object.entries(EXAM_LABEL).map(([v, l]) => html`<option value="${v}" ${v === 'final' ? 'selected' : ''}>${l}</option>`)}
          </select></label>
        <label class="field"><span>Term</span>
          <select name="term"><option value="">—</option><option>Fall</option><option>Spring</option><option>Summer</option></select></label>
        <label class="field"><span>Year</span>
          <select name="year"><option value="">—</option>${years.map((y) => html`<option>${y}</option>`)}</select></label>
      </div>

      <label class="field"><span>Instructor <em>(optional)</em></span>
        <input name="instructor" maxlength="80" placeholder="e.g. Dr. Ahmed"></label>

      <label class="field"><span>Description <em>(optional)</em></span>
        <textarea name="description" rows="2" maxlength="1000" placeholder="Chapters covered, whether solutions are included…"></textarea></label>

      <label class="dropzone" id="dropzone">
        <input type="file" name="file" accept=".pdf,.png,.jpg,.jpeg,.txt,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip">
        ${icon('upload')}
        <span id="file-label"><strong>Choose a file</strong> or drag it here<br><small>PDF, images, Office files or ZIP · up to ${max} MB</small></span>
      </label>

      <label class="field"><span>…or a link <em>(Google Drive, YouTube playlist…)</em></span>
        <input name="url" type="url" placeholder="https://"></label>

      <p class="form-error" id="upload-error" hidden></p>
      <p class="fine">${state.user.is_admin ? 'As an admin, your upload is published immediately.' : 'Uploads are reviewed by an admin before they appear for everyone. Only share material you are allowed to share.'}</p>

      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn btn-primary" id="upload-submit">${icon('upload')} Upload</button>
      </div>
    </form>`);

  const form = $('#upload-form', dlg);
  const syncType = () => {
    const isPaper = form.type.value === 'past_paper';
    $('.paper-only', dlg).classList.toggle('is-paper', isPaper);
  };
  form.addEventListener('change', syncType);
  syncType();

  const fileInput = form.file;
  const zone = $('#dropzone', dlg);
  const showFile = () => {
    const f = fileInput.files[0];
    mount($('#file-label', dlg), f
      ? html`<strong>${f.name}</strong><br><small>${fmtSize(f.size)} · click to change</small>`
      : html`<strong>Choose a file</strong> or drag it here<br><small>PDF, images, Office files or ZIP · up to ${max} MB</small>`);
    zone.classList.toggle('has-file', !!f);
    if (f && !form.title.value) form.title.value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 150);
  };
  fileInput.addEventListener('change', showFile);
  ['dragenter', 'dragover'].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((ev) => zone.addEventListener(ev, () => zone.classList.remove('drag')));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    if (e.dataTransfer.files.length) { fileInput.files = e.dataTransfer.files; showFile(); }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#upload-error', dlg);
    const fail = (msg) => { err.textContent = msg; err.hidden = false; };
    err.hidden = true;
    const f = fileInput.files[0];
    if (!form.title.value.trim()) return fail('Add a title.');
    if (!f && !form.url.value.trim()) return fail('Attach a file or add a link.');
    if (f && f.size > max * 1024 * 1024) return fail(`That file is larger than ${max} MB.`);
    if (form.type.value === 'past_paper' && !form.year.value) return fail('Pick the year of this past paper.');

    const data = new FormData(form);
    if (form.type.value !== 'past_paper') data.delete('exam');
    if (!f) data.delete('file');
    const btn = $('#upload-submit', dlg);
    btn.disabled = true;
    btn.textContent = 'Uploading…';
    try {
      const r = await api('POST', `/courses/${course.id}/resources`, data);
      closeModal();
      toast(r.status === 'approved' ? 'Published. Thanks for sharing!' : 'Uploaded. It will appear once an admin approves it.', 'success');
      onDone();
    } catch (ex) {
      fail(ex.message);
      btn.disabled = false;
      mount(btn, html`${icon('upload')} Upload`);
    }
  });
}
