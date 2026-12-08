import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/components/molecules/Sonner';
import {
  markContentPublished,
  publishInboxContentToInstagram,
  publishInboxContentWithN8n,
} from '@/services/publication-inbox';
import { ApiError } from '@/services/api';
import type { PublicationInboxItem } from '@/types/publication-inbox';

export function useInboxPublishActions(item: PublicationInboxItem) {
  const queryClient = useQueryClient();

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['publication-inbox'] });
    void queryClient.invalidateQueries({ queryKey: ['calendar'] });
    void queryClient.invalidateQueries({ queryKey: ['calendar-day'] });
    void queryClient.invalidateQueries({ queryKey: ['content', item.contentId] });
  };

  const publishInstagramMutation = useMutation({
    mutationFn: () => publishInboxContentToInstagram(item.contentId),
    onSuccess: (result) => {
      invalidate();
      const handle = result.username ? `@${result.username}` : 'Instagram';
      toast.success(`Publicado en ${handle}`);
    },
    onError: (error) => {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'No se pudo publicar en Instagram',
      );
    },
  });

  const publishN8nMutation = useMutation({
    mutationFn: () => publishInboxContentWithN8n(item.contentId),
    onSuccess: (result) => {
      if (result.dispatched) {
        toast.success('Arte enviado a n8n — se marcará publicado cuando el flujo termine');
      } else {
        toast.message(result.reason ?? 'No se envió al webhook');
      }
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'No se pudo publicar con n8n');
    },
  });

  const markPublishedMutation = useMutation({
    mutationFn: () => markContentPublished(item.contentId),
    onSuccess: async () => {
      await invalidate();
      toast.success('Arte marcado como publicado');
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'No se pudo marcar como publicado');
    },
  });

  const isApproved = Boolean(item.signatureHash);
  const isPublished = Boolean(item.publishedAt);
  const isInstagram = (item.platform ?? '').trim().toLowerCase() === 'instagram';
  const canPublishToInstagram =
    Boolean(item.canPublishToInstagram) && isInstagram && isApproved && !isPublished;
  const canPublishWithN8n = Boolean(item.canPublishWithN8n) && isApproved && !isPublished;
  const canMarkPublishedManually = isApproved && !isPublished;

  return {
    publishInstagramMutation,
    publishN8nMutation,
    markPublishedMutation,
    canPublishToInstagram,
    canPublishWithN8n,
    canMarkPublishedManually,
    isInstagram,
    isPublished,
    isApproved,
  };
}
