# Patient app: Left vs Right screen and the single-exercise replay

Reference for rebuilding the patient app's **Left vs Right** comparison (and, for contrast, its single-take replay) in the web dashboard. Taken from the Flutter patient app ("Smartan-Rehabilitation"), read on 17 Dec 2026. Nothing in that repo was checked out or changed.

## Which code this describes

| Ref | Commit | Date | Has Left vs Right? |
|---|---|---|---|
| `origin/main` | `52ab6d1` "viewer update" (Jebin321) | 16 Dec 2026 | **yes**: this doc is read from here |
| `origin/main~2` | `e271a92` "side by side implementation" | 16 Dec 2026 | introduced every `sides/` file |
| `origin/testing` | `be2762c` "Weekly report card ..." | 17 Dec 2026 | **no** |

`origin/testing` does **not** contain `origin/main` (`git merge-base --is-ancestor origin/main origin/testing` returns false). Testing has none of `lib/data/side_comparison.dart`, `lib/screens/sides/*`, or `assets/web/side_compare.{html,js}`. Its 3 commits beyond main are weekly-report and progress-page work. So **every excerpt below is `@ origin/main (52ab6d1)`** unless it says otherwise. 52ab6d1 itself only added the set number to the header ("SET 2 · LEFT VS RIGHT") and to the take title, and replaced `comparisonOf(slug)` with `comparisonOfSet(set)` (pairing per set; see §1.4).

The writer side lives in **our own repo**: `~/rehab_pipeline/dispatcher/sides.py` (42896a2, 9 Dec) writes `comparisons`, and `dispatcher/clip_records.py` writes `clip_status`. The app computes none of the numbers.

Files involved (all paths relative to the app repo):

| File | Role |
|---|---|
| `lib/data/side_comparison.dart` | `SideComparison`/`SideCard`: parses `comparisons[]`; `sideReading()` formatting |
| `lib/data/take_side.dart` | `TakeSide` enum (`left`/`right`), `sideColour`, the "L"/"R" `SideMark` |
| `lib/screens/goniometer/side_colors.dart` | the two side hexes |
| `lib/data/training_history.dart` | `ClipRecord.fromMap` (side, pain, animation), `SessionRecord.fromDoc`, `comparisonOfSet` |
| `lib/screens/session_analytics_screen.dart` | entry point: tap an exercise, open Left vs Right or a single take |
| `lib/screens/sides/side_compare_screen.dart` | the screen: header, two panels, transport, readings table |
| `lib/screens/sides/side_takes.dart` | fetches each take's animation and analysis |
| `lib/screens/sides/side_stage.dart` | one WebView, the Flutter↔JS protocol, the `/config` it serves |
| `lib/screens/sides/side_focus.dart` | tap a table row: both bodies go to that reading together |
| `lib/screens/sides/viewer_server.dart` | loopback HTTP server that serves the page, scripts, clips, models |
| `assets/web/side_compare.html` + `side_compare.js` | the three.js page: 2 viewports, 1 clock, 1 orbit |
| `assets/web/{smplx_figure,mhr_figure,mhr_lbs,smplx_body,garments}.js` | body builders, shared with the single replay |
| `assets/web/{card_overlay,knee_overlay,leg_overlay}.js` | angle arcs and floating labels (the "MIN KNEE BEND knee 45°" tag) |
| `lib/data/clip_display.dart`, `lib/data/clip_analysis_loader.dart` | `display.npz` parse; `model_clips` and Storage lookup |
| `lib/screens/form_summary_screen.dart`, `lib/screens/viewer_screen.dart`, `lib/screens/clip_analysis_sheet.dart` | the single-take replay (expand button target) |

---

## 1. Data sources

### 1.1 Firestore: the session document

Path: `users/{uid}/{collection}/{gymId}_{yyyyMMdd_HHmmss}`, where `collection` is one of:

| `SessionKind` | collection |
|---|---|
| daily | `sessions` |
| initialAssessment | `initialassessmentsession` |
| generalAssessment | `general_assessment_session` |

(`lib/session_upload.dart`). The page reads it once (live via a snapshot listener, `SessionRecord.watch`). The fields it uses:

**`clips[]`** (written by the app, one entry per take, in filming order; the array **index** is the take's "position" in the cloud's sense):
```
{ exercise: "14", exercise_name: "High Knee Bent", path: "gym_sessions/{uid}/{stamp}/videos/14_2.mp4.enc",
  duration_s, set_index: 2, reps, position: "standing" /* STANCE string, not an index */,
  side: "left" | "right" /* only on one-leg exercises */, camera_meta }
```
A one-leg exercise's set is **two takes**, each with its own `set_index` (takes 1 and 2 are set 1, takes 3 and 4 are set 2). The video stem is `clipObjectName(id, setIndex)` = `"14"` for set_index 1 and `"14_2"` otherwise.

