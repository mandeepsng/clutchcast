import { Problem } from './http.js';

const b64 = (v) => Buffer.from(v).toString('base64url');
const column = (i) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
const quote = (tab) => `'${tab.replace(/'/g, "''")}'`;

async function accessToken(env) {
  let key;
  try { key = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT); } catch { throw new Problem('GOOGLE_SERVICE_ACCOUNT must hold the whole JSON key file.', 500); }
  const now = Math.floor(Date.now() / 1000);
  const head = `${b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64(JSON.stringify({
    iss: key.client_email, scope: 'https://www.googleapis.com/auth/spreadsheets', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  }))}`;
  const der = Buffer.from(String(key.private_key).replace(/-----[^-]+-----|\s/g, ''), 'base64');
  const signer = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
    .catch(() => { throw new Problem('The private key in GOOGLE_SERVICE_ACCOUNT is damaged. Paste the JSON file again.', 500); });
  const assertion = `${head}.${b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', signer, new TextEncoder().encode(head))))}`;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  if (!r.ok) throw new Problem('Google refused the service account key.', 502);
  return (await r.json()).access_token;
}

export async function openSheet(env) {
  if (!env.SHEET_ID) throw new Problem('SHEET_ID is not set.', 500);
  const token = await accessToken(env);
  const call = async (path, body, method = body ? 'POST' : 'GET') => {
    const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(env.SHEET_ID)}${path}`, {
      method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body),
    });
    if (!r.ok) {
      console.error('sheets', r.status, await r.text());
      throw new Problem([403, 404].includes(r.status) ? 'The sheet is not shared with the service account as Editor.' : `Google Sheets failed (${r.status}).`, 502);
    }
    return r.json();
  };
  const tabs = (await call('?fields=sheets.properties.title')).sheets.map((s) => s.properties.title);
  const leadsTab = env.LEADS_TAB || tabs[0];
  const range = (r) => `/values/${encodeURIComponent(r)}`;
  return {
    async rows() {
      const [head = [], ...rest] = (await call(range(quote(leadsTab)))).values || [];
      const headers = head.map((h) => String(h).trim());
      return { headers, rows: rest.map((r, i) => ({ row: i + 2, ...Object.fromEntries(headers.map((h, c) => [h, r[c] ?? '']).filter(([h]) => h)) })).filter((r) => r.Creator) };
    },
    set(headers, row, values) { return this.setMany(headers, [[row, values]]); },
    async setMany(headers, changes) {
      const data = changes.flatMap(([row, values]) => Object.entries(values).map(([name, value]) => {
        const c = headers.indexOf(name);
        if (c < 0) throw new Problem(`The sheet has no "${name}" column.`, 500);
        return { range: `${quote(leadsTab)}!${column(c)}${row}`, values: [[value]] };
      }));
      await call('/values:batchUpdate', { valueInputOption: 'RAW', data });
    },
    async addColumns(headers, names) {
      const used = [...headers];
      while (used.length && !used.at(-1)) used.pop();
      const data = names.map((n, i) => ({ range: `${quote(leadsTab)}!${column(used.length + i)}1`, values: [[n]] }));
      await call('/values:batchUpdate', { valueInputOption: 'RAW', data });
    },
    async addSignup(values) {
      if (!tabs.includes('Signups')) {
        await call(':batchUpdate', { requests: [{ addSheet: { properties: { title: 'Signups' } } }] });
        await call(`${range('Signups!A1')}?valueInputOption=RAW`, { values: [['Date', 'Email', 'Game', 'Plan', 'Would pay', 'Source']] }, 'PUT');
      }
      await call(`${range('Signups!A1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: [values] });
    },
  };
}
