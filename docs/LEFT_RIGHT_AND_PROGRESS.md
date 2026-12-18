# Branch `dashboard_change_sha`: Left vs Right viewer, Progress tab, General and Initial assessment

This branch adds four features and two page tidy-ups:

- a Left vs Right viewer for exercises filmed on both sides (session viewer);
- a Progress tab with the patient app's weekly line chart (session viewer);
- a redesigned General assessment window: one Send button, reps or hold per exercise, and today's results once sent;
- a new Initial assessment flow, started from the Patients list: the condition, the exercises to film, then the workout plan. The pain step and the rest of the old form are gone;
- the Today page without its calendar timeline, and the Patients list without the "Change this fortnight" column (section 5).

It sits on top of `main` (8978a32). The features follow the phone apps' behaviour. The app code we read for each one is written up in `docs/mobile-reference/`.

## Requests for the dashboard team

1. **Merge this branch into `main`, then deploy it.** It needs no new environment variables, Firestore indexes or schema changes. It only reads data that already exists: session docs, plus each clip's `display.npz` in Storage.
2. **The Pain Assessment step is removed in this branch**, with the whole old initial assessment form (section 4). The `painAssessment` / `painDiagram` fields stay in `src/lib/assessments/schema.ts` because `mutations.ts` and `patientIntake.ts` still read them for old assessments; please decide whether they go.
3. **Patient app team: support holds.** The General assessment window can now send an exercise as a hold (`useTime: true`, `timeLimit` in seconds) instead of reps. The patient app does not read these yet: `AssignedExercise` reads only `sets`/`reps` (default 10), so a hold currently shows as 10 reps. See section 3.

## 1. Left vs Right viewer

The assessment and patient apps can record a one-leg exercise twice, once for the left side and once for the right. The dashboard now shows such a pair the way the phone does.

- **Sets:** a left take and a right take together count as one set ("Set 1"). The set picker offers "Left vs Right" alongside the single sets.
- **Left vs Right view:** both takes are played side by side, with a comparison table on top. Each table row is clickable and opens that reading. Below the table are Left and Right sub-tabs, each holding that side's cards.
- **Angles:** an Angles section at the top of the side panel, with clinical names (knee flexion and so on).
  - Angles are read only from the corrected figure tracks in `display.npz`, the same values the cards and the phone use. Raw pose angles are never read.
  - In the side-by-side view, each side's angles come only from that side's video.
- **Clickable keypoints:** keypoints on the body's left are green and on its right are yellow, in both the single and the side-by-side views. Clicking a joint opens its angle. That includes the hip used by the gauge, and the HUD pill reads the same corrected track.

Main files:

- `src/components/sessions/SideCompare.tsx`
- `src/components/sessions/AnglesPanel.tsx`
- `src/lib/sessions/angles.ts`, with tests in `angles.test.mts`
- `src/lib/sessions/display.ts`
- `SkeletonOverlay.tsx`, `MhrStage.tsx`, `SmplxStage.tsx`
- `src/lib/sessions/records.ts`

References: `docs/mobile-reference/assessment-app-left-right.md` and `docs/mobile-reference/patient-app-left-right.md`.

## 2. Progress tab

For an exercise in an **assigned program** session, the right panel now has two tabs:

- **Session analytics:** this session's values, exactly as before.
- **Progress:** that exercise's line chart over time, the same chart the patient app shows in its weekly report.

Only the line chart was brought over. The app's summary ticket card, stick figures and ring chart are left out.

**When the tab appears.** It is hidden on Initial assessment and General assessment sessions. It shows on every other session, following the label in the session list (`session.program`).

> **Watch for this:** the list labels a session "Assigned program" whenever a rehab program exists for that day, even when the app saved it in `initialassessmentsession`. Those sessions get the Progress tab too.

**The chart:**

- Points: Day 0, then one point per week.
- Clicking a week shows that week's days; "All weeks" goes back.
- A Best badge, a dashed Day 0 line, and segments coloured by trend: Improving, Holding steady, or Bending less / Going down.
- A row for the selected point, comparing it with Day 0.
- A note on the change from the previous point.
- Metric pills (Knee bend, Heel height, Hip angle, Ankle angle) when an exercise has more than one.

**How the numbers are made.** They follow the patient app's rules, read from `display.npz`:

- **Knee bend per clip:** the deepest bend held for three frames in a row.
- **Other metrics:** the pipeline's cards.
- **Session:** its best clip.
- **Day:** the mean of that day's sessions.
- **Week:** the mean of that week's days.
- **Day 0:** the first initial-assessment day. Week 1 starts the day after it.
- **Left/right sessions:** a session filmed on both sides counts its better leg.
- **Excluded:** general assessments.

