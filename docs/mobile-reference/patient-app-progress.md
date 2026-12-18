# Patient app: the Progress line chart

Reference for rebuilding the patient app's **Progress line chart** (one exercise, one metric, Day 0 then one point per week, tap a week for its days) in the web dashboard. Taken from the Flutter patient app ("Smartan-Rehabilitation"), read on 17 Dec 2026. Nothing in that repo was checked out or changed: everything below comes from `git show origin/testing:<path>`.

Out of scope, and only mentioned where they share data with the chart: the "weekly report" ticket card (`KneeGainBanner`/`WeeklyKneeCard`), the "Then vs now" stick figures (`_ThenAndNow`), the "Your weeks" rings (`_WeekByWeek`/`WeekRings`) and the 3D replay (`_Moment3D`).

## Which code this describes

| Ref | Commit | Date | Note |
|---|---|---|---|
| `origin/testing` | `be2762c` "Weekly report card: best knee angle exercise pill, knee badge, aligned stub; simpler report card titles" (aruxshi) | 17 Dec 2026 | **every excerpt is from here** |
| `origin/testing~3` | `57c2bee` "Weekly report: week averages, heel/hip/ankle tabs, week-to-day graph, ..." | 15 Dec 2026 | introduced week averages, metric tabs and the week-to-day drill-down |

`origin/testing` does **not** have `origin/main`'s Left vs Right work (`ClipRecord.side`, `comparisons`). See §1.5 for what that means for two-side exercises.

Files (paths relative to the app repo):

| File | Role |
|---|---|
| `lib/data/knee_progress.dart` (964 lines) | `KneeMetric`, `KneeMoment`, `KneeDay`, `KneeWeek`, `KneeSeries`, `KneeProgress`, `KneeProgressLoader`, `bestHeldBend`: all data rules |
| `lib/screens/knee_progress_screen.dart` (3743 lines) | `KneeProgressScreen` (the page, l. 834-1355), `_Trend`/`_TrendKey`/`_TrendNote` (l. 2344-2522), `_SessionTrend` + `_SessionTrendPainter` (the chart, l. 2527-3039), `_BackToWeeks`, `_MetricTabs`, `_ExerciseChips` (l. 3052-3264) |
| `lib/data/clip_display.dart` | `ClipDisplay.fromNpz`: display.npz parse (series, `_dp`, cards, `figure_card`) |
| `lib/data/training_history.dart` | `SessionRecord.fromDoc` (date from the doc id), `TrainingHistory.load` |
| `lib/data/session_store.dart` | the session window: newest 120 per collection |
| `lib/screens/progress_screen.dart` | Progress tab: the session list. Only hosts `KneeGainBanner` (l. 373), which opens `KneeProgressScreen(initialExercise: slug)` |
| `lib/theme_palette.dart` | `mint` `#A4F06B`, `deepTeal` `#0D4F48` |

---

## 1. Data: one number per clip

### 1.1 What is read

For each session in the window (§7), the app reads `users/{uid}/{collection}/{sessionId}/model_clips` (all docs), keeps those with `state == 'done'`, takes the `analysis[]` entry ending `/display.npz`, downloads it (max 8 MB) and reduces it in an isolate to one small JSON per clip.

```dart
// lib/data/knee_progress.dart:836-857 @ origin/testing (be2762c)
final path = files.where((p) => p.endsWith('/display.npz')).firstOrNull;
if (path == null) continue;
final slug = d['exercise']?.toString().trim() ?? '';
...
final angles = d['angle_display'];
final kneeForm = angles is Map ? angles['knee']?.toString() : null;
...
final bytes = await ref.getData(8 * 1024 * 1024);
final found = await compute(_bestOf, (bytes: bytes, kneeForm: kneeForm));
```

The exercise is `model_clips.exercise` (the slug, e.g. `"14"`). The session date is parsed from the **doc id** stamp `{gymId}_{yyyyMMdd_HHmmss}` as a local `DateTime` (`training_history.dart:383-405`), not from `uploaded_at`.

### 1.2 Knee bend: the deepest bend held for three frames (a max)

