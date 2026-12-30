# Account controls

Added 30 December 2026.

## What members can do

- **Download my data**: a spreadsheet with a sheet for each kind of record. On the member's own profile, and on the approval page.
- **Delete my account**: in the same places. It needs the member's password, or a fresh sign-in with Google, Microsoft, Facebook or Apple.
- **Agree to the Terms**: asked once after sign-in, and again when `effectiveDate` changes in `src/lib/legal.ts`. A reminder shows every 90 days. Both stay off until `approved` is true and every detail is filled in.

## What deleting an account does

| Record | What happens |
| --- | --- |
| Profile, private details, Blueprint, pictures, own posts, comments, connections, likes, follows, blocks, applications, claims, alerts | Deleted |
| Posts, events and surveys made for a company, and forum topics | Kept, without the person's name |
| Jobs they posted | Closed, without their name |
| Company page they manage | Kept, with no owner |
| Content an administrator removed earlier | The 180-day copy stays until its date (docs/COMPLAINTS.md) |
| Messages they sent | Kept for the person who received them |
| Name, email and joining date | Kept in `closed_accounts` for 180 days, readable by admins only, then deleted by the database |

Administrators can't delete their own account. Remove the admin role first.

## Setting it up

1. Deploy the app.
2. Run `firebase deploy --only firestore`. This adds the rules, the lookups that deleting needs and the 180-day clean-up. Building the lookups can take a few minutes. Until then, the dialog says that it isn't switched on yet, and nothing is deleted.
3. Test with an ordinary account, not an admin one.

The server deletes the sign-in through Firebase Authentication. If its service account may not do that, the member's browser does it instead. To let the server do it, give the Cloud Run service account the role Firebase Authentication Admin.

## When you add a new collection

Add it to `src/server/accountApi.ts`. `test/account.test.ts` fails until every collection in `firestore.rules` is either handled there or listed as holding nothing about members.
