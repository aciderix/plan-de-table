import { jsPDF } from 'jspdf';
import { House, Resident, RoomConfiguration } from '../types/plan';
import { CameraPreset3D, capture3DSnapshot } from './scene3d';

export interface Export2DOptions {
  format: 'png' | 'jpeg' | 'pdf';
  showCustomHeader: boolean;
  customTitle: string;
  customSubtitle: string;
  includeLegend: boolean;
}

export interface Export3DOptions {
  format: 'png' | 'jpeg' | 'pdf';
  preset: CameraPreset3D;
  showResidentBadges: boolean;
  showAnnotations: boolean;
  showCustomHeader: boolean;
  customTitle: string;
  customSubtitle: string;
}

function drawCustomHeader(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  title: string,
  subtitle: string,
): number {
  const hasTitle = Boolean(title.trim());
  const hasSub = Boolean(subtitle.trim());
  if (!hasTitle && !hasSub) return 40;

  let y = 76;
  if (hasTitle) {
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 44px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(title.trim(), 80, y);
    y += 46;
  }
  if (hasSub) {
    ctx.fillStyle = '#475569';
    ctx.font = '500 26px "DM Sans", sans-serif';
    ctx.fillText(subtitle.trim(), 80, y);
    y += 32;
  }

  const lineY = y + 10;
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(80, lineY);
  ctx.lineTo(canvasW - 80, lineY);
  ctx.stroke();

  return lineY + 24;
}

function downloadCanvas(canvas: HTMLCanvasElement, format: 'png' | 'jpeg' | 'pdf', filenameBase: string) {
  if (format === 'png') {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${filenameBase}.png`;
    a.click();
  } else if (format === 'jpeg') {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/jpeg', 0.93);
    a.download = `${filenameBase}.jpg`;
    a.click();
  } else {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const imgData = canvas.toDataURL('image/jpeg', 0.95);
    const ratio = Math.min((pageW - 10) / canvas.width, (pageH - 10) / canvas.height);
    const w = canvas.width * ratio;
    const h = canvas.height * ratio;
    doc.addImage(imgData, 'JPEG', (pageW - w) / 2, (pageH - h) / 2, w, h);
    doc.save(`${filenameBase}.pdf`);
  }
}

export async function exportPlan2D(
  svgElement: SVGSVGElement,
  house: House,
  config: RoomConfiguration,
  residents: Resident[],
  opts: Export2DOptions,
): Promise<void> {
  const canvasW = 2400;
  const headerReserve = opts.showCustomHeader && (opts.customTitle.trim() || opts.customSubtitle.trim()) ? 175 : 40;
  const legendH = opts.includeLegend ? 240 : 40;
  const planH = 1280;
  const canvasH = headerReserve + planH + legendH;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvasW, canvasH);

  const planTop = opts.showCustomHeader
    ? drawCustomHeader(ctx, canvasW, opts.customTitle, opts.customSubtitle)
    : 40;

  const serializer = new XMLSerializer();
  const svgStr = serializer.serializeToString(svgElement);
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  await new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const targetW = canvasW - 140;
      const targetH = planH - 20;
      const ratio = Math.min(targetW / img.width, targetH / img.height);
      const drawW = img.width * ratio;
      const drawH = img.height * ratio;
      const dx = (canvasW - drawW) / 2;
      const dy = planTop + (planH - drawH) / 2;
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

  if (opts.includeLegend) {
    const ly = planTop + planH + 10;
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(80, ly);
    ctx.lineTo(canvasW - 80, ly);
    ctx.stroke();

    const totalSeats = config.tables.reduce((a, t) => a + t.seats.length, 0);
    const occupied = config.tables.reduce((a, t) => a + t.seats.filter((s) => Boolean(s.residentId)).length, 0);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `Légende : ${config.tables.length} tables · ${occupied} / ${totalSeats} places occupées`,
      80,
      ly + 42,
    );

    const residentsById = new Map(residents.map((r) => [r.id, r]));
    ctx.fillStyle = '#334155';

    config.tables.slice(0, 6).forEach((tbl, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const x = 80 + col * 760;
      const y = ly + 90 + row * 68;
      const names = tbl.seats
        .map((s) => {
          const r = s.residentId ? residentsById.get(s.residentId) : null;
          return r ? `${r.firstName} ${r.lastName}`.trim() : 'Libre';
        })
        .join(', ');
      ctx.font = '700 20px "DM Sans", sans-serif';
      ctx.fillText(`${tbl.name} :`, x, y);
      ctx.font = '400 19px "DM Sans", sans-serif';
      ctx.fillText(names.slice(0, 68), x, y + 26);
    });
  }

  const baseName = `plan-2d-${house.name}-${config.name}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  downloadCanvas(canvas, opts.format, baseName);
}

export async function exportPlan3D(
  house: House,
  config: RoomConfiguration,
  residents: Resident[],
  opts: Export3DOptions,
): Promise<void> {
  const snapshotUrl = await capture3DSnapshot(house, config, residents, opts.preset, {
    showAnnotations: opts.showAnnotations,
    showResidentBadges: opts.showResidentBadges,
    width: 1920,
    height: 1080,
  });

  const canvasW = 2400;
  const hasHeader = opts.showCustomHeader && Boolean(opts.customTitle.trim() || opts.customSubtitle.trim());
  const headerH = hasHeader ? 170 : 0;
  const sceneH = 1350;
  const canvasH = headerH + sceneH;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvasW, canvasH);

  let topY = 0;
  if (hasHeader) {
    topY = drawCustomHeader(ctx, canvasW, opts.customTitle, opts.customSubtitle);
  }

  await new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const availW = canvasW - (hasHeader ? 120 : 0);
      const availH = canvasH - topY - (hasHeader ? 40 : 0);
      const ratio = Math.min(availW / img.width, availH / img.height);
      const dw = img.width * ratio;
      const dh = img.height * ratio;
      ctx.drawImage(img, (canvasW - dw) / 2, topY + (availH - dh) / 2, dw, dh);
      resolve();
    };
    img.onerror = reject;
    img.src = snapshotUrl;
  });

  const baseName = `plan-3d-${opts.preset}-${house.name}-${config.name}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  downloadCanvas(canvas, opts.format, baseName);
}
