/**
 * Left vs Right
 *
 * The phone's Left vs Right screen (docs/mobile-reference/), in the replay's
 * own grid: the two takes of a one-leg exercise standing side by side in the
 * stage; in the panel, each leg's angles (AnglesPanel), the pipeline's
 * comparison table, and each take's own reading cards beneath it, a sub-pane
 * per side.
 *
 * One clock drives both bodies. It runs over a share of the movement, 0 to 1:
 * each take plays at that share of its own length, so the shorter take is
 * slowed and the two end and loop together, and a round lasts as long as the
 * longer take. Every number in the table is the pipeline's (`comparisons` on
 * the session document); nothing is worked out here.
 *
 * Tapping a table row brings both bodies to that reading together
 * (side_focus.dart): each side's card window is remapped onto the clock so
 * both reach their reading frame at the same moment. Tapping a card in a
 * side's pane does the same for that side alone.
 */

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { Maximize2, Pause, Play } from '@/components/icons';
import { kneeGaugeOf, kneeReadsAsBend, withKneeAsShown } from '@/lib/sessions/analysis';
import { cardDraws, cardGauge, cardWindow, kneeFigureGauge, rowOf, type FigureGauge } from '@/lib/sessions/display';
import type { ClipFacts, ComparisonCard, Side, SideComparison } from '@/lib/sessions/model';
import AnalysisPanel from './AnalysisPanel';
import AnglesPanel from './AnglesPanel';
import { figureJointKeys, figureValue, keySide, sideKey } from '@/lib/sessions/angles';
import type { TripleJointKey } from '@/lib/anim/kinematics';

const SmplxStage = dynamic(() => import('./SmplxStage'), { ssr: false, loading: () => null });
const MhrStage = dynamic(() => import('./MhrStage'), { ssr: false, loading: () => null });

const SIDES: Side[] = ['left', 'right'];
const SIDE_NAME: Record<Side, string> = { left: 'Left', right: 'Right' };
/** Just short of the end: at exactly 1 a take would show its first frame. */
const LAST = 0.9999;

/** A stretch of one take, as shares of it: `at` is where its reading was taken. */
type Window = { from: number; at: number; to: number };
/** What the clock is fixed on: `key` is where on it every focused side reaches its reading. */
type Focus = { key: number; span: boolean } & Record<Side, Window | null>;
type Picked = Record<Side, number | null>;

const NONE: Picked = { left: null, right: null };
const lastFrame = (facts: ClipFacts | null) => Math.max(0, (facts?.clip.frameCount ?? 0) - 1);
const seconds = (facts: ClipFacts | null) => (facts ? facts.clip.frameCount / (facts.clip.fps || 30) : 0);

/** The share of a side's take shown at clock `p` (side_compare.js's `shareOf`). */
function shareOf(p: number, w: Window | null, key: number): number {
  const q = Math.min(p, LAST);
  if (!w) return q;
  const s =
    q <= key
      ? key > 0 ? w.from + (w.at - w.from) * (q / key) : w.at
      : key < 1 ? w.at + (w.to - w.at) * ((q - key) / (1 - key)) : w.at;
  return Math.max(0, Math.min(LAST, s));
}

/** A frame window of a take as shares of it. */
function asShares(facts: ClipFacts, w: { from: number; at: number; to: number }): Window {
  const n = lastFrame(facts) || 1;
  return { from: w.from / n, at: w.at / n, to: w.to / n };
}

/** Where on the window its reading sits, 0 to 1. */
const keyOf = (w: Window) => (w.to > w.from ? (w.at - w.from) / (w.to - w.from) : 0);

/** A side's card that draws on the body, by the label the comparison table prints. */
function cardIndexOf(facts: ClipFacts | null, label: string): number | null {
  const cards = facts?.display?.cards ?? [];
  const want = label.trim().toLowerCase();
  const i = cards.findIndex((c) => c.label.trim().toLowerCase() === want && cardDraws(c));
  return i >= 0 ? i : null;
}

/** The card's window on its take, and whether it plays (a hold or tempo) or holds still. */
function cardFocus(facts: ClipFacts, index: number): { window: Window; span: boolean } | null {
  const d = facts.display;
  const card = d?.cards[index];
  if (!d || !card) return null;
  const frames = cardWindow(d, card, facts.clip.frameCount, facts.reps);
  return { window: asShares(facts, frames), span: card.loop && card.playEnd > card.playStart };
}

