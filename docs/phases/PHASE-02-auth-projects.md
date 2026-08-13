# Phase 02 — Auth & Projects

**Status:** Auth complete (projects pending)  
**Goal:** JWT authentication and project CRUD.

## Completed (auth)

- Prisma `User` model + `Role` enum (`ADMIN`, `DEVELOPER`, `VIEWER`)
- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`
- bcrypt password hashing, Zod validation, JWT access tokens
- `authenticate` + `authorize` middleware, auth rate limiting
- Frontend login/register/session restore via API

## Remaining

- Prisma `Project` model and project CRUD modules
- Web: wire projects feature to API (currently mock)
