import React, { useId } from 'react';
import { FixedElement, Resident, Seat, TableItem } from '../types/plan';
import { getInitials, getTableLocalPolygon } from '../utils/geometry';

interface TableShapeSvgProps {
  table: TableItem;
  residentsById: Map<string, Resident>;
  selectedTable?: boolean;
  selectedSeatId?: string | null;
  highlightedSeatId?: string | null;
  showDimensions?: boolean;
  showResidentNames?: boolean;
  showResidentPhotos?: boolean;
  defaultPhotoRadius?: number;
  onTablePointerDown?: (e: React.PointerEvent, tableId: string) => void;
  onSeatPointerDown?: (e: React.PointerEvent, tableId: string, seatId: string) => void;
}

export function TableShapeSvg({
  table,
  residentsById,
  selectedTable = false,
  selectedSeatId = null,
  highlightedSeatId = null,
  showDimensions = true,
  showResidentNames = true,
  showResidentPhotos = true,
  defaultPhotoRadius = 23,
  onTablePointerDown,
  onSeatPointerDown,
}: TableShapeSvgProps) {
  const polyPts = getTableLocalPolygon(table);
  const pathD =
    polyPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ' Z';

  return (
    <g transform={`translate(${table.x}, ${table.y}) rotate(${table.rotation})`}>
      {/* Tabletop shadow */}
      <path d={pathD} fill="rgba(15, 23, 42, 0.08)" transform="translate(3, 4)" pointerEvents="none" />

      {/* Tabletop body */}
      <path
        d={pathD}
        fill={table.color || '#E3D4BC'}
        stroke={selectedTable ? '#0F766E' : '#78716C'}
        strokeWidth={selectedTable ? 3 : 1.6}
        className="cursor-grab active:cursor-grabbing"
        onPointerDown={(e) => onTablePointerDown?.(e, table.id)}
      />

      {/* Subtle inner bevel highlight */}
      {table.shape === 'pmr' && (
        <path
          d={pathD}
          fill="none"
          stroke="rgba(255,255,255,0.45)"
          strokeWidth={1.2}
          transform="scale(0.97)"
          pointerEvents="none"
        />
      )}

      {/* Table label & dimensions */}
      <g pointerEvents="none" transform={`rotate(${-table.rotation})`}>
        <text
          x={0}
          y={showDimensions ? -4 : 3}
          textAnchor="middle"
          fontSize={12}
          fontWeight={600}
          fill="#1E293B"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {table.name}
        </text>
        {showDimensions && (
          <text
            x={0}
            y={12}
            textAnchor="middle"
            fontSize={10}
            fill="#475569"
            style={{ fontFamily: 'var(--font-mono)' }}
          >
            {Math.round(table.width)}×{Math.round(table.depth)} cm
          </text>
        )}
      </g>

      {/* Seats: photo & name directly without chair/wheelchair graphics */}
      {table.seats.map((seat) => (
        <SeatSvg
          key={seat.id}
          seat={seat}
          tableRotation={table.rotation}
          resident={seat.residentId ? residentsById.get(seat.residentId) : undefined}
          isSelected={selectedSeatId === seat.id}
          isDropTarget={highlightedSeatId === seat.id}
          showResidentNames={showResidentNames}
          showResidentPhotos={showResidentPhotos}
          defaultPhotoRadius={defaultPhotoRadius}
          onPointerDown={(e) => onSeatPointerDown?.(e, table.id, seat.id)}
        />
      ))}
    </g>
  );
}

interface SeatSvgProps {
  seat: Seat;
  tableRotation: number;
  resident?: Resident;
  isSelected: boolean;
  isDropTarget: boolean;
  showResidentNames: boolean;
  showResidentPhotos: boolean;
  defaultPhotoRadius: number;
  onPointerDown?: (e: React.PointerEvent) => void;
}

