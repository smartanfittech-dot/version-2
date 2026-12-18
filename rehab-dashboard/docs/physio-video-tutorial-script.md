# Smartan Rehab: Physio Dashboard Video Tutorial Script

**Audience:** a physiotherapist who has never used Smartan Rehab.
**Perspective:** the whole video is the physio's screen only. No admin screens and no mobile app.
**Length:** about 10–12 minutes, in 9 chapters. Each chapter can also be published as its own short clip.
**Format for each scene:** what to show on screen, then what to say (narration).

**Demo account used on camera:**

| | |
|---|---|
| Email | `physio@ramachandra.in` |
| Password | `123456` |

---

## Before you record

Set up the demo physio account so every screen has realistic data:

- [ ] **3–5 patients** have joined and been accepted. Use a mix of statuses: at least one "On track", one "Needs attention" or "Off schedule", and one "New".
- [ ] **Prepare the dummy patient join** for Chapter 4. Don't create it yet. Note the physio's code from **Join requests → Your physio code**. Before recording, check the command with a dry run:

  ```bash
  node scripts/simulate-join.mjs <CODE> "Ravi Kumar" ravi.demo@example.com
  ```

  This acts as the patient's app, entering your code. Keep the terminal off screen. You'll add `--commit` during Chapter 4.
- [ ] **No one else is waiting** in Join requests, so the dummy patient is the only request on screen.
- [ ] **One patient has a full program** for this week and **several recorded sessions** with motion data. Ideally one session has pain of 6/10 or more, so it shows as "At risk".
- [ ] **2–3 appointments are booked for today,** including one first assessment.
- [ ] **A few messages** are in at least one conversation.
- [ ] **At least one program template** exists, created at `/dashboard/physio/templates`.
- [ ] `APP_URL` is a public address, so "Share link" and "Show QR" are enabled.
- [ ] Browser zoom is 110–125%, the window is about 1440 px wide, and bookmarks and other tabs are hidden.

**Keep these off camera.** They don't work yet, or they'd confuse a new user:

| Avoid | Why |
|---|---|
| "Sign in with Google", "Forgot password?", Terms and Privacy links | They do nothing yet, or open missing pages |
| The notification checkboxes in Settings | They aren't saved |
| Clicking items in the notification bell | Some links open missing pages |
| Hidden pages (`/programs`, `/support`, `/planner`, `/sessions`) | They aren't in the sidebar |
| Planner empty-state text ("A doctor assigns patients…") | It's out of date. Use a patient that already has data. |

---

## Chapter 1: Welcome (0:00–0:30)

**On screen:** the sign-in page. Slowly zoom in on the left-hand panel.

**Narration:**
> "Welcome to Smartan Rehab. In the next few minutes you'll learn how to:
> - bring patients onto your list,
> - build their home exercise programs,
> - watch exactly how they moved during each session,
> - and send them feedback, all from one dashboard."

---

## Chapter 2: Signing in (0:30–1:00)

**On screen:** the sign-in page. Type `physio@ramachandra.in` and the password, then click **Sign In**. The Today page loads.

**Narration:**
> "Sign in with your email and password, then click **Sign In**. You'll land on your **Today** page, your home base every day."

---

## Chapter 3: A tour of the dashboard (1:00–2:15)

**On screen:** hover over each sidebar item in turn. Point out the bell, then the account card at the bottom.

**Narration:**
> "On the left is your sidebar.
> Under **Workspace** you have:
> - **Today**, your daily overview,
> - **Calendar**, for appointments,
> - **Join requests**, where new patients arrive. The red badge counts how many are waiting.
>
> Under **Care** you have:
> - **Patients**,
> - the **Exercise library**,
> - **Messages**.
>
> The bell shows your notifications. At the bottom, your account menu holds **Settings** and **Sign out**."

---

## Chapter 4: Getting your first patients (2:15–3:30)

### Scene 4.1: Your physio code

**On screen:** open **Join requests** and scroll to **"Your physio code"**. Click **Copy code**, then **Show QR**, then **Download PNG**.

**Narration:**
> "Patients don't get added by hand. They join you. Every physio has a personal code.
> - Click **Copy code** to paste it into a text or email.
> - Use **Share link** to send a direct link.
> - Click **Show QR** to download a QR code you can print for your clinic.
>
> Your patient downloads the Smartan app and types in your code, or scans the QR."

### Scene 4.2: A new patient asks to join

**On screen:** stay on **Join requests**. "Waiting for you" says "No one is waiting".

**Off screen:** in your hidden terminal, run:

```bash
node scripts/simulate-join.mjs <CODE> "Ravi Kumar" ravi.demo@example.com --commit
```

**On screen:** Ravi Kumar appears under **Waiting for you** with a "New" pill. The red badge on **Join requests** in the sidebar goes up to 1. If the request doesn't appear within a few seconds, refresh the page.

**Narration:**
> "Here's what you'll see when a patient enters your code in their app. **Ravi Kumar** has just asked to join me. His request appears here straight away, and the red badge in the sidebar shows someone is waiting.
>
> You'll also see a banner on your **Today** page, so you won't miss it."

