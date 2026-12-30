import test from 'node:test';
import assert from 'node:assert/strict';
import { runDaily, approve, compose, followUpDue } from '../lib/outreach.js';

const H = ['Creator', 'Channel URL', 'Email', 'Outreach Status', 'First Message', 'Follow-up Message (Day 4)'];
const env = { SENDER_NAME: 'Sam', POSTAL_ADDRESS: '1 Test Street' };
const NOW = Date.parse('2027-01-10T15:00:00Z');
const make = (n, status = 'New', extra = {}) => ({ Creator: `C${n}`, 'Channel URL': `https://y/${n}`, Email: `c${n}@x.co`, 'Outreach Status': status, 'First Message': 'Hi there', 'Follow-up Message (Day 4)': 'Checking in', ...extra });
function setup(leads, over = {}) {
  let headers = [...H, '', '']; const store = leads; const out = [];
  return { store, out, now: () => NOW, env,
    sheet: { rows: async () => ({ headers, rows: store.map((l, i) => ({ row: i + 2, ...l })) }),
      set: async (h, row, v) => { for (const k in v) assert.ok(h.includes(k), k); Object.assign(store[row - 2], v); },
      setMany: async (h, list) => { for (const [row, v] of list) Object.assign(store[row - 2], v); },
      addColumns: async (h, names) => { headers = [...H, ...names]; store.forEach((l) => names.forEach((n) => { l[n] ??= ''; })); } },
    mail: { send: async (m) => { out.push(m); }, repliesFrom: async () => new Set(), ...over } };
}
const old = { 'Sent At': '2027-01-05T15:00:00.000Z', 'Follow-up Sent At': '' };

test('only approved leads are emailed, five a day', async () => {
  const s = setup([make(0), ...[1, 2, 3, 4, 5, 6, 7].map((n) => make(n, 'Approved'))]);
  assert.equal((await runDaily(s)).sent.length, 5);
  await runDaily(s);
  assert.equal(s.out.length, 5);
  assert.equal(s.store[0]['Outreach Status'], 'New');
  assert.equal(s.store[1]['Outreach Status'], 'Sent');
  assert.match(s.out[0].body, /Not interested\?[\s\S]*Sam[\s\S]*1 Test Street/);
});
test('a failed send is never retried', async () => {
  let n = 0; const s = setup([make(1, 'Approved')], { send: async () => { n++; throw Error('timeout'); } });
  assert.equal((await runDaily(s)).problems.length, 1); await runDaily(s);
  assert.equal(n, 1); assert.equal(s.store[0]['Outreach Status'], 'Sending');
});
test('a reply stops the follow-up', async () => {
  const s = setup([make(1, 'Follow-up Approved', { ...old }), make(2, 'Follow-up Approved', { ...old })], { repliesFrom: async () => new Set(['c1@x.co']) });
  const r = await runDaily(s);
  assert.deepEqual([r.replied, r.followedUp], [['C1'], ['C2']]);
  assert.ok(s.out[0].inReplyTo);
});
test('no follow-ups when replies cannot be checked', async () => {
  const s = setup([make(1, 'Follow-up Approved', { ...old })], { repliesFrom: async () => { throw Error('imap'); } });
  await runDaily(s); assert.equal(s.out.length, 0);
});
test('the same address is not emailed twice', async () => {
  const s = setup([make(1, 'Sent', { ...old }), make(2, 'Approved', { Email: 'C1@x.co', 'Sent At': '', 'Follow-up Sent At': '' })]);
  await runDaily(s); assert.equal(s.out.length, 0);
});
test('sending needs a sender and postal address', async () => {
  await assert.rejects(runDaily({ ...setup([make(1, 'Approved')]), env: {} }), /POSTAL_ADDRESS/);
});
test('approve checks the message and email', async () => {
  const s = setup([make(1), make(2, 'New', { Email: '' })]);
  await assert.rejects(approve(s.sheet, env, 'https://y/1', 'The [moment] was great'), /brackets/);
  await assert.rejects(approve(s.sheet, env, 'https://y/2', 'Hi'), /email/);
  await approve(s.sheet, env, 'https://y/1', 'Hi C1'); assert.equal(s.store[0]['Outreach Status'], 'Approved');
});
test('a subject line in the message is used', () => {
  const m = compose({ Creator: 'A', 'First Message': 'Subject: Your solos stream\n\nHi' }, false, env);
  assert.equal(m.subject, 'Your solos stream'); assert.ok(m.body.startsWith('Hi'));
  assert.ok(!followUpDue({ 'Outreach Status': 'Followed Up', ...old }, NOW));
});
test('no follow-up to a lead too old to be checked for replies', async () => {
  const s = setup([make(1, 'Follow-up Approved', { 'Sent At': '2026-10-01T00:00:00.000Z', 'Follow-up Sent At': '' })]);
  await runDaily(s); assert.equal(s.out.length, 0);
});
