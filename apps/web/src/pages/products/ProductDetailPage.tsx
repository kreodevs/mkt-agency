import { FormEvent, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, FolderOpen, Images, Megaphone } from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { Button } from '@/components/atoms/Button';
import { InputText } from '@/components/atoms/InputText';
import { Select } from '@/components/atoms/Select';
import { Textarea } from '@/components/atoms/Textarea';
import { PageHeader } from '@/components/molecules/PageHeader';
import { Card } from '@/components/molecules/Card';
import { EmptyState } from '@/components/molecules/EmptyState';
import { ProductPageSkeleton } from '@/components/molecules/PageSkeleton';
import { toast } from '@/components/molecules/Sonner';
import { ProductLogoPanel } from '@/components/products/ProductLogoPanel';
import { ProductBrandVisualKitPanel } from '@/components/products/ProductBrandVisualKitPanel';
import { ProductInstagramPanel } from '@/components/products/ProductInstagramPanel';
import { ProductPublishIntegrationPanel } from '@/components/products/ProductPublishIntegrationPanel';
import { ProductAppCapturePanel } from '@/components/products/ProductAppCapturePanel';
import { useOperatingProfile } from '@/hooks/useOperatingProfile';
import { ApiError } from '@/services/api';
import { archiveProduct, getProduct, updateProduct } from '@/services/products';
import { LIBRARY_ROUTE } from '@/lib/tenant-navigation';
import type { ProductCategory, UpdateProductPayload } from '@/types/product';

const CATEGORY_OPTIONS: Array<{ label: string; value: ProductCategory }> = [
  { label: 'Producto físico', value: 'physical' },
  { label: 'Producto digital', value: 'digital' },
  { label: 'Servicio', value: 'service' },
  { label: 'Suscripción', value: 'subscription' },
  { label: 'Otro', value: 'other' },
];

