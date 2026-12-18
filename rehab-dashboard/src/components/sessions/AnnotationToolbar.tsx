/**
 * Annotation Toolbar
 *
 * Toolbar with drawing tools for video annotations.
 * Includes pen, text, arrow, circle tools and color picker.
 *
 * When a mark is selected (`selectedType`), the toolbar shows and edits that
 * mark's own colour, width, text size and arrow shape, and offers Delete; with
 * nothing selected it sets the style for the next mark.
 */

'use client';

import React from 'react';
import type { AnnotationType, AnnotationColor, ArrowStyle, ArrowHeadType } from '@/types/annotations';
import { MousePointer, Pencil, Type, ArrowRight, Circle, Square, Eraser, Undo, Redo, Trash2, Eye, EyeOff, Minus, Plus } from '@/components/icons';

interface AnnotationToolbarProps {
  activeTool: 'cursor' | AnnotationType;
  /** The selected mark's type, or null when nothing is selected. */
  selectedType?: AnnotationType | null;
  activeColor: AnnotationColor;
  lineWidth: number;
  fontSize?: number;
  onFontSizeChange?: (size: number) => void;
  onDeleteSelected?: () => void;
  arrowStyle?: ArrowStyle;
  arrowHeadType?: ArrowHeadType;
  onToolChange: (tool: 'cursor' | AnnotationType) => void;
  onColorChange: (color: AnnotationColor) => void;
  onLineWidthChange: (width: number) => void;
  onArrowStyleChange?: (style: ArrowStyle) => void;
  onArrowHeadTypeChange?: (type: ArrowHeadType) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onClear?: () => void;
  showPoseOverlay: boolean;
  onTogglePoseOverlay: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
}

const TOOLS: Array<{
  id: 'cursor' | AnnotationType;
  label: string;
  Icon: React.ComponentType<{ size?: number }>;
}> = [
  { id: 'cursor', label: 'Select', Icon: MousePointer },
  { id: 'pen', label: 'Draw', Icon: Pencil },
  { id: 'text', label: 'Text', Icon: Type },
  { id: 'arrow', label: 'Arrow', Icon: ArrowRight },
  { id: 'circle', label: 'Circle', Icon: Circle },
  { id: 'rectangle', label: 'Rectangle', Icon: Square },
  { id: 'eraser', label: 'Eraser', Icon: Eraser },
];

const TYPE_LABEL: Partial<Record<AnnotationType, string>> = {
  pen: 'Drawing',
  text: 'Text',
  arrow: 'Arrow',
  circle: 'Circle',
  rectangle: 'Rectangle',
};

const LINE_MAX = 16;
const FONT_MIN = 10;
const FONT_MAX = 96;
const FONT_PRESETS = [
  { label: 'S', size: 16 },
  { label: 'M', size: 22 },
  { label: 'L', size: 32 },
  { label: 'XL', size: 48 },
];

const COLORS: AnnotationColor[] = [
  '#FF6B6B', // Red
  '#4ECDC4', // Teal
  '#FFE66D', // Yellow
  '#95E1D3', // Mint
  '#F38181', // Pink
  '#AA96DA', // Purple
  '#FCBAD3', // Light pink
  '#A8DADC', // Light blue
];

