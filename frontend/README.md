# Pocket Ledger: frontend

Vite + React 19 + TypeScript + shadcn/ui. Setup, scripts and conventions are in
[../docs/DEVELOPMENT.md](../docs/DEVELOPMENT.md).

| Script | What it does |
|---|---|
| `npm run dev` | Dev server on http://localhost:5173 (proxies `/api` to the API on :5221) |
| `npm test` | Vitest unit tests |
| `npm run lint` | oxlint |
| `npm run build` | Type-check and production build to `dist/` |

Key folders: `src/lib/auth` (MSAL), `src/lib/api` (fetch client, queries), `src/components/ui`
(generated shadcn components; regenerate rather than hand-edit, except `sonner.tsx`, which uses the
app's theme provider), `src/pages`.
