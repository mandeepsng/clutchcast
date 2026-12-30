import { answer, Problem, sameSecret } from '../lib/http.js';
import { openSheet } from '../lib/sheets.js';
import { openMail } from '../lib/mail.js';
import { runDaily } from '../lib/outreach.js';

export const GET = (request) => answer(async () => {
  const given = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!sameSecret(given, process.env.CRON_SECRET)) throw new Problem('Not allowed.', 401);
  const report = await runDaily({ sheet: await openSheet(process.env), mail: openMail(process.env), env: process.env });
  console.log(JSON.stringify(report));
  return report;
});