*Optional cut (about 5 s):* switch to **Today** and show the "Ravi Kumar asked to join you" banner. Click **Review requests** to come back.

### Scene 4.3: Accepting the request

**On screen:** click **Accept** on Ravi Kumar and let the toast "Ravi Kumar is now one of your patients." appear. Then open **Patients** and show Ravi in the list with the **New** status.

**Narration:**
> "Click **Accept**, and Ravi is now one of my patients. If someone reaches you by mistake, click **Decline** instead.
>
> Ravi now shows up in **Patients**, marked as **New**. Before he can have a program, he needs a first assessment. We'll do that in Chapter 7."

---

## Chapter 5: Your Today page (3:30–4:45)

**On screen:** go to **Today**. Show these in order, top to bottom:

1. The timeline and the red "now" line.
2. The **Patients who need you today** table.
3. The **Next visit** card.
4. The **This week so far** tiles. Click one to show "See who".

**Narration:**
> "Today is your morning check-in.
>
> The **timeline** shows today's appointments. Colours tell you which visits are completed, not completed, or missed. A free slot of an hour or more is marked for you.
>
> **Patients who need you today** lists up to five people who are off track or reporting high pain. Check them first. Pain is the patient's own 0-to-10 score:
> - 6 or above is **At risk**, in red,
> - 1 to 5 is **Moderate**, in amber.
>
> On the right you'll see your **next visit**, with quick buttons to open the patient or message them.
>
> At the bottom, **This week so far** counts your sessions, reviews, assessments and average adherence. Click any tile to see exactly which patients it includes."

---

## Chapter 6: Patients list and patient profile (4:45–6:15)

### Scene 6.1: Patients list

**On screen:** open **Patients**. Click the **Needs attention** tab, then type a name in the search box. Open the **Filters** dropdown and choose "Last session: Over 7 days ago". Click **Clear filters**.

**Narration:**
> "**Patients** lists everyone in your care. Use the tabs to focus:
> - **Needs attention** means adherence is under 40% over the last two weeks.
> - **Off schedule** means it's under 70%.
> - **Not improving** means they've dropped 10 points or more.
> - You'll also find **On track**, **New** and **Completed**.
>
> You can search by name or ID, filter by condition, or filter by when they last trained."

### Scene 6.2: Patient Overview

**On screen:** open a patient. Show the header buttons, the pain pill, the insight banner, the **This week against last week** table and the weekly bar chart.

**Narration:**
> "Opening a patient shows their **Overview**.
> - The **banner** sums up how they're doing, for example 'On track' or 'Falling behind'.
> - The **table** compares this week with last week: sessions, adherence, reps, exercises and pain.
> - The **chart** shows their sessions over the last five weeks.
>
> All of this is captured automatically from the app. There's nothing to enter."

---

## Chapter 7: First assessment (6:15–8:00)

A new patient's program stays locked until their first assessment is complete. The assessment records their condition, injured leg and baseline.

### Scene 7.1: The locked program

**On screen:** open **Ravi Kumar** from **Patients** and click **Adjust program**. The Program tab shows **First assessment needed**.

**Narration:**
> "Ravi has just joined, so his program is locked until we've assessed him. That way we never prescribe blind."

### Scene 7.2: Booking the assessment

**On screen:**

1. Click **+ Create first assessment**. The Calendar opens with the booking form already set to Ravi.
2. Type: **First assessment**. Set the date (tomorrow), start time 10:00, and a note.
3. Click **Schedule and notify**. The visit appears on the calendar.

**Narration:**
> "Click **Create first assessment**. The calendar opens with a booking ready for Ravi. Pick the date, time and length, add a note, and notify him in the app."

### Scene 7.3: The assessment form

**On screen:**

1. Click the appointment on the calendar. Point at **Edit**, **Delete** and **✓ Mark completed**, then click **Fill assessment form**.
2. **Step 1, Patient info:** this is filled in from the patient's app profile. Click **Next**.
3. **Step 2, Medical history:** click **+ Add Condition** (ACL), then choose the injured leg (**Right**). Click **Next**.
4. **Step 3, Pain assessment:** set the pain slider. Click **Next**.
5. **Step 4, Physical exam:** click **Next**.
6. **Step 5, Workout plan:** click **Complete Assessment**.

**Narration:**
> "Open the visit and click **Fill assessment form**. There are five steps.
> - Patient info comes from the app.
> - In medical history, add the condition and choose the **injured leg**. Every later measurement is read on that side, so this one is required.
> - Then pain, the physical exam, and a workout plan.
>
> You can **Save draft** at any step. When you're done, click **Complete assessment**. Ravi is now assessed, and his program unlocks."

---

## Chapter 8: Building a program (8:00–9:30)

**On screen:** use **Ravi Kumar**, the patient you just accepted. Following one patient from joining to a program makes the story easy to follow.

1. Open Ravi from **Patients** and click **Adjust program**. Now that he's assessed, the weekly planner appears.
2. Search for an exercise and drag it onto Monday.
3. Click the pencil icon. Set Sets 3, Reps 10, and add a note. Click **Save**.
4. Drag one more exercise onto Wednesday.
5. Switch to **Templates** and drag a template onto Friday.
6. Click **Save program**.

