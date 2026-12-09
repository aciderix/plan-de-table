import { Point2D, RoomSpec, Seat, TableItem, TableShapeType } from '../types/plan';
import { PMR_NORMALIZED_POINTS } from '../data/pmrGeometry';

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36).slice(-4)}`;
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function snapValue(val: number, step: number, enabled: boolean): number {
  if (!enabled || step <= 0) return Math.round(val);
  return Math.round(val / step) * step;
}

/**
 * Rotate a local point (lx, ly) by `deg` clockwise around (0, 0).
 */
export function rotatePoint(lx: number, ly: number, deg: number): Point2D {
  const rad = degToRad(deg);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: lx * cos - ly * sin,
    y: lx * sin + ly * cos,
  };
}

/**
 * Convert a seat's local offset (relative to table center) to room coordinates (cm).
 */
export function getSeatWorldPos(table: TableItem, seat: Seat): { x: number; y: number; angle: number } {
  const rotated = rotatePoint(seat.x, seat.y, table.rotation);
  return {
    x: table.x + rotated.x,
    y: table.y + rotated.y,
    angle: (seat.angle + table.rotation) % 360,
  };
}

/**
 * Convert a world point (wx, wy) to local coordinates relative to a table's center & rotation.
 */
export function worldToTableLocal(table: TableItem, wx: number, wy: number): Point2D {
  const dx = wx - table.x;
  const dy = wy - table.y;
  return rotatePoint(dx, dy, -table.rotation);
}

/**
 * Returns room polygon vertices in cm. For rectangle rooms, returns the 4 corners [0,0]..[width,depth].
 */
export function getRoomPolygon(room: RoomSpec): Point2D[] {
  if (room.shapeMode === 'polygon' && room.points.length >= 3) {
    return room.points;
  }
  return [
    { x: 0, y: 0 },
    { x: room.width, y: 0 },
    { x: room.width, y: room.depth },
    { x: 0, y: room.depth },
  ];
}

export function getRoomBounds(room: RoomSpec): { minX: number; minY: number; maxX: number; maxY: number; width: number; depth: number } {
  const pts = getRoomPolygon(room);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(100, maxX - minX),
    depth: Math.max(100, maxY - minY),
  };
}

/**
 * Compute local polygon points (in cm, centered at 0,0) for any table shape.
 */
export function getTableLocalPolygon(table: Pick<TableItem, 'shape' | 'width' | 'depth' | 'customPoints'>): Point2D[] {
  const hw = table.width / 2;
  const hd = table.depth / 2;

  if (table.shape === 'pmr') {
    const pts = table.customPoints && table.customPoints.length >= 3 ? table.customPoints : PMR_NORMALIZED_POINTS;
    return pts.map((p) => ({ x: p.x * table.width, y: p.y * table.depth }));
  }

  if (table.shape === 'custom' && table.customPoints && table.customPoints.length >= 3) {
    return table.customPoints.map((p) => ({ x: p.x * table.width, y: p.y * table.depth }));
  }

  if (table.shape === 'round' || table.shape === 'oval') {
    const steps = 36;
    const pts: Point2D[] = [];
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      pts.push({ x: Math.cos(a) * hw, y: Math.sin(a) * hd });
    }
    return pts;
  }

  // square or rectangle
  return [
    { x: -hw, y: -hd },
    { x: hw, y: -hd },
    { x: hw, y: hd },
    { x: -hw, y: hd },
  ];
}

export function buildDefaultSeatsForShape(shape: TableShapeType, width: number, depth: number): Seat[] {
  if (shape === 'pmr') {
    const sx = width / 195;
    const sy = depth / 121;
    return [
      { id: uid('seat'), x: 0, y: Math.round(-28 * sy), angle: 180, type: 'wheelchair', residentId: null },
      { id: uid('seat'), x: Math.round(-92 * sx), y: 0, angle: 90, type: 'wheelchair', residentId: null },
      { id: uid('seat'), x: Math.round(92 * sx), y: 0, angle: 270, type: 'wheelchair', residentId: null },
      { id: uid('seat'), x: 0, y: Math.round(72 * sy), angle: 0, type: 'wheelchair', residentId: null },
    ];
  }
  if (shape === 'square') {
    const offX = width / 2 + 26;
    const offY = depth / 2 + 26;
    return [
      { id: uid('seat'), x: 0, y: -offY, angle: 180, type: 'chair', residentId: null },
      { id: uid('seat'), x: offX, y: 0, angle: 270, type: 'chair', residentId: null },
      { id: uid('seat'), x: 0, y: offY, angle: 0, type: 'chair', residentId: null },
      { id: uid('seat'), x: -offX, y: 0, angle: 90, type: 'chair', residentId: null },
    ];
  }
  if (shape === 'round') {
    const rx = width / 2 + 26;
    const ry = depth / 2 + 26;
    return [0, 1, 2, 3].map((i) => {
      const rad = (i * Math.PI) / 2 - Math.PI / 2;
      const deg = (i * 90 + 180) % 360;
      return {
        id: uid('seat'),
        x: Math.round(Math.cos(rad) * rx),
        y: Math.round(Math.sin(rad) * ry),
        angle: deg,
        type: 'chair',
        residentId: null,
      };
    });
  }
  if (shape === 'oval') {
    const rx = width / 2 + 26;
    const ry = depth / 2 + 26;
    return [0, 1, 2, 3, 4, 5].map((i) => {
      const rad = (i * Math.PI) / 3 - Math.PI / 2;
      const deg = Math.round(((rad * 180) / Math.PI + 270) % 360);
      return {
        id: uid('seat'),
        x: Math.round(Math.cos(rad) * rx),
        y: Math.round(Math.sin(rad) * ry),
        angle: deg,
        type: 'chair',
        residentId: null,
      };
    });
  }
  // rectangle or custom
  const offY = depth / 2 + 26;
  const offX = width / 4;
  return [
    { id: uid('seat'), x: -offX, y: -offY, angle: 180, type: 'chair', residentId: null },
    { id: uid('seat'), x: offX, y: -offY, angle: 180, type: 'chair', residentId: null },
    { id: uid('seat'), x: -offX, y: offY, angle: 0, type: 'chair', residentId: null },
    { id: uid('seat'), x: offX, y: offY, angle: 0, type: 'chair', residentId: null },
  ];
}

export function formatCm(cm: number): string {
  if (Math.abs(cm) >= 100) {
    return `${(cm / 100).toFixed(2).replace('.', ',')} m`;
  }
  return `${Math.round(cm)} cm`;
}

export function getInitials(firstName: string, lastName: string): string {
  return `${firstName.trim().charAt(0)}${lastName.trim().charAt(0)}`.toUpperCase();
}
