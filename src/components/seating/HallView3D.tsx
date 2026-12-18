"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Eye, Map as MapIcon, RotateCw } from "lucide-react";
import { tableBody, type GlyphShape } from "@/components/seating/TableGlyph";
import { lookOf, type RoomLook } from "@/lib/seating-builder";
import { loadFurniture, loadHallLight, loadParquet, type FurnitureKind } from "@/components/seating/real-furniture";

/**
 * A 3D walk-through of a seating map. It reads the same sections and labels
 * as the flat map (positions in percent of a 16:9 board) and builds a room:
 * tables with chairs, seat blocks, a raised stage, bar, walls and areas.
 * Buyers can orbit around, tap chairs or tables, and jump to the view from
 * the seat they picked.
 */

type TableInfo = { number: number; shape: GlyphShape; whole: boolean; aspect: number; zone: string; high?: boolean };

export type HallView3DProps = {
  sections: any[];
  labels: any[];
  tables: Record<string, TableInfo>;
  backgroundUrl: string | null;
  selectedSeatIds: string[];
  /** A chair (seatId) or a table top (seatId null) was tapped. */
  onPick?: (sectionId: string, seatId: string | null) => void;
  onHover?: (sectionId: string | null, seatId: string | null) => void;
  /** Compact controls for small previews. */
  compact?: boolean;
  /** Called when this device cannot draw 3D, so the page can show the flat map. */
  onUnsupported?: () => void;
  /** Rows that go up like stairs: section name -> cm per row and start height (cm). */
  rises?: Record<string, { rise: number; base: number; heights?: number[] }> | null;
  /** Chairs, floor, walls and lights chosen by the organizer. */
  look?: Partial<RoomLook> | null;
};

// The flat board is 16:9; in 3D it becomes a room of W x H metres.
const W = 32;
const H = 18;
const BG = "#0a0f1c";

type ChairRecord = {
  seatId: string;
  sectionId: string;
  sectionName: string;
  seatLabel: string;
  rowLabel?: string;
  color: string;
  off: boolean;
  whole: boolean;
  x: number;
  z: number;
  y: number;
  scale: number;
  yaw: number;
  /** A bar stool at a high table instead of a chair. */
  stool?: boolean;
  /** Which real furniture model stands here (booth seats keep the sofa). */
  kind: "chair" | "theatre" | "stool" | "booth";
  /** Where to look from this seat when there is no stage: the table centre. */
  focus: THREE.Vector3;
};

type TableRecord = {
  sectionId: string;
  color: string;
  off: boolean;
  whole: boolean;
  seatIds: string[];
  skirt: THREE.Mesh;
  top: THREE.Mesh;
  /** High round tables become a real wooden bar table. */
  bar?: { group: THREE.Group; x: number; z: number; size: number; height: number };
};

const toWorld = (xPct: number, yPct: number) => ({
  x: ((xPct ?? 50) / 100 - 0.5) * W,
  z: ((yPct ?? 50) / 100 - 0.5) * H,
});

/** Rotate a local point by a CSS rotation (degrees, clockwise on screen). */
function rotateLocal(px: number, pz: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return { x: px * Math.cos(a) - pz * Math.sin(a), z: px * Math.sin(a) + pz * Math.cos(a) };
}

function seatOff(seat: any) {
  if (seat.unavailable || seat.sold_ticket_id || seat.inventory_status === "blocked") return true;
  return (Array.isArray(seat.seat_holds) ? seat.seat_holds : seat.seat_holds ? [seat.seat_holds] : []).some(
    (hold: any) => hold.status === "pending" && new Date(hold.expires_at).getTime() > Date.now(),
  );
}

/** Chair footprint for a table, following the flat drawing's seat sizes. */
function tableChairSize(shape: GlyphShape, n: number, drawW: number, drawH: number) {
  const count = Math.max(1, n);
  const m = Math.min(drawW, drawH);
  switch (shape) {
    case "round":
      return (Math.min(17, (0.78 * 2 * Math.PI * 41) / count) / 100) * m;
    case "square":
      return (Math.min(16, 56 / Math.ceil(count / 4)) / 100) * m;
    case "booth":
      return (Math.min(15, 150 / count) / 100) * m;
    case "tall":
      return Math.min(0.17 * drawW, (78 / Math.ceil(count / 2) / 100) * drawH);
    default:
      return Math.min(0.17 * drawH, (78 / Math.ceil(count / 2) / 100) * drawW);
  }
}

/** One chair, one unit wide, back towards +z. Scaled per seat. */
/** A colour made lighter (f > 1) or darker (f < 1), as css rgb(). */
function shade(hex: string, f: number, alpha = 1) {
  const c = new THREE.Color(hex);
  const v = (n: number) => Math.round(Math.min(1, Math.max(0, n * f)) * 255);
  return `rgba(${v(c.r)},${v(c.g)},${v(c.b)},${alpha})`;
}

/** Merge parts into one geometry and free the parts. */
function mergeParts(parts: THREE.BufferGeometry[]) {
  const merged = mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)));
  for (const part of parts) part.dispose();
  return merged;
}

/**
 * An upholstered seat, like a theatre or banquet armchair (faces -z, about
 * 1 unit wide and 2 tall at scale 1). The padded seat and back take the
 * price colour; the frame, arms and legs are a separate dark mesh.
 */
function chairFabricGeometry(style: RoomLook["chair"]) {
  if (style === "banquet") {
    const seat = new RoundedBoxGeometry(0.82, 0.16, 0.8, 3, 0.07);
    seat.translate(0, 0.92, -0.02);
    const back = new RoundedBoxGeometry(0.78, 1.05, 0.14, 3, 0.07);
    back.rotateX(0.08);
    back.translate(0, 1.52, 0.4);
    return mergeParts([seat, back]);
  }
  if (style === "modern") {
    const shell = new RoundedBoxGeometry(0.86, 0.12, 0.82, 4, 0.06);
    shell.translate(0, 0.9, -0.02);
    const back = new RoundedBoxGeometry(0.86, 0.75, 0.1, 4, 0.05);
    back.rotateX(0.22);
    back.translate(0, 1.32, 0.42);
    return mergeParts([shell, back]);
  }
  const seat = new RoundedBoxGeometry(0.8, 0.2, 0.78, 3, 0.09);
  seat.translate(0, 0.98, -0.04);
  const back = new RoundedBoxGeometry(0.8, 0.98, 0.2, 3, 0.09);
  back.rotateX(0.12);
  back.translate(0, 1.55, 0.36);
  const headroll = new RoundedBoxGeometry(0.76, 0.16, 0.24, 3, 0.08);
  headroll.rotateX(0.12);
  headroll.translate(0, 2.0, 0.42);
  return mergeParts([seat, back, headroll]);
}

function chairFrameGeometry(style: RoomLook["chair"]) {
  const parts: THREE.BufferGeometry[] = [];
  if (style === "banquet" || style === "modern") {
    const thin = style === "modern" ? 0.035 : 0.045;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.CylinderGeometry(thin, thin * 0.8, 0.86, 8);
        leg.translate(sx * 0.34, 0.43, sz * 0.32 - 0.02);
        parts.push(leg);
      }
    }
    if (style === "banquet") {
      for (const sx of [-1, 1]) {
        const post = new THREE.CylinderGeometry(0.035, 0.035, 1.1, 8);
        post.rotateX(0.08);
        post.translate(sx * 0.36, 1.45, 0.44);
        parts.push(post);
      }
    }
    return mergeParts(parts);
  }
  for (const side of [-1, 1]) {
    const panel = new RoundedBoxGeometry(0.08, 1.05, 0.86, 2, 0.03);
    panel.translate(side * 0.45, 0.62, 0.02);
    const arm = new RoundedBoxGeometry(0.13, 0.07, 0.9, 2, 0.03);
    arm.translate(side * 0.45, 1.2, 0.0);
    const foot = new THREE.BoxGeometry(0.12, 0.04, 0.7);
    foot.translate(side * 0.45, 0.02, 0.05);
    parts.push(panel, arm, foot);
  }
  const under = new THREE.BoxGeometry(0.8, 0.1, 0.7);
  under.translate(0, 0.83, -0.02);
  parts.push(under);
  return mergeParts(parts);
}

