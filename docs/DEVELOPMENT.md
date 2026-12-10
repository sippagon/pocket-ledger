# Development guide

## Prerequisites

- .NET 10 SDK
- Node 22+
- SQL Server **LocalDB** (installed with Visual Studio or SQL Server Express; check with `sqllocaldb info`)
- An Entra app registration for personal Microsoft accounts (spec §7.6), with SPA redirect URI
  `http://localhost:5173/login`

## First-time setup

1. **API settings.** Copy `backend/src/PocketLedger.Api/appsettings.Development.json.example` to
   `appsettings.Development.json` (gitignored) and fill in:
   - `Auth:ClientId` / `Auth:Audience`: the app registration's client ID
   - `Auth:AllowedObjectIds`: your **token `oid`** (looks like `00000000-0000-0000-xxxx-xxxxxxxxxxxx`).
     This is *not* the object ID shown in Azure Portal. If you get Access denied, the screen shows
     the ID to use.
2. **Frontend settings.** Copy `frontend/.env.example` to `frontend/.env.development` (gitignored)
   and set the client ID and API scope.
3. **Install tools and packages.**

   ```powershell
   dotnet tool restore --tool-manifest backend/dotnet-tools.json
   npm --prefix frontend install
   ```

The database (`PocketLedger` on LocalDB) is created and migrated automatically when the API starts.

## Run

```powershell
dotnet run --project backend/src/PocketLedger.Api --launch-profile http
```

```powershell
npm --prefix frontend run dev
```

Open http://localhost:5173. Vite proxies `/api` to the API on port 5221.

## Test

```powershell
dotnet test backend/PocketLedger.slnx
```

```powershell
npm --prefix frontend test
```

API tests run against a real SQL Server. Each test class creates a throwaway `PocketLedger_Test_<guid>`
database on LocalDB and drops it afterwards. To use another server, set `POCKETLEDGER_TEST_SQL` to a
connection string without a database name (CI does this with a SQL Server container).

## Database migrations

After changing entities or `PocketLedgerDbContext`:

```powershell
dotnet ef migrations add <Name> --project backend/src/PocketLedger.Infrastructure --startup-project backend/src/PocketLedger.Api --output-dir Migrations
```

Migrations are applied at API startup by the `MigrateDatabase` hosted service. A migration that has
reached any database (yours included) is frozen: change the schema with a new migration rather than
regenerating it, which would drop local data.

## MCP connector (Claude)

`/mcp` lets Claude (web, phone, desktop, Claude Code) read and log transactions with the app's rules and sign-in
(spec §6.1; design and risks in `MCP-HANDOFF.md`). It is **off** unless `McpServer:Enabled` is true.

**Turn it on (Azure, once):**

1. Entra → App registrations → **New registration** "Pocket Ledger Claude connector": personal Microsoft accounts
   only; platform **Web**, redirect URI `https://claude.ai/api/mcp/auth_callback`. Certificates & secrets → **New
   client secret** (note the expiry). API permissions → My APIs → Pocket Ledger → `access_as_user` (delegated).
2. API web app → Environment variables: `McpServer__Enabled` = `true`, `McpServer__ResourceUrl` =
   `https://<api-host>/mcp`, `McpServer__Scope` = `api://<api-client-id>/access_as_user`. Saving restarts the app.
   Re-running `infra/main.bicep` replaces the app settings: add these three again afterwards.
3. Claude → Settings → Connectors → **Add custom connector** → `https://<api-host>/mcp`; Advanced settings: the
   connector registration's client ID and secret → Connect, and sign in with the allow-listed account. Claude Code:
   `claude mcp add --transport http pocket-ledger https://<api-host>/mcp`, then `/mcp` to sign in.

**Check:** ask Claude to list your accounts; another Microsoft account gets 403. If sign-in fails with an
`AADSTS…` error, see Risks in `MCP-HANDOFF.md`.

**Turn it off:** `McpServer__Enabled` = `false` (restart is automatic). To cut access completely, also remove the
connector in Claude and delete the connector registration's secret in Entra.

**Locally:** add the same `McpServer` section to `appsettings.Development.json` with `ResourceUrl`
`http://localhost:5221/mcp`, then try it with `npx @modelcontextprotocol/inspector` (sign-in needs a token, so the
tests in `McpTests.cs` are the usual way to exercise it).

## Conventions

- **Per-user data.** Every entity derives from `Entity`. `PocketLedgerDbContext` stamps `UserId` from
  the token on insert and applies a named `User` query filter to every entity. Never set or filter
  `UserId` by hand. A test fails if any entity lacks the filter.
- **Auth is the default.** The fallback authorization policy requires an allow-listed `oid` and the
  `access_as_user` scope. Opt out explicitly with `AllowAnonymous()` (only `/api/health` does).
- **Money** is `decimal(19,4)` end to end and travels as strings in JSON (`"1000.50"`, see
  `MoneyJsonConverter`). The frontend parses and sums it with decimal.js (`lib/money.ts`), never `Number`.
- **Business rules** live in the Core services and fail with `RuleException` (`NotFound` 404, `Conflict`
  409, `Invalid` 400), which the API returns as Problem Details. The frontend shows `detail` in a toast
  unless a mutation sets `meta: { handlesErrors: true }`.
