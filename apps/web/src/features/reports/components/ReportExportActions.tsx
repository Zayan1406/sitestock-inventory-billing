import { useState } from 'react';
import { PERMISSIONS, type ReportExportFormat, type ReportExportSlug } from '@inventory/shared';
import { DownloadIcon } from '../../../components/Icons.js';
import { Button, FeedbackBanner } from '../../../components/ui.js';
import { ApiClientError, type QueryParamValue } from '../../../lib/api-client.js';
import { useAuth } from '../../auth/AuthProvider.js';
import { downloadReportExport } from '../api.js';

export function ReportExportActions({
  slug,
  filters,
}: {
  slug: ReportExportSlug;
  filters: Record<string, QueryParamValue>;
}) {
  const { hasPermission } = useAuth();
  const canExport = hasPermission(PERMISSIONS.REPORTS_EXPORT);
  const [exportingFormat, setExportingFormat] = useState<ReportExportFormat | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(
    null,
  );

  if (!canExport) {
    return null;
  }

  async function handleExport(format: ReportExportFormat) {
    if (exportingFormat !== null) return;
    setFeedback(null);
    setExportingFormat(format);
    try {
      const filename = await downloadReportExport(slug, format, filters);
      setFeedback({ tone: 'success', message: `Downloaded ${filename}.` });
    } catch (error) {
      const message =
        error instanceof ApiClientError
          ? error.message
          : 'Failed to export report. Please try again.';
      setFeedback({ tone: 'error', message });
    } finally {
      setExportingFormat(null);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={exportingFormat !== null}
          onClick={() => void handleExport('csv')}
        >
          <DownloadIcon className="h-3.5 w-3.5" />
          <span>{exportingFormat === 'csv' ? 'Exporting CSV…' : 'Download CSV'}</span>
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={exportingFormat !== null}
          onClick={() => void handleExport('xlsx')}
        >
          <DownloadIcon className="h-3.5 w-3.5" />
          <span>{exportingFormat === 'xlsx' ? 'Exporting Excel…' : 'Download Excel'}</span>
        </Button>
      </div>
      {feedback ? (
        <FeedbackBanner
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      ) : null}
    </div>
  );
}
