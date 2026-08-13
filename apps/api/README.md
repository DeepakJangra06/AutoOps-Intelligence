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
