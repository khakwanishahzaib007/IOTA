import { $, api, html, icon, mount, toast } from '../lib.js';
import { navigate, raw_logo, refreshUser, state } from '../app.js';

export async function loginView(el) {
  const s = { step: 'email', email: '', devCode: null, resendAt: 0, busy: false, error: '' };
  let timer;

  const draw = () => {
    clearInterval(timer);
    const domain = state.config.emailDomain;
    mount(el, html`
      <div class="auth">
        <section class="auth-hero">
          <a class="brand brand-lg" href="#/login">${raw_logo()}<span>${state.config.appName}</span></a>
          <h1>Every lecture, note and past paper for your FAST courses, in one place.</h1>
          <p class="lead">Pick your department and degree, choose your courses, and study from material shared by fellow FASTians.</p>
          <ul class="features">
            <li>${icon('shield')}<div><strong>FASTians only</strong><span>Sign in with your university email and verify it with a one-time code.</span></div></li>
            <li>${icon('layers')}<div><strong>Organised by degree</strong><span>Computing, Electrical Engineering and Management streams, semester by semester.</span></div></li>
            <li>${icon('past_paper')}<div><strong>Past papers that matter</strong><span>Quizzes, sessionals, mids and finals, filtered by exam and year.</span></div></li>
          </ul>
        </section>

        <section class="auth-card card">
          ${s.step === 'email' ? html`
            <h2>Sign in</h2>
            <p class="muted">Use your FAST email. We'll send you a 6-digit code.</p>
            <form id="email-form" class="stack" novalidate>
              <label class="field">
                <span>University email</span>
                <div class="input-icon">${icon('mail')}
                  <input id="email" type="email" name="email" autocomplete="email" required
                    placeholder="l21xxxx@lhr.${domain}" value="${s.email}">
                </div>
              </label>
              ${s.error ? html`<p class="form-error">${s.error}</p>` : ''}
              <button class="btn btn-primary btn-block" ${s.busy ? 'disabled' : ''}>
                ${s.busy ? 'Sending code…' : html`Send code ${icon('arrowRight')}`}
              </button>
            </form>
            <p class="fine">Only addresses ending in <strong>${domain}</strong> (any campus) can sign in.</p>
          ` : html`
            <button class="link-btn back" id="change-email">${icon('arrowLeft')} Use a different email</button>
            <h2>Check your inbox</h2>
            <p class="muted">We sent a 6-digit code to <strong>${s.email}</strong>. It expires in 10 minutes.</p>
            ${s.devCode ? html`<p class="notice">Test mode (no email was sent): your code is <strong>${s.devCode}</strong></p>` : ''}
            <form id="code-form" class="stack" novalidate>
              <label class="field">
                <span>Verification code</span>
                <input id="code" class="otp-input" name="code" inputmode="numeric" autocomplete="one-time-code"
                  maxlength="6" pattern="[0-9]{6}" placeholder="••••••" required>
              </label>
              ${s.error ? html`<p class="form-error">${s.error}</p>` : ''}
              <button class="btn btn-primary btn-block" ${s.busy ? 'disabled' : ''}>${s.busy ? 'Verifying…' : 'Verify and continue'}</button>
            </form>
            <p class="fine">Didn't get it? Check spam, or <button class="link-btn" id="resend" disabled>resend code</button></p>
          `}
        </section>
      </div>
      <footer class="footer">Built by students, for students. Not an official FAST-NUCES service.</footer>`);

    if (s.step === 'email') {
      const input = $('#email', el);
      setTimeout(() => input.focus());
      $('#email-form', el).addEventListener('submit', async (e) => {
        e.preventDefault();
        s.email = input.value.trim().toLowerCase();
        await sendCode();
      });
    } else {
      const input = $('#code', el);
      setTimeout(() => input.focus());
      input.addEventListener('input', () => {
        input.value = input.value.replace(/\D/g, '').slice(0, 6);
        if (input.value.length === 6) $('#code-form', el).requestSubmit();
      });
      $('#code-form', el).addEventListener('submit', async (e) => {
        e.preventDefault();
        await verify(input.value);
      });
      $('#change-email', el).addEventListener('click', () => {
        Object.assign(s, { step: 'email', error: '', devCode: null });
        draw();
      });
      const resend = $('#resend', el);
      resend.addEventListener('click', sendCode);
      const tick = () => {
        const left = Math.ceil((s.resendAt - Date.now()) / 1000);
        resend.disabled = left > 0;
        resend.textContent = left > 0 ? `resend in ${left}s` : 'resend code';
        if (left <= 0) clearInterval(timer);
      };
      tick();
      timer = setInterval(tick, 1000);
    }
  };

  async function sendCode() {
    if (s.busy) return;
    s.busy = true;
    s.error = '';
    draw();
    try {
      const res = await api('POST', '/auth/request-otp', { email: s.email });
      Object.assign(s, { step: 'code', email: res.email, devCode: res.devCode || null, resendAt: Date.now() + res.resendInSeconds * 1000 });
      toast('Code sent. Check your email.', 'success');
    } catch (err) {
      s.error = err.message;
      if (err.data?.retryAfter && s.step === 'email') {
        // A code was sent recently: let them enter it.
        Object.assign(s, { step: 'code', resendAt: Date.now() + err.data.retryAfter * 1000, error: '' });
        toast(err.message, 'info');
      }
    }
    s.busy = false;
    draw();
  }

  async function verify(code) {
    if (s.busy) return;
    if (!/^\d{6}$/.test(code)) {
      s.error = 'Enter the 6-digit code from your email.';
      return draw();
    }
    s.busy = true;
    s.error = '';
    draw();
    try {
      await api('POST', '/auth/verify-otp', { email: s.email, code });
      clearInterval(timer);
      const user = await refreshUser();
      toast('You are verified. Welcome!', 'success');
      navigate(user.onboarded ? '/' : '/onboarding');
      return;
    } catch (err) {
      s.error = err.message;
    }
    s.busy = false;
    draw();
  }

  draw();
  window.addEventListener('hashchange', () => clearInterval(timer), { once: true });
}
