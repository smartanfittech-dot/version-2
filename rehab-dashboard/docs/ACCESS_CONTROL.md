# Smartan Rehab - Access Control Documentation

## Overview

Smartan Rehab implements a **two-layer access control system** to ensure patient data privacy and HIPAA/GDPR compliance:

1. **Role-Based Access Control (RBAC)**: Defines WHAT KIND of action a role can perform
2. **Relationship-Based Access Control**: Defines WHICH RECORD a user can access

Both layers are **enforced at the API/database level**, not just the UI.

---

## Core Principle

**The UI hiding a control is not access control.**

Access control must be enforced on the server side, at the API and database layers. The UI reflects permissions but does not enforce them.

---

## The Program Assignment: Security Boundary

The **`ProgramAssignment`** model is the core security boundary. It represents:

- A **care relationship** between a physio and a patient
- A **time-bounded** episode of care
- A **concrete row** in the database

### Access Rules

1. **Active Relationship Required**: A physio can only access a patient's data if an **active** `ProgramAssignment` exists linking them
2. **No Assignment = No Access**: Without a program assignment, there is no care relationship and no access
3. **Time-Bounded**: Access is limited to the duration of the assignment (startDate to endDate)
4. **Tapered Access**: On discharge or completion, access may taper to read-only historical data

### Example

```typescript
// ❌ BAD: Role-only check
if (user.role === 'PHYSIO') {
  // This allows access to ALL patients!
  const patient = await db.patient.findUnique({ where: { id: patientId } });
}

// ✅ GOOD: Role + Relationship check
const assignment = await db.programAssignment.findFirst({
  where: {
    patientId,
    physioId: user.physioProfile.id,
    status: 'ACTIVE',
  },
});

if (!assignment) {
  throw new Error('Access denied: No active care relationship');
}

// Now safe to access patient data
const patient = await db.patient.findUnique({ where: { id: patientId } });
```

---

## Role-Based Permissions

### Doctor Permissions

| Resource  | Create | Read | Update | Delete |
|-----------|--------|------|--------|--------|
| Referrals | ✅     | ✅   | ✅     | ❌     |
| Patients  | ❌     | ✅*  | ❌     | ❌     |
| Programs  | ❌     | ✅*  | ❌     | ❌     |
| Outcomes  | ❌     | ✅   | ❌     | ❌     |
| Discharge | ✅     | ✅   | ❌     | ❌     |

*Requires referral relationship

### Physio Permissions

| Resource  | Create | Read | Update | Delete |
|-----------|--------|------|--------|--------|
| Patients  | ✅     | ✅*  | ✅*    | ❌     |
| Programs  | ✅     | ✅*  | ✅*    | ✅*    |
| Exercises | ✅     | ✅   | ✅     | ✅     |
| Sessions  | ❌     | ✅*  | ❌     | ❌     |
| Feedback  | ❌     | ✅*  | ✅*    | ❌     |
| Outcomes  | ✅     | ✅*  | ✅*    | ❌     |

*Requires active program assignment

### Patient Permissions

| Resource | Create | Read | Update | Delete |
|----------|--------|------|--------|--------|
| Programs | ❌     | ✅** | ❌     | ❌     |
| Sessions | ✅     | ✅   | ✅     | ❌     |
| Feedback | ✅     | ✅   | ❌     | ❌     |
| Progress | ❌     | ✅   | ❌     | ❌     |
| Consent  | ✅     | ✅   | ✅     | ❌     |

**Own data only

---

## Relationship-Based Access

### Accessing Patient Data

**Physio accessing patient:**
```typescript
async function canPhysioAccessPatient(
  physioId: string,
  patientId: string
): Promise<boolean> {
  const assignment = await db.programAssignment.findFirst({
    where: {
      physioId,
      patientId,
      status: 'ACTIVE',
    },
  });
  return !!assignment;
}
```

**Doctor accessing patient:**
```typescript
async function canDoctorAccessPatient(
  doctorId: string,
  patientId: string
): Promise<boolean> {
  const referral = await db.referral.findFirst({
    where: {
      doctorId,
      patientId,
    },
  });
  return !!referral;
}
```

### Accessing Program Data

**Patient accessing program:**
```typescript
async function canPatientAccessProgram(
  patientId: string,
  programId: string
): Promise<boolean> {
  const assignment = await db.programAssignment.findFirst({
    where: {
      id: programId,
      patientId,
    },
  });
  return !!assignment;
}
```

**Physio accessing program:**
```typescript
async function canPhysioAccessProgram(
  physioId: string,
  programId: string
): Promise<boolean> {
  const assignment = await db.programAssignment.findFirst({
    where: {
      id: programId,
      physioId,
    },
  });
  return !!assignment;
}
```

