export const INSTAGRAM_API_VERSION = 'v22.0';
export const INSTAGRAM_OAUTH_AUTHORIZE_URL = 'https://www.instagram.com/oauth/authorize';
export const INSTAGRAM_OAUTH_TOKEN_URL = 'https://api.instagram.com/oauth/access_token';
export const INSTAGRAM_GRAPH_BASE = 'https://graph.instagram.com';

export const FACEBOOK_OAUTH_AUTHORIZE_URL = `https://www.facebook.com/${INSTAGRAM_API_VERSION}/dialog/oauth`;
export const FACEBOOK_GRAPH_BASE = 'https://graph.facebook.com';

export const INSTAGRAM_DEFAULT_SCOPES = [
  'instagram_business_basic',
  'instagram_business_content_publish',
] as const;

export const FACEBOOK_INSTAGRAM_DEFAULT_SCOPES = [
  'instagram_basic',
  'instagram_content_publish',
  'pages_show_list',
  'pages_read_engagement',
  'business_management',
] as const;

export interface InstagramShortLivedTokenResponse {
  access_token: string;
  user_id: string | number;
  permissions?: string;
}

export interface InstagramLongLivedTokenResponse {
  access_token: string;
  token_type?: string;
  expires_in?: number;
}

export interface InstagramProfileResponse {
  id?: string;
  user_id?: string;
  username?: string;
  name?: string;
  account_type?: string;
  profile_picture_url?: string;
}

export interface DiscoveredFacebookInstagramAccount {
  igUserId: string;
  username: string | null;
  name: string | null;
  profilePictureUrl: string | null;
  pageId: string | null;
  pageName: string | null;
}

export interface InstagramContainerStatusResponse {
  id: string;
  status_code?: 'EXPIRED' | 'ERROR' | 'FINISHED' | 'IN_PROGRESS' | 'PUBLISHED';
  status?: string;
}

export class InstagramGraphError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: number,
    public readonly subcode?: number,
  ) {
    super(message);
    this.name = 'InstagramGraphError';
  }
}

export function buildInstagramAuthorizeUrl(params: {
  appId: string;
  redirectUri: string;
  state: string;
  scopes?: readonly string[];
}): string {
  const url = new URL(INSTAGRAM_OAUTH_AUTHORIZE_URL);
  url.searchParams.set('enable_fb_login', '0');
  url.searchParams.set('force_authentication', '1');
  url.searchParams.set('client_id', params.appId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', (params.scopes ?? INSTAGRAM_DEFAULT_SCOPES).join(','));
  url.searchParams.set('state', params.state);
  return url.toString();
}

export function buildFacebookInstagramAuthorizeUrl(params: {
  appId: string;
  redirectUri: string;
  state: string;
  configId?: string | null;
  scopes?: readonly string[];
}): string {
  const url = new URL(FACEBOOK_OAUTH_AUTHORIZE_URL);
  url.searchParams.set('client_id', params.appId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('state', params.state);

  if (params.configId && params.configId.trim().length > 0) {
    url.searchParams.set('config_id', params.configId.trim());
    url.searchParams.set('override_default_response_type', 'true');
  } else {
    url.searchParams.set(
      'scope',
      (params.scopes ?? FACEBOOK_INSTAGRAM_DEFAULT_SCOPES).join(','),
    );
  }

  return url.toString();
}

async function parseInstagramResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    if (!response.ok) {
      throw new InstagramGraphError(
        `Error HTTP ${response.status} desde Meta/Instagram API: ${text.slice(0, 200)}`,
        response.status,
      );
    }
  }

  if (!response.ok || json.error) {
    const errObj =
      typeof json.error === 'object' && json.error !== null
        ? (json.error as Record<string, unknown>)
        : null;
    const message =
      (errObj?.error_user_msg as string | undefined) ||
      (errObj?.message as string | undefined) ||
      (json.error_message as string | undefined) ||
      (typeof json.error === 'string' ? json.error : undefined) ||
      `Error HTTP ${response.status} desde Meta/Instagram API`;
    const code = typeof errObj?.code === 'number' ? errObj.code : undefined;
    const subcode =
      typeof errObj?.error_subcode === 'number' ? errObj.error_subcode : undefined;
    throw new InstagramGraphError(message, response.status, code, subcode);
  }

  return json as T;
}

