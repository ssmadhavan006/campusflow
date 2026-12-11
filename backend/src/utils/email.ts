import nodemailer from 'nodemailer';
import { env } from '../config/env';

let transporter: nodemailer.Transporter | null = null;

async function getTransporter(): Promise<nodemailer.Transporter> {
  if (transporter) return transporter;

  if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  } else if (env.IS_PRODUCTION) {
    throw new Error('SMTP credentials are not configured in production.');
  } else {
    try {
      const testAccount = await nodemailer.createTestAccount();
      transporter = nodemailer.createTransport({
        host: 'smtp.ethereal.email',
        port: 587,
        secure: false,
        auth: {
          user: testAccount.user,
          pass: testAccount.pass,
        },
      });
    } catch (err) {
      console.error('Failed to create Ethereal SMTP transporter, falling back to mock transporter', err);
      transporter = {
        sendMail: async (options: nodemailer.SendMailOptions) => {
          console.log('\n--- [MOCK EMAIL SENDER] ---');
          console.log(`To: ${options.to}`);
          console.log(`Subject: ${options.subject}`);
          console.log(`Body:\n${options.text || options.html}`);
          console.log('---------------------------\n');
          return { messageId: 'mock-id' };
        },
      } as unknown as nodemailer.Transporter;
    }
  }

  return transporter;
}

export async function sendEmail(to: string, subject: string, text: string, html?: string) {
  const client = await getTransporter();
  const info = await client.sendMail({
    from: `"CampusFlow" <${env.SMTP_FROM}>`,
    to,
    subject,
    text,
    html,
  });

  const previewUrl = nodemailer.getTestMessageUrl(info);
  if (previewUrl) {
    console.log(`[EMAIL PREVIEW URL] View email: ${previewUrl}`);
  }
  return info;
}

export async function sendPasswordResetEmail(to: string, resetUrl: string) {
  const subject = 'Reset your CampusFlow password';
  const text = `Use this link within 30 minutes to set a new password for your CampusFlow account:\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`;
  return sendEmail(to, subject, text);
}