function SeatSvg({
  seat,
  tableRotation,
  resident,
  isSelected,
  isDropTarget,
  showResidentNames,
  showResidentPhotos,
  defaultPhotoRadius,
  onPointerDown,
}: SeatSvgProps) {
  const uid = useId().replace(/:/g, '_');
  const occupied = Boolean(resident);
  const accent = resident?.color || '#0F766E';
  const totalRot = tableRotation + seat.angle;
  const clipId = `clip_${seat.id}_${uid}`;
  const avatarR = occupied ? Math.max(10, Math.min(60, seat.photoRadius ?? defaultPhotoRadius)) : 15;
  const innerR = Math.max(4, avatarR - Math.max(1.5, Math.min(3, avatarR * 0.1)));
  const ringStroke = Math.max(1.8, Math.min(3.5, avatarR * 0.11));

  return (
    <g
      transform={`translate(${seat.x}, ${seat.y}) rotate(${seat.angle})`}
      className="cursor-pointer"
      onPointerDown={onPointerDown}
    >
      {/* Drop target glow */}
      {isDropTarget && (
        <circle
          cx={0}
          cy={0}
          r={avatarR + 9}
          fill="rgba(15, 118, 110, 0.16)"
          stroke="#0F766E"
          strokeWidth={2.5}
          strokeDasharray="4 3"
        />
      )}

      {/* Selection ring */}
      {isSelected && (
        <circle
          cx={0}
          cy={0}
          r={avatarR + 6}
          fill="none"
          stroke="#0F766E"
          strokeWidth={2.2}
          strokeDasharray="4 2"
        />
      )}

      {/* Counter-rotated upright portrait & name for maximum legibility */}
      <g transform={`rotate(${-totalRot})`}>
        {occupied && resident ? (
          <g>
            <defs>
              <clipPath id={clipId}>
                <circle cx={0} cy={0} r={innerR} />
              </clipPath>
            </defs>
            {/* Subtle drop shadow */}
            <circle cx={0} cy={2} r={avatarR} fill="rgba(15, 23, 42, 0.16)" />
            {/* Colored ring */}
            <circle cx={0} cy={0} r={avatarR} fill={accent} stroke="#FFFFFF" strokeWidth={ringStroke} />

            {showResidentPhotos && resident.photo ? (
              <image
                href={resident.photo}
                x={-innerR}
                y={-innerR}
                width={innerR * 2}
                height={innerR * 2}
                clipPath={`url(#${clipId})`}
                preserveAspectRatio="xMidYMid slice"
              />
            ) : (
              <text
                x={0}
                y={Math.round(avatarR * 0.22)}
                textAnchor="middle"
                fontSize={Math.max(9, Math.round(avatarR * 0.58))}
                fontWeight={700}
                fill="#FFFFFF"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {getInitials(resident.firstName, resident.lastName)}
              </text>
            )}

            {showResidentNames && (
              <g transform={`translate(0, ${avatarR + 11})`}>
                <rect
                  x={-52}
                  y={-9.5}
                  width={104}
                  height={19}
                  rx={5}
                  fill="rgba(255, 255, 255, 0.96)"
                  stroke={accent}
                  strokeWidth={1.3}
                />
                <text
                  x={0}
                  y={3.5}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={700}
                  fill="#0F172A"
                  style={{ fontFamily: 'var(--font-sans)' }}
                >
                  {`${resident.firstName} ${resident.lastName}`.slice(0, 17)}
                </text>
              </g>
            )}
          </g>
        ) : (
          <g>
            <circle
              cx={0}
              cy={0}
              r={avatarR}
              fill="rgba(255, 255, 255, 0.9)"
              stroke={seat.type === 'wheelchair' ? '#D97706' : '#94A3B8'}
              strokeWidth={1.8}
              strokeDasharray="4 3"
            />
            <text
              x={0}
              y={3.5}
              textAnchor="middle"
              fontSize={9.5}
              fontWeight={600}
              fill={seat.type === 'wheelchair' ? '#B45309' : '#64748B'}
              style={{ fontFamily: 'var(--font-sans)' }}
            >
              {seat.type === 'wheelchair' ? 'PMR' : 'Libre'}
            </text>
          </g>
        )}
      </g>
    </g>
  );
}

interface FixedElementSvgProps {
  el: FixedElement;
  selected?: boolean;
  onPointerDown?: (e: React.PointerEvent, id: string) => void;
}

