import { createHash, timingSafeEqual } from 'node:crypto';

export class Problem extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
export const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const validEmail = (v) => /^[^\s@,;<>"?&]+@[^\s@,;<>"?&]+\.[^\s@,;<>"?&]+$/.test(v);
const hash = (s) => createHash('sha256').update(s).digest();
export const sameSecret = (given, wanted) => Boolean(wanted) && wanted.length >= 16 && timingSafeEqual(hash(given || ''), hash(wanted));
export async function answer(work) {
  try { return json(await work()); } catch (e) {
    if (e instanceof Problem) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Something failed on the server. Check the Cloudflare logs.' }, 500);
  }
}
