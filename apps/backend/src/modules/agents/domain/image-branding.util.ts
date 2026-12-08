import type { ContentVisualFormat } from '../../content/domain/content.constants';

/** Esquina donde Sharp superpone el logo del producto tras la generación IA. */
export const PRODUCT_LOGO_CORNER = 'top-left' as const;

const LOGO_CORNER_LABEL_ES = 'esquina superior izquierda';

export interface BrandedImagePromptInput {
  productName: string;
  title?: string;
  visualDescription?: string;
  /** When set, used as primary visual scene instead of generic visualDescription. */
  artRecipeBasePrompt?: string;
  hasLogo: boolean;
  visualFormat?: ContentVisualFormat;
  primaryColor?: string;
  visualStyle?: string;
  competitorAngle?: string | null;
  visualHeadline?: string | null;
  visualSubline?: string | null;
  visualCta?: string | null;
  allowNativeText?: boolean;
}

/** Split explicit checklist/bullet sublines (separated by •, |, ✓, ✔, or newlines). */
function parseExplicitSublineItems(subline: string): string[] {
  if (!/[•|✓✔\n]/.test(subline)) {
    return [subline.trim()].filter(Boolean);
  }
  return subline
    .split(/[•|✓✔\n]+/)
    .map((part) => part.replace(/^[-*–—\s]+/, '').trim())
    .filter(Boolean);
}

/** Remove renderable brand name tokens when the official logo is composited afterwards. */
export function sanitizeVisualPromptForLogoOverlay(
  prompt: string,
  productName: string,
): string {
  const name = productName.trim();
  if (!name || !prompt.trim()) {
    return prompt;
  }

  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return prompt
    .replace(new RegExp(`"${escaped}"`, 'gi'), '"la marca"')
    .replace(new RegExp(`'${escaped}'`, 'gi'), "'la marca'")
    .replace(new RegExp(`\\b${escaped}\\b`, 'gi'), 'la marca');
}

