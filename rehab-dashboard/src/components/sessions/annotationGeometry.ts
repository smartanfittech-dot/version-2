/**
 * Annotation geometry — drawing, hit-testing and handle maths for the marks a
 * physio puts on a captured frame.
 *
 * One module for all of it, so the canvas the physio draws on and the image
 * the patient receives are drawn by the same code and cannot drift apart.
 *
 * Coordinates are stored normalised to the canvas (0-1 on each axis); a circle's
 * radius is normalised to the canvas's shorter side. Everything here works in
 * canvas pixels (`w` × `h`), which is what the pointer reports and what makes a
 * grab area the same size across and down. Line width and font size are canvas
 * pixels too; `scale` enlarges them when the frame is exported at a higher
 * resolution than it was drawn at.
 */

import type { AnnotationDraft, Point } from '@/types/annotations';

export const DEFAULT_LINE_WIDTH = 3;
export const DEFAULT_FONT_SIZE = 22;
export const MIN_FONT_SIZE = 10;
export const MAX_FONT_SIZE = 96;

export type HandleId = 'start' | 'end' | 'control' | 'n' | 'e' | 's' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

export interface Handle {
  id: HandleId;
  x: number;
  y: number;
  /** Drawn in the accent colour: the bend of a curved arrow. */
  accent?: boolean;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Px = [number, number];

/** Dark ink for label text: every palette colour is light enough to carry it. */
export const LABEL_INK = '#0f172a';

/**
 * The dashboard's own typeface. next/font gives Inter a generated family name,
 * published as --font-inter on <html>; a canvas cannot read CSS variables, so
 * the name is looked up once in the browser.
 */
let family: string | null = null;
function fontFamily(): string {
  if (family) return family;
  const fallback = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
  if (typeof document === 'undefined') return fallback;
  const inter = getComputedStyle(document.documentElement).getPropertyValue('--font-inter').trim();
  family = inter ? `${inter}, ${fallback}` : fallback;
  return family;
}

export const fontOf = (size: number) => `600 ${size}px ${fontFamily()}`;

/** How much of a text label's colour shows: the frame stays visible through it. */
export const LABEL_FILL_ALPHA = 0.35;

/** `#RRGGBB` at the given opacity, as rgba(). */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  if (Number.isNaN(n)) return hex;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** A text label's padding around its words, in proportion to its size. */
const labelPad = (size: number) => ({ x: Math.round(size * 0.42), y: Math.round(size * 0.24) });

const px = (p: Point, w: number, h: number): Px => [p.x * w, p.y * h];

function distToSegment(x: number, y: number, [ax, ay]: Px, [bx, by]: Px): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len)) : 0;
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}

function distToPolyline(x: number, y: number, pts: Px[]): number {
  if (pts.length === 1) return Math.hypot(x - pts[0][0], y - pts[0][1]);
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) best = Math.min(best, distToSegment(x, y, pts[i - 1], pts[i]));
  return best;
}

/** The arrow's line as points: a curve is sampled finely enough to hit-test. */
function arrowLine(ann: AnnotationDraft, w: number, h: number): Px[] {
  const a = px(ann.start!, w, h);
  const b = px(ann.end!, w, h);
  if (ann.arrowStyle === 'curved' && ann.controlPoint) {
    const c = px(ann.controlPoint, w, h);
    const out: Px[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const u = 1 - t;
      out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
    }
    return out;
  }
  if (ann.arrowStyle === 'elbow') {
    const mid = (a[0] + b[0]) / 2;
    return [a, [mid, a[1]], [mid, b[1]], b];
  }
  return [a, b];
}

/** A text label's box, padding included: its position is the top-left corner. */
function textBox(ann: AnnotationDraft, w: number, h: number, ctx: CanvasRenderingContext2D, scale = 1): Box {
  const size = (ann.fontSize ?? DEFAULT_FONT_SIZE) * scale;
  ctx.save();
  ctx.font = fontOf(size);
  const width = ctx.measureText(ann.text ?? '').width;
  ctx.restore();
  const pad = labelPad(size);
  const [x, y] = px(ann.position!, w, h);
  return { x, y, w: Math.max(width, size * 0.5) + pad.x * 2, h: size * 1.25 + pad.y * 2 };
}

