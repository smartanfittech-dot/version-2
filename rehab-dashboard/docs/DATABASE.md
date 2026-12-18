# Smartan Rehab - Database Documentation

## Overview

The Smartan Rehab database is designed around **role-based access control** and **relationship-based security**. Access to patient data is governed by the **Program Assignment** relationship, which links a physio to a patient for one episode of care.

---

## Core Principles

### 1. Access Control Architecture

**Two-layer security:**

1. **Role-based permissions**: Define WHAT KIND of action a role can take
2. **Relationship checks**: Define WHICH RECORD they can touch

Example:
- A physio has permission to read patient data (role-based)
- But can only access patients they have an **active program assignment** with (relationship-based)

### 2. Program Assignment as Security Boundary

The `ProgramAssignment` model is the core security boundary. It represents:
- A **care relationship** between a physio and a patient
- A **template instance** (program) assigned to a specific patient
- A **time-bounded** episode of care (start date, end date)

**Access rules:**
- Physios can only access patient data if an **active** program assignment exists
- On discharge or completion, access tapers (read-only historical data)
- No assignment = no access (enforced at API/DB layer)

### 3. Immutable Audit Trail

Every access and modification of clinical data is logged in the `AuditLog` table:
- Who accessed what
- When it was accessed
- What action was performed
- IP address and user agent

Audit logs are **immutable** (no updates or deletes).

---

## Database Schema

### User & Authentication

#### Users
- Core user table with `email`, `role`, and basic profile info
- Role can be: `DOCTOR`, `PHYSIO`, or `PATIENT`
- Links to role-specific profile tables

#### Doctor Profile
- License number, specialty, clinic info
- Links to referrals made and outcome reports reviewed

#### Physio Profile
- License number, specialization, clinic info
- Links to program assignments (care relationships) and outcome reports created

#### Patient Profile
- Date of birth, gender, emergency contact, medical history
- Links to program assignments, session logs, feedback reports, referrals, and consents

---

### Exercise Library

#### Exercise
- Library of exercises with demo videos, instructions, and default parameters
- Categories (e.g., "Knee", "Shoulder", "Core")
- Difficulty levels ("Beginner", "Intermediate", "Advanced")
- Used in program templates

---

### Programs

#### Program Template
- Reusable exercise bundles (e.g., "ACL Rehab - Phase 1")
- Can be public (shared across physios) or private
- Contains multiple `ProgramExercise` entries

#### Program Exercise
- Links an exercise to a program template
- Defines sets, reps, duration, rest period, order, and notes
- Allows customization per program

#### Program Assignment (CORE SECURITY BOUNDARY)
- Links a patient to a physio for one episode of care
- References a `ProgramTemplate` but can have custom overrides
- Status: `ACTIVE`, `PAUSED`, `COMPLETED`, `DISCHARGED`
- Progression type: `MANUAL` (physio-gated) or `AUTOMATIC` (time-based)
- Clinical constraints from doctor referral

**Key fields:**
- `patientId` + `physioId`: The care relationship
- `referralId`: Optional link to doctor referral
- `startDate` / `endDate`: Time bounds
- `constraints`: Hard guardrails from doctor (e.g., "No weight-bearing 6 weeks")
- `customExercises`: Program modifications for this patient

---

### Patient Activity

#### Session Log
- Patient's completed workout record
- Links to a `ProgramAssignment` (care relationship)
- Contains:
  - `exercisesCompleted`: JSON array of exercises with sets/reps/pain
  - `overallPainLevel`: 0-10 scale
  - `difficulty`: "Easy", "Moderate", "Hard"
  - `notes`: Patient notes

#### Feedback Report
- Patient-reported pain, difficulty, or questions
- Types: `PAIN`, `DIFFICULTY`, `QUESTION`, `OTHER`
- Priority: `LOW`, `MEDIUM`, `HIGH`
- `isResolved` flag for physio to acknowledge/resolve
- Links to `ProgramAssignment` (care relationship)

**Use case:** Pain flags route to the physio dashboard; this is the product's feedback loop.

---

### Referrals & Outcomes

#### Referral
- Doctor refers a patient to physio with clinical constraints
- Status: `PENDING`, `ACCEPTED`, `REJECTED`, `COMPLETED`
- Contains:
  - `diagnosis`: Patient diagnosis
  - `clinicalNotes`: Doctor's notes
  - `constraints`: Hard guardrails (e.g., "No weight-bearing 6 weeks")
