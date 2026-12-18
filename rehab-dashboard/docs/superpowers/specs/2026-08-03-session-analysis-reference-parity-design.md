# Session Analysis — reference parity (doctor + physio)

Date: 2026-08-03
Reference implementation: `/home/smartan01/org-admin/test/src/app/_components/sessions/`

## Goal

Rebuild Session Analysis on **both** dashboards (`/dashboard/doctor/sessions`,
`/dashboard/physio/sessions`) as the three-step flow the reference platform uses:

1. **Sessions list** — "Review & Audit" table, planned vs executed.
2. **Session Details drawer** — right slide-over opened by clicking a row.
3. **Motion Replay** — near-fullscreen modal opened by "View Motion", including
   the reference's rep-based Kinematics tab.

Vocabulary is rehab (`gym→clinic`, `batch→program`, `coach→physiotherapist`,
`athlete→patient`), matching `src/config/rbac.ts`.

## Constraints

- No backend. Everything comes from `public/sessions` (5 clips: `animation.bin`
  ~11 KB each + `constraints.jsonl`), `public/models/avatar_male.glb` and
  `public/textures/male/**`, all already present.
- No new npm dependencies. The reference uses `recharts`, `framer-motion` and
  `lucide-react`; rehaab has none of them. Charts are hand-rolled SVG (the
  reference's own kinematics charts already are), icons are added to
  `src/components/icons.tsx` in the existing inline style.

## Data model

`src/lib/sessions/model.ts`

- A **session** = patient × date × program, holding exercises. Exercises that
  were captured carry a manifest clip; the rest are planned-but-not-captured.
- Planned figures (`sets × reps`) come from a static plan table — a prescription
  is authored data, not something motion can report.
- Executed figures come from the clips: reps detected per clip, form score from
  `constraints.jsonl`.
- Roll-up mirrors the reference's `exStats` / `aggregate` / `derive`:
  - `plannedLoad = Σ sets × reps`, `executedLoad = Σ reps done`
  - `loadDev = (executed − planned) / planned`; `|loadDev| ≥ 20%` →
    `load_deviation` flag, else completion < 60% → `attendance_drop`
  - intensity bands from load: `≥120 very_high, ≥80 high, ≥40 medium, else low`
  - `completionPct = executedLoad / plannedLoad`
- Doctor sees every clinic (clinic selector); physio is scoped to their caseload.

`src/lib/anim/reps.ts`

- `detectReps(series, fps)` — rep segmentation over a smoothed angle series
  (mean-crossing + peak/valley), returning `{ startFrame, endFrame, peakFrame }`.
- `repDetails(constraintFrames, reps)` — per-rep `{ index, score, quality,
  flags, hasData }` from the per-frame `frame_risk` / `incorrect_posture` rows.
- `detectRepsFromEnergy(energy)` — the same segmentation over `motionEnergy`,
  for the list page where no GLB skeleton is posed.

`src/lib/anim/kinematics.ts` — add `hipShoulderRot` ("Trunk Rot"), computed from
the hip axis vs shoulder axis, so the joint-group set matches the reference
(`elbow, knee, shoulder, hip` bilateral + `spine, neck, trunk rot` singles).

## Components

| File | Role |
|---|---|
| `sessions/SessionsReview.tsx` | list page: header counts (Total / As Planned / With Deviations), filter bar (clinic, `‹ date ›` + Today, All Programs, All Physiotherapists), table `DATE & TIME · PROGRAM · PATIENT · PLANNED · EXECUTED · EXERCISES · FLAG` |
| `sessions/SessionDetailDrawer.tsx` | right slide-over `max-w-2xl`: flag chip + date/time, chip strip (program / patient / intensity planned → executed), Load Comparison + Exercises + Session Timing cards, per-exercise rows (`n/m sets`, `n/m reps`, % chip, `motion` tag), Session Feedback, footer `Session <id>` + **View Motion** |
| `sessions/MotionReplayModal.tsx` | near-fullscreen `inset-2/6/10` modal, front + side viewports frame-locked, playback bar, scrollable 28% sidebar |
| `sessions/KinematicsTab.tsx` | Summary (verdict row, FORM / RANGE OF MOTION / TEMPO story cards, REPS chips) + Advanced (joint pills, L vs R, trace chart with rep bands and playhead, consistency envelope, JOINT RANGE live bars, rep detail table) |
| `sessions/RepPanels.tsx` | `RepsOverviewPanel` (total / good / poor + form score) and `RepAnalysisPanel` (per-rep form rows, faults, symmetry) |

Sidebar order matches the reference: date + exercise count → exercise selector →
Reps Overview → Form Analysis → Kinematics → Rep Analysis.

`sessions/KinematicsPanel.tsx` and `sessions/SessionAnalysis.tsx` are replaced.

## Playback

Ported from the reference (`useSkeletalAnimation.js`):

- speeds `0.25 / 0.5 / 0.75 / 1 / 1.5 / 2`, **default 0.25x** (slow-mo is the
  point of a replay, and the clips are ~1 s);
- a real seek track — draggable, with white rep-split markers — replacing the
  current four decorative segments;
- restart / prev frame / play-pause / next frame;
- clicking a rep anywhere in Kinematics seeks and loops that rep in both
  viewports, with a "Looping Rep N — Exit loop" badge.

## Form heatmap

`src/lib/anim/heatmap.ts` ports the portal's `frameConstraints` joint mapping and
its GLSL surface heat field. Each posture phrase in `constraints.jsonl` ("L Elbow
Over-bent", "Spine Upright") resolves to the joints it names; the frame's worst
risk per joint becomes a rank, and the rank becomes a glow blended into the
avatar's own materials through `onBeforeCompile`:

- green — checked this frame and fine (OK)
- orange — moderate risk (Caution)
- red — high risk (Violation)

which is what the OK / Caution / Violation legend in each viewport has always
described. The Form Analysis On/Off switch in the sidebar drives it, and each
viewport owns its own field so front and side don't share uniforms. Materials are
already cloned per viewport by `applyAvatarTextures`, so the patch is safe.

Rep scoring follows the portal's rules so the heat and the verdicts agree:
`accuracyFromRisks` (worst-dominated 0.6 × worst + 0.4 × mean) for the score, and
`repPostureQuality` (any high frame → poor, else ≥50% moderate → moderate) for
the quality.

The ground grid is gone from both viewports — seen edge-on from the fixed
cameras it drew a line across the middle of the frame, which the reference
doesn't have.

## Known deviations from the reference

- Session feedback is read-only ("No feedback has been recorded for this
  session.") — there is nothing to persist to.
- Symmetry renders without the reference's body-diagram PNG (not in this repo);
  left/right ROM is shown as paired value rows.
- Rep counts are small (clips are ~1 s at 32 fps), so rep-based cards typically
  show 1–3 reps. The UI is identical; the data is simply shorter.
- Reps Overview reports its form score whenever posture rows were scored, not
  only when some rep came back clean. The portal's rule reads "awaiting
  analysis" for a set that was entirely moderate, which is wrong here.
- Rep faults are listed as the pipeline's own posture phrases rather than the
  portal's four fixed fault tags — the phrases in this data are more specific
  than the tags they would collapse into.
