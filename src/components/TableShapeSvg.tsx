import React from 'react';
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

      {/* Seats */}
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
  onPointerDown,
}: SeatSvgProps) {
  const occupied = Boolean(resident);
  const accent = resident?.color || '#0F766E';
  const totalRot = tableRotation + seat.angle;
  const clipId = `clip_${seat.id}`;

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
          r={seat.type === 'wheelchair' ? 36 : 28}
          fill="rgba(15, 118, 110, 0.14)"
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
          r={seat.type === 'wheelchair' ? 34 : 25}
          fill="none"
          stroke="#0F766E"
          strokeWidth={2}
          strokeDasharray="4 2"
        />
      )}

      {seat.type === 'wheelchair' ? (
        <g>
          {/* Wheelchair footprint & wheels (facing -Y by default at angle 0) */}
          <rect
            x={-24}
            y={-20}
            width={48}
            height={42}
            rx={8}
            fill={occupied ? accent : '#FFFFFF'}
            fillOpacity={occupied ? 0.14 : 0.92}
            stroke={occupied ? accent : '#D97706'}
            strokeWidth={occupied ? 2.2 : 1.6}
          />
          {/* Left & right big wheels */}
          <rect x={-28} y={-14} width={5} height={32} rx={2.5} fill={occupied ? accent : '#64748B'} />
          <rect x={23} y={-14} width={5} height={32} rx={2.5} fill={occupied ? accent : '#64748B'} />
          {/* Backrest push bar (at +Y, behind user facing -Y) */}
          <rect x={-20} y={18} width={40} height={6} rx={3} fill={occupied ? accent : '#475569'} />
          {/* Footrests at front (-Y) */}
          <rect x={-16} y={-24} width={12} height={4} rx={1.5} fill="#94A3B8" />
          <rect x={4} y={-24} width={12} height={4} rx={1.5} fill="#94A3B8" />
        </g>
      ) : (
        <g>
          {/* Standard chair facing -Y */}
          <rect
            x={-18}
            y={-16}
            width={36}
            height={32}
            rx={6}
            fill={occupied ? accent : '#FFFFFF'}
            fillOpacity={occupied ? 0.14 : 0.92}
            stroke={occupied ? accent : '#64748B'}
            strokeWidth={occupied ? 2.2 : 1.5}
          />
          {/* Chair backrest at +Y */}
          <rect x={-18} y={12} width={36} height={6} rx={3} fill={occupied ? accent : '#475569'} />
        </g>
      )}

      {/* Occupied resident avatar or free badge */}
      <g transform={`rotate(${-totalRot})`}>
        {occupied && resident ? (
          <g>
            <defs>
              <clipPath id={clipId}>
                <circle cx={0} cy={0} r={13} />
              </clipPath>
            </defs>
            <circle cx={0} cy={0} r={14} fill={accent} stroke="#FFFFFF" strokeWidth={2} />
            {showResidentPhotos && resident.photo ? (
              <image
                href={resident.photo}
                x={-13}
                y={-13}
                width={26}
                height={26}
                clipPath={`url(#${clipId})`}
                preserveAspectRatio="xMidYMid slice"
              />
            ) : (
              <text
                x={0}
                y={4}
                textAnchor="middle"
                fontSize={10}
                fontWeight={700}
                fill="#FFFFFF"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {getInitials(resident.firstName, resident.lastName)}
              </text>
            )}

            {showResidentNames && (
              <g transform="translate(0, 23)">
                <rect
                  x={-38}
                  y={-8}
                  width={76}
                  height={16}
                  rx={4}
                  fill="rgba(255, 255, 255, 0.94)"
                  stroke={accent}
                  strokeWidth={1}
                />
                <text
                  x={0}
                  y={3}
                  textAnchor="middle"
                  fontSize={9.5}
                  fontWeight={600}
                  fill="#0F172A"
                  style={{ fontFamily: 'var(--font-sans)' }}
                >
                  {`${resident.firstName} ${resident.lastName.charAt(0)}.`.slice(0, 14)}
                </text>
              </g>
            )}
          </g>
        ) : (
          <text
            x={0}
            y={3}
            textAnchor="middle"
            fontSize={8.5}
            fontWeight={600}
            fill={seat.type === 'wheelchair' ? '#B45309' : '#64748B'}
            style={{ fontFamily: 'var(--font-sans)' }}
          >
            {seat.type === 'wheelchair' ? 'PMR' : 'Libre'}
          </text>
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
          {/* Door opening frame */}
          <rect x={-hw} y={-hd} width={el.width} height={el.depth} fill="#FFFFFF" stroke={stroke} strokeWidth={1.2} />
          {/* Door leaf */}
          <line x1={-hw} y1={hd} x2={-hw} y2={hd + el.width * 0.92} stroke="#0F172A" strokeWidth={3} />
          {/* Swing arc */}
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
          fontSize={9.5}
          fontWeight={600}
          fill="#334155"
          style={{ fontFamily: 'var(--font-sans)' }}
        >
          {el.label}
        </text>
      </g>
    </g>
  );
}