/** Bar stool: round padded seat with a low back ring, about 1.9x chair height. */
function stoolSeatGeometry() {
  const seat = new THREE.CylinderGeometry(0.42, 0.4, 0.14, 24);
  seat.translate(0, 1.72, 0);
  const back = new RoundedBoxGeometry(0.7, 0.32, 0.1, 2, 0.04);
  back.translate(0, 2.0, 0.36);
  return mergeParts([seat, back]);
}

function stoolFrameGeometry() {
  const pole = new THREE.CylinderGeometry(0.05, 0.05, 1.62, 10);
  pole.translate(0, 0.83, 0);
  const base = new THREE.CylinderGeometry(0.36, 0.4, 0.05, 24);
  base.translate(0, 0.03, 0);
  const foot = new THREE.TorusGeometry(0.3, 0.025, 6, 24);
  foot.rotateX(Math.PI / 2);
  foot.translate(0, 0.75, 0);
  const post = new THREE.CylinderGeometry(0.03, 0.03, 0.34, 8);
  post.translate(0, 1.85, 0.36);
  return mergeParts([pole, base, foot, post]);
}

/** Canvas texture helper. */
function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d")!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat[0], repeat[1]);
  }
  return texture;
}

/** Pseudo-random numbers that are the same on every load. */
function seeded(seed: number) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

/** Deep theatre carpet: a fine woven noise with a faint diamond pattern. */
function carpetTexture(repeat: [number, number], base = "#5a2430") {
  return canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = shade(base, 0.65);
    ctx.fillRect(0, 0, 256, 256);
    const rand = seeded(7);
    for (let i = 0; i < 9000; i += 1) {
      const tone = rand();
      ctx.fillStyle = tone > 0.5 ? shade(base, 1.35, 0.08 + rand() * 0.14) : shade(base, 0.25, 0.1 + rand() * 0.15);
      ctx.fillRect(rand() * 256, rand() * 256, 1.5, 1.5);
    }
    ctx.strokeStyle = "rgba(201,150,90,.12)";
    ctx.lineWidth = 2;
    for (const [x, y] of [[0, 0], [128, 128], [256, 0], [0, 256], [256, 256]]) {
      ctx.beginPath();
      ctx.moveTo(x, y - 40);
      ctx.lineTo(x + 40, y);
      ctx.lineTo(x, y + 40);
      ctx.lineTo(x - 40, y);
      ctx.closePath();
      ctx.stroke();
    }
  }, repeat);
}

/** Polished wooden boards, for the stage top. */
function woodTexture(repeat: [number, number], base = "#7a5030") {
  const wood = new THREE.Color(base);
  return canvasTexture(512, 512, (ctx) => {
    const rand = seeded(3);
    const board = 64;
    for (let y = 0; y < 512; y += board) {
      let x = -Math.floor(rand() * 200);
      while (x < 512) {
        const length = 160 + rand() * 200;
        const tone = 0.85 + rand() * 0.3;
        ctx.fillStyle = `rgb(${Math.round(Math.min(255, wood.r * 255 * tone))},${Math.round(Math.min(255, wood.g * 255 * tone))},${Math.round(Math.min(255, wood.b * 255 * tone))})`;
        ctx.fillRect(x, y, length, board);
        ctx.strokeStyle = "rgba(60,35,20,.35)";
        ctx.lineWidth = 1;
        for (let g = 0; g < 6; g += 1) {
          const gy = y + 6 + rand() * (board - 12);
          ctx.beginPath();
          ctx.moveTo(x, gy);
          ctx.bezierCurveTo(x + length * 0.3, gy + 4, x + length * 0.6, gy - 4, x + length, gy);
          ctx.stroke();
        }
        ctx.fillStyle = "rgba(30,15,8,.7)";
        ctx.fillRect(x, y, 2, board);
        x += length;
      }
      ctx.fillStyle = "rgba(30,15,8,.7)";
      ctx.fillRect(0, y, 512, 2);
    }
  }, repeat);
}

/** Polished marble tiles with soft veins. */
function marbleTexture(repeat: [number, number], base = "#e7e2da") {
  return canvasTexture(512, 512, (ctx) => {
    ctx.fillStyle = shade(base, 1);
    ctx.fillRect(0, 0, 512, 512);
    const rand = seeded(5);
    ctx.lineCap = "round";
    for (let i = 0; i < 18; i += 1) {
      ctx.strokeStyle = shade(base, 0.55 + rand() * 0.2, 0.18 + rand() * 0.2);
      ctx.lineWidth = 0.8 + rand() * 2.2;
      ctx.beginPath();
      let x = rand() * 512;
      let y = rand() * 512;
      ctx.moveTo(x, y);
      for (let k = 0; k < 6; k += 1) {
        x += (rand() - 0.3) * 140;
        y += (rand() - 0.5) * 140;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = shade(base, 0.6, 0.5);
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, 256, 256);
    ctx.strokeRect(256, 256, 256, 256);
    ctx.strokeRect(256, 0, 256, 256);
    ctx.strokeRect(0, 256, 256, 256);
  }, repeat);
}

/** Smooth polished concrete. */
function concreteTexture(repeat: [number, number], base = "#6b6f76") {
  return canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = shade(base, 1);
    ctx.fillRect(0, 0, 256, 256);
    const rand = seeded(9);
    for (let i = 0; i < 160; i += 1) {
      const r = 6 + rand() * 30;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      const c = rand() > 0.5 ? shade(base, 1.15, 0.12) : shade(base, 0.8, 0.12);
      g.addColorStop(0, c);
      g.addColorStop(1, shade(base, 1, 0));
      ctx.save();
      ctx.translate(rand() * 256, rand() * 256);
      ctx.fillStyle = g;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.restore();
    }
  }, repeat);
}

/** Heavy velvet stage curtain with soft vertical folds. */
function curtainTexture(base = "#a3192e") {
  return canvasTexture(512, 256, (ctx) => {
    const gradient = ctx.createLinearGradient(0, 0, 512, 0);
    const folds = 14;
    for (let i = 0; i <= folds; i += 1) {
      const t = i / folds;
      gradient.addColorStop(t, i % 2 ? shade(base, 0.55) : shade(base, 1));
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 512, 256);
    const dark = ctx.createLinearGradient(0, 0, 0, 256);
    dark.addColorStop(0, "rgba(0,0,0,.45)");
    dark.addColorStop(0.25, "rgba(0,0,0,0)");
    dark.addColorStop(1, "rgba(0,0,0,.25)");
    ctx.fillStyle = dark;
    ctx.fillRect(0, 0, 512, 256);
  });
}

/** Dark wooden wall panels with slim gaps. */
function wallTexture(repeat: [number, number], base = "#3a2a24") {
  return canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = shade(base, 0.7);
    ctx.fillRect(0, 0, 256, 256);
    const rand = seeded(11);
    for (let x = 0; x < 256; x += 32) {
      const tone = 0.9 + rand() * 0.2;
      ctx.fillStyle = shade(base, tone);
      ctx.fillRect(x + 2, 0, 28, 256);
    }
    ctx.fillStyle = "rgba(0,0,0,.35)";
    ctx.fillRect(0, 168, 256, 4);
  }, repeat);
}

/** Ceiling with a grid of small warm downlights. */
function ceilingTexture(repeat: [number, number]) {
  return canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = "#16121a";
    ctx.fillRect(0, 0, 128, 128);
    const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 18);
    glow.addColorStop(0, "rgba(255,236,200,1)");
    glow.addColorStop(0.35, "rgba(255,214,150,.55)");
    glow.addColorStop(1, "rgba(255,214,150,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(40, 40, 48, 48);
  }, repeat);
}

/** Text drawn on a canvas, used for sprites and floor writing. */
function textTexture(text: string, color: string, background: string | null, bold = 800) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const fontSize = 96;
  ctx.font = `${bold} ${fontSize}px Inter, system-ui, sans-serif`;
  const width = Math.ceil(ctx.measureText(text).width) + 80;
  canvas.width = Math.max(128, width);
  canvas.height = 160;
  ctx.font = `${bold} ${fontSize}px Inter, system-ui, sans-serif`;
  if (background) {
    ctx.fillStyle = background;
    const r = 48;
    ctx.beginPath();
    ctx.roundRect(4, 14, canvas.width - 8, canvas.height - 28, r);
    ctx.fill();
  }
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 4);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: canvas.width / canvas.height };
}

