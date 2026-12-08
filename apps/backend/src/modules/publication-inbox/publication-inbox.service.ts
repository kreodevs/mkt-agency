import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { CampaignEntity } from '../campaign/infrastructure/typeorm/campaign.entity';
import { ContentStatus } from '../content/domain/content.constants';
import { ContentService } from '../content/content.service';
import { ContentVersionEntity } from '../content/infrastructure/typeorm/content-version.entity';
import { ContentEntity } from '../content/infrastructure/typeorm/content.entity';
import { ProductEntity } from '../product/infrastructure/typeorm/product.entity';
import {
  AGENCY_NOTIFICATION_TYPES,
  APPROVAL_REMINDER_HOURS,
  INBOX_LOOKAHEAD_DAYS,
  INBOX_LOOKBACK_DAYS,
} from './domain/publication-inbox.constants';
import {
  AgencyNotificationDto,
  BulkApproveResponseDto,
  BulkDeleteInboxResponseDto,
  PublicationInboxItemDto,
  PublicationInboxResponseDto,
  type InboxPurgeScope,
} from './dto/publication-inbox.dto';
import { toDateKey, todayDateKey } from '../../shared/domain/date-key.util';
import { sanitizePublishableCopy } from '../../shared/domain/sanitize-publishable-copy.util';
import { AgencyNotificationEntity } from './infrastructure/typeorm/agency-notification.entity';
import { isProductPublishWebhookConfigured } from '../product/domain/product-publish-integration.metadata.util';
import { ProductPublishWebhookService } from '../product/product-publish-webhook.service';
import {
  ProductInstagramService,
  type ConnectedInstagramSummary,
} from '../product/product-instagram.service';

interface InboxRow {
  id: string;
  title: string;
  type: string;
  status: ContentStatus;
  campaignId: string | null;
  campaignName: string | null;
  productId: string | null;
  productName: string | null;
  currentVersionId: string | null;
  scheduledDate: string | null;
  createdAt: Date;
  updatedAt: Date;
  versionNumber: number | null;
  versionId: string | null;
  body: string | null;
  signatureHash: string | null;
  platform: string | null;
  visualFormat: string | null;
  visualTemplateId: string | null;
  visualScene: string | null;
  visualHeadline: string | null;
  visualSubline: string | null;
  visualCta: string | null;
  imageDestination: string | null;
  targetPainPoint: string | null;
  strategicAngle: string | null;
  persuasionFramework: string | null;
  assets: unknown;
  publishedAt: Date | null;
  productMetadata: Record<string, unknown> | null;
}

@Injectable()
export class PublicationInboxService {
  constructor(
    @InjectRepository(ContentEntity)
    private readonly contents: Repository<ContentEntity>,
    @InjectRepository(AgencyNotificationEntity)
    private readonly notifications: Repository<AgencyNotificationEntity>,
    private readonly contentService: ContentService,
    private readonly publishWebhookService: ProductPublishWebhookService,
    private readonly productInstagramService: ProductInstagramService,
  ) {}

  async getInbox(tenantId: string, productId?: string): Promise<PublicationInboxResponseDto> {
    const today = this.todayKey();
    const rows = await this.fetchInboxRows(tenantId, productId);
    const instagramMap = await this.productInstagramService.getConnectedAccountsMap(
      tenantId,
      rows.map((row) => row.productId).filter((id): id is string => Boolean(id)),
    );

    const pendingApproval: PublicationInboxItemDto[] = [];
    const readyToPublish: PublicationInboxItemDto[] = [];
    const upcoming: PublicationInboxItemDto[] = [];
    const rejected: PublicationInboxItemDto[] = [];

    for (const row of rows) {
      const item = this.toInboxItem(row, instagramMap);
      const isApproved = row.status === 'approved' && Boolean(row.signatureHash);
      const isRejected = row.status === 'rejected';
      const isPending =
        !isApproved &&
        !isRejected &&
        ['draft', 'in_review', 'in_changes'].includes(row.status);

      if (isRejected) {
        rejected.push(item);
      } else if (isPending) {
        pendingApproval.push(item);
      } else if (isApproved && !row.publishedAt && item.scheduledDate <= today) {
        readyToPublish.push(item);
      } else if (item.scheduledDate > today) {
        upcoming.push(item);
      }
    }

    const sortByScheduledDate = (a: PublicationInboxItemDto, b: PublicationInboxItemDto) =>
      a.scheduledDate.localeCompare(b.scheduledDate);

    const inboxActivityMs = (item: PublicationInboxItemDto): number => {
      const created = Date.parse(item.createdAt);
      const updated = Date.parse(item.updatedAt);
      const createdMs = Number.isFinite(created) ? created : 0;
      const updatedMs = Number.isFinite(updated) ? updated : 0;
      return Math.max(createdMs, updatedMs);
    };

    const sortNewestFirst = (a: PublicationInboxItemDto, b: PublicationInboxItemDto) => {
      const activityDiff = inboxActivityMs(b) - inboxActivityMs(a);
      if (activityDiff !== 0) {
        return activityDiff;
      }
      return b.scheduledDate.localeCompare(a.scheduledDate);
    };

    pendingApproval.sort(sortNewestFirst);
    readyToPublish.sort(sortNewestFirst);
    upcoming.sort(sortByScheduledDate);
    rejected.sort(sortNewestFirst);

    const notificationQb = this.notifications
      .createQueryBuilder('n')
      .where('n.tenant_id = :tenantId', { tenantId })
      .andWhere('n.read_at IS NULL')
      .orderBy('n.created_at', 'DESC')
      .take(20);

    if (productId) {
      notificationQb.andWhere('(n.product_id IS NULL OR n.product_id = :productId)', {
        productId,
      });
    }

    const notificationRows = await notificationQb.getMany();

    const notifications = notificationRows.map((n) => this.toNotificationDto(n));

    return {
      pendingApproval,
      readyToPublish,
      upcoming,
      rejected,
      notifications,
      stats: {
        pendingCount: pendingApproval.length,
        readyCount: readyToPublish.length,
        upcomingCount: upcoming.length,
        rejectedCount: rejected.length,
        unreadNotifications: notifications.length,
      },
    };
  }

