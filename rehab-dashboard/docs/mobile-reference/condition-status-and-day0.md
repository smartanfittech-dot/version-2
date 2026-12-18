# Condition status and Day 0: what the mobile apps read

How a completed condition takes more exercises, and why the form stays completed. Read on 17 Dec 2026 with `git fetch` and `git show` / `git grep` on remote refs; nothing in either repo was checked out or changed. The app team's own note is `DASHBOARD_ADD_EXERCISES_TO_COMPLETED_CONDITION.md` in this folder.

## Which code this describes

| App | Ref | Commit |
|---|---|---|
| Patient app ("rehab patient app") | `origin/main` | `0c21632` (build 1.6.1+17) |
| Initial assessment app (`smartan_initial_assessment_app`) | `origin/main` | `49ee185 "side by side flow change"` |

## Patient app

- `lib/rehab/condition.dart`: a condition is treated when `status == 'completed'` **or** it has a `reopened` map; its plan is read only while it is treated.
- `lib/data/assessment_requests.dart` (`AssessmentRequest.initial`): a Day 0 with `sentOnSave: true` is a "Take assessment" request with `finishedInClinic: c.isTreated && !c.isReopened`. Its exercises are `day0.exercises` plus `day0.uploaded`; what counts as filmed comes from sessions, not from `uploaded`. A Day 0 the dashboard sent (no `sentOnSave`) is a request only while some treated plan covers its date.
- `lib/data/pending_assessment.dart` (`pick`): a request `finishedInClinic` offers nothing. So a **completed** condition's Day 0 is never offered, while a **reopened** one's is. The request is due from the Day 0 `date` on, and the patient's own takes count from that day.
- `lib/services/assessment_service.dart`: the intake form opens the app when `status` is `submitted` or `completed` (or `submittedAt` is set, or the appointment is completed). **Turning a completed form back to draft can shut the patient out.**

## Initial assessment app

- `Condition.reopenedFor` (`assessment.dart`): only a completed condition reopens, with the picks it has not filmed or planned. It writes `status: draft`, `reopened: { on, performed, planned }` and `day0` with the new batch (`withBatch`: `exercises` = the picks, `uploadedAt: null`). The Day 0 `date` stays the condition's `assessmentDate`.
- `Condition.completedOn`: `status: completed`, `reopened: null`, and `addedOn` on each plan row not in `reopened.planned`.
- A condition saved without `reopened` is read as a first assessment: its next Complete writes the whole plan onto every schedule day.

## What the dashboard does with this

- **Send** to a completed condition reopens it the same way (`reopenedWith` in `schema.ts`, `sendReopened` in `actions.ts`), with no programme write.
- **Done** on a reopened plan (`completeReopened`) adds only the new rows, from tomorrow (`addToProgramDays`), and clears `reopened`.
- Saves keep `reopened` as stored (`toCondition` reads it; the update writes it back).
- The form keeps `completed` once it has it (`saveAssessmentToIntake`).
