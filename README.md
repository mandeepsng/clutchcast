# ClutchCast site

Static pages in `public/`, API routes in `api/`, hosted on Vercel. Leads and sign-ups live in one Google Sheet.

- `/` landing page. Sign-ups go to a `Signups` tab in the sheet.
- `/leads` private page to review, edit, test and approve messages.
- `/api/cron` runs once a day at about 15:00 UTC: checks Gmail for replies, then sends approved emails.

## Set up

1. **Google Cloud**: enable the Google Sheets API, create a service account, and download its JSON key.
2. **Sheet**: share it with the service account's email as Editor. Set general access to Restricted.
3. **Gmail**: turn on 2-Step Verification for the sending account and create an app password.
4. **Vercel**: import this repo, add the variables below, and deploy. Redeploy after changing any of them.

| Variable | Value |
|---|---|
| `SHEET_ID` | The long id in the sheet's link |
| `GOOGLE_SERVICE_ACCOUNT` | The whole JSON key file |
| `GMAIL_USER` | The address that sends |
| `GMAIL_APP_PASSWORD` | The app password |
| `SENDER_NAME` | Your name, shown to creators |
| `POSTAL_ADDRESS` | Postal address added to every email |
| `ADMIN_KEY` | Password for `/leads`, 16 or more characters |
| `CRON_SECRET` | Another random value, 16 or more characters |
| `GEMINI_API_KEY` | Optional, for rewriting messages |
| `GEMINI_MODEL` | Optional, defaults to `gemini-3.5-flash` |
| `LEADS_TAB` | Optional, defaults to the first tab |

Never commit any of these.

## Status in the sheet

`New` → `Approved` → `Sent` → `Follow-up Approved` → `Followed Up`. Also `Replied`, `Not Interested` and `Skipped`.
`Sending` means a send stopped halfway: check the Sent folder, then correct it by hand. It is never retried automatically.

Limits: 5 emails a day including follow-ups, one follow-up after 4 days, none after a reply. The app adds `Sent At` and `Follow-up Sent At` columns.

Run the tests with `npm test`.