  async dismissRejected(
    tenantId: string,
    contentId: string,
  ): Promise<{ contentId: string; dismissed: true }> {
    const content = await this.contents.findOne({ where: { id: contentId, tenantId } });
    if (!content) {
      throw new NotFoundException({ error: 'Contenido no encontrado', code: 'NOT_FOUND' });
    }
    if (content.status !== 'rejected') {
      throw new BadRequestException({
        error: 'Solo se pueden archivar piezas rechazadas',
        code: 'INVALID_STATUS',
      });
    }

    await this.contentService.forceRemove(tenantId, contentId);
    return { contentId, dismissed: true };
  }

  async deleteContent(
    tenantId: string,
    contentId: string,
  ): Promise<{ contentId: string; deleted: true }> {
    await this.contentService.forceRemove(tenantId, contentId);
    return { contentId, deleted: true };
  }

  async bulkDelete(
    tenantId: string,
    contentIds: string[],
  ): Promise<BulkDeleteInboxResponseDto> {
    const result: BulkDeleteInboxResponseDto = { deleted: 0, failed: [] };

    for (const contentId of contentIds) {
      try {
        await this.contentService.forceRemove(tenantId, contentId);
        result.deleted += 1;
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'No se pudo eliminar';
        result.failed.push({ contentId, reason });
      }
    }

    return result;
  }

  async purgeInbox(
    tenantId: string,
    scope: InboxPurgeScope,
    productId?: string,
  ): Promise<BulkDeleteInboxResponseDto> {
    const rows = await this.fetchInboxRows(tenantId, productId);
    const today = this.todayKey();
    const contentIds = rows
      .filter((row) => scope === 'all' || this.classifyInboxRow(row, today) === scope)
      .map((row) => row.id);

    if (contentIds.length === 0) {
      return { deleted: 0, failed: [] };
    }

    return this.bulkDelete(tenantId, contentIds);
  }

  async bulkApprove(
    tenantId: string,
    userId: string,
    contentIds: string[],
  ): Promise<BulkApproveResponseDto> {
    const result: BulkApproveResponseDto = { approved: 0, failed: [] };

    for (const contentId of contentIds) {
      try {
        const content = await this.contents.findOne({ where: { id: contentId, tenantId } });
        if (!content?.currentVersionId) {
          result.failed.push({ contentId, reason: 'Contenido no encontrado' });
          continue;
        }

        await this.contentService.approveVersion(
          tenantId,
          userId,
          contentId,
          content.currentVersionId,
          {},
        );
        void this.publishWebhookService.maybeAutoDispatchAfterApprove(tenantId, contentId);
        result.approved += 1;
      } catch (error) {
        const reason =
          error instanceof Error ? error.message : 'No se pudo aprobar';
        result.failed.push({ contentId, reason });
      }
    }

    return result;
  }

  async markNotificationRead(tenantId: string, notificationId: string): Promise<void> {
    const notification = await this.notifications.findOne({
      where: { id: notificationId, tenantId },
    });

    if (!notification) {
      throw new NotFoundException({
        error: 'Notificación no encontrada',
        code: 'NOT_FOUND',
      });
    }

    if (!notification.readAt) {
      notification.readAt = new Date();
      await this.notifications.save(notification);
    }
  }