export function buildBrandedImagePrompt(input: BrandedImagePromptInput): string {
  const productName = input.productName.trim() || 'la marca';
  const hasLogo = input.hasLogo;

  const headline = input.visualHeadline?.trim();
  const subline = input.visualSubline?.trim();
  const isMarketingCreative = Boolean(headline || input.allowNativeText);

  const rawScene =
    input.artRecipeBasePrompt?.trim() ||
    input.visualDescription?.trim() ||
    (input.title?.trim() ? `Concepto visual fotográfico para ${input.title.trim()}` : '');
  const scene = hasLogo && !isMarketingCreative
    ? sanitizeVisualPromptForLogoOverlay(rawScene, productName)
    : rawScene;

  const parts: string[] = [];

  if (isMarketingCreative) {
    parts.push(
      'COMMERCIAL MARKETING AD POSTER & HIGH-CONVERTING SOCIAL MEDIA CREATIVE:',
      `High-converting, editorial marketing poster ad for "${productName}". Professional advertising layout, premium graphic design, perfectly balanced hierarchy.`,
    );

    if (headline) {
      parts.push(
        `HEADLINE TYPOGRAPHY: Prominently feature this bold, high-contrast headline in Spanish at the top in clean modern sans-serif: "${headline}". Perfect Spanish typography, no typos, immaculate letter rendering.`,
      );
    }

    if (subline) {
      const sublineItems = parseExplicitSublineItems(subline);
      if (sublineItems.length >= 2) {
        const formattedItems =
          sublineItems.length >= 3
            ? [
                `category line "${sublineItems[0]}" in vibrant brand accent color`,
                ...sublineItems.slice(1).map((item) => `circular checkmark "✓" with exact text "${item}"`),
              ].join('; ')
            : sublineItems
                .map((item) => `circular checkmark "✓" with exact text "${item}"`)
                .join('; ');
        parts.push(
          `SUBHEADLINE & EXACT CHECKLIST: Directly below the headline, render ONLY these exact Spanish items verbatim: ${formattedItems}. Strictly NO extra bullets, NO invented benefits, and NO additional lines of text.`,
        );
      } else {
        parts.push(
          `SUBHEADLINE TYPOGRAPHY: Directly below the headline, render ONLY this exact Spanish subtitle verbatim in clean readable sans-serif (1 to 2 lines, subtle brand accent color allowed): "${subline}". Do NOT turn it into a checklist, do NOT draw checkmark icons, and do NOT invent any extra bullet points, benefits, or paragraphs.`,
        );
      }
    }

    parts.push(
      hasLogo
        ? 'BOTTOM SAFE ZONE (NO FOOTER, NO CTA BUTTONS): Give the hero visual/photography maximum prominence in the center and lower-middle area. Do NOT draw any clickable-looking CTA pill button, web button, or action arrow inside the image (the call to action lives in the post caption). Keep the bottom 12% of the canvas as a completely clean, uncluttered continuation of the background scene. Do NOT draw any white footer bar, bottom strip, divider line, tagline, copyright notice, legal text, badge, box, or placeholder text. Do NOT draw, invent, or render any brand emblem, mascot, animal icon, crest, wordmark, or logo graphic anywhere in the image. The brand footer and logo are composited programmatically after generation.'
        : 'BOTTOM SAFE ZONE (NO FOOTER, NO CTA BUTTONS): Give the hero visual/photography maximum prominence in the center and lower-middle area. Do NOT draw any clickable-looking CTA pill button, web button, or action arrow inside the image (the call to action lives in the post caption). Keep the bottom 12% of the canvas as a completely clean, uncluttered continuation of the background scene. Do NOT draw any white footer bar, bottom strip, copyright notice, legal text, badges, or corner labels. The brand footer is composited programmatically after generation.',
    );

    if (scene) {
      parts.push(`ESCENA Y COMPOSICIÓN: ${scene}`);
    }

    parts.push(
      `DIRECTRICES VISUALES Y MOCKUPS: Composición publicitaria de nivel agencia y performance marketing. Si el concepto involucra una app móvil o recuerdos digitales, incluye en primer plano un mockup hiperrealista (por ejemplo, una mano sosteniendo un smartphone moderno mostrando la interfaz real con cuadrícula de fotos o funciones activas${hasLogo ? '' : ` de "${productName}"`}) perfectamente integrado con la iluminación ambiental de la escena de fondo. Si involucra eventos (bodas, XV años, convenciones, bautizos), muestra a los protagonistas y a los invitados interactuando alegremente capturando fotos con sus teléfonos. Si es un concepto mágico de marca, ilustra el símbolo resplandeciente rodeado de fotografías flotantes con destellos dorados.`,
      `CONTROL DE TEXTO Y LIMPIEZA: Renderiza ÚNICA Y EXACTAMENTE (verbatim) los textos especificados en HEADLINE y SUBHEADLINE — todo estrictamente en español. ESTRICTAMENTE PROHIBIDO dibujar botones CTA falsos en píldora o botones web clicables ("Ver más →", "Agenda demo →", etc.), inventar precios, montos de dinero ($), tarjetas de planes/pricing, tablas comparativas, diagramas con texto pequeño, párrafos adicionales, viñetas/checklists extra, textos de relleno o galimatías, etiquetas flotantes o banners repetidos sobre la fotografía, barras de footer, líneas de copyright (©), palabras en inglés o metadatos ("Pricing", "Benefit", "editorial", "micro-labels", "official logo", "tagline"), números de serie inventados (como CJ201), sellos falsos o marcas de agua.${hasLogo ? ' PROHIBIDO inventar o dibujar isotipos, emblemas, placeholders o mascotas gráficas de marca.' : ''}`,
    );

    if (input.visualFormat === 'carousel') {
      parts.push('Formato visual: carrusel publicitario de 3 imágenes secuenciales para redes sociales.');
    }

    if (input.primaryColor?.trim()) {
      parts.push(`Paleta de marca con acentos en ${input.primaryColor.trim()}.`);
    }

    if (input.visualStyle?.trim()) {
      parts.push(`Estética visual: ${input.visualStyle.trim()}.`);
    }

    if (input.competitorAngle?.trim()) {
      parts.push(`Ángulo de diferenciación: ${input.competitorAngle.trim()}`);
    }

    parts.push('Pieza publicitaria lista para publicar, alta conversión visual para feed de Instagram o LinkedIn.');
    return parts.join(' ');
  }

  parts.push(
    'CRITICAL REQUIREMENT - ABSOLUTELY ZERO TEXT IN IMAGE: ' +
      'Do NOT paint, write, or generate ANY words, letters, phrases, headlines, subtitles, quotes, or typography inside the image. ' +
      'The generated background must be 100% clean photography/artwork with NO written words in any language (no Spanish, no Italian, no English words painted in the image). ' +
      'All words, headlines, and copywriting are composited digitally in post-processing. Clean negative space only.',
    'ESTRICTAMENTE PROHIBIDO: CERO PALABRAS, CERO TEXTO Y CERO LETRAS DENTRO DE LA IMAGEN. ' +
      'NO dibujes ni escribas ningún titular, ni frases en la imagen. La foto debe ser 100% limpia de texto.',
  );

  if (hasLogo) {
    parts.push(
      'Imagen de marketing para redes sociales. El logo oficial de la marca se superpone después por software.',
      'CRÍTICO: NO escribas el nombre de la marca, ni wordmarks, ni logotipos tipográficos, ni titulares con el nombre del producto dentro de la imagen.',
      `Deja limpia la ${LOGO_CORNER_LABEL_ES} — sin texto, sin cajas vacías, sin placeholders.`,
      'NO incluyas logos, monogramas, marcas de agua ni símbolos de marca generados por IA.',
    );
  } else {
    parts.push(
      `Imagen de marketing para el producto "${productName}".`,
      'Debe ser claramente sobre este producto/marca, no un visual genérico intercambiable.',
      `La imagen debe estar claramente asociada al producto/marca "${productName}" — incluye el nombre de forma legible en el diseño.`,
    );
  }

  parts.push(
    'NO renderices el texto del post, hashtags, captions ni copy publicable dentro de la imagen.',
    'ESTILO Y COMPOSICIÓN: Fotografía publicitaria cinematográfica o arte editorial de alta gama. ' +
      'ESTRICTAMENTE PROHIBIDO: NO generes clip-art, iconos vectoriales 2D, diagramas, esquemas, infografías, ' +
      'códigos QR falsos, logos de WhatsApp o terceras empresas, ni texto dibujado a mano. ' +
      'La imagen debe ser una escena fotográfica o visual orgánica y completa.',
  );

  if (scene) {
    parts.push(`Escena visual (solo composición/fotografía/ilustración): ${scene}`);
  }

  if (input.visualFormat === 'carousel') {
    parts.push('Formato visual: carrusel de 3 imágenes relacionadas para redes sociales.');
  }

  if (input.primaryColor?.trim()) {
    parts.push(`Usa la paleta de marca con acento en ${input.primaryColor.trim()} (sin texto en la imagen).`);
  }

  if (input.visualStyle?.trim()) {
    parts.push(`Estética: ${input.visualStyle.trim()}.`);
  }

  if (input.competitorAngle?.trim()) {
    parts.push(`Diferenciación visual frente a competencia: ${input.competitorAngle.trim()}`);
  }

  if (hasLogo) {
    parts.push(
      `El branding lo aporta únicamente el logo superpuesto en la ${LOGO_CORNER_LABEL_ES}; la escena no debe duplicar el nombre.`,
    );
  }

  parts.push(
    'Estilo profesional para redes sociales (Instagram/LinkedIn), alta calidad, sin texto ilegible ni marcas ajenas.',
  );

  return parts.join(' ');
}
