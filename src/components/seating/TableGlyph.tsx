"use client";

import { seatingText } from "@/lib/seating-copy";
import type { CSSProperties, ReactNode } from "react";

export type GlyphShape = "round" | "square" | "long" | "tall" | "booth";

export type GlyphSeat = {
  key: string;
  x: number;
  y: number;
  /** free = can be picked, active = picked, off = sold/held/blocked */
  state: "free" | "active" | "off" | "closed";
  wheelchair?: boolean;
  label?: string;
};

/** Where the table top sits inside the drawing, in percent. */
export function tableBody(shape: GlyphShape) {
  switch (shape) {
    case "round":
      return { left: 24, top: 24, width: 52, height: 52, radius: "9999px" };
    case "square":
      return { left: 20, top: 20, width: 60, height: 60, radius: "6cqmin" };
    case "tall":
      return { left: 26, top: 5, width: 48, height: 90, radius: "8cqmin" };
    case "booth":
      return { left: 24, top: 10, width: 52, height: 48, radius: "6cqmin" };
    default:
      return { left: 5, top: 26, width: 90, height: 48, radius: "8cqmin" };
  }
}


/**
 * A chair seen from above, like the 3D room: padded cushion, arms and a
 * backrest. It fills its parent (the seat button). The front faces up
 * (towards the stage) unless `facing` turns it, in degrees clockwise.
 */
export function ChairTop({ color, state = "free", facing = 0 }: { color: string; state?: "free" | "active" | "off" | "held" | "closed"; facing?: number }) {
  // closed = not for sale: fully red so it reads at a glance.
  const base = state === "closed" ? "#dc2626" : state === "off" ? "#cbd5e1" : state === "held" ? "#94a3b8" : state === "active" ? "#ffffff" : color;
  const frame = state === "active" ? "#0e7490" : state === "closed" ? "#7f1d1d" : `color-mix(in srgb, ${base} 45%, #0b0f19)`;
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0" style={{ transform: facing ? `rotate(${facing}deg)` : undefined, filter: "drop-shadow(0 0.12em 0.1em rgba(15,23,42,.35))" }}>
      {/* backrest */}
      <span className="absolute" style={{ left: "4%", right: "4%", bottom: "0%", height: "30%", borderRadius: "40% 40% 30% 30%", background: `linear-gradient(180deg, color-mix(in srgb, ${frame} 70%, #fff) 0%, ${frame} 70%)` }} />
      {/* arms */}
      <span className="absolute" style={{ left: "0%", width: "16%", top: "12%", bottom: "14%", borderRadius: "999px", background: frame }} />
      <span className="absolute" style={{ right: "0%", width: "16%", top: "12%", bottom: "14%", borderRadius: "999px", background: frame }} />
      {/* cushion */}
      <span className="absolute" style={{ left: "15%", right: "15%", top: "4%", bottom: "24%", borderRadius: "28% 28% 22% 22%", background: `radial-gradient(120% 90% at 40% 30%, color-mix(in srgb, ${base} 62%, #fff) 0%, ${base} 55%, color-mix(in srgb, ${base} 78%, #000) 100%)` }} />
    </span>
  );
}

/** Angle (deg) that turns a chair at (x, y) to face the table top. */
function chairFacing(shape: GlyphShape, aspect: number, x: number, y: number) {
  const body = tableBody(shape);
  let tx = 50;
  let ty = 50;
  if (shape !== "round") {
    tx = Math.min(body.left + body.width, Math.max(body.left, x));
    ty = Math.min(body.top + body.height, Math.max(body.top, y));
  }
  const dx = (tx - x) * aspect;
  const dy = ty - y;
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return 0;
  return (Math.atan2(dx, -dy) * 180) / Math.PI;
}

function seatSizeFor(shape: GlyphShape, count: number) {
  const n = Math.max(1, count);
  switch (shape) {
    case "round":
      return `${Math.min(17, (0.78 * 2 * Math.PI * 41) / n).toFixed(2)}cqmin`;
    case "square":
      return `${Math.min(16, 56 / Math.ceil(n / 4)).toFixed(2)}cqmin`;
    case "booth":
      return `${Math.min(15, 150 / n).toFixed(2)}cqmin`;
    case "tall":
      return `min(17cqw, ${(78 / Math.ceil(n / 2)).toFixed(2)}cqh)`;
    default:
      return `min(17cqh, ${(78 / Math.ceil(n / 2)).toFixed(2)}cqw)`;
  }
}

/**
 * Draws one table with its chairs. It fills its parent, which must have
 * `container-type: size`, and keeps its own proportions (aspect).
 */
