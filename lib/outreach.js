import { createHash } from 'node:crypto';
import { Problem, text, validEmail } from './http.js';

export const DAILY_LIMIT = 5;
export const FOLLOW_UP_DAYS = 4;
const DAY = 864e5;
const TRACKING = ['Sent At', 'Follow-up Sent At'];
const OPT_OUT = "Not interested? Just say so and I won't message again.";
const FIRST = 'First Message', FOLLOW = 'Follow-up Message (Day 4)', STATUS = 'Outreach Status';

export const statusOf = (l) => text(l[STATUS], 40).toLowerCase() || 'new';
export const emailOf = (l) => text(l.Email, 200).toLowerCase();
const sentAt = (l) => Date.parse(l['Sent At']) || 0;
export const followUpDue = (l, now = Date.now()) => statusOf(l) === 'sent' && sentAt(l) > 0 && now - sentAt(l) >= FOLLOW_UP_DAYS * DAY;
const messageId = (l) => `<clutchcast-${createHash('sha256').update(emailOf(l) + l['Sent At']).digest('hex').slice(0, 24)}@clutchcast.mail>`;

export async function loadLeads(sheet) {
  let data = await sheet.rows();
  for (const need of [STATUS, 'Email', FIRST, FOLLOW, 'Channel URL']) if (!data.headers.includes(need)) throw new Problem(`The sheet has no "${need}" column.`, 500);
  const missing = TRACKING.filter((t) => !data.headers.includes(t));
  if (missing.length) { await sheet.addColumns(data.headers, missing); data = await sheet.rows(); }
  return data;
}

// Rows can move while we work, so find the lead again right before writing.
export async function update(sheet, channel, values, expected) {
  const { headers, rows } = await sheet.rows();
  const matches = rows.filter((r) => r['Channel URL'] === channel);
  if (matches.length !== 1) throw new Problem(matches.length ? 'Two rows have the same channel URL. Remove one first.' : 'That lead is no longer in the sheet.', 409);
  if (expected && !expected.includes(statusOf(matches[0]))) throw new Problem('This lead changed in the sheet. Refresh and try again.', 409);
  await sheet.set(headers, matches[0].row, values);
  return { ...matches[0], ...values };
}

export function compose(lead, followUp, env) {
  let body = text(lead[followUp ? FOLLOW : FIRST], 5000);
  let subject = `One free Short from your stream, ${text(lead.Creator, 60)}`;
  const own = body.match(/^subject:\s*(.+)\r?\n+/i);
  if (own) { subject = own[1].trim(); body = body.slice(own[0].length).trim(); }
  if (!body) throw new Problem('The message is empty.');
  if (/\[[^\]\n]{1,60}\]/.test(body + subject)) throw new Problem('Fill in the [brackets] in the message first.');
  const optOut = /not interested\?|won't (message|email)/i.test(body) ? '' : `\n\n${OPT_OUT}`;
  return {
    subject: (followUp ? `Re: ${subject}` : subject).replace(/[\r\n]+/g, ' ').slice(0, 150),
    body: `${body}${optOut}\n\n${env.SENDER_NAME}\nClutchCast\n${env.POSTAL_ADDRESS}`,
  };
}

export async function approve(sheet, env, channel, message) {
  const { rows } = await loadLeads(sheet);
  const lead = rows.find((r) => r['Channel URL'] === channel);
  if (!lead) throw new Problem('That lead is no longer in the sheet.', 404);
  const follow = followUpDue(lead);
  if (!follow && statusOf(lead) !== 'new') throw new Problem('This lead is not waiting for approval.');
  if (!validEmail(emailOf(lead))) throw new Problem('Add this creator\'s email in the sheet first.');
  const values = { [follow ? FOLLOW : FIRST]: text(message, 5000), [STATUS]: follow ? 'Follow-up Approved' : 'Approved' };
  compose({ ...lead, ...values }, follow, env);
  await update(sheet, channel, values, [follow ? 'sent' : 'new']);
}

export async function runDaily({ sheet, mail, env, now = () => Date.now() }) {
  if (!text(env.SENDER_NAME, 80) || !text(env.POSTAL_ADDRESS, 200)) throw new Problem('Set SENDER_NAME and POSTAL_ADDRESS before sending.', 500);
  const report = { replied: [], sent: [], followedUp: [], problems: [] };
  let { rows } = await loadLeads(sheet);

  const waiting = rows.filter((l) => ['sent', 'follow-up approved', 'followed up'].includes(statusOf(l)) && validEmail(emailOf(l)) && sentAt(l) > now() - 45 * DAY);
  const checked = new Set(waiting.map((l) => l['Channel URL']));
  let repliesChecked = true;
  if (waiting.length) {
    try {
      const found = await mail.repliesFrom([...new Set(waiting.map(emailOf))], new Date(Math.min(...waiting.map(sentAt))));
      const answered = new Set(waiting.filter((l) => found.has(emailOf(l))).map((l) => l['Channel URL']));
      if (answered.size) {
        const fresh = await sheet.rows();
        const hits = fresh.rows.filter((l) => answered.has(l['Channel URL']));
        await sheet.setMany(fresh.headers, hits.map((l) => [l.row, { [STATUS]: 'Replied' }]));
        report.replied.push(...hits.map((l) => l.Creator));
      }
    } catch (e) {
      console.error(e);
      repliesChecked = false;
      report.problems.push('Could not check for replies, so no follow-ups were sent.');
    }
  }

  ({ rows } = await loadLeads(sheet));
  const today = new Date(now()).toISOString().slice(0, 10);
  let left = DAILY_LIMIT - rows.reduce((n, l) => n + TRACKING.filter((t) => String(l[t]).startsWith(today)).length, 0);
  const contacted = new Set(rows.filter((l) => sentAt(l)).map(emailOf));
  const queue = [
    ...(repliesChecked ? rows.filter((l) => statusOf(l) === 'follow-up approved' && checked.has(l['Channel URL']) && sentAt(l) && now() - sentAt(l) >= FOLLOW_UP_DAYS * DAY).map((l) => [l, true]) : []),
    ...rows.filter((l) => statusOf(l) === 'approved').map((l) => [l, false]),
  ];
  for (const [lead, follow] of queue) {
    if (left <= 0) break;
    const channel = lead['Channel URL'], to = emailOf(lead);
    let claimed = false;
    try {
      if (!validEmail(to)) throw new Problem('The email address is not valid.');
      if (!follow && (sentAt(lead) || contacted.has(to))) throw new Problem('This address was already emailed.');
      const message = compose(lead, follow, env);
      // Mark first: if anything stops halfway, the lead stays on "Sending" and is never emailed twice.
      const at = new Date(now()).toISOString();
      const marked = await update(sheet, channel, { [STATUS]: 'Sending', [follow ? 'Follow-up Sent At' : 'Sent At']: at }, [follow ? 'follow-up approved' : 'approved']);
      claimed = true;
      left--;
      contacted.add(to);
      await mail.send({ to, ...message, ...(follow ? { inReplyTo: messageId(lead) } : { messageId: messageId(marked) }) });
      await update(sheet, channel, { [STATUS]: follow ? 'Followed Up' : 'Sent' }, ['sending']);
      report[follow ? 'followedUp' : 'sent'].push(lead.Creator);
    } catch (e) {
      console.error(e);
      report.problems.push(`${lead.Creator}: ${e instanceof Problem ? e.message : 'the email may not have gone out. Check your Sent folder.'}${claimed ? ' Status left on Sending.' : ''}`);
    }
  }
  return report;
}
