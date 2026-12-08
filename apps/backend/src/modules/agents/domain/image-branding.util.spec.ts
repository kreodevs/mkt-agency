import {
  buildBrandedImagePrompt,
  sanitizeVisualPromptForLogoOverlay,
} from './image-branding.util';

describe('image-branding.util', () => {
  it('strips brand name from visual prompt when logo will overlay', () => {
    const input =
      'Hero product visual for OralTrack: patient dashboard. Bold OralTrack wordmark top left.';
    const sanitized = sanitizeVisualPromptForLogoOverlay(input, 'OralTrack');

    expect(sanitized).not.toMatch(/oraltrack/i);
    expect(sanitized).toContain('la marca');
  });

  it('does not ask IA to render brand name when hasLogo is true', () => {
    const prompt = buildBrandedImagePrompt({
      productName: 'OralTrack',
      visualDescription: 'Hero visual for OralTrack with glowing title',
      hasLogo: true,
    });

    expect(prompt).toContain('NO escribas el nombre de la marca');
    expect(prompt).toContain('se superpone después por software');
    expect(prompt).not.toContain('incluye el nombre de forma legible');
    expect(prompt).not.toMatch(/Hero visual for OralTrack/i);
  });

  it('allows brand name in image when there is no logo asset', () => {
    const prompt = buildBrandedImagePrompt({
      productName: 'OralTrack',
      visualDescription: 'Hero visual',
      hasLogo: false,
    });

    expect(prompt).toContain('incluye el nombre de forma legible');
  });

  it('builds a commercial marketing ad poster prompt when visualHeadline is provided', () => {
    const prompt = buildBrandedImagePrompt({
      productName: 'Alebrije MemoriA',
      visualDescription: 'Auditorio con asistentes alzando teléfonos',
      hasLogo: false,
      visualHeadline: 'Tu convención, vista por todos los asistentes',
      visualSubline: 'Eventos corporativos',
      visualCta: 'Pregunta por tu evento →',
    });

    expect(prompt).toContain('COMMERCIAL MARKETING AD POSTER');
    expect(prompt).toContain('Tu convención, vista por todos los asistentes');
    expect(prompt).toContain('Do NOT draw any clickable-looking CTA pill button');
    expect(prompt).not.toContain('CALL TO ACTION BUTTON');
    expect(prompt).not.toContain('Pregunta por tu evento →');
    expect(prompt).not.toContain('ABSOLUTELY ZERO TEXT');
  });

  it('prohibits AI from inventing footer/logo/mascot in marketing creative when hasLogo is true', () => {
    const prompt = buildBrandedImagePrompt({
      productName: 'Alebrije MemoriA',
      visualDescription: 'Auditorio con asistentes',
      hasLogo: true,
      visualHeadline: 'Tu convención, vista por todos los asistentes',
      visualSubline: 'Eventos corporativos',
      visualCta: 'Pregunta por tu evento →',
    });

    expect(prompt).toContain('BOTTOM SAFE ZONE (NO FOOTER, NO CTA BUTTONS)');
    expect(prompt).toContain('Do NOT draw any white footer bar');
    expect(prompt).toContain('Do NOT draw, invent, or render any brand emblem, mascot');
    expect(prompt).not.toContain('editorial micro-labels');
    expect(prompt).not.toContain('space for the official logo');
    expect(prompt).not.toContain('${productName}');
  });

  it('renders plain single-sentence subline as verbatim subtitle without asking for checkmarks', () => {
    const prompt = buildBrandedImagePrompt({
      productName: 'Alebrije MemoriA',
      visualDescription: 'Mano sosteniendo smartphone en evento',
      hasLogo: true,
      visualHeadline: 'El fin de las carpetas de Drive',
      visualSubline: 'SaaS de recuerdos con IA para planners de eventos en México',
      visualCta: 'Agenda un demo B2B',
    });

    expect(prompt).toContain('SUBHEADLINE TYPOGRAPHY');
    expect(prompt).toContain('SaaS de recuerdos con IA para planners de eventos en México');
    expect(prompt).toContain('Do NOT turn it into a checklist');
    expect(prompt).not.toContain('CATEGORY & FEATURE CHECKLIST');
    expect(prompt).not.toContain('format each benefit item');
  });

  it('renders bulleted subline as exact verbatim checklist items without inventing extras', () => {
    const prompt = buildBrandedImagePrompt({
      productName: 'Alebrije MemoriA',
      visualDescription: 'Mano sosteniendo smartphone en evento',
      hasLogo: true,
      visualHeadline: 'El fin de las carpetas de Drive',
      visualSubline: 'Eventos corporativos • Entrada con QR • Galería en tiempo real',
      visualCta: 'Agenda un demo B2B',
    });

    expect(prompt).toContain('SUBHEADLINE & EXACT CHECKLIST');
    expect(prompt).toContain('category line "Eventos corporativos"');
    expect(prompt).toContain('circular checkmark "✓" with exact text "Entrada con QR"');
    expect(prompt).toContain('circular checkmark "✓" with exact text "Galería en tiempo real"');
    expect(prompt).toContain('Strictly NO extra bullets, NO invented benefits');
  });
});
