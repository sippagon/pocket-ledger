# Pocket Ledger

A personal finance web app for logging income, expenses and transfers, tracking account balances and
net worth, and reviewing spending by category. Built to replace Realbyte *Money Manager*, with your
data in your own Azure SQL database. Runs on Azure free tiers.

- **Spec:** [docs/Pocket-Ledger-Spec.md](docs/Pocket-Ledger-Spec.md), the source of truth
- **UI design boards:** [docs/design/](docs/design/)
- **Local setup, tests, migrations:** [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)
- **Azure deployment:** [infra/README.md](infra/README.md)

## Stack

| Part | Tech |
|---|---|
| Frontend | Vite, React 19, TypeScript, Tailwind v4, shadcn/ui (Radix), TanStack Query, React Router |
| Auth | Microsoft Entra ID (personal accounts) via MSAL redirect; API allow-list on the token `oid` |
| API | ASP.NET Core 10 (controllers), EF Core 10, SQL Server / Azure SQL |
| Hosting | Static Web Apps Free (frontend), App Service F1 (API), Azure SQL free offer |
| CI/CD | GitHub Actions (`backend.yml`, `frontend.yml`), Bicep |

## Repository layout

```
backend/
  src/PocketLedger.Api/            controllers, auth, Program.cs
  src/PocketLedger.Domain/         entities and rules
  src/PocketLedger.Infrastructure/ EF Core DbContext, migrations
  tests/PocketLedger.Api.Tests/    xUnit integration tests (real SQL Server)
frontend/                          Vite app (src/lib/auth, src/lib/api, src/components, src/pages)
infra/                             Bicep + deployment guide
docs/                              spec, design boards, development guide
```

## Status

| Milestone | Scope | State |
|---|---|---|
| M0 | MSAL sign-in, allow-listed API | Done |
| M1 | Database + migrations, app shell, theme, CI, Bicep | Done |
| M2 | Accounts, categories (master data) | Done |
| M3 | Transactions, daily view, balances | Next |
| M4 | Calendar, monthly, stats, settings | |
| M5 | Money Manager import, export | |
