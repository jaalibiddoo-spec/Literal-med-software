import type {
  BookCoverConfig,
  BookCoverMotifId,
  BookCoverStyleId,
  GeneratedBook,
} from '../types/studio';

interface CoverPalette {
  name: string;
  bgTop: string;
  bgBottom: string;
  frame: string;
  accent: string;
  title: string;
  muted: string;
  isLight: boolean;
}

export const COVER_STYLES: Record<BookCoverStyleId, CoverPalette> = {
  'heritage-emerald': {
    name: 'Heritage Emerald & Gold',
    bgTop: '#062620',
    bgBottom: '#0D3B32',
    frame: '#D4A853',
    accent: '#E9C46A',
    title: '#FAF8F2',
    muted: '#B7D4CC',
    isLight: false,
  },
  'modern-minimal': {
    name: 'Modern Editorial Slate',
    bgTop: '#0F172A',
    bgBottom: '#1E293B',
    frame: '#334155',
    accent: '#2DD4BF',
    title: '#F8FAFC',
    muted: '#94A3B8',
    isLight: false,
  },
  'cinematic-dusk': {
    name: 'Cinematic Crimson Dusk',
    bgTop: '#1F1218',
    bgBottom: '#3B1922',
    frame: '#9F4A54',
    accent: '#F59E0B',
    title: '#FFFBF7',
    muted: '#E2C4C8',
    isLight: false,
  },
  'clothbound-ivory': {
    name: 'Classic Ivory Clothbound',
    bgTop: '#F5F0E4',
    bgBottom: '#EAE2D0',
    frame: '#8C6D46',
    accent: '#0F766E',
    title: '#1C1917',
    muted: '#57534E',
    isLight: true,
  },
  'ethiopian-heritage': {
    name: 'Ethiopian Heritage (Green, Gold & Crimson)',
    bgTop: '#0B2419',
    bgBottom: '#163826',
    frame: '#E0A82E',
    accent: '#F4C44E',
    title: '#FCF9F0',
    muted: '#CBE2D3',
    isLight: false,
  },
};

export const COVER_MOTIFS: Array<{ id: BookCoverMotifId; label: string }> = [
  { id: 'ethiopian-tibeb', label: 'Ethiopian Tibeb & Aksum' },
  { id: 'highlands', label: 'Highland Ridges' },
  { id: 'geometric-lattice', label: 'Woven Heritage Border' },
  { id: 'acoustic-waves', label: 'Acoustic Harmonics' },
  { id: 'sunburst', label: 'Horizon Sunburst' },
  { id: 'clean-typo', label: 'Pure Typography' },
];

function wrapCoverLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function getLangLabel(lang: GeneratedBook['language']): string {
  switch (lang) {
    case 'om':
      return 'AFAAN OROMOO';
    case 'am':
      return 'አማርኛ · AMHARIC';
    case 'trilingual':
      return 'AFAAN OROMOO · አማርኛ · ENGLISH';
    default:
      return 'ENGLISH EDITION';
  }
}

