# Backend API (`apps/api`)

Express + TypeScript + Prisma + JWT authentication.

## Structure

```
src/
├── config/
├── controllers/
├── middleware/
├── routes/
├── services/
├── repositories/
├── validators/
├── utils/
├── types/
├── app.ts
└── index.ts
```

## Auth endpoints

| Method | Path | Auth |
|---|---|---|
| POST | `/api/auth/register` | Public (rate limited) |
| POST | `/api/auth/login` | Public (rate limited) |
| GET | `/api/auth/me` | Bearer JWT |

## AI DevOps Copilot endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/ai/chat` | Bearer JWT | Send `{ projectId?, conversationId?, userMessage }`, gather project/GitHub/infra/deployment context, persist conversation in PostgreSQL, and return `{ answer, relevantFiles, suggestedActions, warnings }` |
| GET | `/api/ai/conversations` | Bearer JWT | List saved Copilot conversations for the authenticated user (optional `?projectId=`) |
| GET | `/api/ai/conversations/:id` | Bearer JWT | Load a saved conversation and its ordered message history |
| DELETE | `/api/ai/conversations/:id` | Bearer JWT | Delete a saved conversation |

## Deployment risk

`GET /api/deployments/:id/risk` returns the saved ML failure probability, policy category/action, model version, model feature information, and recent risk history. It also requests an explanation from `AI_SERVICE_URL`; the returned explanation separates observed ML evidence from LLM hypotheses and includes suggested tests and rollout precautions. AI-service failures are reported in `explanationUnavailableReason` without replacing the ML prediction.

Risk cutoffs are configurable with `RISK_LOW_MAX` and `RISK_MEDIUM_MAX` (defaults `30` and `70`). Low is eligible for automatic deployment, medium requires approval, and high remains blocked pending review.

## Setup

```bash
# 1. Start Postgres
docker compose up -d postgres

# 2. Configure env
cp apps/api/.env.example apps/api/.env

# 3. Install + generate + migrate
npm install
npm run prisma:generate -w @autoops/api
npm run prisma:migrate -w @autoops/api -- --name init_users

# 4. Run API
npm run dev:api
```

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Dev server |
| `npm run prisma:generate` | Generate Prisma client |
| `npm run prisma:migrate` | Create/apply migrations (dev) |
| `npm run prisma:migrate:deploy` | Apply migrations (prod) |
| `npm run prisma:studio` | Open Prisma Studio |
