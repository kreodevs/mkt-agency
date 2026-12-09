# Changelog

## [Unreleased]

## [0.6.4] — 2026-12-08

### Added

- **Selector de cuenta de Instagram por producto cuando el usuario administra múltiples cuentas**:
  - Migración `1740000000052-AddInstagramAvailableAccounts` (`available_accounts JSONB`) y nuevo estado `pending_selection`.
  - `discoverInstagramAccountsViaFacebook` devuelve todas las cuentas profesionales descubiertas en `/me/accounts` y `/me/assigned_instagram_accounts`.
  - Cuando Meta devuelve 2 o más cuentas (por OAuth o token manual), el panel `ProductInstagramPanel.tsx` muestra un selector visual con avatar, `@usuario` y Página de Facebook vinculada para elegir qué cuenta asignar al producto mediante `POST /api/v1/products/:id/instagram/select-account`, además de un botón **Cambiar cuenta** para alternar entre las cuentas autorizadas.

## [0.6.3] — 2026-12-08

### Fixed

- **Diagnóstico real en errores de callback OAuth de Instagram y soporte para cuentas Creator (`connected_instagram_account`)**:
  - Extrae el mensaje real de `HttpException` en `ProductInstagramService.handleOAuthCallback` en lugar de guardar el genérico `"Bad Request Exception"`.
  - `discoverInstagramAccountViaFacebook` ahora consulta también `connected_instagram_account` (cuentas Creator vinculadas a Páginas de Facebook) y devuelve el detalle exacto de `/me/accounts` (cuántas páginas devolvió Meta o el error exacto de Graph API) en `lastError`.

## [0.6.2] — 2026-12-08

### Added

- **Manual interactivo de conexión de cuentas de Instagram accesible desde la UI**:
  - Nueva página `ProductInstagramManualPage.tsx` disponible en `/products/:id/instagram-guide` y `/ayuda/conectar-instagram` con valores dinámicos copiables (`Valid OAuth Redirect URI` y `App Domain`), guía paso a paso en Meta for Developers (Facebook Login, Unified Login y token manual), manejo de múltiples cuentas por producto, flujo de publicación con aprobación humana y solución de problemas frecuentes.
  - Acceso directo desde el botón **Manual de conexión** en `ProductInstagramPanel.tsx` y el enlace **Ver manual** en `InboxArtPublishBar.tsx`.

## [0.6.1] — 2026-12-08

### Added

- **Soporte multi-flujo para Instagram Platform (`facebook_login`, `unified_login` e `instagram_login`)**:
  - Migración `1740000000051-AddInstagramAuthProviderFields` agregando `auth_provider`, `login_config_id`, `facebook_page_id` y `facebook_page_name` en `product_instagram_accounts`.
  - Soporte completo para **Instagram API with Facebook Login** y **Instagram API with Unified Login** (`graph.facebook.com`, descubrimiento automático vía `/me/accounts` y `/me/assigned_instagram_accounts`, renovación de tokens de 60 días y publicación directa en `graph.facebook.com`).
  - Selector de flujo de conexión y campo opcional de `Configuration ID` en `ProductInstagramPanel.tsx`, además de autodetección de tokens `EAA...` (Graph API Explorer) vs `IGAA...` en la conexión manual.

## [0.6.0] — 2026-12-08

### Added

- **Conexión de cuenta de Instagram por producto (Instagram API with Instagram Login)**:
  - Migración `1740000000050-CreateProductInstagramAccounts` y entidad `ProductInstagramAccountEntity` con restricción única `(tenant_id, product_id)` (1 cuenta de Instagram por producto).
  - Cifrado en reposo AES-256-GCM (`secret-cipher.util.ts`) para `app_secret` y `access_token`, además de parámetro `state` OAuth firmado con HMAC-SHA256.
  - Endpoints por producto en `ProductInstagramController`: configuración de credenciales de Meta/Instagram App (`PATCH /products/:id/instagram/app-config`), inicio y callback OAuth (`POST /products/:id/instagram/oauth/start`, `GET /products/instagram/oauth/callback`), conexión manual con Access Token para pruebas (`POST /products/:id/instagram/manual-connect`), renovación de token de 60 días (`POST /products/:id/instagram/refresh-token`) y desconexión (`DELETE /products/:id/instagram`).
  - Panel `ProductInstagramPanel.tsx` en `ProductDetailPage.tsx` (disponible en modo SOHO y Growth) con estado de conexión, perfil `@username`, Redirect URI copiable y opción de token manual.
