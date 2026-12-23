import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  categorySchema,
  paginatedCategoriesResponseSchema,
  type CATEGORY_SORT_FIELDS,
  type CategoryDto,
  type CreateCategoryInput,
  type UpdateCategoryInput,
} from '@inventory/shared';
import { apiClient, type createApiClient } from '../../lib/api-client.js';
import { dashboardKeys } from '../dashboard/api.js';

export type CategorySortField = (typeof CATEGORY_SORT_FIELDS)[number];
export type SortOrder = 'asc' | 'desc';

export interface ListCategoriesParams {
  page: number;
  limit: number;
  sort: CategorySortField;
  order: SortOrder;
  q?: string | undefined;
  isActive?: boolean | undefined;
}

type Client = ReturnType<typeof createApiClient>;

export const categoryKeys = {
  all: ['categories'] as const,
  list: (params: ListCategoriesParams) => [...categoryKeys.all, 'list', params] as const,
  options: () => [...categoryKeys.all, 'options'] as const,
};

export function listCategoriesRequest(client: Client, params: ListCategoriesParams) {
  return client.get('/categories', paginatedCategoriesResponseSchema, {
    page: params.page,
    limit: params.limit,
    sort: params.sort,
    order: params.order,
    q: params.q?.trim() || undefined,
    isActive: params.isActive,
  });
}

export async function fetchAllCategoriesRequest(client: Client): Promise<CategoryDto[]> {
  const firstPage = await listCategoriesRequest(client, {
    page: 1,
    limit: 100,
    sort: 'name',
    order: 'asc',
  });

  if (firstPage.meta.totalPages <= 1) {
    return firstPage.data;
  }

  const all: CategoryDto[] = [...firstPage.data];
  for (let page = 2; page <= firstPage.meta.totalPages; page += 1) {
    const nextPage = await listCategoriesRequest(client, {
      page,
      limit: 100,
      sort: 'name',
      order: 'asc',
    });
    all.push(...nextPage.data);
  }
  return all;
}

export function createCategoryRequest(client: Client, input: CreateCategoryInput) {
  return client.post('/categories', input, categorySchema);
}

export function updateCategoryRequest(client: Client, id: string, input: UpdateCategoryInput) {
  return client.patch(`/categories/${id}`, input, categorySchema);
}

export function deleteCategoryRequest(client: Client, id: string) {
  return client.delete(`/categories/${id}`);
}

export function useCategories(params: ListCategoriesParams) {
  return useQuery({
    queryKey: categoryKeys.list(params),
    queryFn: () => listCategoriesRequest(apiClient, params),
    placeholderData: (previousData) => previousData,
  });
}

export function useAllCategories() {
  return useQuery({
    queryKey: categoryKeys.options(),
    queryFn: () => fetchAllCategoriesRequest(apiClient),
    staleTime: 30_000,
  });
}

export function useCreateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCategoryInput) => createCategoryRequest(apiClient, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: categoryKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}

export function useUpdateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateCategoryInput }) =>
      updateCategoryRequest(apiClient, id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: categoryKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
    },
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteCategoryRequest(apiClient, id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: categoryKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}
