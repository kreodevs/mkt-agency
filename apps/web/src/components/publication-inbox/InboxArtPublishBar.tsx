import { useState } from 'react';
import { Check, Instagram, Send } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/atoms/Button';
import { InboxInstagramPublishDialog } from '@/components/publication-inbox/InboxInstagramPublishDialog';
import { useInboxPublishActions } from '@/hooks/useInboxPublishActions';
import type { PublicationInboxItem } from '@/types/publication-inbox';

interface InboxArtPublishBarProps {
  item: PublicationInboxItem;
}

export function InboxArtPublishBar({ item }: InboxArtPublishBarProps) {
  const [confirmIgOpen, setConfirmIgOpen] = useState(false);
  const {
    publishInstagramMutation,
    publishN8nMutation,
    markPublishedMutation,
    canPublishToInstagram,
    canPublishWithN8n,
    isInstagram,
    isPublished,
    isApproved,
  } = useInboxPublishActions(item);

  if (!isApproved) {
    return null;
  }

  if (isPublished) {
    return (
      <div className="mt-3 flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--success)]/30 bg-[var(--success)]/5 px-3 py-2 text-sm text-[var(--success)]">
        <Check className="h-4 w-4 shrink-0" />
        <span>Publicado</span>
      </div>
    );
  }

  if (!canPublishToInstagram && !canPublishWithN8n) {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[var(--foreground-muted)]">
        <span>Listo para copiar y pegar manualmente.</span>
        {isInstagram && item.productId ? (
          <>
            <Link
              to={`/products/${item.productId}#instagram`}
              className="text-[var(--primary)] underline-offset-2 hover:underline"
            >
              Conectar cuenta de Instagram en el producto
            </Link>
            <span aria-hidden="true">·</span>
            <Link
              to={`/products/${item.productId}/instagram-guide`}
              className="text-[var(--foreground-muted)] underline-offset-2 hover:text-[var(--foreground)] hover:underline"
            >
              Ver manual
            </Link>
          </>
        ) : item.productId ? (
          <Link
            to={`/products/${item.productId}#publicacion-n8n`}
            className="text-[var(--primary)] underline-offset-2 hover:underline"
          >
            Activar n8n en el producto
          </Link>
        ) : null}
      </div>
    );
  }

  const igHandle = item.instagramAccount?.username
    ? `@${item.instagramAccount.username}`
    : 'Instagram';

  return (
    <div className="mt-3 rounded-[var(--radius-md)] border border-[var(--primary)]/25 bg-[var(--primary)]/5 p-3">
      <p className="mb-2 text-xs text-[var(--foreground-muted)]">
        {canPublishToInstagram
          ? `Este arte está aprobado y listo para publicar en ${igHandle}.`
          : `Este arte está listo — envíalo a n8n para publicar en ${item.platform ?? 'tu red'}.`}
      </p>
      <div className="flex flex-wrap gap-2">
        {canPublishToInstagram && (
          <Button
            type="button"
            size="sm"
            className="min-h-11 gap-1.5 sm:min-h-0"
            loading={publishInstagramMutation.isPending}
            onClick={() => setConfirmIgOpen(true)}
          >
            <Instagram className="h-4 w-4" />
            Publicar
          </Button>
        )}
        {canPublishWithN8n && (
          <Button
            type="button"
            size="sm"
            variant={canPublishToInstagram ? 'outline' : 'default'}
            className="min-h-11 sm:min-h-0"
            loading={publishN8nMutation.isPending}
            onClick={() => publishN8nMutation.mutate()}
          >
            <Send className="mr-1.5 h-4 w-4" />
            Publicar este arte con n8n
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="min-h-11 sm:min-h-0"
          loading={markPublishedMutation.isPending}
          onClick={() => markPublishedMutation.mutate()}
        >
          Ya lo publiqué
        </Button>
      </div>

      {canPublishToInstagram && (
        <InboxInstagramPublishDialog
          item={item}
          open={confirmIgOpen}
          loading={publishInstagramMutation.isPending}
          onClose={() => setConfirmIgOpen(false)}
          onConfirm={() => {
            publishInstagramMutation.mutate(undefined, {
              onSuccess: () => setConfirmIgOpen(false),
            });
          }}
        />
      )}
    </div>
  );
}

export default InboxArtPublishBar;
