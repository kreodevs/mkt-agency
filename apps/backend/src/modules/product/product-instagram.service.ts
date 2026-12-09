import {
  BadRequestException,
  HttpException,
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
  buildFacebookInstagramAuthorizeUrl,
  buildInstagramAuthorizeUrl,
  discoverInstagramAccountsViaFacebook,
  exchangeFacebookCodeForToken,
  exchangeFacebookLongLivedToken,
  exchangeInstagramCodeForShortToken,
  exchangeInstagramLongLivedToken,
  FACEBOOK_GRAPH_BASE,
  FACEBOOK_INSTAGRAM_DEFAULT_SCOPES,
  fetchFacebookInstagramProfileById,
  fetchInstagramProfile,
  INSTAGRAM_DEFAULT_SCOPES,
  INSTAGRAM_GRAPH_BASE,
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
import {
  type InstagramAuthProvider,
  ProductInstagramAccountEntity,
} from './infrastructure/typeorm/product-instagram-account.entity';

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
        authProvider: 'facebook_login',
        status: 'disconnected',
      });
    }
    return account;
  }

  private isTokenExpired(account: ProductInstagramAccountEntity): boolean {
    if (!account.tokenExpiresAt) return false;
    return account.tokenExpiresAt.getTime() <= Date.now();
  }

  private resolveGraphBase(provider: InstagramAuthProvider | null | undefined): string {
    return provider === 'instagram_login' ? INSTAGRAM_GRAPH_BASE : FACEBOOK_GRAPH_BASE;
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
    const authProvider: InstagramAuthProvider = account?.authProvider ?? 'facebook_login';
    const needsConfigId = authProvider === 'unified_login';
    const appConfigured = Boolean(
      account?.appId &&
        account?.appSecretEnc &&
        (!needsConfigId || Boolean(account?.loginConfigId)),
    );

    return {
      productId,
      connected,
      status: effectiveStatus,
      connectionMode: account?.connectionMode ?? 'oauth',
      authProvider,
      loginConfigId: account?.loginConfigId ?? null,
      facebookPageId: account?.facebookPageId ?? null,
      facebookPageName: account?.facebookPageName ?? null,
      availableAccounts: Array.isArray(account?.availableAccounts)
        ? account.availableAccounts
        : [],
      appId: account?.appId ?? null,
      hasAppSecret: Boolean(account?.appSecretEnc),
      appConfigured,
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
    if (dto.authProvider) {
      account.authProvider = dto.authProvider;
    }
    if (dto.loginConfigId !== undefined) {
      account.loginConfigId = dto.loginConfigId.trim() || null;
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
          'Configura primero el App ID y App Secret de Meta/Instagram para este producto antes de iniciar la conexión.',
        code: 'INSTAGRAM_APP_NOT_CONFIGURED',
      });
    }

    const provider: InstagramAuthProvider = account.authProvider ?? 'facebook_login';
    if (provider === 'unified_login' && !account.loginConfigId) {
      throw new BadRequestException({
        error: 'Unified Login requiere un Config ID de Facebook Login for Business.',
        code: 'INSTAGRAM_CONFIG_ID_REQUIRED',
      });
    }

    const redirectUri = this.getRedirectUri();
    const state = signOAuthState({ tenantId, productId }, this.getMasterSecret(), 900);

    const authorizeUrl =
      provider === 'instagram_login'
        ? buildInstagramAuthorizeUrl({
            appId: account.appId,
            redirectUri,
            state,
            scopes: INSTAGRAM_DEFAULT_SCOPES,
          })
        : buildFacebookInstagramAuthorizeUrl({
            appId: account.appId,
            redirectUri,
            state,
            configId: account.loginConfigId,
            scopes: FACEBOOK_INSTAGRAM_DEFAULT_SCOPES,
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
      return `${productUrl}?instagram=error&reason=${encodeURIComponent('Meta no devolvió código de autorización')}#instagram`;
    }

    const account = await this.accounts.findOne({ where: { tenantId, productId } });
    if (!account?.appId || !account?.appSecretEnc) {
      return `${productUrl}?instagram=error&reason=${encodeURIComponent('Credenciales de Meta/Instagram App no encontradas para este producto')}#instagram`;
    }

    try {
      const appSecret = decryptSecret(account.appSecretEnc, masterSecret);
      const redirectUri = this.getRedirectUri();
      const cleanCode = query.code.replace(/#_$/, '');
      const provider: InstagramAuthProvider = account.authProvider ?? 'facebook_login';

      if (provider === 'instagram_login') {
        await this.completeInstagramLoginOAuth(account, appSecret, redirectUri, cleanCode);
        return `${productUrl}?instagram=connected#instagram`;
      }

      const outcome = await this.completeFacebookOrUnifiedOAuth(
        account,
        appSecret,
        redirectUri,
        cleanCode,
      );
      return outcome === 'pending_selection'
        ? `${productUrl}?instagram=select#instagram`
        : `${productUrl}?instagram=connected#instagram`;
    } catch (err) {
      const message = this.extractReadableError(err);
      this.logger.error(`Instagram OAuth callback error for product ${productId}: ${message}`);
      account.status = 'error';
      account.lastError = message;
      await this.accounts.save(account);
      return `${productUrl}?instagram=error&reason=${encodeURIComponent(message)}#instagram`;
    }
  }

  private extractReadableError(err: unknown): string {
    if (err instanceof HttpException) {
      const response = err.getResponse();
      if (typeof response === 'string') return response;
      if (response && typeof response === 'object') {
        const record = response as Record<string, unknown>;
        if (typeof record.error === 'string' && record.error.trim()) return record.error;
        if (typeof record.message === 'string' && record.message.trim()) return record.message;
        if (Array.isArray(record.message) && record.message.length > 0) {
          return String(record.message[0]);
        }
      }
    }
    if (err instanceof Error && err.message) return err.message;
    return 'Error al completar conexión con Instagram';
  }

  private async completeInstagramLoginOAuth(
    account: ProductInstagramAccountEntity,
    appSecret: string,
    redirectUri: string,
    code: string,
  ): Promise<void> {
    const masterSecret = this.getMasterSecret();
    const shortToken = await exchangeInstagramCodeForShortToken({
      appId: account.appId!,
      appSecret,
      redirectUri,
      code,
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
        `No se pudo intercambiar a long-lived token IG: ${
          exchangeError instanceof Error ? exchangeError.message : String(exchangeError)
        }`,
      );
    }

    const profile = await fetchInstagramProfile(finalAccessToken);
    account.igUserId = String(profile.user_id || profile.id || shortToken.user_id);
    account.username = profile.username ?? null;
    account.name = profile.name ?? null;
    account.accountType = profile.account_type ?? 'PROFESSIONAL';
    account.profilePictureUrl = profile.profile_picture_url ?? null;
    account.facebookPageId = null;
    account.facebookPageName = null;
    account.accessTokenEnc = encryptSecret(finalAccessToken, masterSecret);
    account.tokenExpiresAt = expiresAt;
    account.scopes = shortToken.permissions || INSTAGRAM_DEFAULT_SCOPES.join(',');
    account.connectionMode = 'oauth';
    account.status = 'connected';
    account.lastError = null;
    account.connectedAt = new Date();
    await this.accounts.save(account);
  }

  private async completeFacebookOrUnifiedOAuth(
    account: ProductInstagramAccountEntity,
    appSecret: string,
    redirectUri: string,
    code: string,
  ): Promise<'connected' | 'pending_selection'> {
    const masterSecret = this.getMasterSecret();
    const tokenRes = await exchangeFacebookCodeForToken({
      appId: account.appId!,
      appSecret,
      redirectUri,
      code,
    });

    let finalAccessToken = tokenRes.access_token;
    let expiresAt: Date | null =
      typeof tokenRes.expires_in === 'number' && tokenRes.expires_in > 0
        ? new Date(Date.now() + tokenRes.expires_in * 1000)
        : null;

    // For standard Facebook Login, exchange short-lived user token for 60-day token
    if (account.authProvider === 'facebook_login') {
      try {
        const longToken = await exchangeFacebookLongLivedToken({
          appId: account.appId!,
          appSecret,
          shortLivedToken: tokenRes.access_token,
        });
        finalAccessToken = longToken.access_token;
        const expiresInSec =
          typeof longToken.expires_in === 'number' && longToken.expires_in > 0
            ? longToken.expires_in
            : 60 * 24 * 60 * 60;
        expiresAt = new Date(Date.now() + expiresInSec * 1000);
      } catch (exchangeError) {
        this.logger.warn(
          `No se pudo intercambiar a long-lived token FB (se usará token actual): ${
            exchangeError instanceof Error ? exchangeError.message : String(exchangeError)
          }`,
        );
      }
    }

    const { accounts: discoveredAccounts, diagnostic } =
      await discoverInstagramAccountsViaFacebook(finalAccessToken);
    if (discoveredAccounts.length === 0) {
      throw new BadRequestException({
        error:
          diagnostic ??
          'No se encontró ninguna cuenta profesional de Instagram vinculada a tus Páginas de Facebook autorizadas. Asegúrate de que tu Instagram sea cuenta Profesional (Business/Creator) y esté vinculada a una Página de Facebook.',
        code: 'INSTAGRAM_ACCOUNT_NOT_FOUND',
      });
    }

    account.accessTokenEnc = encryptSecret(finalAccessToken, masterSecret);
    account.tokenExpiresAt = expiresAt;
    account.scopes = FACEBOOK_INSTAGRAM_DEFAULT_SCOPES.join(',');
    account.connectionMode = 'oauth';
    account.availableAccounts = discoveredAccounts;
    account.lastError = null;

    if (discoveredAccounts.length === 1) {
      const chosen = discoveredAccounts[0];
      account.igUserId = chosen.igUserId;
      account.username = chosen.username;
      account.name = chosen.name;
      account.accountType = 'BUSINESS';
      account.profilePictureUrl = chosen.profilePictureUrl;
      account.facebookPageId = chosen.pageId;
      account.facebookPageName = chosen.pageName;
      account.status = 'connected';
      account.connectedAt = new Date();
      await this.accounts.save(account);
      return 'connected';
    }

    // Multiple Instagram accounts found — let the user pick which one belongs to this product
    account.status = 'pending_selection';
    await this.accounts.save(account);
    return 'pending_selection';
  }

  async selectAccount(
    tenantId: string,
    productId: string,
    igUserId: string,
  ): Promise<ProductInstagramStatusResponseDto> {
    await this.ensureOwnedProduct(tenantId, productId);
    const account = await this.accounts.findOne({ where: { tenantId, productId } });
    if (!account?.accessTokenEnc) {
      throw new BadRequestException({
        error: 'Primero autoriza tu cuenta con Meta antes de seleccionar un perfil de Instagram.',
        code: 'INSTAGRAM_NOT_AUTHORIZED',
      });
    }

    const candidates = Array.isArray(account.availableAccounts)
      ? account.availableAccounts
      : [];
    const chosen = candidates.find((item) => item.igUserId === igUserId.trim());
    if (!chosen) {
      throw new BadRequestException({
        error: 'La cuenta de Instagram seleccionada no está disponible en la autorización actual.',
        code: 'INSTAGRAM_ACCOUNT_NOT_AVAILABLE',
      });
    }

    account.igUserId = chosen.igUserId;
    account.username = chosen.username;
    account.name = chosen.name;
    account.accountType = 'BUSINESS';
    account.profilePictureUrl = chosen.profilePictureUrl;
    account.facebookPageId = chosen.pageId;
    account.facebookPageName = chosen.pageName;
    account.status = 'connected';
    account.lastError = null;
    account.connectedAt = new Date();

    const saved = await this.accounts.save(account);
    return this.toStatusResponse(productId, saved);
  }

  async connectManual(
    tenantId: string,
    productId: string,
    dto: ConnectProductInstagramManualDto,
  ): Promise<ProductInstagramStatusResponseDto> {
    await this.ensureOwnedProduct(tenantId, productId);
    const token = dto.accessToken.trim();
    const account = await this.findOrCreateAccount(tenantId, productId);
    const isIgDirectToken = token.startsWith('IG') || account.authProvider === 'instagram_login';

    let igUserId = '';
    let username: string | null = null;
    let name: string | null = null;
    let accountType: string | null = 'BUSINESS';
    let profilePictureUrl: string | null = null;
    let pageId: string | null = null;
    let pageName: string | null = null;
    let resolvedProvider: InstagramAuthProvider = account.authProvider ?? 'facebook_login';

    if (isIgDirectToken) {
      try {
        const profile = await fetchInstagramProfile(token);
        igUserId = String(profile.user_id || profile.id || dto.igUserId?.trim() || '');
        username = profile.username ?? null;
        name = profile.name ?? null;
        accountType = profile.account_type ?? 'PROFESSIONAL';
        profilePictureUrl = profile.profile_picture_url ?? null;
        resolvedProvider = 'instagram_login';
      } catch (err) {
        const message =
          err instanceof InstagramGraphError
            ? `Token rechazado por Instagram: ${err.message}`
            : 'No se pudo validar el token con Instagram Graph API';
        throw new BadRequestException({ error: message, code: 'INSTAGRAM_INVALID_TOKEN' });
      }
    } else {
      // Meta / Facebook Graph API token (from Graph API Explorer or Facebook Login)
      try {
        if (dto.igUserId?.trim()) {
          const profile = await fetchFacebookInstagramProfileById({
            igUserId: dto.igUserId.trim(),
            accessToken: token,
          });
          igUserId = String(profile.id || dto.igUserId.trim());
          username = profile.username ?? null;
          name = profile.name ?? null;
          profilePictureUrl = profile.profile_picture_url ?? null;
        } else {
          const { accounts: discoveredAccounts, diagnostic } =
            await discoverInstagramAccountsViaFacebook(token);
          if (discoveredAccounts.length === 0) {
            throw new BadRequestException({
              error:
                diagnostic ??
                'El token es válido pero no se encontró una cuenta profesional de Instagram vinculada a tus Páginas de Facebook. Verifica los permisos pages_show_list e instagram_basic o ingresa el Instagram User ID manualmente.',
              code: 'INSTAGRAM_ACCOUNT_NOT_FOUND',
            });
          }
          account.availableAccounts = discoveredAccounts;
          if (discoveredAccounts.length > 1) {
            account.authProvider =
              resolvedProvider === 'instagram_login' ? 'facebook_login' : resolvedProvider;
            account.accessTokenEnc = encryptSecret(token, this.getMasterSecret());
            account.tokenExpiresAt = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
            account.scopes = FACEBOOK_INSTAGRAM_DEFAULT_SCOPES.join(',');
            account.connectionMode = 'manual';
            account.status = 'pending_selection';
            account.lastError = null;
            const saved = await this.accounts.save(account);
            return this.toStatusResponse(productId, saved);
          }
          const discovered = discoveredAccounts[0];
          igUserId = discovered.igUserId;
          username = discovered.username;
          name = discovered.name;
          profilePictureUrl = discovered.profilePictureUrl;
          pageId = discovered.pageId;
          pageName = discovered.pageName;
        }
        if (resolvedProvider === 'instagram_login') {
          resolvedProvider = 'facebook_login';
        }
      } catch (err) {
        if (err instanceof BadRequestException) throw err;
        const message =
          err instanceof InstagramGraphError
            ? `Token rechazado por Meta Graph API: ${err.message}`
            : 'No se pudo validar el token con Meta Graph API';
        throw new BadRequestException({ error: message, code: 'INSTAGRAM_INVALID_TOKEN' });
      }
    }

    if (!igUserId) {
      throw new BadRequestException({
        error: 'No se pudo obtener el ID de usuario de Instagram desde el token proporcionado.',
        code: 'INSTAGRAM_INVALID_TOKEN',
      });
    }

    account.authProvider = resolvedProvider;
    account.igUserId = igUserId;
    account.username = username;
    account.name = name;
    account.accountType = accountType;
    account.profilePictureUrl = profilePictureUrl;
    account.facebookPageId = pageId;
    account.facebookPageName = pageName;
    account.accessTokenEnc = encryptSecret(token, this.getMasterSecret());
    account.tokenExpiresAt = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
    account.scopes =
      resolvedProvider === 'instagram_login'
        ? INSTAGRAM_DEFAULT_SCOPES.join(',')
        : FACEBOOK_INSTAGRAM_DEFAULT_SCOPES.join(',');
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
      let nextToken = currentToken;
      let expiresInSec = 60 * 24 * 60 * 60;

      if (account.authProvider === 'instagram_login') {
        const refreshed = await refreshInstagramLongLivedToken(currentToken);
        nextToken = refreshed.access_token;
        if (typeof refreshed.expires_in === 'number' && refreshed.expires_in > 0) {
          expiresInSec = refreshed.expires_in;
        }
      } else {
        if (!account.appId || !account.appSecretEnc) {
          throw new BadRequestException({
            error:
              'Guarda el App ID y App Secret del producto para poder renovar el token de Facebook Login.',
            code: 'INSTAGRAM_APP_NOT_CONFIGURED',
          });
        }
        const appSecret = decryptSecret(account.appSecretEnc, masterSecret);
        const refreshed = await exchangeFacebookLongLivedToken({
          appId: account.appId,
          appSecret,
          shortLivedToken: currentToken,
        });
        nextToken = refreshed.access_token;
        if (typeof refreshed.expires_in === 'number' && refreshed.expires_in > 0) {
          expiresInSec = refreshed.expires_in;
        }
      }

      account.accessTokenEnc = encryptSecret(nextToken, masterSecret);
      account.tokenExpiresAt = new Date(Date.now() + expiresInSec * 1000);
      account.status = 'connected';
      account.lastError = null;

      const saved = await this.accounts.save(account);
      return this.toStatusResponse(productId, saved);
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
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
    account.facebookPageId = null;
    account.facebookPageName = null;
    account.availableAccounts = null;
    account.accessTokenEnc = null;
    account.tokenExpiresAt = null;
    account.scopes = null;
    account.status = 'disconnected';
    account.lastError = null;
    account.connectedAt = null;

    if (clearAppConfig) {
      account.appId = null;
      account.appSecretEnc = null;
      account.loginConfigId = null;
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
    apiBase: string;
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

    if (
      account.tokenExpiresAt &&
      account.tokenExpiresAt.getTime() - Date.now() < SEVEN_DAYS_MS
    ) {
      try {
        if (account.authProvider === 'instagram_login') {
          const refreshed = await refreshInstagramLongLivedToken(accessToken);
          accessToken = refreshed.access_token;
          const expiresInSec =
            typeof refreshed.expires_in === 'number' && refreshed.expires_in > 0
              ? refreshed.expires_in
              : 60 * 24 * 60 * 60;
          account.accessTokenEnc = encryptSecret(accessToken, masterSecret);
          account.tokenExpiresAt = new Date(Date.now() + expiresInSec * 1000);
          await this.accounts.save(account);
        } else if (account.appId && account.appSecretEnc) {
          const appSecret = decryptSecret(account.appSecretEnc, masterSecret);
          const refreshed = await exchangeFacebookLongLivedToken({
            appId: account.appId,
            appSecret,
            shortLivedToken: accessToken,
          });
          accessToken = refreshed.access_token;
          const expiresInSec =
            typeof refreshed.expires_in === 'number' && refreshed.expires_in > 0
              ? refreshed.expires_in
              : 60 * 24 * 60 * 60;
          account.accessTokenEnc = encryptSecret(accessToken, masterSecret);
          account.tokenExpiresAt = new Date(Date.now() + expiresInSec * 1000);
          await this.accounts.save(account);
        }
      } catch (err) {
        this.logger.warn(
          `Auto-refresh falló antes de publicar (se usará token vigente): ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    return {
      account,
      accessToken,
      igUserId: account.igUserId,
      apiBase: this.resolveGraphBase(account.authProvider),
    };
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
