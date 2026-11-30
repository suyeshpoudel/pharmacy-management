import { Route, Routes } from 'react-router-dom';
import { AppLayout } from '../components/layout/AppLayout';
import { LoginPage } from '../features/auth/LoginPage';
import { RequireAuth, RequireRole } from '../features/auth/ProtectedRoute';
import { BranchesPage } from '../features/branches/BranchesPage';
import { OverviewPage } from '../features/dashboard/OverviewPage';
import { InventoryPage } from '../features/inventory/InventoryPage';
import { InvoiceDetailPage } from '../features/invoices/InvoiceDetailPage';
import { InvoicesPage } from '../features/invoices/InvoicesPage';
import { MedicinesPage } from '../features/medicines/MedicinesPage';
import { NotFoundPage } from '../features/NotFoundPage';
import { SalesPage } from '../features/sales/SalesPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { UsersPage } from '../features/users/UsersPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route index element={<OverviewPage />} />
          <Route path="medicines" element={<MedicinesPage />} />
          <Route path="inventory" element={<InventoryPage />} />
          <Route path="sales" element={<SalesPage />} />
          <Route path="invoices" element={<InvoicesPage />} />
          <Route path="invoices/:id" element={<InvoiceDetailPage />} />
          <Route path="settings" element={<SettingsPage />} />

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
  );
}
