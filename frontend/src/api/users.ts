import type { PaginatedResponse, User, UserRole } from '../types';
import { apiClient } from './client';

export interface UserPayload {
  username: string;
  email: string;
  password?: string;
  first_name?: string;
  last_name?: string;
  role: UserRole;
  is_active?: boolean;
  branch_ids?: number[];
}

export const usersApi = {
  list: async (page = 1): Promise<PaginatedResponse<User>> => {
    const { data } = await apiClient.get<PaginatedResponse<User>>('/users/', {
      params: { page },
    });
    return data;
  },

  create: async (payload: UserPayload): Promise<User> => {
    const { data } = await apiClient.post<User>('/users/', payload);
    return data;
  },

  update: async (id: number, payload: Partial<UserPayload>): Promise<User> => {
    const { data } = await apiClient.patch<User>(`/users/${id}/`, payload);
    return data;
  },

  remove: async (id: number): Promise<void> => {
    await apiClient.delete(`/users/${id}/`);
  },

  assignBranches: async (id: number, branch_ids: number[]): Promise<User> => {
    const { data } = await apiClient.post<User>(`/users/${id}/assign-branches/`, {
      branch_ids,
    });
    return data;
  },
};
