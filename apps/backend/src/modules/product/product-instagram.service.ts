import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  decryptSecret,
  encryptSecret,
  signOAuthState,
  verifyOAuthState,
} from '../../shared/crypto/secret-cipher.util';
import {
  buildInstagramAuthorizeUrl,
  exchangeInstagramCodeForShortToken,
  exchangeInstagramLongLivedToken,
  fetchInstagramProfile,
  INSTAGRAM_DEFAULT_SCOPES,
  InstagramGraphError,
  refreshInstagramLongLivedToken,
} from './domain/instagram-graph.client';
import {
  ConnectProductInstagramManualDto,
  ProductInstagramStatusResponseDto,
  StartInstagramOAuthResponseDto,
  UpdateProductInstagramAppConfigDto,
} from './dto/product-instagram.dto';
import { ProductEntity } from './infrastructure/typeorm/product.entity';
import { ProductInstagramAccountEntity } from './infrastructure/typeorm/product-instagram-account.entity';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export interface ConnectedInstagramSummary {
  productId: string;
  username: string | null;
  name: string | null;
  profilePictureUrl: string | null;
  accountType: string | null;
}

@Injectable()
export class ProductInstagramService {
  private readonly logger = new Logger(ProductInstagramService.name);

  constructor(
    @InjectRepository(ProductEntity)
    private readonly products: Repository<ProductEntity>,
    @InjectRepository(ProductInstagramAccountEntity)
    private readonly accounts: Repository<ProductInstagramAccountEntity>,
    private readonly config: ConfigService,
  ) {}

  getRedirectUri(): string {
    const apiBase = this.config
      .get<string>('API_PUBLIC_URL', 'http://localhost:3000/api/v1')
      .replace(/\/$/, '');
    return `${apiBase}/products/instagram/oauth/callback`;
  }

  private getFrontendBaseUrl(): string {
    const explicit = this.config.get<string>('FRONTEND_PUBLIC_URL')?.trim();
    if (explicit) {
      return explicit.replace(/\/$/, '');
    }
    const apiPublic = this.config.get<string>('API_PUBLIC_URL')?.trim();
    if (apiPublic) {
      return apiPublic.replace(/\/api\/v1\/?$/i, '').replace(/\/$/, '');
    }
    return 'http://localhost:5173';
  }

  private getMasterSecret(): string {
    return (
      this.config.get<string>('INSTAGRAM_TOKEN_ENCRYPTION_KEY')?.trim() ||
      this.config.get<string>('JWT_SECRET')?.trim() ||
      'mkt-agency-dev-secret'
    );
  }

  private async ensureOwnedProduct(tenantId: string, productId: string): Promise<ProductEntity> {
    const product = await this.products.findOne({ where: { id: productId, tenantId } });
    if (!product) {
      throw new NotFoundException({ error: 'Producto no encontrado', code: 'NOT_FOUND' });
    }
    return product;
  }

  private async findOrCreateAccount(
    tenantId: string,
    productId: string,
  ): Promise<ProductInstagramAccountEntity> {
    let account = await this.accounts.findOne({ where: { tenantId, productId } });
    if (!account) {
      account = this.accounts.create({
        tenantId,
        productId,
        connectionMode: 'oauth',
        status: 'disconnected',
      });
    }
    return account;
  }

  private isTokenExpired(account: ProductInstagramAccountEntity): boolean {
    if (!account.tokenExpiresAt) return false;
    return account.tokenExpiresAt.getTime() <= Date.now();
  }

  private toStatusResponse(
    productId: string,
    account: ProductInstagramAccountEntity | null,
  ): ProductInstagramStatusResponseDto {
    const expired = account ? this.isTokenExpired(account) : false;
    const effectiveStatus =
      account?.status === 'connected' && expired
        ? 'token_expired'
        : (account?.status ?? 'disconnected');
    const connected =
      effectiveStatus === 'connected' &&
      Boolean(account?.accessTokenEnc) &&
      Boolean(account?.igUserId);

    return {
      productId,
      connected,
      status: effectiveStatus,
      connectionMode: account?.connectionMode ?? 'oauth',
      appId: account?.appId ?? null,
      hasAppSecret: Boolean(account?.appSecretEnc),
      appConfigured: Boolean(account?.appId && account?.appSecretEnc),
      redirectUri: this.getRedirectUri(),
      igUserId: account?.igUserId ?? null,
      username: account?.username ?? null,
      name: account?.name ?? null,
      accountType: account?.accountType ?? null,
      profilePictureUrl: account?.profilePictureUrl ?? null,
      scopes: account?.scopes ? account.scopes.split(',').filter(Boolean) : [],
      tokenExpiresAt: account?.tokenExpiresAt ? account.tokenExpiresAt.toISOString() : null,
      connectedAt: account?.connectedAt ? account.connectedAt.toISOString() : null,
      lastPublishedAt: account?.lastPublishedAt ? account.lastPublishedAt.toISOString() : null,
      lastError: account?.lastError ?? null,
    };
  }