function textSprite(text: string, height: number, color = "#ffffff", background: string | null = "rgba(15,23,42,.78)") {
  const { texture, aspect } = textTexture(text, color, background);
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(height * aspect, height, 1);
  sprite.renderOrder = 10;
  return sprite;
}

function floorText(text: string, maxWidth: number, maxHeight: number, color: string) {
  const { texture, aspect } = textTexture(text, color, null, 900);
  let w = maxWidth;
  let h = w / aspect;
  if (h > maxHeight) {
    h = maxHeight;
    w = h * aspect;
  }
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

/** A soft polished floor with a faint grid, used when there is no floor photo. */
function floorTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 576;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(512, 260, 60, 512, 288, 640);
  gradient.addColorStop(0, "#263247");
  gradient.addColorStop(1, "#151c2b");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "rgba(148,163,184,.07)";
  ctx.lineWidth = 2;
  for (let x = 0; x <= canvas.width; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvas.height);
    ctx.stroke();
  }
  for (let y = 0; y <= canvas.height; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** The stage screen: a soft gradient with the stage name. */
function screenTexture(text: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 430;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, "#0e7490");
  gradient.addColorStop(0.55, "#4338ca");
  gradient.addColorStop(1, "#7e22ce");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < 26; i += 1) {
    ctx.fillStyle = `rgba(255,255,255,${0.04 + (i % 5) * 0.012})`;
    ctx.beginPath();
    ctx.arc((i * 137) % canvas.width, (i * 89) % canvas.height, 30 + (i % 7) * 18, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let size = 150;
  ctx.font = `900 ${size}px Inter, system-ui, sans-serif`;
  while (ctx.measureText(text).width > canvas.width * 0.85 && size > 40) {
    size -= 8;
    ctx.font = `900 ${size}px Inter, system-ui, sans-serif`;
  }
  ctx.fillText(text.toUpperCase(), canvas.width / 2, canvas.height / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export default function HallView3D({
  sections,
  labels,
  tables,
  backgroundUrl,
  selectedSeatIds,
  onPick,
  onHover,
  compact = false,
  onUnsupported,
  rises = null,
  look: lookInput = null,
}: HallView3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<"overview" | "seat">("overview");
  const [spinning, setSpinning] = useState(false);
  const [seatCaption, setSeatCaption] = useState<string | null>(null);
  const selectedRef = useRef(new Set(selectedSeatIds));
  const callbacks = useRef({ onPick, onHover });
  callbacks.current = { onPick, onHover };
  // Things the effects below share with the scene once it is built.
  const api = useRef<{
    paint: () => void;
    flyToSeat: (seatId: string) => string | null;
    overview: () => void;
    setSpin: (on: boolean) => void;
  } | null>(null);

  const stageLabel = useMemo(
    () => labels.find((label: any) => (label.kind ?? "stage") === "stage"),
    [labels],
  );

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const look = lookOf(lookInput);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch {
      setFailed(true);
      onUnsupported?.();
      return;
    }
    // Phones and small views get lighter settings so the room stays smooth.
    const light = compact || window.matchMedia?.("(pointer: coarse)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, light ? 1.5 : 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG);
    scene.fog = new THREE.Fog(BG, 48, 110);
    // Soft reflections from a simple studio room, so fabric, wood and metal look real.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    scene.environment = environment;
    scene.environmentIntensity = 0.32;

    const camera = new THREE.PerspectiveCamera(compact ? 50 : 44, 1, 0.05, 300);
    camera.position.set(0, 46, 0.5);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 4;
    controls.maxDistance = 60;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.target.set(0, 0, 0.6);
    controls.autoRotateSpeed = 0.6;

    // Light: a cool sky, a warm key light with shadows, and stage spots.
    const tint = look.lights === "cool" ? { sky: "#dbe7ff", key: "#eef4ff", rim: "#9cc7ff" } : { sky: "#ffe9d2", key: "#fff1dc", rim: "#ffd6a5" };
    scene.add(new THREE.HemisphereLight(tint.sky, "#2a1d22", 0.85));
    const key = new THREE.DirectionalLight(tint.key, 1.9);
    key.position.set(10, 26, 14);
    key.castShadow = true;
    key.shadow.mapSize.set(light ? 1024 : 2048, light ? 1024 : 2048);
    key.shadow.camera.left = -24;
    key.shadow.camera.right = 24;
    key.shadow.camera.top = 16;
    key.shadow.camera.bottom = -16;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 80;
    key.shadow.bias = -0.0004;
    scene.add(key);
    const rim = new THREE.DirectionalLight(tint.rim, 0.4);
    rim.position.set(-14, 10, -16);
    scene.add(rim);

    const disposables: Array<{ dispose: () => void }> = [];
    const keep = <T extends { dispose: () => void }>(thing: T) => {
      disposables.push(thing);
      return thing;
    };

    const skirtColor = (color: string) => new THREE.Color(look.clothColor).lerp(new THREE.Color(color), 0.28);
    // Ground around the room and the room floor itself.
    const ground = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(W * 5, H * 6)),
      keep(new THREE.MeshStandardMaterial({ color: "#0d1322", roughness: 1 })),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    scene.add(ground);

    const floorMaterial = keep(
      look.floor === "wood"
        ? new THREE.MeshStandardMaterial({ map: keep(woodTexture([W / 4, H / 4], look.floorColor)), roughness: 0.45, metalness: 0.02 })
        : look.floor === "marble"
          ? new THREE.MeshStandardMaterial({ map: keep(marbleTexture([W / 5, H / 5], look.floorColor)), roughness: 0.18, metalness: 0.05 })
          : look.floor === "concrete"
            ? new THREE.MeshStandardMaterial({ map: keep(concreteTexture([W / 4, H / 4], look.floorColor)), roughness: 0.55, metalness: 0.05 })
            : new THREE.MeshStandardMaterial({ map: keep(carpetTexture([W / 2.2, H / 2.2], look.floorColor)), roughness: 0.95, metalness: 0 }),
    );
    const floor = new THREE.Mesh(keep(new THREE.PlaneGeometry(W, H)), floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const hasPhoto = backgroundUrl && !/\.pdf(?:$|[?#])/i.test(backgroundUrl);
    if (hasPhoto) {
      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin("anonymous");
      loader.load(backgroundUrl!, (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        keep(texture);
        // Fit the photo inside the floor like the flat map (contain).
        const image = texture.image as { width: number; height: number };
        const photoAspect = image.width / image.height;
        let pw = W;
        let ph = W / photoAspect;
        if (ph > H) {
          ph = H;
          pw = H * photoAspect;
        }
        const photo = new THREE.Mesh(
          keep(new THREE.PlaneGeometry(pw, ph)),
          keep(new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8, transparent: true, opacity: 0.92 })),
        );
        photo.rotation.x = -Math.PI / 2;
        photo.position.y = 0.006;
        photo.receiveShadow = true;
        scene.add(photo);
      });
    }

    // A thin glowing outline around the room.
    const outline = new THREE.LineSegments(
      keep(new THREE.EdgesGeometry(keep(new THREE.BoxGeometry(W, 0.01, H)))),
      keep(new THREE.LineBasicMaterial({ color: "#c9965a", transparent: true, opacity: 0.25 })),
    );
    outline.position.y = 0.01;
    scene.add(outline);
    // Four walls facing inwards: from outside, the near walls disappear and the
    // far ones frame the room; from a seat, you are inside the room.
    const wallHeight = 4.2;
    const wallMaterial = keep(new THREE.MeshStandardMaterial({ map: keep(wallTexture([Math.max(W, H) / 1.6, 1], look.wallColor)), roughness: 0.7 }));
    const walls: Array<[number, number, number, number]> = [
      [0, -H / 2, 0, W],
      [0, H / 2, Math.PI, W],
      [-W / 2, 0, Math.PI / 2, H],
      [W / 2, 0, -Math.PI / 2, H],
    ];
    for (const [wx, wz, turn, length] of walls) {
      const wall = new THREE.Mesh(keep(new THREE.PlaneGeometry(length, wallHeight)), wallMaterial);
      wall.position.set(wx, wallHeight / 2, wz);
      wall.rotation.y = turn;
      wall.receiveShadow = true;
      scene.add(wall);
      const glow = new THREE.Mesh(
        keep(new THREE.PlaneGeometry(length, 0.06)),
        keep(new THREE.MeshBasicMaterial({ color: "#ffcf8a", transparent: true, opacity: 0.45 })),
      );
      glow.position.set(wx, 0.08, wz);
      glow.rotation.y = turn;
      glow.translateZ(0.01);
      scene.add(glow);
    }

    // A ceiling with downlights. It faces down, so from above it is not drawn
    // and you look into the room; from a seat you see it overhead.
    const ceiling = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(W, H)),
      keep(new THREE.MeshBasicMaterial({ map: keep(ceilingTexture([W / 3, H / 3])) })),
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = wallHeight;
    ceiling.visible = look.ceiling;
    scene.add(ceiling);

    // ---- Labels: stage, bar, entrance, walls, areas and floor text ----
    let stageCenter: THREE.Vector3 | null = null;
    for (const label of labels) {
      const kind: string = label.kind ?? "stage";
      const { x, z } = toWorld(label.x, label.y);
      const lw = Math.max(0.2, ((label.width ?? 10) / 100) * W);
      const ld = Math.max(0.2, ((label.height ?? 10) / 100) * H);
      const color = label.color === "#ffffff" || !label.color ? "#64748b" : label.color;
      const group = new THREE.Group();
      group.position.set(x, 0, z);
      group.rotation.y = -((label.rotation ?? 0) * Math.PI) / 180;
      scene.add(group);
      if (kind === "stage") {
        const height = 0.85;
        const body = new THREE.Mesh(
          keep(new RoundedBoxGeometry(lw, height, ld, 2, 0.08)),
          keep(new THREE.MeshStandardMaterial({ color: new THREE.Color(color).lerp(new THREE.Color("#475569"), 0.6), roughness: 0.5 })),
        );
        body.position.y = height / 2;
        body.castShadow = true;
        body.receiveShadow = true;
        group.add(body);
        const top = new THREE.Mesh(
          keep(new THREE.PlaneGeometry(lw - 0.2, ld - 0.2)),
          keep(new THREE.MeshStandardMaterial({ map: keep(woodTexture([Math.max(1, lw / 3), Math.max(1, ld / 3)])), roughness: 0.38, metalness: 0.05 })),
        );
        top.rotation.x = -Math.PI / 2;
        top.position.y = height + 0.005;
        top.receiveShadow = true;
        group.add(top);
        // Glowing front edge, facing the room (towards +z of the stage).
        const strip = new THREE.Mesh(
          keep(new THREE.BoxGeometry(lw * 0.96, 0.06, 0.06)),
          keep(new THREE.MeshBasicMaterial({ color: "#67e8f9" })),
        );
        strip.position.set(0, height - 0.04, ld / 2 + 0.01);
        group.add(strip);
        // A glowing screen at the back of the stage, with the stage's name.
        const screenW = Math.min(lw * 0.78, 14);
        const screenH = Math.min(screenW * 0.42, 4.2);
        const screen = new THREE.Mesh(
          keep(new THREE.PlaneGeometry(screenW, screenH)),
          keep(new THREE.MeshBasicMaterial({ map: keep(screenTexture(label.text || "STAGE")), toneMapped: false })),
        );
        screen.position.set(0, height + 0.5 + screenH / 2, -ld / 2 + 0.05);
        group.add(screen);
        const frame = new THREE.Mesh(
          keep(new THREE.BoxGeometry(screenW + 0.2, screenH + 0.2, 0.08)),
          keep(new THREE.MeshStandardMaterial({ color: "#0f172a", roughness: 0.4 })),
        );
        frame.position.set(0, screen.position.y, -ld / 2 - 0.01);
        group.add(frame);
        // Velvet curtains: a backdrop behind the screen and two side drapes.
        const curtainH = Math.min(wallHeight - height, screen.position.y + screenH / 2 + 0.6 - height);
        const curtainMaterial = keep(
          new THREE.MeshStandardMaterial({ map: keep(curtainTexture(look.curtainColor)), roughness: 0.9, side: THREE.DoubleSide }),
        );
        const backdrop = new THREE.Mesh(keep(new THREE.PlaneGeometry(lw, curtainH)), curtainMaterial);
        backdrop.position.set(0, height + curtainH / 2, -ld / 2 - 0.08);
        group.add(backdrop);
        for (const side of [-1, 1]) {
          const drapeW = Math.max(0.4, (lw - screenW) / 2 - 0.1);
          const drape = new THREE.Mesh(keep(new THREE.PlaneGeometry(drapeW, curtainH)), curtainMaterial);
          drape.position.set(side * (lw / 2 - drapeW / 2), height + curtainH / 2, -ld / 2 + 0.25);
          drape.castShadow = true;
          group.add(drape);
        }
        stageCenter = new THREE.Vector3(x, height + 0.6, z);
        // Two coloured spotlights washing the stage.
        for (const side of [-1, 1]) {
          const spot = new THREE.SpotLight(
            look.lights === "party" ? (side < 0 ? "#f472b6" : "#38bdf8") : look.lights === "cool" ? "#dbeafe" : side < 0 ? "#ffd9a8" : "#fff1d6",
            look.lights === "party" ? 9 : 7,
            0,
            Math.PI / 8,
            0.5,
            0,
          );
          const from = rotateLocal(side * lw * 0.45, ld * 2.6, label.rotation ?? 0);
          spot.position.set(x + from.x, 9, z + from.z);
          spot.target.position.set(x, height, z);
          scene.add(spot, spot.target);
        }
      } else if (kind === "bar") {
        const height = 1.1;
        const counter = new THREE.Mesh(
          keep(new RoundedBoxGeometry(lw, height, ld, 2, 0.06)),
          keep(new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.7), roughness: 0.45 })),
        );
        counter.position.y = height / 2;
        counter.castShadow = true;
        counter.receiveShadow = true;
        group.add(counter);
        const slab = new THREE.Mesh(
          keep(new RoundedBoxGeometry(lw + 0.15, 0.08, ld + 0.15, 2, 0.03)),
          keep(new THREE.MeshStandardMaterial({ color: "#e5e7eb", roughness: 0.2, metalness: 0.4 })),
        );
        slab.position.y = height + 0.04;
        slab.castShadow = true;
        group.add(slab);
        const sign = textSprite(label.text || "BAR", 0.8, "#ffffff", "rgba(146,64,14,.85)");
        sign.position.set(0, height + 1, 0);
        keep(sign.material);
        keep((sign.material as THREE.SpriteMaterial).map!);
        group.add(sign);
      } else if (kind === "wall") {
        const wall = new THREE.Mesh(
          keep(new THREE.BoxGeometry(lw, 2.4, ld)),
          keep(new THREE.MeshStandardMaterial({ color: "#cbd5e1", roughness: 0.85 })),
        );
        wall.position.y = 1.2;
        wall.castShadow = true;
        wall.receiveShadow = true;
        group.add(wall);
      } else if (kind === "area") {
        const pad = new THREE.Mesh(
          keep(new THREE.PlaneGeometry(lw, ld)),
          keep(new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.18, depthWrite: false })),
        );
        pad.rotation.x = -Math.PI / 2;
        pad.position.y = 0.012;
        pad.receiveShadow = true;
        group.add(pad);
        const edge = new THREE.LineSegments(
          keep(new THREE.EdgesGeometry(keep(new THREE.BoxGeometry(lw, 0.01, ld)))),
          keep(new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.8 })),
        );
        edge.position.y = 0.015;
        group.add(edge);
        if (label.text) {
          const text = floorText(label.text.toUpperCase(), lw * 0.8, ld * 0.3, color);
          keep(text.geometry);
          keep(text.material as THREE.Material);
          text.position.y = 0.02;
          group.add(text);
        }
      } else if (kind === "entrance") {
        const pad = new THREE.Mesh(
          keep(new THREE.PlaneGeometry(lw, ld)),
          keep(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55 })),
        );
        pad.rotation.x = -Math.PI / 2;
        pad.position.y = 0.014;
        group.add(pad);
        // A simple door frame over the long side.
        const span = Math.max(lw, ld);
        const along = lw >= ld;
        const postMaterial = keep(new THREE.MeshStandardMaterial({ color: "#e2e8f0", roughness: 0.4 }));
        const postGeometry = keep(new THREE.BoxGeometry(0.14, 2.3, 0.14));
        for (const side of [-1, 1]) {
          const post = new THREE.Mesh(postGeometry, postMaterial);
          post.position.set(along ? (side * span) / 2 : 0, 1.15, along ? 0 : (side * span) / 2);
          post.castShadow = true;
          group.add(post);
        }
        const lintel = new THREE.Mesh(
          keep(along ? new THREE.BoxGeometry(span + 0.14, 0.14, 0.14) : new THREE.BoxGeometry(0.14, 0.14, span + 0.14)),
          postMaterial,
        );
        lintel.position.y = 2.3;
        group.add(lintel);
        const sign = textSprite(label.text || "ENTRANCE", 0.6, "#ffffff", "rgba(21,128,61,.85)");
        sign.position.set(0, 2.85, 0);
        keep(sign.material);
        keep((sign.material as THREE.SpriteMaterial).map!);
        group.add(sign);
      } else if (label.text) {
        const text = floorText(label.text, lw, ld, color);
        keep(text.geometry);
        keep(text.material as THREE.Material);
        text.position.y = 0.02;
        group.add(text);
      }
    }

    // ---- Tables and seat blocks ----
    const chairs: ChairRecord[] = [];
    const numberSprites: THREE.Sprite[] = [];
    const tableRecords: TableRecord[] = [];
    const clothMaterial = keep(new THREE.MeshStandardMaterial({ color: look.clothColor, roughness: 0.8 }));
    const sofaMaterial = keep(new THREE.MeshStandardMaterial({ color: "#334155", roughness: 0.8 }));
    for (const section of sections) {
      const info = tables[section.name];
      const { x: cx, z: cz } = toWorld(section.x, section.y);
      const rotation = section.rotation ?? 0;
      const seatsHere: Array<{ seat: any; row: any; rowIndex: number; seatIndex: number }> = (section.rows ?? []).flatMap(
        (row: any, rowIndex: number) =>
          (row.seats ?? []).map((seat: any, seatIndex: number) => ({ seat, row, rowIndex, seatIndex })),
      );
      if (!seatsHere.length) continue;
      const color: string = seatsHere[0].seat.color ?? seatsHere[0].row.color ?? section.color ?? "#22d3ee";
      if (info) {
        const boxW = ((section.width ?? 10) / 100) * W;
        const boxH = ((section.height ?? 10) / 100) * H;
        const aspect = info.aspect || 1;
        const drawW = Math.min(boxW, boxH * aspect);
        const drawH = drawW / aspect;
        const body = tableBody(info.shape);
        const bcx = ((body.left + body.width / 2) / 100 - 0.5) * drawW;
        const bcz = ((body.top + body.height / 2) / 100 - 0.5) * drawH;
        const bw = (body.width / 100) * drawW;
        const bd = (body.height / 100) * drawH;
        const chairSize = Math.max(0.16, tableChairSize(info.shape, seatsHere.length, drawW, drawH) * 0.8);
        // High (cocktail / bar) tables stand about twice as tall as dining tables.
        const tableHeight = Math.min(0.95, Math.max(0.42, chairSize * 1.6)) * (info.high ? 1.9 : 1);
        const anyOff = seatsHere.some(({ seat }) => seatOff(seat));
        const group = new THREE.Group();
        group.position.set(cx, 0, cz);
        group.rotation.y = -(rotation * Math.PI) / 180;
        scene.add(group);
        // Linen skirt in the cloth colour with a hint of the price colour, like a real dressed table.
        const skirtMaterial = keep(new THREE.MeshStandardMaterial({ color: skirtColor(color), roughness: 0.9 }));
        let skirt: THREE.Mesh;
        let top: THREE.Mesh;
        if (info.shape === "round") {
          const r = Math.min(bw, bd) / 2;
          skirt = new THREE.Mesh(keep(new THREE.CylinderGeometry(r * 0.98, r * 1.06, tableHeight, 40)), skirtMaterial);
          top = new THREE.Mesh(keep(new THREE.CylinderGeometry(r, r, 0.05, 40)), clothMaterial);
        } else {
          skirt = new THREE.Mesh(keep(new RoundedBoxGeometry(bw * 0.98, tableHeight, bd * 0.98, 2, 0.05)), skirtMaterial);
          top = new THREE.Mesh(keep(new RoundedBoxGeometry(bw, 0.05, bd, 2, 0.02)), clothMaterial.clone());
          keep(top.material as THREE.Material);
        }
        skirt.position.set(bcx, tableHeight / 2, bcz);
        top.position.set(bcx, tableHeight + 0.025, bcz);
        for (const mesh of [skirt, top]) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.userData = { sectionId: section.id };
          group.add(mesh);
        }
        // A small centrepiece glow on each table.
        const candle = new THREE.Mesh(
          keep(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 10)),
          keep(new THREE.MeshBasicMaterial({ color: "#fde68a" })),
        );
        candle.position.set(bcx, tableHeight + 0.12, bcz);
        group.add(candle);
        if (info.shape === "booth") {
          // Sofa around three sides, like the flat drawing.
          const parts: Array<[number, number, number, number]> = [
            [0, 18, 18, 82],
            [0, 80, 100, 20],
            [82, 18, 18, 82],
          ];
          for (const [left, topPct, width, height] of parts) {
            const sw = (width / 100) * drawW;
            const sd = (height / 100) * drawH;
            const sofa = new THREE.Mesh(keep(new RoundedBoxGeometry(sw, chairSize * 1.1, sd, 2, 0.05)), sofaMaterial);
            sofa.position.set(((left + width / 2) / 100 - 0.5) * drawW, chairSize * 0.55, ((topPct + height / 2) / 100 - 0.5) * drawH);
            sofa.castShadow = true;
            sofa.receiveShadow = true;
            group.add(sofa);
          }
        }
        const number = textSprite(String(info.number), Math.max(0.45, Math.min(0.8, Math.min(bw, bd) * 0.45)), "#0f172a", "rgba(255,255,255,.92)");
        number.position.set(bcx, tableHeight + 0.75, bcz);
        numberSprites.push(number);
        keep(number.material);
        keep((number.material as THREE.SpriteMaterial).map!);
        group.add(number);
        const focus = new THREE.Vector3();
        group.updateMatrixWorld();
        group.localToWorld(focus.set(bcx, tableHeight, bcz));
        for (const { seat, row } of seatsHere) {
          const px = ((seat.x ?? 50) / 100 - 0.5) * drawW;
          const pz = ((seat.y ?? 50) / 100 - 0.5) * drawH;
          const world = rotateLocal(px, pz, rotation);
          const yaw = Math.atan2(px - bcx, pz - bcz) - (rotation * Math.PI) / 180;
          chairs.push({
            seatId: seat.id,
            sectionId: section.id,
            sectionName: section.name,
            seatLabel: String(seat.label ?? ""),
            rowLabel: row.label,
            color: seat.color ?? row.color ?? color,
            off: seatOff(seat) || (info.whole && anyOff),
            whole: info.whole,
            x: cx + world.x,
            z: cz + world.z,
            y: info.shape === "booth" ? chairSize * 0.35 : 0,
            scale: chairSize,
            yaw,
            focus: focus.clone(),
            stool: Boolean(info.high),
            kind: info.high ? "stool" : info.shape === "booth" ? "booth" : "chair",
          });
        }
        tableRecords.push({
          sectionId: section.id,
          color,
          off: anyOff && info.whole,
          whole: info.whole,
          seatIds: seatsHere.map(({ seat }) => seat.id),
          skirt,
          top,
          ...(info.high && info.shape === "round" ? { bar: { group, x: bcx, z: bcz, size: Math.min(bw, bd), height: tableHeight } } : {}),
        });
      } else {
        const boxW = ((section.width ?? 30) / 100) * W;
        const boxH = ((section.height ?? 20) / 100) * H;
        const rows = Math.max(1, section.rows.length);
        const perRow = Math.max(1, ...section.rows.map((row: any) => row.seats.length));
        const chairSize = Math.max(0.14, Math.min(0.7, Math.min(boxW / (perRow + 1), boxH / (rows + 1)) * 0.82));
        const focus = new THREE.Vector3(cx, 1, cz);
        // Raked seating: each row stands on a step a little higher than the one in front.
        const step = rises?.[section.name];
        const rowHeight = (rowIndex: number) =>
          step ? Math.min(60, (step.heights?.[rowIndex] ?? step.base + step.rise * rowIndex) / 100) : 0;
        if (step) {
          const stepMaterial = keep(new THREE.MeshStandardMaterial({ map: keep(carpetTexture([4, 1], look.floor === "carpet" ? new THREE.Color(look.floorColor).multiplyScalar(1.3).getStyle() : "#5a4f5e")), roughness: 0.95 }));
          const edgeMaterial = keep(new THREE.MeshStandardMaterial({ color, roughness: 0.6, emissive: color, emissiveIntensity: 0.15 }));
          const group = new THREE.Group();
          group.position.set(cx, 0, cz);
          group.rotation.y = -(rotation * Math.PI) / 180;
          scene.add(group);
          (section.rows ?? []).forEach((row: any, rowIndex: number) => {
            const height = rowHeight(rowIndex);
            if (height <= 0.005 || !row.seats?.length) return;
            const ys = row.seats.map((seat: any) => seat.y ?? ((rowIndex + 1) / (section.rows.length + 1)) * 100);
            const xs = row.seats.map((seat: any, seatIndex: number) => seat.x ?? ((seatIndex + 1) / (row.seats.length + 1)) * 100);
            const midY = ys.reduce((a: number, b: number) => a + b, 0) / ys.length;
            const width = ((Math.max(...xs) - Math.min(...xs)) / 100) * boxW + chairSize * 1.6;
            const midX = (((Math.max(...xs) + Math.min(...xs)) / 2) / 100 - 0.5) * boxW;
            const depth = Math.max(chairSize * 1.4, boxH / (rows + 0.5));
            const riser = new THREE.Mesh(keep(new THREE.BoxGeometry(width, height, depth)), stepMaterial);
            riser.position.set(midX, height / 2, (midY / 100 - 0.5) * boxH);
            riser.castShadow = true;
            riser.receiveShadow = true;
            group.add(riser);
            const nosing = new THREE.Mesh(keep(new THREE.BoxGeometry(width, 0.03, 0.04)), edgeMaterial);
            nosing.position.set(midX, height + 0.015, riser.position.z - depth / 2);
            group.add(nosing);
          });
        }
        for (const { seat, row, rowIndex, seatIndex } of seatsHere) {
          const sx = seat.x ?? ((seatIndex + 1) / (row.seats.length + 1)) * 100;
          const sy = seat.y ?? ((rowIndex + 1) / (section.rows.length + 1)) * 100;
          const px = (sx / 100 - 0.5) * boxW;
          const pz = (sy / 100 - 0.5) * boxH;
          const world = rotateLocal(px, pz, rotation);
          chairs.push({
            seatId: seat.id,
            sectionId: section.id,
            sectionName: section.name,
            seatLabel: String(seat.label ?? ""),
            rowLabel: row.label,
            color: seat.color ?? row.color ?? color,
            off: seatOff(seat),
            whole: false,
            x: cx + world.x,
            z: cz + world.z,
            y: rowHeight(rowIndex),
            scale: chairSize,
            yaw: -(rotation * Math.PI) / 180,
            focus,
            kind: "theatre",
          });
        }
      }
    }

    const fabric = (color: string) => (look.chairColor === "price" ? color : look.chairColor);
    // All chairs in one instanced mesh, so big halls stay smooth.
    const chairGeo = keep(chairFabricGeometry(look.chair));
    const chairMaterial = keep(new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0 }));
    const frameMesh = new THREE.InstancedMesh(
      keep(chairFrameGeometry(look.chair)),
      keep(new THREE.MeshStandardMaterial({ color: look.chair === "banquet" ? "#b08d57" : "#26212a", roughness: 0.35, metalness: look.chair === "banquet" ? 0.8 : 0.55 })),
      Math.max(1, chairs.length),
    );
    frameMesh.count = chairs.length;
    frameMesh.castShadow = true;
    frameMesh.receiveShadow = true;
    const chairMesh = new THREE.InstancedMesh(chairGeo, chairMaterial, Math.max(1, chairs.length));
    chairMesh.count = chairs.length;
    chairMesh.castShadow = true;
    chairMesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    // Bar stools for high tables, in their own instanced meshes (same index as chairs).
    const stoolSeatMesh = new THREE.InstancedMesh(keep(stoolSeatGeometry()), chairMaterial, Math.max(1, chairs.length));
    const stoolFrameMesh = new THREE.InstancedMesh(
      keep(stoolFrameGeometry()),
      keep(new THREE.MeshStandardMaterial({ color: "#c0c4cc", roughness: 0.25, metalness: 0.85 })),
      Math.max(1, chairs.length),
    );
    for (const mesh of [stoolSeatMesh, stoolFrameMesh]) {
      mesh.count = chairs.length;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
    chairs.forEach((chair, index) => {
      dummy.position.set(chair.x, chair.y, chair.z);
      dummy.rotation.set(0, chair.yaw, 0);
      dummy.scale.setScalar(chair.scale);
      dummy.updateMatrix();
      chairMesh.setMatrixAt(index, chair.stool ? hidden : dummy.matrix);
      frameMesh.setMatrixAt(index, chair.stool ? hidden : dummy.matrix);
      stoolSeatMesh.setMatrixAt(index, chair.stool ? dummy.matrix : hidden);
      stoolFrameMesh.setMatrixAt(index, chair.stool ? dummy.matrix : hidden);
      chairMesh.setColorAt(index, new THREE.Color(fabric(chair.color)));
      stoolSeatMesh.setColorAt(index, new THREE.Color(fabric(chair.color)));
    });
    for (const mesh of [chairMesh, frameMesh, stoolSeatMesh, stoolFrameMesh]) mesh.instanceMatrix.needsUpdate = true;
    scene.add(chairMesh, frameMesh, stoolSeatMesh, stoolFrameMesh);
    const chairIndex = new Map(chairs.map((chair, index) => [chair.seatId, index]));

    // Pulsing rings under picked chairs.
    const haloMaterial = keep(
      new THREE.MeshBasicMaterial({ color: "#22d3ee", transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }),
    );
    const halo = new THREE.InstancedMesh(keep(new THREE.RingGeometry(0.62, 0.95, 32)), haloMaterial, Math.max(1, chairs.length));
    halo.count = 0;
    halo.renderOrder = 5;
    scene.add(halo);

    // Real furniture replaces the simple shapes once it has loaded.
    const realMeshes: THREE.InstancedMesh[] = [];
    const realColor = new THREE.Color();
    const white = new THREE.Color("#ffffff");
    let alive = true;

    let hovered: { sectionId: string; seatId: string | null } | null = null;
    const tmpColor = new THREE.Color();
    const paint = () => {
      const picked = selectedRef.current;
      let haloCount = 0;
      chairs.forEach((chair, index) => {
        const isHover =
          hovered &&
          !chair.off &&
          (hovered.seatId === chair.seatId || (chair.whole && hovered.sectionId === chair.sectionId));
        if (chair.off) tmpColor.set("#475569");
        else if (picked.has(chair.seatId)) tmpColor.set("#ffffff");
        else if (isHover) tmpColor.set(fabric(chair.color)).lerp(new THREE.Color("#ffffff"), 0.45);
        else tmpColor.set(fabric(chair.color));
        chairMesh.setColorAt(index, tmpColor);
        stoolSeatMesh.setColorAt(index, tmpColor);
        // Real chairs keep their leather and wood; the price colour tints them.
        realColor.copy(white).lerp(tmpColor, 0.7);
        for (const mesh of realMeshes) mesh.setColorAt(index, realColor);
        if (picked.has(chair.seatId)) {
          dummy.position.set(chair.x, 0.02, chair.z);
          dummy.rotation.set(-Math.PI / 2, 0, 0);
          dummy.scale.setScalar(chair.scale);
          dummy.updateMatrix();
          halo.setMatrixAt(haloCount, dummy.matrix);
          haloCount += 1;
        }
      });
      halo.count = haloCount;
      halo.instanceMatrix.needsUpdate = true;
      if (chairMesh.instanceColor) chairMesh.instanceColor.needsUpdate = true;
      if (stoolSeatMesh.instanceColor) stoolSeatMesh.instanceColor.needsUpdate = true;
      for (const mesh of realMeshes) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      for (const table of tableRecords) {
        const material = table.skirt.material as THREE.MeshStandardMaterial;
        const all = table.seatIds.length > 0 && table.seatIds.every((id) => picked.has(id));
        const isHover = hovered?.sectionId === table.sectionId && table.whole && !table.off;
        material.color.set(table.off ? "#475569" : skirtColor(table.color));
        if (isHover) material.color.lerp(new THREE.Color("#ffffff"), 0.3);
        material.emissive.set(all && table.whole ? "#0891b2" : "#000000");
        material.emissiveIntensity = all && table.whole ? 0.9 : 0;
      }
    };
    paint();

    // ---- Camera moves ----
    let flight: {
      fromPos: THREE.Vector3;
      toPos: THREE.Vector3;
      fromTarget: THREE.Vector3;
      toTarget: THREE.Vector3;
      start: number;
      duration: number;
      done?: () => void;
    } | null = null;
    const flyTo = (pos: THREE.Vector3, target: THREE.Vector3, duration = 1400, done?: () => void) => {
      flight = {
        fromPos: camera.position.clone(),
        toPos: pos,
        fromTarget: controls.target.clone(),
        toTarget: target,
        start: performance.now(),
        duration,
        done,
      };
    };
    // Step back further when the box is narrower than the room.
    const overviewPos = () => {
      const k = Math.min(2.6, Math.max(1, 16 / 9 / Math.max(0.3, camera.aspect)));
      const base = compact ? 20 : 17.5;
      if (camera.aspect < 1) {
        // Phones: look down more steeply, so the room fills the tall screen.
        const f = 0.35 + 0.62 * k;
        return new THREE.Vector3(0, base * f * 1.12, base * f * 0.5);
      }
      return new THREE.Vector3(0, base * (0.25 + 0.75 * k), base * (0.25 + 0.75 * k));
    };
    const overviewTarget = new THREE.Vector3(0, 0, 1);
    // In the room view, moving around stops at the walls, so the stage and
    // tables can never be dragged out of sight.
    let seatView = false;
    const keepInRoom = () => {
      if (seatView) return;
      const t = controls.target;
      const x = Math.min(W / 2, Math.max(-W / 2, t.x));
      const y = Math.min(3, Math.max(0, t.y));
      const z = Math.min(H / 2, Math.max(-H / 2, t.z));
      if (x === t.x && y === t.y && z === t.z) return;
      const shift = new THREE.Vector3(x - t.x, y - t.y, z - t.z);
      t.add(shift);
      camera.position.add(shift);
    };
    const enterOverview = () => {
      seatView = false;
      controls.enableZoom = true;
      controls.enablePan = true;
      controls.minDistance = 4;
      controls.maxDistance = 60;
      controls.maxPolarAngle = Math.PI * 0.47;
      controls.rotateSpeed = 1;
      for (const sprite of numberSprites) sprite.visible = true;
      camera.fov = compact ? 50 : 44;
      camera.updateProjectionMatrix();
      flyTo(overviewPos(), overviewTarget.clone(), 1300);
    };

    const flyToSeat = (seatId: string) => {
      const index = chairIndex.get(seatId);
      if (index === undefined) return null;
      let chair = chairs[index];
      // For a whole table, sit on the chair that faces the stage across the table.
      if (chair.whole && stageCenter) {
        const stage = stageCenter;
        chair = chairs
          .filter((item) => item.sectionId === chair.sectionId)
          .reduce((best, item) =>
            Math.hypot(item.x - stage.x, item.z - stage.z) > Math.hypot(best.x - stage.x, best.z - stage.z) ? item : best,
          chair);
      }
      const look = (stageCenter ?? chair.focus).clone();
      // Eyes of a seated person: over the seat cushion, a little above the
      // top of the chair backs (chairs are about 2 units tall at scale 1),
      // so the own chair and the row in front never fill the view.
      const chairTop = chair.scale * 2.05;
      const eye = new THREE.Vector3(chair.x, chair.y + chairTop + Math.max(0.35, chair.scale * 0.75), chair.z);
      const towardStage = new THREE.Vector3(look.x - eye.x, 0, look.z - eye.z);
      if (towardStage.lengthSq() > 1e-6) eye.add(towardStage.normalize().multiplyScalar(chair.scale * 0.25));
      const direction = look.clone().sub(eye).normalize();
      // Look around from a fixed spot: orbit around a point just in front of the eye.
      const pivot = eye.clone().add(direction.clone().multiplyScalar(0.05));
      seatView = true;
      controls.autoRotate = false;
      controls.enableZoom = false;
      controls.enablePan = false;
      for (const sprite of numberSprites) sprite.visible = false;
      camera.fov = 62;
      camera.updateProjectionMatrix();
      flyTo(eye, pivot, 1700, () => {
        controls.minDistance = 0.01;
        controls.maxDistance = 0.2;
        controls.maxPolarAngle = Math.PI * 0.75;
        controls.rotateSpeed = -0.35;
      });
      const where = tables[chair.sectionName]
        ? chair.whole
          ? chair.sectionName
          : `${chair.sectionName} · Seat ${chair.seatLabel}`
        : `${chair.sectionName} · Row ${chair.rowLabel}, Seat ${chair.seatLabel}`;
      return where;
    };

    api.current = {
      paint,
      flyToSeat,
      overview: enterOverview,
      setSpin: (on: boolean) => {
        controls.autoRotate = on;
      },
    };

    // ---- Picking ----
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const tableMeshes = tableRecords.flatMap((table) => [table.skirt, table.top]);
    const pick = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects([chairMesh, frameMesh, stoolSeatMesh, stoolFrameMesh, ...realMeshes, ...tableMeshes], false);
      for (const hit of hits) {
        if ((hit.object === chairMesh || hit.object === frameMesh || hit.object === stoolSeatMesh || hit.object === stoolFrameMesh || realMeshes.includes(hit.object as THREE.InstancedMesh)) && hit.instanceId !== undefined) {
          const chair = chairs[hit.instanceId];
          if (!chair) continue;
          return { sectionId: chair.sectionId, seatId: chair.seatId, off: chair.off };
        }
        const sectionId = hit.object.userData?.sectionId;
        if (sectionId) {
          const table = tableRecords.find((item) => item.sectionId === sectionId);
          return { sectionId, seatId: null, off: Boolean(table?.off) };
        }
      }
      return null;
    };
    let down: { x: number; y: number } | null = null;
    const onPointerDown = (event: PointerEvent) => {
      down = { x: event.clientX, y: event.clientY };
      if (controls.autoRotate) {
        controls.autoRotate = false;
        setSpinning(false);
      }
    };
    const onPointerUp = (event: PointerEvent) => {
      if (!down) return;
      const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
      down = null;
      if (moved > 6) return;
      const hit = pick(event.clientX, event.clientY);
      if (!hit || hit.off) return;
      callbacks.current.onPick?.(hit.sectionId, hit.seatId);
    };
    let hoverFrame = 0;
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || down) return;
      cancelAnimationFrame(hoverFrame);
      hoverFrame = requestAnimationFrame(() => {
        const hit = pick(event.clientX, event.clientY);
        const next = hit ? { sectionId: hit.sectionId, seatId: hit.seatId } : null;
        if (next?.sectionId === hovered?.sectionId && next?.seatId === hovered?.seatId) return;
        hovered = next;
        renderer.domElement.style.cursor = hit && !hit.off ? "pointer" : "grab";
        paint();
        callbacks.current.onHover?.(next?.sectionId ?? null, next?.seatId ?? null);
      });
    };
    const onPointerLeave = () => {
      if (!hovered) return;
      hovered = null;
      paint();
      callbacks.current.onHover?.(null, null);
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerleave", onPointerLeave);

    // ---- Size and render loop ----
    const resize = () => {
      const width = mount.clientWidth || 1;
      const height = mount.clientHeight || 1;
      renderer.setSize(width, height, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    flyTo(overviewPos(), overviewTarget.clone(), 1900);
    // Swap in the real furniture, floor and hall lighting when they arrive.
    const REAL: Partial<Record<FurnitureKind, { scale: number; yaw: number }>> = {
      chair: { scale: 1.98, yaw: Math.PI },
      theatre: { scale: 1.18, yaw: Math.PI },
      stool: { scale: 2.5, yaw: Math.PI },
    };
    void Promise.all([loadFurniture(), loadHallLight(), look.floor === "wood" ? loadParquet() : Promise.resolve(null)]).then(([pieces, hall, wood]) => {
      if (!alive) return;
      if (hall) {
        scene.environment = hall;
        scene.environmentIntensity = 0.6;
      }
      if (wood) {
        const repeat = (texture: THREE.Texture) => {
          const copy = keep(texture.clone());
          copy.repeat.set(W / 2.4, H / 2.4);
          copy.needsUpdate = true;
          return copy;
        };
        floorMaterial.map = repeat(wood.map);
        floorMaterial.normalMap = repeat(wood.normalMap);
        floorMaterial.roughnessMap = repeat(wood.roughnessMap);
        floorMaterial.roughness = 1;
        floorMaterial.color.set(look.floorColor).lerp(white, 0.8);
        floorMaterial.envMapIntensity = 0.35;
        floorMaterial.needsUpdate = true;
      }
      const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
      for (const kind of ["chair", "theatre", "stool"] as const) {
        const piece = pieces[kind];
        const fit = REAL[kind];
        if (!piece || !fit || !chairs.some((chair) => chair.kind === kind)) continue;
        const mesh = new THREE.InstancedMesh(piece.geometry, piece.material, chairs.length);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        chairs.forEach((chair, index) => {
          if (chair.kind !== kind) {
            mesh.setMatrixAt(index, hidden);
            return;
          }
          dummy.position.set(chair.x, chair.y, chair.z);
          dummy.rotation.set(0, chair.yaw + fit.yaw, 0);
          dummy.scale.setScalar(chair.scale * fit.scale);
          dummy.updateMatrix();
          mesh.setMatrixAt(index, dummy.matrix);
          for (const simple of [chairMesh, frameMesh, stoolSeatMesh, stoolFrameMesh]) simple.setMatrixAt(index, hidden);
          mesh.setColorAt(index, white);
        });
        for (const simple of [chairMesh, frameMesh, stoolSeatMesh, stoolFrameMesh]) simple.instanceMatrix.needsUpdate = true;
        realMeshes.push(mesh);
        scene.add(mesh);
      }
      const barTable = pieces.table;
      if (barTable) {
        for (const table of tableRecords) {
          if (!table.bar) continue;
          const mesh = new THREE.Mesh(barTable.geometry, barTable.material);
          mesh.scale.set(table.bar.size / 1.4, table.bar.height, table.bar.size / 1.4);
          mesh.position.set(table.bar.x, 0, table.bar.z);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          table.bar.group.add(mesh);
          table.skirt.visible = false;
          table.top.visible = false;
        }
      }
      paint();
    });

    const observer = new ResizeObserver(resize);
    observer.observe(mount);

    let frame = 0;
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (flight) {
        const t = Math.min(1, (now - flight.start) / flight.duration);
        const k = easeInOut(t);
        camera.position.lerpVectors(flight.fromPos, flight.toPos, k);
        controls.target.lerpVectors(flight.fromTarget, flight.toTarget, k);
        camera.lookAt(controls.target);
        if (t >= 1) {
          const done = flight.done;
          flight = null;
          done?.();
        }
      } else {
        controls.update();
        keepInRoom();
      }
      haloMaterial.opacity = 0.55 + 0.35 * Math.sin(now / 260);
      renderer.render(scene, camera);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(hoverFrame);
      observer.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
      controls.dispose();
      alive = false;
      for (const mesh of realMeshes) mesh.dispose();
      chairMesh.dispose();
      frameMesh.dispose();
      stoolSeatMesh.dispose();
      stoolFrameMesh.dispose();
      halo.dispose();
      environment.dispose();
      for (const thing of disposables) thing.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      api.current = null;
      // A new room starts from the overview.
      setMode("overview");
      setSeatCaption(null);
      setSpinning(false);
    };
    // Rebuild only when the room itself changes; picks are painted below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections, labels, tables, backgroundUrl, compact, JSON.stringify(rises ?? {}), JSON.stringify(lookInput ?? {})]);

  useEffect(() => {
    selectedRef.current = new Set(selectedSeatIds);
    api.current?.paint();
  }, [selectedSeatIds]);

  const lastPicked = selectedSeatIds[selectedSeatIds.length - 1] ?? null;

  if (failed) {
    return (
      <div className="grid h-full place-items-center bg-slate-900 p-6 text-center text-sm font-bold text-slate-300">
        3D view is not supported on this device. Use the map view instead.
      </div>
    );
  }

  const pill = "inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[11px] font-black shadow-lg backdrop-blur transition";
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0a0f1c]">
      <div ref={mountRef} className="absolute inset-0" />
      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex flex-wrap items-center justify-center gap-2 px-3">
        {mode === "seat" ? (
          <button
            type="button"
            onClick={() => {
              setMode("overview");
              setSeatCaption(null);
              api.current?.overview();
            }}
            className={`${pill} pointer-events-auto bg-white/95 text-slate-900 hover:bg-white`}
          >
            <MapIcon className="h-3.5 w-3.5" /> Back to the whole room
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={!lastPicked}
              onClick={() => {
                if (!lastPicked) return;
                const caption = api.current?.flyToSeat(lastPicked) ?? null;
                if (caption) {
                  setSpinning(false);
                  setSeatCaption(caption);
                  setMode("seat");
                }
              }}
              className={`${pill} pointer-events-auto ${lastPicked ? "bg-cyan-400 text-slate-950 hover:bg-cyan-300" : "cursor-not-allowed bg-white/15 text-white/60"}`}
              title={lastPicked ? "See the view from your seat" : "Pick a seat or table first"}
            >
              <Eye className="h-3.5 w-3.5" /> {lastPicked ? "View from my seat" : "Pick a seat to see its view"}
            </button>
            <button
              type="button"
              onClick={() => {
                setSpinning(false);
                api.current?.setSpin(false);
                api.current?.overview();
              }}
              className={`${pill} pointer-events-auto bg-white/15 text-white hover:bg-white/25`}
              title="Show the whole room again"
            >
              <MapIcon className="h-3.5 w-3.5" /> Whole room
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !spinning;
                setSpinning(next);
                api.current?.setSpin(next);
              }}
              className={`${pill} pointer-events-auto ${spinning ? "bg-white text-slate-900" : "bg-white/15 text-white hover:bg-white/25"}`}
            >
              <RotateCw className="h-3.5 w-3.5" /> {spinning ? "Stop tour" : "Tour"}
            </button>
          </>
        )}
      </div>
      {mode === "seat" && seatCaption ? (
        <div className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full bg-black/60 px-4 py-2 text-xs font-black text-white backdrop-blur">
          Your view from {seatCaption} · drag to look around
        </div>
      ) : null}
      {mode === "overview" && !compact ? (
        <div className="pointer-events-none absolute bottom-14 left-3 z-10 hidden rounded-xl bg-black/45 px-3 py-2 text-[10px] font-bold leading-4 text-white/80 backdrop-blur sm:block">
          Drag to turn · scroll or pinch to zoom · right-drag to move
        </div>
      ) : null}
    </div>
  );
}
