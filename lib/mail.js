import nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { Problem } from './http.js';

export function openMail(env) {
  if (!env.GMAIL_USER || !env.GMAIL_APP_PASSWORD) throw new Problem('GMAIL_USER and GMAIL_APP_PASSWORD are not set.', 500);
  const auth = { user: env.GMAIL_USER, pass: env.GMAIL_APP_PASSWORD.replace(/\s/g, '') };
  const smtp = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth });
  return {
    send: ({ to, subject, body, messageId, inReplyTo }) =>
      smtp.sendMail({ from: { name: env.SENDER_NAME, address: env.GMAIL_USER }, to, subject, text: body, messageId, inReplyTo, references: inReplyTo }),
    // Returns the addresses that have written to us since the given date.
    async repliesFrom(addresses, since) {
      const found = new Set();
      const imap = new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth, logger: false });
      await imap.connect();
      try {
        const lock = await imap.getMailboxLock('INBOX');
        try {
          for (const from of addresses) if ((await imap.search({ from, since }, { uid: true }) || []).length) found.add(from);
        } finally { lock.release(); }
      } finally { await imap.logout().catch(() => {}); }
      return found;
    },
  };
}
