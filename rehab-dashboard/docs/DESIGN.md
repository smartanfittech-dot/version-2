# Design

Smartan Rehab borrows its structure from two tools physiotherapists and doctors
already know: **Notion** for pages, properties and calm surfaces, and **Slack** for the
sidebar, channels and threads. It is a clinical tool first. The quiet interface exists
so that the one thing that matters, a patient who needs attention, stands out.

## Contents

1. [Principles](#principles)
2. [Colour](#colour)
3. [Type](#type)
4. [Layout](#layout)
5. [The attention rail](#the-attention-rail)
6. [Screens](#screens)
7. [Components](#components)
8. [Interaction patterns](#interaction-patterns)
9. [Writing](#writing)
10. [Accessibility](#accessibility)
11. [Implementation](#implementation)

---

## Principles

1. **Quiet by default, loud on purpose.** Surfaces are white and near-white. Colour is
   kept for patient status, and nothing decorative competes with it.
2. **Everything is a page or a conversation.** A patient is a page with properties, tabs
   and a thread. Protocols and notes are pages. Discussion happens in threads next to
   the work, not in email.
3. **Controls appear when needed.** Row actions, drag handles and "⋯" menus show on hover
   and focus, as in Notion. They are always reachable by keyboard.
4. **The keyboard is a first-class input.** `⌘K` goes anywhere, `/` inserts blocks,
   `@` mentions people and patients.
5. **Clinical clarity beats playfulness.** Absolute dates on hover, explicit confirmation
   for anything that changes a plan or access, and no hidden urgency.

---

## Colour

### Base palette

| Name | Light | Dark | Use |
|---|---|---|---|
| Paper | `#FFFFFF` | `#191A19` | Main content surface |
| Shelf | `#F5F6F4` | `#202221` | Sidebar, table headers, secondary surfaces |
| Ink | `#2B302E` | `#E4E7E5` | Primary text |
| Graphite | `#646B68` | `#9AA19D` | Secondary text, icons |
| Hairline | `#E6E8E6` | `#2E3230` | Borders and dividers |
| Mint | `#0B6B5C` | `#4FC1A9` | The single brand accent: primary buttons, links, selection, focus |

The neutrals carry a faint green tint instead of Notion's warm brown or a plain grey. It
gives the product its own identity while keeping the same calm feeling.

### Status colours

These appear **only** for patient attention and for errors.

| Level | Light text / fill | Dark text / fill |
|---|---|---|
| High | `#B42318` / `#FDECEA` | `#F97066` / `#3A1D1B` |
| Medium | `#A15C00` / `#FDF3E1` | `#F5B455` / `#35291A` |
| Normal | `#1F7A4D` / `#E8F5EE` | `#5CC98D` / `#1B2E24` |

### Sidebar variants

Each user chooses one in Settings:

| Variant | Background | Text | Feels like |
|---|---|---|---|
| Light (default) | Shelf | Ink | Notion |
| Deep | `#10302B` | `#D6E4E0`, active item `#FFFFFF` on `#1C4A42` | Slack's coloured sidebar |

### Interaction tints

| Token | Light | Dark |
|---|---|---|
| `--hover` | `rgba(43, 48, 46, 0.05)` | `rgba(228, 231, 229, 0.06)` |
| `--pressed` | `rgba(43, 48, 46, 0.09)` | `rgba(228, 231, 229, 0.10)` |
| `--selected` | `rgba(11, 107, 92, 0.10)` | `rgba(79, 193, 169, 0.14)` |

---

## Type

**One family: IBM Plex Sans**, with the system stack as a fallback. Its plain,
technical shapes suit clinical data, and its tabular figures keep sets, reps and
percentages aligned in columns. Page bodies can switch to **IBM Plex Serif** per page,
as Notion allows.

```css
--font-ui: "IBM Plex Sans", -apple-system, "Segoe UI", Roboto, sans-serif;
--font-page-serif: "IBM Plex Serif", Georgia, serif;
--font-code: "IBM Plex Mono", ui-monospace, monospace;
```

| Role | Size / line height | Weight | Where |
|---|---|---|---|
| Page title | 34 / 42 | 600 | Patient names, page titles |
| Section heading | 20 / 28 | 600 | Tab sections, page H2 |
| Subheading | 16 / 24 | 600 | Page H3, panel titles |
| Page body | 16 / 26 | 400 | Notes and pages, max 72 characters per line |
| UI | 14 / 20 | 400, 500 for emphasis | Sidebar, tables, forms, messages |
| Small | 12 / 16 | 400 | Timestamps, helper text, property labels |

- Numbers in tables and planners use `font-variant-numeric: tabular-nums`.
- Sentence case everywhere, including buttons and headings. No all-caps labels.
- Page titles are left-aligned, with no decoration.

---

## Layout

The shell has three panes, as in Slack, with a Notion-style content area.

```
┌──────────────┬────────────────────────────────────────────┬──────────────────┐
│ Practice  ▾  │ Patients › Asha Rao                 ⌘K  🔔 │  Thread          │
│              ├────────────────────────────────────────────┤                  │
│ ⌂ Home       │                                            │  Dr. Mehta       │
│ 👥 Patients 3 │  Asha Rao                                  │  Knee looks      │
│ 🗓 Planner    │  ─────────────────────────────────         │  stiffer in      │
│ 📚 Library    │  Status      ● Needs attention             │  today's replay  │
│              │  Physio      Priya S.                      │                  │
│ Channels     │  Doctors     Dr. Mehta                     │  Priya           │
│  # team      │  Adherence   57% this week                 │  Adding a mob    │
│  # asha-rao ●│  Last session  Yesterday, 18:40            │  day tomorrow    │
│  # vikram-s  │                                            │                  │
│              │  Plan   Sessions   Thread   Notes   Care   │                  │
│ Pages        │  ────                                      │                  │
│  ▸ Protocols │  Mon  Tue  Wed  Thu  Fri  Sat  Sun         │                  │
│  ▸ Handbook  │  …                                         │ ┌──────────────┐ │
│              │                                            │ │ Reply…       │ │
│ Priya S.   ⚙ │                                            │ └──────────────┘ │
└──────────────┴────────────────────────────────────────────┴──────────────────┘
   240 px              flexible, content max 960 px              380 px, optional
```

| Region | Size | Behaviour |
|---|---|---|
| Sidebar | 240 px, resizable 200–320 | Collapses with `⌘\`. On narrow screens it becomes an overlay |
| Top bar | 44 px | Breadcrumbs on the left, search and bell on the right |
| Content | Flexible | Pages and patient pages are limited to 960 px and left-aligned with 64 px padding. Planner and tables use the full width |
| Right panel | 380 px | Threads, notifications and exercise details. Closes with `Esc` |

**Spacing** uses a 4 px grid: 4, 8, 12, 16, 24, 32, 48, 64.

**Corners**: 4 px on inputs and small controls, 6 px on buttons and menus, 8 px on
popovers and dialogs. Tables and page content have no card borders. Rows are
separated by hairlines, as in Notion.

**Elevation** exists only for floating layers: menus, popovers, the command palette and
dialogs. Nothing on the page itself has a shadow.

On **mobile widths** the web dashboard becomes a single column with a bottom sheet for
threads. Patients use the separate mobile app.

---

## The attention rail

This is the product's signature element and its one bold visual choice.

A **3 px vertical bar** in the status colour runs along the left edge of anything that
belongs to a patient needing attention:

- Patient table rows and board cards
- The patient's channel in the sidebar
- The patient page title block
- Doctor inbox rows
- Notification items

A high-attention rail also shows a small text badge ("Needs attention", "Watch"). Colour
is never the only signal. Normal patients have no rail at all. A quiet list with two red
rails reads faster than a list where every row carries a coloured badge.

The rail does not animate. When a patient's level changes while the list is open, the
row's background briefly fades from the status fill to transparent over 1.2 seconds,
once. Reduced-motion users see the change without the fade.

---

## Screens

### Physio home

Three sections, stacked, each a Notion-style list with no cards:

1. **Needs attention.** High and medium patients, with the reason ("Missed 2 sessions",
   "Range of motion down 18%").
2. **Join requests.** Name, when they asked, and Approve and Reject buttons inline.
3. **Today.** Patients with a plan today and whether they have finished.

### Patients

A Notion-style database with two views that can be switched:

- **Table:** name, attention, physio, doctors, adherence, last session, and a plan end date.
  Columns can be sorted and hidden. Views are saved per user.
- **Board:** grouped by attention level.

`+ Add patient` opens a small dialog: name plus phone or email. It sends the invitation
with the join code.

### Patient page

The title block with the attention rail, then a properties list (Notion style), then
tabs:

| Tab | Contents |
|---|---|
| Plan | This week's planner for this patient |
| Sessions | List of recorded sessions, each opening the 3D replay |
| Thread | The patient channel, shown full-width |
| Notes | Pages linked to this patient |
| Care team | Doctors with access, invitation status, Invite doctor button |

A **Flag for doctor** button sits beside the title. It asks for a short note.

### Planner

A full-width week grid. The library sits in a collapsible left drawer with search and
position filters. Drag exercises or templates onto days. The duplicate rule from version
1 stays: a duplicate flashes the existing row in the medium-attention fill for 2.5
seconds, with the message "Calf raise is already on Tuesday. Change its sets and reps
there."

### Channels and threads

These follow Slack:

- Messages are grouped by author when sent within 5 minutes of each other.
- Hover shows reply, react and "⋯".
- Replies open in the right panel.
- A day divider separates dates.
- Unread channels are shown in 500 weight with a dot.
- System messages ("Asha completed today's session", "Plan updated by Priya") appear in
  Graphite at the small size, so they give context without crowding the conversation.

### Pages

A Notion-style editor: large title, optional emoji icon, a `/` menu for blocks
(heading, list, checklist, callout, table, exercise, image, divider), and a `@` menu for
people, patients and pages. The **exercise block** embeds a live library entry with its
image and default reps.

### Doctor inbox

A single list sorted by attention. Each row shows the patient, practice name,
reason and last session, with the attention rail. Opening a row shows a read-only
patient page with the Thread tab enabled. Doctors can't edit plans.

### Settings

A simple two-column settings page: section list on the left, forms on the right.
Covers workspace name and time zone, members, the join code (large, copyable, with a
**Generate new code** button and a confirmation that the old code stops working),
notifications, and appearance (theme, sidebar variant, page font).

---

## Components

Built on Radix primitives, themed only through tokens.

| Component | Notes |
|---|---|
| Sidebar item | 28 px tall, icon 16 px, count badge on the right, drag to reorder pages |
| Button | Primary (Mint fill), secondary (Hairline border), ghost (hover tint only), danger (text in high colour, fill on confirm). Height 32, or 28 in dense areas |
| Property row | Label in Graphite at 12 px, 140 px column, value editable on click |
| Table | 36 px rows, hairline separators, sticky header on Shelf, hover tint |
| Tag | 20 px tall, 4 px radius, status fill with status text |
| Menu | 8 px radius, 4 px inner padding, 28 px items, shortcuts right-aligned in Graphite |
| Command palette | 640 px wide, centred at 20% from the top, grouped results: Patients, Pages, Channels, Actions |
| Message | Avatar 32 px, name in 500 weight, time in Small, body in UI size |
| Composer | Grows to 8 lines, toolbar hidden until focus, `Enter` sends, `Shift+Enter` for a new line |
| Toast | Bottom left, 4 seconds, with an Undo action where possible |
| Empty state | One sentence and one action. "No patients yet. Share your join code or add a patient." |
| Skeleton | Shelf-coloured bars matching the final layout. No shimmer |

Icons: **Lucide**, 16 px in the UI and 20 px in empty states, 1.5 px stroke.

---

## Interaction patterns

| Shortcut | Action |
|---|---|
| `⌘K` | Command palette |
| `⌘\` | Toggle sidebar |
| `⌘⇧A` | Jump to Needs attention |
| `/` | Block menu in pages |
| `@` | Mention |
| `Esc` | Close the right panel or menu |
| `⌥↑` / `⌥↓` | Previous or next channel |
| `E` | Edit a hovered message |

- **Inline editing.** Titles and properties edit in place and save on blur, with a small
  "Saved" confirmation.
- **Optimistic updates** for messages and reordering. Everything that changes a patient's
  plan or access waits for the server.
- **Undo** for archive, remove and reorder. Destructive access changes (removing a doctor,
  rejecting a patient) ask for confirmation instead.
- **Timestamps** are relative ("2h ago") in lists and absolute on hover, in the viewer's
  time zone.

---

## Writing

- Name things the way clinicians do: *patients*, *plan*, *session*, *practice*.
  Avoid *workspace* in the interface; use *practice*.
- Buttons state what happens: **Approve**, **Invite doctor**, **Save plan**. The same
  verb is used in the confirmation toast: "Doctor invited", "Plan saved".
- Attention reasons are specific: "Missed Monday and Tuesday", not "Low engagement".
- Errors explain what happened and what to do: "This code is no longer active. Ask your
  physiotherapist for the new one."
- Notification titles contain no clinical detail beyond what the recipient can already
  see, because they may appear on a lock screen or in an email preview.

---

## Accessibility

- Text meets WCAG AA contrast in both themes. Graphite on Shelf is the tightest pair;
  check it whenever colours change.
- Every focusable element shows a 2 px Mint focus ring with a 2 px offset.
- Hover-only controls also appear on keyboard focus.
- Attention is always shown with text as well as colour.
- Motion respects `prefers-reduced-motion`.
- Drag and drop in the planner has keyboard alternatives: select a row, then use move up,
  move down and move to day.
- Target sizes are at least 24 × 24 px.

---

## Implementation

Tokens live in `src/styles/tokens.css` and nothing else defines colours.

```css
:root {
  --paper: #FFFFFF;
  --shelf: #F5F6F4;
  --ink: #2B302E;
  --graphite: #646B68;
  --hairline: #E6E8E6;
  --mint: #0B6B5C;
  --mint-contrast: #FFFFFF;

  --attn-high: #B42318;   --attn-high-fill: #FDECEA;
  --attn-medium: #A15C00; --attn-medium-fill: #FDF3E1;
  --attn-normal: #1F7A4D; --attn-normal-fill: #E8F5EE;

  --hover: rgba(43, 48, 46, 0.05);
  --pressed: rgba(43, 48, 46, 0.09);
  --selected: rgba(11, 107, 92, 0.10);

  --sidebar-bg: var(--shelf);
  --sidebar-text: var(--ink);

  --radius-sm: 4px;
  --radius-md: 6px;
  --radius-lg: 8px;
  --shadow-float: 0 8px 24px rgba(16, 24, 20, 0.12), 0 0 0 1px var(--hairline);

  --font-ui: "IBM Plex Sans", -apple-system, "Segoe UI", Roboto, sans-serif;
}

:root[data-theme="dark"] {
  --paper: #191A19;
  --shelf: #202221;
  --ink: #E4E7E5;
  --graphite: #9AA19D;
  --hairline: #2E3230;
  --mint: #4FC1A9;
  --mint-contrast: #0E1F1B;

  --attn-high: #F97066;   --attn-high-fill: #3A1D1B;
  --attn-medium: #F5B455; --attn-medium-fill: #35291A;
  --attn-normal: #5CC98D; --attn-normal-fill: #1B2E24;

  --hover: rgba(228, 231, 229, 0.06);
  --pressed: rgba(228, 231, 229, 0.10);
  --selected: rgba(79, 193, 169, 0.14);
  --shadow-float: 0 8px 24px rgba(0, 0, 0, 0.4), 0 0 0 1px var(--hairline);
}

:root[data-sidebar="deep"] {
  --sidebar-bg: #10302B;
  --sidebar-text: #D6E4E0;
}

.attention-rail[data-level="high"]   { box-shadow: inset 3px 0 0 var(--attn-high); }
.attention-rail[data-level="medium"] { box-shadow: inset 3px 0 0 var(--attn-medium); }
```

The `data-theme` attribute is set from the user's preference, falling back to the
system setting. The existing colour constants in `widgets.tsx` and `ui.tsx` are replaced by
these variables during the redesign.

Libraries: Radix UI (menus, dialogs, popovers, tabs), `cmdk` (command palette),
`dnd-kit` (planner, page tree), BlockNote (pages), Lucide (icons).