export async function exchangeInstagramCodeForShortToken(params: {
  appId: string;
  appSecret: string;
  redirectUri: string;
  code: string;
}): Promise<InstagramShortLivedTokenResponse> {
  const body = new URLSearchParams({
    client_id: params.appId,
    client_secret: params.appSecret,
    grant_type: 'authorization_code',
    redirect_uri: params.redirectUri,
    code: params.code,
  });

  const response = await fetch(INSTAGRAM_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  return parseInstagramResponse<InstagramShortLivedTokenResponse>(response);
}

export async function exchangeInstagramLongLivedToken(params: {
  appSecret: string;
  shortLivedToken: string;
}): Promise<InstagramLongLivedTokenResponse> {
  const url = new URL(`${INSTAGRAM_GRAPH_BASE}/access_token`);
  url.searchParams.set('grant_type', 'ig_exchange_token');
  url.searchParams.set('client_secret', params.appSecret);
  url.searchParams.set('access_token', params.shortLivedToken);

  const response = await fetch(url.toString(), { method: 'GET' });
  return parseInstagramResponse<InstagramLongLivedTokenResponse>(response);
}

export async function refreshInstagramLongLivedToken(
  longLivedToken: string,
): Promise<InstagramLongLivedTokenResponse> {
  const url = new URL(`${INSTAGRAM_GRAPH_BASE}/refresh_access_token`);
  url.searchParams.set('grant_type', 'ig_refresh_token');
  url.searchParams.set('access_token', longLivedToken);

  const response = await fetch(url.toString(), { method: 'GET' });
  return parseInstagramResponse<InstagramLongLivedTokenResponse>(response);
}

export async function exchangeFacebookCodeForToken(params: {
  appId: string;
  appSecret: string;
  redirectUri: string;
  code: string;
}): Promise<InstagramLongLivedTokenResponse> {
  const url = new URL(`${FACEBOOK_GRAPH_BASE}/${INSTAGRAM_API_VERSION}/oauth/access_token`);
  url.searchParams.set('client_id', params.appId);
  url.searchParams.set('client_secret', params.appSecret);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('code', params.code);

  const response = await fetch(url.toString(), { method: 'GET' });
  return parseInstagramResponse<InstagramLongLivedTokenResponse>(response);
}

export async function exchangeFacebookLongLivedToken(params: {
  appId: string;
  appSecret: string;
  shortLivedToken: string;
}): Promise<InstagramLongLivedTokenResponse> {
  const url = new URL(`${FACEBOOK_GRAPH_BASE}/${INSTAGRAM_API_VERSION}/oauth/access_token`);
  url.searchParams.set('grant_type', 'fb_exchange_token');
  url.searchParams.set('client_id', params.appId);
  url.searchParams.set('client_secret', params.appSecret);
  url.searchParams.set('fb_exchange_token', params.shortLivedToken);

  const response = await fetch(url.toString(), { method: 'GET' });
  return parseInstagramResponse<InstagramLongLivedTokenResponse>(response);
}

export async function fetchInstagramProfile(
  accessToken: string,
): Promise<InstagramProfileResponse> {
  const url = new URL(`${INSTAGRAM_GRAPH_BASE}/${INSTAGRAM_API_VERSION}/me`);
  url.searchParams.set(
    'fields',
    'user_id,username,name,account_type,profile_picture_url',
  );
  url.searchParams.set('access_token', accessToken);

  const response = await fetch(url.toString(), { method: 'GET' });
  return parseInstagramResponse<InstagramProfileResponse>(response);
}

export async function fetchFacebookInstagramProfileById(params: {
  igUserId: string;
  accessToken: string;
}): Promise<InstagramProfileResponse> {
  const url = new URL(
    `${FACEBOOK_GRAPH_BASE}/${INSTAGRAM_API_VERSION}/${encodeURIComponent(params.igUserId)}`,
  );
  url.searchParams.set('fields', 'id,username,name,profile_picture_url');
  url.searchParams.set('access_token', params.accessToken);

  const response = await fetch(url.toString(), { method: 'GET' });
  return parseInstagramResponse<InstagramProfileResponse>(response);
}

export interface DiscoverFacebookInstagramResult {
  accounts: DiscoveredFacebookInstagramAccount[];
  diagnostic: string | null;
}

export async function discoverInstagramAccountsViaFacebook(
  accessToken: string,
): Promise<DiscoverFacebookInstagramResult> {
  const diagnostics: string[] = [];
  const discoveredMap = new Map<string, DiscoveredFacebookInstagramAccount>();

  // 1. Facebook Login: Pages linked to Instagram Business or Creator accounts
  try {
    const pagesUrl = new URL(`${FACEBOOK_GRAPH_BASE}/${INSTAGRAM_API_VERSION}/me/accounts`);
    pagesUrl.searchParams.set(
      'fields',
      'id,name,instagram_business_account{id,username,name,profile_picture_url},connected_instagram_account{id,username,name,profile_picture_url}',
    );
    pagesUrl.searchParams.set('limit', '100');
    pagesUrl.searchParams.set('access_token', accessToken);
    const pagesRes = await fetch(pagesUrl.toString(), { method: 'GET' });
    const pagesData = await parseInstagramResponse<{
      data?: Array<{
        id: string;
        name?: string;
        instagram_business_account?: {
          id: string;
          username?: string;
          name?: string;
          profile_picture_url?: string;
        };
        connected_instagram_account?: {
          id: string;
          username?: string;
          name?: string;
          profile_picture_url?: string;
        };
      }>;
    }>(pagesRes);

    const pages = pagesData.data ?? [];
    for (const page of pages) {
      const ig = page.instagram_business_account ?? page.connected_instagram_account;
      if (!ig?.id) continue;
      if (!discoveredMap.has(ig.id)) {
        discoveredMap.set(ig.id, {
          igUserId: ig.id,
          username: ig.username ?? null,
          name: ig.name ?? null,
          profilePictureUrl: ig.profile_picture_url ?? null,
          pageId: page.id,
          pageName: page.name ?? null,
        });
      }
    }

    if (discoveredMap.size === 0) {
      if (pages.length === 0) {
        diagnostics.push(
          'Meta devolvió 0 Páginas de Facebook en /me/accounts (verifica haber marcado tu Página en el diálogo de permisos y tener rol de Administrador).',
        );
      } else {
        const names = pages.map((p) => p.name || p.id).join(', ');
        diagnostics.push(
          `Se encontraron ${pages.length} Página(s) (${names}), pero ninguna devolvió instagram_business_account ni connected_instagram_account (vincula tu cuenta profesional de Instagram a la Página en Instagram → Editar perfil → Página).`,
        );
      }
    }
  } catch (err) {
    diagnostics.push(
      `/me/accounts falló: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  // 2. Unified Login (SUAT): assigned_instagram_accounts
  if (discoveredMap.size === 0) {
    try {
      const assignedUrl = new URL(
        `${FACEBOOK_GRAPH_BASE}/${INSTAGRAM_API_VERSION}/me/assigned_instagram_accounts`,
      );
      assignedUrl.searchParams.set('fields', 'id,username,name,profile_picture_url');
      assignedUrl.searchParams.set('limit', '100');
      assignedUrl.searchParams.set('access_token', accessToken);
      const assignedRes = await fetch(assignedUrl.toString(), { method: 'GET' });
      const assignedData = await parseInstagramResponse<{
        data?: Array<{
          id: string;
          username?: string;
          name?: string;
          profile_picture_url?: string;
        }>;
      }>(assignedRes);

      for (const item of assignedData.data ?? []) {
        if (!item?.id || discoveredMap.has(item.id)) continue;
        discoveredMap.set(item.id, {
          igUserId: item.id,
          username: item.username ?? null,
          name: item.name ?? null,
          profilePictureUrl: item.profile_picture_url ?? null,
          pageId: null,
          pageName: null,
        });
      }
    } catch (err) {
      diagnostics.push(
        `/me/assigned_instagram_accounts falló: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  const accounts = Array.from(discoveredMap.values());
  return {
    accounts,
    diagnostic: accounts.length === 0 ? diagnostics.join(' | ') || null : null,
  };
}

export async function createInstagramMediaContainer(params: {
  igUserId: string;
  accessToken: string;
  payload: Record<string, string | boolean>;
  apiBase?: string;
}): Promise<{ id: string }> {
  const base = params.apiBase ?? FACEBOOK_GRAPH_BASE;
  const url = `${base}/${INSTAGRAM_API_VERSION}/${encodeURIComponent(params.igUserId)}/media`;
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(params.payload)) {
    body.set(key, String(value));
  }
  body.set('access_token', params.accessToken);

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  return parseInstagramResponse<{ id: string }>(response);
}

export async function getInstagramContainerStatus(params: {
  containerId: string;
  accessToken: string;
  apiBase?: string;
}): Promise<InstagramContainerStatusResponse> {
  const base = params.apiBase ?? FACEBOOK_GRAPH_BASE;
  const url = new URL(
    `${base}/${INSTAGRAM_API_VERSION}/${encodeURIComponent(params.containerId)}`,
  );
  url.searchParams.set('fields', 'id,status_code,status');
  url.searchParams.set('access_token', params.accessToken);

  const response = await fetch(url.toString(), { method: 'GET' });
  return parseInstagramResponse<InstagramContainerStatusResponse>(response);
}

export async function publishInstagramMediaContainer(params: {
  igUserId: string;
  creationId: string;
  accessToken: string;
  apiBase?: string;
}): Promise<{ id: string }> {
  const base = params.apiBase ?? FACEBOOK_GRAPH_BASE;
  const url = `${base}/${INSTAGRAM_API_VERSION}/${encodeURIComponent(params.igUserId)}/media_publish`;
  const body = new URLSearchParams({
    creation_id: params.creationId,
    access_token: params.accessToken,
  });

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  return parseInstagramResponse<{ id: string }>(response);
}

export async function fetchInstagramMediaPermalink(params: {
  mediaId: string;
  accessToken: string;
  apiBase?: string;
}): Promise<string | null> {
  try {
    const base = params.apiBase ?? FACEBOOK_GRAPH_BASE;
    const url = new URL(
      `${base}/${INSTAGRAM_API_VERSION}/${encodeURIComponent(params.mediaId)}`,
    );
    url.searchParams.set('fields', 'permalink');
    url.searchParams.set('access_token', params.accessToken);
    const response = await fetch(url.toString(), { method: 'GET' });
    const data = await parseInstagramResponse<{ permalink?: string }>(response);
    return data.permalink ?? null;
  } catch {
    return null;
  }
}
