# Deploying Pocket Ledger to Azure

Everything in `main.bicep` runs on free tiers: App Service F1 (API), Static Web Apps Free (frontend),
Azure SQL free offer (auto-pauses at the free limit), and a $1/month budget alert.

## Two different object IDs

| Value | Where it comes from | Used for |
|---|---|---|
| Token `oid` (`00000000-0000-0000-…`) | The access token / Access denied screen | `allowedObjectIds` (API allow-list) |
| Portal object ID | Azure Portal → Microsoft Entra ID → Users → you | `sqlAdminObjectId` (SQL admin) |

## 1. Deploy the resources

```powershell
az login
az group create --name rg-pocketledger --location southeastasia
az deployment group create --resource-group rg-pocketledger --template-file infra/main.bicep `
  --parameters entraClientId=<client-id> `
               allowedObjectIds='["<token-oid>"]' `
               sqlAdminObjectId=<portal-object-id> sqlAdminLogin=<your-email> `
               budgetEmail=<your-email>
```

Note the outputs: `apiName`, `apiUrl`, `webUrl`.

## 2. Let the API into the database

Open the `PocketLedger` database as the SQL admin (SSMS with "Microsoft Entra MFA", or the Portal query
editor), replace `<api-name>` in `grant-api-db-access.sql`, and run it once.

## 3. Entra app registration

Add `<webUrl>/login` as an SPA redirect URI.

## 4. GitHub Actions settings (Settings → Secrets and variables → Actions)

| Kind | Name | Value |
|---|---|---|
| Variable | `AZURE_WEBAPP_NAME` | `apiName` output |
| Secret | `AZURE_WEBAPP_PUBLISH_PROFILE` | Portal → API web app → Download publish profile (enable "SCM Basic Auth" first) |
| Variable | `VITE_API_BASE_URL` | `apiUrl` output |
| Variable | `VITE_ENTRA_CLIENT_ID` | client ID |
| Variable | `VITE_ENTRA_API_SCOPE` | `api://<client-id>/access_as_user` |
| Variable | `VITE_APP_VERSION` | e.g. `1.0.0` |
| Secret | `AZURE_STATIC_WEB_APPS_API_TOKEN` | Portal → Static Web App → Manage deployment token |

Pushes to `main` then build, test and deploy both apps. Until the variables exist, the workflows only build and test.
