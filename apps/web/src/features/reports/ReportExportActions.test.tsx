import { describe, expect, it, vi, afterEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { buildMockAuthSession, jsonResponse, renderWithProviders } from '../../test/render.js';
import { downloadReportExport } from './api.js';
import { ReportExportActions } from './components/ReportExportActions.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Report CSV & Excel export helpers and UI', () => {
  it('builds export URL with active filters and extracts filename from Content-Disposition', async () => {
    const requestedUrls: string[] = [];
    const triggered: Array<{ size: number; filename: string }> = [];

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      requestedUrls.push(typeof input === 'string' ? input : input.toString());
      return new Response('CSV-BODY', {
        status: 200,
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': 'attachment; filename="stock-movements-2026-12-22.csv"',
        },
      });
    });

    const filename = await downloadReportExport(
      'stock-movements',
      'csv',
      { activityType: 'TRANSFER', q: 'cement', empty: undefined },
      {
        baseUrl: '/api/v1',
        fetchImpl: mockFetch as typeof fetch,
        triggerDownload: (blob, name) => triggered.push({ size: blob.size, filename: name }),
      },
    );

    expect(filename).toBe('stock-movements-2026-12-22.csv');
    expect(requestedUrls[0]).toContain('/api/v1/reports/stock-movements/export?');
    expect(requestedUrls[0]).toContain('activityType=TRANSFER');
    expect(requestedUrls[0]).toContain('q=cement');
    expect(requestedUrls[0]).toContain('format=csv');
    expect(triggered).toEqual([{ size: 8, filename: 'stock-movements-2026-12-22.csv' }]);
  });

  it('shows disabled loading state during export, success feedback, and error feedback', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:mock-url'),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    let resolveFirst!: (res: Response) => void;
    const firstPromise = new Promise<Response>((resolve) => {
      resolveFirst = resolve;
    });

    let exportCallCount = 0;
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/auth/me')) {
        return jsonResponse(buildMockAuthSession('ADMIN'));
      }
      exportCallCount += 1;
      if (exportCallCount === 1) {
        return firstPromise;
      }
      return new Response(
        JSON.stringify({ error: { code: 'INVALID_DATE_RANGE', message: 'Bad range' } }),
        {
          status: 400,
          headers: { 'content-type': 'application/json' },
        },
      );
    });
    vi.stubGlobal('fetch', mockFetch);

    renderWithProviders(<ReportExportActions slug="stock-summary" filters={{ unit: 'bag' }} />, {
      withAuth: true,
    });

    const csvBtn = await screen.findByRole('button', { name: 'Download CSV' });
    const xlsxBtn = screen.getByRole('button', { name: 'Download Excel' });

    await user.click(csvBtn);
    expect(screen.getByRole('button', { name: 'Exporting CSV…' })).toBeDisabled();
    expect(xlsxBtn).toBeDisabled();

    resolveFirst(
      new Response('data', {
        status: 200,
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': 'attachment; filename="stock-summary-2026-12-22.csv"',
        },
      }),
    );

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Downloaded stock-summary-2026-12-22.csv.',
    );

    await user.click(xlsxBtn);
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Bad range');
    });
    expect(screen.getByRole('button', { name: 'Download CSV' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Download Excel' })).toBeEnabled();
  });
});
