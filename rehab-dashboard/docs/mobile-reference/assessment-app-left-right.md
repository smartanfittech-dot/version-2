# Assessment app: "Left vs Right" comparison and single-take replay

Reference for rebuilding the Flutter assessment app's Left vs Right screen in
the web dashboard. You should not need to open the Flutter code to use it.

**Source read:** `/home/shaahidh/smartan_initial_assessment_app`, ref
`origin/main` @ `4d7abf9b9d4ba201f0d8258141342bf2323f20aa` ("bug fix", 16 Dec
2026). The local checkout (branch `two-side-takes`) was not touched.
`origin/two-side-takes` (`847aacc`) does **not** have the one-WebView compare
page. `assets/web/side_compare.{html,js}` came to main in `0f58dea`, `ee4807c`
and `d7faa14`, so everything below is main-only.

The cloud half (the `comparisons` and SYM numbers) was read from
`/home/shaahidh/rehab_pipeline` @ `2048474`, in `dispatcher/sides.py` and
`dispatcher/clip_records.py`.

Key files (all paths are on `origin/main`):

| What | File |
|---|---|
| Page (layout, table, transport) | `lib/features/replay/presentation/pages/side_compare_page.dart` |
| Entities + value formatting | `lib/features/replay/domain/entities/side_comparison.dart` |
| Session doc parsing | `lib/features/replay/data/models/pipeline_session.dart` |
| Take lookup (newest take per side) | `lib/features/replay/domain/entities/filed_takes.dart` |
| Firestore/Storage reads | `lib/features/replay/data/datasources/replay_remote_data_source.dart`, `data/models/analysis_record.dart` |
| Bridge Flutter to WebView | `lib/features/replay/presentation/stage/side_stage.dart` |
| Row-tap focus (time warp) | `lib/features/replay/presentation/stage/side_focus.dart` |
| WebGL page (both bodies) | `assets/web/side_compare.html`, `assets/web/side_compare.js` |
| Labels/arcs on the body | `assets/web/card_overlay.js`, `knee_overlay.js`, `leg_overlay.js` |
| Body models | `assets/web/smplx_body.js`, `smplx_figure.js`, `mhr_figure.js`, `mhr_lbs.js`, `garments.js`, `lib/three.min.js` (r128), `lib/OrbitControls.js` |
| Entry point on the Day 0 form | `lib/features/assessment/presentation/widgets/day0_baseline_section.dart` (`_SidePair`, `_SideComparisonCard`), `cubit/day0_form.dart` (`compareSides`, `sidesFiled`) |
| Single-take replay | `lib/features/replay/presentation/pages/replay_page.dart` |
| Route | `Routes.sideCompare = '/replay/sides'` (`lib/app/router/routes.dart`); `extra` is a `SideCompare` |

---

## 1. Data sources

### 1.1 Which takes form a pair (the assessment form)

The physio's Day 0 form lives on the condition document:

```
users/{patientUid}/intake_forms/{formId}/conditions/{conditionId}
  physicalExam.day0.uploaded[]      exercises (exerciseId, name, position, image, ...)
  physicalExam.day0.sideTakes[]     one entry per side take:
      sessionId, exerciseId, side ("left"|"right"), setIndex (default 1),
      pain (int 0-10, optional), recordedAt (ISO), generalAssessmentId?,
      filmedBy: "patient"?   (only when the patient filmed it in the rehab app)
```

(`assessment_mapper.dart` `_sideTake` / `_sideTakeJson`.)

An exercise is compared only when it has a **left and a right sideTake in the
same `sessionId`** (and the same `generalAssessmentId`). Sides filmed in
different sessions are never compared.

```dart
// lib/features/assessment/presentation/cubit/day0_form.dart @ origin/main
  List<SidesFiled> get sidesFiled {
    ...
      for (final e in day0.uploaded)
        if ((
              day0.sideTake(e.exerciseId, TakeSide.left),
              day0.sideTake(e.exerciseId, TakeSide.right),
            )
            case (final left?, final right?)
            when left.sessionId == right.sessionId &&
                left.generalAssessmentId == right.generalAssessmentId)
          (exerciseId: e.exerciseId, of: (...), sessionId: left.sessionId),
```

### 1.2 The session document (written by the cloud)

Collection by kind (`SessionKind`): `initialassessmentsession` (Day 0 of a
condition) or `general_assessment_session`.

```
users/{patientUid}/{initialassessmentsession|general_assessment_session}/{sessionId}
```

`sessionId` ends in a `yyyyMMdd_HHmmss` stamp. Fields read
(`pipeline_session.dart`):

