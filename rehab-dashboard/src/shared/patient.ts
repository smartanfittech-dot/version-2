/**
 * Shown for a patient whose record has no `condition`. The mobile app does not
 * collect one, so most patients carry this until a clinician records it.
 *
 * Shared so a client view can tell "no condition yet" from a real one without
 * comparing against a copy of the string.
 */
export const NOT_ASSESSED = 'Not assessed';
