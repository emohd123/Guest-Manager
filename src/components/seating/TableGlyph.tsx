"use client";

import type { CSSProperties, ReactNode } from "react";

export type GlyphShape = "round" | "square" | "long" | "tall" | "booth";

export type GlyphSeat = {
  key: string;
  x: number;
  y: number;
  /** free = can be picked, active = picked, off = sold/held/blocked */
  state: "free" | "active" | "off";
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
        className={`${pointer} absolute grid place-items-center border-2 font-black transition ${onTable && !soldOut ? "cursor-pointer hover:brightness-95" : "cursor-default"} ${selected ? "border-slate-900 ring-4 ring-cyan-400/70" : "border-white/80"}`}
        style={{
          left: `${body.left}%`,
          top: `${body.top}%`,
          width: `${body.width}%`,
          height: `${body.height}%`,
          borderRadius: body.radius,
          backgroundColor: soldOut ? "#e2e8f0" : selected ? "#0f172a" : color,
          color: soldOut ? "#94a3b8" : "#ffffff",
          fontSize: `calc(min(${body.width}cqw, ${body.height}cqh) * 0.42)`,
          lineHeight: 1,
        }}
        aria-label={tableLabel}
      >
        <span style={{ transform: `rotate(${-rotation}deg)` }} className="flex flex-col items-center leading-none">{number}{high ? <span style={{ fontSize: "0.32em", letterSpacing: ".08em", marginTop: "0.15em", opacity: 0.9 }}>HIGH</span> : null}</span>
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
          className={`${pointer} absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border transition ${seat.state === "off" ? "cursor-not-allowed border-slate-300" : seat.state === "active" ? "z-10 border-slate-900 ring-2 ring-cyan-400" : "border-black/15 hover:scale-110"}`}
          style={{
            width: seatSize,
            height: seatSize,
            left: `${seat.x}%`,
            top: `${seat.y}%`,
            backgroundColor: seat.state === "off" ? "#e2e8f0" : seat.state === "active" ? "#ffffff" : color,
            color: seat.state === "active" ? "#0f172a" : "#ffffff",
            fontSize: `calc(${seatSize} * 0.6)`,
            lineHeight: 1,
          }}
        >
          {seat.wheelchair ? <span aria-hidden>♿</span> : null}
          <span className="sr-only">
            {tableLabel ? `${tableLabel}, ` : ""}seat {seat.label ?? seat.key}
            {seat.wheelchair ? ", wheelchair space" : ""}
          </span>
        </button>
      ))}
      {children}
    </div>
  );
}