**Loading.** The data loads only when Progress is opened, through a server action that checks the physio can review that patient. It reads at most 120 clips per exercise. Each clip's readings are cached in server memory.

Main files:

- `src/components/sessions/PanelTabs.tsx`
- `src/components/sessions/ProgressPanel.tsx`
- `src/components/sessions/ProgressChart.tsx`
- `src/lib/sessions/progress.ts`, with tests in `progress.test.mts`
- `src/lib/rehab/exerciseSeries.ts`
- `src/app/dashboard/exercise-progress-actions.ts`

Reference: `docs/mobile-reference/patient-app-progress.md`.

## 3. General assessment window

Opened from the calendar or caseload with "General assessment".

**Sending exercises.**

- "Mark completed" and "Upload to patient" are replaced by one **Send** button. Send writes the picked exercises to today's `general_assessment` doc (`day0.exercises`, `day0.uploaded`), which the patient app reads. Nothing marks the assessment completed any more: the app closes the request itself once every exercise is filmed.
- **Add exercises** opens the picker with everything sent today. A Send makes the picks the whole list (`resendDay0` in `schema.ts`): an exercise taken off with ✕ leaves `day0.uploaded` and today's programme, filmed or not; pain already entered is kept for the rest. Taking one off counts as a change: the footer says "1 removed · not sent yet", Send turns on, and closing asks first.
- Each exercise is a tile. Picking it opens a **Reps | Hold** switch and a stepper: reps 1–100, hold 5–300 s in steps of 5. The number can also be typed; it is clamped when the field loses focus.
- The picker has two panes, built for a catalogue of 100 or more:
  - **left:** one short row per exercise, A to Z, with its muscle and position. A search box (Enter adds the top match and clears the box), one row of muscle chips with counts that scrolls sideways, and Standing / Sitting / Lying chips. Chips combine.
  - **right, "To send · N":** the picked exercises in the order picked, each with the Reps | Hold switch and stepper and a ✕. It is as tall as the list and scrolls to each new pick.
  - The same picker is used in the Initial assessment's physical exam.
- After Send, a short animation shows "Sent to {name}'s app", then the window closes. Users who ask for reduced motion get the tick without movement.

**Opening it again the same day.** If something was sent today from the dashboard, the window opens on today's results instead of the picker:

- one row per sent exercise, with its reps or hold;
- "Waiting for {name}" until it is filmed;
- once filmed: the time, the number of takes, the pain score, and up to three of the readings the app shows;
- clicking a filmed exercise opens the patient page on that session with the exercise already in the 3D viewer (`?session=…&exercise=…`);
- "+ Add exercises" goes back to the picker to send more.

Notes:

- "Results today" counts every general-assessment session filmed that day, including ones filmed before the send.
- Only the dashboard's own doc for today (`{date}_{physioUid}`) counts as sent. An assessment made in the assessment app does not open the results view.
- Muscle chips merge names that differ only in capitals ("hamstring" / "Hamstring"). Others are taken from `rehab_workouts` as they are, so "Glute" and "Gluteal" are separate chips until the library is tidied.

Data written: each sent exercise now also carries `useReps`, `useTime` and `timeLimit` (added to `Day0Exercise` in `schema.ts`). Nothing else in the doc changes. `completeGeneralAssessmentAction` is removed.

Main files:

- `src/components/dashboard/assessments/GeneralAssessmentModal.tsx`
- `src/components/dashboard/assessments/GeneralAssessmentPicker.tsx`
- `src/components/dashboard/assessments/ExercisePick.tsx` (the list row and the "To send" item)
- `src/components/dashboard/assessments/GeneralAssessmentResults.tsx`
- `src/components/dashboard/assessments/general-assessment.css`
- `src/app/dashboard/physio/calendar/general-assessment-actions.ts`
- `src/app/dashboard/physio/patients/[patientId]/page.tsx`, `PatientDetailView.tsx`, `PatientSessions.tsx`, `MotionReplayModal.tsx` (opening a session and exercise from the URL)

## 4. Initial assessment

Started from the **Patients** list, not only from the calendar.

**Starting.** A patient with no assessment (or a pending one with no conditions) shows a **Start assessment** button. Patients who have one show **Edit form**, plus **General Assessment** once it is completed. The Review links are removed.

**Three steps, with a stepper at the top:**

