import type { Medicine, PaginatedResponse } from '../types';
import { apiClient } from './client';

export interface MedicinePayload {
  name: string;
  sku: string;
  category: string;
  manufacturer?: string;
  description?: string;
  price: string;
  is_active?: boolean;
}

export interface MedicineFilters {
  page?: number;
  search?: string;
  category?: string;
}

export const medicinesApi = {
  list: async (filters: MedicineFilters = {}): Promise<PaginatedResponse<Medicine>> => {
    const params: Record<string, string | number> = { page: filters.page ?? 1 };
    if (filters.search) params.search = filters.search;
    if (filters.category) params.category = filters.category;
    const { data } = await apiClient.get<PaginatedResponse<Medicine>>('/medicines/', { params });
    return data;
  },

  get: async (id: number): Promise<Medicine> => {
    const { data } = await apiClient.get<Medicine>(`/medicines/${id}/`);
    return data;
  },

  create: async (payload: MedicinePayload): Promise<Medicine> => {
    const { data } = await apiClient.post<Medicine>('/medicines/', payload);
    return data;
  },

  update: async (id: number, payload: Partial<MedicinePayload>): Promise<Medicine> => {
    const { data } = await apiClient.patch<Medicine>(`/medicines/${id}/`, payload);
    return data;
  },

  remove: async (id: number): Promise<void> => {
    await apiClient.delete(`/medicines/${id}/`);
  },
};
