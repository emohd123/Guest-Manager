"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Eye, Map as MapIcon, RotateCw } from "lucide-react";
import { seatingName, seatingText } from "@/lib/seating-copy";
import { tableBody, type GlyphShape } from "@/components/seating/TableGlyph";
import { lookOf, type RoomLook, type SeatStyle } from "@/lib/seating-builder";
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
  /** `at` is the pointer position on screen (client pixels), to show the info card there. */
  onPick?: (sectionId: string, seatId: string | null, at?: { x: number; y: number }) => void;
  onHover?: (sectionId: string | null, seatId: string | null, at?: { x: number; y: number }) => void;
  /** Compact controls for small previews. */
  compact?: boolean;
  locale?: string;
  /** Called when this device cannot draw 3D, so the page can show the flat map. */
  onUnsupported?: () => void;
  /** Rows that go up like stairs: section name -> cm per row and start height (cm). */
  rises?: Record<string, { rise: number; base: number; heights?: number[] }> | null;
  /** Section name -> seat style picked in the designer. */
  seatStyles?: Record<string, SeatStyle> | null;
  /** Chairs, floor, walls and lights chosen by the organizer. */
  look?: Partial<RoomLook> | null;
  /** Organizer closing tables: picked = closed (red), taken = sold (grey). */
  blockMode?: boolean;
};

// Not for sale: the whole table and its chairs turn this red, so it reads at a glance.
const CLOSED_RED = "#dc2626";
const SOLD_GREY = "#475569";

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
  kind: SeatStyle | "stool" | "booth";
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
  topColor: string;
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
  // Auditorium seat: thick padded cushion and a tall, rounded padded back.
  const seat = new RoundedBoxGeometry(0.82, 0.22, 0.8, 4, 0.1);
  seat.translate(0, 0.94, -0.05);
  const back = new RoundedBoxGeometry(0.84, 1.22, 0.22, 5, 0.11);
  back.rotateX(0.14);
  back.translate(0, 1.62, 0.38);
  return mergeParts([seat, back]);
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
    // Slim side standards with a padded armrest, tucked under the seat back.
    const panel = new RoundedBoxGeometry(0.06, 0.9, 0.62, 2, 0.025);
    panel.translate(side * 0.46, 0.5, 0.0);
    const arm = new RoundedBoxGeometry(0.1, 0.06, 0.7, 2, 0.03);
    arm.translate(side * 0.46, 1.1, -0.03);
    const foot = new THREE.BoxGeometry(0.1, 0.04, 0.55);
    foot.translate(side * 0.46, 0.02, 0.02);
    parts.push(panel, arm, foot);
  }
  const under = new THREE.BoxGeometry(0.8, 0.1, 0.7);
  under.translate(0, 0.83, -0.02);
  parts.push(under);
  return mergeParts(parts);
}

/** Outline of a cinema seat back: straight sides, softly rounded shoulders. */
function seatBackShape(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + 0.06, 0);
  s.lineTo(w / 2 - 0.06, 0);
  s.quadraticCurveTo(w / 2, 0, w / 2, 0.08);
  s.lineTo(w / 2, h - r);
  s.quadraticCurveTo(w / 2, h, w / 2 - r, h);
  s.lineTo(-w / 2 + r, h);
  s.quadraticCurveTo(-w / 2, h, -w / 2, h - r);
  s.lineTo(-w / 2, 0.08);
  s.quadraticCurveTo(-w / 2, 0, -w / 2 + 0.06, 0);
  return s;
}

/** A padded panel: the shape pushed out with soft round edges, centred on its depth. */
function paddedPanel(shape: THREE.Shape, depth: number, bevel: number) {
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.9, bevelSegments: 2, curveSegments: 5 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/** Theatre seat padding (price colour): thick seat cushion and a sculpted back with a lumbar roll. */
function theatreFabricGeometry() {
  const seat = new RoundedBoxGeometry(0.78, 0.2, 0.72, 2, 0.09);
  seat.rotateX(-0.06);
  seat.translate(0, 0.93, -0.07);
  const back = paddedPanel(seatBackShape(0.74, 1.02, 0.26), 0.1, 0.07);
  back.rotateX(0.17);
  back.translate(0, 1.04, 0.34);
  const lumbar = new RoundedBoxGeometry(0.7, 0.2, 0.12, 2, 0.06);
  lumbar.rotateX(0.17);
  lumbar.translate(0, 1.2, 0.27);
  return mergeParts([seat, back, lumbar]);
}

/** Theatre seat frame: hard back shell, shaped side standards, armrests with cup holders. */
function theatreFrameGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const shell = paddedPanel(seatBackShape(0.82, 1.1, 0.3), 0.04, 0.025);
  shell.rotateX(0.17);
  shell.translate(0, 0.98, 0.46);
  parts.push(shell);
  // Side standard: wide foot, narrowing to the armrest (profile in z-y).
  const side = new THREE.Shape();
  side.moveTo(-0.34, 0);
  side.lineTo(0.4, 0);
  side.lineTo(0.36, 0.2);
  side.quadraticCurveTo(0.3, 0.9, 0.34, 1.1);
  side.lineTo(-0.3, 1.1);
  side.quadraticCurveTo(-0.24, 0.6, -0.34, 0);
  for (const sx of [-1, 1]) {
    const panel = new THREE.ExtrudeGeometry(side, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1, curveSegments: 4 });
    panel.rotateY(-Math.PI / 2);
    panel.translate(sx * 0.47 + 0.025, 0, 0);
    const arm = new RoundedBoxGeometry(0.11, 0.07, 0.74, 2, 0.03);
    arm.translate(sx * 0.47, 1.14, -0.02);
    parts.push(panel, arm);
  }
  const cup = new THREE.TorusGeometry(0.065, 0.018, 4, 12);
  cup.rotateX(Math.PI / 2);
  cup.translate(-0.47, 1.17, -0.34);
  const pan = new THREE.BoxGeometry(0.8, 0.08, 0.64);
  pan.translate(0, 0.8, -0.06);
  parts.push(cup, pan);
  return mergeParts(parts);
}

