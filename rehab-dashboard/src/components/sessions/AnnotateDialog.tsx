/**
 * Mark up and send - the annotate step of the motion replay, as a dialog.
 *
 * The captured frame sits in the middle with the drawing tools in a rail down
 * its left, the frame's own readings pinned to its corner, and the message to
 * the patient underneath. The marks, their undo history and the send itself
 * belong to the replay; this only lays them out.
 */

'use client';

import React from 'react';
import type { AnnotationColor, AnnotationDraft, AnnotationType, ArrowHeadType, ArrowStyle } from '@/types/annotations';
import {
  ArrowRight,
  Circle,
  Eraser,
  Loader2,
  MousePointer,
  Pencil,
  Redo,
  RotateCcw,
  Send,
  Trash2,
  Type,
  Undo,
  X,
} from '@/components/icons';
import AnnotationCanvas, { type AnnotationTool } from './AnnotationCanvas';

/** The rail down the frame's left: the five drawing tools. */
const TOOLS: { id: AnnotationTool; label: string; Icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'pen', label: 'Draw', Icon: Pencil },
  { id: 'circle', label: 'Circle', Icon: Circle },
  { id: 'arrow', label: 'Arrow', Icon: ArrowRight },
  { id: 'text', label: 'Text', Icon: Type },
  { id: 'eraser', label: 'Eraser', Icon: Eraser },
];

const COLORS: { color: AnnotationColor; name: string }[] = [
  { color: '#FF6B6B', name: 'Red' },
  { color: '#FFE66D', name: 'Yellow' },
  { color: '#4ECDC4', name: 'Teal' },
  { color: '#AA96DA', name: 'Purple' },
  { color: '#111827', name: 'Black' },
  { color: '#22A559', name: 'Green' },
];

const WIDTHS = [
  { label: 'Thin', value: 2 },
  { label: 'Medium', value: 4 },
  { label: 'Thick', value: 7 },
];
const FONT_SIZES = [
  { label: 'S', value: 16 },
  { label: 'M', value: 22 },
  { label: 'L', value: 32 },
];

/** One tap fills the message; the physio edits from there. */
const QUICK_MESSAGES = [
  {
    label: 'Great work this week',
    text: 'Great work this week - your movement is looking steadier. Keep going exactly like this.',
  },
  {
    label: 'Slow the movement down',
    text: 'Slow the movement down: take about three seconds up and three seconds down, and pause at the top.',
  },
  {
    label: 'Book a visit',
    text: "I'd like to see this in person. Please book a visit so we can go through it together.",
  },
];

export interface AnnotateDialogProps {
  patientName: string;
  /** e.g. "Prone leg curl · frame 118 of 263". */
  subtitle: string;
  /** The readings at the captured frame, e.g. "Frame 118 · knee 63.7°". */
  chip: string;
  frame: string;
  /** Holds the frame and the marks; the replay measures it to scale the sent image. */
  containerRef: React.RefObject<HTMLDivElement | null>;
  frameAspect: number;
  onFrameLoad: (aspect: number) => void;

  annotations: AnnotationDraft[];
  onChange: (next: AnnotationDraft[]) => void;
  selected: AnnotationDraft | null;
  onSelect: (id: string | null) => void;
  tool: AnnotationTool;
  onToolChange: (tool: AnnotationTool) => void;
  color: AnnotationColor;
  onColorChange: (color: AnnotationColor) => void;
  lineWidth: number;
  onLineWidthChange: (width: number) => void;
  fontSize: number;
  onFontSizeChange: (size: number) => void;
  arrowStyle: ArrowStyle;
  onArrowStyleChange: (style: ArrowStyle) => void;
  arrowHeadType: ArrowHeadType;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onDeleteSelected: () => void;
  canUndo: boolean;
  canRedo: boolean;
  currentFrame: number;
  fps: number;

  message: string;
  onMessageChange: (text: string) => void;
  busy: 'send' | null;
  /** Also raise an in-app notification on the patient's phone when sending. */
  notify: boolean;
  onNotifyChange: (on: boolean) => void;
  onSend: () => void;
  onChangeView: () => void;
  onClose: () => void;
}

