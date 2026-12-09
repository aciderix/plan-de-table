import { jsPDF } from 'jspdf';
import { House, Resident, RoomConfiguration } from '../types/plan';
import { getRoomBounds } from './geometry';

export interface Export2DOptions {
  format: 'png' | 'jpeg' | 'pdf';
  showDimensions: boolean;
  showResidentNames: boolean;
  showResidentPhotos: boolean;
  includeLegend: boolean;
  scaleMode: 'fit' | '1:50' | '1:100';
}

/**
 * Rasterize an SVG element + header/legend onto a high-res Canvas for PNG, JPEG, or PDF export.
 */
export async function exportPlan2D(
  svgElement: SVGSVGElement,
  house: House,
  config: RoomConfiguration,
  residents: Resident[],
  opts: Export2DOptions,
): Promise<void> {
  const canvasW = 2400;
  const headerH = 190;
  const legendH = opts.includeLegend ? 260 : 40;
  const planH = 1280;
  const canvasH = headerH + planH + legendH;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d')!;

  // White paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Header block
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 44px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`PlanRepas MAS — ${house.name}`, 80, 78);

  ctx.fillStyle = '#475569';
  ctx.font = '500 28px "DM Sans", sans-serif';
  const dateStr = new Date().toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const bounds = getRoomBounds(house.room);
  const scaleLabel = opts.scaleMode === 'fit' ? 'Ajusté à la page' : `Échelle ${opts.scaleMode}`;
  ctx.fillText(
    `Configuration : ${config.name}   ·   Dimensions salle : ${(bounds.width / 100).toFixed(2)} m × ${(bounds.depth / 100).toFixed(2)} m   ·   ${scaleLabel}`,
    80,
    126,
  );
  ctx.fillStyle = '#64748B';
  ctx.font = '400 22px "DM Sans", sans-serif';
  ctx.fillText(`Exporté le ${dateStr}`, canvasW - 420, 78);

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(80, headerH - 20);
  ctx.lineTo(canvasW - 80, headerH - 20);
  ctx.stroke();

  // Serialize SVG to Image
  const serializer = new XMLSerializer();
  const svgStr = serializer.serializeToString(svgElement);
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  await new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const targetW = canvasW - 160;
      const targetH = planH - 40;
      const ratio = Math.min(targetW / img.width, targetH / img.height);
      const drawW = img.width * ratio;
      const drawH = img.height * ratio;
      const dx = (canvasW - drawW) / 2;
      const dy = headerH + (planH - drawH) / 2;
      ctx.drawImage(img, dx, dy, drawW, drawH);
      URL.revokeObjectURL(svgUrl);
      resolve();
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(svgUrl);
      reject(err);
    };
    img.src = svgUrl;
  });

  // Legend block
  if (opts.includeLegend) {
    const ly = headerH + planH + 10;
    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(80, ly);
    ctx.lineTo(canvasW - 80, ly);
    ctx.stroke();

    const totalSeats = config.tables.reduce((a, t) => a + t.seats.length, 0);
    const pmrSeats = config.tables.reduce((a, t) => a + t.seats.filter((s) => s.type === 'wheelchair').length, 0);
    const occupied = config.tables.reduce((a, t) => a + t.seats.filter((s) => Boolean(s.residentId)).length, 0);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `Légende & Effectifs : ${config.tables.length} tables · ${totalSeats} places (${pmrSeats} PMR) · ${occupied} résidents placés`,
      80,
      ly + 45,
    );

    const residentsById = new Map(residents.map((r) => [r.id, r]));
    ctx.font = '400 20px "DM Sans", sans-serif';
    ctx.fillStyle = '#334155';

    config.tables.slice(0, 6).forEach((tbl, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const x = 80 + col * 760;
      const y = ly + 95 + row * 72;
      const names = tbl.seats
        .map((s) => {
          const r = s.residentId ? residentsById.get(s.residentId) : null;
          return r ? `${r.firstName} ${r.lastName.charAt(0)}.` : 'Libre';
        })
        .join(', ');
      ctx.font = '700 20px "DM Sans", sans-serif';
      ctx.fillText(`${tbl.name} (${tbl.seats.length} pl.) :`, x, y);
      ctx.font = '400 19px "DM Sans", sans-serif';
      ctx.fillText(names.slice(0, 65), x, y + 28);
    });
  }

  const baseName = `planrepas-${house.name}-${config.name}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  if (opts.format === 'png') {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${baseName}.png`;
    a.click();
  } else if (opts.format === 'jpeg') {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/jpeg', 0.92);
    a.download = `${baseName}.jpg`;
    a.click();
  } else {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const imgData = canvas.toDataURL('image/jpeg', 0.95);
    const ratio = Math.min((pageW - 12) / canvasW, (pageH - 12) / canvasH);
    const w = canvasW * ratio;
    const h = canvasH * ratio;
    doc.addImage(imgData, 'JPEG', (pageW - w) / 2, (pageH - h) / 2, w, h);
    doc.save(`${baseName}.pdf`);
  }
}
