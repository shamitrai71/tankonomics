# Alert emails

Tankonomics emails members about comments, job applications and claim decisions, through Resend. Until a domain is verified, Resend delivers only to the Resend account's own inbox.

## Set it up once

1. In Resend, open **Domains → Add Domain**. Enter a subdomain kept for alerts, such as `mail.your-domain.com`, and pick the region nearest your members.
2. Open the **Records** tab. Copy each record into your domain's DNS exactly as shown. If your DNS is on Cloudflare, switch the proxy off for any CNAME record.
3. Wait for **Verified**. It often takes about 15 minutes and can take up to 72 hours. If it hasn't changed after that, choose **Restart verification**.
4. Add a DMARC record for the domain. Resend's guide gives the text.
5. In Google Cloud, open **Cloud Build → Triggers**, edit the Tankonomics trigger and add the substitution `_MAIL_FROM`:
   `Tankonomics <alerts@mail.your-domain.com>`
   The address must be on the domain you verified. Don't use a comma in it. If you deploy with a script instead, pass `--substitutions=_MAIL_FROM=...`.
6. Deploy, then open **Admin → Members → Alert emails** and press **Send test email**.

Keep `_MAIL_FROM` empty until step 3 is done. Emails are refused if the sender's domain isn't verified; the alert itself still shows in the app.

The Resend key stays in Secret Manager (`resend-key`). Never put it in the repo.

## What this doesn't cover

Sign-up confirmation and password emails come from Firebase, not Resend. Set their sender under **Firebase → Authentication → Templates**.