**`clip_status[]`** (written by the pipeline, `dispatcher/clip_records.py::_clip_status`):
```
{ position: <int index into clips>, exercise, state: pending|processing|done|failed,
  animation: { anim_path, cam_position, model, frames, fps },   // once done
  cards: { "<label>": {value, unit} },                          // printed numbers
  error, reason, side: "left"|"right", side_warning: "the right leg was nearer the phone" | null }
```

**`comparisons[]`** (written by the pipeline, `dispatcher/sides.py::comparisons`): one entry per exercise that has both a left and a right take in this session:
```
{ exercise: "14", exercise_name: "High Knee Bent",
  left:  { position: <int index into clips>, state: "done" },
  right: { position: <int index into clips>, state: "done" },
  cards: [ { label, unit, left, right, gap, symmetry } ] }   // [] until BOTH are done
```

**`rehab_log`** (map, written by the app after each set): key = video stem (`"14"`, `"14_2"`), value `{pain: bool, pain_score: 0-10, reps_declared, reps, note, logged_at}`. This is where the pill's pain comes from.

**`model_animations[]`**: fallback for finding a take's animation (`{exercise, anim_path, cam_position, ...}`), matched by exercise and by the stem of `anim_path`.

Parsing, `ClipRecord.fromMap` @ `lib/data/training_history.dart`:
```dart
final debrief = debriefs?[dot <= 0 ? name : name.substring(0, dot)];   // rehab_log[video stem]
return ClipRecord(
  pain: switch (debrief) {
    {'pain': false} => 0,
    {'pain': true, 'pain_score': final num score} => score.round().clamp(0, 10),
    _ => null,                                       // not asked / skipped
  },
  side: TakeSide.fromWire(status?['side'] ?? m['side']),   // clip_status wins over clips[]
  sideWarning: warning.isEmpty ? null : warning,
  animation: ClipAnimation.fromMap(status?['animation']),
  ...
```
`SessionRecord.fromDoc` keys `clip_status` by its `position` and parses `clips` **by index** (`byPosition`), so a comparison's `left.position`/`right.position` finds its take directly.

### 1.2 Firestore: the per-take analysis record

`users/{uid}/{collection}/{sessionDocId}/model_clips/{autoId}`, queried `where('exercise', '==', slug)`. The app uses the record whose `state == 'done'` and whose video stem (`video`, else the last part of `storage_path`, cut at the first `.`) equals the take's stem. The newest `finished_at`/`updated_at` wins. Fields used:
- `analysis[]`: Storage paths. The app picks the entries ending `/analysis.json`, `/display.npz` and `/movements.json`.
- `angle_display.knee`: `"bend"` (0° = straight) or `"angle"` (180° = straight).

### 1.3 Storage files downloaded

| File | Where | Format / parse |
|---|---|---|
| Animation | `clip_status[i].animation.anim_path`, e.g. `gym_sessions/{uid}/{stamp}/output/14_2.anim.bin.br`. Fallback: `model_animations[]`, then listing `.../output/` | **Raw brotli**, no Content-Encoding header, so the bytes arrive compressed. Decompress, then it is a **pose blob**: `uint32 LE headerLen`, then `headerLen` bytes of JSON `{name: {dtype, shape, offset}, scalarName: value}`, then raw little-endian arrays at `4 + headerLen + offset`. SMPL-X clips have the key `pose` (plus `v_shaped`, `j_rest`, `frame_idxs` int32, `fps` float32, ...). MHR clips have `mhr_pose`/`mhr_shape`. Older objects may be a bare `.bin` or a `.zip` holding a `.bin` (+ `.jsonl`). |
| `analysis.json` | `.../output/{stem}_analysis/analysis.json` | JSON. Only `report.readings[]` `{label, value, unit, note, region}`, `report.ranges`, `report.jointPriority` are read. Used for the **single** replay's tiles. Left vs Right uses only display.npz through it |
| `display.npz` | beside analysis.json | numpy npz, spec in `rehab_pipeline/docs/DISPLAY_VALUES.md`. Gives per-frame `knee`/`hip`/`heel`/... series, `side[n]`, `frame_idxs[n]`, `card_*` arrays, `figure_card` (the default card), `figure_track` (`left_knee`, ...). This drives the arcs and the floating labels on the bodies |
| `movements.json` | beside them | general assessment only (goniometer); not used on Left vs Right |

The browser does the decode in `assets/web/smplx_body.js::decode` / `mhr_lbs.js::decodeBlob`:
```js
// assets/web/mhr_lbs.js @ origin/main
const headerLen = new DataView(buf).getUint32(0, true);
const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, headerLen)));
const dataStart = 4 + headerLen;
for (const [name, meta] of Object.entries(header)) {
  if (typeof meta !== 'object' || meta === null || !meta.dtype) continue;
  const n = meta.shape.reduce((a, b) => a * b, 1);
  out[name] = new Ctor(buf.slice(dataStart + meta.offset, dataStart + meta.offset + n * Ctor.BYTES_PER_ELEMENT));
```
Timeline: `times[i] = i / fps` for `i < frame_idxs.shape[0]` (`sessionTimesOf` in viewer_screen.dart). A take's length in seconds is `times.last`.

