const nodemailer = require('nodemailer');

let transporter = null;

function isConfigured() {
    const { SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
    return Boolean(SMTP_HOST && SMTP_USER && SMTP_PASS);
}

function getTransporter() {
    if (transporter) return transporter;

    const { SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_PORT, SMTP_SECURE } = process.env;
    if (!isConfigured()) {
        throw new Error(
            'Email delivery is not configured. Set SMTP_HOST, SMTP_USER and SMTP_PASS in backend/.env ' +
            '(SMTP_PORT and SMTP_SECURE are optional), then restart the server.'
        );
    }

    const port = Number(SMTP_PORT) || 587;
    transporter = nodemailer.createTransport({
        host: SMTP_HOST,
        port,
        secure: String(SMTP_SECURE).toLowerCase() === 'true' || port === 465,
        auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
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
    const from = process.env.MAIL_FROM || process.env.SMTP_USER;

    const { subject, text, html } = buildPasswordResetEmail({ name, resetUrl, token });

    await getTransporter().sendMail({ from, to, subject, text, html });
}

// Opens a connection and authenticates without sending anything, so a wrong host,
// port or password is reported at startup instead of on the first reset request.
async function verify() {
    await getTransporter().verify();
}

module.exports = { sendPasswordResetEmail, buildPasswordResetEmail, isConfigured, verify };