- **Trash.** Transactions also have a `SoftDelete` filter. Code that must see trashed rows (delete-in-use
  checks, merge, restore) uses `db.TransactionsIncludingTrash`, which lifts only that filter. Rows trashed
  in one action share `DeletedAtUtc`, which is how a restore brings back exactly those rows. Rows older
  than `Transaction.TrashRetention` (30 days, also the import undo window) are deleted for good by
  `PurgeTrashAsync` on every `GET /api/me`; there are no background jobs. The Trash page reads
  `ListTrashAsync`; `RestoreAsync` refuses (409) a restore that would leave a transfer with two fees or
  collide with a re-imported row on `UX_Txn_ImportHash`.
- **UTC.** Every `DateTime` column is UTC and is read back as `DateTimeKind.Utc` (a convention in
  `PocketLedgerDbContext`), so JSON sends the "Z"; dates and times of day use `DateOnly` and `TimeOnly`.
- **Balances** have one implementation: `Balances.EffectsAsync` (one grouped query, §5.4). Never store a
  balance; anything that needs one calls it.
- **Transactions** are created with a client-generated `Id` (a retried POST returns the stored row) and
  updated or deleted with `If-Match: "<version>"` (missing → 428, stale → 412). Delete moves to Trash; a transfer's fee
  is a linked expense that is saved, trashed and restored with it.
- **Templates and recurring rules** share `TransactionDraft` and are checked with the transaction rules
  (`TransactionService.ApplyDraftAsync`); never duplicate those checks. Recurring occurrences are made by
  `RecurringService.GenerateDueAsync` on `GET /api/me` and after a rule is saved, through
  `TransactionService.InsertAsync` with `OccurrenceId(rule, date)`, so a repeat run is harmless. Deleting master
  data checks templates and rules too; merge and reset handle all three new tables.
- **Stats charts** share `pages/stats/chart.ts` (`TOP_CATEGORIES`, `moneyTick`, `monthName`); a new chart uses
  it rather than its own formatter or Other rule.
- **Dates** are ledger-local (Asia/Bangkok): `LedgerClock` on the server, `ledgerNow()` in `lib/period.ts`.
  Month periods follow `MonthStartDay` in both `Period.cs` and `lib/period.ts`; keep them in step.
- **Mirrored code.** These pairs must change together, each covered by tests on its side:
  `Period.cs` ↔ `lib/period.ts` (month periods), `CategoryCatalog.cs` ↔ `lib/categories.ts` (icons, palette).
- **UI** uses shadcn/ui components and the design tokens in `frontend/src/index.css` (spec
  Appendix A). Money colors: `text-income`, `text-expense`, `text-positive`, `text-negative`; amounts
  always carry a sign or label too. Add components with `npx shadcn@latest add <name>`, piping `yes n`
  so it keeps existing files instead of stopping at the overwrite prompt.
- **Server state** goes through TanStack Query hooks in `lib/api/`. Every mutation refetches the active
  queries (the `MutationCache` in `App.tsx`), so hooks add no invalidation of their own. The one exception
  is `/me`: `useUpdateSettings` writes it from the PUT response.
- **Saved cache.** Once signed in, the query cache is saved to localStorage (`lib/api/cache.ts`), tied to
  the account and the build, so a reload draws the last data while the API wakes. Sign-out and a 403
  delete it; a 403 from any query re-asks `/me`. Don't persist large or page-only queries (keys starting
  with `import` are left out).
- **Phone layout.** One breakpoint, Tailwind `md` (768 px, the same as `useIsMobile` and the shadcn sidebar):
  write the desktop layout with `md:` and the phone one with `max-md:`. Pages put their content in
  `PageBody` (padding and spacing) under `PageHeader` (which wraps). Grid rows fold on a phone: hide the
  header row, hide or `max-md:order-last max-md:col-span-N` the secondary cells. Keep tap targets 44 px.
- **UI text** lives in `frontend/src/locales/en.ts`; components read `ui.<screen>.<text>` from
  `lib/i18n.ts`, never a literal. Sentences with numbers or names are functions there (plurals included).
  Dates and numbers use `ui.locale` with `Intl`. To add Thai, write `locales/th.ts` typed `Strings`.
- **The selected month** lives in `?month=` through `usePeriod()`, so Transactions and Stats agree and
  links keep it. Totals within one month (day totals, Calendar, Stats by category) are computed in the
  browser from that month's `useTransactions` list; the API aggregates only ranges of months
  (`/summary/monthly`).
- **Keyboard shortcuts** go through `useShortcuts()`, which skips typing, modifiers and open dialogs.
- **Charts** use the shadcn chart component (Recharts) on lazily loaded pages only (`lazy()` in `App.tsx`),
  so Recharts stays out of the main bundle. A chart never identifies things by color alone: it carries
  labels, a legend, or a table beside it.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Access denied after signing in | Put the `oid` shown on that screen in `Auth:AllowedObjectIds`, then restart the API |
| `CREATE DATABASE permission denied` | You're pointing at a SQL Server instance where your login isn't `dbcreator`; use LocalDB |
| Build fails: file locked by `PocketLedger.Api` | Stop the running API before building |
| No default categories for a user created before M2 | Delete that user's `UserSettings` row in the dev database; the next request re-provisions settings and categories |
| "Invalid hook call" in the browser after `npm install` | Restart the Vite dev server (stale dependency cache) |