Shared model assets bundled in the app (not per patient): `assets/models/smplx_asset_v1.bin.br` (2.7 MB), `garments_v1.bin.br`, `smplx_neutral.glb` (fallback template), `mhr_asset_v1.bin` (27 MB, MHR model + solver data), `mhr_garments_v1.bin.br`. Which body plays a take is decided by `planSide` (side_stage.dart): an MHR clip plays on the MHR body. An SMPL-X clip of a non-standing stance is replaced by a bundled MHR *reference* movement if there is one. Otherwise the clip plays on the SMPL-X body.

### 1.4 How left and right are paired

The cloud pairs them (`dispatcher/sides.py`), one comparison **per exercise per session**, from the latest take of each side:
```python
# ~/rehab_pipeline/dispatcher/sides.py @ 42896a2
for record in ordered:                                   # records in clips-position order
    if record.get("side") in SIDES:
        by_exercise.setdefault(record.get("exercise"), []).append(record)
for exercise, records in by_exercise.items():
    takes = {side: _latest([r for r in records if r["side"] == side]) for side in SIDES}
    if None in takes.values():
        continue                                         # one side only: no comparison
def _latest(records):                                    # latest done take, else latest take
    done = [r for r in records if r.get("state") == "done"]
    return (done or records or [None])[-1]
```
The app pairs **per set** and then looks for the cloud's entry for that exact pair. `ClipRecord.setsIn` groups one-leg takes by `(sessionId, setNumber)` with `setNumber = (set_index + 1) ~/ 2`:
```dart
// lib/data/training_history.dart @ origin/main
SideComparison? comparisonOfSet(List<ClipRecord> set, {required String name}) {
  if (set.length != 2) return null;
  final takes = <TakeSide, ClipRecord>{for (final t in set) ?t.side: t};
  final left = takes[TakeSide.left], right = takes[TakeSide.right];
  if (left == null || right == null) return null;
  bool same(ClipRecord? a, ClipRecord b) => a != null &&
      (identical(a, b) || (a.storagePath != null && a.storagePath == b.storagePath && a.sessionId == b.sessionId));
  return comparisons.where((c) => same(c.takes[TakeSide.left], left) && same(c.takes[TakeSide.right], right)).lastOrNull
      ?? SideComparison(exercise: left.slug, name: name, takes: takes, states: const {}, cards: const [],
                        warnings: {for (final MapEntry(key: side, value: t) in takes.entries) side: ?t.sideWarning});
}
```
Because the cloud writes only the **latest** pair per exercise, an exercise filmed for 2 sets gets readings only on the set matching the latest takes. The other set opens with both bodies but **no table** ("readings show here once both legs have been analysed"). Keep this in mind on the web.

Entry point (`session_analytics_screen.dart`): tapping an exercise row builds choices with `setsIn`. A set that pairs becomes "Set N · Left vs Right" (icon `compare_arrows`, subtitle `"Symmetry {lowest.symmetry}% · {lowest.label}"` where `lowest` is the card with the smallest symmetry, or `"{n} readings compared"`). Any other take becomes "Set N · Left leg" etc. With one choice it opens directly. With several, a bottom sheet asks.

---

## 2. The readings table (READING | LEFT | RIGHT | SYM.)

**Every number is precomputed by the pipeline.** The app only formats it.