Series: `knee` (per-frame, the working leg's knee, `side[n]` says which leg), scaled by `knee_dp`, masked by `knee_valid`. **Not** `figure_track`/`left_knee`/`right_knee`.

```dart
// lib/data/knee_progress.dart:916-953 @ origin/testing (be2762c)
final raw = d.series['knee'];
if (raw == null || raw.length < 3) return null;
final scale = math.pow(10, d.decimals['knee'] ?? 0).toDouble();
final values = [for (final v in raw) v == null ? null : v / scale];
final measured = values.whereType<double>().toList();
if (measured.length < math.max(10, (values.length * 0.3).ceil())) return null;
final fc = d.figureCard;
if (fc == null || fc < 0 || fc >= d.cards.length) return null;
if (d.cards[fc].series != 'knee') return null;
final sorted = [...measured]..sort();
final asAngle = d.kneeAsBend == false ||
    (d.kneeAsBend == null && sorted[sorted.length ~/ 2] > 120);
if (asAngle) return null;
...
for (var i = 1; i < values.length - 1; i++) {
  final a = values[i - 1], b = values[i], c = values[i + 1];
  if (a == null || b == null || c == null) continue;
  final held = math.min(bendOf(a), math.min(bendOf(b), bendOf(c)));
  if (held > best) { best = held; bestFrame = i; }
}
if (bestFrame < 0 || best <= 0 || best > 165) return null;
return (frame: bestFrame, bend: best.round(), rep: rep);
```

Rules, in order. A clip gives **no reading at all** (no knee, and so no heel/hip/ankle either, §1.3) when:
- the `knee` series is missing or has under 3 rows;
- fewer than `max(10, ceil(30% of rows))` rows are valid;
- `figure_card` is missing or `-1`, or the figure card's series is not `knee`. So a calf raise (figure card = ankle) or a leg raise is never on the chart;
- the knee reads as the joint angle: `angle_display.knee == 'angle'`, or, when the record does not say, the median valid value is > 120;
- the result is ≤ 0 or > 165.

Value = **max over i of min(knee[i-1], knee[i], knee[i+1])**, all three valid, rounded to whole degrees. Bigger = more bend.

### 1.3 Heel, hip, ankle: the pipeline's own card value

These are not computed from the series. They are the **first card per series**, in card order, that has a value and passes `KneeMetric.of`. The value is `card_value` (already divided by `10^card_dp` at parse) multiplied back to an integer.

```dart
// lib/data/knee_progress.dart:884-900 @ origin/testing (be2762c)
for (final c in d.cards) {
  if (!c.hasValue || taken.contains(c.series)) continue;
  if (KneeMetric.of(c.series, c.unit, c.decimals, c.label) == null) continue;
  taken.add(c.series);
  readings.add({
    's': c.series, 'u': c.unit, 'dp': c.decimals, 'l': c.label,
    'v': (c.value * const [1, 10, 100, 1000][c.decimals.clamp(0, 3)]).round(),
    'src': c.sourceFrame, 'sec': d.fps == null ? null : f / d.fps!,
  });
}
```

```dart
// lib/data/knee_progress.dart:90-110 @ origin/testing (be2762c)
final name = switch ((series, unit)) {
  ('heel', 'cm') => 'Heel height',
  ('hip', 'deg') => 'Hip angle',
  ('ankle', 'deg') => 'Ankle angle',
  _ => null,
};
...
return KneeMetric(key: series, name: name, unit: unit == 'cm' ? ' cm' : '°',
                  decimals: decimals, label: label);
```
`KneeMetric.knee` is `(key: 'knee', name: 'Knee bend', unit: '°', decimals: 0)` (l. 46). Any other `(series, unit)` pair (sway, tempo, holds, `knee` cards themselves) is ignored. The card's label ("Highest heel lift") is kept in `label` but never shown on the chart.

### 1.4 Units and decimals

Values are kept as **integers in units of 10^-dp** (heel at dp 1 = tenths of a cm), so averages stay integers (§2).

```dart
// lib/data/knee_progress.dart:64-86 @ origin/testing (be2762c)
int get _scale => const [1, 10, 100, 1000][decimals.clamp(0, 3)];
String format(int v) => '${number(v)}${unit.replaceAll(' ', ' ')}';
String number(int v) => decimals == 0 ? '$v' : (v / _scale).toStringAsFixed(decimals);
String signed(int v) => v > 0 ? '+${format(v)}' : v < 0 ? '−${format(-v)}' : format(0);
int get steady => unit == '°' ? 2 * _scale : _scale ~/ 2;
int get axisStep => unit == '°' ? 10 * _scale : math.max(1, _scale);
```
- Format: `"108°"`, `"4.3 cm"` (non-breaking space before `cm`), signed `"+46°"`, `"−3°"` (U+2212 minus), `"0°"`.
- Per `DISPLAY_VALUES.md`, angle and height cards are dp 0, so in practice heel is whole cm. Then `steady` for heel = `1 ~/ 2` = **0** (any change is up or down) and `axisStep` = 1 cm. At dp 1, steady = 0.5 cm, axisStep = 1 cm.
- A series takes its metric (decimals) from its **first** session (`sessions.first.metric`, l. 362). Clips with different dp for the same series would be mixed without rescaling: ambiguous, probably never happens.

### 1.5 Two-side (left/right) exercises

`origin/testing` has no notion of side in this code: `git grep -n side origin/testing -- lib/data/knee_progress.dart` finds nothing. Each `model_clips` doc is one take. Per session, the **highest value across every take of that exercise wins**: every set, left and right alike (§2.1). The knee value of each take comes from its `knee` series, which is the working leg of that take. So a two-side exercise plots `max(left best, right best)` per session, with no record of which leg it was.

---

## 2. Aggregation

### 2.1 Per session: best clip

```dart
// lib/data/knee_progress.dart:747-775 @ origin/testing (be2762c)
// The best clip of each exercise in the session, for the knee and for each of its other readings.
final top = <(String, String), KneeMoment>{};
for (final j in clips) {
  ...
  for (final x in [m, ...KneeMoment.readingsFromJson(j, ...)]) {
    final k = (x.slug, x.metric.key);
    final held = top[k];
    if (held == null || x.value > held.value) top[k] = x;
  }
}
best.addAll(top.values);
```
One moment per (session, exercise, metric) = the **max** clip. Ties keep the first one read. Each metric picks its best clip independently (the session's best heel may come from a different set than its best knee).

### 2.2 Per day: mean of sessions; per week: mean of days

```dart
// lib/data/knee_progress.dart:272-296 @ origin/testing (be2762c)
KneeDay(this.sessions) : bend = _mean([for (final m in sessions) m.value]);
static int _mean(List<int> values) =>
    (values.reduce((a, b) => a + b) / values.length).round();
...
KneeWeek({...}) : average = KneeDay._mean([for (final d in days) d.bend]);
```
- Day = local calendar day of the session date. Day value = `round(mean(session bests))`.
- Week value = `round(mean(day values))`. Each day counts once, however many sessions it had. It is a mean of already-rounded day means.
- Rounding is Dart `.round()` on the integer-scaled value: half away from zero, at dp precision.
- `KneeDay.best` / `KneeWeek.best` = the max session (first on a tie). This is only the tap target (it picks what the 3D card shows). The plotted value is the average.

---

## 3. Day 0 and which session kinds count

### 3.1 Day 0 = the first initial-assessment day of this exercise, best of that day

```dart
// lib/data/knee_progress.dart:424-434 @ origin/testing (be2762c)
static List<KneeMoment> _dayZeroOf(List<KneeMoment> sessions) {
  final taken = sessions.where((m) => m.kind == SessionKind.initialAssessment);
  final first = taken.firstOrNull?.date.toLocal();
  if (first == null) return const [];
  return [for (final m in taken) if (DateUtils.isSameDay(m.date.toLocal(), first)) m];
}
```
`dayZero = _best(baseline)` (max value, l. 365). It is worked out **per exercise and per metric**, from that series' own moments:
- Only `initialassessmentsession` sessions can be Day 0. It is the earliest such session holding this exercise (for this metric). If several were filmed that calendar day, the highest value wins. It is **not averaged**.
- If the exercise was never in an initial assessment, `dayZero == null`. The page then says "your first session" / "First session" and measures from `sessions.first` (the earliest session best of any kind), but draws **no Day 0 point and no baseline**.
- A later initial-assessment session on another day is treated as an ordinary session of its week.

### 3.2 What goes into weeks

```dart
// lib/data/knee_progress.dart:346-369 @ origin/testing (be2762c)
final after = [
  for (final m in sessions)
    if (!baseline.contains(m) &&
        (baseline.isEmpty || m.date.isAfter(baseline.first.date)))
      m,
];
final first = (baseline.firstOrNull ?? sessions.first).date.toLocal();
final weekOne = DateTime(first.year, first.month,
    first.day + (baseline.isEmpty || after.isEmpty ? 0 : 1));
...
_weeks(after.isEmpty ? [_best(baseline)] : after, weekOne),
```
- Sessions filmed **before** Day 0's timestamp (even earlier the same day) are in no week and are **not plotted**.
- Sessions later on Day 0's own date fall into week 1 (§4).
- With only Day 0 so far (`_onlyDayZero`), Day 0 is also the single "week". The chart then shows one point, Day 0 (§5.1).

### 3.3 Session kinds

| Kind | Collection | Read? | Role |
|---|---|---|---|
| daily | `sessions` | yes, last 8 weeks | weekly points |
| initialAssessment | `initialassessmentsession` | yes, **any age** | Day 0 (first day), else ordinary weekly points |
| generalAssessment | `general_assessment_session` | yes, last 8 weeks: **not filtered** | treated like a daily session |

```dart
// lib/data/knee_progress.dart:728-734 @ origin/testing (be2762c)
final recent = history.sessions.where((s) =>
    !s.date.isBefore(since) || s.kind == SessionKind.initialAssessment).toList();
```
`TrainingHistory.load()` returns all three collections (`session_store.dart:63-80`), and the loader has no kind filter. A general-assessment clip would only appear if its display.npz passes §1.2 (figure card on a `knee` card, read as bend) **and** its `model_clips.exercise` slug is an exercise. Whether that ever happens depends on what the pipeline writes for general clips. The app does not guard against it: **ambiguous**. For our product rule (progress only for the assigned program), filter on the web explicitly: Day 0 from the initial assessment, weekly points from `sessions` only, and the general assessment excluded.

There is no "assigned programme" filter either. Any exercise filmed with a knee-bend figure card gets a series.

---

## 4. Weeks

```dart
// lib/data/knee_progress.dart:481-496 @ origin/testing (be2762c)
/// Weeks run from the day after Day 0, not from Monday
static int _weekOf(DateTime d, DateTime weekOne) {
  final local = d.toLocal();
  final days = DateTime.utc(local.year, local.month, local.day)
      .difference(DateTime.utc(weekOne.year, weekOne.month, weekOne.day)).inDays;
  // Filmed later on Day 0 itself: part of the first week.
  return days < 0 ? 1 : days ~/ 7 + 1;
}
```
- `weekOne` = **the day after Day 0** (local date). Week N = `weekOne + 7(N-1)` … `+6`. Example: Day 0 Mon 9 Nov 2026 → week 1 = 10–16 Nov; week 5 = 8–14 Dec. (The prompt's example "8–14 Dec" holds when Day 0 is 9 Nov.)
- No Day 0: `weekOne` = the first session's own date (week 1 starts on it).
- Day difference is taken in UTC on local Y/M/D, so DST days count as one day.
- `KneeSeries.weeks` holds **only weeks with a reading**, sorted. The chart plots only those, **evenly spaced by index**: a gap (Wk 2, Wk 5) is not drawn as a gap, and the trend colour compares adjacent plotted points across the gap.
- Empty weeks appear only in the out-of-scope "Your weeks" ring tiles (`knee_progress_screen.dart:1842-1883`): one tile per missing week, `"Week 6"` with note `"No reading yet"` if it is the current week, else `"No reading"`. A run of 5+ missing weeks shares one tile, `"Weeks 2 to 6"`. Runs come from `missingWeeks()` (`knee_progress.dart:507-518`), up to the week `now` is in.
- No cap on the week count in the data. The cap is the read window (§7): about 8 calendar weeks, plus Day 0.
- `KneeWeek.maxGapWeeks = 3` (l. 319) is used only by `gain`/`changeAt` (ticket/rings), **not by the chart**.

---

## 5. The chart (`_SessionTrend`, `_SessionTrendPainter`)

### 5.1 Points

```dart
// lib/screens/knee_progress_screen.dart:1006-1039 @ origin/testing (be2762c)
if (open == null) {
  if (day0 != null) rows.add((point: day0, label: 'Day 0', name: 'Day 0', target: day0, week: null, ...));
  for (final w in p.weeks) {
    if (identical(w.best, day0)) continue;          // only-Day-0 "week"
    rows.add((point: _at(w.best, w.average, w.start), label: 'Wk ${w.number}',
              name: 'Week ${w.number} average', target: w.best, week: w, ...));
  }
} else {
  for (final d in open.days) {
    rows.add((point: _at(d.best, d.bend, d.date), label: _short(d.date),
              name: _day(d.date), target: d.best, week: open, ...));
  }
}
```
| View | Points | x label | name (row under chart) |
|---|---|---|---|
| weeks | Day 0 (if any), then each week with data | `Day 0`, `Wk 1`, `Wk 5` | `Day 0`, `Week 5 average` |
| one week | each day of that week with data | `_short`: `9 Dec` | `_day`: `Wed 9 Dec` |

Day 0 is **not** a point in the day view.

### 5.2 Geometry and axis

```dart
// lib/screens/knee_progress_screen.dart:2725-2749 @ origin/testing (be2762c)
static const left = 34.0, right = 18.0, top = 34.0, bottom = 26.0;
static (double, double) scale(List<int> values, KneeMetric metric) {
  final step = metric.axisStep.toDouble();
  final pad = step * 0.8;
  var lo = ((values.reduce(math.min) - pad) / step).floor() * step;
  var hi = ((values.reduce(math.max) + pad) / step).ceil() * step;
  if (hi - lo < 3 * step) { final mid = (hi + lo) / 2; lo = mid - 1.5 * step; hi = mid + 1.5 * step; }
  if (lo < 0 && values.reduce(math.min) >= 0) { hi -= lo; lo = 0; }
  return (lo, hi);
}
static double xAt(int i, double width, int count) => count < 2
    ? (left + width - right) / 2 : left + (width - left - right) * i / (count - 1);
```
- Height **190 px**. Plot insets: left 34, right 18, top 34, bottom 26.
- `axisStep`: **10°** (degrees), **1 cm** (cm). Range = `floor((min − 0.8·step)/step)·step` … `ceil((max + 0.8·step)/step)·step`, at least 3 steps (centred), shifted up to start at 0 if it would go negative while all values are ≥ 0. Only the plotted values set the range: Day 0's value counts only when Day 0 is a point.
- Exactly **three gridlines**: `lo`, `(lo+hi)/2`, `hi`. Grid is 1 px `#2B5E56`. Labels are `metric.format(v.round())`, 10 px, `#BCDCD1`, right-aligned 8 px left of the plot. The middle one may be a half step (e.g. 50/85/120).
- One point → centred horizontally.
- Min spacing **34 px** per point. Below that the chart widens and scrolls horizontally, starting at the **newest** end (`reverse: true`), with the y labels pinned at the left on a surface-to-transparent gradient (`_TrendAxis`).
- x labels: 10 px at `plotBottom + 9`, centred and clamped to the canvas. Always drawn for the first, best and last point. Others only when spacing ≥ **44 px**. The chosen point's label is `#F4FFF8`, the others `#BCDCD1`. The best point's label is bold (w700).

### 5.3 Line, smoothing, per-segment colour

```dart
// lib/screens/knee_progress_screen.dart:2344-2372, 2847-2893 @ origin/testing (be2762c)
enum _Trend {
  up(_mint, Icons.trending_up_rounded, 'Improving'),
  steady(Color(0xFFFFB454), Icons.trending_flat_rounded, 'Holding steady'),
  down(_dropRed, Icons.trending_down_rounded, 'Bending less');
  String labelFor(KneeMetric metric) => this == down && !metric.isKnee ? 'Going down' : label;
  static _Trend of(KneeMoment from, KneeMoment to) {
    final d = to.value - from.value;
    final steady = to.metric.steady;
    return d > steady ? up : d < -steady ? _Trend.down : _Trend.steady;
  }
}
...
final mx = (a.dx + b.dx) / 2;
return Path()..moveTo(a.dx, a.dy)..cubicTo(mx, a.dy, mx, b.dy, b.dx, b.dy);
```
- Segment i→i+1 coloured by `d = v[i+1] − v[i]`: `d > steady` **Improving `#A4F06B`**. `d < −steady` **Bending less** (knee) / **Going down** (heel, hip, ankle) **`#FF8A80`**. Otherwise **Holding steady `#FFB454`**.
- `steady` = **2°** (degree metrics at dp 0), heel **0 cm** at dp 0 (0.5 cm at dp 1). Boundary inclusive: a change of exactly ±2° is steady. (`kSteadyDegrees = 5` in `knee_progress.dart:639` is for the ticket/rings colours, **not** the chart.)
- **Higher is always better**, for every metric, hip and ankle included. Nothing treats a lower value as better: best = max, trend up = increase.
- Smoothing: each segment is a cubic Bézier with both control points at the x-midpoint, at the start and end heights. That is d3 `curveBumpX`, not monotone or Catmull-Rom.
- Line stroke **2.8 px**, round cap/join. The segment **leading into** the chosen point gets an extra 10 px glow underneath, its colour at 28% alpha.
- Key above the chart (`_TrendKey`, only when there are > 1 points): three 14×3 px swatches + `Improving`, `Holding steady`, `Bending less`/`Going down`, 12 px `#BCDCD1`.

### 5.4 Shaded area

Per segment: the curve closed down to `plotBottom`, filled with a vertical gradient from the segment colour at **15%** alpha (**30%** for the segment into the chosen point) at `plotTop` to 0% at `plotBottom`. Anti-aliasing off so neighbours don't seam (l. 2860-2880).

### 5.5 Dots, selected ring, Best badge

- Dot: r **4.2**, fill `#0B3F39` (card surface), or `#F4FFF8` for the Day 0 point. Stroke 2 px in the incoming segment's colour (first point: `#86DCCB`). The best point gets no ordinary dot.
- Chosen: ring r **9**, 1.6 px, `#F4FFF8`.
- **Best** = max value, **a tie goes to the later point** (`>=`, l. 2553-2558). It can be the Day 0 point. Marker: halo r 12 `#A4F06B` @ 28%, dot r 6.5 `#A4F06B` with 2 px `#0B3F39` stroke. Pill `"Best 108°"`: 11 px w700 `#0D4F48` on `#A4F06B`, padding 7/3, fully rounded, 16 px above the dot, x clamped to `[left−4, width−w−2]`, y ≥ 2 (l. 2926-2962). The best is computed per view (weeks or days).

### 5.6 Day 0 baseline

```dart
// lib/screens/knee_progress_screen.dart:2799-2817 @ origin/testing (be2762c)
if (zero != null && values.length > 1) {
  final y = yAt(zero.value);
  final dash = Paint()..color = ink.withValues(alpha: 0.6)..strokeWidth = 1.3;
  for (var x = left; x < size.width - right; x += 8) {
    canvas.drawLine(Offset(x, y), Offset(math.min(x + 4, size.width - right), y), dash);
  }
  final t = _text('Day 0, ${_val(zero)}', SmartanType.text(size: 11, weight: FontWeight.w600, color: muted));
  t.paint(canvas, _clearSpot(t.size, y, size, points, points[best]));
}
```
- Dashed 4 on / 4 off, 1.3 px, `#F4FFF8` @ 60%, full plot width. Drawn only with a Day 0 **and** ≥ 2 points.
- Label `"Day 0, 62°"`, 11 px w600 `#BCDCD1`. Placed by `_clearSpot`, which tries x ∈ {right end, middle, left+6} × {4 px below, 4 px above} the line and takes the first spot ≥ 3 px clear of dots, curve and Best pill, else the clearest.
- It is also drawn in the **day view** (`start: p.dayZero` is always passed). Day 0's value is not in the day view's range there, so the line can fall outside the plot. It is not clipped. Looks like an oversight: on the web, clamp it or hide it in the day view.

### 5.7 Animation

The line reveals left-to-right over **900 ms** easeOutCubic (a clip rect). The Best marker fades in as the reveal passes it (over 40 px). Switching weeks↔days or exercise/metric runs an AnimatedSwitcher of **380 ms**: fade + scale 0.92→1.

---

## 6. Interactivity

### 6.1 Tap → choose, and drill into a week

```dart
// lib/screens/knee_progress_screen.dart:2753-2760 @ origin/testing (be2762c)
static int at(double dx, double width, int count) {
  if (count < 2) return 0;
  final step = (width - left - right) / (count - 1);
  final t = (dx - left) / step;
  final dot = t.round();
  final onDot = (t - dot).abs() * step <= math.min(16, step * 0.3);
  return (onDot ? dot : t.ceil()).clamp(0, count - 1);
}
```
```dart
// lib/screens/knee_progress_screen.dart:1220-1230 @ origin/testing (be2762c)
onSelect: (m) {
  final i = graph.points.indexOf(m);
  final week = graph.weeks[i];
  setState(() {
    _selected = graph.targets[i];
    // A week opens into its days; a day or Day 0 is only chosen.
    if (graph.week == null && week != null) _openWeek = week.number;
  });
},
```
- The tap hits the dot within `min(16 px, 0.3·step)`, otherwise **the point the segment leads to** (the right end). The whole chart area is tappable, x only.
- Week view: tapping **a week** opens its days. Tapping **Day 0** only selects it.
- Day view: tapping a day selects it.
- `"‹ All weeks"` pill (`_BackToWeeks`, chevron + `All weeks`, 12.5 px w700 on `#F4FFF8` @ 10%) sets `_openWeek = null`. The selection is kept, so the week holding it is chosen in the week view.
- Changing exercise or metric resets the selection and closes the week.

### 6.2 Which point is chosen

`selected` = `_selected` if it belongs to this series, else **`p.latest.best`**: the best session of the latest week with data (l. 1073-1076). The chosen point is the one whose week (week view) or day (day view) contains `selected`, else the **last** point (l. 1040-1048). So by default the latest week is chosen. After drilling in, the day holding that week's best session is chosen.

### 6.3 Card head

| Where | Week view | Day view |
|---|---|---|
| title (16 px) | `Your progress` | `Week 5` |
| right | `_sinceStart`: `+46° since Day 0` / `+46° since your first` / `Tap the line` | `‹ All weeks` button |
| sub (12 px `#BCDCD1`) | `Each point is a week’s average. Tap a week to see its days.` | `8–14 Dec. Each point is a day’s average.` |

(Curly apostrophe U+2019. The week span is `"{d}–{d} {Mon}"`, or `"{d Mon} – {d Mon}"` across months, l. 57-62.) `_sinceStart` (l. 2517-2522) uses `gainFromInitial` and literally says "since your first", with no "session".

### 6.4 Row under the chart

```dart
// lib/screens/knee_progress_screen.dart:1240-1251, 1362-1375 @ origin/testing (be2762c)
'${graph.names[graph.chosen]}, ${_val(graph.points[graph.chosen])}'     // left, 13.5 w700 #F4FFF8
_against(p, graph.points[graph.chosen])                                // right, 12.5 #BCDCD1
String _against(KneeSeries p, KneeMoment m) {
  final start = p.initial;
  if (start == null) return 'Film again to compare';
  final name = p.dayZero == null ? 'your first session' : 'Day 0';
  if (identical(m, start)) return 'Everything is measured from here';
  final d = m.value - start.value;
  final (more, less) = u.isKnee ? ('deeper', 'less') : ('higher', 'lower');
  return d > 0 ? '${u.format(d)} $more than $name (${_val(start)})'
       : d < 0 ? '${u.format(-d)} $less than $name (${_val(start)})'
       : '${u.format(0)} change from $name (${_val(start)})';
}
```
Left: `Week 5 average, 108°` · `Day 0, 62°` · `Wed 9 Dec, 105°`.
Right:
- knee: `46° deeper than Day 0 (62°)` / `4° less than Day 0 (62°)` / `0° change from Day 0 (62°)`;
- heel/hip/ankle: `1 cm higher than Day 0 (3 cm)` / `… lower than …`;
- no Day 0: `… than your first session (58°)`;
- on the Day 0 point: `Everything is measured from here`;
- with nothing to compare: `Film again to compare`.

Edge: with no Day 0, `initial` is a raw session but the plotted points are copies (`_at`), so `Everything is measured from here` never shows. The first week gets the `… than your first session` text.

### 6.5 Trend callout (`_TrendNote`)

Compares the chosen point with **the previous plotted point** (same view), not with Day 0.

```dart
// lib/screens/knee_progress_screen.dart:2480-2514 @ origin/testing (be2762c)
if (before == null) {
  return sessions.length < 2
      ? '${_reads(selected)}. The line grows from your next session.'
      : '${_reads(selected)} here. Tap the line after it to see what changed.';
}
String at(KneeMoment m) => '${names?[sessions.indexOf(m)] ?? _short(m.date)} (${_val(m)})'; // NBSPs
if (!u.isKnee) return switch (trend!) {
  _Trend.up => '${u.name} up ${u.format(d)}: from $from to $to.',
  _Trend.down => '${u.name} down ${u.format(-d)}: from $from to $to.',
  _Trend.steady => 'Only a ${u.signed(d)} change: from $from to $to.',
};
return switch (trend!) {
  _Trend.up => 'Your knee bent ${u.format(d)} more: from $from to $to.',
  _Trend.down => 'Your knee bent ${u.format(-d)} less: from $from to $to.',
  _Trend.steady => 'Only a ${u.signed(d)} change: from $from to $to.',
};
String _reads(KneeMoment m) => m.metric.isKnee ? 'Your knee bent ${_val(m)}' : '${m.metric.name} ${_val(m)}';
```
- Title (14 px w700, in the trend colour): `Improving` / `Holding steady` / `Bending less` (knee) or `Going down` (others). For the first point: `Where the graph starts`, flag icon, colour `#86DCCB`.
- Icon 20 px: `trending_up` / `trending_flat` / `trending_down` / `flag_outlined`.
- Box: the trend colour @ 13% over `#0B3F39`, radius 16, padding 12/11/12/12. Body 13 px `#F4FFF8`.
- Examples: `Your knee bent 11° more: from Week 4 average (97°) to Week 5 average (108°).` · `Heel height up 1 cm: from Day 0 (3 cm) to Week 1 average (4 cm).` · `Only a +1° change: from Mon 7 Dec (104°) to Wed 9 Dec (105°).` · first point: `Your knee bent 62° here. Tap the line after it to see what changed.` · single point: `Your knee bent 62°. The line grows from your next session.`

---

## 7. Pickers

### 7.1 Exercise pills

```dart
// lib/data/knee_progress.dart:610-635 @ origin/testing (be2762c)
const order = ['heel', 'hip', 'ankle'];
final out = [
  for (final e in bySlug.entries)
    if (e.value['knee'] case final knee?)
      KneeSeries(e.key, knee, readings: [for (final k in order) if (e.value[k] case final r?) KneeSeries(e.key, r)]),
];
out.sort((a, b) {
  final weeks = b.weeks.length.compareTo(a.weeks.length);
  if (weeks != 0) return weeks;
  return b.sessions.last.date.compareTo(a.sessions.last.date);
});
```
- One pill per exercise with **a knee series** (at least one clip passing §1.2). Order: **most weeks with data first, then the most recently filmed**.
- Label `exerciseName` = `WorkoutCatalogue.nameFor(slug)` of the latest session. Fallback: the slug, or `Day 0 assessment` when that session is an initial assessment.
- Shown only when there are > 1 exercises. Horizontal scroll, pill padding 16/13, selected = filled ink with bg-coloured text, others 45% ink border.
- Default: `initialExercise` (the banner passes its slug), else `series.first`. `bySlug` falls back to the first.

### 7.2 Metric tabs

- `exercise.metrics` = **Knee bend**, then whichever of **Heel height, Hip angle, Ankle angle** the exercise has, in that fixed order. Shown only when there are > 1 metrics.
- Default **Knee bend**. The chosen metric key is kept when switching exercise, falling back to knee if the new exercise lacks it (`metricFor`, l. 398-399).
- Segmented control, 46 px tall, sliding `#0D4F48` thumb (320 ms), selected text `#A4F06B`.

---

## 8. Header numbers (above the chart)

```dart
// lib/screens/knee_progress_screen.dart:1115-1142 @ origin/testing (be2762c)
p.metric.isKnee ? 'Your knee bend' : 'Your ${p.metric.name.toLowerCase()}',
_BigChange(
  value: gain ?? best.value,          // gain = p.gainFromInitial; best = p.latest.best
  change: gain != null,
  note: gain != null ? 'since ${p.dayZero == null ? 'your first session' : 'Day 0'}'
      : p.dayZero == null ? 'first session' : 'on Day 0',
),
start == null
  ? '${p.exerciseName}, ${_val(best)} on ${_short(best.date)}.'
  : '${p.exerciseName}: ${_val(start)} ${p.dayZero == null ? 'in your first session' : 'on Day 0'}, '
    '${p.metric.format(p.latest.average)} average ${_latestName(p)}.',
```
```dart
// lib/data/knee_progress.dart:438, 455-465 @ origin/testing (be2762c)
KneeWeek get latest => weeks.last;
KneeMoment? get initial { if (_onlyDayZero || sessions.length < 2) return null; return dayZero ?? sessions.first; }
int? get gainFromInitial { final start = initial; return start == null ? null : latest.average - start.value; }
```
- Title: `Your knee bend` / `Your heel height` / `Your hip angle` / `Your ankle angle` (26 px).
- Headline (68 px, counts up over 900 ms): **`latest.average − initial.value`**, signed (`+46°`, `−3°`), with `since Day 0` / `since your first session`. "Latest" = **the last week with data**, which may not be this week. With nothing to compare: the latest week's **best session value** (not the average), unsigned, with `on Day 0` / `first session`.
- Headline colour: gain (or unsigned) `#A4F06B` dark / `#137A46` light; drop `#FF8A80` dark / `#B3261E` light; exactly 0 = ink.
- Sub-line (14.5 px w500): `Heel Slides: 62° on Day 0, 108° average week 5.`, or `… average this week.` when the latest week is the current week (`_latestName`, l. 65-66). With no start: `Heel Slides, 62° on 9 Nov.`
- Empty state (no series): `No knee readings yet` / `Once a set you filmed has been reviewed, your knee bend and the other readings show here, week by week.`

Card colours (the same in both themes): card `#0B3F39`, line/grid `#2B5E56`, ink `#F4FFF8`, muted `#BCDCD1`, teal `#86DCCB`, mint `#A4F06B`, deep teal `#0D4F48`.

---

## 9. Reads, window, caching

- Sessions: `SessionStore` keeps one live listener per collection, the **newest 120** by `uploaded_at` (`session_store.dart:30-40`).
- Window: `since = Monday of this week − 7 weeks` (`weeksBack = 8`, l. 645, 709-712): the current week plus the 7 before, Monday-aligned. **Initial-assessment sessions are read at any age** (within the 120 window).
- Per session in the window: one `model_clips` collection get, plus one Storage download per new `done` clip with a display.npz (≤ 8 MB, parsed off the UI thread).
- Phone cache, SharedPreferences `knee_progress_v3`:
  - key `{collection}/{sessionId}/{modelClipId}` → the clip's reduced JSON, or `false` (no reading);
  - key `{collection}/{sessionId}/#sealed` → the clip keys, written once the session's stage is `done` and every clip is `done`. A sealed session is never read from Firestore again;
  - pruned to sessions still in the window on each save (l. 782-787).
- In memory: one shared in-flight `Future` for the banner and the page. `isStale` after **5 min** or when a new Monday-week starts. Pull-to-refresh forces a reload, but cached clips are reused. Reset on account change.