- Links to a `ProgramAssignment` once accepted

#### Outcome Report
- Physio creates outcome reports for doctor review
- Status: `DRAFT`, `SUBMITTED`, `REVIEWED`, `DISCHARGED`
- Contains:
  - `summary`: Progress summary
  - `adherenceRate`: Percentage
  - `painTrend`: "Improving", "Stable", "Worsening"
  - `strengthGain`: Strength improvements
  - `recommendations`: Next steps
  - `readyForDischarge`: Boolean flag
- Links to `ProgramAssignment` (care relationship)

---

### Consent & Compliance

#### Consent
- Patient grants/revokes consent for treatment, data sharing, or communication
- Types: `TREATMENT`, `DATA_SHARING`, `COMMUNICATION`
- `grantedTo`: UserId or organization
- `isActive`: Boolean flag (can be revoked)

**HIPAA/GDPR compliance:**
- Patients control who has access to their data
- Consent is required before data sharing
- Audit trail tracks all consent changes

#### Audit Log
- Immutable log of all data access and modifications
- Actions: `CREATE`, `READ`, `UPDATE`, `DELETE`, `ACCESS_DENIED`
- Captures:
  - `userId`: Who performed the action
  - `action`: What action was performed
  - `resource`: What resource was accessed
  - `resourceId`: Specific record ID
  - `metadata`: Additional context (JSON)
  - `ipAddress` / `userAgent`: Request context

**Compliance requirement:**
- All access to patient data must be logged
- Logs are immutable and never deleted
- Breach notification readiness

---

## Relationships Diagram

```
User (role: DOCTOR)
  └─> DoctorProfile
        ├─> Referral (to Patient)
        └─> OutcomeReport (reviewed)

User (role: PHYSIO)
  └─> PhysioProfile
        ├─> ProgramAssignment (care relationship)
        │     ├─> ProgramTemplate
        │     ├─> Patient
        │     ├─> SessionLog
        │     ├─> FeedbackReport
        │     └─> OutcomeReport
        └─> OutcomeReport (created)

User (role: PATIENT)
  └─> PatientProfile
        ├─> ProgramAssignment (care relationship)
        ├─> SessionLog (workout logs)
        ├─> FeedbackReport (pain/issues)
        ├─> Referral (from Doctor)
        └─> Consent (data access)

Exercise
  └─> ProgramExercise
        └─> ProgramTemplate
              └─> ProgramAssignment
```

---

## Access Control Implementation

### Enforcing Relationship-Based Access

**Example: Physio accessing patient data**

```typescript
// ❌ BAD: Checking role only
if (user.role === 'PHYSIO') {
  // Allows access to ALL patients!
}

// ✅ GOOD: Checking role + relationship
const assignment = await db.programAssignment.findFirst({
  where: {
    patientId: requestedPatientId,
    physioId: user.physioProfile.id,
    status: 'ACTIVE', // Must have active assignment
  },
});

if (!assignment) {
  throw new Error('Access denied: No active care relationship');
}
```

### Audit Logging

**Every access must be logged:**

```typescript
await db.auditLog.create({
  data: {
    userId: user.id,
    action: 'READ',
    resource: 'patient',
    resourceId: patientId,
    metadata: {
      assignmentId: assignment.id,
      requestPath: req.path,
    },
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  },
});
```

---

## Migration Strategy

1. **Initial Setup**: Run `prisma migrate dev` to create tables
2. **Seed Data**: Populate exercises, sample templates
3. **Production**: Use `prisma migrate deploy` for production migrations

### Seed Script Outline

```typescript
// prisma/seed.ts
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // Create sample exercises
  await prisma.exercise.createMany({
    data: [
      {
        name: 'Knee Extension',
        category: 'Knee',
        difficulty: 'Beginner',
        defaultSets: 3,
        defaultReps: 10,
      },
      // ... more exercises
    ],
  });

  // Create sample program templates
  // Create test users
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
```

---

## Next Steps

1. Review and adjust schema based on specific requirements
2. Set up database (PostgreSQL recommended for HIPAA compliance)
3. Run initial migration
4. Create seed script
5. Implement access control middleware
6. Set up audit logging
7. Test relationship-based access with sample data