- **Publicación directa en Instagram con aprobación humana**:
  - Servicio `ProductInstagramPublishService` y endpoint `POST /api/v1/publication-inbox/publish-instagram/:contentId` con soporte para **Feed (imagen única)**, **Carrusel (hasta 10 slides)**, **Story (9:16)** y **Reel / Video**, usando URLs públicas firmadas vía `AssetService.getExternalFileUrl` (compatible con Dokploy sin exponer MinIO).
  - Botón **Publicar** en `InboxArtPublishBar.tsx` y diálogo de confirmación humana `InboxInstagramPublishDialog.tsx` mostrando la cuenta destino (`@username`), formato, vista previa visual y caption antes de publicar en vivo.
  - Soporte en `docker-compose.dokploy.yml` y `.env.example` para `FRONTEND_PUBLIC_URL` e `INSTAGRAM_TOKEN_ENCRYPTION_KEY`.

## [0.5.0] — 2026-12-07

### Added

- **Footer editorial determinista en Sharp (`ImageBrandingService.applyEditorialFooter`)**:
  - Compone de forma consistente una barra inferior blanca limpia con línea superior de acento en el color de marca, logo oficial recortado y centrado verticalmente a la izquierda (con fallback a wordmark si el producto no tiene logo) y nombre de marca o tagline real en mayúsculas espaciadas a la derecha.
  - Integrado automáticamente en `ImageGenerationService` para creativos nativos publicitarios (`isNativeCreative`), eliminando colisiones entre el logo oficial y texto/placeholders generados por IA.

### Changed

- **Eliminación de botones CTA falsos en imágenes para RRSS**:
  - Removido el bloque de botón CTA en píldora en `buildBrandedImagePrompt`, `social-copy-prompt-builder.util.ts` y `compositeVisualTextOverlay`; el llamado a la acción (`callToAction` / `visualCta`) se mantiene exclusivamente en el copy del post para dar mayor protagonismo visual a la fotografía y evitar elementos no clicables.
- **Renderizado estricto de subtítulos y listas (`parseExplicitSublineItems`)**:
  - Distingue entre subtítulos de una sola frase (`SUBHEADLINE TYPOGRAPHY` verbatim sin checks) y listas explícitas separadas por `•`, `|`, `✓`, `✔` o saltos de línea (`SUBHEADLINE & EXACT CHECKLIST`), evitando que la IA invente bullets o galimatías.
- **Reemplazo del Arquetipo D de composición**:
  - Sustituye *"Infografía One-Pager / Proceso & Pricing"* por un *Editorial Split / Experiencia en Dos Planos* puramente visual para evitar precios inventados (`$...`), tarjetas de planes ficticias y texto en inglés.

### Fixed

- Corregida la fuga de instrucciones del prompt al arte final (*"Official Logo"*, *"editorial micro-labels"*, *"LA BARN-END TAGLLEINE"*, *"Benefit..."*, *"Pricing"*) y corregida la interpolación literal `${productName}` en `image-branding.util.ts`.

## [0.4.0] — 2026-11-02

### Added

