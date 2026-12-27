# ClutchCast landing page

Static page in `public/`, sign-up endpoint in `functions/api/reserve.js` (Cloudflare Pages + D1).

## Deploy
1. Cloudflare Pages: connect this repo. Framework: None. Build command: empty. Output directory: `public`.
2. Create a D1 database named `clutchcast`.
3. Pages project settings: add a D1 binding, variable name `DB`, then redeploy.

The table is created on the first sign-up. Use links like `/?from=dm` to track where sign-ups come from.

    SELECT * FROM reservations ORDER BY created_at DESC;

## Leads page (`/leads`)

Find creators on YouTube, draft an email with Gemini, then send it from your own mail app. Also lists sign-ups.

Add these as **secrets** in the Pages project settings, then redeploy. Never commit them.

| Name | What it is |
|---|---|
| `ADMIN_KEY` | A password you make up, at least 16 characters |
| `YOUTUBE_API_KEY` | Google Cloud key with YouTube Data API v3 enabled |
| `GEMINI_API_KEY` | Key from Google AI Studio |
| `SENDER_NAME` | Name at the end of each email (optional) |
| `GEMINI_MODEL` | Optional, defaults to `gemini-3.5-flash` |

Limits: 10 emails a day, one follow-up after 4 days, none after a reply or a "no". YouTube details are deleted after 30 days.
