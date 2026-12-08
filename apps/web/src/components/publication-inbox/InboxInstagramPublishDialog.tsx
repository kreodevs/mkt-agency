import { Instagram, Send } from 'lucide-react';
import { Button } from '@/components/atoms/Button';
import { StatusPill } from '@/components/atoms/StatusPill';
import { Dialog } from '@/components/molecules/Dialog';
import { InboxItemVisualPreview } from '@/components/publication-inbox/InboxItemVisualPreview';
import { extractContentAssetIds } from '@/lib/image-generation';
import { sanitizePublishableCopy } from '@/lib/sanitize-publishable-copy';
import type { PublicationInboxItem } from '@/types/publication-inbox';

interface InboxInstagramPublishDialogProps {
  item: PublicationInboxItem;
  open: boolean;
  loading?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

function resolveInstagramFormatLabel(item: PublicationInboxItem, assetCount: number): string {
  const destination = (item.imageDestination ?? 'feed').toLowerCase();
  const format = (item.visualFormat ?? 'image').toLowerCase();
  if (destination === 'story') return 'Story (9:16)';
  if (format === 'carousel' && assetCount >= 2) return `Carrusel (${Math.min(assetCount, 10)} slides)`;
  if (format === 'video' || format === 'reel') return 'Reel / Video';
  return 'Post en Feed';
}

export function InboxInstagramPublishDialog({
  item,
  open,
  loading = false,
  onClose,
  onConfirm,
}: InboxInstagramPublishDialogProps) {
  const assetIds = extractContentAssetIds(item.assets);
  const hasMedia = assetIds.length > 0;
  const caption = sanitizePublishableCopy(item.body ?? '').trim();
  const formatLabel = resolveInstagramFormatLabel(item, assetIds.length);
  const igAccount = item.instagramAccount;
  const handle = igAccount?.username ? `@${igAccount.username}` : 'Cuenta de Instagram conectada';

  return (
    <Dialog
      visible={open}
      onHide={() => {
        if (!loading) onClose();
      }}
      title="Confirmar publicación en Instagram"
      description="Revisa la cuenta destino, el arte y el texto antes de publicar en vivo."
      size="md"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Cancelar
          </Button>
          <Button
            type="button"
            loading={loading}
            disabled={!hasMedia}
            onClick={onConfirm}
            className="gap-1.5"
          >
            <Send className="h-4 w-4" />
            Confirmar y publicar
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)]/50 p-3">
          <div className="flex items-center gap-3">
            {igAccount?.profilePictureUrl ? (
              <img
                src={igAccount.profilePictureUrl}
                alt={handle}
                className="h-10 w-10 rounded-full border border-[var(--border)] object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--primary)]/10 text-[var(--primary)]">
                <Instagram className="h-5 w-5" />
              </div>
            )}
            <div>
              <p className="text-sm font-semibold text-[var(--foreground)]">{handle}</p>
              {item.productName && (
                <p className="text-xs text-[var(--foreground-muted)]">
                  Producto: {item.productName}
                </p>
              )}
            </div>
          </div>
          <StatusPill status="neutral" size="sm">
            {formatLabel}
          </StatusPill>
        </div>

        {!hasMedia ? (
          <div className="rounded-[var(--radius-md)] border border-[var(--danger)]/30 bg-[var(--danger)]/5 p-3 text-xs text-[var(--danger)]">
            Esta pieza no tiene imagen o video adjunto. Instagram requiere al menos un archivo
            multimedia para publicar.
          </div>
        ) : (
          <div className="max-h-72 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)] p-2">
            <InboxItemVisualPreview item={item} variant="detail" />
          </div>
        )}

        {(item.imageDestination ?? 'feed').toLowerCase() !== 'story' && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-[var(--foreground-muted)]">
              <span className="font-medium text-[var(--foreground)]">Caption</span>
              <span>{Math.min(caption.length, 2200)} / 2200</span>
            </div>
            <div className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)]/30 p-3 text-xs text-[var(--foreground)]">
              {caption || '(Sin texto)'}
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}

export default InboxInstagramPublishDialog;
