import { apiFetch, ApiError } from './api';
import type {
  BulkApproveResult,
  BulkDeleteInboxResult,
  CopilotPrepareHorizon,
  CopilotStatus,
  InboxPurgeScope,
  PrepareWeekJobStatus,
  PrepareWeekResult,
  PublicationInboxData,
  SohoSummary,
} from '@/types/publication-inbox';

const PREPARE_WEEK_POLL_INTERVAL_MS = 4000;
const PREPARE_WEEK_POLL_MAX_ATTEMPTS = 180;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getPublicationInbox(productId?: string): Promise<PublicationInboxData> {
  const query = productId ? `?productId=${encodeURIComponent(productId)}` : '';
  return apiFetch<PublicationInboxData>(`/publication-inbox${query}`);
}

export function getCopilotStatus(productId?: string): Promise<CopilotStatus> {
  const query = productId ? `?productId=${encodeURIComponent(productId)}` : '';
  return apiFetch<CopilotStatus>(`/publication-inbox/copilot-status${query}`);
}

export function getSohoSummary(productId?: string): Promise<SohoSummary> {
  const query = productId ? `?productId=${encodeURIComponent(productId)}` : '';
  return apiFetch<SohoSummary>(`/dashboard/soho-summary${query}`);
}

export function regenerateInboxContent(
  contentId: string,
  options?: { feedback?: string; visualFormat?: string },
): Promise<{ contentId: string; title: string; regenerated: true }> {
  return apiFetch(`/publication-inbox/regenerate/${contentId}`, {
    method: 'POST',
    body: JSON.stringify(options ?? {}),
  });
}

export function pivotInboxContentAngle(
  contentId: string,
  angleType: import('@/types/publication-inbox').InboxPivotAngle,
): Promise<{ contentId: string; title: string; regenerated: true; angleType: string }> {
  return apiFetch(`/publication-inbox/pivot-angle/${contentId}`, {
    method: 'POST',
    body: JSON.stringify({ angleType }),
  });
}

export function dismissInboxContent(contentId: string): Promise<{ contentId: string; dismissed: true }> {
  return apiFetch(`/publication-inbox/dismiss/${contentId}`, { method: 'POST' });
}

export function deleteInboxContent(contentId: string): Promise<{ contentId: string; deleted: true }> {
  return apiFetch(`/publication-inbox/delete/${contentId}`, { method: 'POST' });
}

export function bulkDeleteInboxContents(contentIds: string[]): Promise<BulkDeleteInboxResult> {
  return apiFetch<BulkDeleteInboxResult>('/publication-inbox/bulk-delete', {
    method: 'POST',
    body: JSON.stringify({ contentIds }),
  });
}

export function purgeInboxContents(
  scope: InboxPurgeScope,
  productId?: string,
): Promise<BulkDeleteInboxResult> {
  return apiFetch<BulkDeleteInboxResult>('/publication-inbox/purge', {
    method: 'POST',
    body: JSON.stringify(productId ? { scope, productId } : { scope }),
  });
}

export function requestInboxChanges(
  contentId: string,
  versionId: string,
  feedback: string,
): Promise<{ contentId: string; title: string; regenerated: true }> {
  return apiFetch(`/publication-inbox/request-changes/${contentId}`, {
    method: 'POST',
    body: JSON.stringify({ versionId, feedback }),
  });
}

export function getPrepareWeekJob(jobId: string): Promise<PrepareWeekJobStatus> {
  return apiFetch<PrepareWeekJobStatus>(`/publication-inbox/prepare-week/jobs/${jobId}`);
}

export async function prepareWeek(
  productId?: string,
  horizon: CopilotPrepareHorizon = 'week',
): Promise<PrepareWeekResult> {
  const started = await apiFetch<{ jobId: string; status: 'processing' }>(
    '/publication-inbox/prepare-week',
    {
      method: 'POST',
      body: JSON.stringify(
        productId ? { productId, horizon } : { horizon },
      ),
    },
  );

  const horizonLabel = horizon === 'day' ? 'día' : 'semana';

  let transientFailures = 0;
  for (let attempt = 0; attempt < PREPARE_WEEK_POLL_MAX_ATTEMPTS; attempt += 1) {
    if (attempt > 0) {
      await sleep(PREPARE_WEEK_POLL_INTERVAL_MS);
    }

    try {
      const status = await getPrepareWeekJob(started.jobId);
      transientFailures = 0;
      if (status.status === 'completed' && status.result) {
        return status.result;
      }
      if (status.status === 'failed') {
        throw new ApiError(status.error ?? `No se pudo preparar tu ${horizonLabel}`, 500);
      }
    } catch (err) {
      // Tolerate up to 3 transient polling errors (e.g. temporary 404 or network blip while job completes)
      if (err instanceof ApiError && err.status === 404 && attempt > 0 && transientFailures < 3) {
        transientFailures += 1;
        continue;
      }
      throw err;
    }
  }

  throw new ApiError(
    `El copiloto sigue preparando tu ${horizonLabel}. Revisa la bandeja en unos minutos.`,
    504,
  );
}

export function bulkApproveInbox(contentIds: string[]): Promise<BulkApproveResult> {
  return apiFetch<BulkApproveResult>('/publication-inbox/bulk-approve', {
    method: 'POST',
    body: JSON.stringify({ contentIds }),
  });
}

export function markNotificationRead(id: string): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(`/publication-inbox/notifications/${id}/read`, {
    method: 'PATCH',
  });
}

export function markAllNotificationsRead(): Promise<{ marked: number }> {
  return apiFetch<{ marked: number }>('/publication-inbox/notifications/read-all', {
    method: 'PATCH',
  });
}

export function publishInboxContentWithN8n(contentId: string): Promise<{
  contentId: string;
  dispatched: boolean;
  webhookUrl: string | null;
  reason?: string;
}> {
  return apiFetch(`/publication-inbox/publish/${contentId}`, { method: 'POST' });
}

export interface PublishToInstagramResult {
  contentId: string;
  externalPostId: string;
  permalink: string | null;
  publishedAt: string;
  username: string | null;
  mediaFormat: 'feed_image' | 'carousel' | 'story' | 'reel';
}

export function publishInboxContentToInstagram(
  contentId: string,
): Promise<PublishToInstagramResult> {
  return apiFetch<PublishToInstagramResult>(
    `/publication-inbox/publish-instagram/${contentId}`,
    { method: 'POST' },
  );
}

export function markContentPublished(
  contentId: string,
  externalPostId?: string,
): Promise<{ contentId: string; publishedAt: string; externalPostId: string | null }> {
  return apiFetch(`/contents/${contentId}/mark-published`, {
    method: 'POST',
    body: JSON.stringify(externalPostId ? { externalPostId } : {}),
  });
}
