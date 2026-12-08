const nodemailer = require('nodemailer');

let transporter = null;
let usingTestAccount = false;

function isConfigured() {
    const { SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
    return Boolean(SMTP_HOST && SMTP_USER && SMTP_PASS);
}

// Without SMTP credentials a local/demo server can still run the whole reset flow
// through an Ethereal test inbox: the mail is not delivered to a real address, but
// its preview link is printed to the console. Production never falls back like this,
// so a deployed server with no SMTP keeps /auth/forgot-password at 503.
function testInboxEnabled() {
    return process.env.NODE_ENV !== 'production' && process.env.EMAIL_TEST_INBOX !== 'false';
}

function canSend() {
    return isConfigured() || testInboxEnabled();
}

async function getTransporter() {
    if (transporter) return transporter;

    if (isConfigured()) {
        const { SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_PORT, SMTP_SECURE } = process.env;
        const port = Number(SMTP_PORT) || 587;
        transporter = nodemailer.createTransport({
            host: SMTP_HOST,
            port,
            secure: String(SMTP_SECURE).toLowerCase() === 'true' || port === 465,
            auth: { user: SMTP_USER, pass: SMTP_PASS },
        });
        return transporter;
    }

    if (!testInboxEnabled()) {
        throw new Error(
            'Email delivery is not configured. Set SMTP_HOST, SMTP_USER and SMTP_PASS in backend/.env ' +
            '(SMTP_PORT and SMTP_SECURE are optional), then restart the server.'
        );
    }

    const account = await nodemailer.createTestAccount();
    transporter = nodemailer.createTransport({
        host: account.smtp.host,
        port: account.smtp.port,
        secure: account.smtp.secure,
        auth: { user: account.user, pass: account.pass },
    });
    usingTestAccount = true;
    console.log(
        `[EMAIL] No SMTP configured — using the Ethereal test inbox ${account.user}. ` +
        'Mail is not delivered to real addresses; a preview link is printed after each send.'
    );
    return transporter;
}

function buildPasswordResetEmail({ name, resetUrl, token }) {
    const greeting = name ? `Hello ${name},` : 'Hello,';

    const text = [
        greeting,
        '',
        'We received a request to reset the password for your Nandha Engineering College Portal account.',
        '',
        'Reset your password using this link (valid for 1 hour):',
        resetUrl,
        '',
        'If the link does not work, use this reset code:',
        token,
        '',
        'If you did not request a password reset, you can ignore this email. Your password will not change.',
    ].join('\n');

    const html = `
        <div style="font-family: Arial, Helvetica, sans-serif; color: #1e293b; line-height: 1.6; max-width: 560px; margin: 0 auto;">
            <h2 style="color: #1e3a8a; margin-bottom: 0.5rem;">Reset your password</h2>
            <p>${greeting}</p>
            <p>We received a request to reset the password for your Nandha Engineering College Portal account.</p>
            <p style="margin: 1.5rem 0;">
                <a href="${resetUrl}" style="background: #2563eb; color: #ffffff; padding: 0.75rem 1.25rem; border-radius: 0.5rem; text-decoration: none; font-weight: bold;">Reset password</a>
            </p>
            <p>This link is valid for 1 hour. If the button does not work, copy this address into your browser:</p>
            <p style="word-break: break-all; color: #2563eb;">${resetUrl}</p>
            <p>Or use this reset code:</p>
            <p style="font-family: Consolas, monospace; background: #f1f5f9; padding: 0.75rem; border-radius: 0.5rem; word-break: break-all;">${token}</p>
            <p style="color: #64748b; font-size: 0.875rem;">If you did not request a password reset, you can ignore this email. Your password will not change.</p>
        </div>
    `.trim();

    return { subject: 'Reset your password — Nandha Engineering College Portal', text, html };
}

async function sendPasswordResetEmail({ to, name, token }) {
    const baseUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '');
    const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(token)}`;
    const transport = await getTransporter();
    const from = process.env.MAIL_FROM ||
        (usingTestAccount ? 'no-reply@nec.edu' : process.env.SMTP_USER);

    const { subject, text, html } = buildPasswordResetEmail({ name, resetUrl, token });

    const info = await transport.sendMail({ from, to, subject, text, html });

    if (usingTestAccount) {
        const previewUrl = nodemailer.getTestMessageUrl(info);
        if (previewUrl) {
            console.log(`[EMAIL] Reset email for ${to} (test inbox, not delivered): ${previewUrl}`);
        }
    }
    return info;
}

// Opens a connection and authenticates without sending anything, so a wrong host,
// port or password is reported at startup instead of on the first reset request.
async function verify() {
    const transport = await getTransporter();
    await transport.verify();
}

module.exports = { sendPasswordResetEmail, buildPasswordResetEmail, isConfigured, canSend, testInboxEnabled, verify };