export function FixedElementSvg({ el, selected = false, onPointerDown }: FixedElementSvgProps) {
  const hw = el.width / 2;
  const hd = el.depth / 2;
  const stroke = selected ? '#0F766E' : '#334155';

  return (
    <g
      transform={`translate(${el.x}, ${el.y}) rotate(${el.rotation})`}
      className={el.locked ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'}
      onPointerDown={(e) => onPointerDown?.(e, el.id)}
    >
      {el.type === 'pillar' && (
        <g>
          <rect x={-hw} y={-hd} width={el.width} height={el.depth} fill="#CBD5E1" stroke={stroke} strokeWidth={selected ? 2.5 : 1.8} />
          <line x1={-hw} y1={-hd} x2={hw} y2={hd} stroke="#475569" strokeWidth={1.2} />
          <line x1={hw} y1={-hd} x2={-hw} y2={hd} stroke="#475569" strokeWidth={1.2} />
        </g>
      )}

      {el.type === 'wall' && (
        <rect x={-hw} y={-hd} width={el.width} height={el.depth} fill="#475569" stroke={selected ? '#0F766E' : '#1E293B'} strokeWidth={selected ? 2.5 : 1} />
      )}

      {el.type === 'door' && (
        <g transform={el.flipSwing ? 'scale(-1, 1)' : undefined}>
          <rect x={-hw} y={-hd} width={el.width} height={el.depth} fill="#FFFFFF" stroke={stroke} strokeWidth={1.2} />
          <line x1={-hw} y1={hd} x2={-hw} y2={hd + el.width * 0.92} stroke="#0F172A" strokeWidth={3} />
          <path
            d={`M ${-hw} ${hd + el.width * 0.92} A ${el.width * 0.92} ${el.width * 0.92} 0 0 0 ${hw - el.width * 0.08} ${hd}`}
            fill="rgba(14, 165, 233, 0.08)"
            stroke="#0284C7"
            strokeWidth={1.4}
            strokeDasharray="5 4"
          />
        </g>
      )}

      {(el.type === 'window' || el.type === 'bay_window') && (
        <g>
          <rect
            x={-hw}
            y={-hd}
            width={el.width}
            height={el.depth}
            fill="#E0F2FE"
            stroke={selected ? '#0F766E' : '#0284C7'}
            strokeWidth={selected ? 2.5 : 1.6}
          />
          <line x1={-hw} y1={0} x2={hw} y2={0} stroke="#0369A1" strokeWidth={2} />
          {el.type === 'bay_window' && (
            <>
              <line x1={-hw / 2} y1={-hd} x2={-hw / 2} y2={hd} stroke="#0369A1" strokeWidth={1.4} />
              <line x1={0} y1={-hd} x2={0} y2={hd} stroke="#0369A1" strokeWidth={1.4} />
              <line x1={hw / 2} y1={-hd} x2={hw / 2} y2={hd} stroke="#0369A1" strokeWidth={1.4} />
            </>
          )}
        </g>
      )}

      {el.type === 'radiator' && (
        <g>
          <rect x={-hw} y={-hd} width={el.width} height={el.depth} rx={2} fill="#F1F5F9" stroke={stroke} strokeWidth={1.5} />
          {Array.from({ length: Math.max(4, Math.floor(el.width / 16)) }).map((_, idx, arr) => {
            const rx = -hw + ((idx + 0.5) / arr.length) * el.width;
            return <line key={idx} x1={rx} y1={-hd + 2} x2={rx} y2={hd - 2} stroke="#64748B" strokeWidth={1.5} />;
          })}
        </g>
      )}

      {el.type === 'kitchen_zone' && (
        <g>
          <rect
            x={-hw}
            y={-hd}
            width={el.width}
            height={el.depth}
            fill="rgba(241, 245, 249, 0.72)"
            stroke={selected ? '#0F766E' : '#64748B'}
            strokeWidth={selected ? 2.4 : 1.5}
            strokeDasharray="8 5"
          />
        </g>
      )}

      {el.type === 'counter' && (
        <g>
          <rect x={-hw} y={-hd} width={el.width} height={el.depth} rx={2} fill="#E2E8F0" stroke={stroke} strokeWidth={selected ? 2.4 : 1.6} />
          <line x1={-hw + 4} y1={hd - 5} x2={hw - 4} y2={hd - 5} stroke="#94A3B8" strokeWidth={1.2} />
        </g>
      )}

      {el.type === 'sink' && (
        <g>
          <rect x={-hw} y={-hd} width={el.width} height={el.depth} rx={3} fill="#E2E8F0" stroke={stroke} strokeWidth={selected ? 2.4 : 1.6} />
          <rect x={-hw + 8} y={-hd + 8} width={el.width - 16} height={el.depth - 16} rx={4} fill="#F8FAFC" stroke="#64748B" strokeWidth={1.2} />
          <circle cx={0} cy={0} r={4} fill="#64748B" />
          <circle cx={0} cy={-hd + 14} r={3} fill="#334155" />
        </g>
      )}

      {el.type === 'fixed_furniture' && (
        <g>
          <rect x={-hw} y={-hd} width={el.width} height={el.depth} rx={2} fill="#CBD5E1" fillOpacity={0.6} stroke={stroke} strokeWidth={selected ? 2.4 : 1.5} />
          <line x1={-hw + 6} y1={-hd + 6} x2={hw - 6} y2={hd - 6} stroke="#94A3B8" strokeWidth={1} strokeDasharray="3 3" />
        </g>
      )}

      {/* Selection outline */}
      {selected && (
        <rect
          x={-hw - 4}
          y={-hd - 4}
          width={el.width + 8}
          height={el.depth + 8}
          fill="none"
          stroke="#0F766E"
          strokeWidth={1.5}
          strokeDasharray="4 3"
          pointerEvents="none"
        />
      )}

      {/* Label */}
      <g pointerEvents="none" transform={`rotate(${-el.rotation})`}>
        <text
          x={0}
          y={el.type === 'door' ? -hd - 8 : 3}
          textAnchor="middle"
          fontSize={10}
          fontWeight={600}
          fill="#1E293B"
          style={{ fontFamily: 'var(--font-sans)' }}
        >
          {el.label}
        </text>
      </g>
    </g>
  );
}
