# Mini Pharmacy Management Backend

A multi-branch pharmacy management REST API built with Python, Django, Django REST Framework (DRF), PostgreSQL, and Redis-backed throttling. It provides role-based access control (Super Admin, Branch Admin, Staff), branch-isolated batch inventory, atomic billing, idempotent sales, an immutable stock ledger, and an audit trail.

The React frontend lives in [`../frontend`](../frontend) and consumes this API.

## Technologies Used

- **Python** 3.14
- **Django** 5.2 LTS
- **Django REST Framework (DRF)** 3.18
- **SimpleJWT** for JWT authentication and refresh-token blacklisting
- **PostgreSQL** (`psycopg` 3) with `SELECT ... FOR UPDATE`, `CheckConstraint`, `UniqueConstraint`, and an immutability trigger
- **Redis** (optional but recommended) for shared DRF throttle counters
- **drf-spectacular** for OpenAPI 3.0, Swagger UI, and ReDoc
- **pytest / pytest-django** plus Django's built-in test runner

## Application Architecture

```
backend/
├── accounts/    User model, JWT auth, roles, permissions, throttles, password reset
├── branches/    Pharmacy branches and branch-scoped access
├── inventory/   Medicine catalog, branch batches, stock ledger, adjustment services
├── sales/       Invoices, line items, idempotent billing service
├── audit/       Append-only audit events and read-only audit API
└── config/      Settings, root URLs, WSGI/ASGI
```

Responsibilities are intentionally narrow:

- **Views** handle HTTP input/output and choose serializers/permissions.
- **Serializers** validate input and shape responses.
- **Services** own business transactions (`inventory/services.py`, `sales/services.py`).
- **Selectors** centralise branch-scoped querysets (`inventory/selectors.py`, `sales/selectors.py`).
- **Permissions** enforce role and object-level access (`accounts/permissions.py`).
- **Models** hold data structure plus database constraints.
- **Audit** is a small app with an explicit `record_audit()` service and a viewset mixin.

Not every CRUD operation is wrapped in a service; service boundaries are used where transactions, locking, idempotency, or audit consistency matter.

## Core Guarantees

### 1. Database integrity and concurrency

- Billing and stock adjustments run inside `transaction.atomic()`.
- Relevant `MedicineBatch` rows are locked with `select_for_update()` in deterministic `id` order to avoid deadlocks.
- Stock allocation is performed in memory against the locked rows before anything is written. This also handles multiple line items for the same batch without over-allocation.
- Invoice creation, line items, batch quantity updates, stock movements, and audit events all commit or roll back together.
- PostgreSQL `CHECK` constraints prevent negative stock even if service code is bypassed.
- A PostgreSQL trigger rejects `UPDATE` and `DELETE` on `inventory_stockmovement`; the model also blocks them. Corrections must be recorded as a new compensating movement.
- Ledger constraints enforce `quantity_change = new_quantity - previous_quantity` and the correct sign for inflow/outflow movement types.

### 2. Idempotent billing

Clients send an `Idempotency-Key` header (a body `idempotency_key` is still accepted for backward compatibility).

- The key is scoped by `(user, branch, operation, key)` with a database uniqueness constraint.
- A request first reserves an `IdempotencyRecord` in `IN_PROGRESS` state in its own committed transaction.
- Concurrent requests with the same key either observe `IN_PROGRESS` and receive `409 Conflict`, or observe `COMPLETED` and receive the original invoice with `200 OK` and `Idempotency-Replayed: true`.
- The record is marked `COMPLETED` in the same transaction as the invoice, stock deduction, ledger entries, and audit event.
- If the business transaction fails, the invoice/stock changes roll back and the record is marked `FAILED` in a separate transaction. A retry with the same payload may proceed.
- Reusing a key with a different payload returns `409 Conflict`.
- A crashed `IN_PROGRESS` request can be reclaimed after `IDEMPOTENCY_IN_PROGRESS_TIMEOUT_SECONDS`; if the invoice already exists it is returned instead of re-selling stock.
- The invoice uniqueness constraint is `(sold_by, branch, idempotency_key)`.

