# Site search with Typesense: setup and use (26 Dec 2026)

Firestore stays the only place where data is stored. Typesense holds a copy of the fields members can search. If the copy is lost, rebuild it from Admin.

**Until step 3 is done nothing changes for members.** The app keeps its old search.

## 1. Create the Typesense cluster

1. Sign up at <https://cloud.typesense.org> and create a cluster: 0.5 GB memory, in the region nearest your Firestore database.
   - For staging, one node is enough.
   - For launch, turn on High Availability (three nodes).
2. When it is ready, choose *Generate API Keys*. Keep the file private. You need three values:
   - the host name, such as `abc123.a1.typesense.net`;
   - the **admin** key;
   - the **search-only** key. It must allow searching only.

Never put these keys in the repository, in chat, or in the app's settings pages.

## 2. Store the keys (PowerShell)

Each command asks for the value, so it does not stay in your command history.

```powershell
gcloud config set project tankonomics
foreach ($n in "typesense-host","typesense-admin-key","typesense-search-key") {
  $v = Read-Host "Value for $n" -MaskInput     # PowerShell 7. In PowerShell 5 leave out -MaskInput.
  $f = New-TemporaryFile
  [IO.File]::WriteAllText($f, $v)
  gcloud secrets create $n --replication-policy=automatic --data-file=$f
  Remove-Item $f
}
```

Give the Cloud Run service account two roles in the Google Cloud console, under *IAM*:
- **Secret Manager Secret Accessor**, to read the keys;
- **Cloud Datastore User**, to read Firestore for the index.

## 3. Switch it on

Do this only after step 2. If the secrets don't exist, the deployment fails.

In `cloudbuild.yaml`, change two lines and push:

```yaml
      - --timeout=300s
      - --set-secrets=GEMINI_API_KEY=gemini-key:latest,RESEND_API_KEY=resend-key:latest,TYPESENSE_HOST=typesense-host:latest,TYPESENSE_ADMIN_KEY=typesense-admin-key:latest,TYPESENSE_SEARCH_KEY=typesense-search-key:latest
```

The longer timeout gives a rebuild of 20,000 companies time to finish.

## 4. Fill the index

Open Admin → Companies → *Site search* and choose **Rebuild all**. Then search for a company, a former name and a misspelt name.

## 5. Try it on staging first

Add the three values to a file named `staging.local.env` on your computer (never commit it), then run:

```powershell
gcloud auth application-default login
npx tsx --env-file=staging.env --env-file=staging.local.env server.ts
```

Use a separate Typesense cluster for staging, or its data will overwrite production's.

## 6. Everyday use

| What happens | What to do |
|---|---|
| A company, job, group, topic, event, survey, post or news item is saved or deleted in the app | Nothing. Search updates by itself |
| Companies are imported from TWI, or company data is emptied | Rebuild *Companies* |
| Records are changed in the Firebase console | Rebuild that index |
| A search field is added in `src/server/searchIndex.ts` | Deploy, then rebuild that index |

A rebuild fills a new copy and then switches to it, so search keeps working. If it fails, the previous copy stays in use.

## 7. Privacy

- Only approved members and admins receive a search key. It lasts one hour, so a member you reject can still search for up to an hour.
- Email, phone, legal names and registration details are never copied. `src/server/searchIndex.ts` lists every field that is.
- Private or unapproved groups and closed jobs are left out.

## 8. Tests

`npx tsx --test test/search.test.ts` runs against a stand-in for Typesense and the database. It needs no account.
