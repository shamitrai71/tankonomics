# Complaints and removed content

Added 30 December 2026.

## Time limits

| What the person chooses | We must act within |
| --- | --- |
| An intimate or fake image of me, or someone pretending to be me | 2 hours |
| It breaks the law or someone's rights | 36 hours |
| Something else | 7 days |

The person gets a reference and a date straight away, which covers the 24 hours allowed for confirming receipt. The limits are in `src/lib/complaints.ts` and must match the Privacy Policy in `src/lib/legal.ts`.

## How it works

1. A member reports something from its page. Admins add complaints that come by email or phone under **Admin → Complaints → Add a complaint**.
2. Every administrator gets an alert in the app. For the 2-hour and 36-hour kinds they also get an email.
3. They are warned again when a quarter of the time is left, and once more when it runs out.
4. An administrator removes it, suspends the member, leaves it up, or marks it settled another way. A reason is always needed, and the people involved are told.

Removed content is copied to `removed_content` first. Admins can see it, and put it back, under **Removed content**. The database deletes the copy after 180 days. The picture that belongs to it moves to a closed folder in Storage and is deleted after 180 days too.

## Setting it up

1. Deploy the app, then run `firebase deploy --only firestore`.
2. **Warnings when nobody is on the site.** Warnings go out while someone has Tankonomics open. For nights and quiet days, let Google Cloud Scheduler open one address every 10 minutes. Put your own site address in this command and run it once:

   ```
   gcloud scheduler jobs create http complaint-deadlines --project tankonomics --location asia-south1 --schedule "*/10 * * * *" --http-method GET --uri "https://YOUR-SITE/api/complaints/tick"
   ```

   The address needs no password. It returns nothing and only sends warnings that are due.
3. **Emails** reach administrators only after a sending domain is verified in Resend (docs/EMAIL_SETUP.md).
4. **Pictures.** The server moves a removed picture with the Cloud Run service account, which needs the role Storage Object Admin. Without it the content is still removed, and the administrator is told that the picture must be deleted by hand.
