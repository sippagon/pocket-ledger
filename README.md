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
  src/PocketLedger.Api/            controllers, auth, error mapping, Program.cs
  src/PocketLedger.Core/           services: accounts, categories, transactions, balances
  src/PocketLedger.Domain/         entities, catalogs, period rule
  src/PocketLedger.Infrastructure/ EF Core DbContext, migrations
  tests/PocketLedger.Api.Tests/    xUnit integration tests (real SQL Server)
frontend/                          Vite app (src/lib/auth, src/lib/api, src/components, src/pages)
infra/                             Bicep + deployment guide
docs/                              spec, design boards, development guide
```

## What works today

- **Sign-in** with a personal Microsoft account; only allow-listed accounts reach the API.
- **Transactions:** add, edit, duplicate and delete (with Undo) expenses, income and transfers, including
  transfer fees. Daily list grouped by day with totals, month switcher, search and filters, and keyboard
  shortcuts (`N` new, `/` search, `←`/`→` month).
- **Accounts:** bank, credit card and e-wallet, with balances computed from transactions, credit usage,
  assets, liabilities and net worth. Archive, or delete while unused.
- **Categories:** 29 defaults on first sign-in; add, edit, reorder by drag, merge, archive, delete while unused.
- **Light, dark and system themes.**

## Status

| Milestone | Scope | State |
|---|---|---|
| M0 | MSAL sign-in, allow-listed API | Done |
| M1 | Database + migrations, app shell, theme, CI, Bicep | Done |
| M2 | Accounts, categories (master data) | Done |
| M3 | Transactions, daily view, balances | Done |
| M4 | Calendar, monthly, stats, settings | Next |
| M5 | Money Manager import, export | |
