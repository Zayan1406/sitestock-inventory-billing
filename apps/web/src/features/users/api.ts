import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  paginatedUsersResponseSchema,
  publicUserSchema,
  type CreateUserInput,
  type USER_SORT_FIELDS,
  type UpdateUserInput,
  type UpdateUserStatusInput,
  type UserRole,
} from '@inventory/shared';
import { apiClient, type createApiClient } from '../../lib/api-client.js';

export type UserSortField = (typeof USER_SORT_FIELDS)[number];
export type SortOrder = 'asc' | 'desc';

export interface ListUsersParams {
  page: number;
  limit: number;
  sort: UserSortField;
  order: SortOrder;
  q?: string | undefined;
  role?: UserRole | undefined;
  isActive?: boolean | undefined;
}

type Client = ReturnType<typeof createApiClient>;

export const userKeys = {
  all: ['users'] as const,
  list: (params: ListUsersParams) => [...userKeys.all, 'list', params] as const,
  detail: (id: string) => [...userKeys.all, 'detail', id] as const,
};

export function listUsersRequest(client: Client, params: ListUsersParams) {
  return client.get('/users', paginatedUsersResponseSchema, {
    page: params.page,
    limit: params.limit,
    sort: params.sort,
    order: params.order,
    q: params.q?.trim() || undefined,
    role: params.role,
    isActive: params.isActive === undefined ? undefined : String(params.isActive),
  });
}

export function getUserByIdRequest(client: Client, id: string) {
  return client.get(`/users/${id}`, publicUserSchema);
}

export function createUserRequest(client: Client, input: CreateUserInput) {
  return client.post('/users', input, publicUserSchema);
}

export function updateUserRequest(client: Client, id: string, input: UpdateUserInput) {
  return client.patch(`/users/${id}`, input, publicUserSchema);
}

export function updateUserStatusRequest(client: Client, id: string, input: UpdateUserStatusInput) {
  return client.patch(`/users/${id}/status`, input, publicUserSchema);
}

export function useUsers(params: ListUsersParams) {
  return useQuery({
    queryKey: userKeys.list(params),
    queryFn: () => listUsersRequest(apiClient, params),
    placeholderData: (previousData) => previousData,
  });
}

export function useUserDetail(id: string | undefined) {
  return useQuery({
    queryKey: userKeys.detail(id ?? ''),
    queryFn: () => getUserByIdRequest(apiClient, id!),
    enabled: Boolean(id),
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateUserInput) => createUserRequest(apiClient, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: userKeys.all });
    },
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateUserInput }) =>
      updateUserRequest(apiClient, id, input),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: userKeys.all });
      void queryClient.invalidateQueries({ queryKey: userKeys.detail(variables.id) });
    },
  });
}

export function useUpdateUserStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateUserStatusInput }) =>
      updateUserStatusRequest(apiClient, id, input),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: userKeys.all });
      void queryClient.invalidateQueries({ queryKey: userKeys.detail(variables.id) });
    },
  });
}