/** The mark's extent in canvas pixels, or null for a mark with nothing to show. */
export function boundsOf(ann: AnnotationDraft, w: number, h: number, ctx: CanvasRenderingContext2D): Box | null {
  const fromPoints = (pts: Px[]): Box | null => {
    if (!pts.length) return null;
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  };
  switch (ann.type) {
    case 'pen':
      return fromPoints((ann.paths ?? []).flat().map((p) => px(p, w, h)));
    case 'arrow':
      return ann.start && ann.end ? fromPoints(arrowLine(ann, w, h)) : null;
    case 'circle': {
      if (!ann.center || !ann.radius) return null;
      const [cx, cy] = px(ann.center, w, h);
      const r = ann.radius * Math.min(w, h);
      return { x: cx - r, y: cy - r, w: r * 2, h: r * 2 };
    }
    case 'rectangle':
      return ann.position && ann.width && ann.height
        ? { x: ann.position.x * w, y: ann.position.y * h, w: ann.width * w, h: ann.height * h }
        : null;
    case 'text':
      return ann.position && ann.text ? textBox(ann, w, h, ctx) : null;
    default:
      return null;
  }
}

/* ------------------------------------------------------------------ draw */

function arrowHead(ctx: CanvasRenderingContext2D, [x, y]: Px, angle: number, size: number) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - size * Math.cos(angle - Math.PI / 7), y - size * Math.sin(angle - Math.PI / 7));
  ctx.lineTo(x - size * Math.cos(angle + Math.PI / 7), y - size * Math.sin(angle + Math.PI / 7));
  ctx.closePath();
  ctx.fill();
}

/** Draws one mark. `scale` enlarges widths and text for a higher-resolution export. */
export function drawAnnotation(ctx: CanvasRenderingContext2D, ann: AnnotationDraft, w: number, h: number, scale = 1) {
  const lw = (ann.lineWidth ?? DEFAULT_LINE_WIDTH) * scale;
  ctx.save();
  ctx.strokeStyle = ann.color;
  ctx.fillStyle = ann.color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (ann.type) {
    case 'pen':
      for (const path of ann.paths ?? []) {
        if (path.length < 2) continue;
        ctx.beginPath();
        path.forEach((p, i) => (i ? ctx.lineTo(p.x * w, p.y * h) : ctx.moveTo(p.x * w, p.y * h)));
        ctx.stroke();
      }
      break;

    case 'arrow': {
      if (!ann.start || !ann.end) break;
      const line = arrowLine(ann, w, h);
      ctx.beginPath();
      line.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      const heads = ann.arrowHeadType ?? 'end';
      const size = Math.max(12 * scale, lw * 4);
      const n = line.length;
      if (heads === 'end' || heads === 'both') {
        const [a, b] = [line[n - 2], line[n - 1]];
        arrowHead(ctx, b, Math.atan2(b[1] - a[1], b[0] - a[0]), size);
      }
      if (heads === 'start' || heads === 'both') {
        const [a, b] = [line[1], line[0]];
        arrowHead(ctx, b, Math.atan2(b[1] - a[1], b[0] - a[0]), size);
      }
      break;
    }

    case 'circle':
      if (!ann.center || !ann.radius) break;
      ctx.beginPath();
      ctx.arc(ann.center.x * w, ann.center.y * h, ann.radius * Math.min(w, h), 0, Math.PI * 2);
      ctx.stroke();
      break;

    case 'rectangle':
      if (!ann.position || !ann.width || !ann.height) break;
      ctx.strokeRect(ann.position.x * w, ann.position.y * h, ann.width * w, ann.height * h);
      break;

    case 'text': {
      // Just the words, in the mark's colour, on a transparent background: the
      // frame shows through all round them. The box (padding included) is still
      // the label's size for selecting and dragging; it is simply not painted.
      if (!ann.position || !ann.text) break;
      const size = (ann.fontSize ?? DEFAULT_FONT_SIZE) * scale;
      const box = textBox(ann, w, h, ctx, scale);
      const pad = labelPad(size);
      ctx.font = fontOf(size);
      ctx.fillStyle = ann.color;
      ctx.textBaseline = 'middle';
      ctx.fillText(ann.text, box.x + pad.x, box.y + box.h / 2);
      break;
    }
  }
  ctx.restore();
}

/* --------------------------------------------------------------- handles */

const ACCENT = '#0ea5e9';
const BEND = '#f59e0b';

function boxHandles(b: Box): Handle[] {
  return [
    { id: 'nw', x: b.x, y: b.y },
    { id: 'ne', x: b.x + b.w, y: b.y },
    { id: 'sw', x: b.x, y: b.y + b.h },
    { id: 'se', x: b.x + b.w, y: b.y + b.h },
  ];
}