/** The exercise's main reading on the figure: display.npz's figure card, else the working knee. */
function defaultGauge(facts: ClipFacts, position: string, name: string): FigureGauge | null {
  const frames = facts.clip.frameCount;
  const d = facts.display;
  const card = d && d.figure >= 0 ? d.cards[d.figure] : undefined;
  const shown = d && card ? cardGauge(d, card, frames, facts.reps) : null;
  if (shown) return shown;
  const bend = kneeReadsAsBend(position, facts.analysis?.exercise || name);
  return kneeFigureGauge(kneeGaugeOf(withKneeAsShown(facts.analysis, bend), bend), facts.reps);
}

/** The picked card on the body, else the default reading. */
function gaugeOf(facts: ClipFacts | null, picked: number | null, position: string, name: string): FigureGauge | null {
  if (!facts) return null;
  const d = facts.display;
  const card = picked != null ? d?.cards[picked] : undefined;
  if (d && card) return cardGauge(d, card, facts.clip.frameCount, facts.reps);
  return defaultGauge(facts, position, name);
}

/** "Left", "Left · No pain" or "Left · Pain 3/10", from the patient's log for the take. */
function pillText(side: Side, facts: ClipFacts | null): string {
  const log = facts?.ref.log;
  if (!log) return SIDE_NAME[side];
  if (!log.pain) return `${SIDE_NAME[side]} · No pain`;
  return `${SIDE_NAME[side]} · Pain${log.painScore != null ? ` ${log.painScore}/10` : ''}`;
}

/** 81°, 21 cm, 1.8 s - whole numbers bare, others to one place. */
export function sideReading(v: number, unit: string): string {
  const n = Number.isInteger(v) ? String(v) : v.toFixed(1);
  return unit === 'deg' ? `${n}°` : unit ? `${n} ${unit}` : n;
}