- **Plan de Mejoras Noviembre 2026 (Roadmap Estratégico, Creativo & Agéntico)**:
  - **Sprint 1 — Democratización Estratégica en Modo SOHO**:
    - Migración de base de datos `AddStrategicInsightFieldsToContents`: añade `target_pain_point`, `strategic_angle` y `persuasion_framework` a la tabla `contents`.
    - Componente `InboxStrategicCapsule.tsx` integrado en `InboxItemCard.tsx`: píldora colapsable que expone el dolor atacado, la ventaja diferencial contra competidores y el marco de persuasión sin añadir ruido cognitivo.
    - Banner translúcido `WeeklyRadarBanner.tsx` en `PublicationInboxPage.tsx`: radar ejecutivo con descubrimientos y brechas de mercado detectadas por `CompetitorIntel`.
    - Endpoint `POST /publication-inbox/pivot-angle/:contentId` para pivotar el enfoque persuasivo del post en 1 clic manteniendo media kit y diseño visual.
  - **Sprint 2 — Motor Creativo de Alto Rendimiento & Viralidad**:
    - Biblioteca de 50 fórmulas de ganchos virales (`social-copy-hooks.constants.ts`) con 7 categorías: `pattern_interrupt`, `contrarian`, `negative_warning`, `insider_secret`, `transformation`, `direct_callout` y `curiosity_gap`.
    - Generador de prompts reestructurado como *Director Creativo y Copywriter de Respuesta Directa*: detención de scroll en primeros 3 segundos, marcos psicológicos estructurados (`PAS`, `BAB`, `SocialProof`, `Contrarian`, `FOMO`, `DirectOffer`) y erradicación de saludos pasivos.
    - Optimización algorítmica para SEO semántico de Instagram y TikTok (indexación en líneas 1 y 2) y reducción de hashtags a 1-3 hiper-específicos.
    - Recetas de arte MeiGen de alta conversión: `social-proof-badge-060` (rating 4.9/5 y verified badge flotante con mockup) y `before-after-split-065` (pantalla dividida de contraste de transformación).
  - **Sprint 3 — Refinamiento UX/UI & Navegación Canónica**:
    - Unificación de calendarios en ruta canónica `/calendar`: selector *Foco Copiloto* (SOHO) vs *Editorial Completo* (Growth). `/calendario` redirige limpiamente.
    - Unificación de estrategia en ruta canónica `/strategy`: pestañas de *Planes Comerciales & Embudo* y *Diagnóstico & Ajustes Tácticos*. `/agency/strategy` redirige limpiamente.
    - `GrowthSpotlightTour.tsx`: micro-tour guiado de 3 pasos que orienta al usuario al cambiar a perfil agencia por primera vez.
    - Cumplimiento estricto WCAG AAA en colores del tema Anthropic (`vars.css`): contraste > 8.5:1 en textos secundarios y badges de plataforma.
  - **Sprint 4 — Harness de Agencia Desatendida & Closed-Loop**:
    - Telemetría de leads atribuidos en `AnalyticsAgentService`: `getContentConversionMetrics` y `getTopConvertingFrameworks` para medir conversiones reales por post y marco persuasivo.
    - Recalibración quincenal cerrada en `StrategistAgentService`: emite evento `StrategyRecalibrated` hacia el Community Manager para priorizar los marcos que generan más prospectos.
    - Agente de control de calidad `brand-qa.util.ts`: auditoría previa al guardado en bandeja contra políticas publicitarias de redes (ad policies compliance), eliminación de saludos pasivos y validación gráfica.
    - Medición de tokens y facturación en `LlmUsageDashboardPage.tsx`: selector interactivo de margen de reventa (+0%, +20%, +30%, +50%, +100%), tarjetas KPI de facturación proyectada y límites de gasto por cliente.

## [0.3.0] — 2026-11-02

### Added

- **Pipeline híbrido de composición visual (`art-kit-compose` & `scene-kit-compose`)**:
  - Biblioteca de recetas de prompts MeiGen con selección contextual automática según objetivos del post.
  - Generación de mockups automáticos para Reels, TikTok y Stories usando capturas reales del Media Kit de producto.
  - Enrutamiento inteligente de escenas (`scene-routing` y `visual-intent`) que prioriza vitrinas de pantalla real frente a lienzos en blanco o renders lifestyle abstractos.
  - Herramientas visuales (`visual tools`) expuestas para el generador de copy en redes sociales.
  - Recomposición y regeneración de artes por escena y plantilla (`creative-scene`, `product-hero`, carruseles y talking heads con overlay de marca).
