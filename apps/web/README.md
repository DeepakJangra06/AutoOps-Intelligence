# Web app (`apps/web`)

React + Vite + TypeScript + Tailwind CSS dashboard for AutoOps Intelligence.

## Features (UI only)

- Dark / light theme
- Auth screens (mock session via localStorage)
- Dashboard metrics, charts, activity, healing summary
- Projects, deployments, analysis, risk, infra, monitoring, healing, settings

## Data

Mock data lives in `src/data/mock/`.  
Pages import through `src/data/index.ts` so API clients can replace mocks later without rewriting views.

## Run

```bash
# from repo root
npm install
npm run dev:web
```

Open http://localhost:5173 — sign in with any credentials (mock auth).

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Typecheck + production build |
| `npm run preview` | Preview production build |
| `npm run lint` | Typecheck |
