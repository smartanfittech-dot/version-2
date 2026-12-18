/**
 * Annotation canvas — where the physio marks up a captured frame.
 *
 * Pointer events with capture, so a drag that strays off the canvas keeps
 * going. While a gesture is under way the marks live in a ref and are redrawn
 * on the next animation frame; the parent only hears about the finished edit.
 * That keeps dragging smooth: the replay modal is large, and re-rendering it on
 * every pointer move is what made the old overlay stutter.
 *
 * How it behaves:
 *  - Draw tools draw; a new shape (not a pen stroke) is selected straight away
 *    so it can be adjusted without switching tools.
 *  - A selected mark can be moved by dragging its outline and reshaped by its
 *    handles under any tool; with the Select tool anywhere inside it grabs it,
 *    and a mark can be picked up and dragged in one movement.
 *  - Text is typed in place; double-click a text mark (or click it with the
 *    Text tool) to edit it.
 *  - The eraser removes whatever it passes over.
 */

'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AnnotationColor, AnnotationDraft, AnnotationType, ArrowHeadType, ArrowStyle, Point } from '@/types/annotations';
import {
  dragHandle,
  drawAnnotation,
  drawSelection,
  fontOf,
  handleCursor,
  hitBody,
  hitHandle,
  hitTopmost,
  translate,
  type HandleId,
} from './annotationGeometry';

export type AnnotationTool = 'cursor' | AnnotationType;

export interface AnnotationStyle {
  color: AnnotationColor;
  lineWidth: number;
  fontSize: number;
  arrowStyle: ArrowStyle;
  arrowHeadType: ArrowHeadType;
}

type Gesture =
  | { kind: 'move'; id: string; orig: AnnotationDraft; from: Point; moved: boolean }
  | { kind: 'handle'; id: string; orig: AnnotationDraft; handle: HandleId }
  | { kind: 'draw'; draft: AnnotationDraft; from: Point }
  | { kind: 'erase'; removed: Set<string> };

interface TextEdit {
  /** The text mark being edited; null for a new one. */
  id: string | null;
  at: Point;
  /** Where the input sits, in canvas pixels, fixed when editing starts. */
  left: number;
  top: number;
  value: string;
}

