# School Management System API

A RESTful API for managing schools, classrooms, and students with role-based access control (RBAC), JWT authentication, and Redis-backed token management. Built on the [qantra-io/axion](https://github.com/qantra-io/axion) template.

---

## Overview

The School Management System API supports two user roles — **superadmin** and **school_admin** — and exposes full CRUD operations on three core entities: Schools, Classrooms, and Students. It enforces strict data scoping so school admins can only access resources belonging to their assigned school.

Key capabilities:

- JWT authentication with access + refresh token rotation
- Role-based access control with resource-level scope enforcement
- Student enrollment and cross-school transfer workflows
- Rate limiting on login
- Automatic superadmin seeding on first run
- Redis mock for in-memory testing

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js |
| Framework | qantra-io/axion (Express-based) |
| Primary Database | MongoDB (via Mongoose) |
| Cache / Token Store | Redis |
| Validation | Joi |
| Authentication | JSON Web Tokens (jsonwebtoken) |
| Password Hashing | bcrypt |
| Testing | Jest + Supertest |
| Deployment | Railway |

---

## Architecture Decisions

### MongoDB for Entity Persistence (not oyster-db)

The axion template includes `oyster-db`, a Redis-based document store. For this project, **MongoDB via Mongoose** is used for all entity persistence (Schools, Classrooms, Students, Users) instead.

On every refresh, the old refresh token is deleted and a new pair is issued (rotation). This provides theft detection — a reused refresh token is invalid.

### Superadmin Auto-Seeding

On every application startup, the MongoDB connection layer checks whether any superadmin user exists. If none is found, one is created from environment variables (`SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD`). This is idempotent and requires zero manual steps for reviewers or deployment.

---

## Getting Started

### Prerequisites

- Node.js >= 16
- MongoDB >= 5 (or use Docker / MongoDB Atlas)
- Redis >= 6 (or use Docker)

### Installation

```bash
git clone <your-repo-url>
cd school-management-api
npm install
```

### Configure Environment

Copy the example env file and fill in your values:

```bash
cp .env.example .env
```

See [Environment Variables](#environment-variables) for all required keys.

### Run Locally

```bash
npm start
```

On first start, the API automatically creates the superadmin user from `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD` if one does not already exist. No manual seeding step is required.

---

## Authentication

All protected endpoints require a Bearer token in the `Authorization` header:

```
Authorization: Bearer <accessToken>
```


> Tokens are hashed with SHA-256 before storage in Redis. This protects against token exposure in the event of a Redis breach.

---

## API Reference

All responses follow a consistent envelope:

```json
// Success
{ "ok": true, "data": { ... } }

// Validation error
{ "ok": false, "errors": [ ... ] }

// Business logic error
{ "ok": false, "message": "Human-readable reason" }
```

## Database Schema

### User

```
_id         ObjectId
name        String (required)
email       String (unique, lowercase)
password    String (bcrypt, select: false)
role        Enum ["superadmin", "school_admin"]
school      ObjectId → schools (null for superadmin)
isActive    Boolean (default: true)
timestamps  createdAt, updatedAt
```

### School

```
_id           ObjectId
name          String (unique, required)
address       String
phone         String
email         String
principalName String
createdBy     ObjectId → users
timestamps    createdAt, updatedAt
```

### Classroom

```
_id        ObjectId
name       String (required)
capacity   Number
resources  [String]
schoolId   ObjectId → schools (required)
createdBy  ObjectId → users
timestamps createdAt, updatedAt

Index: { schoolId: 1, name: 1 } unique   ← classroom names unique per school
```

### Student

```
_id            ObjectId
firstName      String (required)
lastName       String (required)
email          String (unique, sparse)
phone          String
gender         Enum ["M", "F", "O"] (required)
dateOfBirth    Date
enrollmentDate Date (default: now)
status         Enum ["ACTIVE", "TRANSFERRED", "GRADUATED", "INACTIVE"]
classroomId    ObjectId → classrooms (nullable)
schoolId       ObjectId → schools (required)
createdBy      ObjectId → users
timestamps     createdAt, updatedAt
```

### Entity Relationships

```
User ──────────── School          (school_admin is assigned to one school)
School ─────────< Classroom       (one school has many classrooms)
School ─────────< Student         (one school has many students)
Classroom ──────< Student         (one classroom has many students)
```

---

## Redis Key Patterns

| Key | Value | TTL |
|---|---|---|
| `refresh_token:{sha256(token)}` | `userId` | 7 days |
| `blacklist:{sha256(token)}` | `"blacklisted"` | Remaining access token lifetime |
| `login_attempt:{ip}:{email}` | attempt count | 15 minutes |

All token values are hashed with SHA-256 before use as Redis keys.

---

## Error Handling

### HTTP Status Codes

| Code | Meaning |
|---|---|
| `200` | Success (all successful operations including creates) |
| `400` | Validation error or bad input |
| `401` | Missing or invalid token |
| `403` | Authenticated but not authorized (wrong role or wrong school) |
| `404` | Resource not found |
| `409` | Conflict (duplicate name, duplicate email, already enrolled) |
| `422` | Unprocessable (e.g. transferring to same school, changing classroom's school) |
| `500` | Unexpected server error |

### Validation Errors (400)

```json
{
  "ok": false,
  "errors": [
    { "field": "email", "message": "must be a valid email" }
  ]
}
```

### Business Logic Errors

```json
{
  "ok": false,
  "message": "Classroom capacity has already been reached, maybe try another classroom"
}
```

---

## Testing

The test suite requires **no external services**. MongoDB runs in-memory via `mongodb-memory-server` and Redis is fully mocked.

### Run Tests

```bash
npm test
```

### Test Coverage

| Suite | Scenarios Covered |
|---|---|
| `auth.test.js` | Login success/failure, inactive account, rate limiting, logout, token blacklisting, refresh rotation |
| `user.test.js` | Registration, role/school validation, duplicate email, password hashing |
| `school.test.js` | Full CRUD, auth guards (401/403), duplicate name, pagination, scope filtering, cascade delete |
| `classroom.test.js` | Full CRUD, capacity validation, duplicate resource check, compound name uniqueness, cross-school name allowed |
| `student.test.js` | Full CRUD, enrollment, capacity enforcement, cross-school transfer, future date validation, status transitions |

### Test Infrastructure

```javascript
// mongodb-memory-server — real MongoDB, zero external dependency
// __mocks__/redis-client.js — Map-based in-memory Redis
// jest.mock('ion-cortex') — no TCP connections in tests
// jest.mock('oyster-db')
// jest.mock('aeon-machine')
```

Each describe block manages its own `beforeAll` setup, creating only the data it needs. This keeps test suites independent and failures easy to isolate.

---

## Deployment (Railway)

### Services Required

| Service | Notes |
|---|---|
| Node.js app | Auto-detected from `package.json` |
| MongoDB plugin | Railway injects `MONGO_URL` automatically |
| Redis plugin | Railway injects `REDIS_URL` automatically |

### Steps

1. Push your repo to GitHub
2. Create a new project on [railway.app](https://railway.app)
3. Click **Deploy from GitHub repo** and select your repository
4. Add a **MongoDB** plugin from the Railway dashboard
5. Add a **Redis** plugin from the Railway dashboard
6. Set the following environment variables under **Variables**:

```
NODE_ENV=production
JWT_SECRET=<generate a long random string>
SUPERADMIN_EMAIL=admin@yourschool.com
SUPERADMIN_PASSWORD=<secure password>
```

`MONGO_URL` and `REDIS_URL` are injected automatically by the Railway plugins — do not set them manually.

7. Railway deploys automatically on every push to the default branch.
8. Your API will be available at `https://<app-name>.up.railway.app`

On first boot, the superadmin account is created automatically. You can immediately `POST /api/auth/login` with your `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD` to get started.

---

## Security Highlights

| Measure | Implementation |
|---|---|
| No public admin registration | Superadmin seeded from env vars; school admins created only by superadmin |
| Hashed tokens in Redis | SHA-256 hash used as key — Redis breach does not expose raw tokens |
| Token blacklisting | Logout immediately invalidates access tokens across all devices |
| bcrypt password hashing | Async bcrypt with cost factor 12 |
| Rate limiting — login | 5 attempts per IP:email pair per 15 minutes (combined key prevents friendly fire on shared IPs) |
| Password never in responses | `select: false` on schema + `toJSON` transform strips it |
| Sensitive field transform | `_id` removed, `id` exposed in all API responses |