export default function ProductDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { isGrowth } = useOperatingProfile();
  const sohoMode = !isGrowth;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ProductCategory>('service');
  const [priceRange, setPriceRange] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [valueProposition, setValueProposition] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');

  const productQuery = useQuery({
    queryKey: ['product', id],
    queryFn: () => getProduct(id),
    enabled: Boolean(id),
  });

  useEffect(() => {
    const product = productQuery.data;
    if (!product) return;
    setName(product.name);
    setDescription(product.description ?? '');
    setCategory((product.category as ProductCategory) ?? 'service');
    setPriceRange(product.priceRange ?? '');
    setTargetAudience(product.targetAudience ?? '');
    setValueProposition(product.valueProposition ?? '');
    setWebsiteUrl(product.websiteUrl ?? '');
  }, [productQuery.data]);

  useEffect(() => {
    const hashTarget =
      location.hash === '#publicacion-n8n'
        ? 'publicacion-n8n'
        : location.hash === '#instagram'
          ? 'instagram'
          : null;
    if (!hashTarget || productQuery.isLoading) return;
    const el = document.getElementById(hashTarget);
    if (!el) return;
    const timer = window.setTimeout(() => {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
    return () => window.clearTimeout(timer);
  }, [location.hash, productQuery.isLoading, productQuery.data]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const igStatus = params.get('instagram');
    if (!igStatus) return;
    if (igStatus === 'connected') {
      toast.success('Cuenta de Instagram conectada correctamente');
      void queryClient.invalidateQueries({ queryKey: ['product-instagram', id] });
      void queryClient.invalidateQueries({ queryKey: ['publication-inbox'] });
    } else if (igStatus === 'select') {
      toast.message('Elige qué cuenta de Instagram quieres vincular a este producto');
      void queryClient.invalidateQueries({ queryKey: ['product-instagram', id] });
    } else if (igStatus === 'error') {
      const reason = params.get('reason') || 'No se pudo completar la autorización con Instagram';
      toast.error(reason);
    }
    navigate(`/products/${id}${location.hash || '#instagram'}`, { replace: true });
  }, [id, location.hash, location.search, navigate, queryClient]);

  const saveMutation = useMutation({
    mutationFn: (payload: UpdateProductPayload) => updateProduct(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['product', id] });
      toast.success('Producto actualizado');
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'No se pudo guardar');
    },
  });

  const archiveMutation = useMutation({
    mutationFn: () => archiveProduct(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      toast.message('Producto archivado');
      navigate('/products');
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'No se pudo archivar');
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    saveMutation.mutate({
      name: name.trim(),
      description: description.trim() || undefined,
      category,
      priceRange: priceRange.trim() || undefined,
      targetAudience: targetAudience.trim() || undefined,
      valueProposition: valueProposition.trim() || undefined,
      websiteUrl: websiteUrl.trim() || undefined,
    });
  };

  if (productQuery.isLoading) {
    return (
      <DashboardShell>
        <ProductPageSkeleton />
      </DashboardShell>
    );
  }

  if (productQuery.isError || !productQuery.data) {
    return (
      <DashboardShell>
        <EmptyState
          title="Producto no encontrado"
          description="El producto no existe o ya fue archivado."
          action={{ label: 'Volver al catálogo', onClick: () => navigate('/products') }}
        />
      </DashboardShell>
    );
  }

  const product = productQuery.data;
  const isAppLikeProduct =
    product.category === 'digital' ||
    product.category === 'subscription' ||
    Boolean(product.websiteUrl?.trim());

  return (
    <DashboardShell>
      <PageHeader
        title={productQuery.data.name}
        description={
          sohoMode
            ? 'Perfil de tu oferta — alimenta al copiloto de marketing.'
            : 'Edita la oferta comercial que alimenta tus campañas.'
        }
        actions={
          <div className="flex flex-wrap gap-[var(--spacing-sm)]">
            {!productQuery.data.onboardingCompleted && (
              <Link to={`/products/${id}/onboarding`}>
                <Button variant="outline" className="gap-2">
                  <ClipboardList className="h-4 w-4" />
                  Completar perfil
                </Button>
              </Link>
            )}
            <Link to={`/products/${id}/media-kit`}>
              <Button variant="outline" className="gap-2">
                <Images className="h-4 w-4" />
                Kit de medios
              </Button>
            </Link>
            <Link to={LIBRARY_ROUTE}>
              <Button variant="outline" className="gap-2">
                <FolderOpen className="h-4 w-4" />
                Librería
              </Button>
            </Link>
            {!sohoMode && (
              <Link to={`/campaigns/new?productId=${id}`}>
                <Button className="gap-2">
                  <Megaphone className="h-4 w-4" />
                  Nueva campaña
                </Button>
              </Link>
            )}
          </div>
        }
      />

      <div className="mb-6">
        <ProductLogoPanel
          productId={id}
          productName={productQuery.data.name}
          websiteUrl={websiteUrl || productQuery.data.websiteUrl}
          logoAssetId={productQuery.data.logoAssetId}
          logoSourceUrl={productQuery.data.logoSourceUrl}
          onUpdated={() => {
            void queryClient.invalidateQueries({ queryKey: ['product', id] });
          }}
        />
      </div>

      <div id="brand-visual-kit" className="mb-[var(--spacing-lg)] scroll-mt-6">
        <ProductBrandVisualKitPanel productId={id} />
      </div>

      <div id="instagram" className="mb-[var(--spacing-lg)] scroll-mt-6">
        <ProductInstagramPanel productId={id} />
      </div>

      {!sohoMode && (
        <div id="publicacion-n8n" className="mb-[var(--spacing-lg)] scroll-mt-6">
          <ProductPublishIntegrationPanel productId={id} />
        </div>
      )}

      {isAppLikeProduct && (
        <div id="app-capture" className="mb-[var(--spacing-lg)] scroll-mt-6">
          <ProductAppCapturePanel productId={id} />
        </div>
      )}

      <Card title="Detalle del producto">
        <form onSubmit={onSubmit} className="mx-auto max-w-xl space-y-4">
          <InputText label="Nombre" value={name} onChange={(e) => setName(e.target.value)} required />

          <InputText
            label="Sitio web del producto"
            type="url"
            placeholder="https://..."
            value={websiteUrl}
            onChange={(e) => setWebsiteUrl(e.target.value)}
          />

          <Select
            label="Tipo"
            value={category}
            onChange={(e) => setCategory(e.target.value as ProductCategory)}
            options={CATEGORY_OPTIONS.map((opt) => ({
              value: opt.value,
              label: opt.label,
            }))}
          />

          <div className="flex flex-col gap-[var(--spacing-xs)]">
            <label className="text-sm font-medium text-[var(--foreground)]">Descripción</label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
          </div>

          <InputText
            label="Rango de precio"
            value={priceRange}
            onChange={(e) => setPriceRange(e.target.value)}
          />

          <div className="flex flex-col gap-[var(--spacing-xs)]">
            <label className="text-sm font-medium text-[var(--foreground)]">Audiencia objetivo</label>
            <Textarea
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              rows={3}
            />
          </div>

          <div className="flex flex-col gap-[var(--spacing-xs)]">
            <label className="text-sm font-medium text-[var(--foreground)]">Propuesta de valor</label>
            <Textarea
              value={valueProposition}
              onChange={(e) => setValueProposition(e.target.value)}
              rows={3}
            />
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <Button type="submit" loading={saveMutation.isPending}>
              Guardar cambios
            </Button>
            <Button type="button" variant="outline" onClick={() => navigate('/products')}>
              Volver
            </Button>
            <Button
              type="button"
              variant="outline"
              loading={archiveMutation.isPending}
              onClick={() => archiveMutation.mutate()}
            >
              Archivar
            </Button>
          </div>
        </form>
      </Card>
    </DashboardShell>
  );
}