/** A tablecloth falling to the floor in soft folds (open tube, top at y = h). */
function drapedCloth(r: number, h: number) {
  const geo = new THREE.CylinderGeometry(r, r * 1.05, h, 120, 10, true);
  const folds = Math.max(10, Math.round(r * 30));
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = Math.pow(1 - (y + h / 2) / h, 1.4);
    const a = Math.atan2(z, x);
    const k = 1 + t * (0.035 * Math.sin(a * folds) + 0.012 * Math.sin(a * folds * 2.3 + 1.7));
    pos.setXYZ(i, x * k, y, z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Table setting pieces, sized for a plate of radius 1. */
function plateGeometry() {
  const points = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.62, 0),
    new THREE.Vector2(0.68, 0.04),
    new THREE.Vector2(0.95, 0.1),
    new THREE.Vector2(1, 0.13),
    new THREE.Vector2(0.97, 0.14),
    new THREE.Vector2(0.7, 0.07),
    new THREE.Vector2(0, 0.06),
  ];
  return new THREE.LatheGeometry(points, 32);
}

function glassGeometry() {
  const points = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.28, 0),
    new THREE.Vector2(0.3, 0.02),
    new THREE.Vector2(0.04, 0.05),
    new THREE.Vector2(0.03, 0.55),
    new THREE.Vector2(0.12, 0.62),
    new THREE.Vector2(0.27, 0.8),
    new THREE.Vector2(0.3, 1.0),
    new THREE.Vector2(0.27, 1.25),
    new THREE.Vector2(0.255, 1.25),
    new THREE.Vector2(0.28, 1.0),
    new THREE.Vector2(0, 0.64),
  ];
  return new THREE.LatheGeometry(points, 20);
}

function cutleryGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const piece = new THREE.BoxGeometry(0.07, 0.015, 0.95);
    piece.translate(side * 1.3, 0.01, 0);
    parts.push(piece);
  }
  return mergeParts(parts);
}

/** A napkin folded into a standing triangle on the plate. */
function napkinGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.45, 0);
  shape.lineTo(0.45, 0);
  shape.lineTo(0, 0.55);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 });
  geo.translate(0, 0.08, -0.11);
  return geo;
}

/** Give a piece one colour (vertex colours), for mixed bouquets in one mesh. */
function paint(geo: THREE.BufferGeometry, hex: string) {
  const c = new THREE.Color(hex);
  const flat = geo.index ? geo.toNonIndexed() : geo;
  if (flat !== geo) geo.dispose();
  const n = flat.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return flat;
}

/** Flowers for a centrepiece: a dome of small round blooms (radius about 1). */
function bloomsGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  const count = 26;
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 1.15;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * golden;
    const bloom = new THREE.IcosahedronGeometry(0.3 + ((i * 7) % 5) * 0.02, 1);
    bloom.translate(Math.cos(a) * r * 0.82, Math.max(-0.15, y) * 0.82, Math.sin(a) * r * 0.82);
    parts.push(paint(bloom, ['#fbf4f2', '#f4c7cf', '#e98ba0', '#fdf0d5'][(i * 5) % 4]));
  }
  // Leaves around the foot of the flowers.
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const leaf = new THREE.SphereGeometry(0.32, 8, 4);
    leaf.scale(1.3, 0.25, 0.6);
    leaf.rotateY(-a);
    leaf.translate(Math.cos(a) * 0.85, -0.12, Math.sin(a) * 0.85);
    parts.push(paint(leaf, '#3f6b3a'));
  }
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

/**
 * A real-looking cocktail bar: glossy black counter with a warm glow along
 * the foot, a back bar of lit shelves with bottles and glasses, a black steel
 * frame overhead with hanging Edison bulbs, and bar stools in front.
 * The guests' side is +z (the bottom edge of the drawing).
 */
