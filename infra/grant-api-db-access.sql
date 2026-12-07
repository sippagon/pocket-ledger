-- Run once against the PocketLedger database, signed in as the SQL Entra admin
-- (SSMS: "Microsoft Entra MFA", or Azure Portal → database → Query editor).
-- Replace <api-name> with the apiName output of main.bicep (the web app's managed identity has the same name).

CREATE USER [<api-name>] FROM EXTERNAL PROVIDER;
ALTER ROLE db_datareader ADD MEMBER [<api-name>];
ALTER ROLE db_datawriter ADD MEMBER [<api-name>];
ALTER ROLE db_ddladmin   ADD MEMBER [<api-name>]; -- EF migrations run at API startup