| Field | Meaning |
|---|---|
| `clips[]` | `{exercise, path, set_index, side}`, one per take. The set is read from the video name first (`5.mp4` is set 1, `5_2.mp4` is set 2), then from `set_index` |
| `rehab_log.{stem}` | `{pain: bool, pain_score: int, logged_at}`. Pain is `pain_score` when `pain == true`, 0 when `pain == false`, and absent otherwise |
| `recorded_by` | present means the physio filmed it; absent means the patient did |
| `model_status` | `pending`, `processing`, `done` or `failed`. Rolled up over the whole session |
| `model_error` / `model_failure_reason` | the session failure text |
| `model_animations[]` | `{anim_path, exercise, cam_position}`. `anim_path` = `gym_sessions/{uid}/{session}/output/{stem}.anim.bin.br`, `cam_position` = `source` or `center`. A later entry for the same stem wins |
| `clip_status[]` | one entry per `clips[]` index: `{position, exercise, state, animation, cards, error, reason, side, side_warning}` |
| `comparisons[]` | see below |

`stem` is the clip's file name without extensions: `{exerciseId}` for set 1
and `{exerciseId}_{n}` for set n (`SessionPaths.clipName`).

**`comparisons[]`**, one entry per exercise that has both a left and a right
take in this session:

```
{
  exercise: "5", exercise_name: "...",
  left:  {position: <index into clips[]>, state: "pending|processing|done|failed"},
  right: {position: ..., state: ...},
  cards: [ {label, unit, left, right, gap, symmetry}, ... ]   // [] until both are done
}
```

The app takes the **last** entry whose `exercise` equals the exercise id
(`FiledSession.comparisonOf`). Each side's warning is
`clip_status[comparison.{side}.position].side_warning`, for example "the
right leg was nearer the phone".

The app **listens** to the whole sessions collection with
`snapshots(includeMetadataChanges: true)`, so the table fills in live as the
cloud finishes.

### 1.3 Finding each side's take, clip and readings

For each side the app builds a `ReplayTarget` with `sessionIds: [sessionId]`,
`exerciseId`, `setIndex` (from the sideTake) and `exerciseName: "{name} ·
Left"`. Then:

1. **Take**: in that session, the `clips[]` entry whose `exercise` and set
   match (`Day0Cloud.find`). If several match, the newest wins: later
   `rehab_log.{stem}.logged_at`, otherwise the session stamp, then the higher
   set index.
2. **3D clip path**: `model_animations[stem].anim_path`. If no entry names it
   and `model_status` is not `pending`/`processing`/`failed`, the app lists
   Storage `gym_sessions/{uid}/{sessionId}/output/` (and one level of
   sub-folders named after the exercise) and takes the last object, by name,
   whose stem matches. For a patient session it also looks under the bare
   stamp folder.
3. **Readings record**: query
   `users/{uid}/{kind}/{sessionId}/model_clips` where `exercise == exerciseId`.
   Pick records with `state == "done"` whose stem (from `video`, or else from
   the last part of `storage_path`) equals the take's stem. Latest
   `finished_at`/`updated_at` wins. `analysis` is a list of Storage paths, and
   the app picks the ones ending in `/analysis.json`, `/display.npz` and
   `/movements.json`. `angle_display.knee` is `bend` or `angle`.
   - If any record for the stem is not `done`/`failed`/`error`, the readings
     are still pending.

**Storage files downloaded per take:**

| File | Path | Format |
|---|---|---|
| 3D clip | `gym_sessions/{uid}/{sessionId}/output/{stem}.anim.bin.br` (the worker also writes `gs://` URLs) | Raw brotli with no Content-Encoding. Inflated, it is a pose blob: u32 LE header length, header JSON, then the arrays the header describes (`dtype`, `shape`, `offset`). The header has `pose` for an SMPL-X clip or `mhr_pose` for an MHR clip, plus `frame_idxs` (int32, source-video frame numbers) and `fps` (float32) |
| Readings | `.../output/{stem}_analysis/analysis.json` | Only `report` is read: `readings[] {label,value,unit,note,region}`, `jointPriority`, `ranges.{joint}` |
| Body numbers | `.../output/{stem}_analysis/display.npz` | numpy npz, version 1 or 2 (spec: rehab_pipeline `docs/DISPLAY_VALUES.md`) |
| Reach maps | `.../output/{stem}_analysis/movements.json` | optional; used only by the single replay's goniometer |

Sizes: clips are a few MB (the app caps them at 64 MB). analysis.json is
about 450 KB for 16 s.

**Body models**: these are bundled app assets, not in Firebase:
`assets/models/smplx_asset_v1.bin.br` (2.7 MB),
`garments_v1.bin.br` (1.7 MB), `smplx_neutral.glb` (0.85 MB, fallback
template), `mhr_asset_v1.bin` (27 MB), `mhr_garments_v1.bin.br` (0.29 MB).
The web dashboard has to host them itself.

