const nodemailer = require('nodemailer');
const env = require('../config/env');
const logger = require('../utils/logger');

let cachedTransporter = null;

function getTransporter() {
  if (!env.smtp.configured) {
    return null;
  }

  if (!cachedTransporter) {
    const transportConfig = {
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.port === 465,
    };

    if (env.smtp.user) {
      transportConfig.auth = {
        user: env.smtp.user,
        pass: env.smtp.password,
      };
    }

    cachedTransporter = nodemailer.createTransport(transportConfig);
  }

  return cachedTransporter;
}

/**
 * Sends a transactional email through configured SMTP settings.
 * Never claims email delivery succeeded when SMTP is not configured.
 */
async function sendEmail({ to, subject, text, html, devPreviewUrl }) {
  const transporter = getTransporter();

  if (!transporter) {
    logger.warn('Email was not sent because SMTP is not configured.', {
      subject,
      smtpConfigured: false,
    });

    if (env.isDevelopment && devPreviewUrl) {
      const maskedUrl = String(devPreviewUrl).replace(/([?&]token=)[^&\s]+/gi, '$1[REDACTED]');
      logger.info(`[DEV EMAIL PREVIEW - SMTP NOT CONFIGURED] ${subject}: ${maskedUrl}`);
    }

    return {
      sent: false,
      configured: false,
      reason: 'SMTP_NOT_CONFIGURED',
    };
  }

  try {
    const info = await transporter.sendMail({
      from: env.smtp.from,
      to,
      subject,
      text,
      html,
    });

    return {
      sent: true,
      configured: true,
      messageId: info.messageId,
    };
  } catch (error) {
    logger.error('Failed to deliver email via SMTP.', {
      subject,
      message: error.message,
    });

    return {
      sent: false,
      configured: true,
      reason: 'SMTP_SEND_FAILED',
    };
  }
}

async function sendVerificationEmail({ to, fullName, rawToken }) {
  const verifyUrl = `${env.primaryFrontendUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
  const subject = 'Verify your CTMS account email';
  const text = [
    `Hello ${fullName},`,
    '',
    'Thank you for registering with the College Transportation Management System (CTMS).',
    `Please verify your email address within ${env.auth.emailVerificationTtlHours} hours:`,
    verifyUrl,
    '',
    'If you did not create this account, you can ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #172B4D; max-width: 560px; margin: 0 auto;">
      <h2 style="color: #0B3472;">Verify your CTMS email</h2>
      <p>Hello ${escapeHtml(fullName)},</p>
      <p>Thank you for registering with the College Transportation Management System (CTMS).</p>
      <p>
        <a href="${verifyUrl}" style="display:inline-block;padding:12px 20px;background:#1677F2;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;">
          Verify Email Address
        </a>
      </p>
      <p style="font-size: 13px; color: #526685;">
        This link expires in ${env.auth.emailVerificationTtlHours} hours. If you did not create this account, please ignore this message.
      </p>
    </div>
  `;

  return sendEmail({ to, subject, text, html, devPreviewUrl: verifyUrl });
}

async function sendPasswordResetEmail({ to, fullName, rawToken }) {
  const resetUrl = `${env.primaryFrontendUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
  const subject = 'Reset your CTMS password';
  const text = [
    `Hello ${fullName},`,
    '',
    'We received a request to reset your CTMS password.',
    `Use the link below within ${env.auth.resetTokenTtlMinutes} minutes to set a new password:`,
    resetUrl,
    '',
    'If you did not request a password reset, you can safely ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #172B4D; max-width: 560px; margin: 0 auto;">
      <h2 style="color: #0B3472;">Password Reset Request</h2>
      <p>Hello ${escapeHtml(fullName)},</p>
      <p>We received a request to reset your CTMS account password.</p>
      <p>
        <a href="${resetUrl}" style="display:inline-block;padding:12px 20px;background:#0B3472;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;">
          Reset Password
        </a>
      </p>
      <p style="font-size: 13px; color: #526685;">
        This link expires in ${env.auth.resetTokenTtlMinutes} minutes and can only be used once.
        If you did not request this, you can safely ignore this email.
      </p>
    </div>
  `;

  return sendEmail({ to, subject, text, html, devPreviewUrl: resetUrl });
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

module.exports = {
  isSmtpConfigured: () => env.smtp.configured,
  sendVerificationEmail,
  sendPasswordResetEmail,
};