### 3. Security and branch isolation

- JWT access/refresh tokens, refresh rotation, logout blacklisting, and `last_login` updates. Password changes invalidate existing access and refresh tokens. Enabling password-bound tokens signs out sessions issued before this change; users must sign in again.
- Roles: `SUPER_ADMIN`, `BRANCH_ADMIN`, `STAFF`.
- Super Admin sees all branches. Branch Admin and Staff are restricted to assigned branches through both queryset scoping and object-level permissions.
- Invoice, batch, stock-movement, user, and audit querysets are branch scoped server-side. Frontend restrictions are never treated as a security boundary.
- Staff can read permitted inventory and create sales but cannot adjust stock or manage users.
- Branch Admins can only manage Staff users and assign branches they already control.
- Password reset uses Django's signed token generator. The request endpoint always returns the same response so account existence is not leaked.

### 4. Rate limiting

DRF throttling uses the default Django cache. Set `REDIS_URL` to share counters across processes; without it a per-process memory cache is used for local development.

| Scope | Default | Key |
| --- | --- | --- |
| Anonymous | `30/min` | client IP |
| Authenticated | `300/min` | user |
| Login | `5/min` | client IP |
| Billing (invoice create) | `30/min` | user |
| Password reset request | `3/hour` | client IP |

Every rate is configurable with `THROTTLE_*_RATE` environment variables. Set `NUM_PROXIES` when running behind a trusted reverse proxy so client IPs are read from `X-Forwarded-For`.

### 5. Audit trail and stock ledger

`AuditLog` records:

- actor (with username snapshot for deletion safety)
- action (`CREATE`, `UPDATE`, `DELETE`, `STOCK_ADJUSTMENT`, `SALE`, password events)
- model name, object id, object representation
- branch
- before/after JSON snapshots
- reason and request IP
- timestamp

Password fields are explicitly excluded from snapshots. Audit events are written in the same transaction as the operation, so rolled-back operations leave no audit record. Administrators can read audit events at `GET /api/audit-logs/`.

`StockMovement` is the inventory ledger. Movement types cover restock, purchase, adjustment in/out, sale, return, damaged, and expired stock. Each row stores previous/new quantities, the signed change, the responsible user, an optional reason, and a reference type/id (for example `INVOICE` + invoice number).

## Installation and Setup

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
createdb pharmacy_db
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

Start Redis if you want shared throttling:

```bash
redis-server
```

## Demo Data

Seed deterministic demo branches, users, medicines, batches, stock adjustments, and sales:

```bash
python manage.py seed_demo_data
```

The command is idempotent: rerunning it does not duplicate seeded sales, stock movements, or batches. It does reset the demo user passwords.

| Username | Role | Branches |
| --- | --- | --- |
| `admin` | Super Admin | All |
| `main_admin` | Branch Admin | Main |
| `lakeside_admin` | Branch Admin | Lakeside |
| `staff` | Staff | Main |

Default password: `Pharmacy@12345`

Override the password with `--password` or `SEED_DEMO_PASSWORD`:

```bash
python manage.py seed_demo_data --password 'A-stronger-demo-password'
```

If `DEBUG=False`, the command refuses to run unless `--force` is passed:

```bash
python manage.py seed_demo_data --force
```

## Environment Variables

### Vercel deployment

Import the repository with `backend` as the Vercel project root. Vercel detects
`manage.py` and the configured WSGI application and runs `collectstatic` during
the build. Set environment variables in Vercel for each environment; do not
commit `.env` or secrets. The existing `.env.example` is a local template.

For production, set `DEBUG=False`, a unique `SECRET_KEY`, `ALLOWED_HOSTS`,
`CORS_ALLOWED_ORIGINS`, the database connection, and `REDIS_URL`. Neon's Vercel
integration injects `DATABASE_URL` (pooled); the settings also accept
`POSTGRES_URL`, `DATABASE_URL_UNPOOLED`, and `POSTGRES_URL_NON_POOLING`, and fall
back to the `DB_*` variables. Use the unpooled URL when running migrations.
Configure `DB_SSLMODE` when the URL does not already set it (prefer `verify-full`
with a trusted CA), and `CSRF_TRUSTED_ORIGINS` for admin origins. Set
`TRUST_PROXY_HTTPS=True` only when requests reach Django through a trusted proxy
that sanitizes `X-Forwarded-Proto`; HTTPS redirects are enabled when debug is off.
Set `SECURE_HSTS_SECONDS` after confirming HTTPS works for the domain.

