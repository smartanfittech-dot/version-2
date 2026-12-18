/**
 * Session time-of-day - shared between server and client code.
 *
 * Deliberately has no `server-only` or firebase-admin imports: client
 * components (the rehab program planner) need `ALL_TIME_OF_DAY` as a real
 * value, and importing a value - not just a type - from a `server-only`
 * module pulls that whole module into the browser bundle. `workoutSessions.ts`
 * re-exports these so server code can keep importing them from there.
 */

export type SessionTimeOfDay = 'morning' | 'afternoon' | 'evening';

/** Every slot a day can hold, in the order a program's flat `exercises` list concatenates them. */
export const ALL_TIME_OF_DAY: SessionTimeOfDay[] = ['morning', 'afternoon', 'evening'];
