import type { Branch, PaginatedResponse } from '../types';
import { apiClient } from './client';

export interface BranchPayload {
  name: string;
  code: string;
  address: string;
  phone?: string;
  email?: string;
  is_active?: boolean;
}

export const branchesApi = {
  list: async (page = 1): Promise<PaginatedResponse<Branch>> => {
    const { data } = await apiClient.get<PaginatedResponse<Branch>>('/branches/', {
      params: { page },
    });
    return data;
  },

  get: async (id: number): Promise<Branch> => {
    const { data } = await apiClient.get<Branch>(`/branches/${id}/`);
    return data;
  },

  create: async (payload: BranchPayload): Promise<Branch> => {
    const { data } = await apiClient.post<Branch>('/branches/', payload);
    return data;
  },

  update: async (id: number, payload: Partial<BranchPayload>): Promise<Branch> => {
    const { data } = await apiClient.patch<Branch>(`/branches/${id}/`, payload);
    return data;
  },

  remove: async (id: number): Promise<void> => {
    await apiClient.delete(`/branches/${id}/`);
  },
};
