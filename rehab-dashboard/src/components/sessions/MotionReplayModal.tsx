/**
 * Motion Replay
 *
 * The rehab viewer's review layout: a topbar naming the take, one stage seen
 * from where the capture camera stood, a transport whose track shows which
 * frames broke which tier of the protocol, and the analysis panel down the
 * right at a fixed width.
 *
 * Playback runs 0.25x-2x at real time by default. A clip opens paused and
 * stops on its last frame, so the physio starts each viewing with Play;
 * pressing Play at the end starts it over. Clicking a rep anywhere in the
 * panel loops that rep; the Loop switch (off by default) repeats the clip.
 *
 * Clicking a reading card (display.npz) shows it on the figure: a still card
 * pauses on the frame its number was read on, a loop card plays the frames it
 * was measured over; the figure reads out that card until it is let go.
 *
 * The body follows the clip's rig: standing exercises pose the SMPL-X GLB,
 * seated and lying ones draw the MHR body solved from the clip's parameters.
 * Each recorded take of an exercise is its own entry in the selector.
 *
 * Styling lives in motion.css, scoped to `.motion-root` so the viewer's own
 * palette cannot reach the rest of the dashboard.
 */

'use client';

import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Camera,
  Check,
  Eye,
  EyeOff,
  MessageSquare,
  MousePointerClick,
  Pause,
  Pencil,
  Play,
  Route,
  ShieldAlert,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sun,
  X,
} from '@/components/icons';
import type { FormAnalysis } from '@/lib/anim/constraints';
import { repDetailsFrom, type RepDetail } from '@/lib/anim/reps';
import type { TripleJointKey } from '@/lib/anim/kinematics';
import { positionLabel } from '@/lib/rehab/positions';
import { kneeGaugeOf, kneeReadsAsBend, withKneeAsShown, type ClipAnalysis } from '@/lib/sessions/analysis';
import {
  buildAngleTable,
  cardGauge,
  frameOf,
  kneeFigureGauge,
  rowOf,
  type Side,
} from '@/lib/sessions/display';
import type { RehabLogEntry, Session, SideComparison } from '@/lib/sessions/model';
import { defaultOpenReachJoint, type OpenReachJoint } from '@/lib/sessions/movements';
import JointCards from './goniometer/JointCards';
import type { AnnotationDraft, AnnotationType, AnnotationColor, ArrowStyle, ArrowHeadType } from '@/types/annotations';
import AnalysisPanel from './AnalysisPanel';
import AnglesPanel from './AnglesPanel';
import { figureValue, sideKey } from '@/lib/sessions/angles';
import KinematicsTab from './KinematicsTab';
import MotionTimeline from './MotionTimeline';
import { TIERS, TIER_META, laneData } from './laneData';
import { RepAnalysisPanel, RepsOverviewPanel } from './RepPanels';
import type { StageView } from './StageRig';
import AnnotateDialog from './AnnotateDialog';
import SideCompare from './SideCompare';
import PanelTabs, { type PanelTab } from './PanelTabs';
import ProgressPanel from './ProgressPanel';
import { clipStem } from '@/lib/sessions/clipStem';

const ASSESSMENTS = new Set(['Initial assessment', 'General assessment']);
import { DEFAULT_FONT_SIZE, DEFAULT_LINE_WIDTH, drawAnnotation } from './annotationGeometry';
import { isPushNotificationEnabled, requestNotificationPermission, setPushNotificationEnabled } from '@/lib/notifications/push';
import type { ConditionTag } from '@/lib/rehab/conditionOwners';
import { conditionColour } from '@/components/patients/ConditionChip';
import './motion.css';

const SmplxStage = dynamic(() => import('./SmplxStage'), { ssr: false, loading: () => null });
const MhrStage = dynamic(() => import('./MhrStage'), { ssr: false, loading: () => null });

/** True when a key is going into a text field, where it is typing, not a shortcut. */
function isTyping(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
}

/* ---------- annotation history ---------- */

interface Marks {
  past: AnnotationDraft[][];
  present: AnnotationDraft[];
  future: AnnotationDraft[][];
  /** Consecutive commits with the same key (a slider drag) are one undo step. */
  mergeKey?: string;
}

type MarksAction =
  | { type: 'commit'; next: AnnotationDraft[]; mergeKey?: string }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset' };

const EMPTY_MARKS: Marks = { past: [], present: [], future: [] };
const HISTORY_LIMIT = 50;

function marksReducer(state: Marks, action: MarksAction): Marks {
  switch (action.type) {
    case 'commit':
      if (action.mergeKey && action.mergeKey === state.mergeKey) {
        return { ...state, present: action.next };
      }
      return {
        past: [...state.past, state.present].slice(-HISTORY_LIMIT),
        present: action.next,
        future: [],
        mergeKey: action.mergeKey,
      };
    case 'undo':
      if (!state.past.length) return state;
      return {
        past: state.past.slice(0, -1),
        present: state.past[state.past.length - 1],
        future: [state.present, ...state.future],
      };
    case 'redo':
      if (!state.future.length) return state;
      return { past: [...state.past, state.present], present: state.future[0], future: state.future.slice(1) };
    case 'reset':
      return EMPTY_MARKS;
  }
}

const PLAYBACK_SPEEDS = [0.25, 0.5, 1, 2];
const DEFAULT_SPEED = 1;

/** "0:06", "1:07" - the digital goniometer's own clock, not frame numbers. */
function formatClockTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

type Theme = 'light' | 'dark';
const THEME_KEY = 'smartan.motion.theme';

/**
 * The reviewer's last choice; assessment rooms are lit differently.
 *
 * Read when the state is created rather than in an effect, so the first paint
 * is already the right theme. The modal only ever mounts on a click, so this
 * never runs during a server render, and a blocked store just means light.
 */
function readStoredTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    return saved === 'dark' || saved === 'light' ? saved : 'light';
  } catch {
    return 'light';
  }
}

/** Once a physio has clicked a joint, the hint pointing at that has done its job. */
/** A check's generic joint name (analysis.report.jointPriority), to the rig's own left/right pair. */
const JOINT_SIDES: Partial<Record<string, { left: TripleJointKey; right: TripleJointKey }>> = {
  knee: { left: 'kneeL', right: 'kneeR' },
  hip: { left: 'hipL', right: 'hipR' },
  shoulder: { left: 'shoulderL', right: 'shoulderR' },
  elbow: { left: 'elbowL', right: 'elbowR' },
  ankle: { left: 'ankleL', right: 'ankleR' },
};

/** The reverse of JOINT_SIDES: the rig's own joint key, back to its generic name and side. */
const GENERIC_OF: Partial<Record<TripleJointKey, { joint: string; side: 'left' | 'right' }>> = {};
for (const [joint, pair] of Object.entries(JOINT_SIDES)) {
  if (!pair) continue;
  GENERIC_OF[pair.left] = { joint, side: 'left' };
  GENERIC_OF[pair.right] = { joint, side: 'right' };
}

const JOINT_HINT_KEY = 'smartan.motion.jointHintSeen';