export function AnnotationToolbar({
  activeTool,
  selectedType = null,
  activeColor,
  lineWidth,
  fontSize = 22,
  onFontSizeChange,
  onDeleteSelected,
  arrowStyle = 'straight',
  arrowHeadType = 'end',
  onToolChange,
  onColorChange,
  onLineWidthChange,
  onArrowStyleChange,
  onArrowHeadTypeChange,
  onUndo,
  onRedo,
  onClear,
  showPoseOverlay,
  onTogglePoseOverlay,
  canUndo = false,
  canRedo = false,
}: AnnotationToolbarProps) {
  // What the controls apply to: the selected mark, else the tool in hand.
  const subject = selectedType ?? activeTool;
  const showArrow = subject === 'arrow';
  const showLine = subject === 'pen' || subject === 'arrow' || subject === 'circle' || subject === 'rectangle';
  const showText = subject === 'text' && !!onFontSizeChange;

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-sr-line bg-white p-3">
      {/* The selected mark */}
      {selectedType && (
        <div className="flex items-center justify-between gap-2 rounded-md bg-sky-50 px-2 py-1.5">
          <span className="text-xs font-semibold text-sky-800">Selected: {TYPE_LABEL[selectedType] ?? selectedType}</span>
          {onDeleteSelected && (
            <button
              onClick={onDeleteSelected}
              className="flex items-center gap-1 rounded px-1.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
              title="Delete the selected mark (Delete)"
            >
              <Trash2 size={13} /> Delete
            </button>
          )}
        </div>
      )}

      {/* Drawing Tools */}
      <div className="space-y-1">
        <p className="text-xs font-medium text-sr-muted">Tools</p>
        <div className="flex flex-wrap gap-1">
          {TOOLS.map((tool) => (
            <button
              key={tool.id}
              onClick={() => onToolChange(tool.id)}
              className={`flex items-center justify-center rounded p-2 transition-colors ${
                activeTool === tool.id
                  ? 'bg-sr-primary text-white'
                  : 'text-sr-muted hover:bg-sr-shelf hover:text-sr-ink'
              }`}
              title={tool.label}
              aria-label={tool.label}
            >
              <tool.Icon size={18} />
            </button>
          ))}
        </div>
      </div>

      {/* Color Picker */}
      <div className="space-y-1">
        <p className="text-xs font-medium text-sr-muted">Color</p>
        <div className="grid grid-cols-4 gap-1.5">
          {COLORS.map((color) => (
            <button
              key={color}
              onClick={() => onColorChange(color)}
              className={`h-8 w-8 rounded border-2 transition-all ${
                activeColor === color
                  ? 'scale-110 border-sr-ink shadow-md'
                  : 'border-transparent hover:scale-105'
              }`}
              style={{ backgroundColor: color }}
              aria-label={`Select color ${color}`}
              title={color}
            />
          ))}
        </div>
      </div>

      {/* Arrow Style Options - Only show when arrow tool is active */}
      {showArrow && onArrowStyleChange && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-sr-muted">Arrow Style</p>
          <div className="flex gap-1">
            <button
              onClick={() => onArrowStyleChange('straight')}
              className={`flex-1 rounded px-2 py-1.5 text-xs transition-colors ${
                arrowStyle === 'straight'
                  ? 'bg-sr-primary text-white'
                  : 'bg-sr-shelf text-sr-muted hover:bg-gray-200 hover:text-sr-ink'
              }`}
              title="Straight line"
            >
              Straight
            </button>
            <button
              onClick={() => onArrowStyleChange('curved')}
              className={`flex-1 rounded px-2 py-1.5 text-xs transition-colors ${
                arrowStyle === 'curved'
                  ? 'bg-sr-primary text-white'
                  : 'bg-sr-shelf text-sr-muted hover:bg-gray-200 hover:text-sr-ink'
              }`}
              title="Curved line"
            >
              Curved
            </button>
            <button
              onClick={() => onArrowStyleChange('elbow')}
              className={`flex-1 rounded px-2 py-1.5 text-xs transition-colors ${
                arrowStyle === 'elbow'
                  ? 'bg-sr-primary text-white'
                  : 'bg-sr-shelf text-sr-muted hover:bg-gray-200 hover:text-sr-ink'
              }`}
              title="Elbow connector"
            >
              Elbow
            </button>
          </div>
        </div>
      )}

      {/* Arrow Head Type - Only show when arrow tool is active */}
      {showArrow && onArrowHeadTypeChange && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-sr-muted">Arrow Heads</p>
          <div className="grid grid-cols-2 gap-1">
            <button
              onClick={() => onArrowHeadTypeChange('none')}
              className={`rounded px-2 py-1.5 text-xs transition-colors ${
                arrowHeadType === 'none'
                  ? 'bg-sr-primary text-white'
                  : 'bg-sr-shelf text-sr-muted hover:bg-gray-200 hover:text-sr-ink'
              }`}
              title="No arrowheads"
            >
              None
            </button>
            <button
              onClick={() => onArrowHeadTypeChange('end')}
              className={`rounded px-2 py-1.5 text-xs transition-colors ${
                arrowHeadType === 'end'
                  ? 'bg-sr-primary text-white'
                  : 'bg-sr-shelf text-sr-muted hover:bg-gray-200 hover:text-sr-ink'
              }`}
              title="Arrowhead at end"
            >
              End →
            </button>
            <button
              onClick={() => onArrowHeadTypeChange('start')}
              className={`rounded px-2 py-1.5 text-xs transition-colors ${
                arrowHeadType === 'start'
                  ? 'bg-sr-primary text-white'
                  : 'bg-sr-shelf text-sr-muted hover:bg-gray-200 hover:text-sr-ink'
              }`}
              title="Arrowhead at start"
            >
              ← Start
            </button>
            <button
              onClick={() => onArrowHeadTypeChange('both')}
              className={`rounded px-2 py-1.5 text-xs transition-colors ${
                arrowHeadType === 'both'
                  ? 'bg-sr-primary text-white'
                  : 'bg-sr-shelf text-sr-muted hover:bg-gray-200 hover:text-sr-ink'
              }`}
              title="Arrowheads at both ends"
            >
              ↔ Both
            </button>
          </div>
        </div>
      )}

      {/* Line Width */}
      {showLine && (
      <div className="space-y-1">
        <p className="text-xs font-medium text-sr-muted">Line Width</p>
        <div className="flex items-center gap-2">
          <button
            onClick={() => onLineWidthChange(Math.max(1, lineWidth - 1))}
            disabled={lineWidth <= 1}
            className="flex items-center justify-center rounded p-1.5 text-sr-muted transition-colors hover:bg-sr-shelf hover:text-sr-ink disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Decrease line width"
          >
            <Minus size={14} />
          </button>
          <div className="flex-1 text-center">
            <div className="text-xs font-medium tabular-nums">{lineWidth}px</div>
            <input
              type="range"
              min="1"
              max={LINE_MAX}
              value={lineWidth}
              onChange={(e) => onLineWidthChange(parseInt(e.target.value))}
              className="w-full"
              style={{ height: '4px' }}
            />
          </div>
          <button
            onClick={() => onLineWidthChange(Math.min(LINE_MAX, lineWidth + 1))}
            disabled={lineWidth >= LINE_MAX}
            className="flex items-center justify-center rounded p-1.5 text-sr-muted transition-colors hover:bg-sr-shelf hover:text-sr-ink disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Increase line width"
          >
            <Plus size={14} />
          </button>
        </div>
      </div>
      )}

      {/* Text Size */}
      {showText && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-sr-muted">Text Size</p>
          <div className="grid grid-cols-4 gap-1">
            {FONT_PRESETS.map((p) => (
              <button
                key={p.label}
                onClick={() => onFontSizeChange!(p.size)}
                className={`rounded px-2 py-1 text-xs font-semibold transition-colors ${
                  fontSize === p.size
                    ? 'bg-sr-primary text-white'
                    : 'bg-sr-shelf text-sr-muted hover:bg-gray-200 hover:text-sr-ink'
                }`}
                title={`${p.size}px`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => onFontSizeChange!(Math.max(FONT_MIN, fontSize - 2))}
              disabled={fontSize <= FONT_MIN}
              className="flex items-center justify-center rounded p-1.5 text-sr-muted transition-colors hover:bg-sr-shelf hover:text-sr-ink disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Smaller text"
            >
              <Minus size={14} />
            </button>
            <div className="flex-1 text-center">
              <div className="text-xs font-medium tabular-nums">{fontSize}px</div>
              <input
                type="range"
                min={FONT_MIN}
                max={FONT_MAX}
                value={fontSize}
                onChange={(e) => onFontSizeChange!(parseInt(e.target.value))}
                className="w-full"
                style={{ height: '4px' }}
                aria-label="Text size"
              />
            </div>
            <button
              onClick={() => onFontSizeChange!(Math.min(FONT_MAX, fontSize + 2))}
              disabled={fontSize >= FONT_MAX}
              className="flex items-center justify-center rounded p-1.5 text-sr-muted transition-colors hover:bg-sr-shelf hover:text-sr-ink disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Larger text"
            >
              <Plus size={14} />
            </button>
          </div>
        </div>
      )}

      {/* History Actions */}
      <div className="space-y-1">
        <p className="text-xs font-medium text-sr-muted">History</p>
        <div className="flex gap-1">
          <button
            onClick={onUndo}
            disabled={!canUndo}
            className="flex flex-1 items-center justify-center gap-1.5 rounded p-2 text-sm text-sr-muted transition-colors hover:bg-sr-shelf hover:text-sr-ink disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Undo"
          >
            <Undo size={16} />
            <span className="text-xs">Undo</span>
          </button>
          <button
            onClick={onRedo}
            disabled={!canRedo}
            className="flex flex-1 items-center justify-center gap-1.5 rounded p-2 text-sm text-sr-muted transition-colors hover:bg-sr-shelf hover:text-sr-ink disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Redo"
          >
            <Redo size={16} />
            <span className="text-xs">Redo</span>
          </button>
        </div>
      </div>

      {/* Display Options */}
      <div className="space-y-1">
        <p className="text-xs font-medium text-sr-muted">Display</p>
        <button
          onClick={onTogglePoseOverlay}
          className="flex w-full items-center justify-center gap-1.5 rounded p-2 text-sm text-sr-muted transition-colors hover:bg-sr-shelf hover:text-sr-ink"
          aria-label={showPoseOverlay ? 'Hide pose overlay' : 'Show pose overlay'}
        >
          {showPoseOverlay ? <Eye size={16} /> : <EyeOff size={16} />}
          <span className="text-xs">{showPoseOverlay ? 'Hide' : 'Show'} Skeleton</span>
        </button>
      </div>

      {/* Clear All */}
      {onClear && (
        <button
          onClick={onClear}
          className="flex items-center justify-center gap-1.5 rounded border border-red-200 bg-red-50 p-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-100"
        >
          <Trash2 size={16} />
          <span className="text-xs">Clear All</span>
        </button>
      )}
    </div>
  );
}