  async markAllNotificationsRead(tenantId: string): Promise<number> {
    const result = await this.notifications.update(
      { tenantId, readAt: IsNull() },
      { readAt: new Date() },
    );
    return result.affected ?? 0;
  }

  async createNotification(params: {
    tenantId: string;
    productId?: string | null;
    type: string;
    title: string;
    body: string;
    metadata?: Record<string, unknown>;
    dedupKey?: string;
  }): Promise<AgencyNotificationEntity | null> {
    if (params.dedupKey) {
      const existing = await this.notifications
        .createQueryBuilder('n')
        .where('n.tenant_id = :tenantId', { tenantId: params.tenantId })
        .andWhere('n.type = :type', { type: params.type })
        .andWhere("n.metadata->>'dedupKey' = :dedupKey", { dedupKey: params.dedupKey })
        .andWhere('n.created_at > NOW() - INTERVAL \'24 hours\'')
        .getOne();

      if (existing) {
        return null;
      }
    }

    return this.notifications.save(
      this.notifications.create({
        tenantId: params.tenantId,
        productId: params.productId ?? null,
        type: params.type,
        title: params.title,
        body: params.body,
        metadata: {
          ...params.metadata,
          ...(params.dedupKey ? { dedupKey: params.dedupKey } : {}),
        },
      }),
    );
  }

  async findPendingApprovalForReminder(tenantId: string): Promise<InboxRow[]> {
    const today = this.todayKey();
    const reminderEnd = this.addDays(today, Math.ceil(APPROVAL_REMINDER_HOURS / 24));

    const rows = await this.fetchInboxRows(tenantId);
    return rows.filter((row) => {
      const effectiveDate = this.effectiveDate(row);
      const isApproved = row.status === 'approved' && Boolean(row.signatureHash);
      const isPending =
        !isApproved &&
        row.status !== 'rejected' &&
        ['draft', 'in_review', 'in_changes'].includes(row.status);
      return isPending && effectiveDate >= today && effectiveDate <= reminderEnd;
    });
  }

  async findReadyToPublishToday(tenantId: string, productId?: string): Promise<InboxRow[]> {
    const today = this.todayKey();
    const rows = await this.fetchInboxRows(tenantId, productId);
    return rows.filter((row) => {
      const isApproved = row.status === 'approved' && Boolean(row.signatureHash);
      return isApproved && !row.publishedAt && this.effectiveDate(row) === today;
    });
  }

  async findDueTodayForReminder(tenantId: string, productId?: string): Promise<InboxRow[]> {
    const today = this.todayKey();
    const rows = await this.fetchInboxRows(tenantId, productId);
    return rows.filter((row) => this.effectiveDate(row) === today);
  }

  private async fetchInboxRows(tenantId: string, productId?: string): Promise<InboxRow[]> {
    const startDate = this.addDays(this.todayKey(), -INBOX_LOOKBACK_DAYS);
    const endDate = this.addDays(this.todayKey(), INBOX_LOOKAHEAD_DAYS);

    const qb = this.contents
      .createQueryBuilder('c')
      .leftJoin(CampaignEntity, 'camp', 'camp.id = c.campaign_id')
      .leftJoin(ProductEntity, 'prod', 'prod.id = c.product_id')
      .leftJoin(ContentVersionEntity, 'v', 'v.id = c.current_version_id')
      .select([
        'c.id AS id',
        'c.title AS title',
        'c.type AS type',
        'c.status AS status',
        'c.campaign_id AS "campaignId"',
        'camp.name AS "campaignName"',
        'c.product_id AS "productId"',
        'prod.name AS "productName"',
        'c.current_version_id AS "currentVersionId"',
        'c.scheduled_date AS "scheduledDate"',
        'c.created_at AS "createdAt"',
        'c.updated_at AS "updatedAt"',
        'v.version_number AS "versionNumber"',
        'v.id AS "versionId"',
        'v.body AS body',
        'v.signature_hash AS "signatureHash"',
        'v.assets AS assets',
        'c.platform AS platform',
        'c.visual_format AS "visualFormat"',
        'c.visual_template_id AS "visualTemplateId"',
        'c.visual_scene AS "visualScene"',
        'c.visual_headline AS "visualHeadline"',
        'c.visual_subline AS "visualSubline"',
        'c.visual_cta AS "visualCta"',
        'c.image_destination AS "imageDestination"',
        'c.target_pain_point AS "targetPainPoint"',
        'c.strategic_angle AS "strategicAngle"',
        'c.persuasion_framework AS "persuasionFramework"',
        'c.published_at AS "publishedAt"',
        'prod.metadata AS "productMetadata"',
      ])
      .where('c.tenant_id = :tenantId', { tenantId })
      .andWhere(
        `DATE(COALESCE(c.scheduled_date, c.created_at)) BETWEEN :startDate AND :endDate`,
        { startDate, endDate },
      );

    if (productId) {
      qb.andWhere('c.product_id = :productId', { productId });
    }

    return qb.getRawMany<InboxRow>();
  }