export default function SideCompare({
  comparison,
  takes,
  loading,
  position,
  name,
  theme,
  onOpenTake,
  panel,
}: {
  comparison: SideComparison;
  /** The loaded take for each side; null when it has none, or it failed to load. */
  takes: Record<Side, ClipFacts | null>;
  /** The session's takes are still being fetched. */
  loading: boolean;
  position: string;
  name: string;
  theme: 'light' | 'dark';
  /** Open one side's take in the single replay. */
  onOpenTake: (side: Side) => void;
  /** Puts the readings in the panel, under the viewer's tabs. */
  panel: (readings: ReactNode) => ReactNode;
}) {
  const leftFrame = useRef(0);
  const rightFrame = useRef(0);
  const clock = useRef(0);
  const [share, setShare] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [focus, setFocus] = useState<Focus | null>(null);
  /** The card each body shows; null is its default reading. */
  const [picked, setPicked] = useState<Picked>(NONE);
  /** The table row both bodies are brought to. */
  const [row, setRow] = useState<string | null>(null);
  const [pane, setPane] = useState<Side>('left');
  // The joint labelled on each take's figure; the Angles section lights it and sets it.
  const [pinned, setPinned] = useState<Record<Side, TripleJointKey | null>>({ left: null, right: null });
  const pin = useCallback(
    (side: Side, key: TripleJointKey | null) => setPinned((now) => ({ ...now, [side]: key })),
    []
  );
  // A reading is lit only where its column is that take's own leg, as the section shows.
  const anglesLit = SIDES.flatMap((s) => {
    const at = pinned[s] ? keySide(pinned[s]) : null;
    return at && at.side === s ? [at] : [];
  });

  /**
   * One round of the clock: the longer take at the speed it was filmed, or,
   * while a reading is focused, the longer of the focused stretches.
   */
  const roundSeconds = useMemo(() => {
    const focused = SIDES.flatMap((s) => (focus?.[s] ? [(focus[s]!.to - focus[s]!.from) * seconds(takes[s])] : []));
    const stretch = Math.max(0, ...focused);
    return stretch > 0.05 ? stretch : Math.max(0, ...SIDES.map((s) => seconds(takes[s])));
  }, [focus, takes]);

  const gauges = useMemo(
    () => ({
      left: gaugeOf(takes.left, picked.left, position, name),
      right: gaugeOf(takes.right, picked.right, position, name),
    }),
    [takes, picked, position, name]
  );

  /** Put both bodies at clock `p`, each at its own share of its take. */
  const place = React.useCallback(
    (p: number, f: Focus | null = focus) => {
      clock.current = p;
      leftFrame.current = shareOf(p, f?.left ?? null, f?.key ?? 0) * lastFrame(takes.left);
      rightFrame.current = shareOf(p, f?.right ?? null, f?.key ?? 0) * lastFrame(takes.right);
      setShare(p);
    },
    [takes, focus]
  );

  // Space plays and pauses both, as it does the single replay.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== ' ' || el?.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      setPlaying((p) => !p);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!playing || roundSeconds <= 0) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.25);
      last = now;
      const next = clock.current + dt / roundSeconds;
      place(next >= 1 ? next - Math.floor(next) : next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, roundSeconds, place]);

  /** Fix the clock on a reading: show it, then play its stretch or hold on its frame. */
  const focusOn = (next: Focus, cards: Picked, label: string | null) => {
    setFocus(next);
    setPicked(cards);
    setRow(label);
    place(next.key, next);
    setPlaying(next.span);
  };

  const release = () => {
    // The frame showing stays: re-read it as a plain share of the clock.
    const p = Math.max(0, Math.min(LAST, clock.current));
    setFocus(null);
    setPicked(NONE);
    setRow(null);
    setPlaying(false);
    place(p, null);
  };

  /** A table row: both bodies to that reading, each on its own card. */
  const focusRow = (label: string) => {
    if (row === label) return release();
    const cards: Picked = { left: cardIndexOf(takes.left, label), right: cardIndexOf(takes.right, label) };
    const found = SIDES.flatMap((s) => {
      const f = takes[s] && cards[s] != null ? cardFocus(takes[s]!, cards[s]!) : null;
      return f ? [{ side: s, ...f }] : [];
    });
    if (!found.length) return;
    const key = found.reduce((sum, f) => sum + keyOf(f.window), 0) / found.length;
    const next: Focus = { key, span: found.some((f) => f.span), left: null, right: null };
    for (const f of found) next[f.side] = f.window;
    focusOn(next, cards, label);
  };

  /** A card in one side's pane: that body alone to its reading. */
  const focusCard = (side: Side, index: number) => {
    const facts = takes[side];
    if (!facts) return;
    if (!row && picked[side] === index) return release();
    const f = cardFocus(facts, index);
    if (!f) return;
    focusOn({ key: keyOf(f.window), span: f.span, left: null, right: null, [side]: f.window }, { ...NONE, [side]: index }, null);
  };

  /** "At a glance" and the rep list: that body to a frame, or round a stretch of frames. */
  const focusFrames = (side: Side, from: number, at: number, to: number, span: boolean) => {
    const facts = takes[side];
    if (!facts) return;
    const window = asShares(facts, { from, at, to });
    focusOn({ key: keyOf(window), span, left: null, right: null, [side]: window }, NONE, null);
  };

  const ready = roundSeconds > 0;
  const warnings = SIDES.flatMap((s) => (takes[s]?.ref.sideWarning ? [{ side: s, text: takes[s]!.ref.sideWarning! }] : []));
  const frameOn = (s: Side) => Math.round(shareOf(share, focus?.[s] ?? null, focus?.key ?? 0) * lastFrame(takes[s]));
  const rowOn = (s: Side) => {
    const d = takes[s]?.display;
    return d ? rowOf(d, frameOn(s), lastFrame(takes[s]) + 1) : frameOn(s);
  };

  return (
    <>
      <main className="m-stage">
        <div className="m-sides">
          {SIDES.map((s) => (
            <SidePanel
              key={s}
              side={s}
              facts={takes[s]}
              missing={!comparison[s].path}
              loading={loading}
              frameRef={s === 'left' ? leftFrame : rightFrame}
              gauge={gauges[s]}
              theme={theme}
              pinned={pinned[s]}
              onPin={pin}
              onOpen={() => onOpenTake(s)}
            />
          ))}
        </div>
        <div className="m-sides-transport">
          <button
            type="button"
            className="m-play"
            onClick={() => setPlaying((p) => !p)}
            disabled={!ready}
            aria-label={playing ? 'Pause' : 'Play'}
          >
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <input
            type="range"
            className="m-sides-scrub"
            min={0}
            max={LAST}
            step={0.001}
            value={Math.min(share, LAST)}
            disabled={!ready}
            onPointerDown={() => setPlaying(false)}
            onChange={(e) => place(Number(e.target.value))}
            aria-label="Position in both takes"
          />
          {focus && (
            <button type="button" className="m-sides-release" onClick={release}>
              Whole takes
            </button>
          )}
        </div>
      </main>

      <aside className="m-panel">
        {panel(
        <>
          {/* Each take's own leg only: the left take's left, the right take's right. */}
          {(takes.left || takes.right) && (
            <AnglesPanel
              left={takes.left?.display ?? null}
              right={takes.right?.display ?? null}
              leftRow={rowOn('left')}
              rightRow={rowOn('right')}
              active={anglesLit}
              onPick={(joint, s) => {
                const key = sideKey(joint, s) as TripleJointKey;
                pin(s, pinned[s] === key ? null : key);
              }}
            />
          )}
          <ComparisonTable
            cards={comparison.cards}
            active={row}
            canFocus={(label) => SIDES.some((s) => cardIndexOf(takes[s], label) != null)}
            onFocus={focusRow}
          />
          {warnings.map((w) => (
            <p key={w.side} className="m-sides-warning">
              {SIDE_NAME[w.side]} leg: check the video, {w.text}.
            </p>
          ))}

          <div className="m-sides-tabs" role="tablist" aria-label="Each side's readings">
            {SIDES.map((s) => (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={pane === s}
                className={pane === s ? 'on' : ''}
                onClick={() => setPane(s)}
              >
                <span className={`m-side-mark m-side-mark-${s}`}>{s === 'left' ? 'L' : 'R'}</span>
                {SIDE_NAME[s]} side
              </button>
            ))}
          </div>
          <SideReadings
            key={pane}
            side={pane}
            facts={takes[pane]}
            loading={loading}
            position={position}
            name={name}
            currentFrame={frameOn(pane)}
            selectedCard={row ? null : picked[pane]}
            onSelectCard={(i) => focusCard(pane, i)}
            onRepClick={(i) => {
              const rep = takes[pane]?.reps[i];
              if (rep) focusFrames(pane, rep.startFrame, rep.startFrame, rep.endFrame, true);
            }}
            onSeek={(frame, loop) =>
              loop ? focusFrames(pane, loop.start, loop.start, loop.end, true) : focusFrames(pane, frame, frame, frame, false)
            }
          />
        </>
        )}
      </aside>
    </>
  );
}

