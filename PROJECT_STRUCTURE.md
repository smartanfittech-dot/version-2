# Smartan Rehab - Project Structure

## Overview
Standalone rehabilitation platform with three role-based surfaces:
- **Physio**: Web dashboard for program building and patient monitoring
- **Doctor**: Web dashboard for referrals and outcome reviews
- **Patient**: Mobile app for workout execution and progress tracking

---

## Directory Structure

```
doctorapp/
├── src/
│   ├── app/                          # Next.js App Router
│   │   ├── (auth)/                   # Auth routes group
│   │   │   ├── sign-in/
│   │   │   │   ├── doctor/           # Doctor sign-in page
│   │   │   │   ├── physio/           # Physio sign-in page
│   │   │   │   └── patient/          # Patient sign-in (mobile redirect)
│   │   │   └── sign-up/
│   │   │       ├── doctor/
│   │   │       ├── physio/
│   │   │       └── patient/
│   │   │
│   │   ├── (doctor)/                 # Doctor dashboard routes
│   │   │   ├── dashboard/
│   │   │   ├── referrals/
│   │   │   ├── outcomes/
│   │   │   └── settings/
│   │   │
│   │   ├── (physio)/                 # Physio dashboard routes
│   │   │   ├── dashboard/
│   │   │   ├── patients/
│   │   │   ├── programs/
│   │   │   ├── exercises/
│   │   │   ├── reports/
│   │   │   ├── alerts/
│   │   │   └── settings/
│   │   │
│   │   ├── api/                      # API routes
│   │   │   ├── auth/
│   │   │   ├── exercises/
│   │   │   ├── programs/
│   │   │   ├── patients/
│   │   │   ├── referrals/
│   │   │   ├── sessions/
│   │   │   ├── reports/
│   │   │   ├── audit/
│   │   │   └── consent/
│   │   │
│   │   ├── layout.tsx                # Root layout
│   │   ├── page.tsx                  # Landing/redirect page
│   │   └── globals.css               # Global styles with brand tokens
│   │
│   ├── components/                   # Shared components
│   │   ├── ui/                       # Base UI components
│   │   │   ├── button/
│   │   │   ├── input/
│   │   │   ├── card/
│   │   │   ├── table/
│   │   │   ├── modal/
│   │   │   ├── dropdown/
│   │   │   └── chart/
│   │   │
│   │   ├── layout/                   # Layout components
│   │   │   ├── sidebar/
│   │   │   ├── navbar/
│   │   │   ├── header/
│   │   │   └── footer/
│   │   │
│   │   ├── auth/                     # Auth components
│   │   │   ├── sign-in-form/
│   │   │   ├── sign-up-form/
│   │   │   └── protected-route/
│   │   │
│   │   ├── doctor/                   # Doctor-specific components
│   │   │   ├── referral-form/
│   │   │   ├── outcome-viewer/
│   │   │   └── patient-overview/
│   │   │
│   │   ├── physio/                   # Physio-specific components
│   │   │   ├── program-builder/
│   │   │   ├── exercise-library/
│   │   │   ├── patient-card/
│   │   │   ├── pain-alerts/
│   │   │   └── adherence-chart/
│   │   │
│   │   └── shared/                   # Cross-role components
│   │       ├── patient-info/
│   │       ├── progress-tracker/
│   │       └── activity-log/
│   │
│   ├── lib/                          # Core utilities and configurations
│   │   ├── auth/                     # Authentication utilities
│   │   │   ├── session.ts
│   │   │   ├── roles.ts
│   │   │   └── middleware.ts
│   │   │
│   │   ├── db/                       # Database utilities
│   │   │   ├── client.ts
│   │   │   ├── schema/               # Database schema definitions
│   │   │   │   ├── users.ts
│   │   │   │   ├── exercises.ts
│   │   │   │   ├── programs.ts
│   │   │   │   ├── assignments.ts
│   │   │   │   ├── sessions.ts
│   │   │   │   ├── referrals.ts
│   │   │   │   ├── reports.ts
│   │   │   │   ├── consent.ts
│   │   │   │   └── audit.ts
│   │   │   └── migrations/
│   │   │
│   │   ├── access/                   # Access control
│   │   │   ├── policies.ts           # Role + relationship policies
│   │   │   ├── permissions.ts
│   │   │   └── audit.ts
│   │   │
│   │   ├── api/                      # API utilities
│   │   │   ├── client.ts
│   │   │   ├── error-handler.ts
│   │   │   └── validators.ts
│   │   │
│   │   └── utils/                    # General utilities
│   │       ├── date.ts
│   │       ├── format.ts
│   │       └── validation.ts
│   │
│   ├── styles/                       # Design system
│   │   ├── tokens/                   # Design tokens
│   │   │   ├── colors.css
│   │   │   ├── typography.css
│   │   │   ├── spacing.css
│   │   │   └── breakpoints.css
│   │   │
│   │   └── themes/
│   │       ├── doctor.css
│   │       ├── physio.css
│   │       └── patient.css
│   │
│   ├── types/                        # TypeScript types
│   │   ├── auth.ts
│   │   ├── user.ts
│   │   ├── exercise.ts
│   │   ├── program.ts
│   │   ├── patient.ts
│   │   ├── session.ts
│   │   ├── referral.ts
│   │   ├── report.ts
│   │   └── api.ts
│   │
│   ├── hooks/                        # Custom React hooks
│   │   ├── use-auth.ts
│   │   ├── use-role.ts
│   │   ├── use-patient-data.ts
│   │   ├── use-program.ts
│   │   └── use-access-control.ts
│   │
│   └── config/                       # Application configuration
│       ├── brand.ts                  # Brand colors, fonts
│       ├── roles.ts                  # Role definitions
│       ├── routes.ts                 # Route constants
│       └── env.ts                    # Environment variables
│
├── mobile/                           # Patient mobile app (separate)
│   ├── README.md                     # Mobile app documentation
│   └── .gitkeep
│
├── prisma/                           # Prisma ORM (if using)
│   ├── schema.prisma
│   └── migrations/
│
├── public/                           # Static assets
│   ├── fonts/
│   │   └── futura/                   # Futura Md BT (licensed)
│   ├── images/
│   │   ├── branding/
│   │   └── placeholders/
│   └── videos/
│       └── exercises/                # Exercise demo videos
│
├── docs/                             # Documentation
│   ├── SETUP.md
│   ├── API.md
│   ├── DATABASE.md
│   ├── ACCESS_CONTROL.md
│   ├── COMPLIANCE.md
│   └── DEPLOYMENT.md
│
├── tests/                            # Test files
│   ├── unit/
│   ├── integration/
│   └── e2e/
│
├── .env.example                      # Environment variables template
├── .env.local                        # Local environment (gitignored)
├── .gitignore
├── next.config.js                    # Next.js configuration
├── tailwind.config.js                # Tailwind CSS configuration
├── tsconfig.json                     # TypeScript configuration
├── package.json
├── CLAUDE.md                         # Project instructions (existing)
├── AGENTS.md                         # Agent rules (existing)
└── PROJECT_STRUCTURE.md              # This file
```