  async getStatus(
    tenantId: string,
    productId: string,
  ): Promise<ProductInstagramStatusResponseDto> {
    await this.ensureOwnedProduct(tenantId, productId);
    const account = await this.accounts.findOne({ where: { tenantId, productId } });
    return this.toStatusResponse(productId, account);
  }

  async updateAppConfig(
    tenantId: string,
    productId: string,
    dto: UpdateProductInstagramAppConfigDto,
  ): Promise<ProductInstagramStatusResponseDto> {
    await this.ensureOwnedProduct(tenantId, productId);
    const account = await this.findOrCreateAccount(tenantId, productId);
    const masterSecret = this.getMasterSecret();

    account.appId = dto.appId.trim();
    if (dto.appSecret && dto.appSecret.trim().length > 0) {
      account.appSecretEnc = encryptSecret(dto.appSecret.trim(), masterSecret);
    }

    const saved = await this.accounts.save(account);
    return this.toStatusResponse(productId, saved);
  }

  async startOAuth(
    tenantId: string,
    productId: string,
  ): Promise<StartInstagramOAuthResponseDto> {
    await this.ensureOwnedProduct(tenantId, productId);
    const account = await this.accounts.findOne({ where: { tenantId, productId } });
    if (!account?.appId || !account?.appSecretEnc) {
      throw new BadRequestException({
        error:
          'Configura primero el App ID y App Secret de Instagram para este producto antes de iniciar la conexión.',
        code: 'INSTAGRAM_APP_NOT_CONFIGURED',
      });
    }

    const redirectUri = this.getRedirectUri();
    const state = signOAuthState({ tenantId, productId }, this.getMasterSecret(), 900);
    const authorizeUrl = buildInstagramAuthorizeUrl({
      appId: account.appId,
      redirectUri,
      state,
      scopes: INSTAGRAM_DEFAULT_SCOPES,
    });

    return { authorizeUrl, redirectUri };
  }