/** Where the selected mark can be grabbed to reshape it. */
export function handlesOf(ann: AnnotationDraft, w: number, h: number, ctx: CanvasRenderingContext2D): Handle[] {
  switch (ann.type) {
    case 'arrow': {
      if (!ann.start || !ann.end) return [];
      const [sx, sy] = px(ann.start, w, h);
      const [ex, ey] = px(ann.end, w, h);
      const out: Handle[] = [
        { id: 'start', x: sx, y: sy },
        { id: 'end', x: ex, y: ey },
      ];
      if (ann.arrowStyle === 'curved' && ann.controlPoint) {
        const [cx, cy] = px(ann.controlPoint, w, h);
        out.push({ id: 'control', x: cx, y: cy, accent: true });
      }
      return out;
    }
    case 'circle': {
      if (!ann.center || !ann.radius) return [];
      const [cx, cy] = px(ann.center, w, h);
      const r = ann.radius * Math.min(w, h);
      return [
        { id: 'n', x: cx, y: cy - r },
        { id: 'e', x: cx + r, y: cy },
        { id: 's', x: cx, y: cy + r },
        { id: 'w', x: cx - r, y: cy },
      ];
    }
    case 'rectangle':
    case 'pen': {
      const b = boundsOf(ann, w, h, ctx);
      return b ? boxHandles(b) : [];
    }
    case 'text': {
      // One handle: drag the corner out to enlarge the text.
      const b = boundsOf(ann, w, h, ctx);
      return b ? [{ id: 'se', x: b.x + b.w + 4, y: b.y + b.h + 2 }] : [];
    }
    default:
      return [];
  }
}

/** The selection: a dashed outline and the handles. */
export function drawSelection(ctx: CanvasRenderingContext2D, ann: AnnotationDraft, w: number, h: number) {
  const b = boundsOf(ann, w, h, ctx);
  ctx.save();
  if (b && ann.type !== 'arrow') {
    const pad = ann.type === 'text' ? 4 : 6;
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1;
    ctx.strokeRect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2);
    ctx.setLineDash([]);
  }
  if (ann.type === 'arrow' && ann.arrowStyle === 'curved' && ann.controlPoint && ann.start && ann.end) {
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = BEND;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(...px(ann.start, w, h));
    ctx.lineTo(...px(ann.controlPoint, w, h));
    ctx.lineTo(...px(ann.end, w, h));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const hd of handlesOf(ann, w, h, ctx)) {
    ctx.beginPath();
    ctx.arc(hd.x, hd.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = hd.accent ? BEND : ACCENT;
    ctx.stroke();
  }
  ctx.restore();
}

/* --------------------------------------------------------------- hit-test */

/** The handle under the pointer, if any. */
export function hitHandle(
  ann: AnnotationDraft,
  x: number,
  y: number,
  w: number,
  h: number,
  ctx: CanvasRenderingContext2D,
  radius: number
): HandleId | null {
  const hit = handlesOf(ann, w, h, ctx).find((hd) => Math.hypot(hd.x - x, hd.y - y) <= radius);
  return hit ? hit.id : null;
}

/**
 * Whether the pointer is on the mark. Lines count within `tol` pixels of the
 * stroke. With `interior`, a circle or rectangle also counts anywhere inside,
 * so it is easy to pick up; without it only its outline does, which leaves the
 * inside free to draw in.
 */
export function hitBody(
  ann: AnnotationDraft,
  x: number,
  y: number,
  w: number,
  h: number,
  ctx: CanvasRenderingContext2D,
  tol: number,
  interior = true
): boolean {
  const reach = tol + (ann.lineWidth ?? DEFAULT_LINE_WIDTH) / 2;
  switch (ann.type) {
    case 'pen':
      return (ann.paths ?? []).some((path) => distToPolyline(x, y, path.map((p) => px(p, w, h))) <= reach);
    case 'arrow':
      return !!ann.start && !!ann.end && distToPolyline(x, y, arrowLine(ann, w, h)) <= reach;
    case 'circle': {
      if (!ann.center || !ann.radius) return false;
      const [cx, cy] = px(ann.center, w, h);
      const d = Math.hypot(x - cx, y - cy);
      const r = ann.radius * Math.min(w, h);
      return interior ? d <= r + reach : Math.abs(d - r) <= reach;
    }
    case 'rectangle':
    case 'text': {
      const b = boundsOf(ann, w, h, ctx);
      if (!b) return false;
      const inBox = x >= b.x - reach && x <= b.x + b.w + reach && y >= b.y - reach && y <= b.y + b.h + reach;
      if (interior || ann.type === 'text' || !inBox) return inBox;
      const inner = x > b.x + reach && x < b.x + b.w - reach && y > b.y + reach && y < b.y + b.h - reach;
      return !inner;
    }
    default:
      return false;
  }
}

