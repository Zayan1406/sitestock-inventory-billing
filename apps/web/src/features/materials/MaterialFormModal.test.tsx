import { describe, expect, it, vi, afterEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CategoryDto } from '@inventory/shared';
import { MaterialFormModal } from './MaterialFormModal.js';
import { jsonResponse, renderWithProviders } from '../../test/render.js';

const categories: CategoryDto[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Cement & Binders',
    isActive: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MaterialFormModal', () => {
  it('validates required fields and negative reorder level, then submits cleanly and prevents duplicate posts', async () => {
    let resolvePost!: (value: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolvePost = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const onSuccess = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();

    renderWithProviders(
      <MaterialFormModal
        open
        categories={categories}
        categoriesLoading={false}
        onClose={onClose}
        onSuccess={onSuccess}
      />,
    );

    // Submit empty form
    await user.click(screen.getByRole('button', { name: 'Create Material' }));
    expect(await screen.findByText('Material code is required')).toBeInTheDocument();
    expect(screen.getByText('Material name is required')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    // Fill invalid negative reorder level
    await user.type(screen.getByLabelText(/Material Code/i), 'CEM-53');
    await user.type(screen.getByLabelText(/Material Name/i), 'OPC 53 Cement');
    await user.type(screen.getByLabelText(/Reorder Level/i), '-10');
    await user.click(screen.getByRole('button', { name: 'Create Material' }));
    expect(await screen.findByText(/Must be a non-negative decimal/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    // Fix reorder level and submit
    const reorderInput = screen.getByLabelText(/Reorder Level/i);
    await user.clear(reorderInput);
    await user.type(reorderInput, '25.5');
    await user.click(screen.getByRole('button', { name: 'Create Material' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    // Button is disabled while pending to prevent duplicate submission
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();

    resolvePost(
      jsonResponse(
        {
          id: '22222222-2222-4222-8222-222222222222',
          materialCode: 'CEM-53',
          name: 'OPC 53 Cement',
          categoryId: categories[0]!.id,
          unit: 'bag',
          reorderLevel: '25.5000',
          isActive: true,
          createdAt: '2026-12-22T00:00:00.000Z',
          updatedAt: '2026-12-22T00:00:00.000Z',
        },
        201,
      ),
    );

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(expect.stringContaining('CEM-53'));
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});
