# Adding exercises to a completed condition (17 Dec 2026)

Once a condition is completed, its initial assessment is a record. The assessment app no longer edits it. To add exercises to its plan, the physio:

1. Picks the exercises.
2. The app **reopens** the condition: it becomes a `draft` again, with a new `reopened` field.
3. The physio films the new exercises on the condition's **Initial assessment**, as on any first assessment.
4. The physio taps **Complete assessment** again. Only the new exercises go on the patient's Program, from the next day.

While the condition is reopened, its plan stays on the Program. The patient keeps doing their exercises as before.

Earlier notes: [DASHBOARD_MIGRATION.md](DASHBOARD_MIGRATION.md) (conditions as their own documents), [DASHBOARD_CHANGES_2026-12-09.md](DASHBOARD_CHANGES_2026-12-09.md) and [DASHBOARD_CHANGES_2026-12-10.md](DASHBOARD_CHANGES_2026-12-10.md).

**Where things stand**

| | Testing (`smartan-rehabilitation-testing`) | Production (`smartan-rehabilitation`) |
|---|---|---|
| Firestore rules | No change | No change |
| Indexes | No change | No change |
| Assessment app that writes this | 1.7.1+12 and later | 1.7.1+12 and later |
| Rehab app that reads `reopened` | 1.6.1+17 and later | 1.6.1+17 and later |

## What we need from you

