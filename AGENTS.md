# AGENTS.md

Pocket Ledger: a single-user personal finance app replacing Money Manager. .NET 10 API in `backend/`,
React + Vite SPA in `frontend/`, Azure free tier (`infra/`).

## Where things are decided

- `docs/Pocket-Ledger-Spec.md` holds the product rules. Before building or changing a feature, read its
  section (§5 domain rules, §6 API, §9.4 screens) and §15 for milestone scope. A deliberate deviation goes
  in the spec changelog in the same commit.
- `docs/DEVELOPMENT.md` holds setup, run and test commands, migrations, and the code **Conventions**.
  Read Conventions before any code change; check Troubleshooting when a build, test or page fails oddly.
- Spec §9 and Appendix A hold the UI design; new screens follow the existing pages' layout and spacing.
- `README.md` Status shows which milestone is next.

## How the owner works

- **Simple first.** The smallest change that meets the spec. Add a layer, library or abstraction only
  when the spec needs it now; the owner values code that stays easy to maintain.
- **Milestone loop**, on a feature branch:
  1. Build, with a test for every rule (API rules in `backend/tests` against real SQL; pure logic in a
     Vitest file beside the module).
  2. Backend, frontend tests, type-check, lint and build all green.
  3. `/simplify` on the milestone diff; apply what pays off and say what was skipped.
  4. The owner checks the screens in the browser. Sign-in is their step: start the redirect and hand over.
  5. Update README status and docs, then commit the milestone.

  Push, merge and pull requests happen when the owner asks.

## Guardrails

- Secrets live only in the gitignored `backend/src/PocketLedger.Api/appsettings.Development.json` and
  `frontend/.env.development`; committed `.example` files keep placeholders. Scan the staged diff
  before every commit.
- Dev and tests use LocalDB as it is; leave SQL Server logins and permissions to the owner.