function readJointHintSeen(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(JOINT_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

const scoreTone = (score: number) => (score >= 80 ? 'var(--pass)' : score >= 50 ? 'var(--caution)' : 'var(--critical)');

/** A pain score reads like a risk, so it is coloured like one. */
const painTone = (score: number | null) =>
  score == null ? 'var(--caution)' : score >= 7 ? 'var(--critical)' : score >= 4 ? 'var(--caution)' : 'var(--pass)';

const degOrUnit = (unit: string) => (unit === 'deg' ? '°' : unit ? ` ${unit}` : '');

/* ---------- patient log ---------- */

/**
 * Why the set went the way it did, in the patient's own terms.
 *
 * The app logs this per take rather than per session, so it belongs beside the
 * kinematics, moving with the selector: the reason for a two-rep take is what
 * makes that take's numbers readable. Takes recorded before the app logged
 * anything have no card at all. A take logged with no pain and nothing said
 * still gets one - "nothing hurt" is an answer, and a card that vanished would
 * be indistinguishable from a take that was never logged.
 */
function PatientLogPanel({ log }: { log: RehabLogEntry }) {
  const tone = painTone(log.painScore);
  const logged = log.loggedAt ? new Date(log.loggedAt) : null;
  const time =
    logged && !Number.isNaN(logged.getTime())
      ? logged.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
      : null;

  return (
    <div
      className="rounded-[10px] p-3 space-y-2 mb-3"
      style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}
    >
      <div className="flex items-center gap-1.5">
        <MessageSquare size={14} style={{ color: 'var(--brand)' }} />
        <span
          className="text-[9.5px] font-bold uppercase"
          style={{ color: 'var(--ink-4)', letterSpacing: '.07em' }}
        >
          Patient log
        </span>
        {time && (
          <span className="ml-auto text-[10.5px] font-medium" style={{ color: 'var(--ink-4)' }}>
            {time}
          </span>
        )}
      </div>

      {log.pain ? (
        <div className="flex items-center gap-2">
          <AlertTriangle size={13} style={{ color: tone }} />
          <span className="text-[12.5px] font-semibold whitespace-nowrap" style={{ color: tone }}>
            {log.painScore != null ? `Pain ${log.painScore}/10` : 'Pain reported'}
          </span>
          {log.painScore != null && (
            <span
              className="flex-1 h-1 rounded-full overflow-hidden"
              style={{ background: 'var(--surface-3)' }}
            >
              <span
                className="block h-full rounded-full"
                style={{ width: `${(log.painScore / 10) * 100}%`, background: tone }}
              />
            </span>
          )}
        </div>
      ) : (
        <p className="text-[12.5px] font-semibold" style={{ color: 'var(--pass)' }}>
          No pain reported
        </p>
      )}

      {log.note ? (
        <p className="text-[11.5px] italic leading-snug" style={{ color: 'var(--ink-2)' }}>
          &ldquo;{log.note}&rdquo;
        </p>
      ) : (
        <p className="text-[10.5px]" style={{ color: 'var(--ink-4)' }}>
          No note left.
        </p>
      )}
    </div>
  );
}

/* ---------- form analysis (takes with no pipeline analysis) ---------- */

function FormAnalysisPanel({
  form,
  show,
  onToggle,
  focus,
}: {
  form: FormAnalysis;
  show: boolean;
  onToggle: () => void;
  focus: string;
}) {
  const tone = form.error ? 'var(--ink-4)' : scoreTone(form.score);

  return (
    <div className="mb-3">
      <div className="flex items-center justify-between mb-2">
        <span className="flex items-center gap-1.5">
          {show ? (
            <ShieldCheck size={15} style={{ color: 'var(--brand)' }} />
          ) : (
            <ShieldAlert size={15} style={{ color: 'var(--ink-4)' }} />
          )}
          <span className="text-[12.5px] font-semibold" style={{ color: 'var(--ink-2)' }}>
            Form Analysis
          </span>
        </span>
        <button onClick={onToggle} className={`m-switch${show ? ' on' : ''}`}>
          <span className="m-led" />
          {show ? 'On' : 'Off'}
        </button>
      </div>

      {!show ? (
        <p className="text-[11.5px] italic" style={{ color: 'var(--ink-4)' }}>
          Enable to see the posture checks for this clip.
        </p>
      ) : form.error ? (
        <p
          className="text-[11.5px] rounded-[10px] p-3"
          style={{ color: 'var(--ink-3)', background: 'var(--surface-2)', border: '1px solid var(--border)' }}
        >
          No form analysis for this clip &mdash; the pipeline reported: {form.error}
        </p>
      ) : (
        <div
          className="rounded-[10px] p-3 space-y-3"
          style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 flex-wrap">
              <span
                className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full"
                style={{ background: 'var(--brand-wash)', color: 'var(--brand)' }}
              >
                {focus}
              </span>
              <span className="text-[11px] font-medium" style={{ color: 'var(--ink-3)' }}>
                Form Score
              </span>
            </span>
            <span className="text-[21px] font-bold leading-none" style={{ color: tone }}>
              {form.score}
              <span className="text-[11.5px] font-normal" style={{ color: 'var(--ink-4)' }}>
                /100
              </span>
            </span>
          </div>

          {form.wrongPosture.length === 0 ? (
            <p className="text-[11.5px] text-center py-0.5" style={{ color: 'var(--pass)' }}>
              Good form &ndash; no issues detected.
            </p>
          ) : (
            <div>
              <p className="text-[11px] font-semibold mb-1.5" style={{ color: 'var(--critical)' }}>
                Wrong Posture ({form.wrongPosture.length})
              </p>
              <div className="space-y-1.5 max-h-52 overflow-y-auto">
                {form.wrongPosture.map((w) => (
                  <div
                    key={w.posture}
                    className="rounded-lg px-2 py-1.5"
                    style={{ background: 'var(--critical-wash)', border: '1px solid var(--critical-line)' }}
                  >
                    <div className="flex items-start gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full shrink-0 mt-1"
                        style={{
                          backgroundColor:
                            w.risk === 'high'
                              ? 'var(--critical)'
                              : w.risk === 'moderate'
                                ? 'var(--caution)'
                                : 'var(--ink-4)',
                        }}
                      />
                      <span className="text-[11.5px] leading-snug flex-1" style={{ color: 'var(--critical)' }}>
                        {w.posture}
                      </span>
                      <span className="text-[10px] shrink-0" style={{ color: 'var(--ink-4)' }}>
                        {w.frames}f
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {form.passing.length > 0 && (
            <p className="text-[11px] text-center" style={{ color: 'var(--ink-4)' }}>
              {form.passing.length} check{form.passing.length === 1 ? '' : 's'} passing
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- shell pieces ---------- */

function Switch({
  on,
  onClick,
  title,
  children,
}: {
  on: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button className={`m-switch${on ? ' on' : ''}`} onClick={onClick} title={title} aria-pressed={on}>
      <span className="m-led" />
      {children}
    </button>
  );
}

/* ---------- modal ---------- */

export default function MotionReplayModal({
  session,
  onClose,
  inline = false,
  sessionLabel,
  initialExercise = null,
  initialTake = null,
  initialPanel = 'analytics',
  exerciseConditions = {},
}: {
  session: Session;
  onClose: () => void;
  /** Sit in the page (a patient's Sessions tab) instead of over it. */
  inline?: boolean;
  /** In the page, the title's session part, e.g. "session 22". */
  sessionLabel?: string;
  /** The exercise id to open on, once its takes have loaded; the first one otherwise. */
  initialExercise?: string | null;
  /** Which of that exercise's sets to open on, by take stem (`3_2`); its first set otherwise. */
  initialTake?: string | null;
  /** The side panel's tab to open on. */
  initialPanel?: PanelTab;
  /** The conditions each exercise id was for (`sessionOwners`); the exercise list is grouped by them. */
  exerciseConditions?: Record<string, ConditionTag[]>;
}) {
  // One selector entry per recorded take; a retake is its own replay.
  const captured = useMemo(
    () =>
      session.exercises.flatMap((ex) =>
        ex.takes.map((take, i) => ({
          ...ex,
          name: ex.takes.length > 1 ? `${ex.name} · set ${i + 1}` : ex.name,
          baseName: ex.name,
          take: i + 1,
          takeCount: ex.takes.length,
          facts: take,
          side: take.ref.side,
        }))
      ),
    [session]
  );

  const frameRef = useRef(0);
  const [selectedIndex, setSelectedIndex] = useState(0);
  /**
   * A link's exercise, opened once, as soon as its takes are in (they load
   * after the session does). Set while rendering, so the first frame drawn is
   * already the right exercise.
   */
  const [openedInitial, setOpenedInitial] = useState(!initialExercise);
  if (!openedInitial) {
    const index = captured.findIndex(
      (c) => c.id === initialExercise && (!initialTake || clipStem(c.facts.ref.path) === initialTake)
    );
    if (index >= 0) {
      setOpenedInitial(true);
      setSelectedIndex(index);
    }
  }
  /** Show the open exercise's Left vs Right when it has one; a single take is picked from the Set menu. */
  const [comparing, setComparing] = useState(true);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(DEFAULT_SPEED);
  const [trails, setTrails] = useState(false);
  const [joints, setJoints] = useState(true);
  const [loopAll, setLoopAll] = useState(false);
  // No preset-view toggle any more - the stage just starts front-on, and
  // OrbitControls (drag to rotate, scroll to zoom) does the rest, as it did
  // before the Front/Side/3/4/Top buttons existed.
  const view: StageView = 'front';
  const [theme, setTheme] = useState<Theme>(readStoredTheme);
  const [panelTab, setPanelTab] = useState<PanelTab>(initialPanel);
  const [showConstraints, setShowConstraints] = useState(true);
  const [loopingRep, setLoopingRep] = useState<number | null>(null);
  /** The reading card being looked at, and the frames a loop card is playing. */
  const [selectedCard, setSelectedCard] = useState<number | null>(null);
  const [cardLoop, setCardLoop] = useState<{ start: number; end: number } | null>(null);
  /** The reach map open below the body, on a general/initial assessment's digital goniometer clip. */
  const [openReachJoint, setOpenReachJoint] = useState<OpenReachJoint | null>(null);
  /**
   * Which joint is pointed out right now - on the figure (a click there) and
   * in the analysis panel's angle table (a click on a number) both read and
   * write this, so either one drives the other. Declared up here (rather
   * than by `activeJoint`/`handleJointClick`, which use it further down) so
   * `selectExercise`, defined in between, can reset it without a
   * used-before-declared error.
   */
  const [activeHighlight, setActiveHighlight] = useState<TripleJointKey | null>(null);

  // Annotation mode state (Option 3: Overlay Mode)
  const [annotationMode, setAnnotationMode] = useState(false);
  /** Inside annotation mode, the live model is back to turn before re-capturing. */
  const [adjustingView, setAdjustingView] = useState(false);
  /** Marking up the captured frame, as opposed to adjusting the view for it. */
  const annotating = annotationMode && !adjustingView;
  const [capturedFrame, setCapturedFrame] = useState<string | null>(null);
  // The marks, with their undo/redo history.
  const [marks, dispatchMarks] = useReducer(marksReducer, EMPTY_MARKS);
  const annotations = marks.present;
  const [activeTool, setActiveTool] = useState<'cursor' | AnnotationType>('cursor');
  const [activeColor, setActiveColor] = useState<AnnotationColor>('#FF6B6B');
  const [annotationMessage, setAnnotationMessage] = useState('');
  /** The captured frame's width over height, so the marks sit on it exactly. */
  const [frameAspect, setFrameAspect] = useState(16 / 9);
  const [annotateBusy, setAnnotateBusy] = useState<'send' | null>(null);
  /**
   * Sending and its outcome, as a toast in the corner - self-dismisses after
   * a few seconds. Set as soon as the send starts, so it still shows even if
   * the annotate dialog is closed mid-send; the notification bell (top
   * header) also picks up the success, for finding it again later.
   */
  const [sendToast, setSendToast] = useState<{ ok: boolean; message: string } | null>(null);
  useEffect(() => {
    if (!sendToast) return;
    const t = setTimeout(() => setSendToast(null), 4000);
    return () => clearTimeout(t);
  }, [sendToast]);
  /** Joints the physio clicked to label with their angle; kept across exercises. */
  const [pinnedJoints, setPinnedJoints] = useState<TripleJointKey[]>([]);
  /** The "click a joint" callout, until the physio has done it once or waved it off. */
  const [jointHintSeen, setJointHintSeen] = useState(readJointHintSeen);
  const dismissJointHint = useCallback(() => {
    setJointHintSeen(true);
    try {
      window.localStorage.setItem(JOINT_HINT_KEY, '1');
    } catch {
      /* nothing to do; the hint just will not stay dismissed across reloads */
    }
  }, []);
  const jointPins = useMemo(
    () => ({
      pinned: pinnedJoints,
      // Clicking a joint replaces whichever one was pinned before, so the
      // figure never carries more than one label at a time - clicking the
      // same joint again just lets it go.
      onToggle: (joint: TripleJointKey) => {
        dismissJointHint();
        setPinnedJoints((now) => (now[0] === joint ? [] : [joint]));
      },
    }),
    [pinnedJoints, dismissJointHint]
  );
  /** Send the mark-up as an app notification too - on unless the physio turns it off. */
  const [notifyOnSend, setNotifyOnSend] = useState(true);
  const [lineWidth, setLineWidth] = useState(DEFAULT_LINE_WIDTH);
  const [fontSize, setFontSize] = useState(DEFAULT_FONT_SIZE);
  const [arrowStyle, setArrowStyle] = useState<ArrowStyle>('straight');
  const [arrowHeadType] = useState<ArrowHeadType>('end');
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const annotationImageContainerRef = useRef<HTMLDivElement>(null);
  const [webglContextLost, setWebglContextLost] = useState(false);

  // Annotation shortcuts: Delete removes the selected mark, Escape lets go of
  // it, Ctrl/Cmd+Z undoes and Ctrl/Cmd+Shift+Z (or Ctrl+Y) redoes. Never while
  // the physio is typing a message or a label.
  useEffect(() => {
    if (!annotating) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        dispatchMarks({ type: e.shiftKey ? 'redo' : 'undo' });
        setSelectedAnnotationId(null);
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        dispatchMarks({ type: 'redo' });
        setSelectedAnnotationId(null);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedAnnotationId) {
        e.preventDefault();
        dispatchMarks({ type: 'commit', next: annotations.filter((a) => a.id !== selectedAnnotationId) });
        setSelectedAnnotationId(null);
      } else if (e.key === 'Escape') {
        setSelectedAnnotationId(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [annotating, selectedAnnotationId, annotations]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => {
      const next: Theme = t === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem(THEME_KEY, next);
      } catch {
        /* nothing to do; the choice just will not survive a reload */
      }
      return next;
    });
  }, []);

  const exercise = captured[selectedIndex] ?? null;
  const facts = exercise?.facts ?? null;
  const clip = facts?.clip ?? null;

  /**
   * The open exercise's sets, as the phone counts them: a left and a right
   * take the pipeline paired are one set; any other take is a set of its own.
   */
  const exerciseSets = useMemo(() => {
    const id = captured[selectedIndex]?.id;
    const pairs = session.comparisons.filter((c) => c.exercise === id);
    const indexOf = (path: string | null) => captured.findIndex((c) => c.id === id && c.facts.ref.path === path);
    const sets: { indexes: number[]; comparison: SideComparison | null; side: Side | null }[] = [];
    const placed = new Set<number>();
    captured.forEach((c, i) => {
      if (c.id !== id || placed.has(i)) return;
      // The latest pair a take is in wins, as on the phone.
      const pair = pairs.findLast((p) => p.left.path === c.facts.ref.path || p.right.path === c.facts.ref.path) ?? null;
      const indexes = pair ? [indexOf(pair.left.path), indexOf(pair.right.path)].filter((j) => j >= 0) : [i];
      indexes.forEach((j) => placed.add(j));
      sets.push({ indexes, comparison: pair, side: pair ? null : c.side });
    });
    return sets;
  }, [captured, selectedIndex, session]);
  /** The set the open take belongs to. */
  const setPosition = exerciseSets.findIndex((t) => t.indexes.includes(selectedIndex));
  const comparison = exerciseSets[setPosition]?.comparison ?? null;
  const comparisonTakes = useMemo(() => {
    const at = (path: string | null) => captured.find((c) => c.facts.ref.path === path)?.facts ?? null;
    return comparison ? { left: at(comparison.left.path), right: at(comparison.right.path) } : null;
  }, [captured, comparison]);
  const showCompare = comparing && !!comparisonTakes && !annotationMode;

  // Handle WebGL context loss/restore
  useEffect(() => {
    const handleContextLost = (event: Event) => {
      event.preventDefault();
      console.warn('[MotionReplay] WebGL context lost');
      setWebglContextLost(true);
    };

    const handleContextRestored = () => {
      console.log('[MotionReplay] WebGL context restored');
      setWebglContextLost(false);
    };

    const canvas = stageContainerRef.current?.querySelector('canvas');
    if (canvas) {
      canvas.addEventListener('webglcontextlost', handleContextLost);
      canvas.addEventListener('webglcontextrestored', handleContextRestored);

      return () => {
        canvas.removeEventListener('webglcontextlost', handleContextLost);
        canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      };
    }
    // The canvas mounts with the clip and remounts whenever the captured still gives way to it.
  }, [clip, annotating]);

  const form = facts?.form ?? null;
  // Knee angles read as bend (0° straight) on standing and lying exercises and
  // as θ on sitting ones, on the figure, the panel and the metrics alike.
  const kneeBend = kneeReadsAsBend(exercise?.position ?? '', facts?.analysis?.exercise || exercise?.name || '');
  const analysis = useMemo(() => withKneeAsShown(facts?.analysis ?? null, kneeBend), [facts, kneeBend]);
  /** The working knee's saved angle per frame, for the gauge on the figure. */
  const kneeGauge = useMemo(() => kneeGaugeOf(analysis, kneeBend), [analysis, kneeBend]);
  const display = facts?.display ?? null;
  const reps = useMemo(() => facts?.reps ?? [], [facts]);

  const repDetails: RepDetail[] = useMemo(
    () => (form ? repDetailsFrom(form.frames, reps) : []),
    [form, reps]
  );

  // Range of motion is the digital goniometer exercise (exId 'general'), on
  // any session it appears in. Whether the deeper reach-map panel and figure
  // arc show too comes down to one thing - whether the pipeline wrote a
  // movements.json for this clip - not the session's own program label,
  // which the panel and the floating cards must agree on or one shows the
  // map while the other falls back to the plain readings.
  const isRangeOfMotionClip = exercise?.id === 'general';
  // Progress is for the program's exercises, as the sessions list labels them; an assessment has none.
  const progress =
    !ASSESSMENTS.has(session.program) && exercise && !isRangeOfMotionClip ? (
      <ProgressPanel patientId={session.patientId} exerciseId={exercise.id} exerciseName={exercise.baseName} />
    ) : null;
  const inPanel = (readings: React.ReactNode) => (
    <PanelTabs tab={panelTab} onTab={setPanelTab} progress={progress}>
      {readings}
    </PanelTabs>
  );
  const movements = facts?.movements ?? null;
  const isGoniometerAssessment = isRangeOfMotionClip && !!movements;

  // The app's own goniometer screen is dark; every `sr-*`/`gray-*` class the
  // cards and the map use is already remapped for `data-theme="dark"`
  // (motion.css), so defaulting to it here is the only change needed to
  // match it - the sun icon still lets the physio switch back to light. Not
  // saved to the stored preference, so it doesn't follow them to every other
  // exercise. Done in render (the same reset-on-change pattern as
  // `movementsForReachJoint` above) rather than an effect, since it only
  // ever fires once on the switch into (or out of) a goniometer clip.
  const [wasRangeOfMotionClip, setWasRangeOfMotionClip] = useState(isRangeOfMotionClip);
  if (wasRangeOfMotionClip !== isRangeOfMotionClip) {
    setWasRangeOfMotionClip(isRangeOfMotionClip);
    if (isRangeOfMotionClip) setTheme('dark');
  }

  // A clicked joint's tag prints the phone's corrected angle where the clip
  // has one (display.npz's figure track); the figure's dots are left mint,
  // right amber on every clip (SkeletonOverlay's sideDotColour).
  const pinValueOf = useCallback(
    (key: TripleJointKey, frame: number) =>
      display && clip ? figureValue(display, key, rowOf(display, frame, clip.frameCount)) : null,
    [display, clip]
  );

  // Clicking a joint's own "pin" tooltip computes its own bend/theta angle
  // straight off the bones, independent of movements.json - on a Range of
  // motion clip that can disagree with the card for the same joint (e.g. the
  // tooltip calling a near-zero reading "Extension" while the card, reading
  // the pipeline's own `way`, calls it "Neutral"). Off there, so a click on
  // the body only ever opens that joint's reach map, never a second,
  // possibly-disagreeing label.
  const activeJointPins = isGoniometerAssessment ? undefined : jointPins;
  // The pin hint ("Click a joint...") would point at a feature that's off here.
  const showJointHint = joints && !jointHintSeen && pinnedJoints.length === 0 && !annotationMode && !isGoniometerAssessment;

  // The map open when the replay starts is the joint that moved most, unless
  // it's the neck or trunk, then the first limb joint - reset per clip. Done
  // in render (React's "adjusting state when a prop changes" pattern) rather
  // than an effect, since it's a reset keyed on identity, not a subscription.
  const [movementsForReachJoint, setMovementsForReachJoint] = useState(movements);
  if (movements !== movementsForReachJoint) {
    setMovementsForReachJoint(movements);
    setOpenReachJoint(movements ? defaultOpenReachJoint(movements) : null);
  }

  // The figure draws no arc for a reach joint: that wedge was built for the
  // leg joints' sweeps (knee/hip/ankle, the only ones any figure gauge drew
  // before), and a shoulder or elbow's much wider interior angle draws as a
  // large, ugly wedge rather than a small clean arc. The cards and the map
  // (JointCards, ReachMapCard) are the feature's actual information either
  // way, so the figure just keeps showing whatever it already would.

  /**
   * What the figure reads out: the card being looked at; else display.npz's
   * figure card, as the app shows; else, for a clip without one, the knee -
   * only around each rep's peak bend, toned by that rep's own form quality.
   */
  const figureGauge = useMemo(() => {
    const frames = clip?.frameCount ?? 0;
    const card = display && frames ? display.cards[selectedCard ?? display.figure] : undefined;
    const shown = display && card ? cardGauge(display, card, frames, reps) : null;
    return selectedCard != null
      ? shown
      : (shown ?? kneeFigureGauge(kneeGauge, reps, repDetails.map((d) => d.quality)));
  }, [display, selectedCard, clip, kneeGauge, reps, repDetails]);

  // Both rigs ship joint positions, so angles come with the clip.
  const shownAngles = facts?.angles ?? null;
  const lanes = useMemo(() => laneData(analysis), [analysis]);

  /** The recorded exercises, once each, in session order - the Exercise picker. */
  const exerciseOptions = useMemo(() => {
    const seen = new Map<string, { id: string; name: string; first: number }>();
    captured.forEach((c, i) => {
      if (!seen.has(c.id)) seen.set(c.id, { id: c.id, name: c.baseName, first: i });
    });
    return [...seen.values()];
  }, [captured]);
  /**
   * The exercise list by condition - "Meniscus", or "Meniscus + Anke" for one on
   * both plans - each keeping its place in the session; null when none says.
   */
  const exerciseGroups = useMemo(() => {
    const label = (id: string) => (exerciseConditions[id] ?? []).map((t) => t.name).join(' + ');
    if (!exerciseOptions.some((o) => label(o.id))) return null;
    const groups = new Map<string, { option: (typeof exerciseOptions)[number]; n: number }[]>();
    exerciseOptions.forEach((option, n) => {
      const key = label(option.id) || 'No condition';
      groups.set(key, [...(groups.get(key) ?? []), { option, n }]);
    });
    return [...groups.entries()];
  }, [exerciseOptions, exerciseConditions]);

  /** A different exercise means a different clip: reset the clock and readouts. */
  const selectExercise = useCallback((index: number) => {
    frameRef.current = 0;
    setSelectedIndex(index);
    setCurrentFrame(0);
    setLoopingRep(null);
    setSelectedCard(null);
    setCardLoop(null);
    setPlaying(false);
    // A joint highlighted on a previous exercise's figure must not carry over
    // and override the new one's own highlighting (goniometer or otherwise).
    setActiveHighlight(null);
  }, [setActiveHighlight]);

  const seek = useCallback((frame: number) => {
    frameRef.current = frame;
    setCurrentFrame(Math.round(frame));
  }, []);

  const step = useCallback(
    (delta: number) => {
      if (!clip) return;
      setPlaying(false);
      setCardLoop(null);
      seek(Math.max(0, Math.min(clip.frameCount - 1, Math.round(frameRef.current) + delta)));
    },
    [clip, seek]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Keys typed into the message box or a text label are the physio's, not
      // shortcuts: without this, Space never reached the message.
      if (isTyping(e)) return;
      // Annotating works on one captured frame: Escape lets go of the selected
      // mark (above) rather than closing the replay, and playback keys rest.
      if (annotating) return;
      // Adjusting the view for annotation: Escape goes back to the marks.
      if (e.key === 'Escape') {
        if (adjustingView) setAdjustingView(false);
        else onClose();
        return;
      }
      // Left vs Right keeps its own clock and its own Space.
      if (showCompare) return;
      if (e.key === ' ') {
        e.preventDefault();
        setPlaying((p) => !p);
      }
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, step, annotating, adjustingView, showCompare]);

  const repLoop = loopingRep != null ? reps[loopingRep] : null;
  /** The selected card's frames, for the track to shade. */
  const cardSpan = useMemo(() => {
    const card = selectedCard != null ? display?.cards[selectedCard] : undefined;
    if (!display || !card || !clip) return null;
    const at = (row: number) => frameOf(display, row, clip.frameCount);
    return { start: at(card.start), end: at(card.end), playStart: at(card.playStart), playEnd: at(card.playEnd) };
  }, [display, selectedCard, clip]);
  /** The frames playback repeats: a rep being looped, else a loop card's. */
  const loopRange = useMemo(
    () => (repLoop ? { start: repLoop.startFrame, end: repLoop.endFrame } : cardLoop),
    [repLoop, cardLoop]
  );

  useEffect(() => {
    if (!playing || !clip) return;
    let raf = 0;
    let last = performance.now();

    // Play pressed on a finished clip: start it over rather than stay stuck at the end.
    if (!loopRange && frameRef.current >= clip.frameCount - 1) {
      frameRef.current = 0;
      setCurrentFrame(0);
    }

    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;

      let next = frameRef.current + dt * clip.fps * speed;
      if (loopRange) {
        if (next >= loopRange.end) next = loopRange.start;
      } else if (next >= clip.frameCount) {
        // Loop off: settle on the last frame rather than snapping back.
        if (!loopAll) {
          frameRef.current = clip.frameCount - 1;
          setCurrentFrame(clip.frameCount - 1);
          setPlaying(false);
          return;
        }
        next -= clip.frameCount;
      }
      frameRef.current = next;
      setCurrentFrame((prev) => (Math.round(next) === prev ? prev : Math.round(next)));
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, clip, loopRange, loopAll]);

  /** Jump to a rep and loop it, the way the portal's rep chips behave. */
  const handleRepClick = useCallback(
    (index: number) => {
      const rep = reps[index];
      if (!rep) return;
      setCardLoop(null);
      setLoopingRep(index);
      setPlaying(true);
      seek(rep.startFrame);
    },
    [reps, seek]
  );

  /** "At a glance"'s best-effort jump: a plain seek for a one-off frame, a card-style loop for a rep window. */
  const handleSeekTo = useCallback(
    (frame: number, loop?: { start: number; end: number }) => {
      setLoopingRep(null);
      if (loop) {
        setCardLoop(loop);
        setPlaying(true);
        seek(loop.start);
      } else {
        setCardLoop(null);
        setPlaying(false);
        seek(frame);
      }
    },
    [seek]
  );

  /**
   * Show a reading card on the figure (DISPLAY_VALUES.md "Tapping a card"): a
   * still card pauses on the frame its number was read on; a loop card plays
   * the frames it was measured over. Tapping the shown card again lets it go.
   */
  const handleCardClick = useCallback(
    (index: number) => {
      const card = display?.cards[index];
      if (!card || !clip) return;
      setLoopingRep(null);
      if (index === selectedCard) {
        setSelectedCard(null);
        setCardLoop(null);
        setPlaying(false);
        return;
      }
      setSelectedCard(index);
      const at = (row: number) => frameOf(display, row, clip.frameCount);
      if (card.loop && card.playEnd > card.playStart) {
        // Rows are inclusive; play through the last one before going round.
        setCardLoop({ start: at(card.playStart), end: Math.min(clip.frameCount, at(card.playEnd) + 1) });
        seek(at(card.playStart));
        setPlaying(true);
      } else {
        setCardLoop(null);
        setPlaying(false);
        seek(at(card.frame));
      }
    },
    [display, clip, selectedCard, seek]
  );

  /**
   * The Set picker (`take:all` plays that set through) and the panel's rep clicks (`take:n` loops rep n).
   * Picking a rep in another take opens that take first.
   */
  const chooseRep = useCallback(
    (value: string) => {
      setComparing(false);
      const [takeIndex, which] = value.split(':');
      const index = Number(takeIndex);
      if (index !== selectedIndex) selectExercise(index);
      if (which === 'all') {
        setLoopingRep(null);
        return;
      }
      const repIndex = Number(which);
      const rep = captured[index]?.facts?.reps[repIndex];
      if (!rep) return;
      setCardLoop(null);
      setLoopingRep(repIndex);
      setPlaying(true);
      seek(rep.startFrame);
    },
    [captured, selectedIndex, selectExercise, seek]
  );

  /** A set from the Set picker or Previous / Next set: a left and right pair opens side by side. */
  const chooseSet = useCallback(
    (position: number) => {
      const set = exerciseSets[position];
      if (!set) return;
      if (!set.comparison) return chooseRep(`${set.indexes[0]}:all`);
      if (!set.indexes.includes(selectedIndex) && set.indexes.length) selectExercise(set.indexes[0]);
      setComparing(true);
      setPlaying(false);
    },
    [exerciseSets, selectedIndex, selectExercise, chooseRep]
  );

  /** The 3D view as a still image, or null (with the reason shown) when it cannot be read. */
  const captureStage = useCallback((): string | null => {
    const webglCanvas = stageContainerRef.current?.querySelector('canvas');
    if (!webglCanvas) {
      alert('No 3D canvas found. Please wait for the model to load.');
      return null;
    }
    try {
      /*
       * The joint tags (and the knee's) are page elements laid over the 3D
       * canvas, not part of it, so they are redrawn onto the capture where
       * they sit - otherwise the patient would get the frame without them.
       */
      const out = document.createElement('canvas');
      out.width = webglCanvas.width;
      out.height = webglCanvas.height;
      const ctx = out.getContext('2d');
      if (!ctx) throw new Error('Could not create canvas context');
      ctx.drawImage(webglCanvas, 0, 0);
      const box = webglCanvas.getBoundingClientRect();
      const k = box.width ? out.width / box.width : 1;
      stageContainerRef.current?.querySelectorAll<HTMLElement>('[data-stage-tag]').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') return;
        const text = [...el.childNodes]
          .map((n) => n.textContent?.trim())
          .filter(Boolean)
          .join(' ');
        if (!text) return;
        // Every tag on the figure now wears the same dark glass look, pinned or not.
        ctx.font = `600 ${13 * k}px Inter, ui-sans-serif, system-ui, sans-serif`;
        const padX = 8 * k;
        const x = (r.left - box.left) * k;
        const y = (r.top - box.top) * k;
        const h = r.height * k;
        const w = Math.max(r.width * k, ctx.measureText(text).width + padX * 2);
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, h / 2);
        ctx.fillStyle = 'rgba(10, 28, 21, 0.78)';
        ctx.fill();
        ctx.lineWidth = Math.max(1, k);
        ctx.strokeStyle = 'rgba(126, 209, 168, 0.6)';
        ctx.stroke();
        ctx.fillStyle = '#7ed1a8';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, x + padX, y + h / 2);
      });
      const dataUrl = out.toDataURL('image/png');
      if (!dataUrl || dataUrl.length < 100) throw new Error('Captured image is empty or too small');
      return dataUrl;
    } catch (error) {
      console.error('Failed to capture frame:', error);
      alert('Could not capture the 3D frame. Please try again.');
      return null;
    }
  }, []);

  // Annotation handlers
  const handleToggleAnnotationMode = useCallback(() => {
    if (!annotationMode) {
      // Entering annotation mode - capture the current 3D frame
      const dataUrl = captureStage();
      if (!dataUrl) return;
      setPlaying(false);
      setCapturedFrame(dataUrl);
      setAnnotationMode(true);
    } else {
      // Exiting annotation mode
      setAnnotationMode(false);
      setAdjustingView(false);
      setActiveTool('cursor');
      dispatchMarks({ type: 'reset' });
      setSelectedAnnotationId(null);
      setAnnotationMessage('');
      setCapturedFrame(null);
    }
  }, [annotationMode, captureStage]);

  /**
   * Annotate from the view the physio has turned the model to. Marks sit on
   * the old picture, so they would no longer line up: ask before clearing them.
   */
  const handleUseThisView = useCallback(() => {
    if (
      annotations.length &&
      !window.confirm(
        `Annotate this view instead? Your ${annotations.length} mark${annotations.length === 1 ? '' : 's'} on the previous view will be cleared.`
      )
    ) {
      return;
    }
    const dataUrl = captureStage();
    if (!dataUrl) return;
    setPlaying(false);
    setCapturedFrame(dataUrl);
    dispatchMarks({ type: 'reset' });
    setSelectedAnnotationId(null);
    setAdjustingView(false);
  }, [annotations.length, captureStage]);

  const handleSendAnnotation = useCallback(async () => {
    if (!exercise || !annotationMessage.trim()) {
      setSendToast({ ok: false, message: 'Add a message before sending.' });
      return;
    }

    if (!capturedFrame) {
      setSendToast({ ok: false, message: 'No annotated frame to send.' });
      return;
    }

    setAnnotateBusy('send');
    setSendToast({ ok: true, message: `Sending to ${session.patient}…` });
    // First send: ask for the OS-level notification permission, right on this
    // click (browsers refuse a prompt that isn't tied to a user gesture) - so
    // "sent" also pops up outside the browser tab, not just this page's toast.
    if (!isPushNotificationEnabled()) {
      const permission = await requestNotificationPermission();
      if (permission === 'granted') setPushNotificationEnabled(true);
    }
    try {
      // Create a composite canvas with the captured frame and annotations
      const compositeCanvas = document.createElement('canvas');
      const ctx = compositeCanvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not create canvas context');
      }

      // Load the captured frame as an image
      const img = new Image();
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = capturedFrame;
      });

      // Set canvas size to match the image
      compositeCanvas.width = img.width;
      compositeCanvas.height = img.height;

      // Draw the captured frame
      ctx.drawImage(img, 0, 0);

      // The marks on top, drawn by the same code as the canvas. The frame is
      // usually larger than it was shown, so widths and text scale with it.
      const shownWidth = annotationImageContainerRef.current?.clientWidth || img.width;
      const scale = img.width / shownWidth;
      annotations.forEach((ann) => drawAnnotation(ctx, ann, img.width, img.height, scale));

      // Convert composite canvas to data URL
      const imageDataUrl = compositeCanvas.toDataURL('image/png');

      // Import the server action dynamically
      const { sendAnnotatedFrame } = await import('@/app/dashboard/physio/sessions/annotation-actions');

      // Send to patient (physio info is retrieved server-side from auth session)
      const result = await sendAnnotatedFrame(
        session.patientId,
        session.sessionId,
        exercise.id,
        imageDataUrl,
        annotationMessage,
        annotations,
        false,
        notifyOnSend
      );

      if (result.ok) {
        setSendToast({ ok: true, message: `✓ Sent to ${session.patient}! They'll see it in Messages.` });
        // Reset and exit annotation mode
        dispatchMarks({ type: 'reset' });
        setSelectedAnnotationId(null);
        setAnnotationMessage('');
        setAnnotationMode(false);
        setCapturedFrame(null);
      } else {
        setSendToast({ ok: false, message: `Could not send the annotation: ${result.error}` });
      }
    } catch (error) {
      console.error('Error sending annotation:', error);
      setSendToast({ ok: false, message: 'Could not send the annotation. Please try again.' });
    } finally {
      setAnnotateBusy(null);
    }
  }, [exercise, annotations, annotationMessage, capturedFrame, session, notifyOnSend]);

  const handleUndo = useCallback(() => {
    dispatchMarks({ type: 'undo' });
    setSelectedAnnotationId(null);
  }, []);

  const handleRedo = useCallback(() => {
    dispatchMarks({ type: 'redo' });
    setSelectedAnnotationId(null);
  }, []);

  const handleClearAnnotations = useCallback(() => {
    dispatchMarks({ type: 'commit', next: [] });
    setSelectedAnnotationId(null);
  }, []);

  const commitMarks = useCallback((next: AnnotationDraft[]) => dispatchMarks({ type: 'commit', next }), []);

  /** The selected mark, whose style the toolbar shows and edits. */
  const selectedMark = annotations.find((a) => a.id === selectedAnnotationId) ?? null;

  /**
   * A toolbar change: it sets the style for new marks and, when a mark is
   * selected, restyles that mark too. A slider drag is one undo step.
   */
  const restyle = useCallback(
    (patch: Partial<AnnotationDraft>, applies: (a: AnnotationDraft) => boolean) => {
      if (!selectedMark || !applies(selectedMark)) return;
      dispatchMarks({
        type: 'commit',
        next: annotations.map((a) => (a.id === selectedMark.id ? { ...a, ...patch } : a)),
        mergeKey: `${selectedMark.id}:${Object.keys(patch).join()}`,
      });
    },
    [annotations, selectedMark]
  );


  const fps = clip?.fps ?? 30;
  const frameCount = clip?.frameCount ?? 0;
  const maxFrame = Math.max(1, frameCount - 1);

  const workingSide = analysis?.report.workingSide ?? null;

  /**
   * The joint this exercise is judged by, live at the playhead: the working
   * leg's corrected figure track, the number on the figure and in Angles. A
   * clip analysed before those tracks (10 Nov) has only the analysis trace.
   */
  const metricPill = useMemo(() => {
    const key = analysis?.report.jointPriority?.major?.[0];
    const range = key ? analysis?.report.ranges?.[key] : null;
    if (!key || !range) return null;
    const side = workingSide === 'left' || workingSide === 'right' ? workingSide : null;
    const corrected =
      display?.figureTracks.length && clip && side
        ? figureValue(display, sideKey(key, side), rowOf(display, currentFrame, clip.frameCount))
        : undefined;
    const value = corrected === undefined ? range.trace?.[currentFrame] : corrected;
    if (value == null || !Number.isFinite(value)) return null;
    return `${key.replace(/_/g, ' ')} ${value.toFixed(0)}${degOrUnit(range.unit)}`;
  }, [analysis, currentFrame, display, clip, workingSide]);

  /** The left/right angle table (display.npz), for the floating joint cards and the panel's full table. */
  const angleTable = useMemo(() => (display ? buildAngleTable(display) : null), [display]);

  /**
   * The exercise's key joints, lit up on the figure the whole clip - the
   * app's own jointIndicator highlight, not just the gauge's one working
   * joint or a joint the reviewer has clicked. The union of the angle
   * table's own joints (display.npz - knee, hip, ankle, ...) and the
   * pipeline's "major check point" list (analysis.json), so a clip with
   * either - or only one of the two files - still lights up correctly.
   */
  const highlightedJoints = useMemo(() => {
    const out = new Set<TripleJointKey>();
    const add = (name: string) => {
      const pair = JOINT_SIDES[name];
      if (pair) {
        out.add(pair.left);
        out.add(pair.right);
      }
    };
    // The app's own goniometer screen lights up every limb joint it measured
    // at once, the whole clip - not just the one whose card or map is open.
    if (isGoniometerAssessment) {
      for (const m of movements?.maps ?? []) add(m.joint);
      return [...out];
    }
    for (const row of angleTable?.rows ?? []) add(row.joint);
    for (const key of analysis?.report.jointPriority?.major ?? []) add(key);
    return [...out];
  }, [angleTable, analysis, isGoniometerAssessment, movements]);
  const [showAngleCards, setShowAngleCards] = useState(true);
  const angleRow = display && clip ? rowOf(display, currentFrame, clip.frameCount) : currentFrame;
  const eyeLabel = `${showAngleCards ? 'Hide' : 'Show'} ${isRangeOfMotionClip ? 'the joint angle cards' : 'the Angles section'}`;

  // activeHighlight/setActiveHighlight declared further up, by openReachJoint.
  const activeJoint = activeHighlight ? GENERIC_OF[activeHighlight] ?? null : null;
  // The Angles readings lit: the joint picked there, and the one labelled on the figure.
  const anglesLit = useMemo(
    () => [activeHighlight, ...pinnedJoints].flatMap((k) => (k && GENERIC_OF[k] ? [GENERIC_OF[k]!] : [])),
    [activeHighlight, pinnedJoints]
  );
  const handleJointClick = useCallback(
    (joint: string, side: 'left' | 'right') => {
      const key = JOINT_SIDES[joint]?.[side];
      if (!key) return;
      // On a goniometer assessment, a tap on the body just opens that joint's
      // reach map - `highlightedJoints` already follows it and lights both
      // sides, so narrowing `activeHighlight` to the one side tapped would
      // only fight that (and, once set, keep overriding it even for a card
      // tapped afterwards instead of a body click).
      if (isGoniometerAssessment) {
        if (movements?.maps.some((m) => m.joint === joint)) {
          setOpenReachJoint({ joint: joint as OpenReachJoint['joint'], side });
        }
        return;
      }
      setActiveHighlight((cur) => (cur === key ? null : key));
    },
    [isGoniometerAssessment, movements, setActiveHighlight]
  );

  return (
    <div
      className={`motion-tokens motion-root ${
        inline ? 'relative h-[calc(100vh-150px)] min-h-[680px]' : 'fixed inset-0 z-50'
      }`}
      data-theme={theme}
    >
      {!inline && <div className="absolute inset-0 bg-black/50" onClick={onClose} />}

      <div
        className={`absolute ${
          inline ? 'inset-0' : 'inset-2 md:inset-6 lg:inset-10 overflow-hidden rounded-2xl shadow-2xl'
        }`}
        style={inline ? undefined : { background: 'var(--surface)', borderRadius: 20, border: '1px solid var(--border)' }}
        role={inline ? undefined : 'dialog'}
        aria-label="Motion replay"
      >
        {/* In the page: a page header, then the stage and the analysis as two cards. */}
        <div className={`m-shell ${inline ? 'm-shell-page' : ''}`}>
          {/* ------------------------------------------------ topbar */}
          <header className={`m-topbar ${inline ? 'm-topbar-page' : ''}`}>
            {inline ? (
              <div className="m-page-title">
                <h1>
                  {exercise?.baseName ?? 'Session'}
                  {sessionLabel ? ` — ${sessionLabel}` : ''}
                </h1>
                <p>
                  {session.patient} ·{' '}
                  {session.start.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })},{' '}
                  {session.start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  {showCompare
                    ? ' · left and right'
                    : facts
                      ? ` · ${facts.reps.length} rep${facts.reps.length === 1 ? '' : 's'} captured`
                      : ''}
                </p>
              </div>
            ) : (
            <div className="m-brand">
              <span className="m-mark">
                <Activity size={16} />
              </span>
              <span className="m-brand-txt">
                <b>{session.patient}</b>
                <span>
                  {session.start.toLocaleDateString(undefined, {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  })}
                  {' · '}
                  {session.exercises.length} exercises
                </span>
              </span>
            </div>
            )}

            <span className="m-divider" />

            <label className="m-field">
              <span>Exercise</span>
              <span className="m-select-wrap">
                <select
                  className="m-select"
                  value={exercise?.id ?? ''}
                  onChange={(e) => {
                    const option = exerciseOptions.find((o) => o.id === e.target.value);
                    if (!option) return;
                    selectExercise(option.first);
                    setComparing(true);
                  }}
                  disabled={captured.length === 0}
                >
                  {captured.length === 0 ? (
                    <option value="">No recordings</option>
                  ) : exerciseGroups ? (
                    exerciseGroups.map(([label, options]) => (
                      <optgroup key={label} label={label}>
                        {options.map(({ option: o, n }) => (
                          <option key={o.id} value={o.id}>
                            {n + 1}. {o.name}
                          </option>
                        ))}
                      </optgroup>
                    ))
                  ) : (
                    exerciseOptions.map((o, n) => (
                      <option key={o.id} value={o.id}>
                        {n + 1}. {o.name}
                      </option>
                    ))
                  )}
                </select>
              </span>
            </label>

            {exercise && !!exerciseConditions[exercise.id]?.length && (
              <span
                className="m-field"
                title={exerciseConditions[exercise.id].length > 1 ? 'On both plans: one take counts for each.' : undefined}
              >
                <span>For</span>
                <span className="m-chip">
                  {exerciseConditions[exercise.id].map((t) => (
                    <span key={t.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <span style={{ width: 8, height: 8, borderRadius: 999, background: conditionColour(t) }} />
                      {t.name}
                    </span>
                  ))}
                </span>
              </span>
            )}

            <label className="m-field">
              <span>Set</span>
              <span className="m-select-wrap">
                {/* Whole sets only; a single rep is still looped by clicking it in the panel.
                    A left and right pair is one set, shown side by side; one side opened on
                    its own (its panel's expand button) is listed only while it is open. */}
                <select
                  className="m-select"
                  value={comparison && !showCompare ? 'alone' : String(setPosition)}
                  onChange={(e) => e.target.value !== 'alone' && chooseSet(Number(e.target.value))}
                  disabled={!exerciseSets.length}
                >
                  {exerciseSets.map((t, n) => {
                    const reps = t.indexes.length === 1 ? (captured[t.indexes[0]]?.facts.reps.length ?? 0) : null;
                    return (
                      <option key={n} value={n}>
                        Set {n + 1}
                        {t.side ? ` · ${t.side === 'left' ? 'Left' : 'Right'} leg` : ''}
                        {!t.comparison && reps != null ? ` · ${reps} rep${reps === 1 ? '' : 's'}` : ''}
                      </option>
                    );
                  })}
                  {comparison && !showCompare && (
                    <option value="alone">
                      Set {setPosition + 1} · {exercise?.side === 'right' ? 'Right' : 'Left'} leg on its own
                    </option>
                  )}
                </select>
              </span>
            </label>

            {exercise && (
              <span className="m-field">
                <span>Protocol</span>
                <span className="m-chip">
                  {exercise.focus}
                  {facts && (
                    <>
                      <span style={{ color: 'var(--border-2)' }}>|</span>
                      {positionLabel(facts.posture)}
                    </>
                  )}
                </span>
              </span>
            )}

            <span className="m-spacer" />

            {inline && (
              <>
                <button
                  className="m-tool m-tool-outline"
                  onClick={() => chooseSet(setPosition - 1)}
                  disabled={setPosition <= 0}
                  title="Play the set before"
                >
                  Previous set
                </button>
                <button
                  className="m-tool m-tool-outline"
                  onClick={() => chooseSet(setPosition + 1)}
                  disabled={setPosition < 0 || setPosition + 1 >= exerciseSets.length}
                  title="Play the next set"
                >
                  Next set
                </button>
              </>
            )}

            <button
              className="m-tool"
              onClick={handleToggleAnnotationMode}
              disabled={!clip || showCompare}
              title={showCompare ? "Open one side with its panel's expand button to annotate it" : clip ? (annotationMode ? 'Exit annotation mode' : 'Annotate and send to patient') : 'No clip to annotate'}
              style={{
                opacity: clip && !showCompare ? 1 : 0.45,
                background: annotationMode ? 'var(--caution)' : 'var(--brand)',
                color: 'white',
                fontWeight: 600
              }}
            >
              {annotationMode ? <X size={15} /> : <Pencil size={15} />}
              {annotationMode ? 'Exit Annotate' : 'Annotate and send'}
            </button>
            <button className="m-tool" onClick={toggleTheme} title="Toggle light / dark">
              <Sun size={15} />
            </button>
            {!inline && (
              <button className="m-tool" onClick={onClose} aria-label="Close">
                <X size={16} />
              </button>
            )}
          </header>

          {showCompare && comparison && comparisonTakes ? (
            <SideCompare
              key={`${comparison.left.path}|${comparison.right.path}`}
              comparison={comparison}
              takes={comparisonTakes}
              loading={!session.clipsLoaded}
              position={exercise?.position ?? ''}
              name={exercise?.baseName ?? ''}
              theme={theme}
              onOpenTake={(side) => {
                const i = captured.findIndex((c) => c.facts.ref.path === comparison[side].path);
                if (i >= 0) chooseRep(`${i}:all`);
              }}
              panel={inPanel}
            />
          ) : (
          <>
          {/* ------------------------------------------------- stage */}
          <main className="m-stage">
            <div className="m-canvas-host" style={{ position: 'relative' }}>
              {facts && clip ? (
                <>
                  {/* Show captured frame when in annotation mode, otherwise show live 3D viewer */}
                  {annotating && capturedFrame ? (
                    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
                      <img
                        src={capturedFrame}
                        alt="Captured 3D frame for annotation"
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'contain',
                          display: 'block'
                        }}
                      />
                    </div>
                  ) : webglContextLost ? (
                    /* WebGL Context Lost Error */
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        height: '100%',
                        background: 'var(--surface-2)',
                        color: 'var(--ink)',
                        padding: '2rem',
                        textAlign: 'center',
                      }}
                    >
                      <AlertTriangle size={48} style={{ marginBottom: '1rem', color: 'var(--caution)' }} />
                      <h3 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                        3D Viewer Unavailable
                      </h3>
                      <p style={{ marginBottom: '1.5rem', color: 'var(--ink-3)', maxWidth: '400px' }}>
                        The 3D graphics context was lost. This can happen when your GPU runs out of memory or the browser tab was in the background for too long.
                      </p>
                      <div style={{ display: 'flex', gap: '0.75rem' }}>
                        <button
                          onClick={() => window.location.reload()}
                          className="m-tool"
                          style={{ background: 'var(--brand)', color: 'white', fontWeight: 600 }}
                        >
                          Reload Page
                        </button>
                        <button
                          onClick={onClose}
                          className="m-tool"
                        >
                          Close Viewer
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      ref={stageContainerRef}
                      style={{ position: 'relative', width: '100%', height: '100%' }}
                    >
                      {facts.rig === 'mhr' ? (
                        <MhrStage
                          clip={facts.clip}
                          frameRef={frameRef}
                          trails={trails}
                          gauge={figureGauge}
                          showJoints={joints}
                          view={view}
                          pins={activeJointPins}
                          theme={theme}
                          highlighted={highlightedJoints}
                          pinValueOf={pinValueOf}
                          activeHighlight={activeHighlight}
                          onHighlightChange={setActiveHighlight}
                        />
                      ) : (
                        <SmplxStage
                          clip={facts.clip}
                          frameRef={frameRef}
                          trails={trails}
                          gauge={figureGauge}
                          showJoints={joints}
                          view={view}
                          pins={activeJointPins}
                          theme={theme}
                          highlighted={highlightedJoints}
                          pinValueOf={pinValueOf}
                          activeHighlight={activeHighlight}
                          onHighlightChange={setActiveHighlight}
                        />
                      )}
                    </div>
                  )}

                  {/* Range of motion: the patient app's own cards, floating on the
                      figure exactly as it shows them - a column either side, the
                      neck's and the trunk's under the body. Tapping one opens its
                      map in the panel. Every other exercise reads its angles in the
                      panel's Angles section instead. */}
                  {isRangeOfMotionClip && movements && showAngleCards && !annotationMode && (
                    <JointCards movements={movements} frame={currentFrame} open={openReachJoint} onOpen={setOpenReachJoint} />
                  )}

                  {/* Adjusting the view: the live model, then capture it to annotate */}
                  {annotationMode && adjustingView && (
                    <div className="absolute left-1/2 top-3 -translate-x-1/2" style={{ zIndex: 100 }}>
                      <div className="flex items-center gap-3 rounded-lg border border-sr-line bg-white px-3 py-2 shadow-lg">
                        <span className="text-xs text-sr-body">
                          <b className="text-sr-ink">Adjust the view.</b> Drag to rotate, scroll to zoom, or pick a view
                          or frame below.
                        </span>
                        <button
                          onClick={() => setAdjustingView(false)}
                          className="rounded px-2.5 py-1.5 text-xs font-medium text-sr-muted hover:bg-sr-shelf hover:text-sr-ink"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={handleUseThisView}
                          className="flex items-center gap-1.5 rounded bg-sr-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-sr-primary/90"
                        >
                          <Camera size={14} /> Use this view
                        </button>
                      </div>
                    </div>
                  )}

                  {/* HUD controls */}
                  {/* Hidden while marking up: the frame counter, side and angle pills
                      would read as part of the annotation. */}
                  <div className="m-hud" style={annotating ? { display: 'none' } : undefined}>
                    {showJointHint && (
                      <div className="m-hud-top">
                        <span className="m-hint">
                          <MousePointerClick size={13} />
                          Click a joint on the figure to pin its angle
                          <button
                            type="button"
                            className="m-hint-close"
                            onClick={dismissJointHint}
                            aria-label="Dismiss hint"
                          >
                            <X size={12} />
                          </button>
                        </span>
                      </div>
                    )}
                    {/* The goniometer's cards on the figure; every other exercise's Angles section in the panel. */}
                    {(angleTable || !isRangeOfMotionClip) && (
                      <div className="m-hud-tr">
                        <button
                          type="button"
                          onClick={() => setShowAngleCards((v) => !v)}
                          title={eyeLabel}
                          aria-label={eyeLabel}
                          aria-pressed={showAngleCards}
                          className={`m-angle-eye ${showAngleCards ? 'on' : ''}`}
                        >
                          {showAngleCards ? <Eye size={15} /> : <EyeOff size={15} />}
                        </button>
                      </div>
                    )}
                    <div className="m-hud-bl">
                      {/* The frame counter sits where the ankle cards do on a Range of
                          motion clip - freed up for them while the eye is on. */}
                      {!(isRangeOfMotionClip && showAngleCards) && (
                        <span className="m-pill m-mono">
                          <b>{currentFrame}</b> / {maxFrame}
                        </span>
                      )}
                      {workingSide && <span className="m-pill">{workingSide} side</span>}
                      {metricPill && <span className="m-pill">{metricPill}</span>}
                      {joints && !isGoniometerAssessment && pinnedJoints.length > 0 && (
                        <button
                          type="button"
                          className="m-pill"
                          onClick={() => setPinnedJoints([])}
                          title="Remove the joint label"
                        >
                          Joint label · <b>Clear</b>
                        </button>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className="m-stage-empty">
                  <b>No motion for this set</b>
                  <span>This session has no captured movement to replay.</span>
                </div>
              )}
            </div>

            {/* --------------------------------------- transport */}
            {/* While marking up, the frame is fixed; the timeline and playback
                come back when adjusting the view. */}
            {!annotating && (
              <div className="m-transport">
              {/* The app's own transport is just a play button, one scrub line
                  and a speed badge - the review tool's extra controls (step
                  frame, keypoints/trajectory/loop, four speeds) are its own,
                  not something a goniometer recording needs. */}
              {!isRangeOfMotionClip && (
                <div className="m-track-labels">
                  {lanes.hasData ? (
                    TIERS.map((tier) => (
                      <span key={tier}>
                        <i style={{ background: `var(${TIER_META[tier].token})` }} />
                        {TIER_META[tier].label}
                      </span>
                    ))
                  ) : (
                    <span>
                      <i style={{ background: 'var(--brand)' }} />
                      Left knee
                      <i style={{ background: 'var(--note)', marginLeft: 14 }} />
                      Right knee
                    </span>
                  )}
                  <span className="m-spacer" />
                  {selectedCard !== null && display?.cards[selectedCard] && loopingRep === null ? (
                    <span style={{ color: 'var(--brand)' }}>
                      {cardLoop ? 'Playing' : 'Showing'} {display.cards[selectedCard].label.toLowerCase()}
                      <button
                        onClick={() => handleCardClick(selectedCard)}
                        style={{ marginLeft: 8, color: 'var(--brand)', textDecoration: 'underline' }}
                      >
                        Let go
                      </button>
                    </span>
                  ) : loopingRep !== null ? (
                    <span style={{ color: 'var(--brand)' }}>
                      Looping rep {loopingRep + 1}
                      <button
                        onClick={() => setLoopingRep(null)}
                        style={{ marginLeft: 8, color: 'var(--brand)', textDecoration: 'underline' }}
                      >
                        Exit loop
                      </button>
                    </span>
                  ) : (
                    <span>Click or drag the track to scrub</span>
                  )}
                </div>
              )}

              <MotionTimeline
                lanes={lanes}
                angles={shownAngles}
                frameCount={frameCount}
                currentFrame={currentFrame}
                theme={theme}
                onSeek={(frame) => {
                  setLoopingRep(null);
                  setCardLoop(null);
                  seek(frame);
                }}
                span={cardSpan}
              />

              <div className="m-controls">
                <button
                  className="m-play"
                  onClick={() => setPlaying((p) => !p)}
                  title={playing ? 'Pause (Space)' : 'Play (Space)'}
                >
                  {playing ? <Pause size={19} /> : <Play size={19} />}
                </button>
                <button className="m-step" onClick={() => step(-1)} title="Previous frame (Left arrow)">
                  <SkipBack size={15} />
                </button>
                <button className="m-step" onClick={() => step(1)} title="Next frame (Right arrow)">
                  <SkipForward size={15} />
                </button>

                <span className="m-readout">
                  {isRangeOfMotionClip ? (
                    <>
                      {formatClockTime(currentFrame / fps)} / {formatClockTime(maxFrame / fps)}
                    </>
                  ) : (
                    <>
                      <b>{currentFrame}</b> / {maxFrame} &middot; {(currentFrame / fps).toFixed(2)} s
                    </>
                  )}
                </span>

                <span className="m-spacer" />

                <Switch
                  on={joints}
                  onClick={() => setJoints((v) => !v)}
                  title="Show the keypoints over the mesh"
                >
                  Keypoints
                </Switch>
                <Switch
                  on={trails}
                  onClick={() => setTrails((v) => !v)}
                  title="Trace each joint's trajectory through the clip"
                >
                  <Route size={12} />
                  Trajectory
                </Switch>
                <Switch on={loopAll} onClick={() => setLoopAll((v) => !v)} title="Loop playback">
                  Loop
                </Switch>

                <div className="m-chipset">
                  {PLAYBACK_SPEEDS.map((s) => (
                    <button key={s} className={speed === s ? 'on' : ''} onClick={() => setSpeed(s)}>
                      {s}&times;
                    </button>
                  ))}
                </div>
              </div>
            </div>
            )}
          </main>

          {/* ------------------------------------------------- panel */}
          {!annotationMode && (
            <aside className="m-panel">
            {inPanel(
            <>
              {facts && !isRangeOfMotionClip && showAngleCards && (
                <AnglesPanel
                  left={display}
                  right={display}
                  leftRow={angleRow}
                  rightRow={angleRow}
                  active={anglesLit}
                  onPick={handleJointClick}
                />
              )}
              {facts?.ref.log && <PatientLogPanel log={facts.ref.log} />}

              {/* The pipeline's own kinematics where it wrote them; the
                  browser-derived panels only for takes modelled before it. */}
              {analysis ? (
                <AnalysisPanel
                  analysis={analysis}
                  currentFrame={currentFrame}
                  fps={fps}
                  onRepClick={handleRepClick}
                  hideScoreHeader
                  display={display}
                  frameCount={frameCount}
                  selectedCard={selectedCard}
                  onSelectCard={handleCardClick}
                  onSeek={handleSeekTo}
                  activeJoint={activeJoint}
                  onJointClick={handleJointClick}
                  // The eye toggle is the one switch for every joint-angle reading - off,
                  // the panel falls back to the plain readings it always showed, same as
                  // the floating cards disappearing from the figure.
                  movements={isGoniometerAssessment && showAngleCards ? movements : null}
                  openReachJoint={openReachJoint}
                />
              ) : exercise ? (
                <>
                  <RepsOverviewPanel
                    totalReps={reps.length}
                    goodReps={repDetails.filter((r) => r.quality === 'good').length}
                    poorReps={repDetails.filter((r) => r.quality === 'poor').length}
                    analysed={repDetails.some((r) => r.hasData)}
                  />

                  {form && (
                    <FormAnalysisPanel
                      form={form}
                      show={showConstraints}
                      onToggle={() => setShowConstraints((v) => !v)}
                      focus={exercise.focus}
                    />
                  )}

                  <KinematicsTab
                    reps={reps}
                    repDetails={repDetails}
                    angles={shownAngles}
                    frameCount={frameCount}
                    fps={fps}
                    duration={clip?.duration ?? 0}
                    currentFrame={currentFrame}
                    onRepClick={handleRepClick}
                  />

                  <RepAnalysisPanel repDetails={repDetails} angles={shownAngles} isLoading={!clip} />
                </>
              ) : null}
            </>
            )}
          </aside>
          )}
          </>
          )}
        </div>

        {annotating && capturedFrame && (
          <AnnotateDialog
            patientName={session.patient}
            subtitle={[
              exercise?.baseName ?? 'Exercise',
              // The rep the captured frame falls in, when it falls in one.
              (() => {
                const n = reps.findIndex((r) => currentFrame >= r.startFrame && currentFrame < r.endFrame);
                return n >= 0 ? `rep ${n + 1}` : null;
              })(),
              `frame ${currentFrame + 1} of ${frameCount}`,
            ]
              .filter(Boolean)
              .join(' · ')}
            chip={[`Frame ${currentFrame + 1}`, metricPill].filter(Boolean).join(' · ')}
            frame={capturedFrame}
            containerRef={annotationImageContainerRef}
            frameAspect={frameAspect}
            onFrameLoad={setFrameAspect}
            annotations={annotations}
            onChange={commitMarks}
            selected={selectedMark}
            onSelect={setSelectedAnnotationId}
            tool={activeTool}
            onToolChange={setActiveTool}
            color={activeColor}
            onColorChange={(color) => {
              setActiveColor(color);
              restyle({ color }, () => true);
            }}
            lineWidth={lineWidth}
            onLineWidthChange={(width) => {
              setLineWidth(width);
              restyle({ lineWidth: width }, (a) => a.type !== 'text');
            }}
            fontSize={fontSize}
            onFontSizeChange={(size) => {
              setFontSize(size);
              restyle({ fontSize: size }, (a) => a.type === 'text');
            }}
            arrowStyle={selectedMark?.type === 'arrow' ? (selectedMark.arrowStyle ?? 'straight') : arrowStyle}
            onArrowStyleChange={(style) => {
              setArrowStyle(style);
              // A curved arrow needs a bend to drag; start it off the middle.
              restyle(
                style === 'curved' && selectedMark?.start && selectedMark.end && !selectedMark.controlPoint
                  ? {
                      arrowStyle: style,
                      controlPoint: {
                        x: (selectedMark.start.x + selectedMark.end.x) / 2 - (selectedMark.end.y - selectedMark.start.y) * 0.2,
                        y: (selectedMark.start.y + selectedMark.end.y) / 2 + (selectedMark.end.x - selectedMark.start.x) * 0.2,
                      },
                    }
                  : { arrowStyle: style },
                (a) => a.type === 'arrow'
              );
            }}
            arrowHeadType={arrowHeadType}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onClear={handleClearAnnotations}
            onDeleteSelected={() => {
              if (!selectedMark) return;
              commitMarks(annotations.filter((a) => a.id !== selectedMark.id));
              setSelectedAnnotationId(null);
            }}
            canUndo={marks.past.length > 0}
            canRedo={marks.future.length > 0}
            currentFrame={currentFrame}
            fps={fps}
            message={annotationMessage}
            onMessageChange={setAnnotationMessage}
            busy={annotateBusy}
            notify={notifyOnSend}
            onNotifyChange={setNotifyOnSend}
            onSend={handleSendAnnotation}
            onChangeView={() => {
              setSelectedAnnotationId(null);
              setAdjustingView(true);
            }}
            onClose={handleToggleAnnotationMode}
          />
        )}
      </div>

      {sendToast && (
        <div className="pointer-events-none fixed inset-0 z-100 flex flex-col items-end justify-start p-6">
          <div
            className={`pointer-events-auto flex max-w-sm items-start gap-2.5 rounded-lg px-4 py-3 text-white shadow-xl ${
              sendToast.ok ? 'bg-[#15532D]' : 'bg-[#7A1F1F]'
            }`}
            role="alert"
            aria-live="polite"
          >
            {sendToast.ok ? <Check size={16} className="mt-0.5 shrink-0" /> : <AlertCircle size={16} className="mt-0.5 shrink-0" />}
            <p className="text-sm font-medium">{sendToast.message}</p>
            <button
              type="button"
              onClick={() => setSendToast(null)}
              className="ml-1 shrink-0 rounded p-0.5 text-white/80 transition-opacity hover:text-white"
              aria-label="Dismiss"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