export function renderBookCoverToDataUrl(
  book: Pick<GeneratedBook, 'title' | 'subtitle' | 'genre' | 'language'>,
  config: BookCoverConfig,
  width = 1200,
  height = 1800
): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const palette = COVER_STYLES[config.style] ?? COVER_STYLES['heritage-emerald'];

  // Background vertical gradient
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, palette.bgTop);
  grad.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle cloth/paper texture dots
  ctx.fillStyle = palette.isLight ? 'rgba(0,0,0,0.025)' : 'rgba(255,255,255,0.025)';
  for (let gx = 0; gx < width; gx += 18) {
    for (let gy = 0; gy < height; gy += 18) {
      if ((gx + gy) % 36 === 0) {
        ctx.fillRect(gx, gy, 2, 2);
      }
    }
  }

  // Spine crease shadow on left edge
  const spineGrad = ctx.createLinearGradient(0, 0, 64, 0);
  spineGrad.addColorStop(0, 'rgba(0,0,0,0.28)');
  spineGrad.addColorStop(0.55, 'rgba(255,255,255,0.06)');
  spineGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = spineGrad;
  ctx.fillRect(0, 0, 64, height);

  // Outer editorial border frame
  const pad = 74;
  ctx.strokeStyle = palette.frame;
  ctx.lineWidth = 3;
  ctx.strokeRect(pad, pad, width - pad * 2, height - pad * 2);

  if (config.motif === 'geometric-lattice') {
    // Traditional diamond lattice band along top & bottom inside border
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2.5;
    const bandYTop = pad + 26;
    const bandYBot = height - pad - 26;
    for (let x = pad + 32; x < width - pad - 32; x += 48) {
      drawDiamond(ctx, x, bandYTop, 14);
      drawDiamond(ctx, x, bandYBot, 14);
    }
  } else if (config.motif === 'ethiopian-tibeb') {
    // Woven Ethiopian Tibeb ribbon along top & bottom borders (green, gold, crimson + diamonds)
    const tibebColors = ['#1B7A43', '#E0A82E', '#B8292F'];
    const bandTop = pad + 14;
    const bandBot = height - pad - 34;
    const innerW = width - pad * 2 - 28;
    const bandX = pad + 14;
    tibebColors.forEach((clr, idx) => {
      ctx.fillStyle = clr;
      ctx.fillRect(bandX, bandTop + idx * 6, innerW, 4);
      ctx.fillRect(bandX, bandBot + idx * 6, innerW, 4);
    });
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2;
    for (let x = pad + 42; x < width - pad - 42; x += 56) {
      drawDiamond(ctx, x, bandTop + 34, 11);
      drawDiamond(ctx, x, bandBot - 16, 11);
    }
  }

  const contentX = pad + 72;
  const contentW = width - (pad + 72) * 2;

  // Top Genre & Language Kicker
  ctx.textBaseline = 'top';
  ctx.font = '600 28px "Plus Jakarta Sans", "Noto Sans Ethiopic", sans-serif';
  ctx.fillStyle = palette.accent;
  const kicker = `${book.genre.toUpperCase()}  ·  ${getLangLabel(book.language)}`;
  ctx.fillText(kicker.slice(0, 56), contentX, pad + 74);

  // Divider line
  ctx.strokeStyle = palette.frame;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(contentX, pad + 132);
  ctx.lineTo(width - contentX, pad + 132);
  ctx.stroke();

  // Title Block
  const titleText = book.title.trim() || 'Untitled Edition';
  const titleFontSize = titleText.length > 48 ? 72 : titleText.length > 26 ? 86 : 102;
  ctx.font = `800 ${titleFontSize}px "Plus Jakarta Sans", "Noto Sans Ethiopic", "Nyala", sans-serif`;
  ctx.fillStyle = palette.title;
  const titleLines = wrapCoverLines(ctx, titleText, contentW).slice(0, 5);
  let y = pad + 210;
  for (const ln of titleLines) {
    ctx.fillText(ln, contentX, y);
    y += titleFontSize * 1.24;
  }

  // Subtitle
  if (book.subtitle?.trim()) {
    y += 22;
    ctx.font = '500 38px "DM Sans", "Noto Sans Ethiopic", "Nyala", sans-serif';
    ctx.fillStyle = palette.muted;
    const subLines = wrapCoverLines(ctx, book.subtitle.trim(), contentW).slice(0, 3);
    for (const ln of subLines) {
      ctx.fillText(ln, contentX, y);
      y += 52;
    }
  }

  // Center Artwork Motif Region
  const artCenterX = width / 2;
  const artCenterY = Math.max(y + 220, height * 0.62);
  drawCoverMotif(ctx, config.motif, artCenterX, artCenterY, contentW, palette);

  // Bottom Author Signature
  const authorY = height - pad - 130;
  ctx.strokeStyle = palette.frame;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(contentX, authorY - 28);
  ctx.lineTo(width - contentX, authorY - 28);
  ctx.stroke();

  ctx.font = '600 34px "Plus Jakarta Sans", "Noto Sans Ethiopic", sans-serif';
  ctx.fillStyle = palette.title;
  const authorLine = config.authorName.trim() || 'Independent Author';
  ctx.fillText(authorLine, contentX, authorY);

  ctx.font = '500 24px "DM Sans", sans-serif';
  ctx.fillStyle = palette.muted;
  ctx.fillText('Qubee & Fidel Studio Edition', contentX, authorY + 48);

  return canvas.toDataURL('image/png');
}

function drawDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number
) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - size);
  ctx.lineTo(cx + size, cy);
  ctx.lineTo(cx, cy + size);
  ctx.lineTo(cx - size, cy);
  ctx.closePath();
  ctx.stroke();
}

function drawCoverMotif(
  ctx: CanvasRenderingContext2D,
  motif: BookCoverMotifId,
  cx: number,
  cy: number,
  maxW: number,
  palette: CoverPalette
) {
  ctx.save();
  if (motif === 'highlands') {
    const left = cx - maxW * 0.48;
    const right = cx + maxW * 0.48;
    const base = cy + 160;

    // Rising sun circle behind ridges
    ctx.fillStyle = palette.accent;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(cx + 60, cy - 35, 92, 0, Math.PI * 2);
    ctx.fill();

    // Distant ridge
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = palette.frame;
    ctx.beginPath();
    ctx.moveTo(left, base);
    ctx.lineTo(left + maxW * 0.25, cy - 45);
    ctx.lineTo(left + maxW * 0.52, cy + 55);
    ctx.lineTo(left + maxW * 0.78, cy - 75);
    ctx.lineTo(right, base);
    ctx.closePath();
    ctx.fill();

    // Foreground ridge
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = palette.bgTop;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(left, base);
    ctx.lineTo(left + maxW * 0.18, cy + 40);
    ctx.lineTo(left + maxW * 0.42, cy - 10);
    ctx.lineTo(left + maxW * 0.65, cy + 80);
    ctx.lineTo(left + maxW * 0.86, cy + 15);
    ctx.lineTo(right, base);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (motif === 'acoustic-waves') {
    ctx.strokeStyle = palette.accent;
    for (let ring = 1; ring <= 6; ring++) {
      ctx.globalAlpha = 0.85 - ring * 0.11;
      ctx.lineWidth = Math.max(2, 6 - ring * 0.6);
      ctx.beginPath();
      ctx.arc(cx, cy, ring * 44, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fill();
  } else if (motif === 'sunburst') {
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2;
      ctx.globalAlpha = i % 2 === 0 ? 0.78 : 0.35;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * 46, cy + Math.sin(angle) * 46);
      ctx.lineTo(cx + Math.cos(angle) * 210, cy + Math.sin(angle) * 210);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    ctx.fill();
  } else if (motif === 'geometric-lattice') {
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    for (let step = 1; step <= 4; step++) {
      ctx.globalAlpha = 0.9 - step * 0.15;
      drawDiamond(ctx, cx, cy, step * 52);
    }
  } else if (motif === 'ethiopian-tibeb') {
    // Aksumite stepped obelisk silhouette framed by woven Tibeb medallion
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    for (let step = 1; step <= 3; step++) {
      ctx.globalAlpha = 0.78 - step * 0.16;
      drawDiamond(ctx, cx, cy + 10, 86 + step * 44);
    }
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = palette.bgTop;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3.5;
    const obW = 68;
    const obH = 260;
    const obX = cx - obW / 2;
    const obY = cy - obH / 2 + 12;
    ctx.beginPath();
    ctx.moveTo(obX + 10, obY + obH);
    ctx.lineTo(obX + 16, obY + 34);
    ctx.arc(cx, obY + 34, obW / 2 - 16, Math.PI, 0, false);
    ctx.lineTo(obX + obW - 10, obY + obH);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Carved Aksumite cross-windows & Tibeb stripes
    ctx.fillStyle = '#1B7A43';
    ctx.fillRect(cx - 18, obY + 62, 36, 8);
    ctx.fillStyle = '#E0A82E';
    ctx.fillRect(cx - 18, obY + 74, 36, 8);
    ctx.fillStyle = '#B8292F';
    ctx.fillRect(cx - 18, obY + 86, 36, 8);
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2;
    for (let row = 0; row < 4; row++) {
      ctx.strokeRect(cx - 16, obY + 114 + row * 34, 32, 22);
    }
  }
  ctx.restore();
}
