import type {
  AdjustmentMovementType,
  MedicineBatch,
  MovementType,
  PaginatedResponse,
  StockMovement,
} from '../types';
import { apiClient } from './client';

export interface BatchFilters {
  page?: number;
  branch?: number | '';
  medicine?: number | '';
  exclude_expired?: boolean;
}

export interface CreateBatchPayload {
  medicine: number;
  branch: number;
  batch_number: string;
  expiry_date: string;
  price?: string | null;
  quantity: number;
}

export interface AdjustStockPayload {
  movement_type: AdjustmentMovementType;
  quantity: number;
  reason?: string;
}

export interface UpdateBatchPayload {
  batch_number?: string;
  expiry_date?: string;
  price?: string | null;
}

export interface MovementFilters {
  page?: number;
  branch?: number | '';
  medicine?: number | '';
  batch?: number | '';
  movement_type?: MovementType | '';
}

export const inventoryApi = {
  listBatches: async (filters: BatchFilters = {}): Promise<PaginatedResponse<MedicineBatch>> => {
    const params: Record<string, string | number | boolean> = { page: filters.page ?? 1 };
    if (filters.branch) params.branch = filters.branch;
    if (filters.medicine) params.medicine = filters.medicine;
    if (filters.exclude_expired) params.exclude_expired = 'true';
    const { data } = await apiClient.get<PaginatedResponse<MedicineBatch>>('/inventory/batches/', {
      params,
    });
    return data;
  },

  createBatch: async (payload: CreateBatchPayload): Promise<MedicineBatch> => {
    const { data } = await apiClient.post<MedicineBatch>('/inventory/batches/', payload);
    return data;
  },

  updateBatch: async (id: number, payload: UpdateBatchPayload): Promise<MedicineBatch> => {
    const { data } = await apiClient.patch<MedicineBatch>(`/inventory/batches/${id}/`, payload);
    return data;
  },

  removeBatch: async (id: number): Promise<void> => {
    await apiClient.delete(`/inventory/batches/${id}/`);
  },

  adjustStock: async (batchId: number, payload: AdjustStockPayload): Promise<MedicineBatch> => {
    const { data } = await apiClient.post<MedicineBatch>(
      `/inventory/batches/${batchId}/adjust/`,
      payload
    );
    return data;
  },

  listMovements: async (filters: MovementFilters = {}): Promise<PaginatedResponse<StockMovement>> => {
    const params: Record<string, string | number> = { page: filters.page ?? 1 };
    if (filters.branch) params.branch = filters.branch;
    if (filters.medicine) params.medicine = filters.medicine;
    if (filters.batch) params.batch = filters.batch;
    if (filters.movement_type) params.movement_type = filters.movement_type;
    const { data } = await apiClient.get<PaginatedResponse<StockMovement>>(
      '/inventory/movements/',
      { params }
    );
    return data;
  },
};