export default function AnnotateDialog({ containerRef, ...p }: AnnotateDialogProps) {
  const first = p.patientName.split(/\s+/)[0] || 'patient';
  // What the style controls apply to: the selected mark, else the tool in hand.
  const subject: AnnotationType | 'cursor' = p.selected?.type ?? p.tool;
  const showWidth = subject === 'pen' || subject === 'arrow' || subject === 'circle' || subject === 'rectangle';
  const showFont = subject === 'text';
  const showArrow = subject === 'arrow';

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-3 md:p-6"
      style={{ background: 'rgba(8, 14, 20, 0.55)', backdropFilter: 'blur(2px)' }}
    >
      <div
        className="flex max-h-full w-full max-w-5xl flex-col overflow-hidden rounded-2xl shadow-2xl"
        style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
        role="dialog"
        aria-label={`Mark up and send to ${first}`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold" style={{ color: 'var(--ink)' }}>
              Mark up and send to {first}
            </h2>
            <p className="truncate text-[13px]" style={{ color: 'var(--ink-3)' }}>
              {p.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={p.onClose}
            aria-label="Close"
            title="Close without sending"
            className="shrink-0 rounded-lg p-1.5 opacity-60 hover:opacity-100"
            style={{ color: 'var(--ink-3)' }}
          >
            <X size={18} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
          {/* Tools, then the frame */}
          <div className="flex gap-3">
            <div className="flex w-11 shrink-0 flex-col items-center gap-2">
              {TOOLS.map(({ id, label, Icon }) => {
                const on = p.tool === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => p.onToolChange(id)}
                    title={label}
                    aria-label={label}
                    aria-pressed={on}
                    className="flex h-10 w-10 items-center justify-center rounded-xl transition-all"
                    style={
                      on
                        ? { background: 'var(--brand)', color: '#fff', boxShadow: '0 4px 10px -3px rgba(16,128,108,.55)' }
                        : { background: 'var(--surface)', color: 'var(--ink-2)', border: '1px solid var(--border-2)' }
                    }
                  >
                    <Icon size={16} />
                  </button>
                );
              })}

            </div>

            <div className="min-w-0 flex-1">
              <div
                className="relative overflow-hidden rounded-xl"
                style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}
              >
                <div
                  ref={containerRef}
                  className="relative mx-auto"
                  style={{
                    aspectRatio: String(p.frameAspect),
                    width: `min(100%, calc(52vh * ${p.frameAspect}))`,
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL, not an optimisable asset */}
                  <img
                    src={p.frame}
                    alt="Captured frame to mark up"
                    className="block h-full w-full select-none"
                    draggable={false}
                    onLoad={(e) => {
                      const img = e.currentTarget;
                      if (img.naturalWidth && img.naturalHeight) p.onFrameLoad(img.naturalWidth / img.naturalHeight);
                    }}
                  />
                  <AnnotationCanvas
                    annotations={p.annotations}
                    onChange={p.onChange}
                    selectedId={p.selected?.id ?? null}
                    onSelect={p.onSelect}
                    tool={p.tool}
                    style={{
                      color: p.color,
                      lineWidth: p.lineWidth,
                      fontSize: p.fontSize,
                      arrowStyle: p.arrowStyle,
                      arrowHeadType: p.arrowHeadType,
                    }}
                    frame={p.currentFrame}
                    fps={p.fps}
                  />
                </div>

                {/* The frame's readings */}
                <span
                  className="pointer-events-none absolute left-3 top-3 z-[60] rounded-full px-3 py-1 text-xs font-semibold"
                  style={{ background: 'var(--surface-3)', color: 'var(--ink)', border: '1px solid var(--border)' }}
                >
                  {p.chip}
                </span>

                {/* Ink, select, undo - and the style for the tool in hand or the selected mark */}
                <div
                  className="absolute right-3 top-3 z-[60] flex max-w-[calc(100%-1.5rem)] flex-wrap items-center justify-end gap-1 rounded-xl p-1 shadow-md"
                  style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
                >
                    {COLORS.map(({ color, name }) => {
                      const on = (p.selected?.color ?? p.color) === color;
                      return (
                        <button
                          key={color}
                          type="button"
                          onClick={() => p.onColorChange(color)}
                          title={name}
                          aria-label={`${name} ink`}
                          aria-pressed={on}
                          className="mx-0.5 h-5 w-5 rounded-full transition-transform hover:scale-110"
                          style={{
                            background: color,
                            boxShadow: on ? `0 0 0 2px var(--surface), 0 0 0 3.5px ${color}` : 'inset 0 0 0 1px rgba(0,0,0,.12)',
                          }}
                        />
                      );
                    })}
                    <span className="mx-0.5 h-5 w-px" style={{ background: 'var(--border)' }} />
                    <Chip on={p.tool === 'cursor'} onClick={() => p.onToolChange('cursor')} title="Select and move a mark">
                      <MousePointer size={14} />
                    </Chip>
                    <Chip on={false} onClick={p.onUndo} title="Undo (Ctrl+Z)" disabled={!p.canUndo}>
                      <Undo size={14} />
                    </Chip>
                    <Chip on={false} onClick={p.onRedo} title="Redo" disabled={!p.canRedo}>
                      <Redo size={14} />
                    </Chip>
                    <Chip on={false} onClick={p.onClear} title="Clear all marks" disabled={!p.annotations.length}>
                      <Trash2 size={14} />
                    </Chip>
                    {(showWidth || showFont) && <span className="mx-0.5 h-5 w-px" style={{ background: 'var(--border)' }} />}
                    {showWidth &&
                      WIDTHS.map((w) => (
                        <Chip
                          key={w.value}
                          on={(p.selected?.lineWidth ?? p.lineWidth) === w.value}
                          onClick={() => p.onLineWidthChange(w.value)}
                          title={`${w.label} line`}
                        >
                          <span className="block w-4 rounded-full bg-current" style={{ height: w.value }} />
                        </Chip>
                      ))}
                    {showFont &&
                      FONT_SIZES.map((f) => (
                        <Chip
                          key={f.value}
                          on={(p.selected?.fontSize ?? p.fontSize) === f.value}
                          onClick={() => p.onFontSizeChange(f.value)}
                          title={`Text size ${f.label}`}
                        >
                          {f.label}
                        </Chip>
                      ))}
                    {showArrow && (
                      <>
                        <span className="mx-0.5 h-5 w-px" style={{ background: 'var(--border)' }} />
                        <Chip on={p.arrowStyle === 'straight'} onClick={() => p.onArrowStyleChange('straight')} title="Straight arrow">
                          Straight
                        </Chip>
                        <Chip on={p.arrowStyle === 'curved'} onClick={() => p.onArrowStyleChange('curved')} title="Curved arrow">
                          Curved
                        </Chip>
                      </>
                    )}
                    {p.selected && (
                      <>
                        <span className="mx-0.5 h-5 w-px" style={{ background: 'var(--border)' }} />
                        <button
                          type="button"
                          onClick={p.onDeleteSelected}
                          className="flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold"
                          style={{ color: 'var(--critical)' }}
                          title="Delete the selected mark (Delete)"
                        >
                          <Trash2 size={13} /> Delete
                        </button>
                      </>
                    )}
                </div>
              </div>
              <p className="mt-1.5 text-xs" style={{ color: 'var(--ink-4)' }}>
                {hint(p.tool, !!p.selected)}
              </p>
            </div>
          </div>

          {/* The message */}
          <label className="mt-4 block text-[13px] font-semibold" style={{ color: 'var(--ink)' }} htmlFor="annotate-message">
            Message to {first}
          </label>
          <textarea
            id="annotate-message"
            rows={3}
            value={p.message}
            onChange={(e) => p.onMessageChange(e.target.value)}
            placeholder={`Tell ${first} what to change, in plain words…`}
            className="mt-1.5 w-full resize-none rounded-xl px-3.5 py-3 text-sm outline-none focus:ring-2"
            style={{ background: 'var(--surface)', color: 'var(--ink)', border: '1px solid var(--border-2)' }}
          />
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {QUICK_MESSAGES.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => p.onMessageChange(q.text)}
                className="rounded-full px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-80"
                style={{ background: 'var(--brand-wash)', color: 'var(--brand)' }}
              >
                {q.label}
              </button>
            ))}
            <label className="ml-auto flex cursor-pointer items-center gap-2.5 text-[13px]" style={{ color: 'var(--ink-3)' }}>
              Also send as app notification
              <button
                type="button"
                role="switch"
                aria-checked={p.notify}
                onClick={() => p.onNotifyChange(!p.notify)}
                className="relative h-6 w-11 shrink-0 rounded-full transition-colors"
                style={{ background: p.notify ? 'var(--brand)' : 'var(--border-2)' }}
              >
                <span
                  className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all"
                  style={{ left: p.notify ? 22 : 2 }}
                />
              </button>
            </label>
          </div>
        </div>

        {/* Footer */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
          style={{ background: 'var(--surface-2)', borderTop: '1px solid var(--border)' }}
        >
          <button
            type="button"
            onClick={p.onChangeView}
            className="flex items-center gap-1.5 text-xs font-semibold hover:underline"
            style={{ color: 'var(--ink-3)' }}
            title="Back to the 3D model to rotate, zoom or pick another frame"
          >
            <RotateCcw size={13} /> Change view
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={p.onSend}
              disabled={!!p.busy || !p.message.trim()}
              aria-busy={p.busy === 'send'}
              className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white transition-opacity disabled:cursor-not-allowed disabled:opacity-70"
              style={{ background: 'var(--brand)' }}
            >
              {p.busy === 'send' ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  Sending…
                </>
              ) : (
                <>
                  <Send size={15} />
                  {`Send to ${first}`}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Chip({
  on,
  onClick,
  title,
  disabled,
  children,
}: {
  on: boolean;
  onClick: () => void;
  title: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={on}
      disabled={disabled}
      className="flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-xs font-semibold disabled:opacity-35"
      style={on ? { background: 'var(--brand-wash)', color: 'var(--brand)' } : { color: 'var(--ink-2)' }}
    >
      {children}
    </button>
  );
}

function hint(tool: AnnotationTool, selected: boolean) {
  if (selected) return 'Drag to move · drag the handles to resize · Delete removes it';
  switch (tool) {
    case 'text':
      return 'Click where the text should go, type, then Enter · double-click text to edit it';
    case 'eraser':
      return 'Drag over marks to erase them';
    case 'cursor':
      return 'Click a mark to select it · drag to move it · Ctrl+Z to undo';
    default:
      return 'Drag on the frame to draw · the new mark stays selected so you can adjust it';
  }
}