- **Rows**: `comparisons[k].cards`, in array order, which is **alphabetical by label** (`sorted(set(lc) & set(rc))`). Only labels that **both** takes printed (`clip_status[i].cards`, the viewer's "At a glance" readings) and whose two values are both numbers are included. The app drops any card whose `left` or `right` is not a number.
- **Label**: `card.label` as the pipeline wrote it ("Highest heel lift", "Longest hold", "Min knee bend", "Rep tempo").
- **Values**: `card.left`, `card.right` with `card.unit`, formatted by `sideReading`:
  ```dart
  // lib/data/side_comparison.dart @ origin/main
  String sideReading(num v, String unit) {
    final n = v == v.roundToDouble() ? '${v.round()}' : v.toStringAsFixed(1);
    return switch (unit) { 'deg' => '$n°', '' => n, _ => '$n $unit' };   // "81°", "21 cm", "1.8 s"
  }
  ```
- **SYM.**: `card.symmetry` (integer %, **smaller ÷ larger × 100 on absolute values**). Shown as `"$symmetry%"`, or `"–"` when null (both values 0):
  ```python
  # ~/rehab_pipeline/dispatcher/sides.py @ 42896a2
  hi = max(abs(lv), abs(rv))
  out.append({"label": label, "unit": lc[label].get("unit"), "left": lv, "right": rv,
              "gap": round(abs(lv - rv), 2),
              "symmetry": round(min(abs(lv), abs(rv)) / hi * 100) if hi else None})
  ```
  Example: heel lift 5 cm vs 30 cm gives 5/30 = 16.7, rounded to **17%**. `gap` = |left − right| is parsed but not displayed. If `gap` is missing, the app computes it.
- **Coloured bars**: under each LEFT/RIGHT figure, a 58 × 3 px bar, filled from the **right** edge, to `share = |value| / max(|left|, |right|)` (0 when both are 0). The larger side is always full. The bar is the side colour at 85% alpha over a track of `onCard` at 8% alpha with pill radius. SYM has no bar but keeps an empty 3 px line so its figure sits level.
  ```dart
  // lib/screens/sides/side_compare_screen.dart @ origin/main (_TableRow)
  final top = math.max(card.left.abs(), card.right.abs());
  _Cell(text: reading(side), colour: sideColour(side), share: top == 0 ? 0 : card.of(side).abs() / top)
  ```
- **Layout**: a container with radius 18, a 1 px `cardLine` border, fill `onCard` at 3%. Header row: fill `onCard` at 5%, padding 14/10, labels in mono 9 px with 0.16 tracking, `cardMuted`. Column flexes are **READING 6 : LEFT 4 : RIGHT 4 : SYM 3**. LEFT/RIGHT/SYM are right-aligned. Each side header has a 6 px dot plus "LEFT"/"RIGHT" in the side colour. If any row is tappable, a `touch_app_outlined` 13 px icon follows "READING". Rows have padding 11/11/14/11 and a 1 px `cardLine` top border. The label is Archivo 14.5 `onCard`, max 2 lines. Figures are Archivo 18 in the side colour (SYM in `onCard`), with a 6 px gap to the bar.
- **Row tap** (only rows whose label matches a display card on at least one take, `FocusTake.cardFor`, case/space-insensitive): puts that reading on **both** bodies (see §3.6). The picked row gets an `acc` 16% tint and a 3 px `acc` left border. The others fade to 50% opacity. A second tap removes the reading and pauses.
- **Below the table**: for each `side_warning`, a line in `RiskColors.warning` `#FAB219`, size 13: `"Left leg: check the video, the right leg was nearer the phone."`
- `SideComparison.lowest` (the card with the minimum symmetry) is used only for the session-list subtitle.

---

## 3. The 3D viewer

### 3.1 Technology

- **One** `WebViewWidget` (webview_flutter) holds **both** bodies. Before e271a92 there were two WebViews and two clocks. The new page exists to fix that: one WebGL context, one copy of each model, one clock.
- The page is `assets/web/side_compare.html`. Scripts are plain `<script>` tags for **three.js r128 UMD** (`lib/three.min.js`), `lib/OrbitControls.js`, `smplx_body.js`, `garments.js`, `smplx_figure.js`, `leg_overlay.js`, `knee_overlay.js`, `card_overlay.js`. Then `<script type="module" src="side_compare.js">` imports `mhr_lbs.js` and `mhr_figure.js`. `GLTFLoader.js` loads lazily only for the GLB fallback.
- Background: CSS `linear-gradient(#07100C, #16231B)`. The canvas is transparent (`setClearColor(0,0)`) and draws only the bodies.
- **Served by `ViewerServer`** (viewer_server.dart): a `dart:io` `HttpServer` on `127.0.0.1:<random port>`. Every URL is under a random 128-bit hex token (`http://127.0.0.1:PORT/{token}/side_compare.html`). Requests must carry the token in the path, or in the Referer for root paths, and the `Host` must be `127.0.0.1:PORT` (DNS-rebinding guard). Headers are `Referrer-Policy: same-origin` and `Cache-Control: no-store`, with no CORS. It uses HTTP rather than `file://` because a file page cannot XHR the meshes or import ES modules. **On the web dashboard none of this is needed**: serve the same JS as static assets and get the clips from Storage with signed URLs or the SDK.

Routes the page fetches (relative to the token root), from `side_stage.dart`:

| Route | Answers with |
|---|---|
| `config` | JSON from `sideStageConfig` (below) |
| `clip/left`, `clip/right` | the take's **decompressed** pose blob (or a bundled MHR reference clip) |
| `smplx_asset.bin` | brotli-inflated `smplx_asset_v1.bin.br` |
| `garments.bin` | inflated `garments_v1.bin.br` |
| `smpl_model.glb` | `smplx_neutral.glb` (only when a clip lacks `v_shaped`/`j_rest`) |
| `mhr_asset.bin` | `mhr_asset_v1.bin` (27 MB, streamed in 4 MB chunks) |
| `garments_mhr.bin` | inflated `mhr_garments_v1.bin.br` |
| `*.js` | any script under `assets/web` |

`/config`:
```dart
// lib/screens/sides/side_stage.dart @ origin/main
{ 'gap': 8.0,                                   // px between the halves, left undrawn
  'sides': [ {'side': 'left', 'kind': 'smplx'|'mhr', 'clip': 'clip/left', 'cam': 'source'?, 'seconds': 12.3},
             {'side': 'right', ...} ],            // null entry for a side with nothing to play
  'mhr': { 'bodyColor': 0x9FB8AB, 'correctives': true, 'cacheFrames': 256 } }
```

### 3.2 Layout inside the page (two viewports, one canvas)

One `WebGLRenderer` (antialias, pixel ratio ≤ 2) fills the page. Each half gets its own `Scene`, lights and `PerspectiveCamera`, drawn with `setViewport`/`setScissor`:
```js
// assets/web/side_compare.js @ origin/main
const half = Math.max(1, (W - gap) / 2);
v.x = v.index === 0 ? 0 : half + gap;  v.w = half;  v.h = H;  v.camera.aspect = half / H;
```
Index 0 is **left**, index 1 is **right**. Flutter clips the WebView to two rounded cards (radius 22, 8 px gap) with `_HalvesClipper`, so the cut matches.

Lights per half are copied from the single viewers: `HemisphereLight(0xbfd4c8, 0x0b1410, 0.9)`, a key `DirectionalLight(0xffffff, 1.15)` at (2.5, 4, 3), and a rim `DirectionalLight(0x6fe3a8, 0.5)` at (−2.5, 1.5, −3). Camera FOV is **42° for MHR** and **38° for SMPL-X**. Output encoding is sRGB for MHR and linear for SMPL-X, and the MHR body colour is `#9FB8AB`.

### 3.3 Cameras: one orbit drives both

A hidden unit "rig" camera carries the only `OrbitControls` (pan off, damping 0.08, rotateSpeed 0.9, zoom distance 0.4–2.5 as a **multiplier** of each body's fitted distance). Every frame, each half's camera copies the rig's direction, scaled to its own body:
```js
v.camera.position.copy(rig.position).multiplyScalar(v.span).add(v.look);   // span = fitted dist (or card zoom)
v.camera.up.copy(rig.up); v.camera.lookAt(v.look);                          // look = body centre (or card centre)
```
`fit(v)` frames the body's bounding box by both height and width (a half is narrow): `dist = max((h/2)/tan(fov/2), (w/2)/(tan(fov/2)*aspect)) * margin + depth/2`, with margin 1.15 for MHR and 1.25 for SMPL-X. So **dragging either half turns both bodies the same way**, and each stays framed. `compareResetView()` points the rig back to (0, 0, 1), the front.

### 3.4 One clock drives both: the sync method

The clock is one number, **`p` from 0 to 1**, a share of the movement. Each take plays at `p × its own length`, so the **shorter take is slowed** and both reach their end and **loop together**. A round of the clock lasts as long as the **longest** take (`clockSeconds`), so neither plays faster than it was filmed.
```js
// assets/web/side_compare.js @ origin/main
function tick(now) {
  const dt = lastTick ? Math.min((now - lastTick) / 1000, 0.25) : 0;
  if (playing && seconds > 0) { p += (dt * speed) / seconds; if (p >= 1) p -= Math.floor(p); }
  ...
  if (posePending || (playing && now - lastPose >= POSE_MS - 1)) { pose(); lastPose = now; }   // POSE_MS = 1000/30
  if (playing && now - lastPost >= POST_MS) { lastPost = now; postTime(); }                   // POST_MS = 100
}
function pose() {
  for (const v of views) {
    if (v.entry.kind === 'smplx') { f.setTime(shareOf(v) * f.duration); f.place(); f.follow(false); }
    else { const frame = Math.round(shareOf(v) * (v.figure.totalFrames - 1)); if (frame !== v.frame && f.showFrame(frame)) v.frame = frame; }
  }
}
```
- Bodies are posed **at most 30 times a second**. SMPL-X clips are sampled at about 10 fps and interpolated (slerp) between keyframes. MHR shows the nearest whole frame, which is solved on the CPU and cached (256 frames, 16-bit packed), and a background `precompute()` solves ahead.
- The page redraws **only when something changes** (clock, orbit, body arriving, glide) and sleeps when idle.
- `LAST = 0.9999` caps p (at exactly 1 an SMPL-X clip would wrap to frame 0).
- Flutter shows the position on its own `Slider`. The page posts `{type:'time', p}` about every 100 ms, and a Flutter `Ticker` advances `p += dt/seconds` between posts so the thumb moves at frame rate.
- **Scrubbing**: drag start pauses (and remembers it was playing). Each move sends `compareSeek(p, false)`, throttled to one per 50 ms. Drag end sends `compareSeek(p, true)` and resumes if it was playing.
- The screen **autoplays** once the page posts `ready`. While a take's full replay is pushed over it, it pauses and calls `compareRelease()` (drops MHR caches). It calls `compareRestore()` on return and resumes if it was playing.

### 3.5 JS message API (Flutter ⇄ page)

Flutter → page (`controller.runJavaScript`), all `window.*`:

| Call | Meaning |
|---|---|
| `compareSetPlaying(bool)` | play/pause the one clock |
| `compareSeek(p, settle)` | move the clock to p ∈ [0, 0.9999]. `settle` = end of drag, which posts `time` back |
| `compareSetSpeed(s)` | speed multiplier (defined, but the compare screen never calls it: no speed control) |
| `compareResetView()` | orbit back to the front |
| `compareSetAngles(side, {knees:{l,r,bend}, cards: overlayPayload\|null})` | the take's display.npz numbers for its overlays (resets to the default card) |
| `compareShow(side, {card: i} \| {joint: 'left_knee'} \| null)` | what that body's overlay shows. null = default (figure card) |
| `compareFocus({key, left:{from,at,to}, right:{...}} \| null)` | a compared reading on both bodies (§3.6) |
| `compareRelease()` / `compareRestore()` | page hidden or back |

Page → Flutter (JavaScript channel `Compare`, `postMessage(JSON.stringify(obj))`):

| Message | When |
|---|---|
| `{type:'side', side, ok, message?}` | one half built, or failed |
| `{type:'ready', seconds}` | both halves settled. `seconds` = clock length at speed 1 |
| `{type:'time', p, playing}` | about every 100 ms while playing, and on settle/play/focus |
| `{type:'clock', seconds}` | the clock length changed (a focus started or ended) |
| `{type:'jointTap', side, track\|null}` | a tap (under 8 px and 400 ms) on a joint of that body. Flutter decides: tapping the same joint again or empty space goes back to default, another joint shows that joint |
| `{type:'error', message}` | page failure |
| `{type:'log', text}` | diagnostics |

Build order: the page fetches `config`, builds the **left half first**, then the right (the second reuses the loaded models), posting `side` for each, then `ready`.

### 3.6 Tapping a reading row: both bodies come to it together (`side_focus.dart`)

For each side, find the take's display card with the row's label. Its **window** (shares of the take, 0–1) is `{from, at, to}`: `at` is the card's frame. `from`/`to` are the card's `play_start..play_end`, or the rep containing `at` if that span is under 2 frames, or the whole take. Frames map to shares through `frame_idxs`, matched to the nearest source-video frame. Then:
```dart
key = average over sides of (at - from) / (to - from)     // where on the clock both are at the reading
span = any card.span && playEnd > playStart                // hold/tempo: loop the stretch; else hold still
```
The page remaps the clock per side so that both bodies hit their reading at `p == key`:
```js
// assets/web/side_compare.js @ origin/main
function shareOf(v) {
  const q = Math.min(p, LAST);
  const w = focus && v.entry ? focus[v.entry.side] : null;
  if (!w) return q;
  const k = focus.key;
  const s = q <= k ? (k > 0 ? w.from + (w.at - w.from) * (q / k) : w.at)
                   : (k < 1 ? w.at + (w.to - w.at) * ((q - k) / (1 - k)) : w.at);
  return Math.max(0, Math.min(LAST, s));
}
```
Flutter also sends `compareShow(side, {card: index})`, sets the slider to `key`, and plays if `span`, else pauses. Each half's camera **glides** (650 ms, ease-in-out-quad) in on its card's marks. The two cameras share one orbit turn, square to the cards' planes plus a 0.18 tilt from above.

### 3.7 The floating label ("MIN KNEE BEND · knee 45°")

Drawn by `card_overlay.js`, one instance per half, as an HTML element positioned over that half (`.half` div). With nothing picked, it shows the file's **figure card** (`display.npz` `figure_card`, the exercise's main joint, e.g. "Min knee bend"). If `figure_card == -1`, it shows the joint that moves most.
- Markup: `<div class="cardTag"><small>{card.label}</small><span><b>{value}</b><i></i></span><em>{live sub-line}</em></div>`.
- `<small>` is the card label, **uppercased by CSS**: "MIN KNEE BEND".
- `<b>` is `caption(series) + ' ' + value + unit`. The value is the card's series (`knee`) **on the display row currently on screen**, so it **changes as the take plays**: it is *not* the card's fixed value. Caption words: `knee|hip|heel|ankle` print their own name; `hold_clock → "held"`, `offline → "off line"`, `sway → "sideways"`, `tempo_clock → "rep 2 ↑"`. The unit is `°` for `deg`, otherwise the unit word.
- The display row comes from the body's current frame mapped by `frame_idxs` → display.npz `frame_idxs`. Rows with no value hide the label.
- Styles: `background rgba(9,20,15,.84)`, border `1px rgba(159,184,171,.26)`, radius 12, padding `5px 9px 6px`, 600 13px system font with tabular numbers, label 8.5 px with .09em tracking in `rgba(159,184,171,.8)`, value 700 15 px. While the row is inside the card's `[start, end]` window it gets class `.lead`: border `rgba(126,209,168,.5)`, value colour **`#7ed1a8`**. A tapped joint on the non-working leg gets `.other`: value **`#9fbaff`**, border `rgba(134,168,255,.5)`.
- With it come an angle arc at the joint (target green `0x5ee0a0`, `PEAK`), leg bones and dots (leg_overlay), and blinking "beep" dots on tappable joints (`#5ee0a0`). The joint's trajectory is drawn only for a **picked** card, never for the default.
- In display.npz v2 the old knee readout (knee_overlay) is suppressed and the card is the label.

### 3.8 Panel chrome (Flutter, over the WebView)

Each half card: fill `darkCanvas #07100C` under the WebView, a 1 px `cardLine #274434` border, radius 22.
- **Side pill**, top-left at 8/8: height 26, black at 55% alpha, pill radius, padding 3/0/9/0. A 20 px circle `SideMark` in the side colour with "L"/"R" (700 weight, ink `#02120C`), then text 12.5 in `onCard`: `"Left"` (pain null), `"Left · No pain"` (pain 0), or `"Left · Pain 3/10"`.
- **Expand button**, top-right at 4/4: a 34 px circle, black at 40% alpha, `cardLine` border, icon `open_in_full_rounded` 16 px. It pushes the **single-take replay** (`FormSummaryScreen(onStage: true)`, title `"{name} · Left leg"` or `"{name} · Left leg · Set 2"`) for that take.
- Loading: a 24 px spinner in `acc`. Failure: centred muted text (see §6).

---

## 4. Screen layout (whole page)

`Scaffold(background: cardTop #020504)` → `SafeArea` → Column, gutters 26 px:
1. **Header**: back button, then a column with a mono label in `acc` ("LEFT VS RIGHT", or "SET 2 · LEFT VS RIGHT" when the exercise has more than 1 set) and the exercise name in Archivo 20 `onCard`, 1 line.
2. 14 px gap.
3. **Stage area**, `flex 3`: the two half cards (§3.8) with the WebView clipped to them.
4. 10 px gap.
5. **Transport**: a 52 px circle play/pause button (fill `acc` and icon `onAcc` when enabled; `cardLine`/`cardMuted` when disabled, before ready), then a 6 px gap and a full-width `Slider` (track 3 px, active `acc`, inactive `cardLine`, thumb `acc`). No time labels and no speed control.
6. **Readings**, `flex 2`, the only scrolling part (a WebView inside a scroll view would lose drags): the table (§2), or the not-ready line, then any side warnings.

The single page has no "pick a reading on the body" sheet: tapping table rows is the interaction.

---

## 5. Single-exercise replay (for contrast)

Opened for a take of an exercise that is not one-leg, a lone side take, or from a panel's expand button. `FormSummaryScreen` waits for the take (`clip_status`/`model_animations`) and shows "reviewing" + "Check now" while the session is pending/processing. It then shows `ViewerScreen`:
- **Full-bleed stage**: SMPL-X (`SmplPlaybackView`, `smpl_viewer.html`) or MHR (`MhrViewerStage`, `mhr_viewer.html`) in their own WebView, with the same overlays (`card_overlay.js`), a top scrim 190 px high, and a top bar with back and the title (Archivo 16).
- A **draggable bottom sheet** (`ClipAnalysisSheet`). At rest, about 262 px plus the inset:
  - Transport row: play, scrubber **with a clock**, and a **speed** toggle cycling 0.5x → 1x → 2x.
  - **Tiles**: a 2-column grid of `analysis.json` `report.readings` (tile radius 14, label mono 8.5 `cardMuted`, figure Archivo 22 + unit 11). Tapping a tile with a display card puts the card on the body: still (frame) or looping (span). The camera glides in, the tile lights (`acc` 16% fill, 1.5 px `acc` border, glow) and the others dim to 38%.
  - Dragged up: "Major check points" (dwell chart: time at each part of the range, "held most", score), then "Range of motion" bars with live cursors.
- An **"eye" toggle** swaps the tiles for an `AngleTable`: every measured joint, left leg beside right, live per frame. Working-leg column `#7ED1A8`, other leg `#86A8FF`.
- A general assessment (has `movements.json`) shows the **digital goniometer** instead: joint cards on both edges (left mint `#2FE3B0`, right amber `#FFC46B`) and a reach map.

Differences from Left vs Right: one body, own clock with speed, a seekable clock readout, readings from analysis.json (not `comparisons`), and a tap-to-focus on tiles instead of table rows.

---

## 6. Colours and visual spec

| Token | Hex | Use |
|---|---|---|
| **Left side** `SideColors.left` | **`#2FE3B0`** (mint green) | L mark, LEFT header, left figures and bars |
| **Right side** `SideColors.right` | **`#FFC46B`** (amber / orange) | R mark, RIGHT header, right figures and bars |
| SideMark ink | `#02120C` | the "L"/"R" letter |
| `darkCanvas` | `#07100C` | half-card fill, WebView background, gradient top |
| page gradient bottom | `#16231B` | `side_compare.html` body |
| `cardTop` (page bg) | `#020504` | Scaffold |
| `cardBottom` | `#123226` | |
| `onCard` | `#F4FFF8` | text |
| `cardMuted` | `#A7BCAF` | muted text, table header |
| `cardLine` | `#274434` | borders, inactive slider |
| `acc` | dark theme `#46E37D` / light theme `#A4F06B` | header label, play button, slider, picked row |
| `onAcc` | dark `#07100C` / light `#0D4F48` | play icon |
| warning | `#FAB219` | side warnings |
| body (MHR) | `#9FB8AB` | |
| label `.lead` value | `#7ED1A8` | floating label while in the card's window |
| other-leg value | `#9FBAFF` (arc `#86A8FF`) | tapped joint on the non-working leg |
| arc / target | `#5EE0A0` | PEAK |
| limit | `#F2C14E` | |
| reference marks | `#8FD8D0` | |
| trail | `#5FB894` | |

Fonts: Archivo (titles, figures), Instrument Sans (body, pill text), JetBrains Mono uppercase (labels). Radii: card 22, table 18, pill 999. Gutter 26 px.

---

## 7. Edge cases

| Case | What the app does |
|---|---|
| A set has only one side filmed | `comparisonOfSet` returns null. The session sheet lists it as a single take "Set N · Left leg" and opens the single replay. The pipeline writes no `comparisons` entry |
| Both filmed, cloud not finished (or not the latest pair) | A placeholder `SideComparison` with empty `cards`. The bodies still load if the animations exist. Instead of the table: *"The readings show here once both legs have been analysed."* `cards` stays `[]` until **both** takes are `done` |
| A take is in `comparisons` but missing from `clips` | That half shows *"No left leg in this session"* (or right) and the other half plays alone |
| No animation yet (no `anim_path`, nothing in output/) | The half shows *"Replay not ready yet"* |
| Old/unplayable format | *"Recorded in a format that no longer plays"* |
| Download/decode throws | *"The replay couldn't be loaded"* |
| The page reports `side ok:false` for a half | That half: *"The replay couldn't be loaded"*. If at least one half drew, it plays alone |
| Whole stage fails or takes more than 60 s | A cover over both cards: *"The 3D bodies couldn't be shown"* + reason + **Try again** (a fresh WebView/server; resets to p = 0, paused) |
| Loading | A spinner per half until both have settled (fetched, or known missing). The stage is built only then |
| Pain missing (`rehab_log` has no entry, or pain true with no score) | The pill shows just `"Left"`. `pain:false` gives `"Left · No pain"`, a score gives `"Left · Pain N/10"` |
| `display.npz` missing for a take | Its body plays with no arcs/labels. Rows matching only that side can still focus the other side. A row with no card on either side is not tappable |
| Takes of different length | The shorter one is slowed so both span the same clock and loop together |
| `side_warning` present | An amber line under the table per side |
| Symmetry null (both 0) | SYM shows `–`. Bars are 0 |
| Several sessions in one day (assessment) | `SessionRecord.together` concatenates every part's `comparisons`. Pairing still matches on `storagePath + sessionId`, so a comparison never crosses sessions |

---

## 8. Notes for the web rebuild

- Reading path: session doc → `comparisons[k]` (rows, states) → `clips[left.position]` / `clips[right.position]` (stems, `rehab_log` pain) → `clip_status[position].animation.anim_path` (brotli pose blob) → `model_clips` where `exercise == id` and the stem matches → `display.npz` (overlays/labels).
- `comparisons[].left.position` and `clip_status[].position` are **integer indexes into `clips`**. `clips[].position` is the **stance string**. They share a name and are not the same thing.
- The JS (`side_compare.js` + the figure and overlay scripts) is plain browser code with no Flutter dependency. It only needs `config`, `clip/left|right` and the model files at relative URLs, plus a `window.Compare = {postMessage}` shim to receive events. It can be hosted nearly as is in a Next.js page (iframe or direct), with React driving `window.compare*`.
- Not found: any speed control, time readout, or "reset view" button on the Left vs Right screen (the API exists, the screen does not use it). Also no app-side symmetry or gap computation beyond the `gap` fallback `|l − r|`.