function buildBar(lw: number, ld: number, text: string, keep: <T extends { dispose: () => void }>(item: T) => T) {
  const bar = new THREE.Group();
  const len = Math.max(1.6, lw);
  const counterD = 0.62;
  const counterH = 1.1;
  const counterZ = ld / 2 - counterD / 2;
  const backZ = Math.min(-ld / 2 + 0.22, counterZ - 1.15);
  const black = keep(new THREE.MeshStandardMaterial({ color: "#121014", roughness: 0.18, metalness: 0.35 }));
  const wood = keep(new THREE.MeshStandardMaterial({ map: keep(woodTexture([Math.max(1, len / 2), 1])), color: "#6b4a2b", roughness: 0.55 }));
  const steel = keep(new THREE.MeshStandardMaterial({ color: "#1c1c1f", roughness: 0.4, metalness: 0.8 }));
  const glow = keep(new THREE.MeshStandardMaterial({ color: "#ffb347", emissive: "#ffa53a", emissiveIntensity: 2.2 }));
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, shadow = true) => {
    const mesh = new THREE.Mesh(keep(geo), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    bar.add(mesh);
    return mesh;
  };
  // Counter: dark front panel, glossy black top, warm light strip at the foot.
  add(new RoundedBoxGeometry(len, counterH - 0.06, counterD, 2, 0.03), wood, 0, (counterH - 0.06) / 2, counterZ);
  add(new THREE.BoxGeometry(len - 0.1, counterH - 0.3, 0.02), steel, 0, (counterH - 0.06) / 2 + 0.05, counterZ + counterD / 2 + 0.005);
  add(new RoundedBoxGeometry(len + 0.2, 0.06, counterD + 0.22, 2, 0.02), black, 0, counterH - 0.03, counterZ + 0.06);
  add(new THREE.BoxGeometry(len - 0.1, 0.035, 0.03), glow, 0, 0.12, counterZ + counterD / 2 + 0.03, false);
  add(new THREE.BoxGeometry(len, 0.05, 0.08), steel, 0, 0.22, counterZ + counterD / 2 + 0.12);
  // Back bar: low cabinet, dark wall, three lit shelves.
  const backH = 2.5;
  add(new THREE.BoxGeometry(len, 0.95, 0.5), wood, 0, 0.475, backZ + 0.1);
  add(new THREE.BoxGeometry(len + 0.1, 0.04, 0.55), black, 0, 0.97, backZ + 0.1);
  add(new THREE.BoxGeometry(len + 0.2, backH, 0.08), wood, 0, backH / 2, backZ - 0.18);
  const shelfYs = [1.35, 1.85, 2.35];
  for (const y of shelfYs) {
    add(new THREE.BoxGeometry(len, 0.04, 0.3), wood, 0, y, backZ - 0.02, false);
    add(new THREE.BoxGeometry(len - 0.06, 0.015, 0.02), glow, 0, y - 0.03, backZ + 0.11, false);
  }
  for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.04, backH, 0.04), steel, side * (len / 2), backH / 2, backZ + 0.13);
  // Bottles (two upper shelves) and glasses (lowest shelf), as instanced meshes.
  // A real bottle outline (body, shoulder, neck, lip) turned on a lathe.
  const bottleGeo = keep(
    new THREE.LatheGeometry(
      [[0, 0], [0.028, 0], [0.03, 0.006], [0.03, 0.15], [0.024, 0.18], [0.01, 0.205], [0.01, 0.255], [0.012, 0.26], [0.012, 0.268], [0, 0.27]].map(([x, y]) => new THREE.Vector2(x, y)),
      14,
    ),
  );
  const bottleMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.05, metalness: 0.05, transparent: true, opacity: 0.82, emissive: "#5a2c08", emissiveIntensity: 0.5 }));
  const perShelf = Math.max(4, Math.floor((len - 0.2) / 0.085));
  const bottles = new THREE.InstancedMesh(bottleGeo, bottleMat, perShelf * 2);
  const dummy = new THREE.Object3D();
  const palette = ["#b45309", "#92400e", "#d97706", "#166534", "#e5e7eb", "#7c2d12", "#a16207", "#1e3a8a"];
  let n = 0;
  for (const y of [shelfYs[1], shelfYs[2]]) {
    for (let i = 0; i < perShelf; i++) {
      const tall = 0.85 + ((i * 37) % 10) / 25;
      dummy.position.set(-len / 2 + 0.15 + i * ((len - 0.3) / Math.max(1, perShelf - 1)), y + 0.02, backZ - 0.03);
      dummy.scale.set(1, tall, 1);
      dummy.updateMatrix();
      bottles.setMatrixAt(n, dummy.matrix);
      bottles.setColorAt(n, new THREE.Color(palette[(i * 5 + (y > 2 ? 3 : 0)) % palette.length]));
      n += 1;
    }
  }
  bar.add(bottles);
  const glassGeo = keep(new THREE.CylinderGeometry(0.03, 0.025, 0.11, 10, 1, true));
  const glassMat = keep(new THREE.MeshStandardMaterial({ color: "#fff7e0", roughness: 0.05, transparent: true, opacity: 0.45, emissive: "#ffcf80", emissiveIntensity: 0.35, side: THREE.DoubleSide }));
  const glassCount = Math.max(4, Math.floor((len - 0.2) / 0.08));
  const glasses = new THREE.InstancedMesh(glassGeo, glassMat, glassCount);
  for (let i = 0; i < glassCount; i++) {
    dummy.position.set(-len / 2 + 0.12 + i * ((len - 0.24) / Math.max(1, glassCount - 1)), shelfYs[0] + 0.075, backZ - 0.02);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    glasses.setMatrixAt(i, dummy.matrix);
  }
  bar.add(glasses);
  // Black steel frame overhead with hanging Edison bulbs.
  const frameH = 3.3;
  const frameZ = (counterZ + backZ) / 2;
  const frameD = Math.abs(counterZ - backZ) + 0.5;
  for (const dz of [-frameD / 2, frameD / 2]) add(new THREE.BoxGeometry(len + 0.3, 0.06, 0.06), steel, 0, frameH, frameZ + dz, false);
  for (const dx of [-(len + 0.3) / 2, (len + 0.3) / 2]) add(new THREE.BoxGeometry(0.06, 0.06, frameD), steel, dx, frameH, frameZ, false);
  for (const dx of [-(len + 0.3) / 2, (len + 0.3) / 2]) add(new THREE.BoxGeometry(0.04, frameH - counterH, 0.04), steel, dx, counterH + (frameH - counterH) / 2, counterZ - 0.1, false);
  const bulbGeo = keep(new THREE.SphereGeometry(0.036, 12, 10));
  const bulbMat = keep(new THREE.MeshStandardMaterial({ color: "#ffd28a", emissive: "#ffb347", emissiveIntensity: 4 }));
  const cordGeo = keep(new THREE.CylinderGeometry(0.004, 0.004, 1, 4));
  const bulbsAcross = Math.max(3, Math.round(len / 0.6));
  for (let i = 0; i < bulbsAcross; i++) {
    for (const row of [0, 1]) {
      const drop = 0.35 + (((i * 7 + row * 3) % 5) / 5) * 0.5;
      const bx = -len / 2 + 0.2 + (i + row * 0.5) * ((len - 0.4) / bulbsAcross);
      const bz = counterZ + (row ? 0.05 : -0.35);
      const cord = new THREE.Mesh(cordGeo, steel);
      cord.scale.y = drop;
      cord.position.set(bx, frameH - drop / 2, bz);
      bar.add(cord);
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.scale.set(1, 1.35, 1);
      bulb.position.set(bx, frameH - drop - 0.05, bz);
      bar.add(bulb);
    }
  }
  // Warm light spilling from the bulbs onto the counter and floor.
  const lampCount = Math.min(3, Math.max(1, Math.round(len / 4)));
  for (let i = 0; i < lampCount; i++) {
    const lamp = new THREE.PointLight("#ffb46b", 4, 7, 1.6);
    lamp.position.set(-len / 2 + ((i + 0.5) * len) / lampCount, frameH - 0.9, frameZ);
    bar.add(lamp);
  }
  // Bar stools along the guests' side.
  const stoolSeat = keep(stoolSeatGeometry());
  const stoolFrame = keep(stoolFrameGeometry());
  const leather = keep(new THREE.MeshStandardMaterial({ color: "#3b2416", roughness: 0.5 }));
  const stoolMetal = keep(new THREE.MeshStandardMaterial({ color: "#2a2a2e", roughness: 0.35, metalness: 0.85 }));
  const stools = Math.max(2, Math.floor(len / 0.75));
  for (let i = 0; i < stools; i++) {
    const sx = -len / 2 + ((i + 0.5) * len) / stools;
    for (const [geo, mat] of [[stoolSeat, leather], [stoolFrame, stoolMetal]] as const) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.setScalar(0.44);
      mesh.position.set(sx, 0, counterZ + counterD / 2 + 0.42);
      mesh.castShadow = true;
      bar.add(mesh);
    }
  }
  const sign = textSprite(text, 0.7, "#ffe2b0", "rgba(20,12,8,.85)");
  sign.position.set(0, frameH + 0.45, frameZ);
  keep(sign.material);
  keep((sign.material as THREE.SpriteMaterial).map!);
  bar.add(sign);
  return bar;
}

