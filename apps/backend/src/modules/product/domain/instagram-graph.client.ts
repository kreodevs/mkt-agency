export const INSTAGRAM_API_VERSION = 'v22.0';
export const INSTAGRAM_OAUTH_AUTHORIZE_URL = 'https://www.instagram.com/oauth/authorize';
export const INSTAGRAM_OAUTH_TOKEN_URL = 'https://api.instagram.com/oauth/access_token';
export const INSTAGRAM_GRAPH_BASE = 'https://graph.instagram.com';

export const INSTAGRAM_DEFAULT_SCOPES = [
  'instagram_business_basic',
  'instagram_business_content_publish',
] as const;

export interface InstagramShortLivedTokenResponse {
  access_token: string;
  user_id: string | number;
  permissions?: string;
}

export interface InstagramLongLivedTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

export interface InstagramProfileResponse {
  id?: string;
  user_id?: string;
  username?: string;
  name?: string;
  account_type?: string;
  profile_picture_url?: string;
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

async function parseInstagramResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    if (!response.ok) {
      throw new InstagramGraphError(
        `Error HTTP ${response.status} desde Instagram API: ${text.slice(0, 200)}`,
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
      `Error HTTP ${response.status} desde Instagram API`;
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

export async function createInstagramMediaContainer(params: {
  igUserId: string;
  accessToken: string;
  payload: Record<string, string | boolean>;
}): Promise<{ id: string }> {
  const url = `${INSTAGRAM_GRAPH_BASE}/${INSTAGRAM_API_VERSION}/${encodeURIComponent(params.igUserId)}/media`;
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
}): Promise<InstagramContainerStatusResponse> {
  const url = new URL(
    `${INSTAGRAM_GRAPH_BASE}/${INSTAGRAM_API_VERSION}/${encodeURIComponent(params.containerId)}`,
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
}): Promise<{ id: string }> {
  const url = `${INSTAGRAM_GRAPH_BASE}/${INSTAGRAM_API_VERSION}/${encodeURIComponent(params.igUserId)}/media_publish`;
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
}): Promise<string | null> {
  try {
    const url = new URL(
      `${INSTAGRAM_GRAPH_BASE}/${INSTAGRAM_API_VERSION}/${encodeURIComponent(params.mediaId)}`,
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
