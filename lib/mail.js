import nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { Problem } from './http.js';

export function openMail(env) {
  if (!env.GMAIL_USER || !env.GMAIL_APP_PASSWORD) throw new Problem('GMAIL_USER and GMAIL_APP_PASSWORD are not set.', 500);
  const local = env.TEST_HOST === '127.0.0.1'; // stand-in servers for local tests only
  const auth = { user: env.GMAIL_USER, pass: env.GMAIL_APP_PASSWORD.replace(/\s/g, '') };
  const smtp = nodemailer.createTransport({ host: local ? env.TEST_HOST : 'smtp.gmail.com', port: local ? 2525 : 465, secure: !local, ignoreTLS: local, auth, connectionTimeout: 20000, socketTimeout: 30000 });
  return {
    send: ({ to, subject, body, messageId, inReplyTo }) =>
      smtp.sendMail({ from: { name: env.SENDER_NAME, address: env.GMAIL_USER }, to, subject, text: body, messageId, inReplyTo, references: inReplyTo }),
    // Returns the addresses that have written to us since the given date.
    async repliesFrom(addresses, since) {
      const found = new Set();
      const imap = new ImapFlow({ host: local ? env.TEST_HOST : 'imap.gmail.com', port: local ? 1143 : 993, secure: !local, auth, logger: false, disableCompression: true, connectionTimeout: 20000, socketTimeout: 30000 });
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
