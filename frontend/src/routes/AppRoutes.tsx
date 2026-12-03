import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AppLayout } from '../components/layout/AppLayout';
import { PageLoader } from '../components/ui/States';
import { LoginPage } from '../features/auth/LoginPage';
import { LandingPage } from '../features/landing/LandingPage';
import { RequireAuth, RequireRole } from '../features/auth/ProtectedRoute';
import { NotFoundPage } from '../features/NotFoundPage';

const OverviewPage = lazy(() =>
  import('../features/dashboard/OverviewPage').then((module) => ({ default: module.OverviewPage }))
);
const BranchesPage = lazy(() =>
  import('../features/branches/BranchesPage').then((module) => ({ default: module.BranchesPage }))
);
const MedicinesPage = lazy(() =>
  import('../features/medicines/MedicinesPage').then((module) => ({ default: module.MedicinesPage }))
);
const InventoryPage = lazy(() =>
  import('../features/inventory/InventoryPage').then((module) => ({ default: module.InventoryPage }))
);
const SalesPage = lazy(() =>
  import('../features/sales/SalesPage').then((module) => ({ default: module.SalesPage }))
);
const InvoicesPage = lazy(() =>
  import('../features/invoices/InvoicesPage').then((module) => ({ default: module.InvoicesPage }))
);
const InvoiceDetailPage = lazy(() =>
  import('../features/invoices/InvoiceDetailPage').then((module) => ({ default: module.InvoiceDetailPage }))
);
const UsersPage = lazy(() =>
  import('../features/users/UsersPage').then((module) => ({ default: module.UsersPage }))
);
const ProfilePage = lazy(() =>
  import('../features/profile/ProfilePage').then((module) => ({ default: module.ProfilePage }))
);
const SettingsPage = lazy(() =>
  import('../features/settings/SettingsPage').then((module) => ({ default: module.SettingsPage }))
);

function RouteFallback() {
  return (
    <div className="px-4 py-10">
      <PageLoader />
    </div>
  );
}

export function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />

        <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route path="overview" element={<OverviewPage />} />
            <Route path="medicines" element={<MedicinesPage />} />
            <Route path="inventory" element={<InventoryPage />} />
            <Route path="sales" element={<SalesPage />} />
            <Route path="invoices" element={<InvoicesPage />} />
            <Route path="invoices/:id" element={<InvoiceDetailPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="profile" element={<ProfilePage />} />

            <Route element={<RequireRole roles={['SUPER_ADMIN']} />}>
              <Route path="branches" element={<BranchesPage />} />
            </Route>

            <Route element={<RequireRole roles={['SUPER_ADMIN', 'BRANCH_ADMIN']} />}>
              <Route path="users" element={<UsersPage />} />
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}
