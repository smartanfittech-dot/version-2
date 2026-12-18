// Requires Node >= 22.18 (native TypeScript stripping and --test globs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audienceFor, audienceFromRedirect } from './signInAudience.ts';

test('admin routes get the admin copy', () => {
  for (const redirect of [
    '/admin',
    '/dashboard/admin',
    '/dashboard/admin/physiotherapists',
    // Version 1 paths, still in bookmarks and invite emails.
    '/doctor',
    '/doctor/patients/abc123',
    '/dashboard/doctor',
    '/dashboard/doctor/patients',
  ]) {
    assert.equal(audienceFromRedirect(redirect), 'admin', redirect);
  }
});

test('everything else stays on the physio copy', () => {
  for (const redirect of [
    '/dashboard/physio',
    '/dashboard/physio/patients',
    '/w/abc123',
    '/',
  ]) {
    assert.equal(audienceFromRedirect(redirect), 'physio', redirect);
  }
});

test('no redirect at all means physio', () => {
  assert.equal(audienceFromRedirect(null), 'physio');
  assert.equal(audienceFromRedirect(undefined), 'physio');
  assert.equal(audienceFromRedirect(''), 'physio');
});

// A prefix match alone would send these to the admin copy.
test('a path that merely starts with the same letters is not an admin route', () => {
  assert.equal(audienceFromRedirect('/administer'), 'physio');
  assert.equal(audienceFromRedirect('/doctorate'), 'physio');
  assert.equal(audienceFromRedirect('/doctors-note'), 'physio');
  assert.equal(audienceFromRedirect('/dashboard/doctors-old'), 'physio');
});

test('the admin sign-in route gets the admin copy without a redirect', () => {
  assert.equal(audienceFor('/sign-in/admin', null), 'admin');
  assert.equal(audienceFor('/sign-in/physio', null), 'physio');
  assert.equal(audienceFor('/sign-in/physio', '/dashboard/admin'), 'admin');
});