1. **Condition:** the injury typed as free text ("ACL tear"), the side as tiles (Left / Right / Both) and the injured joint as chips. A missing field shakes. **Save draft** keeps it without sending.
2. **Physical exam:** the exercise picker from section 3. **Send to app** puts the exercises on the patient's app as their Day 0, with the same send animation, and then shows the results view. Leaving with unsent picks asks first.
3. **Workout plan:** reached with **Next: workout plan** from the results view. The same picker, titled "In the plan", starts with the Day 0 exercises at their reps or hold (or the plan saved before); each exercise also gets sets (1–10) and an optional note. A strip above it sets the start date (default: the day after Day 0), the weeks (1–12, default 4), the weekdays (default Mon, Wed, Fri) and morning, evening or both, with a line saying how many program days that makes. Only exercises sent on Day 0 (or already in the saved plan) can be added: any other asks first ("Film it in the physical exam first"), then **Go to physical exam** opens the picker with it added and the plan kept; after Send the window goes back to the plan with it in, and Back returns to the plan without it. **Done** puts the plan on the Program, shows a "Plan added" moment and closes the window. This replaces the old form's Workout Plan step and "Complete Assessment". On a completed condition the step shows the plan as it is on the Program: its rows with their dose ("On the plan") and its days, neither of which can be changed. A new exercise still goes through the physical exam; its Send reopens the condition (below), and Done then puts only the new exercises on the Program, from tomorrow.

**Edit form** opens the patient's conditions as cards: side, name, joint, and where each one is: **Not sent yet**; **Plan not made** with when it was sent and "n of m recorded"; or **Plan · 12 days** with its dates; a condition reopened to add exercises shows **Adding exercises**. Opening a sent condition shows the same results view as the General assessment (pain, readings, link into the session's 3D viewer) with **Add exercises** to send more, and **Next: workout plan** (or **Change workout plan**). "Add another condition" starts a new one. The row flashes when the window closes after a change.

**Data written on Send** (`sendConditionAction`):

