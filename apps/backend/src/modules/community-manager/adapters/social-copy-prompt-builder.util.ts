import type { SocialCopyContext } from './social-copy.adapter.port';
import { feedbackRequestsMediaKit } from '../domain/feedback-visual-intent.util';
import { styleDesignCue } from '../domain/visual-palette-expand.util';
import { styleLabel } from '../domain/visual-brand-kit.util';
import { sampleViralHooksForPrompt } from './social-copy-hooks.constants';

const PLATFORM_GUIDES: Record<string, string> = {
  instagram: 'Instagram: contenido visual, tono aspiracional, stories + feed, máx 2200 caracteres',
  linkedin: 'LinkedIn: tono profesional, liderazgo de pensamiento, 150-300 palabras, 3-5 hashtags',
  twitter: 'X/Twitter: gancho demoledor en línea 1 (sin saludos ni frases de relleno), problema o cifra alarmante en 1-2 bullets concisos, solución y CTA de alto impacto al final. Máx 280 caracteres, 1-2 hashtags de nicho. Prohibido tono institucional blando o fórmulas trilladas.',
  facebook: 'Facebook: tono cercano, 80-150 palabras, incluir llamado a la acción claro',
  tiktok: 'TikTok: contenido breve y entretenido, copy para video de 15-60 segundos, tono juvenil',
};

export interface BuiltPrompts {
  systemPrompt: string;
  userPrompt: string;
  temperature: number;
}

