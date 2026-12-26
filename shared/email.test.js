import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidEmailAddress,
  extractFirebaseTokenEmail,
  resolveOfficialEmailLogoUrl,
  buildOwnerNotificationEmail,
} from './email.js';

function makeFakeJwt(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.signature_placeholder`;
}

test('isValidEmailAddress accepts valid emails and rejects malformed values', () => {
  assert.equal(isValidEmailAddress('owner@example.com'), true);
  assert.equal(isValidEmailAddress('al@alfoundation.my'), true);
  assert.equal(isValidEmailAddress('not-an-email'), false);
  assert.equal(isValidEmailAddress('bad@domain'), false);
  assert.equal(isValidEmailAddress(''), false);
});

test('extractFirebaseTokenEmail extracts top-level or firebase identity email matching project aud', () => {
  const tok1 = makeFakeJwt({
    aud: 'esoteric-variety-4tpdm',
    sub: 'uid_123',
    email: 'owner@isiform.dev',
  });
  assert.equal(extractFirebaseTokenEmail(tok1, 'esoteric-variety-4tpdm'), 'owner@isiform.dev');
  assert.equal(extractFirebaseTokenEmail(tok1, 'wrong-project'), '');

  const tok2 = makeFakeJwt({
    aud: 'esoteric-variety-4tpdm',
    firebase: { identities: { email: ['fallback@isiform.dev'] } },
  });
  assert.equal(extractFirebaseTokenEmail(tok2, 'esoteric-variety-4tpdm'), 'fallback@isiform.dev');
  assert.equal(extractFirebaseTokenEmail('malformed.token'), '');
});

test('resolveOfficialEmailLogoUrl points to official isiform-email-logo.png asset', () => {
  assert.equal(
    resolveOfficialEmailLogoUrl('https://isiform.dev'),
    'https://isiform.dev/isiform-email-logo.png'
  );
  assert.equal(
    resolveOfficialEmailLogoUrl('http://localhost:8080'),
    'https://isiform.dev/isiform-email-logo.png'
  );
});

test('buildOwnerNotificationEmail includes official logo, form title, receipt no, and metadata without respondent answers', () => {
  const msg = buildOwnerNotificationEmail({
    formTitle: 'Event RSVP <script>alert(1)</script>',
    formId: 'frm_99',
    submissionId: 'sub_abc12345',
    submittedAt: '2026-12-26T06:00:00.000Z',
    isEncrypted: false,
    workspaceUrl: 'https://isiform.dev',
    trackUrl: 'https://isiform.dev/track/sub_abc12345',
  });

  assert.match(msg.subject, /^New response: Event RSVP/);
  assert.ok(msg.subject.includes('sub_abc12345'));
  assert.ok(msg.html.includes('https://isiform.dev/isiform-email-logo.png'));
  assert.ok(msg.html.includes('You got a new response'));
  assert.ok(msg.html.includes('Receipt No.'));
  assert.ok(msg.html.includes('sub_abc12345'));
  assert.ok(msg.html.includes('frm_99'));
  assert.ok(!msg.html.includes('<script>alert(1)</script>'));
  assert.ok(msg.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(msg.text.includes('Receipt No.: sub_abc12345'));
  assert.ok(msg.text.includes('Form ID: frm_99'));
});

test('buildOwnerNotificationEmail labels end-to-end encrypted submissions clearly', () => {
  const msg = buildOwnerNotificationEmail({
    formTitle: 'Confidential Intake',
    formId: 'frm_enc',
    submissionId: 'sub_e2ee999',
    submittedAt: '2026-12-26T06:30:00.000Z',
    isEncrypted: true,
    workspaceUrl: 'https://isiform.dev',
  });

  assert.ok(msg.html.includes('https://isiform.dev/isiform-email-logo.png'));
  assert.ok(msg.html.includes('End-to-end encrypted (Zero-Knowledge)'));
  assert.ok(msg.text.includes('Storage mode: End-to-end encrypted (Zero-Knowledge)'));
});
