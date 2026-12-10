# Pocket Ledger

A personal finance app for logging income, expenses and transfers, and seeing where the money goes.

It replaces Realbyte *Money Manager*: the same daily-ledger habit, but with the data in **your own
database**, balances that follow one written formula, and an import that never overwrites what you
already have. Sign-in uses **Microsoft Entra ID** with a personal Microsoft account, and the API only
answers allow-listed object IDs. It runs on Azure free tiers: two App Service web apps (API and frontend) and Azure SQL.

## What it does

### Transactions (home)

- **Expense, Income and Transfer**, each with date, time, amount, account, category and a short note.
- **Transfer fees** become a linked *Fees & Charges* expense that is saved, deleted and restored with the
  transfer.
- **Daily list** grouped by day with income and expense totals per day. Today is expanded, other days are
  collapsed, and you can **Expand all / Collapse all**.
- **Month switcher** (‹ December 2026 ›) and **Income · Expense · Net** cards. Net excludes transfers.
  Months follow your **month start day** (e.g. the 25th for a salary cycle).
- **Calendar tab:** the month as a grid from your first day of week, with each day's income and expense;
  click a day to see its transactions.
- **Monthly tab:** the year's 12 months with income, expense, net and count; click one to open it.
- **Filters:** note search, type, account, and category (from Stats); under **Filters**, a date range across
  months and an amount range.
- **Row menu:** Edit, Duplicate to today, Delete (to Trash, with **Undo**).
- **Add / edit panel:** a large amount field and a category grid with search. Accounts show their
  balances. Your last-used account and category are preselected. **Save & add another** keeps type,
  account and date.
- **Instant saves:** new entries appear at once with a syncing dot. A slow, cold database shows a
  "Waking up…" notice.
- **Instant start:** the last data you saw is saved in the browser, so the app draws at once while the
  free server wakes, then refreshes. Signing out clears it.
- **Trash** page lists deleted transactions for 30 days, each with **Restore**, then empties itself.
- **Templates:** save an entry as a template ("Coffee ฿65 · Food · KBank"); its chip prefills the add panel.
- **Shortcuts:** `N` new · `/` search · `←` `→` month · `Ctrl+Enter` save.

### Recurring

- Set **Repeat** in the add panel (daily, weekly, monthly or yearly, every N, optional end date) for rent,
  subscriptions or salary. Each date it falls on becomes an ordinary transaction, up to today, when you open
  the app, catching up any missed days. Monthly rules on the 31st use the last day of shorter months.
- The **Recurring** page lists rules with their next date. Edits apply from the next date; deleting a rule
  keeps what it made. A rule pauses while its account or category is archived.

### Budgets

- One **monthly budget** per expense category plus an **All spending** total, the same every month.
- Bars for the selected month: amber from 80%, red when over, with the amount left or over.
- **Split total…** shares the total out by percentage (rounded to whole baht).

### Stats

- **The year:** income and expense for each month as two lines; click a month to open it.
- **The month by category** (Expense or Income): a labeled donut, or ranked bars, beside a scrolling table
  with share bars, amounts and counts.
- Click a slice, bar or row to see that category's transactions for the month.
- **Category trends:** the last 6 or 12 months stacked by category; pick one to see it alone with its average.

### Accounts

- **Bank, Credit Card and E-Wallet.** Balances are computed from transactions and never stored.
- **Assets, Liabilities and Net worth** at the top, with a total for each account type.
- **Credit cards** show amount owed, credit used and available credit, or a credit balance after a refund.
- Archive (with a warning if money is left), unarchive, or delete while unused.
- **Reconcile:** enter the real balance (or amount owed); the difference is posted as a *Balance Adjustment*.

### Categories

