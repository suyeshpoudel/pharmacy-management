# Mini Pharmacy Management Backend

A multi-branch pharmacy management REST API built with Python, Django, Django REST Framework (DRF), and PostgreSQL. It provides role-based access control (Super Admin, Branch Admin, Staff), branch-isolated medicine batch inventory with stock movement auditing, and transaction-safe billing and sales with PostgreSQL row-level locking and idempotency support.

The React frontend lives in [`../frontend`](../frontend) and consumes this API. Both projects are part of the same repository.

## Technologies Used

- **Python** 3.14
- **Django** 5.2 LTS
- **Django REST Framework (DRF)** 3.18
- **SimpleJWT** (`djangorestframework-simplejwt`) for JWT authentication & token blacklisting
- **PostgreSQL** (`psycopg` 3) with `SELECT ... FOR UPDATE`, `CheckConstraint`, and `UniqueConstraint`
- **drf-spectacular** for OpenAPI 3.0 schema, Swagger UI, and ReDoc

## Key Features

- **User Authentication & RBAC (`accounts`)**:
  - JWT login, refresh, logout (token blacklisting), and current-user profile (`/api/auth/me/`).
  - Three roles: `SUPER_ADMIN`, `BRANCH_ADMIN`, and `STAFF`.
  - Branch assignment and strict role/branch enforcement.
- **Pharmacy Branch Management (`branches`)**:
  - Create and manage multiple pharmacy branches (`SUPER_ADMIN` only).
  - Branch-level data isolation so `BRANCH_ADMIN` and `STAFF` only access their assigned branches.
- **Medicine & Batch Inventory Management (`inventory`)**:
  - Medicine catalog CRUD (`name`, `sku`, `category`, `price`, etc.).
  - Branch-specific `MedicineBatch` tracking (`batch_number`, `expiry_date`, `quantity`, optional batch `price`).
  - Immutable `StockMovement` audit ledger (`RESTOCK`, `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`, `SALE`, `RETURN`).
  - Database `CheckConstraint` and service-level validation preventing negative stock.
- **Billing, Sales & Transaction Integrity (`sales`)**:
  - Multi-item `SaleInvoice` creation with server-side `subtotal` and `total_amount` calculation.
  - Automatic FEFO (First-Expired, First-Out) or explicit batch stock deduction.
  - Wrapped in `transaction.atomic()` with deterministic `select_for_update()` locking to handle simultaneous sales safely and roll back cleanly on failure.
  - Optional `idempotency_key` (unique per branch) to prevent duplicate stock deductions on retries.

## Installation and Setup

1. **Clone the repository** and navigate to the backend directory:
   ```bash
   cd pharmacy-management/backend
   ```

2. **Create and activate a virtual environment**:
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   ```

3. **Install dependencies**:
   ```bash
   pip install -r requirements.txt
   ```

4. **Create the PostgreSQL database**:
   ```bash
   createdb pharmacy_db
   ```

## Environment Variables & Database Configuration

Copy `.env.example` to `.env` and update values for your local PostgreSQL setup:

```bash
cp .env.example .env
```

| Variable | Description | Default |
| --- | --- | --- |
| `DEBUG` | Enable Django debug mode | `True` |
| `SECRET_KEY` | Django cryptographic secret key | `change-me-...` |
| `ALLOWED_HOSTS` | Comma-separated allowed hosts | `localhost,127.0.0.1` |
| `DB_NAME` | PostgreSQL database name | `pharmacy_db` |
| `DB_USER` | PostgreSQL username | `suyeshpoudel` |
| `DB_PASSWORD` | PostgreSQL password | *(empty)* |
| `DB_HOST` | PostgreSQL host | `localhost` |
| `DB_PORT` | PostgreSQL port | `5432` |
| `ACCESS_TOKEN_LIFETIME_MINUTES` | JWT access token lifetime | `60` |
| `REFRESH_TOKEN_LIFETIME_DAYS` | JWT refresh token lifetime | `7` |
| `CORS_ALLOWED_ORIGINS` | Comma-separated frontend origins allowed by CORS | `http://localhost:5173,http://127.0.0.1:5173` |

## Database Migration Instructions

Apply all migrations to PostgreSQL:

```bash
python manage.py migrate
```

Optionally create a Super Admin user:

```bash
python manage.py createsuperuser
```

## Running the Application

Start the development server:

```bash
python manage.py runserver
```

## Running Automated Tests

Run the full test suite (runs against PostgreSQL, including concurrent transaction tests):

```bash
python manage.py test -v 2
```

## API Documentation Access

Once the server is running, open:

- **Swagger UI**: `http://127.0.0.1:8000/api/docs/`
- **ReDoc**: `http://127.0.0.1:8000/api/redoc/`
- **OpenAPI Schema (YAML/JSON)**: `http://127.0.0.1:8000/api/schema/`

### Primary Endpoints

- `POST /api/auth/login/` — Obtain JWT access & refresh tokens
- `POST /api/auth/refresh/` — Refresh access token
- `POST /api/auth/logout/` — Blacklist refresh token
- `GET /api/auth/me/` — Current user profile & assigned branches
- `CRUD /api/users/` & `POST /api/users/{id}/assign-branches/` — User & branch assignment management
- `CRUD /api/branches/` — Pharmacy branch management
- `CRUD /api/medicines/` — Medicine catalog management
- `CRUD /api/inventory/batches/` & `POST /api/inventory/batches/{id}/adjust/` — Branch batch inventory & stock adjustments
- `GET /api/inventory/movements/` — Stock movement audit history
- `GET/POST /api/sales/` — Create & view sales invoices