/** Room lighting presets chosen in the designer. */
type LightMode = { sky: string; key: string; rim: string; hemi: number; keyI: number; rimI: number; spots: [string, string]; spotI: number; env: number; beams: string[] };
const LIGHT_MODES: Record<RoomLook["lights"], LightMode> = {
  warm: { sky: "#ffe9d2", key: "#fff1dc", rim: "#ffd6a5", hemi: 0.85, keyI: 1.9, rimI: 0.4, spots: ["#ffd9a8", "#fff1d6"], spotI: 7, env: 0.6, beams: [] },
  cool: { sky: "#dbe7ff", key: "#eef4ff", rim: "#9cc7ff", hemi: 0.9, keyI: 2, rimI: 0.4, spots: ["#dbeafe", "#dbeafe"], spotI: 7, env: 0.65, beams: [] },
  restaurant: { sky: "#ffe0bd", key: "#ffe6c4", rim: "#ffc98a", hemi: 0.7, keyI: 1.35, rimI: 0.3, spots: ["#ffd29a", "#ffe2b8"], spotI: 5, env: 0.5, beams: [] },
  bar: { sky: "#ffc58a", key: "#ffbe7a", rim: "#ff9448", hemi: 0.5, keyI: 0.75, rimI: 0.25, spots: ["#ffb35c", "#ff9a3d"], spotI: 5, env: 0.28, beams: [] },
  show: { sky: "#c3c9e0", key: "#e0e4ff", rim: "#6366f1", hemi: 0.8, keyI: 1.15, rimI: 0.3, spots: ["#ffffff", "#e0e7ff"], spotI: 16, env: 0.3, beams: ["#ffffff", "#c7d2fe", "#fef3c7"] },
  club: { sky: "#9a7ae0", key: "#a78bfa", rim: "#ec4899", hemi: 0.5, keyI: 0.6, rimI: 0.5, spots: ["#ec4899", "#22d3ee"], spotI: 12, env: 0.25, beams: ["#a855f7", "#22d3ee", "#f472b6", "#84cc16"] },
  party: { sky: "#f5d0fe", key: "#fbcfe8", rim: "#38bdf8", hemi: 0.55, keyI: 1, rimI: 0.45, spots: ["#f472b6", "#38bdf8"], spotI: 9, env: 0.4, beams: ["#f472b6", "#38bdf8", "#facc15"] },
};

/** A see-through cone of coloured light, hanging from its tip. */
function lightBeam(color: string, length: number, radius: number, keep: <T extends { dispose: () => void }>(item: T) => T) {
  const geo = keep(new THREE.ConeGeometry(radius, length, 24, 1, true));
  geo.translate(0, -length / 2, 0);
  const beam = new THREE.Mesh(
    geo,
    keep(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })),
  );
  const head = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.09, 0.12, 0.22, 12)), keep(new THREE.MeshStandardMaterial({ color: "#111", emissive: color, emissiveIntensity: 1.5 })));
  const pivot = new THREE.Group();
  pivot.add(beam, head);
  return pivot;
}

/** Truss with moving beams (show, club and party lighting). */
function beamRig(lw: number, ld: number, height: number, colors: string[], keep: <T extends { dispose: () => void }>(item: T) => T, animators: Array<(now: number) => void>) {
  const rig = new THREE.Group();
  const truss = new THREE.Mesh(keep(new THREE.BoxGeometry(lw * 0.95, 0.18, 0.18)), keep(new THREE.MeshStandardMaterial({ color: "#2b2b30", metalness: 0.8, roughness: 0.35 })));
  truss.position.set(0, height, ld * 0.2);
  rig.add(truss);
  const count = Math.max(4, Math.min(10, Math.round(lw / 2.2)));
  const pivots: THREE.Group[] = [];
  for (let i = 0; i < count; i++) {
    const pivot = lightBeam(colors[i % colors.length], height + 0.4, 0.7, keep);
    pivot.position.set(-lw * 0.45 + (i * lw * 0.9) / Math.max(1, count - 1), height - 0.12, ld * 0.2);
    rig.add(pivot);
    pivots.push(pivot);
  }
  animators.push((now) => {
    pivots.forEach((pivot, i) => {
      const t = now / 1400 + i * 0.9;
      pivot.rotation.z = Math.sin(t) * 0.45;
      pivot.rotation.x = 0.35 + Math.cos(t * 0.8) * 0.3;
    });
  });
  return rig;
}

/**
 * DJ booth: a raised stage with a glowing LED front, two decks and a mixer
 * with lit jog wheels, a laptop, speaker stacks, a video wall and moving beams.
 * The crowd's side is +z.
 */
