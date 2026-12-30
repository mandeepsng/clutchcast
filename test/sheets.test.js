import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { openSheet } from '../lib/sheets.js';

test('signs in, reads rows and writes the right cells', async (t) => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const env = { SHEET_ID: 'abc', GOOGLE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'a@b.iam', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }) };
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, o = {}) => {
    calls.push([String(url), o]);
    const reply = (b) => new Response(JSON.stringify(b));
    if (url.includes('oauth2')) {
      const [h, p, s] = o.body.get('assertion').split('.');
      assert.ok(createVerify('RSA-SHA256').update(`${h}.${p}`).verify(publicKey, s, 'base64url'));
      return reply({ access_token: 't' });
    }
    if (url.includes('fields=')) return reply({ sheets: [{ properties: { title: "Today's leads" } }] });
    if (o.method === 'GET') return reply({ values: [['Creator', 'Email'], ['A', 'a@x.co'], [], ['B']] });
    return reply({});
  });
  const s = await openSheet(env);
  const { headers, rows } = await s.rows();
  assert.deepEqual(rows, [{ row: 2, Creator: 'A', Email: 'a@x.co' }, { row: 4, Creator: 'B', Email: '' }]);
  await s.set(headers, 4, { Email: '=x' });
  assert.deepEqual(JSON.parse(calls.at(-1)[1].body), { valueInputOption: 'RAW', data: [{ range: "'Today''s leads'!B4", values: [['=x']] }] });
  await s.addColumns(Array(24).fill('h'), ['Sent At', 'Follow-up Sent At']);
  assert.deepEqual(JSON.parse(calls.at(-1)[1].body).data.map((d) => d.range), ["'Today''s leads'!Y1", "'Today''s leads'!Z1"]);
  await s.addSignup(['x']);
  assert.match(calls.at(-1)[0], /values\/Signups!A1:append\?/);
});
