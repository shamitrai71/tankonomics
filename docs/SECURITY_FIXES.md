# Security fixes, 26 December 2026

What changed in how Tankonomics stores and protects data, and how to put it live.

## Put it live, in this order

1. **Delete** `src/hooks/useNotifications.ts` and `src/pages/News.tsx` from the repo. Copy in the files from the zip and push.
2. In Google Cloud, under *IAM*, check that the Cloud Run service account has the **Cloud Datastore User** role. Alerts, votes and claims are now written by the server, so they need it.
3. When the new version is live, sign in and open **Admin → Members → Move private details**. If it reports an error, stop here: the old rules are still in place and nothing is broken. Fix step 2 and try again.
4. Deploy the rules: `firebase deploy --only firestore:rules --project tankonomics`
5. Press **Move private details** again. It should say nothing is left to move.

Do steps 1 to 5 in one sitting. Between them, alerts and some saves may not work.

To test on staging first, use `npm run dev:staging` and `--project tankonomics-staging`.

## Where things live now

| Data | Where | Who can read it |
| --- | --- | --- |
| Name, photo, job title, company, skills | `users/{uid}` | Approved members |
| Email, saved jobs, AI use this month | `user_private/{uid}` | The person and admins |
| Blocks | `blocks/{blocker}_{blocked}` | The person who blocked |
| Connections and chats | One record per pair, id = both uids in order | Connections: approved members. Chats: the two people |

## Done by the server

`src/server/actionsApi.ts`: alerts and their emails, survey votes, company claims, AI help, link previews and the one-time move. The browser sends only ids; the server reads the records and works out the rest.

## Settings on Cloud Run

| Name | Needed for |
| --- | --- |
| `RESEND_API_KEY` | Emails. Already set |
| `MAIL_FROM` | The sender, such as `Tankonomics <hello@your-domain>`. Until your domain is verified in Resend, emails reach only the Resend account's own inbox. Steps: `docs/EMAIL_SETUP.md` |
| `GEMINI_API_KEY` | AI help with posts. Already set. The key no longer goes into the website's code |

## Tests

`npm test` runs `firestore.rules` through a small interpreter in `test/rulesEngine.ts`, and the server with a stand-in database. It does not replace a check on staging.