export function TableGlyph({
  shape,
  aspect,
  number,
  seats,
  color,
  selected = false,
  soldOut = false,
  rotation = 0,
  onTable,
  onSeat,
  onHoverTable,
  onHoverSeat,
  onLeave,
  tableLabel,
  interactive = true,
  children,
  high = false,
  locale,
  closed = false,
}: {
  shape: GlyphShape;
  aspect: number;
  number: number | string;
  seats: GlyphSeat[];
  color: string;
  selected?: boolean;
  soldOut?: boolean;
  rotation?: number;
  onTable?: () => void;
  onSeat?: (key: string) => void;
  onHoverTable?: () => void;
  onHoverSeat?: (key: string) => void;
  onLeave?: () => void;
  tableLabel?: string;
  interactive?: boolean;
  children?: ReactNode;
  /** Bar-height table: drawn with a double ring and a small "HIGH" tag. */
  high?: boolean;
  locale?: string;
  /** Not for sale: the whole table is drawn red. */
  closed?: boolean;
}) {
  const body = tableBody(shape);
  const seatSize = seatSizeFor(shape, seats.length);
  const pointer = interactive ? "pointer-events-auto" : "pointer-events-none";
  const sofa: CSSProperties = { backgroundColor: "rgba(71,85,105,.35)", position: "absolute" };
  return (
    <div
      className="absolute left-1/2 top-1/2"
      style={{
        width: `min(100cqw, calc(100cqh * ${aspect}))`,
        height: `min(100cqh, calc(100cqw / ${aspect}))`,
        containerType: "size",
        transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
      }}
    >
      {shape === "booth" ? (
        <>
          <div style={{ ...sofa, left: "0%", top: "18%", width: "18%", height: "82%", borderRadius: "6cqmin 0 0 6cqmin" }} />
          <div style={{ ...sofa, left: "0%", top: "80%", width: "100%", height: "20%", borderRadius: "0 0 6cqmin 6cqmin" }} />
          <div style={{ ...sofa, left: "82%", top: "18%", width: "18%", height: "82%", borderRadius: "0 6cqmin 6cqmin 0" }} />
        </>
      ) : null}
      <button
        type="button"
        data-table={tableLabel}
        disabled={!onTable || soldOut}
        onMouseEnter={onHoverTable}
        onMouseLeave={onLeave}
        onClick={onTable}
        className={`${pointer} absolute grid place-items-center border-2 font-black transition ${onTable && !soldOut ? "cursor-pointer hover:brightness-95" : "cursor-default"} ${selected && !closed ? "ring-4 ring-cyan-400/70" : ""}`}
        style={{
          left: `${body.left}%`,
          top: `${body.top}%`,
          width: `${body.width}%`,
          height: `${body.height}%`,
          borderRadius: body.radius,
          // A dressed table seen from above: cloth top with a coloured rim.
          background: closed
            ? "radial-gradient(circle at 40% 35%, #f87171, #dc2626)"
            : soldOut
            ? "radial-gradient(circle at 40% 35%, #f1f5f9, #cbd5e1)"
            : selected
              ? "radial-gradient(circle at 40% 35%, #67e8f9, #0891b2)"
              : "radial-gradient(120% 120% at 38% 30%, #ffffff 0%, #f8f5ef 55%, #e7e0d4 100%)",
          borderColor: closed ? "#7f1d1d" : soldOut ? "#cbd5e1" : selected ? "#0f172a" : color,
          borderWidth: "max(1.5px, 1.4cqmin)",
          boxShadow: "0 0.6cqmin 2.4cqmin rgba(15,23,42,.35), inset 0 0 0 0.6cqmin rgba(255,255,255,.6)",
          color: closed ? "#ffffff" : soldOut ? "#94a3b8" : selected ? "#ffffff" : "#1e293b",
          fontSize: `calc(min(${body.width}cqw, ${body.height}cqh) * 0.42)`,
          lineHeight: 1,
        }}
        aria-label={tableLabel}
      >
        <span style={{ transform: `rotate(${-rotation}deg)` }} className="flex flex-col items-center leading-none">{number}{high ? <span style={{ fontSize: "0.32em", letterSpacing: ".08em", marginTop: "0.15em", opacity: 0.9 }}>{seatingText("HIGH", locale)}</span> : null}</span>
      </button>
      {seats.map((seat) => (
        <button
          type="button"
          key={seat.key}
          data-seat-id={seat.key}
          disabled={!onSeat || seat.state === "off"}
          onMouseEnter={onHoverSeat ? () => onHoverSeat(seat.key) : undefined}
          onMouseLeave={onLeave}
          onClick={onSeat ? () => onSeat(seat.key) : undefined}
          className={`${pointer} absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-[30%] transition ${seat.state === "off" || (seat.state === "closed" && !onSeat) ? "cursor-not-allowed" : seat.state === "closed" ? "" : seat.state === "active" ? "z-10 ring-2 ring-cyan-400" : "hover:scale-110"}`}
          style={{
            width: seatSize,
            height: seatSize,
            left: `${seat.x}%`,
            top: `${seat.y}%`,
            color: seat.state === "active" ? "#0f172a" : "#ffffff",
            fontSize: `calc(${seatSize} * 0.6)`,
            lineHeight: 1,
          }}
        >
          <ChairTop color={color} state={seat.state} facing={chairFacing(shape, aspect, seat.x, seat.y)} />
          {seat.wheelchair ? <span aria-hidden className="relative">♿</span> : null}
          <span className="sr-only">
            {tableLabel ? `${tableLabel}, ` : ""}{seatingText("seat", locale)} {seat.label ?? seat.key}
            {seat.wheelchair ? `, ${locale === "ar" ? seatingText("Wheelchair space", locale) : "wheelchair space"}` : ""}
          </span>
        </button>
      ))}
      {children}
    </div>
  );
}