export function buildPrompts(context: SocialCopyContext): BuiltPrompts {
  const platformGuides = context.platforms
    .map((p) => PLATFORM_GUIDES[p] ?? `Plataforma: ${p}`)
    .join('\n');

  const toneGuide = context.tone
    ? `Tono: ${context.tone}`
    : 'Tono: profesional pero cercano, en español neutro (tuteo mexicano)';

  const topicsGuide = context.topics?.length
    ? `Temas a cubrir: ${context.topics.join(', ')}`
    : 'Temas: contenido orgánico variado relevante para la industria del cliente';

  const brandContext = context.brandBrief
    ? `Contexto de marca y producto: ${JSON.stringify(context.brandBrief)}`
    : '';

  const knowledgeGuide = context.knowledgeContext?.trim() ? context.knowledgeContext.trim() : '';

  const productFocus = context.focusProductName
    ? `IMPORTANTE: Todo el copy debe promocionar exclusivamente el producto/servicio "${context.focusProductName}". No mezcles otros productos del catálogo.`
    : '';

  const competitorIntelGuide = context.competitorIntelBrief
    ? [
        `Inteligencia competitiva (último análisis): ${JSON.stringify(context.competitorIntelBrief)}`,
        'Usa competitorIntel para diferenciar el producto: explota marketGaps y recommendation como ángulos de contenido.',
        'No copies el tono ni mensajes de competidores; evita reforzar sus fortalezas.',
        'Menciona ventajas propias frente a debilidades rivales cuando aporte valor, sin naming-shaming agresivo.',
      ].join('\n')
    : '';

  const revisionWantsMediaKit =
    feedbackRequestsMediaKit(context.revisionBrief) || (context.mediaKit?.length ?? 0) > 0;

  const revisionGuide = context.revisionBrief?.trim()
    ? [
        'REVISIÓN DE POST EXISTENTE — el usuario pidió cambios. NO reutilices el copy anterior tal cual.',
        `Feedback del usuario: ${context.revisionBrief.trim()}`,
        context.previousPost
          ? `Post anterior (${context.previousPost.platform ?? 'red social'}):\nTítulo: ${context.previousPost.title}\nCuerpo: ${context.previousPost.body}`
          : '',
        'Genera una versión nueva que incorpore el feedback (tono, titular visual, CTA).',
        revisionWantsMediaKit
          ? 'Si hay kit de medios con capturas reales de software, en visualDescription indica cómo se enmarcará (ej. captura en MacBook o iPhone con la UI real). NO inventes empaques físicos ni logos ficticios.'
          : 'visualDescription: describe una escena fotográfica hiperrealista, cinematográfica y acorde al nicho y al feedback (ej. para eventos/bodas: invitados sonrientes capturando momentos con teléfonos al atardecer con luces cálidas; para salud: consultorio moderno y cálido; para servicios: clientes felices en situación real). Transmite emoción auténtica y deseo de compra.',
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  const mediaKitGuide = context.mediaKit?.length
    ? [
        `Kit de medios del producto (${context.mediaKit.length} archivos reales): ${JSON.stringify(context.mediaKit)}`,
        'IMPORTANTE: El sistema COMBINARÁ fotos/videos reales del kit en el post. NO pidas dashboards genéricos ni stock corporativo si hay capturas o fotos de evento.',
        'Cada ítem puede incluir folderPath (carpeta en librería) y device (pc|ipad|ios). Usa device para elegir capturas acordes a la plataforma: TikTok/Instagram→ios/ipad; LinkedIn→pc.',
        'En visualDescription indica cómo se verá el asset real (ej. "screenshot de la app iOS en mockup móvil", "captura desktop en MacBook").',
        'Evita escenas con ejecutivos anónimos, tablets con gráficas de negocio genéricas, u oficinas stock.',
        'Carrusel: body con 3 bullets (una idea por slide); cada frame usará una captura distinta del kit en mockup grande tipo anuncio (no miniaturas).',
        'visualHeadline solo en slide 1; slide 2 = beneficio concreto del bullet 2; slide 3 = CTA corto (2-4 palabras).',
        'PRIORIDAD VISUAL DE CONVERSIÓN: Escoge MAYORITARIAMENTE visualTemplateId="ai-art" (Arte IA: afiches publicitarios de alto impacto comercial con personas, entorno profesional/evento, mockup integrado de smartphone en mano con la interfaz activa y tipografía publicitaria integrada).',
        'Usa visualTemplateId="product-hero" o "promo-cta" únicamente para publicaciones técnicas secundarias donde se requiera expresamente una captura de pantalla 1:1 del kit de medios.',
      ].join('\n')
    : '';

  const libraryFoldersGuide = context.libraryFolders?.length
    ? [
        `Librería multimedia organizada en carpetas (${context.libraryFolders.length} carpetas con archivos): ${JSON.stringify(context.libraryFolders)}`,
        'Las carpetas agrupan capturas por dispositivo (PC, iPad, iOS). Si el kit de medios está vacío o incompleto, menciona en visualDescription qué tipo de captura encaja (ej. app móvil → carpeta iOS).',
        'Sugiere al usuario enlazar assets desde estas carpetas al kit de medios del producto para posts con capturas reales.',
      ].join('\n')
    : '';

  const brandVisualStyle = typeof context.brandBrief?.brandVisualStyle === 'string'
    ? context.brandBrief.brandVisualStyle
    : typeof context.brandBrief?.style === 'string'
      ? context.brandBrief.style
      : 'minimal';

  const creativeDesignGuide = [
    'DIRECCIÓN CREATIVA DE ALTO RENDIMIENTO (obligatoria): piensa como Director de Arte y Diseñador de Performance Ads de clase mundial (estilo campañas virales y afiches premium de conversión).',
    `Estilo visual de marca: ${styleLabel(brandVisualStyle as 'minimal' | 'bold' | 'luxury')} — ${styleDesignCue(brandVisualStyle as 'minimal' | 'bold' | 'luxury')}.`,
    'ESTRUCTURA CANÓNICA DE AFICHE PUBLICITARIO (Ad Poster de 6 capas):',
    '1. HEADLINE SUPERIOR (visualHeadline): Titular de gancho comercial contundente en español (3 a 7 palabras) en blanco/alto contraste.',
    '2. CATEGORÍA & BENEFICIOS (visualSubline): Categoría de nicho en color acento seguida de 2 a 3 beneficios clave (ej: "Eventos corporativos • Entrada con un QR • Galería en tiempo real • Video resumen automático" o "Eventos familiares • Entrada con un link o QR • Galería del evento • Álbum listo para imprimir").',
    '3. ESCENA Y COMPOSICIÓN (visualDescription): ROTA ENTRE ESTOS 4 ARQUETIPOS DE ÉXITO:',
    '   - ARQUETIPO A (Mockup en Mano en Evento Concurrido): En primer plano, mano sosteniendo smartphone con pantalla activa mostrando la app (header con marca, título del evento y cuadrícula 2x3 de fotos reales). Fondo: salón concurrido de convención, congreso o fiesta con iluminación escénica y público interactuando.',
    '   - ARQUETIPO B (Escena Emotiva Inmersiva con Teléfonos): Protagonista feliz en el centro (ej. quinceañera con vestido rosa esponjado girando radiante, o familia celebrando bautizo/boda) rodeado en plano medio de invitados sonrientes apuntando con sus smartphones para capturar el instante.',
    '   - ARQUETIPO C (Key Visual Mágico / Símbolo de Marca): Mascota o símbolo de marca iluminado (ej. Alebrije místico resplandeciente con alas coloridas) rodeado por una espiral flotante de fotos Polaroid de momentos felices con chispas doradas mágicas en atmósfera nocturna cálida.',
    '   - ARQUETIPO D (Editorial Split / Experiencia en Dos Planos): Composición limpia con fotografía testimonial real arriba y plano cinematográfico de la experiencia o dispositivo en uso abajo (ej. manos sosteniendo smartphone o tablet con galería visual real). PROHIBIDO incluir tarjetas de precios, tablas de planes, montos en dinero ni listas densas de texto.',
    '4. SIN BOTONES CTA EN LA IMAGEN: Las imágenes en redes sociales no son clicables. PROHIBIDO describir o pedir botones en píldora ni botones web dentro de la imagen; da máximo protagonismo a la fotografía/escena y deja el llamado a la acción (callToAction) exclusivamente en el texto del copy (body).',
    '5. ZONA INFERIOR LIMPIA PARA FOOTER DE MARCA: El sistema añade automáticamente la barra de footer editorial con el logo oficial y la identidad de la marca en post-producción. En visualDescription NO describas barras blancas inferiores, copyright, placeholders de logo ni micro-lemas; deja el borde inferior despejado.',
    '6. CERO TEXTO BASURA NI PRECIOS INVENTADOS: Prohibido pedir tarjetas de pricing, precios ($), comparativas con texto pequeño, palabras en inglés ("Pricing", "Benefits"), números de serie como CJ201 o marcas de agua.',
  ].join('\n');

  const sampledHooks = sampleViralHooksForPrompt(6);
  const viralHooksGuide = [
    'REGLAS DE COPYWRITING VIRAL & CONVERSIÓN (Detención de pulgar en 3 segundos):',
    '1. NUNCA inicies con saludos pasivos ni fórmulas aburridas ("¡Hola a todos!", "Hoy queremos hablar de...", "En el mundo actual...").',
    '2. LÍNEA 1 = SCROLL-STOPPER OBLIGATORIO: El primer renglón del body debe ser un gancho contundente que despierte curiosidad, agite un dolor o derribe un mito.',
    '3. INSPIRACIÓN DE GANCHOS VIRALES PROBADOS (adopta o adapta uno para el primer renglón):',
    ...sampledHooks,
    '4. MARCOS PSICOLÓGICOS (estructura cada post según su persuasionFramework):',
    '   - PAS (Problema → Agitación → Solución): Expón el dolor -> Muestra el costo de no resolverlo -> Presenta el producto/servicio como la solución definitiva -> CTA.',
    '   - BAB (Antes → Después → Puente): Describe el estado frustrante previo -> Pinta el escenario ideal deseado -> Posiciona tu producto como el puente directo -> CTA.',
    '   - SocialProof (Prueba Social & Casos): Cuenta una historia real o resultado tangible -> Derriba la duda -> Valida con cifras o beneficios -> CTA.',
    '   - Contrarian (Verdad Contraria / Anti-Mito): Cuestiona un mito popular -> Explica por qué falla la forma tradicional -> Demuestra la nueva alternativa -> CTA.',
    '   - FOMO / DirectOffer: Razón clara para actuar ahora (ventaja temporal o beneficio directo) -> Valor garantizado -> CTA contundente.',
    '5. OPTIMIZACIÓN ALGORÍTMICA 2026 (SEO Semántico):',
    '   - Los algoritmos de Instagram, TikTok y LinkedIn indexan las primeras 2 líneas como motor de búsqueda semántica: incluye términos de búsqueda naturales de tu cliente.',
    '   - MÁXIMO 1 a 3 hashtags hiper-específicos al final (prohibido hashtag stuffing como #viral, #fyp, #trending).',
    '6. FÓRMULAS TRILLEDAS PROHIBIDAS (EXPULSIÓN DE CLICHÉS CORPORATIVOS):',
    '   - NUNCA uses "Con [Producto], olvídate de..." ni "al alcance de un clic" ni "la herramienta que necesitas" ni "en el mundo actual / en el vertiginoso mundo".',
    '   - NUNCA uses eslóganes pasivos o descriptivos como "Tu consultorio más organizado" o "Gestiona tu negocio".',
    '   - El titular visual (visualHeadline) debe generar tensión, urgencia o curiosidad: "¿Cuánto dinero te cuesta cada cita no confirmada?", "De agendas en papel a 40 pacientes confirmados", "Lo que las clínicas más rentables nunca te contaron".',
  ].join('\n');

  const cmCharacterGuide = context.cmCharacterReady && context.cmCharacters?.length
    ? [
        `Biblioteca de CMs virtuales listas (${context.cmCharacters.length}): ${JSON.stringify(context.cmCharacters)}`,
        'OBLIGATORIO: incluye al menos 1 post con visualFormat talking-head (video con lip-sync de la CM).',
        'talking-head en TikTok o Instagram Reels: platform instagram/tiktok, visualTemplateId story-vertical, imageDestination story.',
        'Elige cmCharacterId según tono (formal → ejecutiva, cercano → juvenil).',
        'visualDescription en talking-head: solo fondo/ambiente del reel (consultorio, oficina moderna, luz natural). NO describas otra persona.',
        'REGLAS CRÍTICAS PARA EL BODY DE TALKING-HEAD (guion hablado para avatar):',
        '1. LONGITUD: Máximo 45 a 60 palabras (18 a 24 segundos). El avatar de video tiene un límite de duración estricto; textos más largos se cortan antes de terminar la frase final.',
        '2. ESTRICTAMENTE CERO EMOJIS: Prohibido incluir emojis en el body hablado (la voz sintética no los lee y provocan cortes de sincronización labial).',
        '3. CERO HASHTAGS: Prohibido incluir hashtags (#) en el body hablado. Los hashtags van únicamente en el campo hashtags.',
        '4. TONO: Natural, primera persona, conversacional, sin timestamps ni acotaciones de producción entre paréntesis.',
        'En posts estáticos/carousel el sistema superpone el retrato de la CM en la portada.',
        'En talking-head el sistema añade automáticamente capturas del media kit: intro de producto (~3 s) + PiP con la app durante el reel.',
      ].join('\n')
    : context.cmCharacterReady
      ? [
          'La marca tiene CM virtual lista (retrato + lip-sync en español).',
          'OBLIGATORIO: al menos 1 post talking-head en TikTok o Instagram Reels (story-vertical).',
          'visualDescription en talking-head: fondo/ambiente del reel, NO otra persona.',
          'REGLAS DEL BODY TALKING-HEAD: 45-60 palabras máximo (18-24 s), CERO emojis, CERO hashtags en el texto hablado, sin timestamps ni direcciones de escena.',
        ].join('\n')
      : 'No hay CM virtual lista: NO uses visualFormat talking-head. TikTok→image vertical.';

  const countInstruction = context.postsPerPlatform
    ? `Genera exactamente ${context.postsPerPlatform} posts para CADA plataforma (${context.platforms.join(', ')}), ${context.count} posts en total.`
    : `Genera ${context.count} posts de alta calidad para redes sociales siguiendo las guías de cada plataforma.`;

  const userPrompt = [
    `Plataformas objetivo: ${context.platforms.join(', ')}`,
    context.postsPerPlatform
      ? `Cantidad: ${context.postsPerPlatform} posts por plataforma (${context.count} en total)`
      : `Cantidad de posts: ${context.count}`,
    platformGuides,
    toneGuide,
    topicsGuide,
    brandContext,
    knowledgeGuide,
    productFocus,
    competitorIntelGuide,
    revisionGuide,
    mediaKitGuide,
    libraryFoldersGuide,
    cmCharacterGuide,
    creativeDesignGuide,
    viralHooksGuide,
    `Instrucción: ${countInstruction}`,
    context.cmCharacterReady
      ? 'visualFormat: ≥1 talking-head (TikTok o Instagram Reels; body = guion hablado 45-60 palabras, CERO emojis, CERO hashtags, 18-24 s); carruseles educativos→carousel; resto→image.'
      : 'visualFormat: carruseles educativos→carousel; resto→image (TikTok incluido: imagen vertical).',
    'visualDescription = brief de arte para fotografía o escena IA (ambiente, iluminación cinematográfica, personas reales, emoción auténtica, detalles del nicho). Piensa en un anuncio publicitario de alta gama (editorial / Vogue / Apple / documental), NUNCA en stock genérico, wireframes ni fondos planos vacíos.',
    'visualTemplateId: MAYORITARIAMENTE "ai-art" (Arte IA: afiches publicitarios de alta conversión con personas en su entorno, mockup integrado y tipografía comercial). Reserva "product-hero" o "promo-cta" solo para posts técnicos puntuales.',
    revisionWantsMediaKit
      ? [
          'Carrusel con MEDIA KIT (3 slides): cada frame lleva una captura REAL distinta del kit.',
          'body = exactamente 3 líneas o bullets, una idea por slide.',
          'visualHeadline = solo el hook del slide 1 (máx 6 palabras). visualCta = slide 3.',
          'NO repitas el mismo titular en los 3 frames.',
          'visualDescription = cómo enmarcar la captura (ej. app iOS en iPhone).',
        ].join('\n')
      : 'Carrusel (3 slides): slide 1 = hook; slide 2 = feature; slide 3 = CTA.',
    'visualHeadline / visualSubline / visualCta = textos cortos DENTRO del diseño (sin hashtags).',
    'targetPainPoint = dolor humano o fricción comercial concreta que el post ataca directamente (ej: "Miedo a pagar de más por herramientas lentas").',
    'strategicAngle = ángulo de diferenciación competitiva frente al mercado o rivales (ej: "Configuración en 3 minutos sin código vs 48 horas de consultoría").',
    'persuasionFramework = marco de persuasión aplicado (PAS, BAB, SocialProof, Contrarian, FOMO o DirectOffer).',
    'visualIntent = intención visual estructurada (goal, subject, style, preferLayout, scene, carouselStructure).',
    'ESTRATEGIA VISUAL AL PREPARAR DÍA O SEMANA: Asigna visualTemplateId="ai-art" y visualIntent.preferLayout="ai-art" a la mayoría de las publicaciones (mínimo 70-80% de la tanda) para generar creativos publicitarios integrales de alto impacto. En visualDescription incluye siempre la composición del afiche, el contexto humano y la interacción con el producto.',
    'visualIntent.scene=clinical para salud; workspace para oficina/SaaS; hand-phone para stories; abstract-premium para arte de marca; y para eventos/bodas/lifestyle describe el entorno real en visualDescription.',
    'Si usas creative-scene, rellena visualIntent.scene según industria/plataforma.',
    'body = copy publicable listo, sin marcadores de tiempo ni direcciones de escena.',
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    systemPrompt: buildSystemPrompt(),
    userPrompt,
    temperature: context.revisionBrief?.trim() ? 0.45 : 0.6,
  };
}

function buildSystemPrompt(): string {
  return (
    'Eres un Director Creativo y Copywriter de Respuesta Directa de clase mundial, especializado en marketing viral y conversión en redes sociales (Instagram, LinkedIn, X, TikTok, Facebook). ' +
    'Generas copy de alta retención que detiene el scroll en los primeros 3 segundos, despierta interés genuino o dolor latente y convierte seguidores en clientes potenciales. ' +
    'NUNCA inicies con saludos pasivos ni fórmulas genéricas. Optimiza las primeras 2 líneas con términos de búsqueda semántica (SEO). ' +
    'Si hay un producto en foco, todos los posts deben posicionar y vender exclusivamente ESE producto con ángulos persuasivos y ganchos de alta conversión. ' +
    'Responde SOLO con JSON válido con esta estructura exacta:\n' +
    JSON.stringify({
      summary: 'resumen de la tanda de publicaciones generadas',
      posts: [
        {
          id: 'post-1',
          platform: 'instagram | linkedin | twitter | facebook | tiktok',
          title: 'título o idea principal del post',
          body: 'texto completo del post con saltos de línea y emojis apropiados',
          hashtags: ['hashtag1', 'hashtag2'],
          targetPainPoint: 'dolor concreto que ataca el post (ej: Frustración por procesos manuales lentos)',
          strategicAngle: 'ventaja diferencial vs competencia (ej: Automatización en 1 clic vs semanas de desarrollo)',
          persuasionFramework: 'PAS | BAB | SocialProof | Contrarian | FOMO | DirectOffer',
          visualDescription: 'escena visual para IA — SIN repetir el body ni hashtags',
          visualTemplateId: 'product-hero | promo-cta | creative-scene | ai-art',
          visualHeadline: 'titular corto para la pieza gráfica (3-8 palabras, sin hashtags)',
          visualSubline: 'subtítulo opcional (máx 14 palabras)',
          visualCta: 'CTA corto para botón visual (2-4 palabras)',
          visualFormat: 'image | carousel | talking-head',
          imageDestination: 'feed | story',
          bestTime: 'mejor hora para publicar',
          targetAudience: 'audiencia objetivo de este post',
          callToAction: 'llamado a la acción claro',
          tone: 'tono usado en este post',
          cmCharacterId: 'uuid de la CM virtual (solo talking-head)',
          visualIntent: {
            goal: 'objetivo visual (educar, vender, inspirar…)',
            subject: 'tema principal de la pieza gráfica',
            style: 'minimal | bold | luxury | editorial | playful | technical | photoreal | illustration | flatlay | infographic',
            preferLayout: 'template | ai-art | creative-scene | auto',
            scene: 'auto | workspace | hand-phone | clinical | abstract-premium',
            carouselStructure: 'hook-feature-cta | listicle | before-after | step-by-step | multi-stat',
          },
        },
      ],
      publishingGuide: 'guía de publicación explicando la estrategia',
      generatedAt: 'ISO8601',
    })
  );
}

export function buildToolAwarePrompt(userPrompt: string, toolResults: string): string {
  if (!toolResults) return userPrompt;
  return `${userPrompt}\n\nDATOS DEL SISTEMA (usa esta información para enriquecer tus decisiones visuales):\n${toolResults}`;
}

export function buildSystemPromptWithTools(systemPrompt: string, toolResults: string): string {
  if (!toolResults) return systemPrompt;
  return (
    systemPrompt +
    `\n\n---\nDATOS ENRIQUECIDOS DEL SISTEMA (usa esta información para contextualizar visualDescription, visualIntent, y la selección de estilo visual):\n${toolResults}`
  );
}
