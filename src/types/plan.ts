export interface Point2D {
  x: number;
  y: number;
}

export type TableShapeType = 'square' | 'rectangle' | 'round' | 'oval' | 'pmr' | 'custom';

export type SeatType = 'chair' | 'wheelchair';

export interface Seat {
  id: string;
  /** Offset in cm relative to table center (X right, Y down in 2D) */
  x: number;
  /** Offset in cm relative to table center */
  y: number;
  /** Orientation in degrees: 0 = facing North (-Y), 90 = East (+X), 180 = South (+Y), 270 = West (-X) */
  angle: number;
  type: SeatType;
  residentId?: string | null;
  /** Optional per-seat photo circle radius in cm */
  photoRadius?: number;
}

export interface TableItem {
  id: string;
  name: string;
  shape: TableShapeType;
  /** Center X in room coordinates (cm) */
  x: number;
  /** Center Y in room coordinates (cm) */
  y: number;
  /** Width in cm */
  width: number;
  /** Depth in cm */
  depth: number;
  /** Rotation in degrees clockwise */
  rotation: number;
  /** Hex color for tabletop finish */
  color: string;
  /** Normalized contour points in [-0.5, 0.5] x [-0.5, 0.5] for 'pmr' or 'custom' */
  customPoints?: Point2D[];
  customTemplateId?: string;
  seats: Seat[];
}

export type FixedElementType =
  | 'pillar'
  | 'door'
  | 'bay_window'
  | 'window'
  | 'wall'
  | 'radiator'
  | 'kitchen_zone'
  | 'counter'
  | 'sink'
  | 'fixed_furniture';

export interface FixedElement {
  id: string;
  type: FixedElementType;
  label: string;
  /** Center X in cm */
  x: number;
  /** Center Y in cm */
  y: number;
  /** Width in cm */
  width: number;
  /** Depth in cm */
  depth: number;
  /** Rotation in degrees clockwise */
  rotation: number;
  locked: boolean;
  /** Door swing flip */
  flipSwing?: boolean;
}

export type FloorStyle = 'oak' | 'linoleum' | 'tile';

export interface RoomSpec {
  shapeMode: 'rectangle' | 'polygon';
  /** Bounding width in cm */
  width: number;
  /** Bounding depth in cm */
  depth: number;
  /** Polygon vertices in cm (used when shapeMode === 'polygon') */
  points: Point2D[];
  floorStyle: FloorStyle;
  wallThickness: number;
}

export interface RoomConfiguration {
  id: string;
  houseId: string;
  name: string;
  updatedAt: string;
  /** Default resident photo circle radius in cm (default 23) */
  photoRadius?: number;
  tables: TableItem[];
  fixedElements: FixedElement[];
}

export interface House {
  id: string;
  name: string;
  room: RoomSpec;
  activeConfigId: string;
}

export interface Resident {
  id: string;
  firstName: string;
  lastName: string;
  houseId: string;
  color: string;
  /** Optional base64 data URL stored locally */
  photo?: string;
}

export interface CustomTableTemplate {
  id: string;
  name: string;
  shape: TableShapeType;
  defaultWidth: number;
  defaultDepth: number;
  color: string;
  points: Point2D[];
  defaultSeats: Omit<Seat, 'id' | 'residentId'>[];
}

export interface AppDataState {
  houses: House[];
  configurations: RoomConfiguration[];
  residents: Resident[];
  customTemplates: CustomTableTemplate[];
  activeHouseId: string;
}

export type SelectionItem =
  | { kind: 'table'; id: string }
  | { kind: 'fixed'; id: string }
  | { kind: 'seat'; tableId: string; seatId: string };

export type AppViewMode = 'editor2d' | 'view3d' | 'residents' | 'library' | 'compare';
