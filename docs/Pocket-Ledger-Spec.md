# Pocket Ledger — Personal Finance Web App Spec

> **Working name:** Pocket Ledger (rename freely)
> **Owner:** you (single user)
> **Status:** v0.4.4 — 2026-12-10. MVP and most of v1.1 are built; README Status lists what is left (implementers: start with §15)
> **Inspiration:** Realbyte *Money Manager* (the app currently used for expense tracking)
> **Stack:** Vite + React + TypeScript · shadcn/ui · MSAL (Microsoft Entra ID) · .NET 10 (ASP.NET Core, same as worklog) · Azure Free Tier
> **Auth/infra reference:** [sippagon/worklog](https://github.com/sippagon/worklog)
> **UI design:** "Pocket Ledger UI" Design artifact — https://claude.ai/artifact/7PnKfxx43PiqoryHNdwyXF (private to the owner; everything needed to build the UI is also written out in §9 and Appendix A)

### Changelog

| Version | Changes |
|---|---|
| v0.4.4 | **MCP connector** (§6.1, a v2 "AI" idea pulled forward): `/mcp` inside the API, off by default, same Entra tokens and allow-list; six name-based tools; `add_transaction` refuses a near-duplicate unless asked. |
| v0.4.3 | **M9 phone layout** (§3.2, §9): below 768 px the sidebar is a drawer (closes on pick), the page header wraps, the Add button floats at the bottom right, and the add/edit form opens as a bottom sheet (92% of the screen) with large Save buttons. List rows fold: secondary columns hide or move to a second line, header rows hide; summary cards shrink to one strip; the calendar shows dots instead of amounts; Stats and the import wizard stack. Dialogs stay centered (they already fit a phone) rather than becoming bottom sheets. **Installable**: web manifest, home-screen icons and theme colors; no service worker or offline add queue (not needed so far). Boards: "Phone layout (M9)" row in the design canvas. |
| v0.4.2 | **Trash page** (S9, `/trash`, `GET /transactions/trash`): deleted transactions, last deleted first, with when each goes for good and **Restore**. A fee deleted with its transfer is listed on the transfer and restored with it. Restore answers 409 instead of making a clash: a fee whose transfer is in Trash or already has a fee, or an imported row whose file row was imported again. API timestamps (`…AtUtc`) carry the UTC "Z". `GET /me` returns `trashDays` (the retention), so the page's countdown matches the purge. |
| v0.4.1 | M10 (§3.2): **filters** gain a date range across months and an amount range (a Filters popover, applied when it closes; a range replaces the month and shows the Daily view; lists cap at 1,000 rows with a notice); saved filters are deferred. **Trends**: `GET /summary/categories?year&month&months&kind` returns per-category totals per period (MonthStartDay rule); Stats shows the last 6 or 12 periods stacked by category (top 7 plus Other), one category alone with its average. **Credit-card cycles** are dropped for now (the owner doesn't log statements). **Portal SSO, this app's side**: `?login_hint=` triggers `loginRedirect({ prompt: 'none' })` at startup, falling back to the sign-in page; `VITE_PORTAL_URL` adds a Portal link. The portal itself and split app registrations remain. Budgets and Settings use the full page width. Review fixes: a recurring rule starts at most a year back; reconcile takes 2 decimals below 10¹²; `/me` never fails on its housekeeping (logged, retried next load); import undo keeps created accounts and categories that a template or rule uses; after a cache restore, lists refetch once `/me` has run. |
| v0.4 | v1.1 M6–M8 (§3.2, §15): **templates** prefill the add panel (chips; "Save as template"), not one-click adds. **Reconcile** (`POST /accounts/{id}/reconcile`) posts a Balance Adjustment for the difference from today's balance. **Recurring rules** (`/recurring`) are made from the add panel's Repeat field; due dates up to today become ordinary transactions on each `GET /me` and after a rule is saved, through the transaction create path (same rules, fees), with ids derived from rule and date so a date is never made twice; at most 100 per load; a rule pauses while its account or category is archived; edits apply after the last date made; deleting a rule keeps its transactions. **Budgets** (`/budgets`, replaced as a set): one amount per expense category plus a total, the same every month period; amber from 80%, red over; "Split total" shares the total by percent, rounded to whole baht. Accounts and categories used by a template or rule can't be deleted; merge moves them; reset deletes them. Settings shows its cards in two columns. |
| v0.3.5 | Phase 1 finish: Trash rows older than 30 days are deleted for good on each `GET /me` (app load), not by a background job, which the free plan can't run reliably; a transfer kept alive by a restored fee waits for that fee. The persisted query cache (§10) is saved per account and per build and dropped on sign-out and on 403. UI text moved to `frontend/src/locales/en.ts` (§4 i18n); dates and numbers use one locale, `en-GB`, so long dates read "Tuesday 8 December 2026". |
| v0.3.4 | Frontend hosting (§7.3, D4) is a second App Service web app on the same F1 plan, as in worklog, not Static Web Apps: Node 22 serving the build with `frontend/server.mjs` (no npm packages; SPA fallback, compression, security headers). To stay inside F1's 60 CPU minutes a day, a failed DB migration no longer stops the API (logged, retried with backoff) and the API is published ReadyToRun with workstation GC |
| v0.3.3 | M5, after checking a real Money Manager export (§8): columns are Period (date and time to the second), Accounts, Category, Subcategory, Note, the base-currency amount headed by its code (THB), Income/Expense, Tag, Description, Amount, Currency and a second Accounts column (amount in the account's currency); a transfer row's Category holds the other account; "Income Balance" / "Expense Balance" rows ("Modified Bal.") import as Balance Adjustment. Category names drop a leading emoji ("🍜 Food" → "Food"). Tests build Money Manager-shaped workbooks in code instead of committing a copy of a real file. Undo deletes the rows an import added (rather than trashing them) so the accounts and categories it created can be removed too. The opening-balance back-solve (§8.4) is not built: Money Manager's balance rows already carry starting balances. Cash accounts can't be pre-selected as E-Wallet (§12 D1): the export doesn't show account groups. One DB transaction plus the unique import key stand in for a per-user import lock. Settings gains **Reset data** (`POST /api/settings/reset`, typed `RESET` confirmation): deletes the user's transactions (Trash included), accounts, categories, imports and settings, then re-provisions the defaults |
| v0.3.2 | Decisions made while building M4: the Calendar tab and Stats compute their totals from the period's transaction list the SPA already loads, so `/summary/daily` and `/stats/categories` are not built (§6); theme is saved per browser, not in UserSettings (§9.4 S8); Stats (§9.4 S4) stacks the charts above a full-width ranked table (share bar per row); the category chart switches between a donut and ranked bars (7 largest plus "Other"), and beside it a line chart shows income and expense for each month of the year, pulling the year view of v1.1 "Trends" forward |
| v0.3.1 | Portal single sign-on added to v1.1 (§3.2). Decisions made while building M2–M3: accounts can be deleted while no transaction uses them (§6); transaction rows carry the Edit / Duplicate / Delete menu, and the add/edit sheet has none (§9.4 S2, S3); B5/B6 warnings show in the save toast (§9.4 S3) |
| v0.3 | Implementation handoff (§15); open questions resolved with defaults (§12); .NET 10 pinned; Calendar / Monthly / Stats / Settings screen specs (§9.4); export format and import edge cases (§8.6); design tokens and category palette (Appendix A); net worth colors and collapsible transaction list (§9.1) |
| v0.2 | MVP scope changes (§3.1): **removed subcategory and description** from transactions; categories defined as **master data** with a default list (§5.3); account types cut to **Bank, Credit Card, E-Wallet**; balance formula specified and validated for income, expense and transfer (§5.4); import behavior with **existing data** defined (§8); auth aligned with the worklog repo (§7.6); ASCII wireframes replaced by the Design artifact (§9) |
| v0.1 | First draft |

---

## 1. Brainstorm

### 1.1 Why build this instead of keeping Money Manager?

| Pain / desire | What Pocket Ledger does about it |
|---|---|
| Data is locked on the phone (SQLite backup files, Excel export) | Data lives in your own Azure SQL DB. You can query it, export it and back it up yourself |
| Can't comfortably review or edit on a laptop | Web app: desktop first, phone layout later |
| Fixed reports | Build the exact charts and breakdowns you want |
| Subscription / ads / feature gating | Your app, your rules, $0 on the Azure free tier |
| Learning project | Real end-to-end practice: React + shadcn, MSAL auth, .NET API, Azure IaC and CI/CD |

### 1.2 Product principles

1. **Logging speed comes first.** Adding an expense should take **≤ 5 seconds**. If logging is slow, you'll go back to Money Manager.
2. **Simple data model.** One level of categories, one short note. Fewer fields means faster logging and cleaner reports.
3. **Familiar mental model.** Keep Money Manager's concepts (Accounts, Categories, Income/Expense/Transfer, Daily/Calendar/Monthly views, Stats) so switching costs nothing.
4. **Your data, portable.** Import from Money Manager on day one; export CSV/XLSX any time.
5. **Stay inside the free tier.** Every design choice is checked against the free limits (§7.3).

### 1.3 Feature ideas (unfiltered)

Quick-add · recent/favorite templates · recurring transactions · transfers between accounts · credit-card statement cycles · budgets per category · calendar heatmap · stats pie/bar charts · trends over months · search and filter · tags · receipt photo · multi-currency for trips · Money Manager import · CSV/XLSX export · dark mode · PWA offline queue · net worth over time · savings goals · LINE/Telegram bot quick-add · receipt OCR · AI monthly summary.

The ideas are triaged into releases in §3.

---

## 2. Users & Use Cases

**Primary user:** you, on a laptop first (phone layout comes later). Base currency **THB**, timezone **Asia/Bangkok**.

**Multi-user:** not a goal. The schema still carries `UserId` on every row, so adding someone later needs no migration. Access is limited by an allow-list of Microsoft account object IDs (§7.6).

### Core user stories

| # | As a user I want to… | So that… |
|---|---|---|
| US-1 | add an expense with amount, category and account in a few clicks | logging is effortless |
| US-2 | see this month's transactions grouped by day, with daily totals | I know where my money went |
| US-3 | record income and transfers (e.g. Bank → E-Wallet top-up, Bank → Credit card payment) | account balances stay correct |
| US-4 | see the balance of each account and my net worth | I know what I have and what I owe |
| US-5 | see spending by category for a month as a chart | I spot where to cut back |
| US-6 | manage my own list of categories (add, rename, reorder, archive, merge) | categories fit how I spend |
| US-7 | import my full history from Money Manager without breaking existing data | I don't lose years of data |
| US-8 | search and filter transactions | I can find anything quickly |
| US-9 | export my data to CSV/XLSX | my data is never trapped |

---

## 3. Features & Scope

Priorities: **Must** = MVP (v1.0), **Should** = v1.1, **Could** = v2+, **Won't** = explicitly out of scope for now.

### 3.1 MVP — v1.0 (Must)

**Authentication** (same pattern as worklog, §7.6)
- Sign in with a **personal Microsoft account** via MSAL redirect flow; silent token renewal.
- The API accepts only object IDs listed in `Auth:AllowedObjectIds`. Any other account gets a 403, and the UI shows an "Access denied" page with a sign-out button.

**Transactions**
- Types: **Expense**, **Income**, **Transfer**.
- Fields: **date + time, amount, account** (from/to for transfers), **category** (income/expense only), **note** (optional, short).
- No subcategory and no long description.
- Create / edit / delete, plus **duplicate** (copy to today).
- A transfer can carry an optional **fee** (e.g. a bank transfer fee). Saving it creates a linked Expense in the system category *Fees & Charges* on the source account.

**Views (mirrors Money Manager)**
- **Daily:** list grouped by day, with a day header showing income / expense totals.
- **Calendar:** month grid with daily income and expense; click a day to see its list.
- **Monthly:** 12 rows for the year, with income / expense / net per month.
- Month switcher (‹ Dec 2026 ›) and a summary bar (Income · Expense · Net).

**Accounts**
- Three types only: **Bank**, **Credit Card**, **E-Wallet**.
- Each account has a name, type, opening balance, "include in net worth" flag, archived flag and display order. Credit cards also have a credit limit (optional).
- Balances follow the single formula in §5.4 (computed server-side, never stored).
- Overview: assets, liabilities, net worth.

**Categories (master data)**
- One level only, separate lists for **Income** and **Expense**.
- Managed on their own page: add, rename, set icon + color, reorder (drag), archive/unarchive, **merge** (move all transactions from A to B, then archive A).
- Seeded with the default list in §5.3 on first sign-in.
- Rules in §5.3 (no hard delete while in use, unique names, system categories).

**Stats**
- Expense (or Income) by category for the selected month: donut chart + ranked list with % and amount.
- Click a category → its transactions for that month.

**Import / Export**
- **Import from Money Manager** `.xlsx`, with merge-by-default behavior that never changes or removes existing data unless you choose a replace mode (§8).
- **Export**: CSV and XLSX of all transactions for a date range.

**Settings**
- Base currency (THB), first day of week, month start day (e.g. 25th for salary cycles), theme (light / dark / system).

### 3.2 v1.1 (Should)

- **Budgets:** monthly budget per expense category (and a total), progress bars, over-budget warnings.
- **Recurring transactions:** rules (daily / weekly / monthly / yearly, every N, end date), generated lazily on the first API call each day.
- **Templates / favorites:** one-click "Coffee ฿65 · Food & Drink · KBank".
- **Search & filters:** text search on note, plus type, account, category, amount and date filters. Saved filters.
- **Credit-card cycles:** statement day and payment due day; show "current statement", "unbilled" and "due date".
- **Responsive / PWA:** phone layout (sidebar becomes a drawer, add form becomes a bottom sheet), installable, offline add queue.
- **Trends:** 6/12-month bar chart by category; income vs expense line.
- **Reconcile:** enter an account's real balance; the app creates a *Balance Adjustment* transaction for the difference.
- **Portal single sign-on:** a separate portal SPA (sign in once, tiles for Worklog and Pocket Ledger) opens this app
  already signed in. The tile links with `?login_hint=<email>`; on arrival without a session the app calls
  `loginRedirect({ loginHint, prompt: 'none' })`, which returns at once while the Microsoft session is alive, and
  falls back to the normal sign-in button when it fails (`login_required`). Opened directly, the app keeps
  `prompt: 'select_account'`. A full-page redirect, not `ssoSilent()`, because hidden-iframe SSO breaks under
  third-party cookie blocking. Frontend-only here: the API and allow-list stay as they are; add the portal's
  origin as a redirect URI. Before building it, give each app its own app registration or API scope, so a token
  for one app's API isn't accepted by the other's.

### 3.3 v2+ (Could)

Tags (e.g. `#japan-trip-2027`) · multi-currency accounts · receipt photos (Azure Blob) · net worth over time · savings goals · LINE/Telegram quick-add · AI monthly summary · receipt OCR.

### 3.4 Won't (for now)

- Subcategories and long descriptions (removed in v0.2; tags cover the same need later).
- Cash, savings, investment and loan account types (only Bank, Credit Card, E-Wallet).
- Bank sync / open banking.
- Multi-user households and sharing.
- Native mobile apps.

---

## 4. Non-Functional Requirements

| Area | Requirement |
|---|---|
| **Cost** | $0/month under normal personal use. Azure budget alert at $1 |
| **Performance** | Add-transaction round trip < 500 ms when warm. First load < 2 s |
| **Cold start** | Accept up to ~30–60 s on the first request after a long idle (serverless DB resume + free App Service plan waking). Mitigate with skeletons, optimistic adds and a "waking up…" toast (§7.4) |
| **Security** | Entra ID JWT validated on every call; `oid` allow-list; auth config validated at startup and **fails closed**; HTTPS only; no secrets in the repo; SQL via Entra identity (no SQL password) |
| **Data integrity** | Money stored as `DECIMAL(19,4)`, never floats. All writes in DB transactions. Soft delete with a 30-day trash |
| **Backup** | Azure SQL automatic backups (point-in-time restore) + a monthly self-export (XLSX) |
| **Accessibility** | Keyboard navigable, visible focus, 4.5:1 contrast, labels on icon buttons (shadcn/Radix gives most of this for free). Amounts never rely on color alone |
| **i18n** | English UI in MVP; strings in a resource file so Thai can be added. Dates/amounts formatted with `Intl` |
| **Timezone** | Store `TxnDate` (`DATE`) + `TxnTime` (`TIME`) as local Asia/Bangkok time, plus `CreatedAtUtc` |
| **Browsers** | Latest Chrome, Edge, Safari. Desktop ≥ 1280 px in MVP; phone layout below 768 px since v1.1 (M9) |

---

## 5. Domain Model

### 5.1 Entities

```
User ─┬─< Account          (Bank | CreditCard | EWallet)
      ├─< Category         (Income | Expense, one level)
      ├─< Transaction >── Account (from), Account (to, transfers only), Category
      ├─< ImportBatch
      └── UserSettings
```

### 5.2 Tables (Azure SQL)

```sql
-- All tables: Id UNIQUEIDENTIFIER PK, UserId NVARCHAR(64) NOT NULL (Entra 'oid'),
-- CreatedAtUtc DATETIME2, UpdatedAtUtc DATETIME2, RowVersion ROWVERSION

Account
  Name            NVARCHAR(100)  NOT NULL,         -- unique per user (case-insensitive)
  Type            TINYINT        NOT NULL,         -- 1=Bank, 2=CreditCard, 3=EWallet
  Currency        CHAR(3)        NOT NULL DEFAULT 'THB',
  OpeningBalance  DECIMAL(19,4)  NOT NULL DEFAULT 0, -- signed; a card that starts owing ฿5,000 = -5000
  CreditLimit     DECIMAL(19,4)  NULL,             -- credit cards only
  IncludeInNetWorth BIT          NOT NULL DEFAULT 1,
  IsArchived      BIT            NOT NULL DEFAULT 0,
  SortOrder       INT            NOT NULL

Category
  Name       NVARCHAR(60) NOT NULL,                -- unique per user + Kind (case-insensitive)
  Kind       TINYINT      NOT NULL,                -- 1=Income, 2=Expense
  Icon       NVARCHAR(40) NOT NULL,                -- lucide icon name
  Color      CHAR(7)      NOT NULL,                -- hex, from a fixed palette
  SystemKey  NVARCHAR(30) NULL,                    -- 'fees', 'adjustment' (non-null = system category)
  IsArchived BIT          NOT NULL DEFAULT 0,
  SortOrder  INT          NOT NULL

[Transaction]
  Type          TINYINT       NOT NULL,            -- 1=Income, 2=Expense, 3=Transfer
  TxnDate       DATE          NOT NULL,
  TxnTime       TIME(0)       NOT NULL,
  Amount        DECIMAL(19,4) NOT NULL CHECK (Amount > 0),
  AccountId     UNIQUEIDENTIFIER NOT NULL,         -- income: target · expense: source · transfer: source
  ToAccountId   UNIQUEIDENTIFIER NULL,             -- transfer target only
  CategoryId    UNIQUEIDENTIFIER NULL,             -- required for income/expense, NULL for transfer
  Note          NVARCHAR(200) NULL,
  LinkedTxnId   UNIQUEIDENTIFIER NULL,             -- transfer ↔ its fee expense
  ImportBatchId UNIQUEIDENTIFIER NULL,
  ImportHash    CHAR(64)      NULL,                -- dedupe key for Money Manager rows
  IsDeleted     BIT NOT NULL DEFAULT 0, DeletedAtUtc DATETIME2 NULL,
  CONSTRAINT CK_Txn_Shape CHECK (
       (Type IN (1,2) AND CategoryId IS NOT NULL AND ToAccountId IS NULL)
    OR (Type = 3     AND CategoryId IS NULL     AND ToAccountId IS NOT NULL AND ToAccountId <> AccountId)),
  INDEX IX_Txn_User_Date (UserId, TxnDate DESC) INCLUDE (Type, Amount, AccountId, ToAccountId, CategoryId),
  INDEX UX_Txn_ImportHash UNIQUE (UserId, ImportHash) WHERE ImportHash IS NOT NULL AND IsDeleted = 0

UserSettings
  BaseCurrency CHAR(3), WeekStart TINYINT, MonthStartDay TINYINT, Theme TINYINT, Locale NVARCHAR(10)

ImportBatch
  Source NVARCHAR(30), FileName NVARCHAR(260), Mode TINYINT (1=Merge, 2=ReplaceRange, 3=ReplaceAll),
  RangeFrom DATE, RangeTo DATE, TotalRows INT, CreatedCount INT, SkippedCount INT,
  ReplacedCount INT, CreatedAccounts INT, CreatedCategories INT, Status TINYINT, UndoneAtUtc DATETIME2 NULL

ImportPreview   -- short-lived parsed upload (§8.6)
  FileName NVARCHAR(260), PayloadJson NVARCHAR(MAX), ExpiresAtUtc DATETIME2
```

### 5.3 Categories — master data

**Yes, categories are master data.** They live in their own table, are managed on a dedicated **Categories** page, and transactions reference them by ID. Renaming or recoloring a category updates every transaction that uses it.

**Default list (seeded on first sign-in, fully editable)**

| # | Expense category | Icon (lucide) | | # | Income category | Icon (lucide) |
|---|---|---|---|---|---|---|
| 1 | Food & Drink | `utensils` | | 1 | Salary | `briefcase` |
| 2 | Groceries | `shopping-basket` | | 2 | Bonus | `award` |
| 3 | Transport | `train-front` | | 3 | Freelance / Side income | `laptop` |
| 4 | Fuel & Car | `fuel` | | 4 | Interest & Dividends | `piggy-bank` |
| 5 | Shopping | `shopping-bag` | | 5 | Refund & Cashback | `rotate-ccw` |
| 6 | Bills & Utilities | `receipt` | | 6 | Gift Received | `gift` |
| 7 | Rent & Housing | `home` | | 7 | Other Income | `circle-plus` |
| 8 | Phone & Internet | `smartphone` | | 8 | *Balance Adjustment* (system) | `scale` |
| 9 | Subscriptions | `repeat` | | | | |
| 10 | Health & Medical | `heart-pulse` | | | | |
| 11 | Personal Care & Beauty | `sparkles` | | | | |
| 12 | Entertainment | `clapperboard` | | | | |
| 13 | Social & Dining Out | `users` | | | | |
| 14 | Travel | `plane` | | | | |
| 15 | Education | `graduation-cap` | | | | |
| 16 | Family | `baby` | | | | |
| 17 | Gifts & Donations | `hand-heart` | | | | |
| 18 | Insurance | `shield-check` | | | | |
| 19 | Other Expense | `circle-ellipsis` | | | | |
| 20 | *Fees & Charges* (system) | `badge-percent` | | | | |
| 21 | *Balance Adjustment* (system) | `scale` | | | | |

**Master-data rules**

| Rule | Behavior |
|---|---|
| Unique names | Name is unique per kind, case- and space-insensitive ("food & drink" = "Food & Drink") |
| Kind is fixed | A category's kind (Income/Expense) can't change once it has transactions |
| Delete | Allowed only when **no** transactions (including trashed ones) use it. Otherwise the action is **Archive** |
| Archive | Hidden from pickers for new transactions; still shown on old transactions and in reports. Can be unarchived |
| Merge | Pick a target of the same kind → all transactions move to the target → the source is archived. Shows the count first; one DB transaction |
| Reorder | Drag to reorder; the order is used in pickers and the category grid |
| System categories | `Fees & Charges` (transfer fees) and `Balance Adjustment` (reconcile, import). They can be renamed and recolored but not archived, merged or deleted |
| Icon + color | Icon from a curated lucide set (~60 icons); color from a fixed 12-color palette that works in light and dark themes |
| Usage | The list shows each category's transaction count and this month's total |

### 5.4 Balance formula (validated)

**Sign convention:** every account balance is a signed number from *your* point of view. Positive = money you have. Negative = money you owe. Bank and E-Wallet balances are normally positive; a credit card balance is normally negative (the amount owed).

This lets **one formula serve all three account types**:

```
Balance(A, asOf) = A.OpeningBalance
                 + Σ Amount of Income      where AccountId   = A
                 − Σ Amount of Expense     where AccountId   = A
                 − Σ Amount of Transfer    where AccountId   = A   (money leaving A)
                 + Σ Amount of Transfer    where ToAccountId = A   (money arriving in A)
   (non-deleted transactions with TxnDate ≤ asOf)

NetWorth = Σ Balance(A) for accounts where IncludeInNetWorth = 1 and not archived
Assets   = Σ positive balances      Liabilities = Σ negative balances (shown as a positive "owed")
```

**Effect of each transaction type**

| Transaction | Bank / E-Wallet (asset) | Credit Card (liability) | Net worth |
|---|---|---|---|
| **Expense** on account | balance ↓ (less money) | balance ↓ (more negative = owe more) | ↓ by amount |
| **Income** to account | balance ↑ | balance ↑ (refund/cashback reduces what you owe) | ↑ by amount |
| **Transfer** A → B | A ↓, B ↑ | Paying the card from a bank: bank ↓, card ↑ toward 0 | **unchanged** |
| Transfer with fee | as above, plus a linked expense on A | — | ↓ by fee only |

**Worked example** (checked by running the numbers)

Opening balances: KBank ฿10,000 · SCB ฿5,000 · KTC card ฿0 · TrueMoney ฿300 → net worth **฿15,300**.

| # | Transaction | KBank | SCB | KTC | TrueMoney | Net worth |
|---|---|---:|---:|---:|---:|---:|
| 0 | Opening | 10,000 | 5,000 | 0 | 300 | 15,300 |
| 1 | Income · Salary ฿45,000 → KBank | 55,000 | 5,000 | 0 | 300 | 60,300 |
| 2 | Expense · Food & Drink ฿120 from KBank | 54,880 | 5,000 | 0 | 300 | 60,180 |
| 3 | Expense · Shopping ฿1,240 on KTC | 54,880 | 5,000 | **−1,240** | 300 | 58,940 |
| 4 | Transfer KBank → TrueMoney ฿500 (top-up) | 54,380 | 5,000 | −1,240 | 800 | 58,940 |
| 5 | Transfer KBank → KTC ฿1,240 (card payment) | 53,140 | 5,000 | **0** | 800 | 58,940 |
| 6 | Income · Refund ฿200 → KTC | 53,140 | 5,000 | **+200** | 800 | 59,140 |
| 7 | Expense · Transport ฿200 from TrueMoney | 53,140 | 5,000 | 200 | 600 | 58,940 |

Check: opening 15,300 + income (45,000 + 200) − expense (120 + 1,240 + 200) = **58,940** = 53,140 + 5,000 + 200 + 600 ✓. Transfers (rows 4–5) left net worth unchanged ✓. Row 6 shows a card with a **credit balance** (you overpaid / were refunded), which is valid.

**Validation rules**

| # | Rule | Type |
|---|---|---|
| B1 | `Amount > 0`. Direction comes from `Type`, never from a negative amount | Error |
| B2 | Income/Expense must have a category of the matching kind; Transfer must have no category | Error |
| B3 | Transfer: `ToAccountId` required and ≠ `AccountId` | Error |
| B4 | Archived accounts and categories can't be used on new or edited transactions (existing ones keep them) | Error |
| B5 | Expense or transfer that makes a **Bank/E-Wallet** balance negative | Warning, not blocked (data may be entered out of order) |
| B6 | Expense on a **credit card** that takes the owed amount past `CreditLimit` | Warning |
| B7 | Income to a credit card (refund/cashback) and overpaying a card are allowed; the card shows "Credit balance" | Allowed |
| B8 | Editing amount/type/account or deleting a transaction recalculates balances automatically (computed, nothing to repair) | — |
| B9 | Archiving an account with a non-zero balance asks for confirmation and suggests a transfer or adjustment first | Warning |
| B10 | Credit-card display: **Owed** = max(0, −balance); **Available credit** = CreditLimit + balance | Display |

**Reference SQL**

```sql
SELECT a.Id, a.Name, a.Type,
       a.OpeningBalance + COALESCE(SUM(
         CASE
           WHEN t.Type = 1 AND t.AccountId   = a.Id THEN  t.Amount  -- income in
           WHEN t.Type = 2 AND t.AccountId   = a.Id THEN -t.Amount  -- expense out
           WHEN t.Type = 3 AND t.AccountId   = a.Id THEN -t.Amount  -- transfer out
           WHEN t.Type = 3 AND t.ToAccountId = a.Id THEN  t.Amount  -- transfer in
         END), 0) AS Balance
FROM Account a
LEFT JOIN [Transaction] t
       ON (t.AccountId = a.Id OR t.ToAccountId = a.Id)
      AND t.IsDeleted = 0 AND t.TxnDate <= @asOf AND t.UserId = @userId
WHERE a.UserId = @userId
GROUP BY a.Id, a.Name, a.Type, a.OpeningBalance;
```

**Unit tests required:** each row of the worked example; transfer leaves net worth unchanged; deleting row 5 puts KTC back to −1,240; changing row 3 from KTC to KBank moves the 1,240 to KBank; a soft-deleted transaction is excluded; `asOf` before row 1 returns opening balances.

---

## 6. API Design (.NET, REST, JSON)

Base path `/api`. Every endpoint requires `Bearer` JWT with scope `access_as_user` **and** an allow-listed `oid`. `UserId` always comes from the token, never from the client.

| Method | Path | Notes |
|---|---|---|
| GET | `/me` | Name, email, oid, settings |
| PUT | `/settings` | |
| GET | `/accounts` | With computed balance, owed, available credit; `?asOf=&includeArchived=` |
| POST / PUT | `/accounts`, `/accounts/{id}` | |
| POST | `/accounts/{id}/archive`, `/unarchive` | Archive warns if balance ≠ 0 (B9) |
| DELETE | `/accounts/{id}` | 409 if any transaction uses it (Trash included) → use archive |
| GET | `/categories?kind=expense&includeArchived=` | With usage count + month total |
| POST / PUT | `/categories`, `/categories/{id}` | |
| PUT | `/categories/order` | `[{id, sortOrder}]` |
| POST | `/categories/{id}/archive`, `/unarchive` | |
| POST | `/categories/{id}/merge` | `{ targetId }` → `{ movedCount }` |
| DELETE | `/categories/{id}` | 409 if in use → use archive |
| GET | `/transactions` | `?from=&to=&type=&accountId=&categoryId=&q=&page=&pageSize=` |
| POST | `/transactions` | Client-generated `Id` (idempotent). Optional `fee` for transfers. Returns warnings (B5/B6) |
| PUT / DELETE | `/transactions/{id}` | `If-Match` RowVersion; delete = soft delete |
| GET | `/transactions/trash` | Trash, last deleted first: transactions with `deletedAtUtc`; a fee trashed with its transfer is folded into it (its `fee`) |
| POST | `/transactions/{id}/restore` | 409 when it would clash: a fee whose transfer is in Trash or has a fee, an imported row imported again |
| GET | `/summary/daily?month=2026-12` | Per-day income/expense totals |
| GET | `/summary/monthly?year=2026` | |
| GET | `/stats/categories?from=&to=&kind=expense` | Totals per category |
| POST | `/import/money-manager/preview` | multipart `.xlsx` + `mode` → preview (§8) |
| POST | `/import/money-manager/commit` | `{ previewId, mode, accountMap, categoryMap, duplicateDecisions }` |
| GET | `/import/batches` | History |
| POST | `/import/batches/{id}/undo` | |
| GET | `/export?from=&to=&format=csv\|xlsx` | |

**Conventions:** RFC 7807 Problem Details · amounts as strings in JSON (`"1250.00"`) · dates `YYYY-MM-DD` · FluentValidation · OpenAPI → generated TS client (Orval, as in worklog).

### 6.1 MCP connector (Claude)

`/mcp` serves an MCP server (Streamable HTTP, stateless) so Claude on the web, phone, desktop or Claude Code can read
and log transactions. Design, Entra setup and risks: `docs/MCP-HANDOFF.md`; setup steps: `docs/DEVELOPMENT.md`.

- **Off by default.** `McpServer:Enabled` (with `ResourceUrl`, `Scope`) is read at startup; off registers nothing.
  On with a missing value stops the API.
- **Same sign-in and allow-list** as `/api`: Claude signs in at Entra with its own connector registration and sends
  tokens for `access_as_user`. A 401 names the public `/.well-known/oauth-protected-resource/mcp` document.
- **Tools** wrap the Core services and speak names, not ids: `list_accounts`, `list_categories`, `find_transactions`
  (at most 200 rows), `month_summary`, `add_transaction`, `delete_transaction` (to Trash).
- **Retry-safe add.** `add_transaction` answers `Duplicate` with the existing row when a live transaction has the
  same date, type, amount, accounts, category and note (time ignored), unless `allowDuplicate` is true.
- Unknown or archived names fail with the list of valid names.

---

## 7. Architecture

### 7.1 Diagram

```
 ┌──────────────── Browser ──────────────────────┐
 │ Vite + React + TS + shadcn/ui + Tailwind v4   │
 │ TanStack Query · React Router · RHF + Zod     │
 │ MSAL (@azure/msal-browser / msal-react)       │
 └───────┬───────────────────────────────┬───────┘
         │ 1. sign in (redirect,         │ 2. HTTPS + Bearer JWT
         │    /consumers authority)      ▼
         ▼                ┌─────────────────────────────────────┐
 ┌────────────────┐       │ ASP.NET Core Web API                │
 │ Microsoft      │       │ Azure App Service (Free F1)         │
 │ Entra ID       │       │ JWT + oid allow-list policy         │
 │ 1 app reg      │       │ system-assigned managed identity    │
 │ (SPA + API     │       └──────────────┬──────────────────────┘
 │  scope)        │                      │ EF Core, Active Directory Default
 └────────────────┘                      ▼
 Frontend: Static Web Apps Free   ┌─────────────────────────────────────┐
 (or a 2nd App Service, as in     │ Azure SQL Database — free offer     │
  worklog)                        │ serverless, auto-pause              │
                                  └─────────────────────────────────────┘
   GitHub Actions: backend.yml + frontend.yml · Bicep for infra
```

**Change from v0.1:** the API moves from SWA-managed Functions to an **ASP.NET Core Web API on App Service**, the same setup worklog already runs. This removes the open risk about SWA and the `Authorization` header, and lets the auth code follow worklog's proven pattern.

### 7.2 Frontend stack

| Concern | Choice |
|---|---|
| Build | Vite + React 19 + TypeScript (strict) |
| UI | shadcn/ui (Radix + Tailwind v4), lucide-react icons; shadcn `Sidebar`, `Card`, `Table`, `Sheet`, `Dialog`, `DropdownMenu`, `Sonner` |
| Charts | shadcn Charts (Recharts) |
| Routing | React Router |
| Server state | TanStack Query |
| Forms | React Hook Form + Zod |
| Auth | `@azure/msal-browser` + `@azure/msal-react` |
| API client | Orval from the OpenAPI spec |
| Dates / money | `date-fns`; `decimal.js` for client-side sums |
| Tests | Vitest + Testing Library; Playwright E2E |

### 7.3 Azure free-tier fit

| Service | Free allowance | Usage |
|---|---|---|
| **Azure SQL Database — free offer** | 100,000 vCore-seconds of serverless compute + 32 GB data + 32 GB backup per DB per month, for the life of the subscription; up to 10 DBs | Set *Behavior when free limit reached = Auto-pause*. Roughly 55 wake-ups/month (each wake costs ≥ 60 min × 0.5 vCore) — fine for 1–2 sessions/day |
| **App Service Free (F1)** | Shared compute, 60 CPU-min/day, no Always On, sleeps when idle | API |
| **Static Web Apps Free** | 100 GB bandwidth/month, free SSL, custom domain | Frontend (or a second F1 app, as in worklog) |
| **Entra ID** | App registrations and personal-account sign-in are free | 1 app registration |
| **GitHub Actions** | Free for public repos; 2,000 min/month private | CI/CD |

### 7.4 Cold start UX

1. App shell + cached data render instantly (TanStack Query persisted cache).
2. Mutations are optimistic: the row appears at once with a small "syncing" dot.
3. If the API takes > 3 s: toast "Waking up the database… your entry will save shortly."
4. Retry with exponential backoff.

### 7.5 Backend structure (mirrors worklog)

```
backend/
  src/PocketLedger.Api/            -- controllers, auth setup, Program.cs, appsettings
  src/PocketLedger.Core/           -- services: balances, categories, import, stats
  src/PocketLedger.Domain/         -- entities, enums, validation rules B1–B10
  src/PocketLedger.Infrastructure/ -- EF Core DbContext + migrations, MoneyManager .xlsx reader (ClosedXML)
  tests/                           -- xUnit
frontend/
  src/lib/auth/                    -- MSAL config, login/logout, route guard
  src/lib/api/tokenProvider.ts     -- acquireTokenSilent → Bearer
  e2e/                             -- Playwright
docs/
```

EF Core migrations run at API startup (as in worklog).

### 7.6 Authentication (same pattern as worklog)

**Entra app registration** (one registration for SPA + API)
1. Supported account types: **Personal Microsoft accounts only** (a work/school registration fails with `unauthorized_client: not enabled for consumers`).
2. Platform **SPA**, redirect URIs: `http://localhost:5173/login` and `https://<frontend-host>/login`.
3. **Expose an API**: Application ID URI `api://<client-id>`, scope `access_as_user`; authorize the app's own client ID for that scope.
4. No client secret (public SPA).

**Frontend env** (`frontend/.env.development`, GitHub Actions variables for prod)
```
VITE_ENTRA_CLIENT_ID=<client-id>
VITE_ENTRA_AUTHORITY=https://login.microsoftonline.com/consumers
VITE_ENTRA_API_SCOPE=api://<client-id>/access_as_user
```

**Backend `Auth` section** (`appsettings.Development.json`, App Service settings as `Auth__ClientId`, `Auth__AllowedObjectIds__0`, …)
```json
"Auth": {
  "ClientId": "<client-id>",
  "Authority": "https://login.microsoftonline.com/consumers",
  "Audience": "api://<client-id>",
  "AllowedObjectIds": [ "<your-oid>" ]
}
```

**Behavior**
- The `Auth` section is validated at startup and **fails closed**: empty or invalid config stops the API.
- All endpoints require JWT Bearer + an authorization policy that checks the `oid` claim against `AllowedObjectIds`.
- Personal-account tokens are issued by `https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0`; map the `/consumers` authority to that issuer (worklog's `JwtAuthorityResolver`).
- Not allow-listed → **403**. The UI shows the Access denied screen with the signed-in account and a Sign out button.
- **Azure SQL:** connection string `ConnectionStrings:PocketLedger` with `Authentication=Active Directory Default`. Locally `az login` as the SQL Entra admin; in production, the API's system-assigned managed identity gets a DB user with `db_datareader`, `db_datawriter`, `db_ddladmin` (startup migrations).

**UI auth flow**

| State | Screen |
|---|---|
| Not signed in | `/login`: centered card, "Sign in with Microsoft" |
| Redirect in progress | Same card, button shows a spinner "Signing in…" |
| Signed in, `GET /me` → 403 | Access denied card: account email, "This account isn't on the allow-list", **Sign out** / **Use another account** |
| Signed in, allowed | App shell; profile + sign out in the sidebar footer |
| Token expired, silent renew fails | Redirect to `/login` with "Your session expired" |

### 7.7 DevOps

- Monorepo `backend/` + `frontend/`; workflows `backend.yml` and `frontend.yml` (build, test, deploy).
- Bicep for App Service plan (F1), web app, SQL server + free DB, budget alert.
- Local dev: Vite proxies `/api` to the backend; SQL via Docker or the free Azure DB.

---

## 8. Money Manager Import

**Source:** the `.xlsx` from Money Manager → More → Backup → Export to Excel.

### 8.1 Column mapping (v0.2)

| Money Manager column | Pocket Ledger |
|---|---|
| Date / Period | `TxnDate` + `TxnTime` |
| Accounts | Account (mapped, §8.3) |
| Category | Category (mapped, §8.3) |
| Subcategory | **Not stored.** Option: append to Note as `[Subcategory]` |
| Note | `Note` (truncated to 200 chars, flagged if cut) |
| Description | **Not stored.** Option: append to Note if there's room |
| Amount (base currency) | `Amount` |
| Income/Expense (*Income*, *Exp.*, *Transfer-Out*, *Transfer-In*) | `Type` |
| Currency | THB only; other currencies flagged and skipped by default |

Transfers appear as two rows (Transfer-Out + Transfer-In); they're paired by timestamp + amount into one Transfer. Unpaired rows are flagged.

### 8.2 Import modes — what happens to existing data

| Mode | Existing transactions | Existing accounts / categories | When to use |
|---|---|---|---|
| **Merge** (default) | **Never changed or deleted.** Only new rows are added. Rows already imported are skipped; likely duplicates of manual entries are flagged for you to decide | Matched by name and reused. Never renamed, re-typed or deleted | Topping up with a newer export; first import into an app that already has some data |
| **Replace date range** | Transactions in the file's date range (first → last date in the file) are **soft-deleted** (trash, 30 days), then the file is imported | Kept | You fixed old entries in Money Manager and want this period re-imported cleanly |
| **Replace all** | **All** transactions are soft-deleted, then the file is imported | Kept (unused ones can be archived afterwards) | Fresh start / final switch-over |

Replace modes need an explicit confirmation that states the count, e.g. *"1,204 existing transactions between 1 Jan 2024 and 7 Dec 2026 will move to Trash."* Replace all requires typing `REPLACE`.

**Guarantees in every mode**
1. **Preview first.** Nothing is written until you click Import on the review step. The preview shows: new · already imported (skipped) · possible duplicates · flagged · to be replaced.
2. **All-or-nothing.** The commit runs in one DB transaction; any error rolls back everything.
3. **Never edits existing rows in place.** The import only adds rows, and (in replace modes) soft-deletes.
4. **Opening balances are never changed** unless you tick "Set opening balances so balances match Money Manager" (§8.4).
5. **Undo.** Every import is an `ImportBatch`. *Undo import* soft-deletes the rows it added, restores the rows it replaced, and removes accounts/categories it created if nothing else uses them.

### 8.3 Matching rules

| Thing | Rule |
|---|---|
| **Already imported** | `ImportHash = SHA256(date|time|amount|type|account|category|subcategory|note)` from the **raw** Money Manager row (subcategory included, so the hash stays stable). Same hash already in the DB → skipped |
| **Possible duplicate of a manual entry** | No hash match, but an existing transaction has the same date, type, amount and account → listed under "Possible duplicates", default **Skip**. You can switch each to Import |
| **Edited in Money Manager since last import** | The hash changes, so it looks new. If a same-date/same-account/same-type transaction with a different amount exists from an earlier import, it's flagged "Changed?" with both versions side by side: *Keep existing* (default) · *Replace with new* · *Keep both* |
| **Accounts** | Matched by name (case/space-insensitive). Unmatched names go to a mapping table: *map to existing* or *create new* with a type (Bank / Credit Card / E-Wallet, required). Money Manager **Cash** accounts must be mapped to one of the three types or excluded (rows skipped) |
| **Categories** | Matched by name + kind. Unmatched → *map to existing* or *create new*. Money Manager subcategories collapse into their parent category |
| **Archived match** | Matching an archived account/category → used as is, shown with an "archived" badge in the preview |

### 8.4 Opening balances

- **First import** (no transactions yet): you can enter each account's current real balance; the app back-solves `OpeningBalance = current − Σ effects of all imported transactions` (formula §5.4).
- **Later imports**: opening balances stay as they are. If balances look off afterwards, use Reconcile (v1.1) to post a Balance Adjustment rather than rewriting history.

### 8.5 Scenarios (acceptance tests)

| # | Situation | Expected result |
|---|---|---|
| I1 | Import the same file twice (Merge) | 2nd run: 0 new, all skipped |
| I2 | Import Jan–Jun, later Jan–Dec (Merge) | Only Jul–Dec added |
| I3 | You logged "Food ฿120 KBank 5 Dec" in the app; the export also has it | Flagged as possible duplicate, default Skip |
| I4 | You changed an amount in Money Manager after importing | Flagged "Changed?"; existing kept unless you choose otherwise |
| I5 | Replace date range | Old rows in range → Trash; file rows added; rows outside range untouched |
| I6 | Undo an import | Added rows removed, replaced rows restored, new unused accounts/categories removed; balances back to before |
| I7 | File has a non-THB row | Flagged and skipped; reported in the summary |
| I8 | Error halfway through commit | Nothing is saved |

### 8.6 Import edge cases & export format

**Import details**

| Topic | Rule |
|---|---|
| **Sample file first** | The column names in §8.1 are assumed from Money Manager's export and are **not verified**. Before writing the parser, ask the owner for a real export and commit an anonymized copy as `backend/tests/fixtures/money-manager-sample.xlsx` |
| Limits | Max 10 MB and 50,000 rows per file; larger files are rejected with a clear message |
| Preview storage | The parsed preview is stored server-side in an `ImportPreview` table (JSON payload, owner `UserId`, `ExpiresAtUtc` = +1 hour), not in memory, because the F1 app can sleep and restart. Commit with an expired preview → 410, re-upload |
| Missing time | Rows without a time get `00:00` |
| Transfer pairing | A Transfer-Out and a Transfer-In pair when they have the same date + time (to the minute), the same amount, and each names the other's account. Anything else is flagged "unpaired transfer" and skipped |
| Note overflow | If appending subcategory/description pushes the note past 200 characters, the note is truncated and the row is listed under "Note shortened" in the report |
| Opening-balance back-solve | Offered only when the user has **zero** transactions before the import |
| Undo window | Undo is available for 30 days (while replaced rows are still in Trash). If imported rows were edited after the import, undo still removes them, but first warns "N imported transactions were edited since the import" |
| Concurrency | Only one import can be committing per user at a time (409 otherwise) |
| Report | After commit, show and allow download (CSV) of skipped, flagged and shortened rows with the reason for each |

**Export format**

- Endpoint `GET /api/export?from=&to=&format=csv|xlsx`; filename `pocket-ledger_{from}_{to}.{ext}`.
- **CSV:** UTF-8 **with BOM** (so Excel shows Thai correctly), comma-separated, one row per transaction.
- **XLSX:** sheets `Transactions`, `Accounts`, `Categories`.
- Transaction columns, in order: `Date` (yyyy-MM-dd) · `Time` (HH:mm) · `Type` (Income/Expense/Transfer) · `Account` · `ToAccount` · `Category` · `Amount` (positive, 2 decimals) · `Currency` · `Note` · `Id`.
- Soft-deleted transactions are never exported.

---

## 9. UI Design

The owner's **"Pocket Ledger UI"** Design artifact shows the screens (desktop, light and dark). An implementer may not be able to open it, so this section plus **Appendix A** (exact tokens) is the source of truth. Use standard shadcn/ui components; don't hand-roll equivalents.

### 9.1 Design language

- **Base:** stock **shadcn/ui** look, **Zinc** neutral theme. Light: white background, zinc-900 primary buttons. Dark: zinc-950 background, near-white primary buttons. A deliberately neutral palette, with no green tint.
- **Money colors:** Income = blue (`blue-600` light / `blue-400` dark), Expense = rose (`rose-600` / `rose-400`), Transfer = zinc (muted). Amounts always carry a sign and a label too.
- **Net worth / Net:** green when positive (`green-700` light / `green-400` dark), red when negative (`red-700` light / `red-500` dark). That red is deliberately darker in light mode and more saturated in dark mode than the expense rose, so the two can be told apart.
- **Transaction list:** each day is a collapsible group. Today is expanded by default and every other day is collapsed, showing its date, transaction count and day totals. An **Expand all / Collapse all** button sits at the top of the list.
- **Type:** Geist (shadcn default) with tabular numbers for every amount.
- **Radius / density:** shadcn defaults (`--radius: 0.625rem`), 36 px controls, compact tables.
- **Theme switch:** Light / Dark / System, in the profile menu.

### 9.2 Layout

- **Login:** full-page muted background, a single centered `Card` (logo, app name, one-line tagline, "Sign in with Microsoft" button, small note "Personal Microsoft accounts on the allow-list only").
- **App shell:** shadcn `Sidebar` (collapsible to icons) + `SidebarInset`.
  - Sidebar header: logo + "Pocket Ledger".
  - Nav: **Transactions** · **Stats** · **Accounts** · **Categories** · **Import / Export** · **Settings**.
  - Sidebar footer: **profile** (avatar, name, email) → dropdown with theme switch and **Sign out**. No separate header profile.
  - Page header (thin, inside the inset): sidebar toggle · page title · page actions (month switcher, **+ Add transaction**).
- **Add/edit transaction:** right-side `Sheet` with a segmented Expense / Income / Transfer control, big amount input, category grid, account select, date + time, note.

### 9.3 Screen inventory

| # | Screen | Key components |
|---|---|---|
| S1 | Login | Card, Button |
| S1b | Access denied | Card, Alert, Button |
| S2 | Transactions (Daily) | Tabs, Card, Table/list, Badge |
| S3 | Add transaction | Sheet, ToggleGroup, Input, Select, Popover + Calendar |
| S4 | Stats | Tabs, Chart (donut), Table |
| S5 | Accounts | Card, Table, Badge, Progress (credit used) |
| S6 | Categories (master data) | Tabs (Expense/Income), sortable Table, DropdownMenu (edit/merge/archive), Dialog |
| S7 | Import wizard | Stepper, RadioGroup (mode), Table (mapping), Alert |
| S8 | Settings | Form |

Phone layout (M9, below 768 px): sidebar as a drawer, floating Add button, add/edit form as a bottom sheet, list rows folded to two lines, touch targets 44 px for the main controls. Between 768 px and 1280 px the desktop layout applies and must not break.

### 9.4 Screen specs

**Month period rule (all month-based screens):** with `MonthStartDay = d` (default 1), the period labeled "December 2026" runs from **d December to (d−1) January**. If `d` is greater than a month's length, use that month's last day. With the default of 1 this is simply the calendar month. Today's period is what each screen opens on.

| Screen | Content & behavior |
|---|---|
| **S1 Login** (`/login`) | Muted page background; centered card max 400 px: logo + "Pocket Ledger", heading "Welcome back", subtext, full-width outline button "Sign in with Microsoft" (Microsoft logo), divider "Private app", note "Only personal Microsoft accounts on the allow-list can open this ledger." Footer "Secured by Microsoft Entra ID · v{version}". Theme toggle icon button top-right. While redirecting the button shows a spinner and "Signing in…". If the session expired, show an inline notice above the button |
| **S1b Access denied** | Same card layout: destructive shield icon, "Access denied", signed-in account (avatar, name, email), alert "API returned 403 · object ID not allowed" with the user's `oid` and a Copy button, buttons **Use another account** (outline, `loginRedirect` with `prompt=select_account`) and **Sign out** (primary) |
| **S2 Transactions** (`/`) | Header: title, month stepper ‹ December 2026 ›, primary **+ Add transaction** (shortcut `N`). Tabs **Daily / Calendar / Monthly**; search box (note text) + Type and Account filters. Three summary cards: **Income** (blue), **Expense** (rose), **Net** (green ≥ 0 / red < 0; transfers excluded). **Daily list:** one card; top bar "N days · M expanded" + **Expand all / Collapse all**. Each day is a collapsible header (chevron, day number, weekday · month, "Today" badge, transaction count when collapsed, day income and expense totals). Today is expanded and other days collapsed by default; expansion state resets on month change. Rows: category icon chip (category color at 10% bg), category name + note, account badge, time, signed amount (income `+` blue, expense `−` rose, transfer unsigned muted and titled "From → To"), and a ⋯ menu: **Edit**, **Duplicate to today**, **Delete** (confirm dialog, then a toast with **Undo**). Newest day first; within a day newest time first. Clicking a row opens the edit sheet |
| **S2 Calendar tab** | 7-column month grid (week start from settings). Each cell: day number, income (blue) and expense (rose) totals, today outlined. Clicking a day shows that day's transactions below the grid, in the same row style |
| **S2 Monthly tab** | Table of the 12 periods of the selected year: Period · Income · Expense · Net (green/red) · count. Clicking a row switches to the Daily tab for that month. Year stepper replaces the month stepper |
| **S3 Add/Edit sheet** | Right `Sheet` 440 px. Segmented **Expense / Income / Transfer**. Large amount input (focused on open; colored by type). Expense/Income: category grid (4 columns, user's sort order, first 8 + "All categories ›" opens a searchable Command list) and account select showing type + balance. Transfer: From / To selects + optional Fee. Date (date picker, default today) + time (default now). Note (max 200). Footer: **Save** (`Ctrl+Enter`), **Save & add another** (keeps type, account, date), Cancel. Last-used account and category preselected. Duplicate and Delete live on the row menu (S2), not in the sheet. Warnings B5/B6 appear in the save toast and don't block saving. Success → toast with **Undo** |
| **S4 Stats** (`/stats`) | Month stepper; toggle **Expense / Income**. Donut chart of category totals (category colors) with the period total in the center; ranked table: icon, category, % of total, amount, count. Clicking a row opens the transactions for that category in that period (Transactions screen with the filter applied) |
| **S5 Accounts** (`/accounts`) | Summary cards: **Assets**, **Liabilities** (owed, rose), **Net worth** (green ≥ 0 / red < 0). One card per type (Bank, Credit Card, E-Wallet) with count and group total; rows: name, meta line, balance (right). Credit cards: "Owed" amount, usage bar and "x% used · ฿y available" when a limit is set. Row ⋯ menu: Edit, Archive (B9 warning). **+ Add account** dialog: name, type, opening balance (cards: amount owed, stored negative), credit limit (cards), include in net worth. Footnote explaining the balance formula. "Show archived" toggle |
| **S6 Categories** (`/categories`) | Badge "Master data". Tabs **Expense · n / Income · n**; filter box; **Show archived** switch; **+ New category** dialog (name, kind, icon picker, color from Appendix A palette). Table: drag handle, icon chip + name (+ "System" badge), transaction count, this-period total, status (Active/Archived; archived rows at 60% opacity). Row ⋯ menu: Edit, **Merge into…** (dialog: pick target of same kind, shows "N transactions will move"), Archive/Unarchive, Delete (disabled with reason when in use; hidden for system categories) |
| **S7 Import / Export** (`/import`) | Stepper **Upload → Map accounts & categories → Review & import**. Upload: drag-and-drop `.xlsx`, options "Append subcategory to note" (on) and "Append description to note" (off). Map: two tables (accounts, categories) with each file name → *existing* select or *Create new* (+ type for accounts) or *Exclude*. Review: file summary line; mode cards **Merge** (default) / **Replace date range** / **Replace all** with descriptions; four stat cards (New, Already imported, Possible duplicates or Kept, Moved to Trash); possible-duplicates table with per-row Skip/Import toggle; "Changed?" rows with Keep existing / Replace / Keep both; alert describing exactly what happens; Replace all requires typing `REPLACE`; primary button labeled with the real counts (destructive red for replace modes). "Import history" lists batches with **Undo**. An Export card on the same page: date range + CSV/XLSX buttons |
| **S8 Settings** (`/settings`) | Form card: base currency (THB, read-only in MVP), first day of week (Mon/Sun), month start day (1–28 select, shows an example period), theme (Light/Dark/System), number format preview. Account card: signed-in name/email/oid, **Sign out** |
| **S9 Trash** (`/trash`) | Table: category icon + name, account (or "Transfer"), fee and note; transaction date; deleted date and time with "Deleted for good in N days"; signed amount; outline **Restore** button (toast on success, the API's reason on 409). Empty state "Trash is empty". Dashed note: 30 days, emptied on app load, a transfer brings back its fee. Sidebar: under Data |
| **Global** | Toasts (shadcn Sonner) for saves, errors with Retry, and the cold-start "Waking up the database…" message. Skeletons while loading. Empty states with one action ("No transactions this month · Add transaction"). Keyboard: `N` new, `/` search, `←/→` previous/next month on Transactions and Stats |

---

## 10. Release Plan

| Milestone | Contents | Est. effort |
|---|---|---|
| **M0 Spike** | Copy worklog's auth setup: app registration, MSAL login, allow-list policy, `GET /me`; SQL free DB via managed identity; measure cold start | 1 weekend |
| **M1 Skeleton** | Repo, CI/CD, Bicep, EF migrations, app shell (sidebar + profile + theme), login + access denied | 1 week |
| **M2 Master data** | Accounts (3 types), Categories page with seed list, archive/merge | 1 week |
| **M3 Core logging** | Add/edit/delete transactions, transfer fees, Daily view, balances (§5.4 tests) | 2 weeks |
| **M4 Views & stats** | Calendar, Monthly, Stats donut | 1–2 weeks |
| **M5 Import/export** | Import wizard with modes, duplicate handling, undo; CSV/XLSX export → **switch over** | 2 weeks |
| **v1.1** | Budgets, recurring, templates, search, credit-card cycles, reconcile, responsive/PWA, trends | 3–4 weeks |

**MVP done when:** full Money Manager history is imported, account balances match your real balances, and you've used only Pocket Ledger for 2 weeks.

---

## 11. Testing Strategy

- **Domain (xUnit):** balance formula (§5.4 worked example + listed cases), category rules (unique, merge, archive, delete-in-use), transaction shape rules B1–B4.
- **Import (xUnit):** scenarios I1–I8 with an anonymized fixture of your real export.
- **API integration:** auth fail-closed config, 401 without token, 403 for non-allow-listed `oid`.
- **Frontend:** Vitest for money formatting and day grouping; Testing Library for the add-transaction sheet.
- **E2E (Playwright):** login (mocked MSAL), add expense, check daily totals and account balance, import sample file.

---

## 12. Risks & Decisions

| # | Risk | Mitigation |
|---|---|---|
| R1 | SQL free-offer vCore budget drained by frequent wake-ups | Monitor *Free amount remaining*; cache; auto-pause at limit |
| R2 | Cold start (F1 sleep + DB resume) | Optimistic UI + "waking up" toast |
| R3 | Money Manager export format varies by version | Configurable mapping + real fixture (§8.6) |
| R4 | Losing subcategory detail from history | Optional "append subcategory to note" at import; tags in v2 |

**Decisions (defaults the implementer should use; the owner may override)**

| # | Question | Decision |
|---|---|---|
| D1 | Money Manager **Cash** accounts | No code decision needed: the import mapping step makes the user map each one to Bank / Credit Card / E-Wallet or exclude it. Pre-select **E-Wallet** for accounts in Money Manager's Cash group |
| D2 | Non-THB rows | Skipped and reported in MVP |
| D3 | Salary-cycle months | `MonthStartDay` setting, default 1 (§9.4 period rule) |
| D4 | Frontend hosting | **Azure Static Web Apps Free** (CDN, no sleep). API on **App Service F1**. Configure CORS on the API for the SWA origin and `http://localhost:5173` |
| D5 | Backend runtime | **.NET 10**, ASP.NET Core controllers (match worklog) |
| D6 | Azure region | Southeast Asia (Singapore), the closest to Bangkok |

---

## 13. Glossary

- **Account:** where money sits — Bank, Credit Card or E-Wallet.
- **Category:** what the money was for (one level), managed as master data.
- **Transfer:** movement between your own accounts; doesn't change net worth.
- **System category:** a category the app relies on (*Fees & Charges*, *Balance Adjustment*); can be renamed, not removed.
- **Import batch:** one Money Manager import, which can be undone as a unit.
- **Allow-list:** `Auth:AllowedObjectIds`, the Microsoft account object IDs allowed to use the API.

---

## 14. Appendix A — Design tokens

Use these as shadcn CSS variables (Tailwind v4 `@theme` / `:root` and `.dark`). Hex values are exact.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--background` | `#ffffff` | `#09090b` | App background |
| `--foreground` | `#09090b` | `#fafafa` | Text |
| `--card` | `#ffffff` | `#18181b` | Cards, sheet, menus |
| `--muted` | `#f4f4f5` | `#27272a` | Day headers, tabs track, login page bg (light) |
| `--muted-foreground` | `#71717a` | `#a1a1aa` | Secondary text |
| `--border` / `--input` | `#e4e4e7` | `#27272a` | Borders |
| `--primary` | `#18181b` | `#fafafa` | Primary buttons |
| `--primary-foreground` | `#fafafa` | `#18181b` | Text on primary |
| `--sidebar` | `#fafafa` | `#18181b` | Sidebar bg |
| `--sidebar-accent` | `#f4f4f5` | `#27272a` | Active nav item |
| `--destructive` | `#dc2626` | `#f87171` | Delete, sign out, replace-mode button |
| `--income` | `#2563eb` | `#60a5fa` | Income amounts |
| `--expense` | `#e11d48` | `#fb7185` | Expense amounts, owed |
| `--positive` | `#15803d` | `#4ade80` | Net / net worth ≥ 0 |
| `--negative` | `#b91c1c` | `#ef4444` | Net / net worth < 0 |
| `--warning` | `#b45309` | `#fbbf24` | Possible duplicates, replace-mode alerts (soft bg `#fffbeb` / `#2a2111`) |
| `--radius` | `0.625rem` | | Cards 12 px, controls 8 px |

Font: **Geist** (UI) and **Geist Mono** (IDs, code); amounts use `font-variant-numeric: tabular-nums`. Page-level login background in dark mode = `--background`.

**Category color palette** (stored as the light hex; the UI swaps to the dark hex in dark mode; icon chip bg = color at 10% opacity in light, 20% in dark):

| Name | Light | Dark | Seeded for |
|---|---|---|---|
| orange | `#ea580c` | `#fb923c` | Food & Drink |
| amber | `#a16207` | `#facc15` | Bills & Utilities |
| lime | `#4d7c0f` | `#a3e635` | Groceries |
| teal | `#0f766e` | `#2dd4bf` | Phone & Internet, Subscriptions |
| sky | `#0284c7` | `#38bdf8` | Transport, Travel |
| blue | `#2563eb` | `#60a5fa` | All income categories |
| indigo | `#4f46e5` | `#a5b4fc` | Rent & Housing, Education |
| purple | `#9333ea` | `#c084fc` | Social & Dining Out, Entertainment |
| pink | `#db2777` | `#f472b6` | Shopping, Personal Care & Beauty, Gifts & Donations |
| red | `#dc2626` | `#f87171` | Health & Medical, Insurance |
| stone | `#57534e` | `#d6d3d1` | Fuel & Car, Family |
| zinc | `#71717a` | `#a1a1aa` | Other Expense, Fees & Charges, Balance Adjustment |

---

## 15. Implementation handoff

**For the implementing agent.** This spec is the source of truth. Where it is silent, follow the worklog repo's conventions (https://github.com/sippagon/worklog), then shadcn/ui defaults. Don't build anything from §3.2–§3.4 (v1.1 and later).

**Read first:** §3.1 (scope) → §5 (data model, categories, balance formula) → §6 (API) → §7.5–7.6 (structure, auth) → §8 (import) → §9.4 + Appendix A (UI).

**Ask the owner before starting:**
1. Entra app registration client ID, and their account object ID for `AllowedObjectIds` (or have them create these following §7.6).
2. Azure subscription access / resource group name.
3. A real Money Manager `.xlsx` export (needed before M5's parser; §8.6).

**Repo layout:** `backend/` (`PocketLedger.Api`, `.Core`, `.Domain`, `.Infrastructure`, `tests/`), `frontend/` (Vite app, `src/lib/auth`, `src/lib/api`, `e2e/`), `infra/` (Bicep), `docs/`, `.github/workflows/backend.yml` + `frontend.yml`. Secrets never committed; provide `.env.example` and `appsettings.Development.json.example`.

**Build order and done criteria**

| Milestone | Done when |
|---|---|
| **M0 Auth spike** | Login via MSAL redirect works locally; `GET /api/me` returns 200 for the allow-listed oid, **403** for another account, **401** without a token; API refuses to start with an empty `Auth` section |
| **M1 Skeleton** | App shell (sidebar, profile menu, theme Light/Dark/System persisted in localStorage), Login + Access denied screens, EF migrations at startup, CI builds and tests both projects, Bicep deploys SWA + F1 + free SQL DB |
| **M2 Master data** | Accounts CRUD + archive; Categories page with the §5.3 seed (created on first `/me`), reorder, archive, merge, delete-when-unused; all §5.3 rules covered by tests |
| **M3 Core logging** | Add/edit/delete/restore transactions incl. transfer fee; Daily view with collapsible days; summary cards; balances via §5.4 with every listed unit test passing (the worked example must reproduce exactly) |
| **M4 Views & stats** | Calendar and Monthly tabs, Stats donut + drill-down, Settings incl. month start day (period rule tests at d = 1, 25, 31) |
| **M5 Import / export** | Import wizard per §8 with all scenarios I1–I8 as passing tests against the real fixture; undo; export per §8.6 |

v1.1 (§3.2), same loop per milestone:

| Milestone | Scope |
|---|---|
| **M6 Templates & reconcile** ✓ | Templates prefill the add panel; reconcile posts a Balance Adjustment |
| **M7 Recurring** ✓ | Rules from the add panel's Repeat field; due dates generated on app load; Recurring page |
| **M8 Budgets** ✓ | Per-category and total monthly budgets with progress; split the total by percent |
| **M9 Phone & PWA** ✓ | Drawer sidebar, bottom-sheet add form, installable; offline add queue only if needed (not built) |
| **M10 Filters & trends** ✓ | Date-range and amount filters; 6/12-month category trends. Saved filters and card cycles deferred |
| **Portal SSO** | This app's side ✓ (`login_hint`, Portal link). Left: split app registrations, build the portal |

**Quality bar:** money is `decimal` end to end (strings in JSON); every endpoint filters by `UserId` from the token; soft-deleted rows excluded everywhere except Trash; light and dark both checked for every screen; no console errors; `dotnet test` and `npm test` green in CI.