- **Apple Design System**: Implementación completa de principios de diseño fluido (inspirado en WWDC *Designing Fluid Interfaces*).
  - **Elevación con sombras**: eliminada la regla global `box-shadow: none !important`; sistema de 4 niveles de elevación (`--shadow-sm/md/lg/xl`) para codificar jerarquía visual.
  - **Materiales translúcidos**: header y sidebar usan `backdrop-filter: blur() + saturate()` con fondos semitransparentes; el contenido scrollea debajo del chrome.
  - **Scroll edge effect**: gradiente sutil debajo del header fijo en lugar de `border-bottom` sólido.
  - **Pointer-down feedback**: `scale(0.97)` instantáneo (< 80ms) en botones, nav items, sidebar trigger y logout — sensación de "alive" al presionar.
  - **Spring animations**: transiciones de ruta con `<motion.div>` (bounce: 0, response: 0.4s); Dialog con `material-sheet` + enter/exit animations (zoom + slide); mobile menu con spring slide.
  - **Typography size-specific tracking**: display headings `-0.025em`, body `0`, detail-xs `0.02em` — cada tamaño tiene su letter-spacing óptimo.
  - **Rubber-banding**: `overscroll-behavior: contain` en main scroll y KanbanBoard — resistencia suave en límites.
  - **Kanban fluido**: card transitions con `cubic-bezier(0.22, 1, 0.36, 1)`; DragOverlay con spring easing; `press-subtle` en cards.
  - **Componentes animados**: StatusPill, Stepper, Progress y EmptyState con transiciones Apple-like (easing + duration).
  - **Loading spinner**: router fallback con spinner animado en vez de solo texto.
  - **Toast material**: Sonner toasts con `material-sheet` y close button `press-subtle`.
  - **Accesibilidad**: media queries para `prefers-reduced-motion` (cross-fades), `prefers-reduced-transparency` (fondos sólidos), `prefers-contrast` (bordes definidos).
  - **Mobile/iPad optimizado**:
    - **Safe area insets**: `env(safe-area-inset-*)` en header, drawer móvil y footer del dialog — notch/Dynamic Island/home indicator cubiertos.
    - **Viewport fluido**: `h-[100dvh]` reemplaza `h-screen` para evitar overlap con barra del navegador móvil; `viewport-fit=cover` en meta tag.
    - **Dialog como bottom sheet**: en pantallas `< 640px` el dialog se ancla al fondo con `rounded-t`, drag handle visual y swipe-down-to-dismiss (> 80px cierra).
    - **Fluid typography**: `clamp()` en display-xl, display-serif y serif-accent — escala de 2rem a 6rem sin ruptura.
    - **TouchSensor en KanbanBoard**: `delay: 250ms` + `tolerance: 5px` distingue scroll de drag en touch.
    - **Swipe-to-open sidebar**: gesto swipe-right desde borde izquierdo (< 24px) abre el drawer; swipe-left lo cierra.
    - **Materiales mobile-optimized**: `blur(12px)` en mobile vs `blur(20-32px)` en desktop para rendimiento.
    - **Drawer accesible**: `aria-modal`, `role="dialog"`, `aria-label` en mobile sidebar.
- **Generación y segmentación de video**:
  - Segmentación automática para textos que superan el límite del modelo.
  - Concatenación FFmpeg en segundo plano con transiciones crossfade de 0.5s sin alterar audio.
  - Captura y reporte de stderr para diagnósticos visibles de errores FFmpeg en UI.
- **Refactor de arquitectura (Anti-Spaghetti & God-Killer)**:
  - `GenerationContextFacade` (`community-manager/generation-context.facade.ts`): desacopla dependencias inyectadas en CM de 21 a 11.
  - `VideoGenerationService` (`agents/video-generation.service.ts`): separado de `ImageGenerationService`.
  - Descomposición modular de páginas y componentes (`AssetLibraryPage`, `CommunityManagerPage`, `CmCharacterSetupPanel`).
  - Cobertura de caracterización con Jest y scripts de testing.
- **Bandeja de publicación y descarga**:
  - Descarga directa de artes e imágenes generadas desde la bandeja.
  - Compartición por WhatsApp con descarga adjunta del visual.
  - Muestra fechas de creación y actualización de piezas, con ordenamiento por actividad reciente.

### Changed