  private toInboxItem(
    row: InboxRow,
    instagramMap: Map<string, ConnectedInstagramSummary>,
  ): PublicationInboxItemDto {
    const rawBody = row.body ?? '';
    const body = sanitizePublishableCopy(rawBody);
    const assets = this.parseAssets(row.assets);
    const connectedIg = row.productId ? instagramMap.get(row.productId) ?? null : null;
    const isInstagramPlatform = (row.platform ?? '').trim().toLowerCase() === 'instagram';
    return {
      contentId: row.id,
      title: row.title,
      type: row.type,
      status: row.status,
      campaignId: row.campaignId,
      campaignName: row.campaignName,
      productId: row.productId,
      productName: row.productName,
      versionId: row.versionId,
      versionNumber: row.versionNumber,
      signatureHash: row.signatureHash,
      scheduledDate: this.effectiveDate(row),
      preview: body.length > 220 ? `${body.slice(0, 220)}…` : body,
      body,
      platform: row.platform,
      visualFormat: row.visualFormat ?? 'image',
      visualTemplateId: row.visualTemplateId,
      visualScene: row.visualScene,
      visualHeadline: row.visualHeadline,
      visualSubline: row.visualSubline,
      visualCta: row.visualCta,
      imageDestination: row.imageDestination ?? 'feed',
      targetPainPoint: row.targetPainPoint,
      strategicAngle: row.strategicAngle,
      persuasionFramework: row.persuasionFramework,
      assets,
      publishedAt: row.publishedAt
        ? row.publishedAt instanceof Date
          ? row.publishedAt.toISOString()
          : new Date(row.publishedAt).toISOString()
        : null,
      canPublishWithN8n: isProductPublishWebhookConfigured(this.parseProductMetadata(row.productMetadata)),
      canPublishToInstagram: Boolean(connectedIg) && isInstagramPlatform,
      instagramAccount:
        connectedIg && isInstagramPlatform
          ? {
              username: connectedIg.username,
              name: connectedIg.name,
              profilePictureUrl: connectedIg.profilePictureUrl,
            }
          : null,
      createdAt:
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : new Date(row.createdAt).toISOString(),
      updatedAt:
        row.updatedAt instanceof Date
          ? row.updatedAt.toISOString()
          : new Date(row.updatedAt).toISOString(),
    };
  }

  private parseProductMetadata(raw: unknown): Record<string, unknown> | null {
    if (!raw) return null;
    if (typeof raw === 'object' && !Array.isArray(raw)) {
      return raw as Record<string, unknown>;
    }
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw) as unknown;
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : null;
      } catch {
        return null;
      }
    }
    return null;
  }

  private parseAssets(raw: unknown): unknown[] {
    if (Array.isArray(raw)) {
      return raw;
    }
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw) as unknown;
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  }

  private toNotificationDto(row: AgencyNotificationEntity): AgencyNotificationDto {
    return {
      id: row.id,
      type: row.type,
      title: row.title,
      body: row.body,
      productId: row.productId,
      metadata: row.metadata ?? {},
      readAt: row.readAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private classifyInboxRow(
    row: InboxRow,
    today: string,
  ): 'pending' | 'ready' | 'upcoming' | 'rejected' {
    const effectiveDate = this.effectiveDate(row);
    const isApproved = row.status === 'approved' && Boolean(row.signatureHash);
    const isRejected = row.status === 'rejected';
    const isPending =
      !isApproved &&
      !isRejected &&
      ['draft', 'in_review', 'in_changes'].includes(row.status);

    if (isRejected) return 'rejected';
    if (isPending) return 'pending';
    if (isApproved && !row.publishedAt && effectiveDate <= today) return 'ready';
    return 'upcoming';
  }

  private effectiveDate(row: InboxRow): string {
    const scheduled = toDateKey(row.scheduledDate);
    if (scheduled) {
      return scheduled;
    }
    const created = row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt);
    return toDateKey(created) ?? created.toISOString().slice(0, 10);
  }

  private todayKey(): string {
    return todayDateKey();
  }

  private addDays(dateKey: string, days: number): string {
    const date = new Date(`${dateKey}T12:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }
}

export { AGENCY_NOTIFICATION_TYPES };
