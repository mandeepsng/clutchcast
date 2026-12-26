# ClutchCast landing page

Static page in `public/`, sign-up endpoint in `functions/api/reserve.js` (Cloudflare Pages + D1).

## Deploy
1. Cloudflare Pages: connect this repo. Framework: None. Build command: empty. Output directory: `public`.
2. Create a D1 database named `clutchcast`.
3. Pages project settings: add a D1 binding, variable name `DB`, then redeploy.

The table is created on the first sign-up. Use links like `/?from=dm` to track where sign-ups come from.

    SELECT * FROM reservations ORDER BY created_at DESC;