function SidePanel({
  side,
  facts,
  missing,
  loading,
  frameRef,
  gauge,
  theme,
  pinned,
  onPin,
  onOpen,
}: {
  side: Side;
  facts: ClipFacts | null;
  /** The pipeline has no animation for this side yet. */
  missing: boolean;
  loading: boolean;
  frameRef: React.MutableRefObject<number>;
  gauge: FigureGauge | null;
  theme: 'light' | 'dark';
  /** The joint picked on this figure (labelled, and lit alone); a click sets or clears it. */
  pinned: TripleJointKey | null;
  onPin: (side: Side, key: TripleJointKey | null) => void;
  onOpen: () => void;
}) {
  // As the single replay: the take's angle joints lit, any joint clickable for
  // its number, the analysis's corrected one wherever it has one.
  const display = facts?.display ?? null;
  const frameCount = facts?.clip.frameCount ?? 0;
  const highlighted = useMemo(() => figureJointKeys(display) as TripleJointKey[], [display]);
  const pins = useMemo(
    () => ({ pinned: pinned ? [pinned] : [], onToggle: (key: TripleJointKey) => onPin(side, pinned === key ? null : key) }),
    [pinned, onPin, side]
  );
  // A lit joint's click (the gauge's own knee has no label target) picks it the same way.
  const onHighlightChange = useCallback((key: TripleJointKey | null) => onPin(side, key), [onPin, side]);
  const pinValueOf = useCallback(
    (key: TripleJointKey, frame: number) => (display ? figureValue(display, key, rowOf(display, frame, frameCount)) : null),
    [display, frameCount]
  );
  const stage = { frameRef, gauge, theme, pins, highlighted, pinValueOf, activeHighlight: pinned, onHighlightChange };

  const note = missing
    ? 'Replay not ready yet'
    : !facts
      ? loading
        ? 'Loading…'
        : "The replay couldn't be loaded"
      : null;

  return (
    <div className="m-side m-canvas-host">
      {facts?.rig === 'mhr' && <MhrStage clip={facts.clip} {...stage} />}
      {facts?.rig === 'smplx' && <SmplxStage clip={facts.clip} {...stage} />}
      {note && <div className="m-side-note">{note}</div>}
      <span className="m-side-pill">
        <span className={`m-side-mark m-side-mark-${side}`}>{side === 'left' ? 'L' : 'R'}</span>
        {pillText(side, facts)}
      </span>
      {facts && (
        <button type="button" className="m-side-open" onClick={onOpen} title={`Open the ${side} take on its own`}>
          <Maximize2 size={15} />
        </button>
      )}
    </div>
  );
}

