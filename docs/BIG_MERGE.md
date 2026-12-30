# The Big Merge: loading companies

Added 30 December 2026. Practise on staging first (docs/STAGING_SETUP.md), then do the same on production.

## Files

Keep both on your computer. Never put them in the repo.

- `TWI_companies_….json`: the latest company file
- `TWI_location_sources_….json`: where each verified address came from (seen by admins only)

## Steps, in Admin → Companies

1. **Back up**, then **Empty company data**. Skip this on a new project.
2. **Replace with the standard list** in Admin → Companies → Categories. Company pages need the categories.
3. **Load companies from TankWorldIndia**: choose both files, stay on **All verified**, and read the numbers. **Download the check list** shows every company, with the reason for each one left out.
4. Press **Load**. Keep the page open. Allow about 5 minutes for 6,000 companies.
5. When it finishes, it rebuilds the sign-up list, updates search if Typesense is on, and reads a sample back.
6. Open five company pages, search for three names, and check the sign-up list with a test account.

If it stops, or you press **Stop**, press **Load** again. Companies already there are skipped, and no company is ever half saved.

## What goes in

- Only companies marked registry-verified, each with its locations.
- A company is left out when its public text holds a registration number or an email address. Fix it in TankWorldIndia and load again.
- Email, phone, MSME and sectors go to the admin-only record.
- A parent company that has a page is linked. Any other parent is shown by name (`parentName`).

A second load adds only new companies. It does not update ones that are already in Tankonomics.