- Paquetes añadidos: `motion` (v12.42), `tailwindcss-animate` (v1.0.7).
- **Modo copiloto SOHO** (UX por defecto para tenants): menú reducido (Inicio, Mi producto, Ajustes), panel de estado del pipeline en bandeja y botón **Preparar mi semana** / **Preparar día**.
- **API copiloto**: `GET /publication-inbox/copilot-status` y `POST /publication-inbox/prepare-week` (descubre competidores, Competitor Intel, estrategia + CM bajo demanda).
- **Página Ajustes** (`/settings/copilot`): redes sociales, volumen semanal y toggle menú avanzado (`mkt-advanced-nav` en localStorage).
- **CTA Copiar y publicar** en tarjetas de bandeja (modo SOHO); `/contents/:id` sigue disponible para copiar/descargar.
- Redirects en modo SOHO: `/contents`, `/calendar`, `/community`, `/strategy`, `/dashboard` → bandeja.
- **SOHO éxito (Fase A/B)**: «Hoy publicas esto», contactos semanales, regenerar un clic, publicación asistida (copiar/abrir red/WhatsApp), mockup por red, `GET /dashboard/soho-summary`, recordatorio `publish_reminder`, notificaciones navegador.
- **Atribución post → lead**: `GET /forms/capture`, página pública `/c/:formId`, UTM + `contentId` en submit y `lead.metadata`, botón «Link captura» en bandeja, métrica `attributedLeadsThisWeek` en resumen SOHO.
- **Kit de medios por producto**: tabla `product_media_kit_items`, API CRUD en `/products/:id/media-kit`, panel en detalle de producto; el Community Manager compone visuales reales (Ken Burns / video demo) antes de recurrir a IA generativa.
- **Librería multimedia (`/libreria`)**: paginación server-side de **20 activos por página** en vista grid y tabla; selector de carpetas y picker modal coordinado.
- Navegación tenant extraída a `lib/tenant-navigation.ts`; toggle «Modo agencia (avanzado)» en sidebar.
- Sanitización de copy: eliminación automática de indicaciones internas o comentarios de dirección de arte.

### Fixed

- **iPhone / Mockup en blanco**: corregida la selección de escenas y templates en Reels/Stories con kit para evitar teléfonos vacíos sin overlay.
- **Bandeja de publicación**: previene bucles infinitos en snapshot de piezas nuevas y ajusta ordenamiento por fecha de creación descendente.
- **Sincronización de jobs BullMQ**: corrige estado atascado en completed tras concatenación de clips de video.
- **Filtro crossfade FFmpeg**: corrección en sintaxis de filter_complex separando la cadena de audio y video concat.
- **Permisos de impersonación**: permite listado de inquilinos durante impersonación sin requerir token directo de plataforma.
- **Bug introducido en refactor**: `regenerateVisualWithoutFeedback()` referenciaba `content.productId` (variable inexistente) → corregido a `productContext?.id`.

## [0.2.3] — 2026-07-03

### Added

- **Formato visual de contenido** (`visualFormat`: `image` | `video` | `carousel`): el Community Manager asigna el formato por post; el editor de contenido permite cambiarlo sin nueva versión; Image/Video Generator respeta el formato al regenerar desde Contenidos.
- Migración `1730000000031-AddVisualFormatToContents` y utilidades `content-visual-format.util.ts` / `visual-format.ts` en frontend.

### Fixed

- **Video con Wan (OpenRouter)**: al regenerar desde Contenidos, el guion narrable se acorta a ~10s y la duración se limita al rango del modelo (2–10s), evitando el error *Duration 15s is not supported*.
- **Regeneración visual**: ya no dispara Video API por la palabra "video" en el copy; los assets viejos no se acumulan en la UI.
- **Dropdown de modelos LLM en modales Radix**: la lista de modelos se renderiza correctamente dentro de diálogos.

### Changed

- **Generación de video**: simplificado prompt para narración en español (es-MX) con instrucción explícita; removidos arreglos de anglicismos limitados y guardrails de ortografía complejos.
- **Image Generator**: las generaciones desde API se encolan siempre en background (BullMQ).
- Política de duración por modelo de video (`resolveVideoDurationPolicy`): Wan y Veo 3.1 con límites y truncado de guion; Seedance mantiene hasta 15s.

## [0.2.2] — 2026-06-30

### Added

- **Hub de agentes con historial**: `/agents` muestra estado por agente (en progreso, completadas, sin ejecuciones) y botones contextuales — **Ver historial**, **Continuar**, **Último resultado** o **Iniciar** según corresponda (`useAgentHubStats`).
- **Brand Analyst — hub**: historial de entrevistas arriba; **Iniciar entrevista** / continuar abajo. Resultado en markdown con Kreo `MarkdownEditor` (readOnly).
- **Competitor Intel — historial**: listado de análisis con enlace al reporte (`?analysis=id`); formulario de **nuevo análisis** al final.
- **Image Generator — hub**: galería de imágenes arriba; formulario **Generar otra imagen** abajo.
- **Reintento de Brand Brief**: `POST /agents/interviews/:id/retry-brief` y botón en UI cuando la generación falla.

