# PharmacyOS Frontend

A clean, role-aware pharmacy management dashboard built with React, TypeScript, Vite, Tailwind CSS, TanStack Query, and Axios. It consumes the Django REST API in [`../backend`](../backend).

## Tech Stack

- React 19 + TypeScript
- Vite
- Tailwind CSS v4
- React Router
- TanStack Query
- Axios
- React Hook Form + Zod
- Lucide React icons
- Recharts

## Getting Started

```bash
npm install
cp .env.example .env
npm run dev
```

Open `http://127.0.0.1:5173`.

### Environment

| Variable | Description | Default |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Base URL of the Django REST API | `http://127.0.0.1:8000/api` |

The Vite dev server also proxies `/api` requests to `http://127.0.0.1:8000` when a relative base URL is used.

## Scripts

```bash
npm run dev      # Start the Vite dev server
npm run build    # Type-check and build for production
npm test         # Run unit tests (Node.js 22.6 or newer)
npm run lint     # Run oxlint
npm run preview  # Preview the production build
```

## Architecture

```
src/
├── api/          Axios client and typed API service modules
├── components/
│   ├── layout/   App shell, sidebar, topbar, logo
│   └── ui/       Reusable buttons, inputs, tables, modals, toasts
├── features/
│   ├── auth/     Login, auth context, protected routes
│   ├── dashboard/
│   ├── branches/
│   ├── medicines/
│   ├── inventory/
│   ├── sales/
│   ├── invoices/
│   ├── users/
│   └── settings/
├── hooks/        Shared query and debounce hooks
├── lib/          Formatting, permissions, query client helpers
├── routes/       Application routes with role guards
└── types/        Shared API types
```

## Authentication & Roles

- JWT access and refresh tokens are stored in local storage.
- Axios automatically attaches the access token and refreshes it on a `401` response.
- Expired sessions redirect to the login page.
- Navigation and actions adapt to `SUPER_ADMIN`, `BRANCH_ADMIN`, and `STAFF`.
- Frontend role checks are for UX only; the backend enforces all permissions.

## API Integration Notes

- All data is loaded from real backend endpoints — no mock data is used.
- Paginated endpoints are walked page by page for aggregate views such as the dashboard.
- Stock quantities and invoice totals are always validated by the backend during checkout.
- The backend does not expose a self-service password change endpoint; this limitation is documented on the Settings page.