/** One side's own readings, as the single replay shows them. */
function SideReadings({
  side,
  facts,
  loading,
  position,
  name,
  currentFrame,
  selectedCard,
  onSelectCard,
  onRepClick,
  onSeek,
}: {
  side: Side;
  facts: ClipFacts | null;
  loading: boolean;
  position: string;
  name: string;
  currentFrame: number;
  selectedCard: number | null;
  onSelectCard: (index: number) => void;
  onRepClick: (index: number) => void;
  onSeek: (frame: number, loop?: { start: number; end: number }) => void;
}) {
  const bend = kneeReadsAsBend(position, facts?.analysis?.exercise || name);
  const analysis = useMemo(() => withKneeAsShown(facts?.analysis ?? null, bend), [facts, bend]);
  if (!facts || !analysis) {
    const why = !facts ? (loading ? 'Loading…' : `No ${side} take to read.`) : `No readings for the ${side} take yet.`;
    return <p className="m-sides-empty">{why}</p>;
  }
  return (
    <AnalysisPanel
      analysis={analysis}
      currentFrame={currentFrame}
      fps={facts.clip.fps}
      onRepClick={onRepClick}
      hideScoreHeader
      display={facts.display}
      frameCount={facts.clip.frameCount}
      selectedCard={selectedCard}
      onSelectCard={onSelectCard}
      onSeek={onSeek}
    />
  );
}

function ComparisonTable({
  cards,
  active,
  canFocus,
  onFocus,
}: {
  cards: ComparisonCard[];
  active: string | null;
  canFocus: (label: string) => boolean;
  onFocus: (label: string) => void;
}) {
  if (!cards.length) {
    return <p className="m-sides-empty">The readings show here once both legs have been analysed.</p>;
  }
  return (
    <table className="m-sides-table">
      <thead>
        <tr>
          <th>Reading</th>
          <th className="m-side-left">Left</th>
          <th className="m-side-right">Right</th>
          <th>Sym.</th>
        </tr>
      </thead>
      <tbody>
        {cards.map((c) => {
          const top = Math.max(Math.abs(c.left), Math.abs(c.right));
          const tappable = canFocus(c.label);
          return (
            <tr
              key={c.label}
              className={`${tappable ? 'm-sides-row' : ''} ${active === c.label ? 'on' : ''}`}
              onClick={tappable ? () => onFocus(c.label) : undefined}
              tabIndex={tappable ? 0 : undefined}
              onKeyDown={
                tappable
                  ? (e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        onFocus(c.label);
                      }
                    }
                  : undefined
              }
              title={tappable ? 'Show this reading on both sides' : undefined}
            >
              <td>{c.label}</td>
              {SIDES.map((s) => (
                <td key={s} className={`m-side-${s}`}>
                  {sideReading(c[s], c.unit)}
                  <span className="m-side-bar">
                    <i style={{ width: `${top ? (Math.abs(c[s]) / top) * 100 : 0}%` }} />
                  </span>
                </td>
              ))}
              <td>{c.symmetry == null ? '–' : `${c.symmetry}%`}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
