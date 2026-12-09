import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Copy,
  ExternalLink,
  Instagram,
  KeyRound,
  RefreshCw,
  Unlink,
} from 'lucide-react';
import { Button } from '@/components/atoms/Button';
import { InputText } from '@/components/atoms/InputText';
import { Select } from '@/components/atoms/Select';
import { StatusPill } from '@/components/atoms/StatusPill';
import { Card } from '@/components/molecules/Card';
import { toast } from '@/components/molecules/Sonner';
import { ApiError } from '@/services/api';
import {
  connectProductInstagramManual,
  disconnectProductInstagram,
  getProductInstagramStatus,
  refreshProductInstagramToken,
  selectProductInstagramAccount,
  startProductInstagramOAuth,
  updateProductInstagramAppConfig,
} from '@/services/products';
import type { InstagramAuthProvider } from '@/types/product';

interface ProductInstagramPanelProps {
  productId: string;
}

const PROVIDER_OPTIONS: Array<{ value: InstagramAuthProvider; label: string }> = [
  {
    value: 'facebook_login',
    label: 'Instagram API with Facebook Login (Meta App + Página vinculada)',
  },
  {
    value: 'unified_login',
    label: 'Instagram API with Unified Login (Meta App + Config ID)',
  },
  {
    value: 'instagram_login',
    label: 'Instagram API with Instagram Login (sin Página de Facebook)',
  },
];

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function ProductInstagramPanel({ productId }: ProductInstagramPanelProps) {
  const queryClient = useQueryClient();

  const statusQuery = useQuery({
    queryKey: ['product-instagram', productId],
    queryFn: () => getProductInstagramStatus(productId),
    enabled: Boolean(productId),
  });

  const [authProvider, setAuthProvider] = useState<InstagramAuthProvider>('facebook_login');
  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [loginConfigId, setLoginConfigId] = useState('');
  const [showManualForm, setShowManualForm] = useState(false);
  const [showAccountSwitcher, setShowAccountSwitcher] = useState(false);
  const [manualToken, setManualToken] = useState('');
  const [manualIgUserId, setManualIgUserId] = useState('');

  useEffect(() => {
    const data = statusQuery.data;
    if (!data) return;
    setAuthProvider(data.authProvider ?? 'facebook_login');
    setAppId(data.appId ?? '');
    setLoginConfigId(data.loginConfigId ?? '');
  }, [statusQuery.data]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['product-instagram', productId] });
    void queryClient.invalidateQueries({ queryKey: ['publication-inbox'] });
  };

  const saveAppConfigMutation = useMutation({
    mutationFn: () =>
      updateProductInstagramAppConfig(productId, {
        authProvider,
        appId: appId.trim(),
        ...(appSecret.trim() ? { appSecret: appSecret.trim() } : {}),
        loginConfigId: loginConfigId.trim(),
      }),
    onSuccess: () => {
      setAppSecret('');
      invalidate();
      toast.success('Credenciales de Meta/Instagram App guardadas');
    },
    onError: (error) => {
      toast.error(
        error instanceof ApiError ? error.message : 'No se pudieron guardar las credenciales',
      );
    },
  });

  const startOAuthMutation = useMutation({
    mutationFn: () => startProductInstagramOAuth(productId),
    onSuccess: ({ authorizeUrl }) => {
      window.location.assign(authorizeUrl);
    },
    onError: (error) => {
      toast.error(
        error instanceof ApiError
          ? error.message
          : 'No se pudo iniciar la conexión con Instagram',
      );
    },
  });

  const manualConnectMutation = useMutation({
    mutationFn: () =>
      connectProductInstagramManual(productId, {
        accessToken: manualToken.trim(),
        ...(manualIgUserId.trim() ? { igUserId: manualIgUserId.trim() } : {}),
      }),
    onSuccess: (data) => {
      setManualToken('');
      setManualIgUserId('');
      setShowManualForm(false);
      invalidate();
      toast.success(
        data.status === 'pending_selection'
          ? 'Token validado — selecciona qué cuenta de Instagram vincular a este producto'
          : data.username
            ? `Cuenta @${data.username} conectada correctamente`
            : 'Cuenta de Instagram conectada correctamente',
      );
    },
    onError: (error) => {
      toast.error(
        error instanceof ApiError ? error.message : 'No se pudo conectar el token manual',
      );
    },
  });

  const selectAccountMutation = useMutation({
    mutationFn: (igUserId: string) => selectProductInstagramAccount(productId, igUserId),
    onSuccess: (updated) => {
      setShowAccountSwitcher(false);
      invalidate();
      toast.success(
        updated.username
          ? `Cuenta @${updated.username} asignada a este producto`
          : 'Cuenta de Instagram asignada a este producto',
      );
    },
    onError: (error) => {
      toast.error(
        error instanceof ApiError ? error.message : 'No se pudo seleccionar la cuenta',
      );
    },
  });

  const refreshTokenMutation = useMutation({
    mutationFn: () => refreshProductInstagramToken(productId),
    onSuccess: () => {
      invalidate();
      toast.success('Token de Instagram renovado por 60 días');
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'No se pudo renovar el token');
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: () => disconnectProductInstagram(productId, false),
    onSuccess: () => {
      invalidate();
      toast.message('Cuenta de Instagram desconectada');
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'No se pudo desconectar');
    },
  });

  const data = statusQuery.data;

  const onSaveAppConfig = (event: FormEvent) => {
    event.preventDefault();
    if (!appId.trim()) {
      toast.error('Ingresa el App ID');
      return;
    }
    if (!data?.hasAppSecret && !appSecret.trim()) {
      toast.error('Ingresa el App Secret');
      return;
    }
    if (authProvider === 'unified_login' && !loginConfigId.trim()) {
      toast.error('Unified Login requiere el Config ID de Facebook Login for Business');
      return;
    }
    saveAppConfigMutation.mutate();
  };

  const onConnectManual = (event: FormEvent) => {
    event.preventDefault();
    if (!manualToken.trim()) {
      toast.error('Ingresa un Access Token válido de Meta/Instagram');
      return;
    }
    manualConnectMutation.mutate();
  };

  const copyRedirectUri = () => {
    if (!data?.redirectUri) return;
    void navigator.clipboard.writeText(data.redirectUri);
    toast.success('Redirect URI copiada al portapapeles');
  };

  const statusPill = () => {
    if (!data) return null;
    if (data.connected) {
      return (
        <StatusPill status="success" size="sm">
          Conectada
        </StatusPill>
      );
    }
    if (data.status === 'pending_selection') {
      return (
        <StatusPill status="warning" size="sm">
          Seleccionar cuenta
        </StatusPill>
      );
    }
    if (data.status === 'token_expired') {
      return (
        <StatusPill status="warning" size="sm">
          Token expirado
        </StatusPill>
      );
    }
    if (data.status === 'error') {
      return (
        <StatusPill status="error" size="sm">
          Error de conexión
        </StatusPill>
      );
    }
    return (
      <StatusPill status="neutral" size="sm">
        Sin conectar
      </StatusPill>
    );
  };

  const providerHelperText =
    authProvider === 'facebook_login'
      ? 'En Meta for Developers → App settings → Basic copia tu App ID y App Secret. En Facebook Login for Business → Settings agrega la Redirect URI de abajo.'
      : authProvider === 'unified_login'
        ? 'En Meta for Developers → App settings → Basic copia App ID y App Secret, y desde API setup with Unified login / Configurations copia el Config ID.'
        : 'En Meta for Developers → Instagram → API setup with Instagram login copia el Instagram App ID y App Secret y agrega la Redirect URI.';

  return (
    <Card title="Instagram del producto">
      <div className="space-y-5">
        <p className="text-xs text-[var(--foreground-muted)]">
          Conecta la cuenta profesional (Business o Creator) de Instagram para este producto y
          publica piezas aprobadas con un clic desde la bandeja.
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Instagram className="h-5 w-5 text-[var(--primary)]" />
            <span className="text-sm font-medium text-[var(--foreground)]">
              Instagram Platform
            </span>
            {statusPill()}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`/products/${productId}/instagram-guide`}>
              <Button type="button" size="sm" variant="outline" className="gap-1.5">
                <BookOpen className="h-3.5 w-3.5" />
                Manual de conexión
              </Button>
            </Link>
            {data?.connected && (
              <>
                {(data.availableAccounts?.length ?? 0) > 1 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowAccountSwitcher((prev) => !prev)}
                  >
                    {showAccountSwitcher ? 'Ocultar cuentas' : 'Cambiar cuenta'}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={refreshTokenMutation.isPending}
                  onClick={() => refreshTokenMutation.mutate()}
                  className="gap-1.5"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Renovar token
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={disconnectMutation.isPending}
                  onClick={() => disconnectMutation.mutate()}
                  className="gap-1.5"
                >
                  <Unlink className="h-3.5 w-3.5" />
                  Desconectar
                </Button>
              </>
            )}
          </div>
        </div>

        {data?.connected && (
          <div className="flex flex-wrap items-center gap-4 rounded-[var(--radius-md)] border border-[var(--success)]/30 bg-[var(--success)]/5 p-4">
            {data.profilePictureUrl ? (
              <img
                src={data.profilePictureUrl}
                alt={data.username ?? 'Instagram'}
                className="h-12 w-12 rounded-full border border-[var(--border)] object-cover"
              />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--primary)]/10 text-[var(--primary)]">
                <Instagram className="h-6 w-6" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
                <span className="font-semibold text-[var(--foreground)]">
                  {data.username ? `@${data.username}` : data.igUserId}
                </span>
                {data.accountType && (
                  <span className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] uppercase text-[var(--foreground-muted)]">
                    {data.accountType}
                  </span>
                )}
                <span className="rounded bg-[var(--surface-muted)] px-1.5 py-0.5 text-[11px] text-[var(--foreground-muted)]">
                  {data.connectionMode === 'manual' ? 'Token manual' : 'OAuth'}
                </span>
              </div>
              {data.name && (
                <p className="text-xs text-[var(--foreground-muted)]">{data.name}</p>
              )}
              {data.facebookPageName && (
                <p className="text-xs text-[var(--foreground-muted)]">
                  Página vinculada: {data.facebookPageName}
                </p>
              )}
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--foreground-muted)]">
                <span>Conectada: {formatDate(data.connectedAt)}</span>
                <span>Expira: {formatDate(data.tokenExpiresAt)}</span>
                <span>Última publicación: {formatDate(data.lastPublishedAt)}</span>
              </div>
            </div>
          </div>
        )}

        {data &&
          (data.status === 'pending_selection' ||
            (showAccountSwitcher && (data.availableAccounts?.length ?? 0) > 1)) && (
          <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--primary)]/35 bg-[var(--primary)]/5 p-4">
            <div>
              <h4 className="text-sm font-semibold text-[var(--foreground)]">
                Elige la cuenta de Instagram para este producto
              </h4>
              <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                Se encontraron {data.availableAccounts.length} cuentas profesionales autorizadas.
                Selecciona cuál corresponde a este producto:
              </p>
            </div>
            <div className="space-y-2">
              {data.availableAccounts.map((candidate) => {
                const isCurrent = data.connected && data.igUserId === candidate.igUserId;
                return (
                  <div
                    key={candidate.igUserId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] p-3"
                  >
                    <div className="flex items-center gap-3">
                      {candidate.profilePictureUrl ? (
                        <img
                          src={candidate.profilePictureUrl}
                          alt={candidate.username ?? candidate.igUserId}
                          className="h-10 w-10 rounded-full border border-[var(--border)] object-cover"
                        />
                      ) : (
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--primary)]/10 text-[var(--primary)]">
                          <Instagram className="h-5 w-5" />
                        </div>
                      )}
                      <div>
                        <p className="text-sm font-semibold text-[var(--foreground)]">
                          {candidate.username ? `@${candidate.username}` : candidate.igUserId}
                        </p>
                        <p className="text-xs text-[var(--foreground-muted)]">
                          {[candidate.name, candidate.pageName ? `Página: ${candidate.pageName}` : null]
                            .filter(Boolean)
                            .join(' · ') || `ID: ${candidate.igUserId}`}
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={isCurrent ? 'outline' : 'default'}
                      disabled={isCurrent}
                      loading={
                        selectAccountMutation.isPending &&
                        selectAccountMutation.variables === candidate.igUserId
                      }
                      onClick={() => selectAccountMutation.mutate(candidate.igUserId)}
                    >
                      {isCurrent ? 'Cuenta actual' : 'Usar esta cuenta'}
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {data?.lastError && (
          <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--danger)]/30 bg-[var(--danger)]/5 p-3 text-xs text-[var(--danger)]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Último error: {data.lastError}</span>
          </div>
        )}

        <form
          onSubmit={onSaveAppConfig}
          className="space-y-4 rounded-[var(--radius-md)] border border-[var(--border)] p-4"
        >
          <div>
            <h4 className="text-sm font-semibold text-[var(--foreground)]">
              1. Credenciales de Meta / Instagram App (por producto)
            </h4>
            <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">{providerHelperText}</p>
          </div>

          <Select
            label="Flujo de conexión"
            value={authProvider}
            onChange={(e) => setAuthProvider(e.target.value as InstagramAuthProvider)}
            options={PROVIDER_OPTIONS}
          />

          {data?.redirectUri && (
            <div className="space-y-1">
              <label className="text-xs font-medium text-[var(--foreground)]">
                Valid OAuth Redirect URI (copiar en Meta Developers)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={data.redirectUri}
                  className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 font-mono text-xs text-[var(--foreground)]"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={copyRedirectUri}
                  className="shrink-0 gap-1.5"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copiar
                </Button>
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <InputText
              label={authProvider === 'instagram_login' ? 'Instagram App ID' : 'Meta App ID'}
              placeholder="Ej. 123456789012345"
              value={appId}
              onChange={(e) => setAppId(e.target.value)}
            />
            <InputText
              label={
                data?.hasAppSecret
                  ? 'App Secret (guardado — deja vacío para conservar)'
                  : 'App Secret'
              }
              type="password"
              placeholder={data?.hasAppSecret ? '••••••••••••••••' : 'App Secret'}
              value={appSecret}
              onChange={(e) => setAppSecret(e.target.value)}
            />
          </div>

          {authProvider !== 'instagram_login' && (
            <InputText
              label={
                authProvider === 'unified_login'
                  ? 'Configuration ID (obligatorio en Unified Login)'
                  : 'Configuration ID (opcional — solo si creaste una configuración en Facebook Login for Business)'
              }
              placeholder="Ej. 987654321098765"
              value={loginConfigId}
              onChange={(e) => setLoginConfigId(e.target.value)}
            />
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              size="sm"
              variant="outline"
              loading={saveAppConfigMutation.isPending}
            >
              Guardar credenciales
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!data?.appConfigured}
              loading={startOAuthMutation.isPending}
              onClick={() => startOAuthMutation.mutate()}
              className="gap-1.5"
            >
              <ExternalLink className="h-4 w-4" />
              {data?.connected ? 'Reconectar con Instagram' : 'Conectar con Instagram'}
            </Button>
          </div>
        </form>

        <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[var(--foreground-muted)]" />
              <span className="text-xs font-medium text-[var(--foreground)]">
                Conexión manual con Access Token (Graph API Explorer / pruebas)
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setShowManualForm((prev) => !prev)}
            >
              {showManualForm ? 'Ocultar' : 'Usar token manual'}
            </Button>
          </div>

          {showManualForm && (
            <form onSubmit={onConnectManual} className="mt-3 space-y-3">
              <p className="text-xs text-[var(--foreground-muted)]">
                Puedes generar un token de prueba desde Graph API Explorer con los permisos
                instagram_basic, instagram_content_publish y pages_show_list. El sistema detectará
                automáticamente la cuenta profesional vinculada y guardará el token cifrado.
              </p>
              <InputText
                label="Meta / Instagram Access Token"
                type="password"
                placeholder="EAA... o IGAA..."
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                required
              />
              <InputText
                label="Instagram Business Account ID (opcional — se detecta automáticamente)"
                placeholder="Ej. 17841400000000000"
                value={manualIgUserId}
                onChange={(e) => setManualIgUserId(e.target.value)}
              />
              <Button type="submit" size="sm" loading={manualConnectMutation.isPending}>
                Validar y conectar cuenta
              </Button>
            </form>
          )}
        </div>
      </div>
    </Card>
  );
}

export default ProductInstagramPanel;
