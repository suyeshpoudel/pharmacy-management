import type { CreateSalePayload, PaginatedResponse, SaleInvoice } from '../types';
import { apiClient } from './client';

export interface SalesFilters {
  page?: number;
  branch?: number | '';
}

export const salesApi = {
  list: async (filters: SalesFilters = {}): Promise<PaginatedResponse<SaleInvoice>> => {
    const params: Record<string, string | number> = { page: filters.page ?? 1 };
    if (filters.branch) params.branch = filters.branch;
    const { data } = await apiClient.get<PaginatedResponse<SaleInvoice>>('/sales/', { params });
    return data;
  },

  get: async (id: number): Promise<SaleInvoice> => {
    const { data } = await apiClient.get<SaleInvoice>(`/sales/${id}/`);
    return data;
  },

  create: async (payload: CreateSalePayload): Promise<SaleInvoice> => {
    const { data } = await apiClient.post<SaleInvoice>('/sales/', payload);
    return data;
  },
};
