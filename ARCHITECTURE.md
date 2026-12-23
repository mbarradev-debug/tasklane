# Architecture

This document records what each component does, how components talk to each other and why each decision was made. Update it whenever a decision changes.

> **Note:** this describes what is implemented today. The [README](README.md#what-is-missing) lists what is missing.

## Overview

```mermaid
flowchart TB
    browser[Browser]
    subgraph compose[Docker Compose network]
        web["web (Next.js + BFF)"]
        auth[auth-service]
        tasks[tasks-service]
        authdb[("auth-db (PostgreSQL)")]
        tasksdb[("tasks-db (PostgreSQL)")]
    end
    browser --> web
    web --> auth
    web --> tasks
    tasks -->|user lookup| auth
    auth --> authdb
    tasks --> tasksdb
```

## Components

### web (Next.js)

- Renders the login, sign-up and task pages. The task page lists tasks and creates them. Editing, completing, deleting and assigning are only available through the API.
- Acts as a backend-for-frontend (BFF): the pages and the Route Handlers call the services from the Next.js server, never from the browser.
- Stores the JWT in an `httpOnly` cookie that lasts one hour, like the token, and forwards it to `tasks-service` as `Authorization: Bearer <token>`.
- In Docker Compose it uses internal service URLs (`http://auth-service:3001`, `http://tasks-service:3002`) that only exist inside the Docker network.

| Method | Route | Description |
|---|---|---|
| POST | `/api/register` | Create the user, then go to `/login` |
| POST | `/api/login` | Set the cookie, then go to `/tasks` |
| POST | `/api/logout` | Delete the cookie, then go to `/login` |
| POST | `/api/tasks` | Create a task, then go back to `/tasks` |

Every handler answers with a 303 and a relative `Location` (`apps/web/lib/redirect.ts`), so the browser stays on the host that has the cookie. Inside the container, `request.url` is `http://0.0.0.0:3000`, which is why it is not used to build redirects.

The home page (`/`) only redirects: to `/tasks` with a session, to `/login` without one.

### auth-service (NestJS)

- Owns users. Nobody else reads or writes `auth-db`.
- Hashes passwords with bcrypt (`bcryptjs`) and issues JWTs signed with `JWT_SECRET`, valid for one hour.

| Method | Route | Description |
|---|---|---|
| POST | `/auth/register` | Create a user (409 if the email exists) |
| POST | `/auth/login` | Return a JWT (401 on invalid credentials) |
| GET | `/auth/me` | Return the user from the token |
| GET | `/users/by-email?email=` | Look up a user, used by `tasks-service` (404 if not found). It doesn't ask for a token |
| GET | `/health` | Health check |

### tasks-service (NestJS)

- Owns tasks. Nobody else reads or writes `tasks-db`.
- Validates the JWT locally with the shared `JWT_SECRET` (no call to `auth-service` per request).
- Calls `auth-service` only to resolve an email when assigning a task. Everything else keeps working if `auth-service` is down, as long as the token is valid.
- The owner can do everything with a task. The assignee can only see it and complete it. Anyone else gets a 403.

| Method | Route | Description |
|---|---|---|
| GET | `/tasks` | Tasks owned by or assigned to the current user |
| GET | `/tasks/:id` | Get one task (owner or assignee) |
| POST | `/tasks` | Create a task |
| PATCH | `/tasks/:id` | Edit a task (owner only) |
| PATCH | `/tasks/:id/complete` | Mark a task as completed (owner or assignee) |
| DELETE | `/tasks/:id` | Delete a task (owner only) |
| POST | `/tasks/:id/assign` | Assign a task to a user by email (owner only) |
| GET | `/health` | Health check |

## Data model

```mermaid
erDiagram
    USER {
        uuid id PK
        string email UK
        string name
        string passwordHash
        timestamp createdAt
    }
    TASK {
        uuid id PK
        string title
        string description
        boolean completed
        uuid ownerId
        uuid assigneeId
        timestamp createdAt
        timestamp updatedAt
    }
```

`assigneeId` is null until the task is assigned. TypeORM creates the tables from the entities (`synchronize`), so there are no migrations.

`ownerId` and `assigneeId` reference users by id, but there is no foreign key: users live in a different database. Keeping that reference valid is the responsibility of the code, which is a normal trade-off of the database-per-service pattern.

## Request flows

### Log in

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as web
    participant A as auth-service
    B->>W: Submit login form
    W->>A: POST /auth/login
    A-->>W: JWT
    W-->>B: Set httpOnly cookie, redirect to /tasks
```

### Assign a task by email

The web app has no page for this yet, so the client is any HTTP client with a token.

```mermaid
sequenceDiagram
    participant C as client
    participant T as tasks-service
    participant A as auth-service
    C->>T: POST /tasks/:id/assign (Bearer token)
    T->>A: GET /users/by-email (timeout 3s)
    alt user found
        A-->>T: user
        T-->>C: 200 updated task
    else user not found
        A-->>T: 404
        T-->>C: 404 user not found
    else auth-service down or slow
        T-->>C: 503 service unavailable
    end
```

## Configuration

All configuration comes from environment variables. The secrets and the database credentials are in `.env` (copied from `.env.example`). `docker-compose.yml` sets the hosts and the service URLs.

| Variable | Used by | Purpose |
|---|---|---|
| `JWT_SECRET` | auth-service, tasks-service | Signs and verifies tokens |
| `AUTH_DB_USER`, `AUTH_DB_PASSWORD`, `AUTH_DB_NAME` | auth-service, auth-db | Credentials and name of `auth-db` |
| `TASKS_DB_USER`, `TASKS_DB_PASSWORD`, `TASKS_DB_NAME` | tasks-service, tasks-db | Credentials and name of `tasks-db` |
| `AUTH_DB_HOST`, `TASKS_DB_HOST` | auth-service, tasks-service | Host of each database (the port is always 5432) |
| `AUTH_SERVICE_URL` | tasks-service, web | Internal URL of `auth-service` |
| `TASKS_SERVICE_URL` | web | Internal URL of `tasks-service` |

To run the web app outside Docker, `apps/web/.env.example` has both URLs with `localhost`.

## Ports and startup order

| Component | Port on your machine | Starts after |
|---|---|---|
| `web` | 3000 | `auth-service` is healthy and `tasks-service` has started |
| `auth-service` | 3001 | `auth-db` is healthy |
| `tasks-service` | 3002 | `tasks-db` is healthy |
| `auth-db` | 5433, only from `localhost` | |
| `tasks-db` | 5434, only from `localhost` | |

The browser only needs `web`. The other ports are published to use the APIs and the databases directly while developing. `tasks-service` has a `/health` route but no healthcheck in Compose.

## Tests

Each service has e2e tests: they start the real NestJS application with a real PostgreSQL database and call it over HTTP. `tasks-service` replaces `auth-service` with a small HTTP server that can stop answering, which is how the 503 is tested. GitHub Actions runs them on every pull request.

## Decisions

| Decision | Reason |
|---|---|
| Two backend services | Minimum needed to practise service boundaries, inter-service calls and separate data without repeating work. |
| Database per service | Each service owns its data; others must ask through its API. |
| Next.js as BFF instead of an API gateway | The browser talks to a single origin, tokens stay in an `httpOnly` cookie, and there is one less component to learn. |
| HTTP only, no message broker | Keeps the communication model easy to trace and debug; async messaging is a later step. |
| TypeORM | Official NestJS integration, reinforces modules and dependency injection. |
| Local JWT verification in tasks-service | Avoids calling `auth-service` on every request. |
| Docker Compose with healthchecks | One command starts everything, in the right order, on any machine. |
