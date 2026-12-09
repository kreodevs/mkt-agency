import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Copy,
  ExternalLink,
  Instagram,
  KeyRound,
  Layers,
  Send,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { Button } from '@/components/atoms/Button';
import { StatusPill } from '@/components/atoms/StatusPill';
import { PageHeader } from '@/components/molecules/PageHeader';
import { Card } from '@/components/molecules/Card';
import { toast } from '@/components/molecules/Sonner';

function CopyableField({ label, value }: { label: string; value: string }) {
  const handleCopy = () => {
    void navigator.clipboard.writeText(value);
    toast.success(`${label} copiado al portapapeles`);
  };

  return (
    <div className="space-y-1">
      <label className="text-xs font-medium text-[var(--foreground)]">{label}</label>
      <div className="flex items-center gap-2">
        <input
          type="text"
          readOnly
          value={value}
          className="w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 font-mono text-xs text-[var(--foreground)]"
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={handleCopy}
          className="shrink-0 gap-1.5"
        >
          <Copy className="h-3.5 w-3.5" />
          Copiar
        </Button>
      </div>
    </div>
  );
}

export default function ProductInstagramManualPage() {
  const { id: productId } = useParams();
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://mkt-agency.kreoint.mx';
  const domain =
    typeof window !== 'undefined' ? window.location.hostname : 'mkt-agency.kreoint.mx';
  const redirectUri = `${origin.replace(/\/$/, '')}/api/v1/products/instagram/oauth/callback`;
  const backPath = productId ? `/products/${productId}#instagram` : '/products';
  const backLabel = productId ? 'Volver al producto' : 'Ir a Productos';

  return (
    <DashboardShell>
      <PageHeader
        title="Manual de conexión de Instagram por producto"
        description="Guía paso a paso para vincular una cuenta profesional de Instagram a cada producto y publicar piezas aprobadas con un clic."
        actions={
          <div className="flex flex-wrap gap-2">
            <a
              href="https://developers.facebook.com/apps"
              target="_blank"
              rel="noreferrer"
            >
              <Button variant="outline" className="gap-2">
                <ExternalLink className="h-4 w-4" />
                Meta for Developers
              </Button>
            </a>
            <Link to={backPath}>
              <Button className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                {backLabel}
              </Button>
            </Link>
          </div>
        }
      />

      <div className="space-y-6">
        {/* Resumen rápido y valores copiables */}
        <Card title="Datos rápidos para copiar en Meta for Developers">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--foreground-muted)]">
              <BookOpen className="h-4 w-4 text-[var(--primary)]" />
              <span>
                Cada producto puede tener conectada <strong>1 cuenta profesional de Instagram</strong>.
                Puedes reutilizar el mismo <strong>App ID</strong> y <strong>App Secret</strong> en
                varios productos.
              </span>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <CopyableField label="Valid OAuth Redirect URI" value={redirectUri} />
              <CopyableField label="App Domain (App settings → Basic)" value={domain} />
            </div>
          </div>
        </Card>

        {/* Requisitos previos */}
        <Card title="Requisitos previos">
          <ul className="space-y-2.5 text-sm text-[var(--foreground)]">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]" />
              <span>
                La cuenta de Instagram debe ser <strong>Profesional (Business o Creator)</strong>.
                Las cuentas personales no permiten publicación por API.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]" />
              <span>
                Para <strong>Facebook Login</strong> (recomendado si no usas Business Portfolio): la
                cuenta profesional de Instagram debe estar <strong>vinculada a una Página de Facebook</strong>{' '}
                (desde la app de Instagram → <em>Editar perfil → Página</em>).
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]" />
              <span>
                Para <strong>Unified Login</strong>: necesitas un <strong>Business Portfolio</strong>{' '}
                activo en Meta y crear un <strong>Configuration ID</strong> en{' '}
                <em>Facebook Login for Business</em>.
              </span>
            </li>
          </ul>
        </Card>

        {/* Paso 1 */}
        <Card title="Paso 1 — Crear la App en Meta for Developers">
          <ol className="list-decimal space-y-2.5 pl-5 text-sm text-[var(--foreground)]">
            <li>
              Entra a{' '}
              <a
                href="https://developers.facebook.com/apps"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-[var(--primary)] underline-offset-2 hover:underline"
              >
                developers.facebook.com/apps
              </a>{' '}
              y haz clic en <strong>Create App</strong>.
            </li>
            <li>
              En <strong>App details</strong>, escribe un nombre descriptivo (ej.{' '}
              <code>MKT Agency Publications</code>) y tu correo de contacto.
            </li>
            <li>
              En <strong>Use cases</strong>, filtra por <strong>Content management</strong> (o{' '}
              <strong>All</strong>) y selecciona únicamente{' '}
              <strong>Manage messaging &amp; content on Instagram</strong>.
              <p className="mt-1 text-xs text-[var(--foreground-muted)]">
                Nota: No necesitas marcar <em>Manage everything on your Page</em> (ese es solo para
                publicar en Páginas de Facebook).
              </p>
            </li>
            <li>
              En <strong>Business</strong>, selecciona tu Business Portfolio si tienes uno, o elige{' '}
              <strong>I don&apos;t want to connect a business portfolio yet</strong> para empezar con
              Facebook Login.
            </li>
            <li>
              Completa el asistente y haz clic en <strong>Go to dashboard</strong>.
            </li>
          </ol>
        </Card>

        {/* Paso 2 */}
        <Card title="Paso 2 — Configurar permisos, Redirect URI y credenciales">
          <div className="space-y-4 text-sm text-[var(--foreground)]">
            <div>
              <div className="mb-1.5 flex items-center gap-2">
                <StatusPill status="neutral" size="sm">
                  2.1 Permisos
                </StatusPill>
                <span className="font-semibold">Use cases → Customize → API setup with Facebook login</span>
              </div>
              <p className="text-xs text-[var(--foreground-muted)]">
                En <strong>1. Add required permissions</strong> agrega estos permisos para publicación:
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[
                  'instagram_basic',
                  'instagram_content_publish',
                  'pages_read_engagement',
                  'pages_show_list',
                  'business_management',
                ].map((perm) => (
                  <code
                    key={perm}
                    className="rounded bg-[var(--surface-muted)] px-2 py-0.5 text-xs text-[var(--foreground)]"
                  >
                    {perm}
                  </code>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center gap-2">
                <StatusPill status="neutral" size="sm">
                  2.2 OAuth
                </StatusPill>
                <span className="font-semibold">Facebook Login for Business → Settings</span>
              </div>
              <ul className="list-disc space-y-1 pl-5 text-xs text-[var(--foreground-muted)]">
                <li>
                  Deja activos: <strong>Client OAuth login</strong>, <strong>Web OAuth login</strong>,{' '}
                  <strong>Enforce HTTPS</strong> y <strong>Use Strict Mode for redirect URIs</strong>.
                </li>
                <li>
                  Deja apagado <strong>Login with the JavaScript SDK</strong>.
                </li>
                <li>
                  En <strong>Valid OAuth Redirect URIs</strong> pega <code>{redirectUri}</code> y
                  haz clic en <strong>Save Changes</strong>.
                </li>
              </ul>
            </div>

            <div>
              <div className="mb-1.5 flex items-center gap-2">
                <StatusPill status="neutral" size="sm">
                  2.3 Credenciales
                </StatusPill>
                <span className="font-semibold">App settings → Basic</span>
              </div>
              <ul className="list-disc space-y-1 pl-5 text-xs text-[var(--foreground-muted)]">
                <li>
                  En <strong>App domains</strong> escribe <code>{domain}</code> y guarda.
                </li>
                <li>
                  Copia el <strong>App ID</strong> y haz clic en <strong>Show</strong> para copiar el{' '}
                  <strong>App Secret</strong>.
                </li>
              </ul>
            </div>
          </div>
        </Card>

        {/* Paso 3 */}
        <Card title="Paso 3 — Conectar la cuenta en el producto (y cómo conectar varias cuentas)">
          <div className="space-y-4 text-sm text-[var(--foreground)]">
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                Entra a <strong>Productos → [Tu producto] → sección Instagram del producto</strong>.
              </li>
              <li>
                Selecciona el flujo (por defecto{' '}
                <strong>Instagram API with Facebook Login</strong>), pega el <strong>Meta App ID</strong>{' '}
                y el <strong>App Secret</strong> y haz clic en <strong>Guardar credenciales</strong>.
              </li>
              <li>
                Haz clic en <strong>Conectar con Instagram</strong> para autorizar en Meta.
              </li>
            </ol>

            <div className="rounded-[var(--radius-md)] border border-[var(--primary)]/25 bg-[var(--primary)]/5 p-3.5">
              <div className="flex items-start gap-2.5">
                <Layers className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-[var(--foreground)]">
                    Tip clave cuando manejas más de una cuenta de Instagram
                  </p>
                  <p className="text-[var(--foreground-muted)]">
                    Si administras varias cuentas desde tu mismo usuario de Facebook, en el diálogo
                    de autorización de Facebook haz clic en <strong>Editar acceso</strong> (
                    <em>Edit access</em>) y <strong>marca únicamente la Página y la cuenta de Instagram
                    que corresponden a este producto</strong>. Puedes repetir esto en cada producto
                    reutilizando el mismo App ID y App Secret.
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border)] p-3.5">
              <div className="flex items-start gap-2.5">
                <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[var(--foreground-muted)]" />
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-[var(--foreground)]">
                    Opción alternativa: Token manual para pruebas rápidas
                  </p>
                  <p className="text-[var(--foreground-muted)]">
                    En el panel del producto puedes abrir <strong>Usar token manual</strong> y pegar
                    un token generado en <strong>Graph API Explorer</strong> con los permisos{' '}
                    <code>instagram_basic</code>, <code>instagram_content_publish</code> y{' '}
                    <code>pages_show_list</code>. La plataforma validará la cuenta en vivo y cifrará
                    el token con AES-256-GCM.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* Paso 4 */}
        <Card title="Paso 4 — Publicar con aprobación humana">
          <div className="space-y-3 text-sm text-[var(--foreground)]">
            <div className="flex items-start gap-2.5">
              <Send className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
              <p>
                El sistema <strong>nunca publica en Instagram automáticamente</strong>. Toda
                publicación requiere aprobación humana en 2 pasos:
              </p>
            </div>
            <ol className="list-decimal space-y-1.5 pl-5 text-xs text-[var(--foreground-muted)]">
              <li>
                En la <strong>Bandeja de publicación</strong>, revisa la pieza generada para
                Instagram y haz clic en <strong>Aprobar</strong>.
              </li>
              <li>
                En la pieza aprobada aparecerá el botón <strong>Publicar</strong> con el ícono de
                Instagram.
              </li>
              <li>
                Al hacer clic se abre el <strong>diálogo de confirmación</strong> mostrando la cuenta
                destino (<code>@usuario</code>), el formato detectado (<strong>Post en Feed</strong>,{' '}
                <strong>Carrusel</strong> hasta 10 slides, <strong>Story 9:16</strong> o{' '}
                <strong>Reel / Video</strong>), la vista previa y el caption.
              </li>
              <li>
                Al pulsar <strong>Confirmar y publicar</strong>, el contenido se publica en vivo en
                Instagram y la pieza queda marcada automáticamente como <strong>Publicado</strong>.
              </li>
            </ol>
          </div>
        </Card>

        {/* Paso 5 */}
        <Card title="Modo Desarrollo vs Producción (clientes externos)">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-4">
              <div className="mb-2 flex items-center gap-2">
                <Instagram className="h-4 w-4 text-[var(--primary)]" />
                <h4 className="text-sm font-semibold text-[var(--foreground)]">
                  Modo Desarrollo (Unpublished)
                </h4>
              </div>
              <ul className="list-disc space-y-1.5 pl-4 text-xs text-[var(--foreground-muted)]">
                <li>
                  Funciona inmediatamente con <strong>todas tus propias cuentas profesionales</strong>.
                </li>
                <li>
                  Para conectar cuentas de otras personas o clientes sin publicar la app, agrégalos en{' '}
                  <strong>App roles → Roles → Add People → Tester</strong> y pídeles aceptar la
                  invitación.
                </li>
              </ul>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-4">
              <div className="mb-2 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[var(--success)]" />
                <h4 className="text-sm font-semibold text-[var(--foreground)]">
                  Modo Público (Live + App Review)
                </h4>
              </div>
              <ul className="list-disc space-y-1.5 pl-4 text-xs text-[var(--foreground-muted)]">
                <li>
                  Necesario solo cuando quieras que cualquier cliente externo conecte su cuenta sin
                  ser Tester.
                </li>
                <li>
                  Requiere llenar <strong>Privacy policy URL</strong>,{' '}
                  <strong>User data deletion URL</strong>, <strong>App icon</strong> y aprobar el{' '}
                  <em>App Review</em> de <code>instagram_basic</code> e{' '}
                  <code>instagram_content_publish</code>.
                </li>
              </ul>
            </div>
          </div>
        </Card>

        {/* Troubleshooting */}
        <Card title="Solución de problemas frecuentes">
          <div className="space-y-3 text-xs text-[var(--foreground-muted)]">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" />
              <p>
                <strong className="text-[var(--foreground)]">
                  &ldquo;No se encontró ninguna cuenta profesional de Instagram vinculada&rdquo;:
                </strong>{' '}
                verifica que la cuenta de Instagram sea Business/Creator, esté vinculada a una Página
                de Facebook y que hayas marcado esa Página en el diálogo de permisos.
              </p>
            </div>
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" />
              <p>
                <strong className="text-[var(--foreground)]">Token expirado:</strong> los tokens de
                larga duración duran 60 días y se renuevan automáticamente al publicar si faltan
                menos de 7 días. Si expiró por inactividad, usa <strong>Renovar token</strong> o{' '}
                <strong>Reconectar con Instagram</strong> en el producto.
              </p>
            </div>
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" />
              <p>
                <strong className="text-[var(--foreground)]">Error al descargar la imagen/video:</strong>{' '}
                Instagram descarga los archivos desde <code>API_PUBLIC_URL</code>. Verifica que en
                producción apunte a tu dominio público HTTPS (ej. <code>{origin}/api/v1</code>).
              </p>
            </div>
          </div>
        </Card>
      </div>
    </DashboardShell>
  );
}