Configure `EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend` and the
`EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`,
`EMAIL_USE_TLS` or `EMAIL_USE_SSL`, and `DEFAULT_FROM_EMAIL` settings for a real
mail provider. Run migrations separately from deployment using a controlled
environment with database access. Test the deployed API, static assets, email,
and concurrent billing before use; Vercel does not provision PostgreSQL or Redis.

| Variable | Description | Default |
| --- | --- | --- |
| `DEBUG` | Django debug mode | `True` |
| `SECRET_KEY` | Django cryptographic secret | development key |
| `ALLOWED_HOSTS` | Comma-separated allowed hosts | `localhost,127.0.0.1` |
| `DATABASE_URL` | PostgreSQL connection URL (also accepts `POSTGRES_URL`, `DATABASE_URL_UNPOOLED`, `POSTGRES_URL_NON_POOLING`); takes precedence over `DB_*` | empty |
| `DB_NAME` / `DB_USER` / `DB_PASSWORD` / `DB_HOST` / `DB_PORT` | PostgreSQL connection used when no URL is set | `pharmacy_db` / local user / empty / `localhost` / `5432` |
| `ACCESS_TOKEN_LIFETIME_MINUTES` | JWT access lifetime | `60` |
| `REFRESH_TOKEN_LIFETIME_DAYS` | JWT refresh lifetime | `7` |
| `CORS_ALLOWED_ORIGINS` | Allowed frontend origins | local Vite origins |
| `REDIS_URL` | Redis cache URL for throttling; empty uses local memory | empty |
| `THROTTLE_ANON_RATE` | Anonymous rate | `30/min` |
| `THROTTLE_USER_RATE` | Authenticated rate | `300/min` |
| `THROTTLE_LOGIN_RATE` | Login rate | `5/min` |
| `THROTTLE_BILLING_RATE` | Invoice-create rate | `30/min` |
| `THROTTLE_PASSWORD_RESET_RATE` | Password reset request rate | `3/hour` |
| `NUM_PROXIES` | Trusted reverse proxies in front of Django | `0` |
| `IDEMPOTENCY_IN_PROGRESS_TIMEOUT_SECONDS` | Stale idempotency reclaim window | `60` |
| `EMAIL_BACKEND` | Password reset email backend | console backend |
| `DEFAULT_FROM_EMAIL` | Reset email sender | `noreply@pharmacy.local` |
| `PASSWORD_RESET_TIMEOUT_SECONDS` | Reset token lifetime | `259200` |

## Database Migrations

```bash
python manage.py migrate
```

Important migrations:

- `accounts.0001_initial` — custom user, roles, branch assignments.
- `branches.0001_initial` — branches.
- `inventory.0001_initial` — medicines, batches, movements, negative-stock constraints.
- `audit.0001_initial` — audit log.
- `inventory.0002_stockmovement_reference_type_and_more` — new movement types, ledger consistency constraints, immutability trigger.
- `sales.0002_idempotencyrecord_and_more` — idempotency records and user-scoped invoice key uniqueness.

## Running Tests

Tests live in each app’s `tests/` package (for example, `accounts/tests/`). PostgreSQL is required, especially for row-locking and concurrency tests.

```bash
# Django runner
python manage.py test -v 2

# pytest / pytest-django
pytest
```

The suite covers:

- concurrent sales against the last units of stock
- concurrent stock adjustments that would otherwise go negative
- complete rollback when invoice item creation or audit writing fails
- idempotent replay, duplicate keys, concurrent same-key requests, and failed-request retries
- branch isolation, IDOR attempts, Super Admin cross-branch access
- login, authenticated, billing, and password-reset throttling
- audit attribution, before/after quantities, and rollback of audit/ledger rows
- stock ledger chain consistency and database immutability constraints

