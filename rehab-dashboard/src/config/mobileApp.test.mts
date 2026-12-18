// Requires Node >= 22.18 (native TypeScript stripping and --test globs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPublishableOrigin, previewOriginsAllowed } from './mobileApp.ts';

// A deploy with no custom domain is the normal state of this project before
// launch, and refusing it outright leaves the physio with no way to see the
// QR at all. The opt-in says "I know this host is temporary".
test('a vercel.app host is publishable only when preview hosts are allowed', () => {
  const origin = 'https://rehab-dashboard-ten.vercel.app';
  assert.equal(isPublishableOrigin(origin), false);
  assert.equal(isPublishableOrigin(origin, { allowPreviewHosts: true }), true);
});

// The opt-in exists for preview hostnames, not for addresses that resolve to
// the scanner's own machine. Those can never be right on a printed QR.
test('allowing preview hosts never unlocks a loopback address', () => {
  for (const origin of ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://[::1]:3000']) {
    assert.equal(isPublishableOrigin(origin, { allowPreviewHosts: true }), false, origin);
  }
});

// The flag is typed by hand into a Vercel dashboard field, where "true" is at
// least as likely as "1". Silently ignoring one of them looks like the deploy
// did not take effect.
test('the preview flag accepts the spellings someone would actually type', () => {
  for (const raw of ['1', 'true', 'TRUE', ' true ']) {
    assert.equal(previewOriginsAllowed(raw), true, JSON.stringify(raw));
  }
});

test('the preview flag is off when unset or explicitly disabled', () => {
  for (const raw of [undefined, '', '0', 'false', 'no']) {
    assert.equal(previewOriginsAllowed(raw), false, JSON.stringify(raw));
  }
});