**Which body**: if the clip header has `mhr_pose`, it plays on the MHR body.
If it is SMPL-X and the exercise posture is seated or lying, and a bundled MHR
reference movement exists for that posture, the reference plays instead, with
a "not the patient" badge. That body then has **no** numbers or labels
(`stageFramesOf` returns null). Otherwise it is SMPL-X (`stage_plan.dart`).

### 1.4 Pain

The pain on the pill comes from the **form's** `sideTakes[].pain`
(`compareSides` copies `take.pain` into `SideCompare.pain`). In the clinic,
both sides of one visit are asked once and file the same answer. The rehab
app asks after each side. For takes the patient filmed, the form learns pain
from the session's `rehab_log.{stem}` (`pain`/`pain_score`). If pain is
missing, the pill shows only "Left" or "Right".

---

## 2. The table (READING | LEFT | RIGHT | SYM.)

**Nothing in the table is computed by the app.** Every row is one
`comparisons[].cards[]` entry, in the order the cloud wrote them.

### 2.1 How the cloud makes the rows (rehab_pipeline)

Each side's `model_clips` record carries `cards = {label: {value, unit}}`.
These are the take's printed At-a-glance cards (`analytics/display.printed`).
The comparison takes the labels **both** takes printed, **sorted
alphabetically by label**, and drops any label whose value is not numeric on
either side. `unit` is the left take's.

```python
# rehab_pipeline dispatcher/sides.py @ 2048474
def _cards(left, right):
    """The labels both takes printed, each side's value with the gap and the
    symmetry (smaller / larger x 100). Empty until both are done."""
    if left.get("state") != "done" or right.get("state") != "done":
        return []
    lc, rc = left.get("cards") or {}, right.get("cards") or {}
    out = []
    for label in sorted(set(lc) & set(rc)):
        lv, rv = lc[label].get("value"), rc[label].get("value")
        if not isinstance(lv, (int, float)) or not isinstance(rv, (int, float)):
            continue
        hi = max(abs(lv), abs(rv))
        out.append({"label": label, "unit": lc[label].get("unit"), "left": lv, "right": rv,
                    "gap": round(abs(lv - rv), 2),
                    "symmetry": round(min(abs(lv), abs(rv)) / hi * 100) if hi else None})
    return out
```

So **SYM % = round(min(|L|,|R|) / max(|L|,|R|) × 100)**, or null when both are
0. It is precomputed and stored. The app only does `.round()` on it. Python
`round` uses banker's rounding for .5. Example: 48 cm / 42 cm gives 88%.

Which side's take counts: the latest `done` record for that side, otherwise
the latest record (`_latest`).

The app parses the rows like this:

```dart
// lib/features/replay/data/models/pipeline_session.dart @ origin/main
  static SideCard? _card(Map<String, dynamic> c) {
    final left = c.numOrNull('left');
    final right = c.numOrNull('right');
    if (left == null || right == null) return null;
    return SideCard(
      label: c.str('label'),
      unit: c.str('unit'),
      left: left,
      right: right,
      gap: c.numOrNull('gap') ?? (left - right).abs(),
      symmetry: c.numOrNull('symmetry')?.round(),
    );
  }
```

### 2.2 Value text

```dart
// lib/features/replay/domain/entities/side_comparison.dart @ origin/main
String sideReading(num v, String unit) {
  final n = v == v.roundToDouble() ? '${v.round()}' : v.toStringAsFixed(1);
  return switch (unit) {
    'deg' => '$n°',
    '' => n,
    _ => '$n $unit',
  };
}
```

- `102` with unit `deg` gives "102°". `48` with unit `cm` gives "48 cm". `1.84`
  with unit `s` gives "1.8 s".
- SYM shows `"{n}%"`, or `"–"` (an en dash) when it is null.
- The full screen does **not** show the Gap column. The smaller card on the
  Day 0 form does (section 6).

### 2.3 The coloured bars under the values

Each LEFT/RIGHT cell is the value text and, 6 px below it, a bar **58 × 3 px**
with pill radius:
- The track is ink `#F2F4F6` at 8% alpha.
- The fill is the side colour at 85% alpha, **anchored to the right** (it
  grows leftwards).
- Fill fraction = `|value| / max(|left|, |right|)`, clamped to 0 to 1, and 0
  when both are 0. The larger side is always full.
- The SYM cell has **no bar**, but keeps the same empty 3 px line so its text
  lines up with the values.

```dart
// side_compare_page.dart @ origin/main  (_TableRow._rowCells)
          child: _Cell(
              text: reading(side),
              colour: sideColour(side),
              share: top == 0 ? 0 : card.of(side).abs() / top,   // top = max(|L|,|R|)
            ),
```

### 2.4 Table layout and behaviour

- **Container**: background ink at 3% alpha, radius 18, 1 px border in the
  hairline colour `#23272E`, clipped.
