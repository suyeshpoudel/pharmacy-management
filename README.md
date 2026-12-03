# PharmacyOS — Mini Pharmacy Management System

A full-stack mini pharmacy management system for multi-branch pharmacies. The project contains a Django REST API with PostgreSQL and a React dashboard for managing branches, medicines, batch inventory, sales, invoices, and users.

## Project Structure

```
pharmacy-management/
├── backend/          Django + DRF + PostgreSQL REST API
│   ├── accounts/     Authentication, users, roles, permissions
│   ├── branches/     Pharmacy branch management
│   ├── inventory/    Medicine catalog, batches, immutable stock ledger
│   ├── sales/        Invoices, idempotent billing, transaction-safe stock deduction
│   ├── audit/        Append-only audit trail and read-only audit API
│   └── config/       Django project configuration
├── frontend/         React + TypeScript + Vite dashboard
└── docs/             Local assessment documents (ignored by Git)
```

## Features

- **Role-based access control** for `SUPER_ADMIN`, `BRANCH_ADMIN`, and `STAFF`.
- **Branch management** with branch-scoped data isolation.
- **Medicine catalog** with categories, pricing, and stock summaries.
- **Batch inventory** with expiry tracking, low-stock visibility, stock adjustments, and a full movement audit ledger.
- **Point-of-sale billing** with cart management, server-side totals, stock validation, and printable invoices.
- **User management** with role and branch assignment.
- **JWT authentication** with access token refresh, logout blacklisting, and password reset.
- **Transaction-safe sales** using PostgreSQL row locking, database constraints, and `Idempotency-Key` request headers.
- **Immutable stock movement ledger** covering purchases, sales, returns, adjustments, damaged, and expired stock.
- **Audit trail** with actor, branch, before/after values, reason, and timestamps.
- **Redis-backed rate limiting** for login, anonymous, authenticated, billing, and password-reset traffic.
- **Interactive API documentation** through Swagger UI and ReDoc.

## Backend

See [`backend/README.md`](backend/README.md) for complete setup, environment variables, migrations, tests, and API documentation.

Quick start:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
createdb pharmacy_db
python manage.py migrate
python manage.py seed_demo_data
python manage.py runserver
```

The API runs at `http://127.0.0.1:8000`. Swagger UI is available at `http://127.0.0.1:8000/api/docs/`.

`seed_demo_data` creates demo branches, users, medicines, batches, stock adjustments, and sales. Sign in with `admin` / `Pharmacy@12345` (see [`backend/README.md`](backend/README.md) for the other demo users and options). To start without demo data, run `python manage.py createsuperuser` instead.

## Frontend

See [`frontend/README.md`](frontend/README.md) for the frontend architecture and details.

Quick start:

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

The dashboard runs at `http://127.0.0.1:5173` and expects the backend at `http://127.0.0.1:8000/api`.

## Continuous integration

GitHub Actions runs frontend build, lint and unit tests, plus Django checks, migration checks and the backend test suite against an isolated PostgreSQL service on pushes and pull requests.

## Demo Roles

| Role | Demo user | Access |
| --- | --- | --- |
| Super Admin | `admin` | All branches, branches management, users, inventory, and sales |
| Branch Admin | `main_admin`, `lakeside_admin` | Assigned branches, inventory, medicines, staff users, and branch sales |
| Staff | `staff` | Assigned branches, medicine and inventory visibility, and sales |

Frontend role checks shape the interface, but the Django REST API enforces the actual security boundary.
