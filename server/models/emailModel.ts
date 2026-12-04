import nodemailer, { type Transporter } from 'nodemailer';

interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

let cachedSig = '';
let cachedTransporter: Transporter | null = null;

function readSmtpConfig(): SmtpConfig | null {
  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  if (!host || !user || !pass) return null;

  const parsedPort = Number.parseInt((process.env.SMTP_PORT || '587').trim(), 10);
  const port = Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535 ? parsedPort : 587;
  const secureEnv = (process.env.SMTP_SECURE || '').trim().toLowerCase();
  const secure = secureEnv === 'true' || secureEnv === '1' ? true : secureEnv === 'false' || secureEnv === '0' ? false : port === 465;
  const rawFrom = (process.env.SMTP_FROM || '').replace(/[\r\n]/g, '').trim();
  const from = rawFrom || `ESTM Entraide <${user.replace(/[\r\n]/g, '')}>`;

  return { host, port, secure, user, pass, from };
}

export function isEmailConfigured(): boolean {
  return readSmtpConfig() !== null;
}

function getTransporter(cfg: SmtpConfig): Transporter {
  const sig = `${cfg.host}|${cfg.port}|${cfg.secure}|${cfg.user}|${cfg.pass}`;
  if (cachedTransporter && cachedSig === sig) {
    return cachedTransporter;
  }
  cachedTransporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    connectionTimeout: 4000,
    greetingTimeout: 4000,
    socketTimeout: 7000,
  });
  cachedSig = sig;
  return cachedTransporter;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class EmailNotConfiguredError extends Error {
  constructor() {
    super("L'envoi d'e-mails de vérification n'est pas encore configuré sur le serveur (paramètres SMTP manquants).");
    this.name = 'EmailNotConfiguredError';
  }
}

export async function sendRegistrationCodeEmail(to: string, code: string, recipientName: string): Promise<void> {
  const cfg = readSmtpConfig();
  if (!cfg) {
    throw new EmailNotConfiguredError();
  }

  const safeRecipient = to.replace(/[\r\n]/g, '').trim();
  const cleanName = recipientName.replace(/[\r\n]/g, ' ').trim().slice(0, 80) || 'Étudiant(e)';
  const safeHtmlName = escapeHtml(cleanName);
  const safeCode = escapeHtml(code);

  const transporter = getTransporter(cfg);

  const subject = `${code} — Code de vérification ESTM Entraide`;
  const text = [
    `Bonjour ${cleanName},`,
    '',
    'Voici ton code de vérification pour finaliser la création de ton compte sur ESTM Entraide :',
    '',
    `    ${code}`,
    '',
    'Ce code est valable pendant 15 minutes et ne doit être communiqué à personne.',
    "Si tu n'es pas à l'origine de cette demande, ignore simplement cet e-mail.",
    '',
    'ESTM Entraide — Dakar',
  ].join('\n');

  const html = `
<!DOCTYPE html>
<html lang="fr">
  <body style="margin:0;padding:24px;background-color:#f4f7fb;font-family:Arial,Helvetica,sans-serif;color:#152033;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:14px;border:1px solid #e2e8f0;overflow:hidden;">
      <tr>
        <td style="background:#0f4c81;padding:20px 24px;color:#ffffff;">
          <div style="font-size:18px;font-weight:700;">ESTM Entraide</div>
          <div style="font-size:12px;opacity:0.9;margin-top:4px;">Vérification de votre adresse e-mail</div>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">
          <p style="margin:0 0 12px;font-size:15px;">Bonjour <strong>${safeHtmlName}</strong>,</p>
          <p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:#334155;">
            Utilise le code de vérification ci-dessous pour confirmer ton adresse e-mail et finaliser ton inscription sur ESTM Entraide :
          </p>
          <div style="margin:20px 0;padding:16px;background:#f0f6ff;border:1px dashed #2563eb;border-radius:10px;text-align:center;">
            <span style="font-family:monospace;font-size:30px;font-weight:700;letter-spacing:6px;color:#0f4c81;">${safeCode}</span>
          </div>
          <p style="margin:0 0 8px;font-size:13px;color:#475569;">
            Ce code expire dans <strong>15 minutes</strong>. Ne le partage avec personne.
          </p>
          <p style="margin:0;font-size:12px;color:#64748b;">
            Si tu n’as pas demandé la création d’un compte, tu peux ignorer ce message.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`.trim();

  await transporter.sendMail({
    from: cfg.from,
    to: safeRecipient,
    subject,
    text,
    html,
  });
}

export async function sendPasswordResetCodeEmail(to: string, code: string, recipientName: string): Promise<void> {
  const cfg = readSmtpConfig();
  if (!cfg) {
    throw new EmailNotConfiguredError();
  }

  const safeRecipient = to.replace(/[\r\n]/g, '').trim();
  const cleanName = recipientName.replace(/[\r\n]/g, ' ').trim().slice(0, 80) || 'Membre';
  const safeHtmlName = escapeHtml(cleanName);
  const safeCode = escapeHtml(code);
  const transporter = getTransporter(cfg);

  const subject = `${code} — Réinitialisation mot de passe ESTM Entraide`;
  const text = [
    `Bonjour ${cleanName},`,
    '',
    'Voici ton code de réinitialisation de mot de passe sur ESTM Entraide :',
    '',
    `    ${code}`,
    '',
    'Ce code est valable pendant 1 heure. Ne le communique à personne.',
    "Si tu rencontres un problème, contacte l'administrateur pour qu'il vérifie ton compte.",
    '',
    'ESTM Entraide — Dakar',
  ].join('\n');

  const html = `
<!DOCTYPE html>
<html lang="fr">
  <body style="margin:0;padding:24px;background-color:#f4f7fb;font-family:Arial,Helvetica,sans-serif;color:#152033;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:14px;border:1px solid #e2e8f0;overflow:hidden;">
      <tr>
        <td style="background:#0f4c81;padding:20px 24px;color:#ffffff;">
          <div style="font-size:18px;font-weight:700;">ESTM Entraide</div>
          <div style="font-size:12px;opacity:0.9;margin-top:4px;">Réinitialisation de votre mot de passe</div>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">
          <p style="margin:0 0 12px;font-size:15px;">Bonjour <strong>${safeHtmlName}</strong>,</p>
          <p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:#334155;">
            Utilise le code ci-dessous pour réinitialiser ton mot de passe sur ESTM Entraide :
          </p>
          <div style="margin:20px 0;padding:16px;background:#f0f6ff;border:1px dashed #2563eb;border-radius:10px;text-align:center;">
            <span style="font-family:monospace;font-size:30px;font-weight:700;letter-spacing:6px;color:#0f4c81;">${safeCode}</span>
          </div>
          <p style="margin:0 0 8px;font-size:13px;color:#475569;">
            Ce code expire dans <strong>1 heure</strong>. Ne le partage avec personne.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`.trim();

  await transporter.sendMail({
    from: cfg.from,
    to: safeRecipient,
    subject,
    text,
    html,
  });
}
