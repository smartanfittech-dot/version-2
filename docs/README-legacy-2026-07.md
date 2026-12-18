# Smartan Fittech

**Recovery. Guided. Measured.**

A standalone rehabilitation platform that connects doctors, physiotherapists, and patients to deliver guided recovery programs with measurable outcomes.

---

## Overview

Smartan Fittech is a comprehensive rehabilitation platform with three role-based surfaces:

- **Doctor Dashboard (Web)**: Refer patients with clinical constraints, review outcomes, and approve discharges
- **Physio Dashboard (Web)**: Build programs, monitor patient progress, respond to pain alerts, and create outcome reports
- **Patient App (Mobile)**: Complete prescribed workouts, log sessions, report pain, and track recovery

---

## Key Features

### For Doctors
- 🏥 **Referrals**: Refer patients to physios with clinical constraints
- 📊 **Outcome Reviews**: Review progress reports and approve discharges
- ⚠️ **Guardrails**: Set hard constraints that physios must follow (e.g., "No weight-bearing for 6 weeks")

### For Physios
- 🏗️ **Program Builder**: Create and customize exercise programs with drag-and-drop
- 👥 **Patient Monitoring**: Track adherence, pain levels, and progress across your caseload
- 🚨 **Pain Alerts**: Respond to patient-reported pain and adjust programs accordingly
- 📈 **Outcome Reports**: Generate comprehensive reports for doctor review

### For Patients
- 📱 **Mobile Workouts**: Follow prescribed exercises with demo videos
- 📝 **Session Logging**: Track sets, reps, and pain levels
- 💬 **Feedback**: Report pain or issues directly to your physio
- 🏆 **Progress Tracking**: Visualize your recovery journey with streaks and charts

---

## Architecture

### Tech Stack

**Frontend (Web)**
- Next.js 14+ (App Router)
- React 18+
- TypeScript
- Tailwind CSS

**Backend**
- Next.js API Routes
- Prisma ORM
- PostgreSQL

**Authentication**
- NextAuth.js (or custom implementation)
- Role-based access control (Doctor, Physio, Patient)
- Relationship-based security (Program Assignments)

**Mobile**
- React Native / Expo (separate codebase in `/mobile`)

### Security & Compliance

- **HIPAA/GDPR Compliance**: Encryption at rest and in transit, audit trails, consent management
- **Access Control**: Two-layer security (role-based + relationship-based)
- **Audit Logging**: Immutable logs of all data access
- **Program Assignment**: Core security boundary linking physio to patient

---

## Getting Started

### Prerequisites

- Node.js 18+ and npm/yarn
- PostgreSQL 14+
- Git

### Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd doctorapp
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up environment variables**
   ```bash
   cp .env.example .env.local
   ```
   Edit `.env.local` with your configuration.

4. **Set up the database**
   ```bash
   # Create database
   createdb smartan_fittech

   # Run migrations
   npx prisma migrate dev

   # Seed database (optional)
   npx prisma db seed
   ```

5. **Run the development server**
   ```bash
   npm run dev
   ```

6. **Open in browser**
   Navigate to [http://localhost:3000](http://localhost:3000)

### Test Credentials

For development and testing, use these credentials:

**Doctor Account:**
- Email: `doctor@smartan.com`
- Password: `doctor123`
- Dashboard: `/dashboard/doctor`

**Physiotherapist Account:**
- Email: `physio@smartan.com`
- Password: `physio123`
- Dashboard: `/dashboard/physio`

> **Note**: These are hardcoded credentials for local development only. In production, proper authentication will be implemented via NextAuth.js or a secure authentication provider.

---

## Project Structure

See [PROJECT_STRUCTURE.md](./PROJECT_STRUCTURE.md) for a comprehensive overview of the codebase organization.

```
doctorapp/
├── src/
│   ├── app/              # Next.js App Router
│   ├── components/       # React components
│   ├── lib/              # Core utilities
│   ├── types/            # TypeScript types
│   ├── hooks/            # Custom React hooks
│   ├── config/           # Configuration
│   └── styles/           # Design tokens
├── prisma/               # Database schema
├── public/               # Static assets
├── docs/                 # Documentation
└── mobile/               # Patient mobile app
```

---

## Development

### Running Tests

```bash
# Run all tests
npm test

# Run unit tests
npm run test:unit

# Run integration tests
npm run test:integration

# Run E2E tests
npm run test:e2e
```

### Database Migrations

```bash
# Create a new migration
npx prisma migrate dev --name migration_name

# Apply migrations
npx prisma migrate deploy

# Reset database (dev only)
npx prisma migrate reset
```

### Code Quality

```bash
# Lint code
npm run lint

# Format code
npm run format

# Type check
npm run type-check
```

---

## Documentation

- [Project Structure](./PROJECT_STRUCTURE.md) - Codebase organization
- [Database Schema](./docs/DATABASE.md) - Data model and relationships
- [Access Control](./docs/ACCESS_CONTROL.md) - Security policies
- [API Documentation](./docs/API.md) - API endpoints
- [Compliance](./docs/COMPLIANCE.md) - HIPAA/GDPR compliance
- [Deployment](./docs/DEPLOYMENT.md) - Deployment guide

---

## Design System

### Brand Colors

```css
--brand-deep-teal: #265047;   /* Primary */
--brand-mint:      #a4feb7;   /* Accent */
--brand-silver:    #d9d9d9;   /* Borders */
--brand-ink:       #0e1f1a;   /* Dark BG */
--brand-white:     #ffffff;   /* Light BG */
```

### Typography

- **Headlines**: Futura Md BT (licensed, fallback to Poppins Bold)
- **Body**: Poppins (Google Fonts)

See [brand configuration](./src/config/brand.ts) for complete design tokens.

---

## Build Order

Following the build guide, we're implementing features in this order:

1. ✅ Brand tokens + fonts
2. ✅ Auth + roles (sign-in UI with test credentials)
3. ✅ Basic dashboards (Doctor & Physio)
4. ⏳ Data model + access layer
5. ⏳ Exercise library (CRUD + demo videos)
6. ⏳ Program builder (physio)
7. ⏳ Patient mobile app
8. ⏳ Feedback loop (pain flags → physio)
9. ⏳ Physio dashboard (full implementation)
10. ⏳ Doctor flow (referrals + outcomes)
11. ⏳ Consent + compliance hardening

---

## Contributing

This is a proprietary project. For questions or issues, contact the development team.

---

## License

Proprietary - All rights reserved

---

## Support

For technical support or questions:
- Email: support@smartanfittech.com
- Documentation: [docs/](./docs/)

---

**Smartan Fittech** - Recovery. Guided. Measured.