- **Header row**: background ink at 5% alpha, padding 14 px (left/right) and
  10 px (top/bottom). The text is Barlow 10 px, weight 500, letter-spacing 1.4,
  colour `#9AA3AD`, uppercase. The columns use flex **6 / 4 / 4 / 3**:
  - `READING`, followed by a 13 px hand-tap icon when at least one row can be
    tapped.
  - `● LEFT` and `● RIGHT`: a 6 px dot and the text, both in the side
    colour, right-aligned.
  - `SYM.`, right-aligned.
- **Rows**: 1 px top border in the hairline colour. Padding is 11 px on the
  left, top and bottom and 14 px on the right.
  - The label is Barlow 14.5 px, weight 600, line-height 1.2, at most 2 lines,
    colour `#F2F4F6`.
  - The values are Barlow 18 px, weight 600, tabular figures, letter-spacing
    -0.2, in the side colour.
  - SYM uses the same style in ink. All value cells are right-aligned.
- **Row tap** (only for rows that at least one body can draw) puts that
  reading on **both** bodies; see section 3.6.
  - The selected row gets an accent background at 16% alpha
    (`#00B383` at 0.16) and a 3 px accent left border.
  - The other rows fade to opacity 0.5 over 300 ms.
  - A second tap on the selected row clears the selection and pauses.
- **Warnings** below the table, one line per side warning, in the warning
  colour `#B18CE8` (bodySmall): `"{Left|Right} take: check the video,
  {side_warning}."`.

---

## 3. The 3D viewer

### 3.1 Technology

There is **one** WebView with **one** WebGL canvas showing both bodies
(`assets/web/side_compare.html` + `side_compare.js`). It uses three.js r128
(UMD) and OrbitControls. An older version used two WebViews, one per side,
and was dropped as too slow and heavy.

- A local HTTP server inside the app (`ViewerServer`) serves the page.
  - `/config` returns JSON (below).
  - `/clip/left` and `/clip/right` return the **inflated** clip bytes.
  - It also serves `/smplx_asset.bin`, `/garments.bin`, `/smpl_model.glb`,
    `/mhr_asset.bin` and `/garments_mhr.bin`.
  - The page fetches these as relative URLs.
- The canvas is split into two viewports with `renderer.setViewport` and
  `setScissor`. Each half has its own `THREE.Scene` and `PerspectiveCamera`.
  The models are loaded **once** and shared by both figures. Halves are built
  one after the other: left first, then right.

`/config` (`sideStageConfig`):

```json
{
  "gap": 8,
  "sides": [
    {"side": "left",  "kind": "smplx", "clip": "clip/left",  "cam": "source", "seconds": 12.3},
    {"side": "right", "kind": "mhr",   "clip": "clip/right", "seconds": 11.0}
  ],
  "mhr": {"bodyColor": 10467499, "correctives": true, "cacheFrames": 256}
}
```

A side with nothing to play is `null` in `sides`. `cam` appears only for
SMPL-X when the session's `cam_position` is non-empty. `'source'` puts the
body where the camera saw it (it follows `cam_t`); anything else is centred.
`bodyColor` is `0x9FB8AB` (sage).

### 3.2 Message protocol

Flutter to the page, via `runJavaScript` on window functions:

| Call | Meaning |
|---|---|
| `compareSetPlaying(bool)` | play or pause the shared clock |
| `compareSeek(p, settle)` | move the clock to share `p` (0 to 1). Flutter sends at most one every 50 ms during a drag; the drag's end (`settle=true`) is always sent |
| `compareSetSpeed(s)` | speed multiplier (exists, but the compare page does not use it) |
| `compareResetView()` | orbit back to the front |
| `compareSetAngles(side, {knees:{l,r,bend}, cards})` | that body's pipeline numbers (see 3.5). `null` clears them |
| `compareShow(side, pick)` | `pick` = `{card: i}` (a display.npz card index), `{joint: "left_knee"}`, or `null` for the default |
| `compareFocus({key, left:{from,at,to}, right:{...}})` / `compareFocus(null)` | a compared reading on show (3.6) |
| `compareRelease()` / `compareRestore()` | drop or rebuild the MHR frame caches while a full replay covers the page |

The page to Flutter, as JSON posted on JS channel `Compare`
(`window.Compare.postMessage`):

```
{type:'side', side, ok, message?}   one half is up, or could not be
{type:'ready', seconds}             every half has settled; seconds = clock length at speed 1
{type:'time', p, playing}           the clock, about 10 a second while playing (POST_MS = 100)
{type:'clock', seconds}             clock length changed (a reading went on or off show)
{type:'jointTap', side, track}      tap on a body: joint series under the finger or null
{type:'error', message}             the page failed
{type:'log', text}                  diagnostics (ignored)
```

Startup: Flutter queues angles, picks, focus and the requested play state
until `ready` arrives, then sends them all. The page starts playing as soon as
it is ready. On the web you would call these functions directly or wire them
to React state; there is no channel.

### 3.3 One clock for both bodies