- `users/{uid}/intake_forms/{formId}`, created if missing: the condition in `conditions/{id}` with `physicalExam.day0` (date, exercises, uploaded). Existing `patientInfo` / `medicalHistory` are kept as they are. Sending does not complete the condition; the plan does.
- Sending to a completed condition **reopens** it, the way the assessment app does (its team's note: `docs/mobile-reference/DASHBOARD_ADD_EXERCISES_TO_COMPLETED_CONDITION.md`). The condition becomes `draft` with `reopened: { on, performed, planned }`; `day0.exercises` holds only the new picks, with `uploadedAt: null` and `sentOnSave: true`; `day0.uploaded`, the date, the plan and the programme days are unchanged. Exercises the condition filmed or planned before are left out. Nothing goes on the programme: the patient films the new picks from the app's "Take assessment" (patient app 1.6.1+17 and later). Sending again while it is reopened replaces its picks: one taken off leaves `day0.exercises` and `day0.uploaded`, filmed since or not; what was filmed before it was reopened stays. Taking every new pick off and sending puts it back to **completed** as it was (`closedAgain`): `reopened: null`, no new picks, and nothing filmed or planned since kept; the Program is not touched, since the reopen never wrote to it. The form keeps `completed` once it has it, since the patient app opens for a patient on a completed form.
- The exercises also become that day's programme in `rehab_programs`, marked `source: "assessment_day0"`, which is how the patient app reads a dashboard-sent Day 0.
- Sending again the same day replaces that day's exercises with the picks, as in the General assessment: one taken off with ✕ leaves `day0.uploaded` and the programme, filmed or not. Another day starts a new Day 0.

**Data written on Done** (`savePlanAction`), as main's "Complete Assessment" did:

- Every date of the schedule in `rehab_programs`, in each session chosen (morning, evening or both), through `assignProgramDays`. Exercises the plans of the patient's other conditions prescribe on those days are kept, whether those conditions are completed or not (the assessment app saves plans on draft conditions). Each row carries `sets`, `reps`, `useReps` / `useTime` / `timeLimit` and `notes`.
- The condition's `workoutPlan` (`exercises`, `schedule`, `frequency`, `duration`), and the condition, and so the form, marked **completed**. That unlocks the planner and the General Assessment link. `WorkoutPlanExercise` in `schema.ts` gains the optional `useReps`, `useTime` and `timeLimit`.
- A completed plan is not saved again: Done is off until an exercise is sent from the physical exam.
- **A reopened condition's Done** (`completeReopened`) writes as the assessment app's Complete does: the rows in `reopened.planned` stay as they are; the new rows get `addedOn` (today) and go on the schedule's days from tomorrow to its last, in its sessions, beside what each day has (`addToProgramDays`: a slot that has the exercise already is left, a day that gains nothing is not written). Then `status: "completed"` and `reopened: null`. It is refused when a new row was not sent, or no program day is left.
- A condition that is completed or reopened cannot be removed.
- Conditions sent before this change were marked completed by Send and have no plan: they show "Plan not made" and can still get one.
- The Patients list's Assessment column shows **Pending** (amber) while any condition on the latest form was sent but has no plan, or is reopened to add exercises, whatever the form's stored status (`getLatestIntake`, `awaitingPlan` in `schema.ts`). The General Assessment link shows only once it is **Completed**.

**Removed:** `AssessmentFormModal.tsx` and its `steps/` folder (patient info, medical history, pain assessment, physical exam, treatment plan, workout builder), and the server actions only they used. The calendar opens the new window. Its appointment panel keeps its **Review session** button.

Main files:

- `src/components/dashboard/assessments/InitialAssessmentModal.tsx`
- `src/components/dashboard/assessments/ConditionForm.tsx`, `ConditionList.tsx`, `WorkoutPlanStep.tsx`
- `src/components/dashboard/assessments/AssessmentParts.tsx`, `useDay0Picks.ts` (shared with the General assessment)
- `src/components/dashboard/assessments/initial-assessment.css`
- `src/app/dashboard/physio/calendar/actions.ts` (`loadConditionsAction`, `saveConditionDraftAction`, `sendConditionAction`, `savePlanAction`, `day0RecordsAction`)
- `src/lib/assessments/firstAssessment.ts` (`putDay0OnProgram`)
- `src/components/dashboard/views/caseload.tsx`, `src/components/dashboard/calendar/CalendarView.tsx`

## 5. Today and Patients pages

- **Today:** the timeline of today's appointments (with "Open calendar" and "Schedule appointment") is removed, so **Patients who need you today** is the first card. The Calendar page is unchanged, and the "Next visit" card and "This week so far" tiles stay. Files: `src/components/dashboard/views/overview.tsx` (the `Timeline` component and its helpers are deleted, along with the `scheduleHref` prop), `src/app/dashboard/physio/page.tsx`.
- **Patients:** the "Change this fortnight" column is removed from the table and the cards, as it confused physios. Status and the Avg adherence figure still come from the same fortnight numbers. File: `src/components/dashboard/views/caseload.tsx`.

## Checked before pushing

- `npm test`: 69 pass, 0 fail.
- `tsc --noEmit`: clean.
- ESLint on the changed files: no new errors. One older error remains in `GeneralAssessmentModal.tsx` (`react-hooks/set-state-in-effect` in its loading effect); it was there before this branch.
- In the browser, on the testing project with a test patient: left/right pairs, keypoint clicks, angles, and the Progress chart, including week drill-down and metric switching.
- General assessment, in the browser: the results view, typing into the steppers, and the link into a session's 3D viewer. The send animation was not watched in the browser.
- Initial assessment, in the browser: Start assessment, the missing-field shakes, the exam picker, the leave-without-sending prompt, Edit form's condition cards and a condition's results. A real Send on the testing project (Meniscus, left knee, 17 Dec) wrote the condition with `physicalExam.day0`, a new completed intake form, and `rehab_programs/{uid}_2026-12-17` with `source: "assessment_day0"`.
- The film-it-first check, in the browser, without pressing Send: a Day 0 exercise toggles freely; Calf Raise asks first; Stay leaves the plan as it was; Go to physical exam opens the picker with it added; Back returns to the plan unchanged. The Patients list shows Pending for the two testing patients with a sent condition and no plan.
- Taking a sent exercise off, in the browser, without pressing Send (Shaaaaaaaa's Anke): ✕ on Goblet Squat leaves 3 picked, the footer says "1 removed · not sent yet", Send turns on, and closing asks first. ✕ works before the exercise list has loaded.
- A completed plan, in the browser, without pressing Send or Done (Shaaaaaaaa's Meniscus): its rows show "On the plan" with their dose, the days as a line, Done off; clicking a row on the plan leaves it; Calf Raise asks for the physical exam first. The reopen and its Done have tests (`schema.test.mts`) but have not run against Firestore.
- Workout plan step, in the browser, without pressing Done: an old plan (Ravi Kumar's ACL) loads with its schedule; a condition with none starts from its Day 0 exercises and the defaults; picks, holds, days and sessions update the summary.
- Today and Patients pages, in the browser, after the removals: no page errors.
- The two-pane picker, in the browser: chips, Enter-to-add and the "To send" panel, in both windows and with a mock catalogue of 100 exercises.