**Narration:**
> "To prescribe exercises, click **Adjust program**.
>
> The exercise library is on the left. Search, or filter by muscle group, then **drag an exercise onto a day**.
>
> Click the **pencil** to set sets and reps, or switch to time for holds. Add a note like 'keep your knee over your toes'. The patient will see it in the app.
>
> Already have a routine you use often? Open **Templates** and drag a whole template onto a day.
>
> Use the arrows to plan future weeks. Days with changes say 'unsaved'. Click **Save program** to send the week to your patient's app."

*Optional extra (about 20 s):* open **Exercise library** in the sidebar.
> "The Exercise library lists every exercise available to you. Your admin manages this catalogue."

---

## Chapter 9: Reviewing sessions and sending feedback (9:30–12:00)

This is the most important chapter. Take it slowly.

### Scene 9.1: Sessions list

Ravi has no sessions yet. Switch to a demo patient who has recorded sessions.

**Narration bridge:**
> "Once a patient starts training, here's what you'll see. Let's look at a patient who has been working out for a few weeks."

**On screen:** open that patient's **Sessions** tab. Point at a flagged (red) row, then click **View motion**.

**Narration:**
> "Every workout your patient does in the app appears under **Sessions**: reps and exercises completed, and a red flag if something needs your attention. Click **View motion** to see how they actually moved."

### Scene 9.2: Motion viewer

**On screen:**

1. Press Space to play.
2. Switch views: **Front**, then **Side**, then **3/4**.
3. Drag along the track to scrub.
4. Turn on **Keypoints** and **Trails**. Set speed to **0.5×**.
5. Use the **Exercise** and **Set** dropdowns, then **Next set**.
6. On the right, point at **Patient log** (pain and note), then click a **Readings** card.

**Narration:**
> "This is a 3D replay of your patient's movement, captured by their phone camera.
> - Press **Space** to play.
> - Switch between **front, side, three-quarter and top** views.
> - Drag along the track to jump to any moment.
>
> The coloured lanes mark issues by priority: **Must correct**, **Monitor** and **Additional**.
>
> Turn on **Keypoints** and **Trails** to follow the joints. Slow down to half speed, or **Loop** a single rep. Use the dropdowns or **Next set** to move through the session.
>
> On the right, the **Patient log** shows the pain they reported and any note they left. **Readings** show key measurements. Click one to jump to that moment on the figure."

### Scene 9.3: Annotate and send

**On screen:**

1. Pause on a frame with poor form. Click **Annotate and send**.
2. The frame opens ready to mark up.
3. Draw a circle around the knee and add an arrow. Choose the red colour.
4. Click the quick-fill **Slow the movement down** and edit the text.
5. Turn on **Also send as app notification**. Click **Send to {name}**.

**Narration:**
> "Spotted something? Pause on that frame and click **Annotate and send**.
>
> Now mark it up. Circle the joint, draw an arrow, or add text. Write a short message in plain words, or use one of the quick replies. Leave the notification switch on so they get an alert, then click **Send**.
>
> Your patient receives the marked-up picture in their messages, so they know exactly what to change."

---

## Chapter 10: Messages and settings (12:00–13:00)

### Scene 10.1: Messages

**On screen:** open **Messages**, select a patient, type a message and click **Send**. Point at the annotated image from Chapter 9 in the thread.

**Narration:**
> "**Messages** keeps one conversation per patient. Send text, photos, videos or PDFs. Your annotated frames appear here too."

### Scene 10.2: Settings and sign out

**On screen:** open the account menu, then **Settings**. Fill in your licence number and clinic, then click **Save changes**. Open the account menu again and point at **Sign out**.

**Narration:**
> "Finally, open the account menu to fill in your profile, including your licence number and clinic. Sign out from the same menu."

---

## Closing (about 15 s)

**On screen:** return to **Today**.

**Narration:**
> "That's the full loop:
> 1. Share your code.
> 2. Accept your patients.
> 3. Complete their first assessment.
> 4. Build their program.
> 5. Review their movement.
> 6. Send feedback.
>
> Check your Today page each morning and Smartan Rehab will show you who needs you most. Welcome aboard."

---

## Recording and editing tips

- **Record each chapter as its own take.** Re-recording one mistake is then much easier.
- **Recording tools:** OBS (free) or Loom. Turn on cursor highlighting and click effects.
- **Callouts:** add zoom-ins or highlight boxes in editing for small elements: the badge count, pain pills, the lane legend, and the pencil icon.
- **Privacy:** use demo patient names only, never real patient data.
- **Retakes of Chapter 4:** remove the dummy patient, then run the join again:

  ```bash
  node scripts/simulate-join.mjs --cleanup ravi.demo@example.com --commit
  ```

  Run the cleanup again after the final take, so Ravi doesn't stay in the physio's patient list.
- **Subtitles:** many clinics watch without sound, so add subtitles. The narration above can be used as the subtitle text.