  async handleOAuthCallback(query: {
    code?: string;
    state?: string;
    error?: string;
    error_description?: string;
    error_reason?: string;
  }): Promise<string> {
    const frontendBase = this.getFrontendBaseUrl();
    const masterSecret = this.getMasterSecret();

    if (!query.state) {
      return `${frontendBase}/products?instagram=error&reason=${encodeURIComponent('Parámetro state faltante')}`;
    }

    const parsedState = verifyOAuthState(query.state, masterSecret);
    if (!parsedState) {
      return `${frontendBase}/products?instagram=error&reason=${encodeURIComponent('Sesión OAuth inválida o expirada. Intenta conectar nuevamente.')}`;
    }

    const { tenantId, productId } = parsedState;
    const productUrl = `${frontendBase}/products/${productId}`;

    if (query.error) {
      const reason =
        query.error_description || query.error_reason || query.error || 'Autorización cancelada';
      return `${productUrl}?instagram=error&reason=${encodeURIComponent(reason)}#instagram`;
    }

    if (!query.code) {
      return `${productUrl}?instagram=error&reason=${encodeURIComponent('Instagram no devolvió código de autorización')}#instagram`;
    }

    const account = await this.accounts.findOne({ where: { tenantId, productId } });
    if (!account?.appId || !account?.appSecretEnc) {
      return `${productUrl}?instagram=error&reason=${encodeURIComponent('Credenciales de Instagram App no encontradas para este producto')}#instagram`;
    }

    try {
      const appSecret = decryptSecret(account.appSecretEnc, masterSecret);
      const redirectUri = this.getRedirectUri();
      // Meta occasionally appends "#_" to the code in some browsers
      const cleanCode = query.code.replace(/#_$/, '');

      const shortToken = await exchangeInstagramCodeForShortToken({
        appId: account.appId,
        appSecret,
        redirectUri,
        code: cleanCode,
      });

      let finalAccessToken = shortToken.access_token;
      let expiresAt: Date | null = new Date(Date.now() + 60 * 60 * 1000);

      try {
        const longToken = await exchangeInstagramLongLivedToken({
          appSecret,
          shortLivedToken: shortToken.access_token,
        });
        finalAccessToken = longToken.access_token;
        const expiresInSec =
          typeof longToken.expires_in === 'number' && longToken.expires_in > 0
            ? longToken.expires_in
            : 60 * 24 * 60 * 60;
        expiresAt = new Date(Date.now() + expiresInSec * 1000);
      } catch (exchangeError) {
        this.logger.warn(
          `No se pudo intercambiar a long-lived token para producto ${productId}: ${
            exchangeError instanceof Error ? exchangeError.message : String(exchangeError)
          }`,
        );
      }

      const profile = await fetchInstagramProfile(finalAccessToken);
      const igUserId = String(profile.user_id || profile.id || shortToken.user_id);

      account.igUserId = igUserId;
      account.username = profile.username ?? null;
      account.name = profile.name ?? null;
      account.accountType = profile.account_type ?? null;
      account.profilePictureUrl = profile.profile_picture_url ?? null;
      account.accessTokenEnc = encryptSecret(finalAccessToken, masterSecret);
      account.tokenExpiresAt = expiresAt;
      account.scopes = shortToken.permissions || INSTAGRAM_DEFAULT_SCOPES.join(',');
      account.connectionMode = 'oauth';
      account.status = 'connected';
      account.lastError = null;
      account.connectedAt = new Date();

      await this.accounts.save(account);
      return `${productUrl}?instagram=connected#instagram`;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Error al completar conexión con Instagram';
      this.logger.error(`Instagram OAuth callback error for product ${productId}: ${message}`);
      account.status = 'error';
      account.lastError = message;
      await this.accounts.save(account);
      return `${productUrl}?instagram=error&reason=${encodeURIComponent(message)}#instagram`;
    }
  }

  async connectManual(
    tenantId: string,
    productId: string,
    dto: ConnectProductInstagramManualDto,
  ): Promise<ProductInstagramStatusResponseDto> {
    await this.ensureOwnedProduct(tenantId, productId);
    const token = dto.accessToken.trim();

    let profile;
    try {
      profile = await fetchInstagramProfile(token);
    } catch (err) {
      const message =
        err instanceof InstagramGraphError
          ? `Token rechazado por Instagram: ${err.message}`
          : 'No se pudo validar el token con Instagram Graph API';
      throw new BadRequestException({ error: message, code: 'INSTAGRAM_INVALID_TOKEN' });
    }

    const igUserId = String(profile.user_id || profile.id || dto.igUserId?.trim() || '');
    if (!igUserId) {
      throw new BadRequestException({
        error: 'No se pudo obtener el ID de usuario de Instagram desde el token proporcionado.',
        code: 'INSTAGRAM_INVALID_TOKEN',
      });
    }

    const account = await this.findOrCreateAccount(tenantId, productId);
    account.igUserId = igUserId;
    account.username = profile.username ?? null;
    account.name = profile.name ?? null;
    account.accountType = profile.account_type ?? null;
    account.profilePictureUrl = profile.profile_picture_url ?? null;
    account.accessTokenEnc = encryptSecret(token, this.getMasterSecret());
    // Manual tokens (from Meta App Dashboard) are usually 60-day long-lived tokens
    account.tokenExpiresAt = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
    account.scopes = INSTAGRAM_DEFAULT_SCOPES.join(',');
    account.connectionMode = 'manual';
    account.status = 'connected';
    account.lastError = null;
    account.connectedAt = new Date();

    const saved = await this.accounts.save(account);
    return this.toStatusResponse(productId, saved);
  }

  async refreshToken(
    tenantId: string,
    productId: string,
  ): Promise<ProductInstagramStatusResponseDto> {
    await this.ensureOwnedProduct(tenantId, productId);
    const account = await this.accounts.findOne({ where: { tenantId, productId } });
    if (!account?.accessTokenEnc) {
      throw new BadRequestException({
        error: 'No hay cuenta de Instagram conectada para este producto',
        code: 'INSTAGRAM_NOT_CONNECTED',
      });
    }

    const masterSecret = this.getMasterSecret();
    const currentToken = decryptSecret(account.accessTokenEnc, masterSecret);

    try {
      const refreshed = await refreshInstagramLongLivedToken(currentToken);
      const expiresInSec =
        typeof refreshed.expires_in === 'number' && refreshed.expires_in > 0
          ? refreshed.expires_in
          : 60 * 24 * 60 * 60;

      account.accessTokenEnc = encryptSecret(refreshed.access_token, masterSecret);
      account.tokenExpiresAt = new Date(Date.now() + expiresInSec * 1000);
      account.status = 'connected';
      account.lastError = null;

      try {
        const profile = await fetchInstagramProfile(refreshed.access_token);
        if (profile.username) account.username = profile.username;
        if (profile.name !== undefined) account.name = profile.name ?? null;
        if (profile.profile_picture_url !== undefined) {
          account.profilePictureUrl = profile.profile_picture_url ?? null;
        }
      } catch {
        // Non-blocking profile sync
      }

      const saved = await this.accounts.save(account);
      return this.toStatusResponse(productId, saved);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'No se pudo renovar el token de Instagram';
      account.lastError = message;
      if (err instanceof InstagramGraphError && err.code === 190) {
        account.status = 'token_expired';
      }
      await this.accounts.save(account);
      throw new BadRequestException({ error: message, code: 'INSTAGRAM_TOKEN_REFRESH_FAILED' });
    }
  }

  async disconnect(
    tenantId: string,
    productId: string,
    clearAppConfig = false,
  ): Promise<ProductInstagramStatusResponseDto> {
    await this.ensureOwnedProduct(tenantId, productId);
    const account = await this.accounts.findOne({ where: { tenantId, productId } });
    if (!account) {
      return this.toStatusResponse(productId, null);
    }

    account.igUserId = null;
    account.username = null;
    account.name = null;
    account.accountType = null;
    account.profilePictureUrl = null;
    account.accessTokenEnc = null;
    account.tokenExpiresAt = null;
    account.scopes = null;
    account.status = 'disconnected';
    account.lastError = null;
    account.connectedAt = null;

    if (clearAppConfig) {
      account.appId = null;
      account.appSecretEnc = null;
    }

    const saved = await this.accounts.save(account);
    return this.toStatusResponse(productId, saved);
  }

  async getConnectedAccountsMap(
    tenantId: string,
    productIds: string[],
  ): Promise<Map<string, ConnectedInstagramSummary>> {
    const map = new Map<string, ConnectedInstagramSummary>();
    const uniqueIds = Array.from(new Set(productIds.filter(Boolean)));
    if (uniqueIds.length === 0) return map;

    const rows = await this.accounts.find({
      where: {
        tenantId,
        productId: In(uniqueIds),
        status: 'connected',
      },
    });

    for (const row of rows) {
      if (!row.accessTokenEnc || !row.igUserId) continue;
      if (this.isTokenExpired(row)) continue;
      map.set(row.productId, {
        productId: row.productId,
        username: row.username,
        name: row.name,
        profilePictureUrl: row.profilePictureUrl,
        accountType: row.accountType,
      });
    }

    return map;
  }

  async getUsableCredentials(
    tenantId: string,
    productId: string,
  ): Promise<{
    account: ProductInstagramAccountEntity;
    accessToken: string;
    igUserId: string;
  }> {
    const account = await this.accounts.findOne({ where: { tenantId, productId } });
    if (!account || account.status !== 'connected' || !account.accessTokenEnc || !account.igUserId) {
      throw new BadRequestException({
        error: 'Este producto no tiene una cuenta de Instagram conectada.',
        code: 'INSTAGRAM_NOT_CONNECTED',
      });
    }

    if (this.isTokenExpired(account)) {
      account.status = 'token_expired';
      await this.accounts.save(account);
      throw new BadRequestException({
        error: 'El token de Instagram expiró. Reconecta la cuenta en el detalle del producto.',
        code: 'INSTAGRAM_TOKEN_EXPIRED',
      });
    }

    const masterSecret = this.getMasterSecret();
    let accessToken = decryptSecret(account.accessTokenEnc, masterSecret);

    // Proactively refresh long-lived token if expiring within 7 days
    if (
      account.tokenExpiresAt &&
      account.tokenExpiresAt.getTime() - Date.now() < SEVEN_DAYS_MS
    ) {
      try {
        const refreshed = await refreshInstagramLongLivedToken(accessToken);
        accessToken = refreshed.access_token;
        const expiresInSec =
          typeof refreshed.expires_in === 'number' && refreshed.expires_in > 0
            ? refreshed.expires_in
            : 60 * 24 * 60 * 60;
        account.accessTokenEnc = encryptSecret(accessToken, masterSecret);
        account.tokenExpiresAt = new Date(Date.now() + expiresInSec * 1000);
        await this.accounts.save(account);
      } catch (err) {
        this.logger.warn(
          `Auto-refresh falló antes de publicar (se usará token vigente): ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    return { account, accessToken, igUserId: account.igUserId };
  }

  async recordPublishSuccess(account: ProductInstagramAccountEntity): Promise<void> {
    account.lastPublishedAt = new Date();
    account.lastError = null;
    await this.accounts.save(account);
  }

  async recordPublishError(
    account: ProductInstagramAccountEntity,
    error: unknown,
  ): Promise<void> {
    account.lastError =
      error instanceof Error ? error.message : 'Error al publicar en Instagram';
    if (error instanceof InstagramGraphError && error.code === 190) {
      account.status = 'token_expired';
    }
    await this.accounts.save(account);
  }
}