---

## Doctor-Set Constraints

Doctors can set **hard guardrails** when referring patients. These constraints are:

1. **Enforced by the system**, not just suggestions
2. **Immutable** (physios cannot override them)
3. **Validated** before any program modifications

### Example Constraints

- "No weight-bearing for 6 weeks post-surgery"
- "ROM limited to 0-90 degrees for 4 weeks"
- "No impact activities for 8 weeks"

### Constraint Enforcement

```typescript
async function canPhysioAssignExercise(
  assignmentId: string,
  exerciseId: string
): Promise<boolean> {
  const assignment = await db.programAssignment.findUnique({
    where: { id: assignmentId },
    include: { referral: true },
  });

  if (!assignment?.referral?.constraints) {
    return true; // No constraints
  }

  // Parse constraints and validate exercise
  const constraints = parseConstraints(assignment.referral.constraints);
  const exercise = await db.exercise.findUnique({ where: { id: exerciseId } });

  return validateExerciseAgainstConstraints(exercise, constraints);
}
```

---

## Audit Logging

**Every access to clinical data MUST be logged.**

### Audit Log Entry

```typescript
interface AuditLogEntry {
  userId: string;
  action: 'CREATE' | 'READ' | 'UPDATE' | 'DELETE' | 'ACCESS_DENIED';
  resource: string;
  resourceId: string;
  metadata?: any;
  ipAddress?: string;
  userAgent?: string;
  createdAt: Date;
}
```

### Logging Access

```typescript
async function auditAccess(
  userId: string,
  action: string,
  resource: string,
  resourceId: string,
  allowed: boolean
) {
  await db.auditLog.create({
    data: {
      userId,
      action: allowed ? action : 'ACCESS_DENIED',
      resource,
      resourceId,
      metadata: { allowed },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      createdAt: new Date(),
    },
  });
}
```

---

## Minimum Necessary Principle

**Only access data that is necessary for the current task.**

Example:
- A physio treating a patient's knee should not automatically see unrelated mental health notes
- Scope data access to the specific program assignment and related records

---

## Consent Management

Patients can grant or revoke consent for:

1. **Treatment**: Consent to receive care
2. **Data Sharing**: Consent to share data with specific providers
3. **Communication**: Consent to receive notifications

### Checking Consent

```typescript
async function hasPatientConsent(
  patientId: string,
  providerId: string,
  consentType: 'TREATMENT' | 'DATA_SHARING' | 'COMMUNICATION'
): Promise<boolean> {
  const consent = await db.consent.findFirst({
    where: {
      patientId,
      grantedTo: providerId,
      type: consentType,
      isActive: true,
    },
  });
  return !!consent;
}
```

---

## Access Denial Handling

When access is denied:

1. **Log the attempt** in the audit log
2. **Return a 403 Forbidden** response
3. **Do not reveal** whether the resource exists (prevent enumeration attacks)

```typescript
if (!hasAccess) {
  await auditAccess(userId, action, resource, resourceId, false);
  return res.status(403).json({ error: 'Access denied' });
}
```

---

## Implementation Checklist

- [ ] Enforce access control at API/DB layer
- [ ] Check role-based permissions
- [ ] Verify relationship-based access (program assignment)
- [ ] Log all access attempts to audit log
- [ ] Validate doctor-set constraints
- [ ] Check patient consent before data sharing
- [ ] Implement minimum necessary data access
- [ ] Handle access denial properly
- [ ] Test access control with automated tests
- [ ] Review access logs regularly for anomalies

---

## Testing Access Control

### Unit Tests

```typescript
describe('Access Control', () => {
  it('should deny physio access to patient without assignment', async () => {
    const physioId = 'physio-123';
    const patientId = 'patient-456';

    const hasAccess = await canPhysioAccessPatient(physioId, patientId);

    expect(hasAccess).toBe(false);
  });

  it('should allow physio access to patient with active assignment', async () => {
    const physioId = 'physio-123';
    const patientId = 'patient-456';

    await db.programAssignment.create({
      data: {
        physioId,
        patientId,
        templateId: 'template-789',
        status: 'ACTIVE',
      },
    });

    const hasAccess = await canPhysioAccessPatient(physioId, patientId);

    expect(hasAccess).toBe(true);
  });
});
```

---

## Next Steps

1. Review and test access control policies
2. Implement access control middleware for all routes
3. Set up audit log monitoring
4. Create compliance reports from audit logs
5. Test access control with penetration testing
