// Pocket Ledger infrastructure, all on Azure free tiers (§7.3).
// Deploy: see infra/README.md.

@description('Region for the API and database. Southeast Asia is closest to Bangkok (D6).')
param location string = 'southeastasia'

@description('Short, lowercase prefix for resource names, e.g. "pocketledger".')
@maxLength(16)
param namePrefix string = 'pocketledger'

@description('Entra app registration client ID (the SPA + API registration).')
param entraClientId string

@description('Consumer-tenant object IDs allowed to use the API: the "oid" in the access token (00000000-0000-0000-…), NOT the Portal object ID.')
param allowedObjectIds array

@description('SQL Entra admin: your user object ID in YOUR tenant (Azure Portal → Users → Object ID). This is the Portal ID, not the token oid.')
param sqlAdminObjectId string

@description('Display name or email of the SQL Entra admin.')
param sqlAdminLogin string

@description('Email for the $1 budget alert.')
param budgetEmail string

@description('First day of the current month, required by the budget API.')
param budgetStartDate string = '${utcNow('yyyy-MM')}-01'

var suffix = uniqueString(resourceGroup().id)
var apiName = '${namePrefix}-api-${suffix}'
var webName = '${namePrefix}-web-${suffix}'
var databaseName = 'PocketLedger'

resource plan 'Microsoft.Web/serverfarms@2024-04-01' = {
  name: '${namePrefix}-plan'
  location: location
  kind: 'linux'
  sku: { name: 'F1', tier: 'Free' }
  properties: { reserved: true }
}

// The SPA: a Linux Node app on the same free plan. The deployed package's start script runs frontend/server.mjs
// (no npm packages; index.html fallback for client routes); see .github/workflows/frontend.yml.
resource web 'Microsoft.Web/sites@2024-04-01' = {
  name: webName
  location: location
  kind: 'app,linux'
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'NODE|22-lts'
      appCommandLine: 'npm start'
      alwaysOn: false // not available on F1
      ftpsState: 'Disabled'
      minTlsVersion: '1.2'
      http20Enabled: true
      appSettings: [
        { name: 'SCM_DO_BUILD_DURING_DEPLOYMENT', value: 'false' } // GitHub Actions builds it
      ]
    }
  }
}

resource sql 'Microsoft.Sql/servers@2023-08-01' = {
  name: '${namePrefix}-sql-${suffix}'
  location: location
  properties: {
    minimalTlsVersion: '1.2'
    publicNetworkAccess: 'Enabled'
    administrators: {
      administratorType: 'ActiveDirectory'
      azureADOnlyAuthentication: true // no SQL passwords anywhere (§4)
      login: sqlAdminLogin
      sid: sqlAdminObjectId
      tenantId: subscription().tenantId
      principalType: 'User'
    }
  }
}

// 0.0.0.0–0.0.0.0 is Azure's "allow Azure services" rule, so the App Service can reach the server.
resource sqlAllowAzure 'Microsoft.Sql/servers/firewallRules@2023-08-01' = {
  parent: sql
  name: 'AllowAzureServices'
  properties: { startIpAddress: '0.0.0.0', endIpAddress: '0.0.0.0' }
}

resource db 'Microsoft.Sql/servers/databases@2023-08-01' = {
  parent: sql
  name: databaseName
  location: location
  sku: { name: 'GP_S_Gen5_2', tier: 'GeneralPurpose', family: 'Gen5', capacity: 2 }
  properties: {
    useFreeLimit: true
    freeLimitExhaustionBehavior: 'AutoPause' // never bill past the free allowance (R1)
    autoPauseDelay: 60
    minCapacity: json('0.5')
    maxSizeBytes: 34359738368 // 32 GB, the free-offer limit
  }
}

resource api 'Microsoft.Web/sites@2024-04-01' = {
  name: apiName
  location: location
  kind: 'app,linux'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'DOTNETCORE|10.0'
      alwaysOn: false // not available on F1
      ftpsState: 'Disabled'
      minTlsVersion: '1.2'
      http20Enabled: true
      appSettings: concat(
        [
          { name: 'Auth__ClientId', value: entraClientId }
          { name: 'Auth__Authority', value: '${environment().authentication.loginEndpoint}consumers' }
          { name: 'Auth__Audience', value: 'api://${entraClientId}' }
          { name: 'Cors__Origins__0', value: 'https://${web.properties.defaultHostName}' }
        ],
        map(allowedObjectIds, (oid, i) => { name: 'Auth__AllowedObjectIds__${i}', value: oid })
      )
      connectionStrings: [
        {
          name: 'PocketLedger'
          type: 'SQLAzure'
          // The API's managed identity signs in; grant it a DB user with infra/grant-api-db-access.sql.
          connectionString: 'Server=tcp:${sql.properties.fullyQualifiedDomainName},1433;Database=${databaseName};Authentication=Active Directory Default;Encrypt=True;'
        }
      ]
    }
  }
}

resource budget 'Microsoft.Consumption/budgets@2023-11-01' = {
  name: '${namePrefix}-budget'
  properties: {
    category: 'Cost'
    amount: 1
    timeGrain: 'Monthly'
    timePeriod: { startDate: budgetStartDate }
    notifications: {
      actualOverZero: {
        enabled: true
        operator: 'GreaterThanOrEqualTo'
        threshold: 100
        thresholdType: 'Actual'
        contactEmails: [budgetEmail]
      }
    }
  }
}

output apiName string = api.name
output apiUrl string = 'https://${api.properties.defaultHostName}'
output webName string = web.name
output webUrl string = 'https://${web.properties.defaultHostName}'
output sqlServer string = sql.properties.fullyQualifiedDomainName
