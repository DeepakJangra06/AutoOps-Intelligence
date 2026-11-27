# Web application (`apps/web`)

React, Vite, TypeScript, and Tailwind frontend for AutoOps Intelligence. The application uses the Express API for authentication and product data; it does not call internal Python service business endpoints directly.

## Pages

The authenticated workspace includes Dashboard, Projects, Analysis, Deployments, Risk, Infrastructure, Monitoring, Healing, Copilot, Incidents, Evaluations, and Settings. Login and registration are public routes. Unauthenticated users are redirected to the login page.

Feature behavior depends on service availability and configuration. LLM-backed pages need a configured AI service and provider key. Monitoring values may be mock data and are labeled as such. Self-healing is simulation-first.

## Run locally

From the repository root:

```powershell
npm install
npm run dev:web
```

Open [http://localhost:5173](http://localhost:5173). Set `VITE_API_BASE_URL` to the Express API origin if it is not `http://localhost:4000`.

For the API, database, AI/ML services, and optional monitoring services, see the root [README](../../README.md) and [Docker Compose guide](../../docs/DOCKER.md).

## Authentication and API

The API client sends the user access token as a bearer token. The current client stores that token in browser `localStorage`; review the security implications before production use. Service-to-service tokens and OpenAI credentials are server-side only and must never be exposed through `VITE_*` variables.

## Scripts

| Command | Description |
|---|---|
| `npm run dev -w @autoops/web` | Vite development server |
| `npm run build:web` | Typecheck and production build |
| `npm run lint:web` | TypeScript check |
| `npm run preview -w @autoops/web` | Preview a built frontend |

There is currently no dedicated web unit-test script. Browser-level workflows require the API and its dependencies to be running.
