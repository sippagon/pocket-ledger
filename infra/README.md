# Deploying Pocket Ledger to Azure

Everything in `main.bicep` runs on free tiers: one App Service plan F1 (Linux) hosting two web apps, the API
(.NET 10) and the SPA (Node 22, serving the build with `frontend/server.mjs`, which needs no npm packages); Azure SQL free offer (auto-pauses at
the free limit); and a $1/month budget alert.

## Two different object IDs

| Value | Where it comes from | Used for |
|---|---|---|
| Token `oid` (`00000000-0000-0000-…`) | The access token / Access denied screen | `allowedObjectIds` (API allow-list) |
| Portal object ID | Azure Portal → Microsoft Entra ID → Users → you | `sqlAdminObjectId` (SQL admin) |

## 1. Create the resources

With Bicep (recommended):

```powershell
az login
az group create --name rg-pocketledger --location southeastasia
az deployment group create --resource-group rg-pocketledger --template-file infra/main.bicep `
  --parameters entraClientId=<client-id> `
               allowedObjectIds='["<token-oid>"]' `
               sqlAdminObjectId=<portal-object-id> sqlAdminLogin=<your-email> `
               budgetEmail=<your-email>
```

Note the outputs: `apiName`, `apiUrl`, `webName`, `webUrl`. If the free plan hits a quota, add `location=eastasia`.

Or in the Portal, match what the template sets:

| Resource | Settings |
|---|---|
| App Service plan | Linux, F1 (Free) |
| API web app | Runtime **.NET 10**; Always On off; HTTPS only; **system-assigned identity on**. App settings: `Auth__ClientId` = client ID, `Auth__Authority` = `https://login.microsoftonline.com/consumers`, `Auth__Audience` = `api://<client-id>`, `Auth__AllowedObjectIds__0` = token `oid`, `Cors__Origins__0` = the SPA's `https://…azurewebsites.net` URL. Connection string `PocketLedger` (type SQLAzure): `Server=tcp:<sql-server>.database.windows.net,1433;Database=PocketLedger;Authentication=Active Directory Default;Encrypt=True;` |
| SPA web app | Runtime **Node 22 LTS**; Always On off; HTTPS only; Startup Command **`npm start`**; app setting `SCM_DO_BUILD_DURING_DEPLOYMENT` = `false` |
| Azure SQL | Server with Microsoft Entra-only authentication (you as admin); database `PocketLedger`, General Purpose serverless Gen5, max 2 vCores, free offer on, "auto-pause when the free limit is reached"; firewall: allow Azure services |

## 2. Let the API into the database

Open the `PocketLedger` database as the SQL admin (SSMS with "Microsoft Entra MFA", or the Portal query
editor), replace `<api-name>` in `grant-api-db-access.sql` with the API web app's name, and run it once. The
API creates its tables on first start.

## 3. Entra app registration

Under Authentication → Single-page application, add `<webUrl>/login` as a redirect URI.

## 4. GitHub Actions settings (Settings → Secrets and variables → Actions)

| Kind | Name | Value |
|---|---|---|
| Variable | `AZURE_WEBAPP_NAME` | API web app name (`apiName`) |
| Secret | `AZURE_WEBAPP_PUBLISH_PROFILE` | API web app → Download publish profile |
| Variable | `AZURE_WEBAPP_NAME_FE` | SPA web app name (`webName`) |
| Secret | `AZURE_WEBAPP_PUBLISH_PROFILE_FE` | SPA web app → Download publish profile |
| Variable | `VITE_API_BASE_URL` | API URL (`apiUrl`), no trailing slash |
| Variable | `VITE_ENTRA_CLIENT_ID` | client ID |
| Variable | `VITE_ENTRA_API_SCOPE` | `api://<client-id>/access_as_user` |
| Variable | `VITE_APP_VERSION` | e.g. `1.0.0` |
| Variable | `VITE_PORTAL_URL` | Optional: the portal's URL, for a link back to it in the sidebar |
| Variable | `VITE_PORTAL_URL` | Optional: the portal's URL; adds a Portal link to the sidebar |

Publish profiles need basic-auth publishing: on each web app, Configuration → General settings → **SCM Basic
Auth Publishing: On**, then download the profile.

The `VITE_*` values are baked into the frontend at build time: after changing one, run the Frontend workflow
again.

## 5. First deploy

GitHub → Actions → run **Backend**, then **Frontend** ("Run workflow"). After that, pushes to `main` deploy the
app whose folder changed. Until the variables exist, the workflows only build and test.

The first visit after idle can take 30–60 s (free App Service waking, database resuming); the app shows
"Waking up the database…".

## Staying inside the free plan

F1 allows each app **60 CPU minutes a day** and **165 MB of outbound data a day**; past either, the app stops
with **Error 403** until the quota resets (App Service → Quotas shows usage and the reset time). What keeps
usage low:

- **No crash loops.** A failed database migration is logged and retried in the background (1, 5, 15, 60 min)
  instead of stopping the API, which App Service would restart over and over. Check Log stream for the error.
  Bad Auth settings still stop the API on purpose (it never runs open), so set them before the first start.
- **Cheap cold starts.** The API is published ReadyToRun for Linux and uses workstation GC; EF Core logs only
  warnings. The SPA's `server.mjs` has nothing to install.
- **Less data.** `server.mjs` sends Brotli/gzip (the main script drops from about 1.1 MB to 270 KB) and lets
  browsers cache fingerprinted assets for a year.

If the quotas still get in the way, one **B1** plan (Basic, about US$13/month in US regions, a little more in
Southeast Asia; check the pricing calculator) removes them for both apps and allows Always On.
