export type UserRole = 'SUPER_ADMIN' | 'BRANCH_ADMIN' | 'STAFF';

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface Branch {
  id: number;
  name: string;
  code: string;
  address: string;
  phone: string;
  email: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface User {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  role: UserRole;
  is_active: boolean;
  branches: Branch[];
  branch_ids: number[];
  date_joined: string;
}

export interface LoginResponse {
  access: string;
  refresh: string;
  user: User;
}

export interface Medicine {
  id: number;
  name: string;
  sku: string;
  category: string;
  manufacturer: string;
  description: string;
  price: string;
  is_active: boolean;
  total_quantity: number;
  nearest_expiry_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface MedicineBatch {
  id: number;
  medicine: number;
  medicine_name: string;
  medicine_sku: string;
  branch: number;
  branch_name: string;
  branch_code: string;
  batch_number: string;
  expiry_date: string;
  price: string | null;
  effective_price: string;
  quantity: number;
  is_expired: boolean;
  created_at: string;
  updated_at: string;
}

export type MovementType =
  | 'RESTOCK'
  | 'PURCHASE'
  | 'ADJUSTMENT_IN'
  | 'ADJUSTMENT_OUT'
  | 'SALE'
  | 'RETURN'
  | 'DAMAGED'
  | 'EXPIRED';

export type AdjustmentMovementType =
  | 'RESTOCK'
  | 'ADJUSTMENT_IN'
  | 'ADJUSTMENT_OUT'
  | 'RETURN';

export interface StockMovement {
  id: number;
  branch: number;
  branch_code: string;
  medicine: number;
  medicine_name: string;
  batch: number;
  batch_number: string;
  movement_type: MovementType;
  quantity_change: number;
  previous_quantity: number;
  new_quantity: number;
  reason: string;
  reference_id: string;
  performed_by: number;
  performed_by_username: string;
  created_at: string;
}

export interface SaleItem {
  id: number;
  medicine: number;
  medicine_name: string;
  batch: number;
  batch_number: string;
  quantity: number;
  unit_price: string;
  line_total: string;
}

export interface SaleInvoice {
  id: number;
  invoice_number: string;
  branch: number;
  branch_code: string;
  branch_name: string;
  sold_by: number;
  sold_by_username: string;
  customer_name: string;
  customer_phone: string;
  subtotal: string;
  discount_amount: string;
  total_amount: string;
  idempotency_key: string | null;
  items: SaleItem[];
  created_at: string;
}

export interface CreateSalePayload {
  branch: number;
  customer_name?: string;
  customer_phone?: string;
  discount_amount?: string;
  idempotency_key?: string;
  items: Array<{
    medicine: number;
    batch?: number | null;
    quantity: number;
  }>;
}