const newId = () => `ann-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/** Pixels the pointer may be off a line or a handle and still catch it. */
function reachOf(e: React.PointerEvent) {
  return e.pointerType === 'touch' ? { tol: 14, handle: 18 } : { tol: 7, handle: 11 };
}

export default function AnnotationCanvas({
  annotations,
  onChange,
  selectedId,
  onSelect,
  tool,
  style,
  frame,
  fps,
}: {
  annotations: AnnotationDraft[];
  /** A finished edit: the whole new list. */
  onChange: (next: AnnotationDraft[]) => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  tool: AnnotationTool;
  /** Applied to new marks. */
  style: AnnotationStyle;
  frame: number;
  fps: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = useRef({ w: 0, h: 0, dpr: 1 });
  /** The marks mid-gesture; null when the props are current. */
  const live = useRef<AnnotationDraft[] | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const hover = useRef<{ x: number; y: number } | null>(null);
  const raf = useRef(0);
  const [edit, setEditState] = useState<TextEdit | null>(null);
  /** The edit in progress, read by the commit so a blur after Enter cannot commit it twice. */
  const editRef = useRef<TextEdit | null>(null);
  const setEdit = (next: TextEdit | null) => {
    editRef.current = next;
    setEditState(next);
  };

  // The latest props, for the redraw scheduled outside React's render.
  const props = useRef({ annotations, selectedId, tool, editId: edit?.id ?? null });
  useLayoutEffect(() => {
    props.current = { annotations, selectedId, tool, editId: edit?.id ?? null };
  });

  const redraw = useCallback(() => {
    raf.current = 0;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const { w, h, dpr } = size.current;
    const { annotations: committed, selectedId: sel, tool: t, editId } = props.current;
    const list = live.current ?? committed;
    const g = gesture.current;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    for (const ann of list) if (ann.id !== editId) drawAnnotation(ctx, ann, w, h);
    if (g?.kind === 'draw') drawAnnotation(ctx, g.draft, w, h);

    const selected = sel && sel !== editId ? list.find((a) => a.id === sel) : null;
    if (selected && g?.kind !== 'draw') drawSelection(ctx, selected, w, h);

    if (t === 'eraser' && hover.current) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(hover.current.x, hover.current.y, 10, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(239,68,68,0.15)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(239,68,68,0.8)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }, []);

  const scheduleRedraw = useCallback(() => {
    if (!raf.current) raf.current = requestAnimationFrame(redraw);
  }, [redraw]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  // Sized to its box in device pixels, so lines stay crisp on a retina screen.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const fit = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      size.current = { w: rect.width, h: rect.height, dpr };
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      redraw();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [redraw]);

  useEffect(scheduleRedraw, [annotations, selectedId, tool, edit, scheduleRedraw]);

  // Labels drawn before the typeface arrives would stay in the fallback font.
  useEffect(() => {
    document.fonts?.ready.then(scheduleRedraw);
  }, [scheduleRedraw]);

  const ctx2d = () => canvasRef.current!.getContext('2d')!;
  const local = (e: React.PointerEvent | React.MouseEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  const stamp = () => ({ id: newId(), timestamp_ms: (frame / fps) * 1000, frame, color: style.color });

  const openText = (at: Point, existing?: AnnotationDraft) => {
    const pos = existing?.position ?? at;
    onSelect(existing?.id ?? null);
    setEdit({
      id: existing?.id ?? null,
      at: pos,
      left: pos.x * size.current.w,
      top: pos.y * size.current.h,
      value: existing?.text ?? '',
    });
  };

  const commitText = () => {
    const edit = editRef.current;
    if (!edit) return;
    const value = edit.value.trim();
    setEdit(null);
    if (edit.id) {
      const next = value
        ? annotations.map((a) => (a.id === edit.id ? { ...a, text: value } : a))
        : annotations.filter((a) => a.id !== edit.id);
      onChange(next);
      if (!value) onSelect(null);
      return;
    }
    if (!value) return;
    const ann: AnnotationDraft = { ...stamp(), type: 'text', text: value, position: edit.at, fontSize: style.fontSize };
    onChange([...annotations, ann]);
    onSelect(ann.id);
  };

  const eraseAt = (x: number, y: number, g: Extract<Gesture, { kind: 'erase' }>) => {
    const { w, h } = size.current;
    const hit = hitTopmost(live.current ?? annotations, x, y, w, h, ctx2d(), 10);
    if (!hit) return;
    g.removed.add(hit.id);
    live.current = (live.current ?? annotations).filter((a) => a.id !== hit.id);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // While typing, a click on the canvas only ends the typing: the input's
    // blur commits the text.
    if (e.button !== 0 || edit) return;
    e.preventDefault();
    const { x, y } = local(e);
    const { w, h } = size.current;
    const ctx = ctx2d();
    const reach = reachOf(e);
    const n = { x: x / w, y: y / h };

    const begin = (g: Gesture) => {
      gesture.current = g;
      e.currentTarget.setPointerCapture(e.pointerId);
    };

    if (tool === 'eraser') {
      onSelect(null);
      const g: Gesture = { kind: 'erase', removed: new Set() };
      begin(g);
      eraseAt(x, y, g);
      scheduleRedraw();
      return;
    }

    // The selected mark answers first, whatever the tool.
    const selected = annotations.find((a) => a.id === selectedId);
    if (selected) {
      const handle = hitHandle(selected, x, y, w, h, ctx, reach.handle);
      if (handle) return begin({ kind: 'handle', id: selected.id, orig: selected, handle });
      // Under a draw tool only the outline grabs, so a new mark can start inside.
      if (hitBody(selected, x, y, w, h, ctx, reach.tol, tool === 'cursor')) {
        return begin({ kind: 'move', id: selected.id, orig: selected, from: n, moved: false });
      }
    }

    if (tool === 'cursor') {
      const hit = hitTopmost(annotations, x, y, w, h, ctx, reach.tol);
      onSelect(hit?.id ?? null);
      if (hit) begin({ kind: 'move', id: hit.id, orig: hit, from: n, moved: false });
      return;
    }

    if (tool === 'text') {
      const hit = hitTopmost(annotations, x, y, w, h, ctx, reach.tol);
      openText(n, hit?.type === 'text' ? hit : undefined);
      return;
    }

    onSelect(null);
    const base = { ...stamp(), lineWidth: style.lineWidth };
    const draft: AnnotationDraft =
      tool === 'pen'
        ? { ...base, type: 'pen', paths: [[n]] }
        : tool === 'arrow'
          ? { ...base, type: 'arrow', start: n, end: n, arrowStyle: style.arrowStyle, arrowHeadType: style.arrowHeadType }
          : tool === 'circle'
            ? { ...base, type: 'circle', center: n, radius: 0 }
            : { ...base, type: 'rectangle', position: n, width: 0, height: 0 };
    begin({ kind: 'draw', draft, from: n });
    scheduleRedraw();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = local(e);
    const { w, h } = size.current;
    const n = { x: x / w, y: y / h };
    const g = gesture.current;
    hover.current = { x, y };

    if (!g) {
      updateCursor(e, x, y);
      if (tool === 'eraser') scheduleRedraw();
      return;
    }

    if (g.kind === 'move') {
      const dx = n.x - g.from.x;
      const dy = n.y - g.from.y;
      if (!g.moved && Math.hypot(dx * w, dy * h) < 2) return;
      g.moved = true;
      const moved = translate(g.orig, dx, dy);
      live.current = annotations.map((a) => (a.id === g.id ? moved : a));
    } else if (g.kind === 'handle') {
      const reshaped = dragHandle(g.orig, g.handle, x, y, w, h, ctx2d());
      live.current = annotations.map((a) => (a.id === g.id ? reshaped : a));
    } else if (g.kind === 'draw') {
      const d = g.draft;
      if (d.type === 'pen') {
        // Every sample the browser collected since the last frame, for a
        // smooth stroke on a fast hand.
        const samples = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
        const rect = canvasRef.current!.getBoundingClientRect();
        const path = d.paths![0];
        for (const s of samples) {
          const p = { x: (s.clientX - rect.left) / w, y: (s.clientY - rect.top) / h };
          const last = path[path.length - 1];
          if (Math.hypot((p.x - last.x) * w, (p.y - last.y) * h) >= 1.5) path.push(p);
        }
      } else if (d.type === 'arrow') {
        d.end = n;
      } else if (d.type === 'circle') {
        d.radius = Math.hypot((n.x - g.from.x) * w, (n.y - g.from.y) * h) / Math.min(w, h);
      } else if (d.type === 'rectangle') {
        d.position = { x: Math.min(n.x, g.from.x), y: Math.min(n.y, g.from.y) };
        d.width = Math.abs(n.x - g.from.x);
        d.height = Math.abs(n.y - g.from.y);
      }
    } else if (g.kind === 'erase') {
      eraseAt(x, y, g);
    }
    scheduleRedraw();
  };

  const finish = (commit: boolean) => {
    const g = gesture.current;
    const next = live.current;
    gesture.current = null;
    live.current = null;
    if (commit && g) {
      if ((g.kind === 'move' && g.moved) || g.kind === 'handle') {
        if (next) onChange(next);
      } else if (g.kind === 'erase' && g.removed.size && next) {
        onChange(next);
      } else if (g.kind === 'draw' && isWorthKeeping(g.draft, size.current)) {
        const done = g.draft.type === 'arrow' ? withBend(g.draft) : g.draft;
        onChange([...annotations, done]);
        // Shapes stay selected to adjust; a pen stroke does not, so the next
        // stroke can start on it.
        onSelect(done.type === 'pen' ? null : done.id);
      }
    }
    scheduleRedraw();
  };

  function updateCursor(e: React.PointerEvent, x: number, y: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { w, h } = size.current;
    const ctx = ctx2d();
    const reach = reachOf(e);
    let cursor = tool === 'cursor' ? 'default' : tool === 'text' ? 'text' : tool === 'eraser' ? 'none' : 'crosshair';
    const selected = annotations.find((a) => a.id === selectedId);
    if (tool !== 'eraser') {
      const handle = selected && hitHandle(selected, x, y, w, h, ctx, reach.handle);
      if (handle) cursor = handleCursor(handle);
      else if (selected && hitBody(selected, x, y, w, h, ctx, reach.tol, tool === 'cursor')) cursor = 'move';
      else if (tool === 'cursor' && hitTopmost(annotations, x, y, w, h, ctx, reach.tol)) cursor = 'pointer';
    }
    canvas.style.cursor = cursor;
  }

  const onDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = local(e);
    const { w, h } = size.current;
    const hit = hitTopmost(annotations, x, y, w, h, ctx2d(), 7);
    if (hit?.type === 'text') openText(hit.position!, hit);
  };

  const editing = edit && (edit.id ? annotations.find((a) => a.id === edit.id) : null);
  const editSize = editing?.fontSize ?? style.fontSize;
  const editColor = editing?.color ?? style.color;

  return (
    <div className="absolute inset-0" style={{ zIndex: 50 }}>
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full"
        style={{ touchAction: 'none' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => finish(true)}
        onPointerCancel={() => finish(false)}
        onPointerLeave={() => {
          hover.current = null;
          if (tool === 'eraser') scheduleRedraw();
        }}
        onDoubleClick={onDoubleClick}
      />
      {edit && (
        <input
          autoFocus
          value={edit.value}
          onChange={(e) => setEdit({ ...edit, value: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitText();
            if (e.key === 'Escape') setEdit(null);
          }}
          onBlur={commitText}
          placeholder="Type, then Enter"
          className="absolute outline-none ring-2 ring-sky-500 ring-offset-1 placeholder:text-slate-600/60"
          style={{
            // The label as it will look, so typing is what-you-see.
            left: edit.left,
            top: edit.top,
            font: fontOf(editSize),
            // Transparent like the finished label: only the letters take the colour.
            color: editColor,
            background: 'transparent',
            border: `1px dashed ${editColor}`,
            borderRadius: Math.round(editSize * 0.3),
            padding: `${Math.round(editSize * 0.24)}px ${Math.round(editSize * 0.42)}px`,
            lineHeight: 1.25,
            minWidth: 160,
          }}
        />
      )}
    </div>
  );
}

/** A click without a drag makes no mark; neither does a stroke too small to see. */
function isWorthKeeping(d: AnnotationDraft, { w, h }: { w: number; h: number }): boolean {
  switch (d.type) {
    case 'pen':
      return (d.paths?.[0]?.length ?? 0) > 1;
    case 'arrow':
      return Math.hypot((d.end!.x - d.start!.x) * w, (d.end!.y - d.start!.y) * h) > 8;
    case 'circle':
      return (d.radius ?? 0) * Math.min(w, h) > 4;
    case 'rectangle':
      return (d.width ?? 0) * w > 4 && (d.height ?? 0) * h > 4;
    default:
      return false;
  }
}

/** A curved arrow starts with its bend a fifth of its length off the middle. */
function withBend(d: AnnotationDraft): AnnotationDraft {
  if (d.arrowStyle !== 'curved' || !d.start || !d.end) return d;
  const dx = d.end.x - d.start.x;
  const dy = d.end.y - d.start.y;
  return {
    ...d,
    controlPoint: { x: (d.start.x + d.end.x) / 2 - dy * 0.2, y: (d.start.y + d.end.y) / 2 + dx * 0.2 },
  };
}