The clock is a single share `p` from 0 to 1. **Each take plays at `p × its own
length`**, so the shorter take is slowed and both reach their end together.
The clock's length is the **longest** take, in seconds. Both loop together.
The maximum `p` is 0.9999, because at 1.0 an SMPL-X clip wraps to frame 0.

```js
// assets/web/side_compare.js @ origin/main
function tick(now) {
  ...
  const dt = lastTick ? Math.min((now - lastTick) / 1000, 0.25) : 0;
  if (playing && seconds > 0) {
    p += (dt * speed) / seconds;
    if (p >= 1) p -= Math.floor(p);          // the takes loop, together
  }
  ...
  if (posePending || (playing && now - lastPose >= POSE_MS - 1)) { pose(); lastPose = now; }
  if (dirty) { dirty = false; render(); }
  if (playing && now - lastPost >= POST_MS) { lastPost = now; postTime(); }
  if (playing || turning || dirty || posePending || glide) wake(); else lastTick = 0;
}

function pose() {
  for (const v of views) {
    const f = v.figure; if (!f) continue;
    if (v.entry.kind === 'smplx') {
      f.setTime(shareOf(v) * f.duration); f.place(); f.follow(false);
    } else {
      const frame = Math.round(shareOf(v) * (v.figure.totalFrames - 1));
      if (frame !== v.frame && f.showFrame(frame)) v.frame = frame;
    }
  }
}
```

- Each half's length is `seconds` from the config (the clip's `duration`),
  falling back to `f.duration` for SMPL-X or `totalFrames / fps` for MHR.
- SMPL-X keyframe times are `frameIndex / fps` with `fps` from the clip
  header (default 30). Day 0 SMPL-X clips are about **10 samples per second**,
  and the figure interpolates between them.
- Bodies are posed at most **30 times a second** (`POSE_MS = 1000/30`). A frame
  is drawn only when something changed; nothing renders while idle.
- MHR frames are solved ahead on the CPU, always for the half furthest behind,
  and cached as 16-bit (`cacheFrames: 256`).
- Flutter's slider moves at frame rate because a ticker advances `p` by
  `dt / seconds` between the page's `time` posts. Each `time` post corrects
  it.
- **Scrubbing** pauses playback while dragging, sends throttled
  `compareSeek`, sends `settle` on release, and resumes if it was playing.

### 3.4 Camera (same view angle on both panels)

- One invisible "rig" camera sits at unit distance from the origin, starting
  at `(0,0,1)` (front), and **one OrbitControls** drives it. Settings: no pan,
  damping 0.08, rotateSpeed 0.9, min/max distance **0.4 to 2.5**, as a share of
  each body's fitted distance.
