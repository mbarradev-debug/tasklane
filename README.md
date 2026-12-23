# Tasklane

A small task manager built with a microservices architecture: a Next.js frontend, two NestJS services and one PostgreSQL database per service, all orchestrated with Docker Compose.

Tasklane is a learning project, built to understand how microservices are designed, containerized, connected and debugged. The scope is small on purpose, so every piece can be understood.

> **Status:** the two services, their databases and the web app work and start together with Docker Compose. Both services have e2e tests, and GitHub Actions checks every pull request. The web app covers only part of the API. See [What is missing](#what-is-missing).

## Features

| Feature | API | Web app |
|---|---|---|
| Sign up and log in with email and password (JWT) | Yes | Yes |
| Log out | Not needed | Yes |
| Create a task | Yes | Yes (title only) |
| List the tasks you own and the ones assigned to you | Yes | Yes |
| Edit, complete and delete a task | Yes | No |
| Assign a task to another user by email | Yes | No |

## Architecture at a glance

| Component | Technology | Responsibility | Port on your machine |
|---|---|---|---|
| `web` | Next.js | UI and backend-for-frontend | 3000 |
| `auth-service` | NestJS | Users, password hashing, JWT issuing, user lookup | 3001 |
| `tasks-service` | NestJS | Task CRUD, ownership and assignment | 3002 |
| `auth-db` | PostgreSQL 17 | Data owned by `auth-service` only | 5433 (localhost only) |
| `tasks-db` | PostgreSQL 17 | Data owned by `tasks-service` only | 5434 (localhost only) |

See [ARCHITECTURE.md](ARCHITECTURE.md) for the request flows and the reasoning behind each decision.

## Tech stack

Next.js, React, Tailwind CSS, NestJS, TypeScript, TypeORM, PostgreSQL, Docker, Docker Compose, Jest, Supertest and GitHub Actions.

## Run it

Requirements: Git and Docker with Docker Compose. Ports 3000, 3001, 3002, 5433 and 5434 must be free.

```bash
git clone https://github.com/mbarradev-debug/tasklane.git
cd tasklane
cp .env.example .env
docker compose up --build -d
```

The values in `.env.example` work for a local run. Change the passwords and `JWT_SECRET` for anything else.

Check that both services answer:

```bash
curl http://localhost:3001/health
curl http://localhost:3002/health
```

Then open http://localhost:3000 and create an account with the "Sign up" link.

Stop everything (the data stays in Docker volumes):

```bash
docker compose down
```

To delete the data as well, use `docker compose down -v`.

### Web app in development mode

To work on the web app with live reload you need Node.js (checked with version 24). With the containers running, replace the `web` container with the development server:

```bash
docker compose stop web
cd apps/web
cp .env.example .env.local
npm ci
npm run dev
```

The web app is again at http://localhost:3000.

## Run the tests

Each service has e2e tests that run against a real PostgreSQL database. They need Node.js (checked with version 24) and a database just for tests on port 5432:

```bash
docker run --rm -d --name tasklane-test-db -p 127.0.0.1:5432:5432 \
  -e POSTGRES_USER=tasklane -e POSTGRES_PASSWORD=tasklane -e POSTGRES_DB=tasklane_test \
  postgres:17-alpine
```

From the root of the repository, run the tests of each service:

```bash
(cd services/auth-service && npm ci && npm run test:e2e)
(cd services/tasks-service && npm ci && npm run test:e2e)
```

Remove the database when you finish:

```bash
docker stop tasklane-test-db
```

| Service | What the tests check |
|---|---|
| `auth-service` | Register and log in, repeated email, wrong credentials |
| `tasks-service` | What the owner, the assignee and everyone else can do with a task, and the 503 when `auth-service` does not respond |

`tasks-service` is tested with a fake `auth-service`, so the tests don't need the other containers.

On every pull request, GitHub Actions runs lint, type checks, these tests and the build. The web app has no tests, so only the other three run for it.

## Use the API

Create a user, log in and create a task:

```bash
curl -X POST http://localhost:3001/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"ana@example.com","name":"Ana","password":"secret123"}'

TOKEN=$(curl -s -X POST http://localhost:3001/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"ana@example.com","password":"secret123"}' \
  | sed 's/.*"accessToken":"\([^"]*\)".*/\1/')

curl -X POST http://localhost:3002/tasks \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"title":"Write the docs"}'

curl http://localhost:3002/tasks -H "Authorization: Bearer $TOKEN"
```

### auth-service (port 3001)

| Method | Route | Description |
|---|---|---|
| GET | `/health` | Health check |
| POST | `/auth/register` | Create a user: `email`, `name` and `password` of at least 8 characters (409 if the email exists) |
| POST | `/auth/login` | Return `accessToken`, valid for one hour (401 on invalid credentials) |
| GET | `/auth/me` | Return the user of the token |
| GET | `/users/by-email?email=` | Look up a user, used by `tasks-service` (404 if not found) |

### tasks-service (port 3002)

Every `/tasks` route needs `Authorization: Bearer <token>` and returns 401 without a valid one.

| Method | Route | Who | Description |
|---|---|---|---|
| GET | `/health` | Anyone | Health check |
| GET | `/tasks` | Any user | Tasks you own or have assigned |
| POST | `/tasks` | Any user | Create a task (`title` required, `description` optional) |
| GET | `/tasks/:id` | Owner or assignee | Get one task |
| PATCH | `/tasks/:id/complete` | Owner or assignee | Mark as completed (idempotent) |
| PATCH | `/tasks/:id` | Owner | Edit the title or the description |
| POST | `/tasks/:id/assign` | Owner | Assign to a user by `email` (404 if there is no such user, 503 if `auth-service` is down) |
| DELETE | `/tasks/:id` | Owner | Delete (204) |

An id that is not a UUID returns 400, an unknown task 404, and a task you have no access to 403. Request bodies are validated: unknown properties and invalid values return 400.

## Project structure

```text
tasklane/
├── .github/workflows/        # Checks for every pull request
├── apps/
│   └── web/                 # Next.js app and backend-for-frontend
├── services/
│   ├── auth-service/        # NestJS: users and tokens
│   └── tasks-service/       # NestJS: tasks
├── docker-compose.yml       # The five containers
├── .env.example             # Database credentials and JWT secret
├── ARCHITECTURE.md
└── README.md
```

## What is missing

- Web pages to edit, complete, delete and assign tasks.
- Unit tests in the services (`npm test` finds none) and any tests in the web app.
- A setup for production: TypeORM creates the tables from the entities (`synchronize`), there are no migrations, and `/users/by-email` doesn't ask for a token.

## Out of scope

API gateway, asynchronous messaging and a notifications service, refresh tokens, cloud deployment and Kubernetes.