## API Documentation

- Swagger UI: `http://127.0.0.1:8000/api/docs/`
- ReDoc: `http://127.0.0.1:8000/api/redoc/`
- OpenAPI schema: `http://127.0.0.1:8000/api/schema/`

### Primary Endpoints

- `POST /api/auth/login/` — JWT login
- `POST /api/auth/refresh/` — refresh access token
- `POST /api/auth/logout/` — blacklist refresh token
- `POST /api/auth/password-reset/` — request reset email
- `POST /api/auth/password-reset/confirm/` — confirm reset
- `GET /api/auth/me/` — current user and branches
- `CRUD /api/users/` and `POST /api/users/{id}/assign-branches/` — user management
- `CRUD /api/branches/` — branch management
- `CRUD /api/medicines/` — medicine catalog
- `CRUD /api/inventory/batches/` and `POST /api/inventory/batches/{id}/adjust/` — batch inventory
- `GET /api/inventory/movements/` — immutable stock ledger
- `GET/POST /api/sales/` — invoices and billing
- `GET /api/audit-logs/` — branch-scoped audit trail for admins

### Example: idempotent checkout

```bash
curl -X POST http://127.0.0.1:8000/api/sales/ \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: checkout-7f3c2b9a" \
  -d '{
    "branch": 1,
    "customer_name": "Jane Doe",
    "discount_amount": "5.00",
    "items": [
      {"medicine": 1, "quantity": 2},
      {"medicine": 2, "batch": 4, "quantity": 1}
    ]
  }'
```

First request:

```http
HTTP/1.1 201 Created
Idempotency-Key: checkout-7f3c2b9a
```

```json
{
  "id": 42,
  "invoice_number": "INV-20261201-AB12CD34",
  "branch": 1,
  "subtotal": "33.00",
  "discount_amount": "5.00",
  "total_amount": "28.00",
  "items": [
    {
      "medicine": 1,
      "batch": 2,
      "quantity": 2,
      "unit_price": "12.50",
      "line_total": "25.00"
    }
  ]
}
```

Repeating the exact request:

```http
HTTP/1.1 200 OK
Idempotency-Key: checkout-7f3c2b9a
Idempotency-Replayed: true
```

The same invoice is returned and stock is not deducted again.

### Example: conflict and throttling

```http
HTTP/1.1 409 Conflict
{"detail": "This Idempotency-Key was already used with a different request payload."}
```

```http
HTTP/1.1 429 Too Many Requests
{"detail": "Request was throttled. Expected available in 60 seconds."}
```

## Engineering Decisions

- **Lock rows, not application state.** PostgreSQL row locks are the source of truth; serializer checks alone cannot prevent overselling.
- **Lock in deterministic order.** Sorting medicine/batch ids avoids deadlocks between concurrent carts.
- **Reserve idempotency keys before work starts.** This makes concurrent retries visible and prevents two checkouts from racing through validation.
- **Keep idempotency result updates in the business transaction.** Invoice, stock, ledger, audit, and completion status succeed or fail together. Failed records are persisted separately after rollback so retries are possible.
- **Enforce invariants in the database too.** Constraints and a trigger protect integrity even if a future code path bypasses services.
- **Audit explicitly, not through opaque signals.** Services know the actor, branch, reason, and before/after values, so the audit trail stays meaningful and transactional.
- **Scope every query by role.** Branch isolation lives in selectors, permissions, and service-level checks instead of relying on the frontend.
- **Use native Django/PostgreSQL features.** Redis is optional and only used for shared throttle counters.

## Known Limitations

- Audit log rows are append-only by API convention but are not protected by a database trigger; stock movements are protected at both model and database level.
- Idempotency records are not automatically purged. A periodic cleanup job can delete old `COMPLETED`/`FAILED` rows.
- Password reset emails use a console backend by default; configure a real `EMAIL_BACKEND` in production.
- The throttling tests patch the in-memory throttle rate map because DRF caches `THROTTLE_RATES` at import; production rates are still loaded from settings/environment.