- Each half's camera is `rig.direction × that half's distance + that half's
  look point`. So **a drag on either half turns both bodies together**, and
  both are always seen from the same direction.
- FOV is **38°** for SMPL-X and **42°** for MHR.
- Fit: each body is framed in its half, centred on its bounds and backed off
  enough for both height and width. The halves are narrow, so width often
  decides. Margin is 1.25 for SMPL-X and 1.15 for MHR.

  ```js
  v.dist = Math.max((size[1]/2)/halfV, (size[0]/2)/Math.max(halfH,1e-3)) * v.margin + size[2]/2;
  ```
- Lights in each scene: Hemisphere `0xbfd4c8`/`0x0b1410` at 0.9, key
  Directional `0xffffff` at 1.15 from (2.5,4,3), rim `0x6fe3a8` at 0.5 from
  (-2.5,1.5,-3).
- The renderer is transparent (`alpha: true`, clear alpha 0) over the CSS
  background `linear-gradient(#07100C, #16231B)`. Pixel ratio is capped at 2.
  SMPL-X renders with LinearEncoding and MHR with sRGBEncoding.
- When a card is picked on a body (row tap), the cameras glide in over 650 ms
  (ease-in-out quad) to face the card's plane, tilted 0.18 up, with a 1.15
  margin. Both turn together. When nothing is picked they glide back to the
  front and the whole body.

### 3.5 The floating label ("MAX KNEE BEND / knee 102°")

This is the **figure card** from display.npz, drawn by `card_overlay.js`. One
overlay set (LegOverlay, KneeOverlay, CardOverlay) is created per half, in that
half's scene. Labels go in an absolutely positioned `<div class="half">` over
that half.

- **Default card**: `display.npz` `figure_card`, the exercise's main joint
  card. When nothing is picked, the body shows that card's arc and label. When
  a version 2 card is on show, the knee readout is suppressed.
- **Label text**: the `<small>` line is `card.label`, uppercased by CSS. The
  `<b>` line is `caption(card.series) + " " + value + unit`:
  - The caption for range series (`knee`, `hip`, `heel`, `ankle`) is the
    series name, which gives "knee 102°".
  - Other captions: `hold_clock` gives "held", `offline` gives "off line",
    `sway` gives "sideways", and so on.
  - An `<em>` sub-line shows the card's `live` series when it has one, for
    example "rep 2 ↑".
- **Value and frame**: it is **live, per frame**, not the headline value. The
  value is `series[card.series][i] / 10^dp`, where `i` is the display.npz row
  matched to the frame on show. Matching is by **source-video frame number**:
  display `frame_idxs` against the clip's `frame_idxs`, through the `at` array
  in the payload.
  - A row with no value hides the label.
  - Units: `deg` or empty prints "°"; anything else prints as-is.
- **Highlight**: when the current row is inside `[card.start, card.end]` the
  tag gets class `lead`. Its value turns `#7ed1a8` and the border becomes
  `rgba(126,209,168,0.5)`.
- **Tag CSS**: padding 5px 9px 6px, radius 12px,
  background `rgba(9,20,15,0.84)`, border `1px solid rgba(159,184,171,0.26)`,
  shadow `0 3px 12px rgba(0,0,0,.34)`. The base font is 600 13px
  -apple-system/Roboto with tabular numbers, colour
  `rgba(223,233,227,0.86)`.
  - `small`: 8.5px, letter-spacing .09em, uppercase, `rgba(159,184,171,0.8)`.
  - `b`: 15px, weight 700.
  - `em`: 10.5px.
  - Fades in with an opacity transition of 0.25 s.
- **Joints**: tappable joints (`figure_track`, which is both legs' knee and
  hip) show a pulsing mint dot. Tapping one shows that joint's live angle. The
  working leg is in mint `#7ed1a8`; the other leg is in sky `#86a8ff`, with
  `#9fbaff` text.
- **Leg overlay**: bones in `0x7ed1a8` and dots in `0x0e4a3a`.
- **The payload** `compareSetAngles(side, {knees, cards})`:
  - `knees` = `{l: [...], r: [...], bend}`, the per-stage-frame knee values for
    each leg.
  - `cards` = the full display payload `{at, side, series:{name:{v,dp}},
    slots, figure, figureTracks, workingLeg, kneeAsBend, cards[...], panels,
    tracks, reps}`, built by `cardOverlayPayload` in
    `presentation/stage/card_overlay.dart`. NaN values become null.
  - It is sent once the readings arrive, which can be after the clip.

### 3.6 Row tap: both bodies come to the reading together (`SideFocus`)

When a row is tapped:

1. For each side, find the display card whose label matches. An exact match
   wins; otherwise the match ignores case and repeated whitespace.
2. Work out that side's window as shares of its take: the card's
   `[playStart, playEnd]`. If that is shorter than 2 rows, use the rep that
   contains the card's frame, or else the whole take. `at` is the card's frame
   as a share of the take.
3. `lead = (at − from)/(to − from)` and `key` = the average of the leads.
4. Flutter calls `compareShow(side, {card: idx})` and `compareFocus({key,
   left, right})`, and moves the slider to `key`. A span card (a hold or a
   tempo) loops (play = true); a single-moment card holds (pause).

The page then maps the clock to each body piecewise, so that at `p == key`
every body is at its reading:

```js
// assets/web/side_compare.js @ origin/main
function shareOf(v) {
  const q = Math.min(p, LAST);
  const w = focus && v.entry ? focus[v.entry.side] : null;
  if (!w) return q;
  const k = focus.key;
  const s = q <= k
    ? (k > 0 ? w.from + (w.at - w.from) * (q / k) : w.at)
    : (k < 1 ? w.at + (w.to - w.at) * ((q - k) / (1 - k)) : w.at);
  return Math.max(0, Math.min(LAST, s));
}
```

While a reading is on show, the clock's length is the longest **window**
(`(to − from) × seconds`). On `compareFocus(null)`, `p` becomes the first
body's current share. The Dart doc comment says `{key, l, r}`, but the JSON is
built from `side.wire`, so the keys really are `left` and `right`.

### 3.7 Expand (the arrowsOut icon on each panel)

This is **not** a full-screen version of the panel. It opens that side's
**full single-take replay** (`context.push(Routes.replay, extra: target)`,
titled "{Exercise} · Left").

While the replay is open, the comparison pauses, frees its MHR caches
(`compareRelease`) and draws nothing. On return it calls `compareRestore` and
resumes if it was playing. A second tap while the replay is opening does
nothing.

### 3.8 Panel chrome

Each half is a card. Three layers sit over the canvas, which is cut to the two
rounded cards with an 8 px gap that is not drawn:

- **Border**: 1 px hairline `#23272E`, radius 18. Before the body is up it
  holds a centred 24 px spinner (stroke 2, accent `#00B383`).
- **Pill** at top-left, inset 8 px:
  - Height 26, padding 3 px left and 8 px right.
  - Background canvas `#0E0F12` at 80% alpha, fully rounded.
  - Contents: a 20 px circle in the side colour with a bold letter "L"/"R"
    (10 px, `#02120C`), a 6 px gap, then the text `"Left · Pain 5"` (or
    `"Left"` when there is no pain) in Barlow 14/500 `#F2F4F6`.
- **Expand button** at top-right, inset 4 px: Material IconButton (48 px hit
  area by default) with a 16 px `arrowsOut` icon, background canvas at 50%
  alpha, tooltip "Open the left take".

Taps on a body go to the page as `jointTap`. Drags orbit both bodies.

---

## 4. Single-take viewer (`replay_page.dart`), for contrast

- **Header** over the stage, on a 160 px gradient (canvas from 70% to 0%
  alpha): a back button (48 px, hairline border, canvas at 40%), the eyebrow
  `"DAY 0 REPLAY"` and the title = exercise name (for a side take, "{name} ·
  Left"), plus a BETA tag for generic takes.
- **Stage**: one body per page in its own viewer: `smpl_viewer.html/js` for
  SMPL-X or `mhr_viewer.html/js` for MHR. It uses the same overlays
  (card/knee/leg) and the same default figure-card label, and its own
  OrbitControls. The body is sized to the band above the sheet's resting
  edge.
  - The page shows a "Building the 3D body" veil until the body is up.
  - On failure it shows "The 3D body couldn't be shown" with Retry.
  - For seated or lying SMPL-X it shows a reference badge.
- **Transport** (`TransportControls`): play, a scrub track with a clock, and a
  speed toggle cycling **0.5× / 1× / 2×**. It sits at the top of the readings
  sheet. When there are no readings it sits alone at the bottom with a notice,
  for example "The cloud is still measuring this take. Its readings will show
  here."
- **Readings sheet** (`AnalysisSheet`): a draggable bottom sheet. Its resting
  height is 0.3 to 0.55 of the screen and its maximum is 0.86.
  - At rest it shows the headline reading tiles, two per row, from
    analysis.json `report.readings`.
  - Tapping a tile puts its display card on the body. A span card loops its
    stretch; a still card stops on its frame. Tapping it again releases it.
  - Dragged up, it shows "Major check points": a dwell chart for each major
    joint (time at each part of the range, with a cursor following the
    replay) and range bars for the other joints, each with a dot riding the
    replay.
- **Angle table** ("eye" button, bottom-left above the sheet): each joint's
  live angle for both legs, following the playhead. The working leg is
  `#7ED1A8` and the other leg `#86A8FF`. Bars are value/180.
- **Goniometer** (general assessment with movements.json): joint cards beside
  the body and a reach map in place of the tiles.
- Joint taps on the body show that joint's live angle.

Differences from the compare page:
- The compare page has **no speed control**, **no sheet** and **no tiles**.
- It has one shared play button (56 px, accent filled) and one slider, and its
  table holds only the cloud's compared cards.

---

## 5. Visual spec

The page always uses the **dark** theme.

| Token | Hex | Used for |
|---|---|---|
| **Left** side (`SideColors.left`, "mint") | `#2FE3B0` | pill dot, LEFT header, left values, left bars |
| **Right** side (`SideColors.right`, "amber") | `#FFC46B` | pill dot, RIGHT header, right values, right bars |
| Letter on the side dot | `#02120C` | |
| Page canvas | `#0E0F12` | Scaffold background |
| Surface | `#14171C` | Day 0 form card |
| Hairline | `#23272E` | borders and dividers; inactive slider track |
| Ink | `#F2F4F6` | text; SYM; table tints at 3% and 5% |
| Ink muted | `#9AA3AD` | header labels, eyebrow |
| Ink faint | `#6E7681` | |
| Accent | `#00B383` | play button, slider active track and thumb, selected row (16% tint plus 3 px edge), spinner |
| On accent | `#02120C` | play icon |
| Warning | `#B18CE8` | side warnings |
| Stage backdrop | `#07100C` to `#16231B` (CSS gradient); Flutter fill `#07100C` | behind the bodies |
| Body | `#9FB8AB` (sage) | both models |
| Overlay "lead" green | `#7ED1A8` | the label value inside the card window, leg bones |
| Overlay other-leg sky | `#86A8FF` / `#9FBAFF` | tapped joint on the non-working leg |

**Fonts**:
- Barlow for content.
- Orbitron for the HUD: the screen title uses `headlineMedium` = Orbitron
  20/600, line-height 1.2, letter-spacing -0.2.
- The eyebrow `"DAY 0 · LEFT VS RIGHT"` is `TrackedLabel`: Barlow 12/500,
  letter-spacing 1.2, uppercased, muted.
- Figures use `AppType.figure`: Barlow 600, tabular, line-height 1,
  letter-spacing -0.2.
- Labels drawn inside the WebGL page use the system font stack
  (-apple-system, Roboto).

**Spacing**: 4, 8, 12, 16, 20, 24 px (s1 to s6). Card radius is 18 and pill
radius is 999.

**Page layout** (top to bottom, horizontal padding 16):
1. Header row: back button (48 px square, hairline border, arrowLeft 20 px),
   a 12 px gap, then a column with the eyebrow, 4 px, and the exercise name (1
   line, ellipsis). Top padding is 4.
2. 16 px gap.
3. **Stage area, flex 3**: two equal cards side by side with an 8 px gap.
4. 12 px gap.
5. **Transport**: 56 × 56 filled accent play/pause button (tooltip "Play
   both" / "Pause both"), an 8 px gap, then a Material Slider filling the
   rest (track height 3). The button and slider are disabled until the stage
   is ready.
6. 8 px gap.
7. **Readings, flex 2**: a scrolling list with padding 16, 12, 16, 24. It
   holds the table, then the warnings.

The stage area and transport do not scroll; only the readings do.

---

## 6. Entry point on the Day 0 form

For a one-leg exercise the form shows a `_SidePair` row:
- An exercise thumbnail and name.
- When the comparison is ready, "Symmetry {lowest}%" (the lowest-symmetry
  card) and a play icon.
- A fold, "Left and right", showing each side's take row and a **Left vs Right
  card**.

The card is a surface panel with radius 18 and a hairline border. Its title is
"Left vs Right". Its compact table has columns Reading | Left | Right | Gap |
Sym. with flex 5/3/3/3/3. The Left and Right headers are in the side colours;
the values are plain ink with tabular figures, and Sym. is weight 600. Below
the table is an outlined button **"Watch side by side"** (columns icon), which
opens the compare page. Tapping the row also opens it once ready.

Line under the name (`_summary`):
- `"Filmed on different days"`
- `"One side could not be measured"` (a side state is `failed`)
- `"Comparing the two sides"` (not ready)
- `"Left vs Right ready"` (ready but no card has a symmetry)
- nothing, when the symmetry score shows

---

## 7. Edge cases

| Case | Behaviour |
|---|---|
| One side not filmed | No comparison. The note reads "Left vs Right shows here once both sides are recorded." `compareSides` returns without navigating if either side's take or target is missing |
| Sides in different sessions | Not compared: "Left and right were filmed on different days, so they can't be compared. Film both again in one visit to compare them." |
| Cloud still processing | `comparisons[].cards` is `[]`, so the comparison is not ready. The card reads "Comparing once the cloud has measured both sides." and there is no Watch button |
| A side failed | The card reads "One side could not be measured. Film it again to compare." |
| A reading only one side has, or a non-numeric value | Dropped by the cloud (labels both printed only), and again by the app (`_card` returns null) |
| SYM null (both 0) | Shows "–". The bar fill is 0 |
| Pain missing | Pill shows "Left" / "Right" only |
| A half's replay not ready (`ReplayWaiting`) | That panel says "Replay not ready yet" |
| A half's replay failed to load, or the page could not build it | "The replay couldn't be loaded". The other half still plays alone. If neither drew, nothing plays |
| Whole stage not up within **60 s**, or page error | Both cards are covered by "The 3D bodies couldn't be shown" with the message and Retry (a new WebView; clock reset to 0, paused, focus cleared) |
| Readings arrive after the clip | Angles are pushed when they arrive. Any focused reading is dropped when either take's state changes |
| Seated or lying SMPL-X with a bundled MHR reference | That half plays the reference movement, with no numbers or labels, and its rows cannot be focused on it |
| Side warning (video disagrees with the pick) | Shown under the table and on the take row. The take is still scored on the chosen side |
| Bilateral (both-leg) exercises | No `side` on the clip, so there are no `sideTakes` and no comparison. They use the normal single-take replay only |
| Old display.npz (version 1) | `cards` payload is null (`hasOverlays` is false). Only the knee readout shows |

---

## 8. Porting notes (web)

These are suggestions, not app code.

- The JS in `assets/web/` is plain browser code: three r128 globals plus one
  ES module. It can run in the dashboard almost unchanged.
  - Serve the files and models statically.
  - Replace the `config`/`clip/*` fetches with real URLs or object URLs.
  - Replace `window.Compare.postMessage` with a callback.
  - Decode brotli in the browser, for example with a WASM brotli decoder,
    because the `.anim.bin.br` objects have no Content-Encoding.
- The dashboard can read `comparisons[]` straight from the session document.
  To locate each side's clip and analysis, use `comparisons[].left.position`
  as an index into `clips[]`, take the stem from `clips[i].path`, and look up
  `model_animations` and `model_clips`. This is an alternative to the app's
  sideTakes lookup and should give the same takes when both sides are in one
  session.
- Nothing needs computing client-side except the bar fractions
  (`|v| / max(|L|,|R|)`) and the clock mapping.