### Fixed

- **Brand Brief tras onboarding completado**: el worker ya no falla con `ConflictException` al actualizar el perfil; usa `mergeFromBrandBrief` en lugar de `updateProfile`.
- **Mensajes de error del worker**: textos legibles vía `formatWorkerErrorMessage` (sin "Conflict Exception" crudo).
- **Recuperación de brief**: si el JSON ya se generó, el reintento finaliza sin volver a llamar al LLM.

### Changed

- Páginas hub de agentes documentadas en `apps/web/src/pages/agents/README.md`.
- Componentes `BrandInterviewHistory` y `CompetitorIntelHistory` en `components/agents/`.

## [0.2.1] — 2026-06-28

### Changed

- **Impersonación ahora con select de usuarios**: Reemplazado el input de UUID por un dropdown que lista los usuarios del tenant seleccionado. El superadmin elige visualmente a quién impersonar.
  - Nuevo endpoint `GET /superadmin/tenants/:id/users` que retorna usuarios de un tenant
  - Método `findByTenantId` en `UserRepositoryPort` + implementación TypeORM
  - Frontend: `ImpersonateTenantModal` ahora usa `useQuery` para cargar usuarios y `<select>` para elegir

## [0.2.0] — 2026-06-28

### Added

- **Competitor Intel agent**: New deep-competitor-analysis agent with async processing
  - `AgentCompetitorAnalysisEntity` (tenant-scoped, JSONB analysis result)
  - `POST /agents/competitor-intel` + `GET /agents/competitor-intel` + `GET /agents/competitor-intel/:id`
  - OpenRouter + Stub adapters for competitive landscape generation
  - New LLM task type `competitor_intel` (configurable via superadmin)
  - Frontend: `/agents/competitor-intel` page with trigger, polling spinner, and report viewer

- **Agent orchestration hub**: `/agents` page now shows multiple agent cards
  - Brand Analyst + Competitor Intel as launchable agents
  - Cards with gradient headers, descriptions, and status badges
  - Ready for future agents (Content Strategist, Market Research)

### Fixed

- **DI error**: `CompanyProfileEntityRepository` not available in `AgentsModule` context — added `TypeOrmModule.forFeature([CompanyProfileEntity])` to resolve NestJS dependency injection for `BrandInterviewWorkerService`

### Changed

- `AGENTS_CATALOG` now supports `AgentCatalogItem[]` with `status` field
- Hub page renders dynamically from catalog entries
- Sidebar "Agentes" → "Brand Analyst" links to hub `/agents`

### Added

- **Agentes IA module**: New `agents/` backend module with tenant-isolated brand interview system
  - `AgentInterviewEntity` + `AgentInterviewMessageEntity` (tenant-scoped, JSONB answers + brand_brief)
  - 4 REST endpoints under `/api/v1/agents/interviews`: list, create, get, submit-answer
  - `TenantGuard` protection on all endpoints — full multi-tenant isolation
  - BullMQ worker (`QUEUE_BRAND_INTERVIEW`) for async Brand Brief generation
  - OpenRouter + Stub adapters (factory pattern — falls back to stub if no LLM provider configured)
  - New LLM task type `brand_interview` (configurable via superadmin Tareas LLM)
  - 6-step conversational interview covering company, industry, audience, brand voice, competitors, objectives
  - Auto-writes Brand Brief fields to Company Profile on completion

- **Hub "🤖 Agentes" in sidebar**: New navigation group under tenant menu with Bot icon
  - `/agents` — Agent hub page showing available agents as cards
  - `/agents/brand-interview` — Landing page with "Iniciar entrevista" CTA
  - `/agents/brand-interview/:id` — Conversational chat UI with real-time polling during processing
  - Scrollable chat with agent/user bubbles, spinner during analysis, Brand Brief JSON preview on completion

### Changed

- `DashboardShell.tsx` — Added "Agentes" navigation group
- `router/index.tsx` — Registered 3 new lazy-loaded routes for agents
- `app.module.ts` — Registered AgentsModule + 2 new TypeORM entities
- `queue.constants.ts` — Added `QUEUE_BRAND_INTERVIEW`
- `llm-task-types.ts` — Added `'brand_interview'` task type
