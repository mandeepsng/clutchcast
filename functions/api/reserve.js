const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export async function onRequestPost({ request, env }) {
  let data;
  try { data = await request.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }
  if (!data || typeof data !== 'object') return json({ error: 'Invalid JSON' }, 400);
  if (text(data.website, 10)) return json({ ok: true }); // bot trap

  const email = text(data.email, 200).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Invalid email' }, 400);
  const pay = ['yes', 'less', 'no'].includes(data.pay) ? data.pay : '';

  try {
    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS reservations (email TEXT PRIMARY KEY, channel TEXT, pay TEXT, source TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`
    ).run();
    await env.DB.prepare(
      `INSERT INTO reservations (email, channel, pay, source) VALUES (?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET channel = excluded.channel, pay = excluded.pay`
    ).bind(email, text(data.channel, 300), pay, text(data.source, 50)).run();
  } catch (e) {
    console.error(e);
    return json({ error: 'Could not save' }, 500);
  }
  return json({ ok: true });
}