/** The topmost mark under the pointer: later marks are drawn over earlier ones. */
export function hitTopmost(
  anns: AnnotationDraft[],
  x: number,
  y: number,
  w: number,
  h: number,
  ctx: CanvasRenderingContext2D,
  tol: number
): AnnotationDraft | null {
  for (let i = anns.length - 1; i >= 0; i--) if (hitBody(anns[i], x, y, w, h, ctx, tol)) return anns[i];
  return null;
}

/* ------------------------------------------------------------------ edit */

const shift = (p: Point | undefined, dx: number, dy: number) => (p ? { x: p.x + dx, y: p.y + dy } : p);

/** The mark moved by a normalised offset. */
export function translate(ann: AnnotationDraft, dx: number, dy: number): AnnotationDraft {
  return {
    ...ann,
    start: shift(ann.start, dx, dy),
    end: shift(ann.end, dx, dy),
    controlPoint: shift(ann.controlPoint, dx, dy),
    center: shift(ann.center, dx, dy),
    position: shift(ann.position, dx, dy),
    paths: ann.paths?.map((path) => path.map((p) => ({ x: p.x + dx, y: p.y + dy }))),
  };
}

/**
 * The mark reshaped by dragging `handle` to the pointer (canvas pixels).
 * Always worked out from `orig`, the mark as it was when the drag began, so
 * scaling never compounds rounding frame after frame.
 */
export function dragHandle(
  orig: AnnotationDraft,
  handle: HandleId,
  x: number,
  y: number,
  w: number,
  h: number,
  ctx: CanvasRenderingContext2D
): AnnotationDraft {
  const at = { x: x / w, y: y / h };
  switch (orig.type) {
    case 'arrow':
      if (handle === 'start') return { ...orig, start: at };
      if (handle === 'end') return { ...orig, end: at };
      if (handle === 'control') return { ...orig, controlPoint: at };
      return orig;

    case 'circle': {
      const [cx, cy] = px(orig.center!, w, h);
      return { ...orig, radius: Math.max(4, Math.hypot(x - cx, y - cy)) / Math.min(w, h) };
    }

    case 'rectangle':
    case 'pen': {
      const b = boundsOf(orig, w, h, ctx);
      if (!b) return orig;
      // The corner opposite the one being dragged stays put.
      const fx = handle === 'nw' || handle === 'sw' ? b.x + b.w : b.x;
      const fy = handle === 'nw' || handle === 'ne' ? b.y + b.h : b.y;
      if (orig.type === 'rectangle') {
        const x0 = Math.min(fx, x);
        const y0 = Math.min(fy, y);
        return {
          ...orig,
          position: { x: x0 / w, y: y0 / h },
          width: Math.max(4, Math.abs(x - fx)) / w,
          height: Math.max(4, Math.abs(y - fy)) / h,
        };
      }
      const ox = handle === 'nw' || handle === 'sw' ? b.x : b.x + b.w;
      const oy = handle === 'nw' || handle === 'ne' ? b.y : b.y + b.h;
      const sx = b.w > 1 ? (x - fx) / (ox - fx) : 1;
      const sy = b.h > 1 ? (y - fy) / (oy - fy) : 1;
      return {
        ...orig,
        paths: orig.paths?.map((path) =>
          path.map((p) => ({ x: (fx + (p.x * w - fx) * sx) / w, y: (fy + (p.y * h - fy) * sy) / h }))
        ),
      };
    }

    case 'text': {
      const b = boundsOf(orig, w, h, ctx);
      if (!b) return orig;
      const ratio = Math.max((x - b.x) / Math.max(1, b.w), (y - b.y) / Math.max(1, b.h));
      const size = Math.round((orig.fontSize ?? DEFAULT_FONT_SIZE) * ratio);
      return { ...orig, fontSize: Math.max(MIN_FONT_SIZE, Math.min(MAX_FONT_SIZE, size)) };
    }

    default:
      return orig;
  }
}

/** Cursor for a handle, so the physio can see what dragging it will do. */
export function handleCursor(handle: HandleId): string {
  switch (handle) {
    case 'nw':
    case 'se':
      return 'nwse-resize';
    case 'ne':
    case 'sw':
      return 'nesw-resize';
    case 'n':
    case 's':
      return 'ns-resize';
    case 'e':
    case 'w':
      return 'ew-resize';
    default:
      return 'grab';
  }
}