---

## Key Architecture Decisions

### 1. Access Control (Core Security)
- **Enforced at API/DB layer**, not UI
- **Program Assignment** = security boundary (physio ↔ patient relationship)
- Immutable **audit log** for all clinical data access
- Role-based permissions + relationship checks

### 2. Data Model
- **Program Template**: Reusable exercise bundles
- **Program Assignment**: Template instance → Patient + Physio (care relationship)
- **Session Log**: Patient workout completion data
- **Referral**: Doctor → Physio with clinical constraints
- **Outcome Report**: Physio → Doctor for discharge

### 3. Auth Strategy
- Fresh implementation (NOT SmartanTasks auth)
- Role claim: `doctor` | `physio` | `patient`
- Separate sign-in flows per role
- Web dashboards for doctor/physio, mobile for patient

### 4. Brand Foundation
```css
--brand-deep-teal: #265047;   /* primary */
--brand-mint:      #a4feb7;   /* accent */
--brand-silver:    #D9D9D9;   /* borders */
--brand-ink:       #0E1F1A;   /* dark bg */
--brand-white:     #FFFFFF;   /* light bg */
```

### 5. Tech Stack
- **Frontend**: Next.js 14+ (App Router)
- **Styling**: Tailwind CSS + CSS variables for brand tokens
- **Database**: PostgreSQL (recommended for HIPAA compliance)
- **ORM**: Prisma
- **Auth**: NextAuth.js or Clerk
- **Mobile**: React Native / Expo (separate codebase in `/mobile`)

---

## Build Order (from BUILD_GUIDE.md)

1. ✅ Brand tokens + fonts
2. ✅ Auth + roles
3. ✅ Data model + access layer
4. Exercise library (CRUD + demo videos)
5. Program builder (physio)
6. Patient mobile app
7. Feedback loop (pain flags → physio)
8. Physio dashboard
9. Doctor flow (referrals + outcomes)
10. Consent + compliance hardening

---

## Compliance Notes

- **HIPAA/GDPR**: Encryption at rest/transit, access controls, audit trail
- **Consent Management**: Patient grants access per provider
- **Audit Trail**: Immutable log of all data access
- **Breach Notification**: Ready from day one
- **Minimum Necessary**: Scope data access to active care relationship

---

## Next Steps

1. Review this structure
2. Run `npm install` to set up dependencies
3. Configure environment variables (`.env.local`)
4. Set up database schema
5. Implement auth system
6. Build design system components
7. Follow build order from point 4 onwards
