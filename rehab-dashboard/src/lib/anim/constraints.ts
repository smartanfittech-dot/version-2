/**
 * Constraint (form analysis) parsing
 *
 * Each clip ships a `constraint_output.jsonl` — one row per analysed frame. Two
 * shapes appear in the wild:
 *
 *   {frame_id, exercise_name, correct_posture: ["L Elbow close to body"],
 *                             incorrect_posture: ["Spine leaning forward"]}
 *   {frame_id, exercise_name, correct_posture: [{posture, risk}],
 *                             incorrect_posture: [{posture, risk}], frame_risk}
 *
 * Both normalise to the same rows here. A clip whose pipeline failed emits
 * `{"error": ...}` instead, which we surface rather than fake.
 *
 * Form score matches the portal: passing checks over all checks, so
 * 3 passing + 2 wrong = 60/100.
 */

export type Risk = 'low' | 'moderate' | 'high';

export interface PostureCheck {
  posture: string;
  risk: Risk;
}

export interface ConstraintFrame {
  frameId: number;
  correct: PostureCheck[];
  incorrect: PostureCheck[];
  risk: Risk;
}

export interface FormAnalysis {
  exercise: string | null;
  /** null when the pipeline reported an error for this clip. */
  error: string | null;
  frames: ConstraintFrame[];
  /** 0-100. */
  score: number;
  /** Distinct failing checks, most frequent first. */
  wrongPosture: { posture: string; risk: Risk; frames: number }[];
  /** Distinct passing checks. */
  passing: { posture: string; frames: number }[];
  worstRisk: Risk;
}

const RISK_ORDER: Risk[] = ['low', 'moderate', 'high'];

function toChecks(value: unknown, fallbackRisk: Risk): PostureCheck[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) =>
    typeof entry === 'string'
      ? { posture: entry, risk: fallbackRisk }
      : {
          posture: String((entry as { posture?: string }).posture ?? ''),
          risk: ((entry as { risk?: Risk }).risk ?? fallbackRisk) as Risk,
        }
  );
}

/** Title-case the pipeline's wording, e.g. "R wrist bent" -> "R Wrist Bent". */
export function prettyPosture(posture: string): string {
  return posture
    .split(' ')
    .map((w) => (w.length <= 2 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(' ');
}

export function parseConstraints(text: string): FormAnalysis {
  const rows = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l) as Record<string, unknown>;
      } catch {
        return null;
      }
    })
    .filter(Boolean) as Record<string, unknown>[];

  const errorRow = rows.find((r) => 'error' in r);
  const usable = rows.filter((r) => !('error' in r));

  const frames: ConstraintFrame[] = usable.map((r) => {
    const risk = (r.frame_risk as Risk) ?? 'moderate';
    return {
      frameId: Number(r.frame_id ?? 0),
      correct: toChecks(r.correct_posture, 'low'),
      incorrect: toChecks(r.incorrect_posture, risk === 'low' ? 'moderate' : risk),
      risk,
    };
  });

  // Distinct checks with how often each appeared.
  const wrongMap = new Map<string, { risk: Risk; frames: number }>();
  const passMap = new Map<string, number>();

  for (const frame of frames) {
    for (const c of frame.incorrect) {
      const prev = wrongMap.get(c.posture);
      const risk =
        prev && RISK_ORDER.indexOf(prev.risk) > RISK_ORDER.indexOf(c.risk) ? prev.risk : c.risk;
      wrongMap.set(c.posture, { risk, frames: (prev?.frames ?? 0) + 1 });
    }
    for (const c of frame.correct) {
      passMap.set(c.posture, (passMap.get(c.posture) ?? 0) + 1);
    }
  }

  // A check that also fails somewhere isn't a passing check.
  for (const key of wrongMap.keys()) passMap.delete(key);

  const wrongPosture = [...wrongMap.entries()]
    .map(([posture, v]) => ({ posture: prettyPosture(posture), risk: v.risk, frames: v.frames }))
    .sort((a, b) => b.frames - a.frames);

  const passing = [...passMap.entries()]
    .map(([posture, f]) => ({ posture: prettyPosture(posture), frames: f }))
    .sort((a, b) => b.frames - a.frames);

  const total = wrongPosture.length + passing.length;
  const score = total ? Math.round((passing.length / total) * 100) : 0;

  const worstRisk = wrongPosture.reduce<Risk>(
    (worst, w) => (RISK_ORDER.indexOf(w.risk) > RISK_ORDER.indexOf(worst) ? w.risk : worst),
    'low'
  );

  return {
    exercise: (usable[0]?.exercise_name as string) ?? null,
    error: errorRow ? String(errorRow.error) : null,
    frames,
    score,
    wrongPosture,
    passing,
    worstRisk,
  };
}

export async function loadConstraints(url: string): Promise<FormAnalysis> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load form analysis: ${res.status}`);
  return parseConstraints(await res.text());
}

/** Portal's verdict copy for a score. */
export function verdictFor(score: number): { label: string; tone: 'ok' | 'warn' | 'bad'; line: string } {
  if (score >= 80)
    return { label: 'GOOD', tone: 'ok', line: 'Clean execution — form held throughout.' };
  if (score >= 50)
    return { label: 'OK', tone: 'warn', line: 'Solid overall — keep an eye on form.' };
  return { label: 'POOR', tone: 'bad', line: 'Posture broke down — most reps were out of position.' };
}