- Separate **Expense** and **Income** lists, with **29 defaults** created at your first sign-in.
- Add and rename, pick an icon and color, and **drag to reorder** (the order feeds the add panel's grid).
- **Merge** one category into another, **archive**, or delete while unused. The two system categories
  (*Fees & Charges* and *Balance Adjustment*) can't be archived or deleted.

### Import / Export

- **Import from Money Manager** (`.xlsx` from More → Backup → Export to Excel) in three steps: upload, map
  accounts and categories, review. Merge (default), replace the file's date range, or replace everything.
  Rows already imported are skipped, likely duplicates of manual entries and rows changed in Money Manager
  are flagged for you to decide, and nothing is saved until you confirm. Undo any import for 30 days.
- **Export** a date range as CSV (opens in Excel with Thai text) or XLSX (with accounts and categories).

### Settings

- First day of week, month start day (1–28, with an example period), theme, and your account details.
- **Reset data:** delete everything and start over with the defaults (type `RESET` to confirm).

Light, dark and system themes. The sidebar collapses to icons.

### On a phone

- Below 768 px the sidebar becomes a drawer, a floating **+** adds a transaction, and the add panel opens
  as a bottom sheet. Lists fold to two lines per row.
- **Installable:** "Add to Home Screen" (or the browser's Install) opens it like an app with its own icon.
  It still needs the network (no offline queue).

## Stack

| Layer | Tech |
|---|---|
| Frontend | Vite, React 19, TypeScript, Tailwind v4, shadcn/ui (Radix), TanStack Query, React Router, decimal.js, Recharts |
| Backend | ASP.NET Core 10 (controllers), EF Core 10 |
| Data | SQL Server: LocalDB in development, Azure SQL (free offer, serverless) in production |
| Auth | Microsoft Entra ID (personal accounts) via MSAL redirect; API allow-list on the token `oid` |
| Tests | xUnit against a real SQL Server, Vitest |
| CI/CD | GitHub Actions (`backend.yml`, `frontend.yml`), Bicep |

## Repository layout

```text
backend/
  src/PocketLedger.Api/            controllers, auth, error mapping, Program.cs
  src/PocketLedger.Core/           services: accounts, categories, transactions, balances
  src/PocketLedger.Domain/         entities, category catalog, month period rule
  src/PocketLedger.Infrastructure/ EF Core DbContext, migrations
  tests/PocketLedger.Api.Tests/    integration tests (one throwaway database per test class)
frontend/                          Vite app: src/lib (auth, api, money, period), src/components, src/pages
infra/                             Bicep template and deployment guide
docs/                              spec, design boards, development guide
```

## Run locally

Prerequisites: [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0),
[Node.js 22+](https://nodejs.org/), and SQL Server LocalDB (`sqllocaldb info` should list
`MSSQLLocalDB`).

### First-time setup

```powershell
Copy-Item backend/src/PocketLedger.Api/appsettings.Development.json.example backend/src/PocketLedger.Api/appsettings.Development.json
Copy-Item frontend/.env.example frontend/.env.development
dotnet tool restore --tool-manifest backend/dotnet-tools.json
npm --prefix frontend install
```

Fill in the Entra client ID and your token `oid` in both copied files. Both are gitignored, and
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) explains which ID goes where.

### Start

```powershell
dotnet run --project backend/src/PocketLedger.Api --launch-profile http
```

```powershell
npm --prefix frontend run dev
```

- UI: http://localhost:5173 (Vite proxies `/api` to the API)
- API: http://localhost:5221, with the OpenAPI document at `/openapi/v1.json`

The API creates and migrates the `PocketLedger` database on startup.

### Tests

```powershell
dotnet test backend/PocketLedger.slnx
```

```powershell
npm --prefix frontend test
```

The API tests run against LocalDB. Set `POCKETLEDGER_TEST_SQL` to use another SQL Server; CI uses a
container.

## Deploy

Pushes to `main` run two GitHub Actions workflows, `backend.yml` and `frontend.yml`. Each builds and
tests its app, then deploys it to its own App Service web app (the SPA is served by `frontend/server.mjs`, with no npm packages). Each deploy step
runs only once its repository variables are set (`AZURE_WEBAPP_NAME`, `AZURE_WEBAPP_NAME_FE`). The Azure
resources come from [infra/main.bicep](infra/main.bicep); see [infra/README.md](infra/README.md).

## Status

**Done:** M0 sign-in and allow-list · M1 database, app shell, theme, CI and infra · M2 accounts and
categories · M3 transactions, balances and the daily view · M4 calendar, monthly, stats and settings ·
M5 Money Manager import and CSV/XLSX export · phase 1 finish: Trash purge, saved cache for instant start,
UI text in one resource file. The phase 1 MVP (spec §3.1) is complete · v1.1 M6 templates and reconcile ·
M7 recurring transactions · M8 budgets · M10 date and amount filters, category trends · portal single
sign-on (this app's side: `?login_hint=` and an optional Portal link) · Trash page · M9 phone layout and
installable app · MCP connector for Claude (`/mcp`, off by default; sign-in on Azure still to be proven).

**Next:** saved filters · the portal itself (separate repo) after giving Pocket Ledger its own app registration. Credit-card cycles are dropped
for now.

Milestone scope is in spec §15.

## Documentation

| Doc | Purpose |
|---|---|
| [AGENTS.md](AGENTS.md) | Working rules for coding agents: where decisions live, milestone loop, guardrails |
| [docs/Pocket-Ledger-Spec.md](docs/Pocket-Ledger-Spec.md) | Product spec and source of truth: domain rules, API, screens, design tokens |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | Setup, run and test, migrations, code conventions, troubleshooting |
| [docs/design/](docs/design/) | UI design boards (desktop, light and dark) |
| [infra/README.md](infra/README.md) | Azure resources and first deployment |
| [frontend/README.md](frontend/README.md) | Pointer for the frontend folder |
