import { answer, Problem, text, validEmail } from '../lib/http.js';
import { openSheet } from '../lib/sheets.js';

export const POST = (request) => answer(async () => {
  const data = await request.json().catch(() => null);
  if (!data || typeof data !== 'object') throw new Problem('Invalid request.');
  if (text(data.website, 10)) return { ok: true }; // bot trap
  const email = text(data.email, 200).toLowerCase();
  if (!validEmail(email)) throw new Problem('Invalid email.');
  const pick = (v, list) => (list.includes(v) ? v : '');
  const sheet = await openSheet(process.env);
  await sheet.addSignup([new Date().toISOString(), email, text(data.game, 100), pick(data.plan, ['15', '29', '59']), pick(data.pay, ['yes', 'less', 'no']), text(data.source, 50)]);
  return { ok: true };
});