1. **Don't show a reopened condition as a new assessment.** A condition with `status: "draft"` **and** a `reopened` field was completed before, and its plan is on the Program. The app labels it "Adding exercises". See [section 4](#4-reading-a-condition-on-the-dashboard).
2. **Keep `reopened`, `addedOn` and `generalAssessmentId` when you save a condition.** If `reopened` is lost, the app treats the condition as a first assessment, and its next Complete writes the **whole** plan onto every day of the schedule again. See [section 2](#2-what-is-written).
3. **Don't complete a reopened condition with the dashboard's usual Complete.** It writes the whole plan onto every schedule day. Leave it to the app, or follow [Completing it again](#step-4-completing-it-again).
4. **Don't delete a reopened condition.** Its plan is on the Program. Rule 5 of the migration note ("Don't delete a completed condition") covers reopened ones too.
5. **Don't change what a completed condition recorded.** That is its Day 0, the plan rows already on the Program, and its schedule. The Firestore rules don't stop these writes, only the app does.
6. **A general assessment added to a completed condition works differently now.** It writes `linkedCondition.mode: "plan"` and leaves the condition's Day 0 alone. This replaces part of the 12-09 note. See [section 5](#5-general-assessment-added-to-a-completed-condition).

## 1. The physio's flow

1. The physio opens the patient's intake form and picks a completed condition.
2. Its steps (**Medical condition**, **Initial assessment**, **Workout plan**) are read-only. The **Complete assessment** button is gone.
3. At the bottom of **Workout plan** there is an **Add exercises** button, with this line under it: "Pick them, then film them in the initial assessment. They join the program the day after you complete it."
   - The button is shown only while the program has days still to come.
   - If the program has ended, the page says "The program ended on 12 Jan. Its plan stays as it was."
   - If there is no schedule, it says "This condition has no program to add exercises to."
4. **Add exercises** opens the exercise picker. Exercises the condition already has can't be picked:
   - "On the plan": in its workout plan.
   - "Filmed already": filmed on its initial assessment.
5. Once the physio picks at least one exercise, the app **reopens** the condition at once and opens its **Initial assessment**. The exercises filmed before are shown as they were. The new picks show **Record**. The digital goniometer is hidden.
6. The physio films the new exercises, with pain, as on any first assessment. The patient can also film them in the rehab app (see [section 3](#3-what-the-patient-sees)).
7. On **Workout plan**, the plan now has two kinds of rows:
   - **Rows already on the Program.** Kept as prescribed: sets, reps and hold can't be changed.
   - **New rows.** One for each new exercise filmed, editable like on any draft.

   The schedule can't be changed.
8. The physio can save and leave at any point. The condition stays reopened until it is completed again. There is no time limit.
9. **Complete assessment** puts only the new rows on the Program, from the next day to the schedule's last day.

### Taking exercises off the plan while reopened

**Select** on the Workout plan lets the physio take any row off, old or new.

- **A row already on the Program** comes off at once: the plan is written, and the row comes off the Program from **today**. Past days keep it, as the patient did them.
- **A new row** comes off the plan only. It is saved with the next save.

If the program ends while the condition is reopened, Complete is refused: "No day of ACL's program is left for the new exercises. Take them off the plan to complete it." Once the new rows are off, Complete just closes the condition and writes nothing to the Program.

### Offline

If there is no connection, the reopen is held on the phone and sent when the connection is back. The physio can carry on filming.

## 2. What is written

All paths are under `users/{patientUid}/intake_forms/{formId}`. The examples use a condition "ACL · Right · Knee" whose plan has exercises `5` and `12`. The physio adds exercise `31` on 17 Dec 2026.

### Step 1: Reopening

Written as soon as the physio confirms the picks, as one update of `conditions/{conditionId}`. The whole condition is written, as on any save:

```json
{
  "status": "draft",
  "reopened": {
    "on": "2026-12-17",
    "performed": ["5", "12"],
    "planned": ["5", "12"]
  },
  "physicalExam": {
    "day0": {
      "exercises": [{ "exerciseId": "31", "name": "Wall Squat", "sets": 1, "reps": 10 }],
      "uploadedAt": null,
      "uploaded": [ "…the exercises filmed before, unchanged…" ],
      "onboardingSessionIds": [ "…unchanged…" ],
      "sentOnSave": true
    }
  },
  "workoutPlan": { "…unchanged…" },
  "updatedAt": "<server time>"
}
```

| Field | Meaning |
|---|---|
| `status` | `draft` again. |
| `reopened` | **New.** Present only while the condition is reopened. |
| `reopened.on` | `YYYY-MM-DD` it was reopened. |
| `reopened.performed` | Exercise ids its Day 0 had filmed (`day0.uploaded`) when it was reopened. These stay as they were. |
| `reopened.planned` | Exercise ids its plan prescribed when it was reopened, which are on the Program. An exercise taken off the plan since is removed from this list. |
| `day0.exercises` | Now holds only the new picks. Before, it held the last batch picked. Read `day0.uploaded` for everything filmed, as before. |
| `day0.uploadedAt` | `null` until the new batch is filmed. |
| `day0.uploaded`, `onboardingSessionIds`, `generic`, `sideTakes` | Unchanged. Filming adds to them. |

**The visit.** If this physio has no first-assessment appointment with the patient today, the app books one in `users/{patientUid}/appointments/{id}`, as it does for a condition added today. Its id is not the form's id: this visit has no intake form of its own. The 12-10 note already covers that case.

**The intake form** is not written when the condition is reopened. Its `status` stays `completed` the whole time. Later saves rewrite its conditions summary as usual and keep `status: "completed"`.

### Step 2: Filming and saving

This works as on any draft condition:

- Takes go to `users/{patientUid}/initialassessmentsession/{sessionId}`. Today's session id is added to `day0.onboardingSessionIds`.
- Each new exercise filmed joins `day0.uploaded`. A take the patient films joins it with `filmedBy: "patient"`.
- New plan rows join `workoutPlan.exercises`, after the old ones.
- `reopened` is written again, unchanged, on every save.

### Step 3: Taking an old row off the plan

When the physio takes off a row already on the Program, the app writes one batch at once:

- `conditions/{conditionId}`: only `workoutPlan` and `reopened`, with the exercise gone from both `workoutPlan.exercises` and `reopened.planned`.
- `rehab_programs/{patientUid}_{date}` for every schedule day **from today** to the last: the exercise's rows come off its slots.
  - A row stays if another completed or reopened condition prescribes the same exercise on that day and in that slot.
  - A day left empty is deleted if this physio wrote it last. Otherwise it is written with no exercises.

A completed (not reopened) condition takes rows off its plan the same way, without the `reopened` part.

### Step 4: Completing it again

**Complete assessment** writes one batch: the Program days first, then the condition, then the intake form last.

**The condition:**

```json
{
  "status": "completed",
  "reopened": null,
  "workoutPlan": {
    "exercises": [
      { "exerciseId": "5",  "…": "unchanged" },
      { "exerciseId": "12", "…": "unchanged" },
      { "exerciseId": "31", "name": "Wall Squat", "sets": 3, "prescribedReps": 10,
        "…": "…", "addedOn": "2026-12-17" }
    ],
    "schedule": { "…unchanged…" }
  }
}
```

| Field | Meaning |
|---|---|
| `status` | `completed`. |
| `reopened` | Set to `null`. The field is still there, with no value. |
| `workoutPlan.exercises[].addedOn` | **New.** `YYYY-MM-DD` of the Complete that put this row on the Program. Set only on rows added after the first Complete. Missing on the condition's original rows. |
| `workoutPlan.exercises[].generalAssessmentId` | Set only on a row a general assessment added ([section 5](#5-general-assessment-added-to-a-completed-condition)). |

**The Program:** `rehab_programs/{patientUid}_{date}` for every schedule day from the day **after** Complete to the last:

- The new exercises are added to the schedule's slots, after the rows already there, in `sessions` and in the flat `exercises` list.
- Rows already there are not changed, and their `instanceId` stays the same.
- An exercise a slot already has is not added again.
- A day that gains nothing is not written.
- New rows have the same shape as any other Program row (`instanceId`, `exerciseId`, `name`, `muscle`, `position`, `sets`, `reps`, `useReps`, `useTime`, `timeLimit` for a hold, `notes`, `image`, `timeOfDay`).

This is the same "add only" write the 12-09 note describes for a general assessment added to a running plan. It is **not** the dashboard's `assignProgramDays`, which replaces each slot with the whole plan from the schedule's start.

**The intake form:** `status: "completed"` and the conditions summary, as on any Complete.

If every new row was taken off before Complete, nothing goes on the Program. The condition just goes back to `completed`, with `reopened: null`.

### If the dashboard completes a reopened condition

Leaving it to the app is simplest. If the dashboard does complete one, it must:

1. Put on the Program only the rows whose `exerciseId` is **not** in `reopened.planned`. Use the schedule's days from tomorrow on, add them beside what each slot holds, and leave every existing row as it is.
2. Set `addedOn` (today) on those rows in `workoutPlan.exercises`.
3. Write `status: "completed"` and `reopened: null`.
4. Refuse if no schedule day is left from tomorrow and there are new rows.

## 3. What the patient sees

The rehab app (1.6.1+17 and later) reads `reopened`:

- The condition still counts as treated, so its plan stays on the patient's programme.
- Its new picks in `day0.exercises` are offered to the patient to film, as a draft condition's are.
- After the second Complete, the new exercises appear on the programme from the next day.

The assessment app watches the patient's sessions while the form is open. A take the patient films of a new pick shows on the physio's phone as "Filmed by the patient".

## 4. Reading a condition on the dashboard

| `status` | `reopened` | What it is | Plan on the Program? |
|---|---|---|---|
| `draft` | missing or `null` | Being assessed for the first time | No, not until it is completed |
| `draft` | an object | Completed before, now **adding exercises** | Yes: every row in `reopened.planned` |
| `completed` | missing or `null` | Completed | Yes: every row of `workoutPlan.exercises` |

For a reopened condition:

- **Plan rows on the Program:** those whose `exerciseId` is in `reopened.planned`.
- **New rows, not yet on the Program:** every other row of `workoutPlan.exercises`.
- **Exercises filmed before it was reopened:** `reopened.performed`. Everything in `day0.uploaded` beyond these was filmed for the new picks.

For a completed condition, `addedOn` on a row shows when it joined the plan. Rows without it were on the original plan.

The patient's onboarded state doesn't change: the intake form stays `completed`.

## 5. General assessment added to a completed condition

Completing a general assessment still offers to add it to one of the patient's conditions (12-09 note, section 2). What changed is what happens to a **completed** condition with Program days still to come:

- **Its Day 0 is not changed.** Nothing is added to `uploaded`, `generic` or `generalAssessments`. The general assessment keeps its own takes.
- **Its plan** gets each exercise the general assessment filmed with reps that the plan doesn't already prescribe. These rows carry `generalAssessmentId` and `addedOn` (the day it was linked).
- **The Program** gets those rows from the next day on, written the same "add only" way as in [Step 4](#step-4-completing-it-again).
- **The general assessment** gets `linkedCondition.mode: "plan"`. The other values are unchanged: `"added"` (it became a not-yet-completed condition's initial assessment) and `"started"` (it started a new condition).

A condition that is reopened can't take a general assessment. The list shows it as "Adding exercises", and it can't be chosen.

## Firestore rules

No change. The read-only rules for completed and reopened conditions live in the app only; the rules still allow any write by the physio, including deleting a reopened condition. Tightening this is open.

Still don't deploy the `firestore.rules` in your repo. It doesn't have the mobile apps' rules. Ask us for the current file.

## Indexes

No change.

## Known gaps

- **The dashboard doesn't know `reopened` yet.** Until it does, a reopened condition looks like a plain draft there. Points 1 to 3 of [What we need from you](#what-we-need-from-you) are what keeps the Program safe.
- **Patient takes, when there is a newer condition.** The app counts the patient's own takes for a condition only up to the day the next condition was added (12-10 note). If the patient has a condition added after the reopened one, a take they film at home of a new pick isn't counted, and the physio films it in the clinic.
- **Rows taken off the plan.** In the rehab app, past days of an exercise taken off the plan are listed under "Other exercises".
