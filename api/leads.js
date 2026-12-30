import { answer, Problem, sameSecret, text } from '../lib/http.js';
import { openSheet } from '../lib/sheets.js';
import { openMail } from '../lib/mail.js';
import { writeMessage } from '../lib/gemini.js';
import { approve, compose, DAILY_LIMIT, followUpDue, loadLeads, statusOf, update } from '../lib/outreach.js';

export const POST = (request) => answer(async () => {
  const env = process.env;
  if (!sameSecret(request.headers.get('x-admin-key'), env.ADMIN_KEY)) throw new Problem('Wrong key, or ADMIN_KEY is not set to at least 16 characters.', 401);
  const data = await request.json().catch(() => null);
  if (!data || typeof data !== 'object') throw new Problem('Invalid request.');
  const sheet = await openSheet(env);
  const channel = text(data.channel, 500);
  if (data.action === 'list') {
    const { rows } = await loadLeads(sheet);
    return { limit: DAILY_LIMIT, leads: rows.map((l) => ({
      channel: l['Channel URL'], name: l.Creator, followers: l.Followers, game: l['Main game'], proof: l['Proof of problem'], video: l['Recent video/stream URL'],
      email: l.Email, score: Number(l.Score) || 0, status: statusOf(l), due: followUpDue(l), first: l['First Message'], follow: l['Follow-up Message (Day 4)'],
    })) };
  }
  if (data.action === 'approve') { await approve(sheet, env, channel, data.message); return { ok: true }; }
  if (data.action === 'status') {
    const allowed = { new: ['New', ['approved']], sent: ['Sent', ['follow-up approved']], skipped: ['Skipped', ['new', 'approved']], replied: ['Replied', ['sent', 'follow-up approved', 'followed up']], no: ['Not Interested', null] }[data.status];
    if (!allowed) throw new Problem('Unknown status.');
    await update(sheet, channel, { 'Outreach Status': allowed[0] }, allowed[1]);
    return { ok: true };
  }
  const lead = (await loadLeads(sheet)).rows.find((l) => l['Channel URL'] === channel);
  if (!lead) throw new Problem('That lead is no longer in the sheet.', 404);
  if (data.action === 'write') return { message: await writeMessage(env, lead, data.note, followUpDue(lead)) };
  if (data.action === 'test') {
    if (!env.SENDER_NAME || !env.POSTAL_ADDRESS) throw new Problem('Set SENDER_NAME and POSTAL_ADDRESS first.', 500);
    const follow = followUpDue(lead);
    const m = compose({ ...lead, [follow ? 'Follow-up Message (Day 4)' : 'First Message']: text(data.message, 5000) }, follow, env);
    await openMail(env).send({ to: env.GMAIL_USER, subject: `[Test] ${m.subject}`, body: m.body });
    return { ok: true };
  }
  throw new Problem('Unknown action.');
});
