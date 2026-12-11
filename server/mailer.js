import nodemailer from 'nodemailer';

export function createMailer(config) {
  const { smtp, appName } = config;

  if (!smtp.host) {
    if (config.production) {
      console.error('SMTP_HOST is not set: sign-in codes cannot be emailed until it is.');
      return {
        configured: false,
        async sendOtp() { throw new Error('SMTP is not configured.'); },
      };
    }
    return {
      configured: false,
      async sendOtp(email, code) {
        console.log(`\n[dev-mail] SMTP not configured. OTP for ${email}: ${code}\n`);
      },
    };
  }

  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
  });

  return {
    configured: true,
    async sendOtp(email, code) {
      await transport.sendMail({
        from: smtp.from,
        to: email,
        subject: `${code} is your ${appName} verification code`,
        text:
          `Your ${appName} verification code is ${code}.\n\n` +
          `It expires in 10 minutes. If you did not request it, you can ignore this email.`,
        html: `
          <div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;padding:24px">
            <h2 style="margin:0 0 8px">${appName}</h2>
            <p>Your verification code is:</p>
            <p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:16px 0">${code}</p>
            <p style="color:#555">It expires in 10 minutes. If you did not request it, you can ignore this email.</p>
          </div>`,
      });
    },
  };
}