function buildDj(lw: number, ld: number, text: string, keep: <T extends { dispose: () => void }>(item: T) => T, animators: Array<(now: number) => void>, colors: string[]) {
  const dj = new THREE.Group();
  const w = Math.max(2.4, lw);
  const d = Math.max(1.6, ld);
  const riser = 0.45;
  const black = keep(new THREE.MeshStandardMaterial({ color: "#0c0c10", roughness: 0.35, metalness: 0.3 }));
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(keep(geo), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    dj.add(mesh);
    return mesh;
  };
  // Raised platform with a glowing edge.
  add(new THREE.BoxGeometry(w, riser, d), black, 0, riser / 2, 0);
  const edge = keep(new THREE.MeshStandardMaterial({ color: colors[0], emissive: colors[0], emissiveIntensity: 2.2 }));
  add(new THREE.BoxGeometry(w, 0.03, 0.03), edge, 0, riser, d / 2);
  // Booth desk with an LED-dot front that cycles colours.
  const deskW = Math.min(w * 0.7, 2.6);
  const deskZ = d * 0.18;
  const ledCanvas = document.createElement("canvas");
  ledCanvas.width = 256;
  ledCanvas.height = 96;
  const led = keep(new THREE.CanvasTexture(ledCanvas));
  led.colorSpace = THREE.SRGBColorSpace;
  const drawLed = (phase: number) => {
    const ctx = ledCanvas.getContext("2d")!;
    ctx.fillStyle = "#050507";
    ctx.fillRect(0, 0, 256, 96);
    for (let y = 0; y < 12; y++)
      for (let x = 0; x < 32; x++) {
        const v = Math.sin(x * 0.35 + phase) + Math.cos(y * 0.6 - phase * 0.7);
        const c = new THREE.Color(colors[Math.abs(Math.floor(v * 2 + x / 8)) % colors.length]);
        ctx.fillStyle = c.getStyle();
        ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(v + phase));
        ctx.beginPath();
        ctx.arc(4 + x * 8, 4 + y * 8, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    ctx.globalAlpha = 1;
    led.needsUpdate = true;
  };
  drawLed(0);
  const deskFront = new THREE.MeshStandardMaterial({ color: "#ffffff", map: led, emissive: "#ffffff", emissiveMap: led, emissiveIntensity: 1.4 });
  keep(deskFront);
  add(new THREE.BoxGeometry(deskW, 1.0, 0.7), [black, black, black, black, deskFront, black] as unknown as THREE.Material, 0, riser + 0.5, deskZ);
  add(new THREE.BoxGeometry(deskW + 0.1, 0.05, 0.8), black, 0, riser + 1.02, deskZ);
  // Two decks and a mixer with glowing jog wheels.
  const deck = keep(new THREE.MeshStandardMaterial({ color: "#1d1d22", roughness: 0.4, metalness: 0.5 }));
  const jog = keep(new THREE.MeshStandardMaterial({ color: "#111", emissive: colors[1 % colors.length], emissiveIntensity: 1.6 }));
  const wheels: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    add(new RoundedBoxGeometry(0.36, 0.08, 0.45, 2, 0.02), deck, side * 0.45, riser + 1.09, deskZ);
    const ring = add(new THREE.TorusGeometry(0.12, 0.014, 8, 32), jog, side * 0.45, riser + 1.14, deskZ - 0.03);
    ring.rotation.x = -Math.PI / 2;
    wheels.push(add(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 24), deck, side * 0.45, riser + 1.14, deskZ - 0.03));
  }
  add(new RoundedBoxGeometry(0.34, 0.09, 0.42, 2, 0.02), deck, 0, riser + 1.09, deskZ);
  for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.02, 0.012, 0.09), jog, -0.1 + i * 0.065, riser + 1.14, deskZ + 0.08);
  // Laptop on a stand.
  add(new THREE.BoxGeometry(0.3, 0.02, 0.22), deck, 0, riser + 1.22, deskZ - 0.3);
  const screen = add(new THREE.PlaneGeometry(0.3, 0.2), keep(new THREE.MeshBasicMaterial({ color: "#8ec5ff" })), 0, riser + 1.33, deskZ - 0.42);
  screen.rotation.x = -0.2;
  screen.rotation.y = Math.PI;
  // Speaker stacks on both sides.
  const cone = keep(canvasTexture(64, 128, (ctx) => {
    ctx.fillStyle = "#141417";
    ctx.fillRect(0, 0, 64, 128);
    for (const [cy, r] of [[34, 24], [94, 24]] as const) {
      const g = ctx.createRadialGradient(32, cy, 2, 32, cy, r);
      g.addColorStop(0, "#3a3a40");
      g.addColorStop(0.7, "#0a0a0c");
      g.addColorStop(1, "#2a2a30");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(32, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }));
  const speakerFront = keep(new THREE.MeshStandardMaterial({ map: cone, roughness: 0.8 }));
  for (const side of [-1, 1]) {
    for (let level = 0; level < 2; level++) {
      add(new THREE.BoxGeometry(0.7, 1.1, 0.6), [black, black, black, black, speakerFront, black] as unknown as THREE.Material, side * (w / 2 - 0.4), riser + 0.55 + level * 1.12, d * 0.05);
    }
  }
  // Video wall behind the DJ.
  const wallCanvas = document.createElement("canvas");
  wallCanvas.width = 512;
  wallCanvas.height = 192;
  const wallTex = keep(new THREE.CanvasTexture(wallCanvas));
  wallTex.colorSpace = THREE.SRGBColorSpace;
  const drawWall = (phase: number) => {
    const ctx = wallCanvas.getContext("2d")!;
    const g = ctx.createLinearGradient(0, 0, 512, 192);
    g.addColorStop(0, colors[0]);
    g.addColorStop(0.5 + 0.4 * Math.sin(phase), colors[1 % colors.length]);
    g.addColorStop(1, colors[2 % colors.length]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 192);
    ctx.fillStyle = "rgba(0,0,0,.35)";
    for (let x = 0; x < 512; x += 8) ctx.fillRect(x, 0, 1, 192);
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 96px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text.toUpperCase().slice(0, 12), 256, 100);
    wallTex.needsUpdate = true;
  };
  drawWall(0);
  const wallW = Math.min(w * 0.9, 6);
  add(new THREE.PlaneGeometry(wallW, wallW * 0.375), keep(new THREE.MeshBasicMaterial({ map: wallTex, toneMapped: false })), 0, riser + 1.3 + wallW * 0.19, -d / 2 + 0.05);
  // Truss with moving beams over the crowd.
  const rigHeight = riser + 1.6 + wallW * 0.375;
  const rig = beamRig(w, d, rigHeight, colors, keep, animators);
  dj.add(rig);
  const glow = new THREE.PointLight(colors[0], 5, 8, 1.6);
  glow.position.set(0, riser + 2, d / 2 + 0.5);
  dj.add(glow);
  let last = 0;
  animators.push((now) => {
    for (const wheel of wheels) wheel.rotation.y = now / 400;
    glow.color.set(colors[Math.floor(now / 900) % colors.length]);
    if (now - last > 120) {
      last = now;
      drawLed(now / 500);
      drawWall(now / 1200);
    }
  });
  return dj;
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
  seatStyles = null,
  look: lookInput = null,
  locale,
  blockMode = false,
}: HallView3DProps) {
  const t = (text: string) => seatingText(text, locale);
  const mountRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<"overview" | "seat">("overview");
  const [spinning, setSpinning] = useState(false);
  const [seatCaption, setSeatCaption] = useState<string | null>(null);
  const selectedRef = useRef(new Set(selectedSeatIds));
  const blockRef = useRef(blockMode);
  blockRef.current = blockMode;
  const callbacks = useRef({ onPick, onHover });
  callbacks.current = { onPick, onHover };
  // Things the effects below share with the scene once it is built.
  const api = useRef<{
    paint: () => void;
    flyToSeat: (seatId: string) => string | null;
    overview: () => void;
    setSpin: (on: boolean) => void;
  } | null>(null);

  // A fresh copy of the same room (after a save or a refresh) must not rebuild it:
  // that would throw away the zoom and angle the person set. Compare by content.
  const roomKey = useMemo(() => JSON.stringify([sections, labels, tables]), [sections, labels, tables]);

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
    const mode = LIGHT_MODES[look.lights] ?? LIGHT_MODES.warm;
    const tint = mode;
    scene.add(new THREE.HemisphereLight(tint.sky, "#2a1d22", mode.hemi));
    const key = new THREE.DirectionalLight(tint.key, mode.keyI);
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
    const rim = new THREE.DirectionalLight(tint.rim, mode.rimI);
    // Things that move every frame (DJ lights, beams).
    const animators: Array<(now: number) => void> = [];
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
          keep(new THREE.MeshStandardMaterial({ map: keep(curtainTexture("#26242c")), roughness: 0.95 })),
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
        stageCenter = new THREE.Vector3(x, height + 0.3, z);
        // Two coloured spotlights washing the stage.
        for (const side of [-1, 1]) {
          const spot = new THREE.SpotLight(
            side < 0 ? mode.spots[0] : mode.spots[1],
            mode.spotI,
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
        // Show, club and party: light beams from a truss above the stage.
        if (mode.beams.length) {
          const truss = beamRig(lw, ld, height + curtainH + 0.2, mode.beams, keep, animators);
          group.add(truss);
        }
      } else if (kind === "dj") {
        group.add(buildDj(lw, ld, label.text || "DJ", keep, animators, mode.beams.length ? mode.beams : ["#a855f7", "#22d3ee", "#f472b6"]));
      } else if (kind === "bar") {
        group.add(buildBar(lw, ld, label.text || "BAR", keep));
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
    const settings: Array<{ x: number; z: number; y: number; yaw: number; size: number }> = [];
    // Shared table decor: built once, used on every table.
    const decor = {
      vase: keep(new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.42, 0), new THREE.Vector2(0.5, 0.12), new THREE.Vector2(0.46, 0.34), new THREE.Vector2(0.4, 0.38), new THREE.Vector2(0, 0.3)], 24)),
      blooms: keep(bloomsGeometry()),
      tea: keep(new THREE.CylinderGeometry(0.06, 0.055, 0.07, 14)),
      flame: keep(new THREE.SphereGeometry(0.022, 8, 6).scale(1, 1.8, 1).translate(0, 0.1, 0)),
      glass: keep(new THREE.MeshStandardMaterial({ color: "#dbeafe", roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.45 })),
      flowers: keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })),
      teaGlass: keep(new THREE.MeshStandardMaterial({ color: "#fff7e0", roughness: 0.1, transparent: true, opacity: 0.5, emissive: "#f59e0b", emissiveIntensity: 0.25 })),
      flameGlow: keep(new THREE.MeshBasicMaterial({ color: "#ffd27a", toneMapped: false })),
    };
    // Rows of seats without their own style follow the room look.
    const blockDefault: SeatStyle = look.chair === "banquet" ? "chair" : look.chair === "modern" ? "simple" : "theatre";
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
          skirt = new THREE.Mesh(keep(drapedCloth(r * 0.99, tableHeight)), skirtMaterial);
          top = new THREE.Mesh(keep(new THREE.CylinderGeometry(r, r, 0.05, 40)), clothMaterial.clone());
          keep(top.material as THREE.Material);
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
        // Centrepiece: flowers in a low glass vase with tea lights around it.
        if (!info.high) {
          const size = Math.min(bw, bd);
          const piece = new THREE.Group();
          piece.position.set(bcx, tableHeight + 0.05, bcz);
          // Sized like a real centrepiece next to a chair (about 50 cm wide).
          const scale = chairSize * 0.3;
          if (info.shape !== "booth" && size > 0.9) {
            const vase = new THREE.Mesh(decor.vase, decor.glass);
            vase.scale.setScalar(scale);
            const blooms = new THREE.Mesh(decor.blooms, decor.flowers);
            blooms.scale.set(scale, scale * 0.8, scale);
            blooms.position.y = scale * 0.5;
            blooms.castShadow = true;
            piece.add(vase, blooms);
          }
          const lights = info.shape === "booth" || size <= 0.9 ? [0] : [0, 1, 2];
          for (const i of lights) {
            const a = (i * Math.PI * 2) / 3 + 0.4;
            const d = lights.length > 1 ? scale * 1.35 : 0;
            const holder = new THREE.Mesh(decor.tea, decor.teaGlass);
            holder.scale.setScalar(chairSize * 0.6);
            holder.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
            const flame = new THREE.Mesh(decor.flame, decor.flameGlow);
            flame.scale.setScalar(chairSize * 0.6);
            flame.position.copy(holder.position);
            piece.add(holder, flame);
          }
          group.add(piece);
        }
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
          // A place setting on the table in front of this chair: plate, glass, cutlery, napkin.
          if (!info.high && info.shape !== "booth") {
            const dx = px - bcx;
            const dz = pz - bcz;
            const len = Math.hypot(dx, dz) || 1;
            const ux = dx / len;
            const uz = dz / len;
            const edge = info.shape === "round" ? Math.min(bw, bd) / 2 : Math.min(Math.abs(bw / 2 / (ux || 1e-6)), Math.abs(bd / 2 / (uz || 1e-6)));
            const plate = Math.min(chairSize * 0.27, edge * 0.3);
            const at = rotateLocal(bcx + ux * (edge - plate * 1.35), bcz + uz * (edge - plate * 1.35), rotation);
            settings.push({ x: cx + at.x, z: cz + at.z, y: tableHeight + 0.05, yaw, size: plate });
          }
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
            kind: info.high ? "stool" : info.shape === "booth" ? "booth" : (seatStyles?.[section.name] ?? "chair"),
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
          topColor: "#" + (clothMaterial.color as THREE.Color).getHexString(),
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
          // cm in a real hall, where a seat is about 50 cm wide: scaled to the size these seats are drawn.
          step ? (Math.min(6000, step.heights?.[rowIndex] ?? step.base + step.rise * rowIndex) / 100) * (chairSize / 0.5) : 0;
        if (step) {
          const stepMaterial = keep(new THREE.MeshStandardMaterial({ map: keep(carpetTexture([4, 1], look.floor === "carpet" ? new THREE.Color(look.floorColor).multiplyScalar(1.3).getStyle() : "#5a4f5e")), roughness: 0.95 }));
          // Warm LED strip along each step edge, like real raked seating.
          const edgeMaterial = keep(new THREE.MeshBasicMaterial({ color: '#ffd9a0', toneMapped: false }));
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
            const nosing = new THREE.Mesh(keep(new THREE.BoxGeometry(width, 0.018, 0.02)), edgeMaterial);
            nosing.position.set(midX, height - 0.03, riser.position.z - depth / 2 - 0.006);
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
            kind: seatStyles?.[section.name] ?? blockDefault,
          });
        }
      }
    }

    const fabric = (color: string) => (look.chairColor === "price" ? color : look.chairColor);
    // All chairs in one instanced mesh, so big halls stay smooth.
    const chairGeo = keep(theatreFabricGeometry());
    // Woven upholstery: a fine bump texture so seats read as fabric, not plastic.
    const weave = keep(
      canvasTexture(64, 64, (ctx) => {
        ctx.fillStyle = "#808080";
        ctx.fillRect(0, 0, 64, 64);
        for (let y = 0; y < 64; y += 2)
          for (let x = 0; x < 64; x += 2) {
            const v = 110 + Math.floor(Math.random() * 40) + ((x + y) % 4 === 0 ? 20 : 0);
            ctx.fillStyle = `rgb(${v},${v},${v})`;
            ctx.fillRect(x, y, 2, 2);
          }
      }, [6, 6]),
    );
    // Velvet: a soft sheen on the edges, like real theatre fabric.
    const chairMaterial = keep(light ? new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, bumpMap: weave, bumpScale: 0.5 }) : new THREE.MeshPhysicalMaterial({ roughness: 0.88, metalness: 0, bumpMap: weave, bumpScale: 0.5, sheen: 1, sheenRoughness: 0.42, sheenColor: new THREE.Color("#8a8a8a") }));
    // Simple plastic seats (their own meshes, same index as the chairs).
    const simpleMesh = new THREE.InstancedMesh(keep(chairFabricGeometry("modern")), keep(new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0 })), Math.max(1, chairs.length));
    const simpleFrame = new THREE.InstancedMesh(keep(chairFrameGeometry("modern")), keep(new THREE.MeshStandardMaterial({ color: "#9ca3af", roughness: 0.3, metalness: 0.85 })), Math.max(1, chairs.length));
    const frameMesh = new THREE.InstancedMesh(
      keep(theatreFrameGeometry()),
      keep(new THREE.MeshStandardMaterial({ color: "#24222a", roughness: 0.55, metalness: 0.25 })),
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
    for (const mesh of [stoolSeatMesh, stoolFrameMesh, simpleMesh, simpleFrame]) {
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
      const stool = chair.kind === "stool";
      const simple = chair.kind === "simple";
      chairMesh.setMatrixAt(index, stool || simple ? hidden : dummy.matrix);
      frameMesh.setMatrixAt(index, stool || simple ? hidden : dummy.matrix);
      stoolSeatMesh.setMatrixAt(index, stool ? dummy.matrix : hidden);
      stoolFrameMesh.setMatrixAt(index, stool ? dummy.matrix : hidden);
      simpleMesh.setMatrixAt(index, simple ? dummy.matrix : hidden);
      simpleFrame.setMatrixAt(index, simple ? dummy.matrix : hidden);
      simpleMesh.setColorAt(index, new THREE.Color(fabric(chair.color)));
      chairMesh.setColorAt(index, new THREE.Color(fabric(chair.color)));
      stoolSeatMesh.setColorAt(index, new THREE.Color(fabric(chair.color)));
    });
    for (const mesh of [chairMesh, frameMesh, stoolSeatMesh, stoolFrameMesh, simpleMesh, simpleFrame]) mesh.instanceMatrix.needsUpdate = true;
    scene.add(chairMesh, frameMesh, stoolSeatMesh, stoolFrameMesh, simpleMesh, simpleFrame);
    // Place settings, all in a few instanced meshes.
    if (settings.length) {
      const n = settings.length;
      const plates = new THREE.InstancedMesh(keep(plateGeometry()), keep(new THREE.MeshStandardMaterial({ color: "#fbfbf8", roughness: 0.18, metalness: 0 })), n);
      const glasses = new THREE.InstancedMesh(keep(glassGeometry()), decor.glass, n);
      const cutlery = new THREE.InstancedMesh(keep(cutleryGeometry()), keep(new THREE.MeshStandardMaterial({ color: "#d4d4d8", roughness: 0.2, metalness: 0.95 })), n);
      const napkins = new THREE.InstancedMesh(keep(napkinGeometry()), keep(new THREE.MeshStandardMaterial({ color: new THREE.Color(look.clothColor).lerp(new THREE.Color(look.curtainColor), 0.55), roughness: 0.85 })), n);
      settings.forEach((item, i) => {
        dummy.rotation.set(0, item.yaw, 0);
        dummy.position.set(item.x, item.y, item.z);
        dummy.scale.set(item.size, item.size, item.size);
        dummy.updateMatrix();
        plates.setMatrixAt(i, dummy.matrix);
        cutlery.setMatrixAt(i, dummy.matrix);
        dummy.position.y = item.y + item.size * 0.06;
        dummy.scale.setScalar(item.size * 0.55);
        dummy.updateMatrix();
        napkins.setMatrixAt(i, dummy.matrix);
        // Glass: front right of the plate, towards the middle of the table.
        const lx = item.size * 1.0;
        const lz = -item.size * 1.15;
        dummy.position.set(item.x + lx * Math.cos(item.yaw) + lz * Math.sin(item.yaw), item.y, item.z - lx * Math.sin(item.yaw) + lz * Math.cos(item.yaw));
        dummy.scale.setScalar(item.size * 0.62);
        dummy.updateMatrix();
        glasses.setMatrixAt(i, dummy.matrix);
      });
      for (const mesh of [plates, cutlery, napkins]) {
        mesh.receiveShadow = true;
        mesh.castShadow = true;
      }
      scene.add(plates, glasses, cutlery, napkins);
    }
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
      const block = blockRef.current;
      // Customers: anything not for sale is red. Organizers: closed (picked) is red, sold is grey.
      const offColor = block ? SOLD_GREY : CLOSED_RED;
      let haloCount = 0;
      chairs.forEach((chair, index) => {
        const isHover =
          hovered &&
          !chair.off &&
          (hovered.seatId === chair.seatId || (chair.whole && hovered.sectionId === chair.sectionId));
        if (chair.off) tmpColor.set(offColor);
        else if (picked.has(chair.seatId)) tmpColor.set(block ? CLOSED_RED : "#ffffff");
        else if (isHover) tmpColor.set(fabric(chair.color)).lerp(new THREE.Color("#ffffff"), 0.45);
        else tmpColor.set(fabric(chair.color));
        chairMesh.setColorAt(index, tmpColor);
        stoolSeatMesh.setColorAt(index, tmpColor);
        simpleMesh.setColorAt(index, tmpColor);
        // Real chairs keep their leather and wood; the price colour tints them.
        realColor.copy(white).lerp(tmpColor, 0.7);
        for (const mesh of realMeshes) mesh.setColorAt(index, realColor);
        if (picked.has(chair.seatId) && !block) {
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
      if (simpleMesh.instanceColor) simpleMesh.instanceColor.needsUpdate = true;
      for (const mesh of realMeshes) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      for (const table of tableRecords) {
        const material = table.skirt.material as THREE.MeshStandardMaterial;
        const all = table.seatIds.length > 0 && table.seatIds.every((id) => picked.has(id));
        const isHover = hovered?.sectionId === table.sectionId && table.whole && !table.off;
        const closed = block && all && !table.off;
        const red = closed || (!block && table.off);
        material.color.set(red ? CLOSED_RED : table.off ? offColor : skirtColor(table.color));
        if (isHover) material.color.lerp(new THREE.Color("#ffffff"), 0.3);
        const glow = !block && all && table.whole;
        material.emissive.set(glow ? "#0891b2" : red ? "#7f1d1d" : "#000000");
        material.emissiveIntensity = glow ? 0.9 : red ? 0.35 : 0;
        (table.top.material as THREE.MeshStandardMaterial).color.set(red ? "#ef4444" : table.off ? "#94a3b8" : table.topColor);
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
      // Real eye height when seated: a little above the chair back, so the rows in front show.
      const eye = new THREE.Vector3(chair.x, chair.y + chairTop + chair.scale * 0.35, chair.z);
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
      const comma = locale === "ar" ? "،" : ",";
      const where = tables[chair.sectionName]
        ? chair.whole
          ? seatingName(chair.sectionName, locale)
          : `${seatingName(chair.sectionName, locale)} · ${t("Seat")} ${chair.seatLabel}`
        : `${seatingName(chair.sectionName, locale)} · ${t("Row")} ${chair.rowLabel}${comma} ${t("Seat")} ${chair.seatLabel}`;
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
      callbacks.current.onPick?.(hit.sectionId, hit.seatId, { x: event.clientX, y: event.clientY });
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
        callbacks.current.onHover?.(next?.sectionId ?? null, next?.seatId ?? null, { x: event.clientX, y: event.clientY });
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
        scene.environmentIntensity = mode.env;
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
        // Satin lacquer: a soft sheen, not mirror-like glare.
        floorMaterial.roughness = 0.62;
        floorMaterial.color.set(look.floorColor).lerp(white, 0.8);
        floorMaterial.envMapIntensity = 0.12;
        floorMaterial.needsUpdate = true;
      }
      const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
      // Seat style -> real model: dining chair, VIP armchair, bar stool.
      for (const [kind, model] of [["chair", "chair"], ["vip", "theatre"], ["stool", "stool"]] as const) {
        const piece = pieces[model];
        const fit = REAL[model];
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
      for (const animate of animators) animate(now);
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
  }, [roomKey, backgroundUrl, compact, locale, JSON.stringify(rises ?? {}), JSON.stringify(seatStyles ?? {}), JSON.stringify(lookInput ?? {})]);

  useEffect(() => {
    selectedRef.current = new Set(selectedSeatIds);
    api.current?.paint();
  }, [selectedSeatIds]);

  const lastPicked = selectedSeatIds[selectedSeatIds.length - 1] ?? null;

  if (failed) {
    return (
      <div className="grid h-full place-items-center bg-slate-900 p-6 text-center text-sm font-bold text-slate-300">
        {t("3D view is not supported on this device. Use the map view instead.")}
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
            <MapIcon className="h-3.5 w-3.5" /> {t("Back to the whole room")}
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
              title={t(lastPicked ? "See the view from your seat" : "Pick a seat or table first")}
            >
              <Eye className="h-3.5 w-3.5" /> {t(lastPicked ? "View from my seat" : "Pick a seat to see its view")}
            </button>
            <button
              type="button"
              onClick={() => {
                setSpinning(false);
                api.current?.setSpin(false);
                api.current?.overview();
              }}
              className={`${pill} pointer-events-auto bg-white/15 text-white hover:bg-white/25`}
              title={t("Show the whole room again")}
            >
              <MapIcon className="h-3.5 w-3.5" /> {t("Whole room")}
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
              <RotateCw className="h-3.5 w-3.5" /> {t(spinning ? "Stop tour" : "Tour")}
            </button>
          </>
        )}
      </div>
      {mode === "seat" && seatCaption ? (
        <div className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full bg-black/60 px-4 py-2 text-xs font-black text-white backdrop-blur">
          {t("Your view from")} {seatCaption} · {t("drag to look around")}
        </div>
      ) : null}
      {mode === "overview" && !compact ? (
        <div className="pointer-events-none absolute bottom-14 left-3 z-10 hidden rounded-xl bg-black/45 px-3 py-2 text-[10px] font-bold leading-4 text-white/80 backdrop-blur sm:block">
          {t("Drag to turn · scroll or pinch to zoom · right-drag to move")}
        </div>
      ) : null}
    </div>
  );
}
