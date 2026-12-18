/**
 * Exercise vocabulary, shared by the library, the planner and templates.
 *
 * Version 1 kept POSITIONS in a server-only module; importing it from a client
 * component broke the build. It lives here now, where the browser may read it.
 */

export const POSITIONS = ['standing', 'sitting', 'lying'] as const;
export type Position = (typeof POSITIONS)[number];

export const TEMPLATE_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export type TemplateLevel = (typeof TEMPLATE_LEVELS)[number];

/** A template is a blueprint, not a workout: keep it reviewable at a glance. */
export const MAX_TEMPLATE_EXERCISES = 50;
