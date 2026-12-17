/**
 * Zero-cost offline procedural canvas backdrop generator for ShortLoom Thumbnail Studio.
 * Parses mood/color keywords from a creator prompt to render realistic high-res studio lighting backdrops.
 */
export function generateProceduralBackdropDataUrl(
  prompt: string,
  width = 1280,
  height = 720
): string {
  const q = prompt.toLowerCase();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  let cBase1 = '#080B14';
  let cBase2 = '#0F172A';
  let cRim1 = '#2563EB';
  let cRim2 = '#38BDF8';

  if (q.includes('cyan') || q.includes('neon') || q.includes('cyber')) {
    cBase1 = '#020617';
    cBase2 = '#0C4A6E';
    cRim1 = '#06B6D4';
    cRim2 = '#3B82F6';
  } else if (q.includes('emerald') || q.includes('green') || q.includes('money')) {
    cBase1 = '#022C22';
    cBase2 = '#0F172A';
    cRim1 = '#10B981';
    cRim2 = '#38BDF8';
  } else if (q.includes('gold') || q.includes('warm') || q.includes('fire')) {
    cBase1 = '#0F172A';
    cBase2 = '#1E293B';
    cRim1 = '#F59E0B';
    cRim2 = '#3B82F6';
  } else if (q.includes('purple') || q.includes('studio')) {
    cBase1 = '#090A14';
    cBase2 = '#1E1B4B';
    cRim1 = '#3B82F6';
    cRim2 = '#818CF8';
  }

  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, cBase1);
  bg.addColorStop(1, cBase2);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural light streaks (desk & studio shelves glow)
  const g1 = ctx.createRadialGradient(width * 0.78, height * 0.42, 20, width * 0.78, height * 0.42, width * 0.45);
  g1.addColorStop(0, `${cRim2}55`);
  g1.addColorStop(0.55, `${cRim1}22`);
  g1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, width, height);

  const g2 = ctx.createRadialGradient(width * 0.18, height * 0.25, 10, width * 0.18, height * 0.25, width * 0.42);
  g2.addColorStop(0, `${cRim1}44`);
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, width, height);

  // Soft studio bokeh highlights
  for (let i = 0; i < 16; i++) {
    const bx = (((i * 211) % 90) + 5) * 0.01 * width;
    const by = (((i * 337) % 85) + 8) * 0.01 * height;
    const br = (20 + (i % 5) * 18) * (width / 1280);
    const rg = ctx.createRadialGradient(bx, by, 0, bx, by, br);
    rg.addColorStop(0, i % 2 === 0 ? `${cRim2}33` : `${cRim1}28`);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle vignette
  const vig = ctx.createRadialGradient(width / 2, height / 2, width * 0.2, width / 2, height / 2, width * 0.78);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.58)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  return canvas.toDataURL('image/jpeg', 0.92);
}

export const drawPreviewStockThumb = (c1: string, c2: string): string => {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 160 90'>
    <defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='${c1}'/><stop offset='100%' stop-color='${c2}'/></linearGradient></defs>
    <rect width='160' height='90' fill='url(#g)'/>
    <circle cx='120' cy='38' r='28' fill='#38BDF8' opacity='0.2'/>
    <circle cx='35' cy='62' r='20' fill='#2563EB' opacity='0.24'/>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};
