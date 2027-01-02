import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CORE_BLOCK_TYPES,
  EXTENDED_BLOCK_TYPES,
  BLOCK_TYPES,
  createBlock,
  createUuid,
  validateBlockStream,
  deriveRuntimeState,
  transitionFieldValidationState,
  buildAndVerifySubmission,
  reconcileQuestions,
  extractFormTitle,
  extractFormDescription,
  cloneBlocksForDuplicate,
  buildFormShareMeta,
  injectFormMetaIntoHtml,
  isTransparentEmbedParams,
  buildFormEmbedUrl,
  buildFormEmbedSnippet,
  normalizeBlockStream,
  isAlignableBlock,
  normalizeBlockAlign,
  PETITION_MAX_GOAL,
  normalizePetitionSettings,
  computePetitionProgress,
  resolveEffectiveSubmissionCount,
  computeSubmissionCountAfterDelete,
  evaluateFieldValidity,
  parseEmbedMedia,
} from './engine.js';
import { DEFAULT_FORM_SETTINGS, createStarterShowcaseTemplate } from './templates.js';

test('VO-01: Core 39 block types + extended structured blocks and duplicate UUID rejection', () => {
  assert.equal(CORE_BLOCK_TYPES.length, 39);
  assert.equal(EXTENDED_BLOCK_TYPES.length, 2);
  assert.equal(BLOCK_TYPES.length, 41);
  const sharedId = createUuid();
  const b1 = createBlock('FORM_TITLE', 'TEXT', { text: 'Demo' }, { uuid: sharedId });
  const b2 = createBlock('TEXT', 'TEXT', { text: 'Dup' }, { uuid: sharedId });
  const res = validateBlockStream([b1, b2]);
  assert.equal(res.valid, false);
  assert.equal(res.status, 400);
});

test('VO-02 & UNK-001: Idempotent top-to-bottom CONDITIONAL_LOGIC & CALCULATE evaluation', () => {
  const tpl = createStarterShowcaseTemplate();
  const roleUnit = tpl.blocks.find((b) => b.type === 'MULTIPLE_CHOICE_OPTION');
  const calcField = tpl.blocks.find((b) => b.type === 'CALCULATED_FIELDS').payload.fields[0];

  const answers = {
    [roleUnit.groupUuid]: 'Team ($99/mo)',
  };
  const r1 = deriveRuntimeState(tpl.blocks, answers, { utm_source: 'launch_post' });
  const r2 = deriveRuntimeState(tpl.blocks, answers, { utm_source: 'launch_post' });
  assert.equal(r1.calculatedValues[calcField.uuid], 99);
  assert.equal(r2.calculatedValues[calcField.uuid], 99);
  assert.equal(r1.hiddenNameMap.utm_source, 'launch_post');
});

test('VO-03 & EV-005: Asymmetric validation timing contract (no nag on empty blur, instant clear)', () => {
  const emailUnit = {
    widgetType: 'INPUT_EMAIL',
    isRequired: true,
    blocks: [{ type: 'INPUT_EMAIL', payload: { isRequired: true } }],
  };

  let v = transitionFieldValidationState('IDLE', 'BLUR', emailUnit, '');
  assert.equal(v.state, 'IDLE');

  v = transitionFieldValidationState(v.state, 'SUBMIT', emailUnit, '');
  assert.equal(v.state, 'ERROR_EMPTY');
  assert.equal(v.message, 'Please enter a value');

  v = transitionFieldValidationState(v.state, 'INPUT', emailUnit, 'ada@');
  assert.equal(v.state, 'ERROR_EMPTY');
  assert.equal(v.message, 'Please enter a value');

  v = transitionFieldValidationState(v.state, 'BLUR', emailUnit, 'ada@');
  assert.equal(v.state, 'ERROR_FORMAT');
  assert.equal(v.message, 'Please enter a valid email');

  v = transitionFieldValidationState(v.state, 'INPUT', emailUnit, 'ada@company.com');
  assert.equal(v.state, 'IDLE');
  assert.equal(v.message, '');
});

test('VO-04: Extended widgets (YES_NO branching, REPEATABLE_TABLE submission) and hidden INPUT_FIELD omission', () => {
  const tpl = createStarterShowcaseTemplate();
  const questions = reconcileQuestions(tpl.blocks);
  const textInputs = tpl.blocks.filter((b) => b.type === 'INPUT_TEXT');
  const nameGroup = textInputs[0].groupUuid;
  const companyGroup = textInputs[1].groupUuid; // Hidden unless YES_NO == 'Yes' or Enterprise!
  const emailGroup = tpl.blocks.find((b) => b.type === 'INPUT_EMAIL').groupUuid;
  const roleGroup = tpl.blocks.find((b) => b.type === 'MULTIPLE_CHOICE_OPTION').groupUuid;
  const yesNoGroup = tpl.blocks.find((b) => b.type === 'YES_NO').groupUuid;
  const tableGroup = tpl.blocks.find((b) => b.type === 'REPEATABLE_TABLE').groupUuid;

  const submission = buildAndVerifySubmission({
    blocks: tpl.blocks,
    questions,
    answers: {
      [nameGroup]: 'Ada Lovelace',
      [emailGroup]: 'ada@company.com',
      [roleGroup]: 'Starter ($29/mo)',
      [yesNoGroup]: 'No',
      [companyGroup]: 'ShouldBeOmittedWhenHidden',
      [tableGroup]: [{ c1: 'Charles', c2: 'charles@company.com', c3: 'Editor' }],
    },
    queryParams: { utm_source: 'direct_ref' },
  });

  assert.equal(submission.valid, true);
  const submittedFieldUuids = new Set(submission.responses.map((r) => r.fieldUuid));
  assert.equal(submittedFieldUuids.has(companyGroup), false);
  assert.equal(submittedFieldUuids.has(yesNoGroup), true);
  assert.equal(submittedFieldUuids.has(tableGroup), true);
});

test('VO-05: SHOW_BLOCKS auto-hides target blocks until matched without manual isHidden flag', () => {
  const triggerGroup = createUuid();
  const followUpGroup = createUuid();
  const blocks = [
    createBlock('FORM_TITLE', 'TEXT', { text: 'Auto-hide logic test' }),
    createBlock('TITLE', 'QUESTION', { text: 'Need help?' }),
    createBlock('YES_NO', 'YES_NO', { yesLabel: 'Yes', noLabel: 'No' }, { groupUuid: triggerGroup }),
    // Intentionally NOT marked isHidden: true
    createBlock('TITLE', 'QUESTION', { text: 'Describe your issue' }),
    createBlock('INPUT_TEXT', 'INPUT_TEXT', { placeholder: 'Details...' }, { groupUuid: followUpGroup }),
    createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
      logicalOperator: 'AND',
      conditions: [
        { id: createUuid(), kind: 'SINGLE', fieldUuid: triggerGroup, operator: 'IS', valueType: 'LITERAL', value: 'Yes' },
      ],
      actions: [
        { id: createUuid(), type: 'SHOW_BLOCKS', showBlocks: [followUpGroup] },
      ],
    }),
  ];

  const hiddenState = deriveRuntimeState(blocks, { [triggerGroup]: 'No' });
  assert.equal(hiddenState.unitVisibility.get(followUpGroup), false);

  const revealedState = deriveRuntimeState(blocks, { [triggerGroup]: 'Yes' });
  assert.equal(revealedState.unitVisibility.get(followUpGroup), true);
});

test('VO-06: Media embed URL normalization and phone/number bounds validation', async () => {
  const { parseEmbedMedia, evaluateFieldValidity } = await import('./engine.js');

  assert.deepEqual(
    parseEmbedMedia('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'EMBED_VIDEO'),
    { kind: 'iframe', src: 'https://www.youtube.com/embed/dQw4w9WgXcQ' }
  );
  assert.deepEqual(
    parseEmbedMedia('https://youtu.be/abc123', 'EMBED_VIDEO'),
    { kind: 'iframe', src: 'https://www.youtube.com/embed/abc123' }
  );
  assert.deepEqual(
    parseEmbedMedia('https://cdn.example.com/demo.mp4', 'EMBED_VIDEO'),
    { kind: 'video', src: 'https://cdn.example.com/demo.mp4' }
  );
  assert.equal(parseEmbedMedia('javascript:alert(1)', 'EMBED'), null);

  const phoneUnit = { widgetType: 'INPUT_PHONE_NUMBER', isRequired: true, blocks: [{ payload: {} }] };
  assert.equal(evaluateFieldValidity(phoneUnit, 'not-a-phone').valid, false);
  assert.equal(evaluateFieldValidity(phoneUnit, '+60 12-345 6789').valid, true);

  const numUnit = { widgetType: 'INPUT_NUMBER', isRequired: true, blocks: [{ payload: { min: 1, max: 10 } }] };
  assert.equal(evaluateFieldValidity(numUnit, '0').valid, false);
  assert.equal(evaluateFieldValidity(numUnit, '15').valid, false);
  assert.equal(evaluateFieldValidity(numUnit, '5').valid, true);
});

test('VO-07: E2EE_V2 HKDF-SHA-256 + AES-GCM AAD round-trip and tamper rejection', async () => {
  const { generateFormKeypair, encryptSubmissionPayload, decryptSubmissionPayload } = await import(
    '../src/utils/e2ee.js'
  );
  const { publicKey, secretKey } = await generateFormKeypair();
  const payload = { responses: [{ questionId: 'q1', answer: 'Confidential' }] };
  const envelope = await encryptSubmissionPayload(publicKey, payload);

  assert.equal(envelope.version, 'E2EE_V2');
  assert.equal(envelope.algorithm, 'ECDH-P256-HKDF-AES256GCM');
  assert.ok(envelope.salt && envelope.salt.length >= 16);

  const decrypted = await decryptSubmissionPayload(secretKey, envelope);
  assert.deepEqual(decrypted, payload);

  // Tampering with envelope header must fail AES-GCM AAD verification
  await assert.rejects(
    () => decryptSubmissionPayload(secretKey, { ...envelope, algorithm: 'TAMPERED' }),
    /./
  );
});

test('VO-08: FILE_E2EE_V1 AES-256-GCM file buffer round-trip, tamper rejection, wrapping, and safe preview list', async () => {
  const {
    generateFormKeypair,
    encryptSubmissionPayload,
    decryptSubmissionPayload,
    encryptFileBuffer,
    decryptFileBuffer,
    isEncryptedFileAttachment,
    isSafePreviewMimeType,
    redactEncryptedFileKeysForDisplay,
    FILE_E2EE_VERSION,
  } = await import('../src/utils/e2ee.js');

  const formId = 'form_sec_test_1';
  const originalBytes = new TextEncoder().encode('%PDF-1.7 confidential attachment payload');
  const first = await encryptFileBuffer(originalBytes.buffer.slice(0), {
    formId,
    fileName: 'passport.pdf',
    fileType: 'application/pdf',
  });
  const second = await encryptFileBuffer(originalBytes.buffer.slice(0), {
    formId,
    fileName: 'passport.pdf',
    fileType: 'application/pdf',
  });

  // Encrypted blob uses octet-stream and unique IV/key/ciphertext every time
  assert.equal(first.encryptedBlob.type, 'application/octet-stream');
  assert.equal(first.metadata.__isiformEncryptedFile, true);
  assert.equal(first.metadata.version, FILE_E2EE_VERSION);
  assert.notEqual(first.metadata.aesKeyB64, second.metadata.aesKeyB64);
  assert.notEqual(first.metadata.ivB64, second.metadata.ivB64);
  assert.ok(first.encryptedBuffer.byteLength === originalBytes.byteLength + 16);

  // Wrap per-file descriptor inside creator ECDH P-256 E2EE_V2 envelope
  const { publicKey, secretKey } = await generateFormKeypair();
  const r2Key = `uploads/${formId}/11111111-1111-4111-8111-111111111111/11111111-1111-4111-8111-111111111111.enc`;
  const envelope = await encryptSubmissionPayload(publicKey, {
    responses: [
      {
        questionId: 'q_file_1',
        answer: { ...first.metadata, key: r2Key },
      },
    ],
  });
  const unwrapped = await decryptSubmissionPayload(secretKey, envelope);
  const descriptor = unwrapped.responses[0].answer;
  assert.equal(isEncryptedFileAttachment(descriptor), true);
  assert.equal(descriptor.name, 'passport.pdf');
  assert.equal(descriptor.type, 'application/pdf');

  // Decrypt .enc bytes with recovered per-file AES key
  const decrypted = await decryptFileBuffer(first.encryptedBuffer, descriptor, formId);
  assert.deepEqual(new Uint8Array(decrypted), originalBytes);

  // Reject wrong formId (AAD mismatch)
  await assert.rejects(
    () => decryptFileBuffer(first.encryptedBuffer, descriptor, 'form_other_2'),
    /./
  );

  // Reject tampered ciphertext byte
  const tampered = new Uint8Array(first.encryptedBuffer.slice(0));
  tampered[0] ^= 0xff;
  await assert.rejects(
    () => decryptFileBuffer(tampered.buffer, descriptor, formId),
    /./
  );

  // Reject wrong AES key
  await assert.rejects(
    () =>
      decryptFileBuffer(
        first.encryptedBuffer,
        { ...descriptor, aesKeyB64: second.metadata.aesKeyB64 },
        formId
      ),
    /./
  );

  // Safe preview allowlist blocks active content
  assert.equal(isSafePreviewMimeType('image/png'), true);
  assert.equal(isSafePreviewMimeType('image/jpeg; charset=binary'), true);
  assert.equal(isSafePreviewMimeType('application/pdf'), true);
  assert.equal(isSafePreviewMimeType('image/svg+xml'), false);
  assert.equal(isSafePreviewMimeType('text/html'), false);
  assert.equal(isSafePreviewMimeType('application/javascript'), false);

  // Display redaction hides raw file key without mutating descriptor
  const redacted = redactEncryptedFileKeysForDisplay([descriptor]);
  assert.equal(redacted[0].aesKeyB64, '[redacted in view]');
  assert.equal(descriptor.aesKeyB64, first.metadata.aesKeyB64);
});

test('Share meta: extractFormDescription extracts intro text and stops before questions', () => {
  const blocks = [
    createBlock('FORM_TITLE', 'TEXT', { text: 'Event RSVP' }),
    createBlock('HIDDEN_FIELDS', 'HIDDEN_FIELDS', { fields: [] }),
    createBlock('TEXT', 'TEXT', { text: 'Join us on Friday evening.' }),
    createBlock('TITLE', 'QUESTION', { text: 'Your name' }),
    createBlock('TEXT', 'TEXT', { text: 'Should not be picked up as form description.' }),
  ];
  assert.equal(extractFormDescription(blocks), 'Join us on Friday evening.');

  const noDescBlocks = [
    createBlock('FORM_TITLE', 'TEXT', { text: 'Quick Poll' }),
    createBlock('TITLE', 'QUESTION', { text: 'Favorite color?' }),
  ];
  assert.equal(extractFormDescription(noDescBlocks), '');
});

test('Share meta: buildFormShareMeta & injectFormMetaIntoHtml include title, description, trademark, and isiform-logo.png', () => {
  const metaWithDesc = buildFormShareMeta({
    formId: 'abc123',
    title: 'Design "Sprint" & Survey',
    description: 'Share your thoughts in <2> minutes.',
    origin: 'https://isiform.dev',
  });
  assert.equal(metaWithDesc.siteName, 'Made with isiform');
  assert.equal(metaWithDesc.imageUrl, 'https://isiform.dev/isiform-logo.png');
  assert.match(metaWithDesc.description, /Share your thoughts in <2> minutes\..*Made with isiform/);

  const metaNoDesc = buildFormShareMeta({
    formId: 'xyz789',
    title: 'Contact Form',
    description: '',
    origin: 'https://isiform.dev',
  });
  assert.equal(metaNoDesc.description, 'Made with isiform');

  const sampleHtml = `<!doctype html><html><head>
    <title>isiform</title>
    <link rel="canonical" href="https://isiform.dev/" />
    <meta name="description" content="Old" />
    <meta property="og:title" content="Old OG" />
    <meta name="twitter:card" content="summary" />
  </head><body><div id="root"></div></body></html>`;

  const injected = injectFormMetaIntoHtml(sampleHtml, metaWithDesc);
  assert.ok(injected.includes('<title>Design &quot;Sprint&quot; &amp; Survey — Made with isiform</title>'));
  assert.ok(injected.includes('<meta property="og:site_name" content="Made with isiform" />'));
  assert.ok(injected.includes('<meta property="og:image" content="https://isiform.dev/isiform-logo.png" />'));
  assert.ok(injected.includes('<meta name="twitter:card" content="summary_large_image" />'));
  assert.ok(injected.includes('<meta name="twitter:image" content="https://isiform.dev/isiform-logo.png" />'));
  assert.ok(injected.includes('&lt;2&gt;'));
  assert.ok(!injected.includes('Old OG'));
});

test('cloneBlocksForDuplicate creates independent blocks with fresh UUIDs, remapped logic, and updated FORM_TITLE payload.text', () => {
  const triggerGroup = createUuid();
  const followUpGroup = createUuid();
  const original = [
    createBlock('FORM_TITLE', 'TEXT', {
      text: 'Event RSVP',
      richRuns: [{ text: 'Event ', bold: true }, { text: 'RSVP' }],
    }),
    createBlock('TITLE', 'QUESTION', { text: 'Attending?' }),
    createBlock('YES_NO', 'YES_NO', { yesLabel: 'Yes', noLabel: 'No' }, { groupUuid: triggerGroup }),
    createBlock('TITLE', 'QUESTION', { text: 'Dietary notes' }),
    createBlock('INPUT_TEXT', 'INPUT_TEXT', { placeholder: 'Notes' }, { groupUuid: followUpGroup }),
    createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
      logicalOperator: 'AND',
      conditions: [
        { id: createUuid(), kind: 'SINGLE', fieldUuid: triggerGroup, operator: 'IS', valueType: 'LITERAL', value: 'Yes' },
      ],
      actions: [
        { id: createUuid(), type: 'SHOW_BLOCKS', showBlocks: [followUpGroup] },
      ],
    }),
  ];

  const cloned = cloneBlocksForDuplicate(original, 'Event RSVP (Copy)');
  assert.equal(extractFormTitle(cloned), 'Event RSVP (Copy)');
  assert.equal(cloned[0].payload.text, 'Event RSVP (Copy)');
  assert.equal(original[0].payload.text, 'Event RSVP');
  assert.deepEqual(cloned[0].payload.richRuns, [
    { text: 'Event ', bold: true },
    { text: 'RSVP (Copy)' },
  ]);

  const origUuids = new Set(original.flatMap((b) => [b.uuid, b.groupUuid]));
  cloned.forEach((b) => {
    assert.equal(origUuids.has(b.uuid), false);
    assert.equal(origUuids.has(b.groupUuid), false);
  });

  const clonedTriggerGroup = cloned.find((b) => b.type === 'YES_NO').groupUuid;
  const clonedFollowUpGroup = cloned.find((b) => b.type === 'INPUT_TEXT').groupUuid;
  assert.equal(deriveRuntimeState(cloned, { [clonedTriggerGroup]: 'No' }).unitVisibility.get(clonedFollowUpGroup), false);
  assert.equal(deriveRuntimeState(cloned, { [clonedTriggerGroup]: 'Yes' }).unitVisibility.get(clonedFollowUpGroup), true);
});

test('Embed sharing: standard vs transparent background URL, iframe snippet, and query param detection', () => {
  assert.equal(isTransparentEmbedParams(''), false);
  assert.equal(isTransparentEmbedParams('?transparent=0'), false);
  assert.equal(isTransparentEmbedParams({ transparent: 'false' }), false);
  assert.equal(isTransparentEmbedParams('?transparent=1'), true);
  assert.equal(isTransparentEmbedParams('transparent=true&utm_source=web'), true);
  assert.equal(isTransparentEmbedParams(new URLSearchParams('bg=transparent')), true);
  assert.equal(isTransparentEmbedParams({ transparent: '1' }), true);
  assert.equal(isTransparentEmbedParams({ bg: 'transparent' }), true);

  assert.equal(
    buildFormEmbedUrl('https://isiform.dev/r/abc123', { transparent: false }),
    'https://isiform.dev/r/abc123'
  );
  assert.equal(
    buildFormEmbedUrl('https://isiform.dev/r/abc123', { transparent: true }),
    'https://isiform.dev/r/abc123?transparent=1'
  );
  assert.equal(
    buildFormEmbedUrl('https://isiform.dev/r/abc123?prefill_q1=Hi', { transparent: true }),
    'https://isiform.dev/r/abc123?prefill_q1=Hi&transparent=1'
  );

  const standardSnippet = buildFormEmbedSnippet({
    shareUrl: 'https://isiform.dev/r/abc123',
    title: 'Feedback "2026" & RSVP',
    transparent: false,
  });
  assert.equal(
    standardSnippet,
    '<iframe src="https://isiform.dev/r/abc123" width="100%" height="640" frameborder="0" title="Feedback &quot;2026&quot; &amp; RSVP"></iframe>'
  );

  const transparentSnippet = buildFormEmbedSnippet({
    shareUrl: 'https://isiform.dev/r/abc123',
    title: 'Feedback "2026" & RSVP',
    transparent: true,
  });
  assert.equal(
    transparentSnippet,
    '<iframe src="https://isiform.dev/r/abc123?transparent=1" width="100%" height="640" frameborder="0" allowtransparency="true" style="background: transparent;" title="Feedback &quot;2026&quot; &amp; RSVP"></iframe>'
  );
});

test('Block alignment: helpers, normalization, duplication, and runtime preservation', () => {
  assert.equal(normalizeBlockAlign('center'), 'center');
  assert.equal(normalizeBlockAlign('left'), 'left');
  assert.equal(normalizeBlockAlign('right'), 'left');
  assert.equal(normalizeBlockAlign(undefined), 'left');

  // All 7 layout text blocks + IMAGE + EMBED_VIDEO are alignable
  for (const type of ['FORM_TITLE', 'HEADING_1', 'HEADING_2', 'HEADING_3', 'TEXT', 'LABEL', 'TITLE', 'IMAGE', 'EMBED_VIDEO']) {
    assert.equal(
      isAlignableBlock({ type, groupType: 'TEXT' }),
      true,
      `Expected ${type} (TEXT group) to be alignable`
    );
  }

  // Question prompts and non-supported blocks are NOT alignable
  assert.equal(isAlignableBlock({ type: 'TITLE', groupType: 'QUESTION' }), false);
  assert.equal(isAlignableBlock({ type: 'INPUT_TEXT', groupType: 'INPUT_TEXT' }), false);
  assert.equal(isAlignableBlock({ type: 'EMBED_AUDIO', groupType: 'TEXT' }), false);
  assert.equal(isAlignableBlock({ type: 'EMBED', groupType: 'TEXT' }), false);
  assert.equal(isAlignableBlock({ type: 'DIVIDER', groupType: 'TEXT' }), false);
  assert.equal(isAlignableBlock(null), false);

  const normalized = normalizeBlockStream([
    createBlock('FORM_TITLE', 'TEXT', { text: 'Welcome', align: 'center' }),
    createBlock('TEXT', 'TEXT', { text: 'Left body', align: 'left' }),
    createBlock('HEADING_1', 'TEXT', { text: 'Invalid align', align: 'right' }),
    createBlock('IMAGE', 'TEXT', { url: '/images/test.jpg', align: 'center' }),
    createBlock('EMBED_VIDEO', 'TEXT', { url: 'https://youtu.be/abc123', align: 'center' }),
    createBlock('TITLE', 'QUESTION', { text: 'Your name', align: 'center' }),
    createBlock('INPUT_TEXT', 'INPUT_TEXT', { placeholder: 'Ada', align: 'center' }),
    createBlock('EMBED_AUDIO', 'TEXT', { url: 'https://example.com/a.mp3', align: 'center' }),
    createBlock('EMBED', 'TEXT', { url: 'https://example.com', align: 'center' }),
    createBlock('DIVIDER', 'TEXT', { align: 'center' }),
    createBlock('PAGE_BREAK', 'PAGE_BREAK', { isThankYouPage: true, button: { label: 'Done' } }),
    createBlock('HEADING_2', 'TEXT', { text: 'Thanks!', align: 'center' }),
  ]);

  assert.equal(normalized[0].payload.align, 'center');
  assert.equal('align' in normalized[1].payload, false);
  assert.equal('align' in normalized[2].payload, false);
  assert.equal(normalized[3].payload.align, 'center');
  assert.equal(normalized[4].payload.align, 'center');
  assert.equal('align' in normalized[5].payload, false);
  assert.equal('align' in normalized[6].payload, false);
  assert.equal('align' in normalized[7].payload, false);
  assert.equal('align' in normalized[8].payload, false);
  assert.equal('align' in normalized[9].payload, false);
  assert.equal(normalized[11].payload.align, 'center');

  const duplicated = cloneBlocksForDuplicate(normalized, 'Welcome Copy');
  assert.equal(duplicated[0].payload.align, 'center');
  assert.equal(duplicated[3].payload.align, 'center');
  assert.equal(duplicated[4].payload.align, 'center');
  assert.equal(duplicated[11].payload.align, 'center');

  const runtime = deriveRuntimeState(normalized, {});
  const pageUnits = runtime.respondentPages[0].units;
  assert.equal(pageUnits.find((u) => u.widgetType === 'FORM_TITLE')?.blocks[0]?.payload?.align, 'center');
  assert.equal(pageUnits.find((u) => u.widgetType === 'IMAGE')?.blocks[0]?.payload?.align, 'center');
  assert.equal(pageUnits.find((u) => u.widgetType === 'EMBED_VIDEO')?.blocks[0]?.payload?.align, 'center');
  const tyUnits = runtime.thankYouPages[0].units;
  assert.equal(tyUnits.find((u) => u.widgetType === 'HEADING_2')?.blocks[0]?.payload?.align, 'center');
});

test('Live petition counter: defaults, normalization, infinity mode, and target progress math', () => {
  assert.equal(DEFAULT_FORM_SETTINGS.petitionModeEnabled, false);
  assert.equal(DEFAULT_FORM_SETTINGS.petitionGoal, 0);
  assert.equal(DEFAULT_FORM_SETTINGS.petitionLabel, 'signatures');

  const defaultCfg = normalizePetitionSettings(DEFAULT_FORM_SETTINGS);
  assert.deepEqual(defaultCfg, {
    enabled: false,
    goal: 0,
    isInfinity: true,
    label: 'signatures',
  });

  // Invalid / negative / oversized inputs sanitize cleanly
  const clampedCfg = normalizePetitionSettings({
    petitionModeEnabled: true,
    petitionGoal: PETITION_MAX_GOAL + 99999,
    petitionLabel: '   community   supporters   with   a   very   long   name  ',
  });
  assert.equal(clampedCfg.enabled, true);
  assert.equal(clampedCfg.goal, PETITION_MAX_GOAL);
  assert.equal(clampedCfg.isInfinity, false);
  assert.equal(clampedCfg.label.length, 32);

  const negCfg = normalizePetitionSettings({
    petitionModeEnabled: true,
    petitionGoal: -50,
    petitionLabel: '   ',
  });
  assert.equal(negCfg.goal, 0);
  assert.equal(negCfg.isInfinity, true);
  assert.equal(negCfg.label, 'signatures');

  // Infinity mode progress
  const infZero = computePetitionProgress(0, { petitionModeEnabled: true, petitionGoal: 0 });
  assert.equal(infZero.isInfinity, true);
  assert.equal(infZero.count, 0);
  assert.equal(infZero.percent, null);
  assert.equal(infZero.fillPercent, 100);
  assert.equal(infZero.goalReached, false);

  const infActive = computePetitionProgress(128, {
    petitionModeEnabled: true,
    petitionGoal: 0,
    petitionLabel: 'pledges',
  });
  assert.equal(infActive.isInfinity, true);
  assert.equal(infActive.count, 128);
  assert.equal(infActive.label, 'pledges');
  assert.equal(infActive.fillPercent, 100);

  // Finite goal progress: zero, tiny positive sliver, mid-progress, exact goal, over-goal
  const zeroGoal = computePetitionProgress(0, { petitionModeEnabled: true, petitionGoal: 500 });
  assert.equal(zeroGoal.percent, 0);
  assert.equal(zeroGoal.fillPercent, 0);
  assert.equal(zeroGoal.remaining, 500);
  assert.equal(zeroGoal.goalReached, false);

  const tinySliver = computePetitionProgress(1, { petitionModeEnabled: true, petitionGoal: 1000 });
  assert.equal(tinySliver.percent, 0.1);
  assert.equal(tinySliver.fillPercent, 3); // Minimum visible prismatic sliver
  assert.equal(tinySliver.remaining, 999);

  const mid = computePetitionProgress(42, { petitionModeEnabled: true, petitionGoal: 100 });
  assert.equal(mid.percent, 42);
  assert.equal(mid.fillPercent, 42);
  assert.equal(mid.remaining, 58);
  assert.equal(mid.goalReached, false);

  const exact = computePetitionProgress(100, { petitionModeEnabled: true, petitionGoal: 100 });
  assert.equal(exact.percent, 100);
  assert.equal(exact.fillPercent, 100);
  assert.equal(exact.remaining, 0);
  assert.equal(exact.goalReached, true);
  assert.equal(exact.overGoalBy, 0);

  const over = computePetitionProgress(125, { petitionModeEnabled: true, petitionGoal: 100 });
  assert.equal(over.percent, 100);
  assert.equal(over.fillPercent, 100);
  assert.equal(over.remaining, 0);
  assert.equal(over.goalReached, true);
  assert.equal(over.overGoalBy, 25);
});

test('VO-09: E2EE_V3 binds formId and recipient key thumbprint in HKDF & AES-GCM AAD', async () => {
  const { generateFormKeypair, encryptSubmissionPayload, decryptSubmissionPayload } = await import(
    '../src/utils/e2ee.js'
  );
  const { publicKey, secretKey } = await generateFormKeypair();
  const payload = { responses: [{ questionId: 'q1', answer: 'Form-bound secret' }] };
  const envelope = await encryptSubmissionPayload(publicKey, payload, { formId: 'form_alpha' });

  assert.equal(envelope.version, 'E2EE_V3');
  assert.equal(envelope.formId, 'form_alpha');
  assert.ok(envelope.keyThumbprint && envelope.keyThumbprint.length >= 16);

  const decrypted = await decryptSubmissionPayload(secretKey, envelope, { expectedFormId: 'form_alpha' });
  assert.deepEqual(decrypted, payload);

  // Reject cross-form replay when expectedFormId mismatches
  await assert.rejects(
    () => decryptSubmissionPayload(secretKey, envelope, { expectedFormId: 'form_beta' }),
    /./
  );

  // Reject tampered formId inside envelope
  await assert.rejects(
    () => decryptSubmissionPayload(secretKey, { ...envelope, formId: 'form_beta' }, { expectedFormId: 'form_beta' }),
    /./
  );
});

test('VO-10: injectFormMetaIntoHtml does not expand $ replacement tokens in titles or descriptions', () => {
  const html = '<!doctype html><html><head><title>Default</title></head><body>OK</body></html>';
  const meta = buildFormShareMeta({
    formId: 'meta123',
    title: "Promo $' $` $& $1 Deal",
    description: "Save $$ and $' today",
    origin: 'https://isiform.dev',
  });
  const injected = injectFormMetaIntoHtml(html, meta);
  assert.equal(injected.includes('</body></html>OK'), false);
  assert.ok(injected.includes('Promo $&#39; $` $&amp; $1 Deal'));
  assert.ok(injected.includes('</head><body>OK</body></html>'));
});

test('VO-11: evaluateFieldValidity enforces ReDoS length caps and structured widget bounds', () => {
  const emailUnit = { widgetType: 'INPUT_EMAIL', isRequired: true, blocks: [{ payload: {} }] };
  const hugeBadEmail = `${'a'.repeat(300)}@example.com`;
  assert.equal(evaluateFieldValidity(emailUnit, hugeBadEmail).valid, false);
  assert.equal(evaluateFieldValidity(emailUnit, 'alice@example.com').valid, true);

  const scaleUnit = { widgetType: 'LINEAR_SCALE', isRequired: true, blocks: [{ payload: { min: 1, max: 5 } }] };
  assert.equal(evaluateFieldValidity(scaleUnit, 6).valid, false);
  assert.equal(evaluateFieldValidity(scaleUnit, 3).valid, true);

  const ratingUnit = { widgetType: 'RATING', isRequired: true, blocks: [{ payload: { maxStars: 5 } }] };
  assert.equal(evaluateFieldValidity(ratingUnit, 0).valid, false);
  assert.equal(evaluateFieldValidity(ratingUnit, 5).valid, true);

  const choiceUnit = {
    widgetType: 'MULTIPLE_CHOICE_OPTION',
    isRequired: true,
    blocks: [
      { type: 'MULTIPLE_CHOICE_OPTION', payload: { text: 'Option A' } },
      { type: 'MULTIPLE_CHOICE_OPTION', payload: { text: 'Option B' } },
    ],
  };
  assert.equal(evaluateFieldValidity(choiceUnit, 'Injected C').valid, false);
  assert.equal(evaluateFieldValidity(choiceUnit, 'Option A').valid, true);

  const fileUnit = { widgetType: 'FILE_UPLOAD', isRequired: true, blocks: [{ payload: {} }] };
  assert.equal(evaluateFieldValidity(fileUnit, { key: '../etc/passwd' }).valid, false);
  assert.equal(
    evaluateFieldValidity(fileUnit, {
      key: 'uploads/form1/11111111-1111-4111-8111-111111111111/file.pdf',
      name: 'file.pdf',
      size: 1024,
    }).valid,
    true
  );
});

test('VO-12: parseEmbedMedia blocks self-framing, internal hosts, non-HTTPS embeds, and non-allowlisted video iframes', () => {
  assert.equal(parseEmbedMedia('https://isiform.dev/oauth/authorize', 'EMBED'), null);
  assert.equal(parseEmbedMedia('https://localhost:3000/secret', 'EMBED'), null);
  assert.equal(parseEmbedMedia('http://example.com/widget', 'EMBED'), null);
  assert.equal(parseEmbedMedia('//evil.example/img.png', 'IMAGE'), null);
  assert.equal(parseEmbedMedia('https://evil.example/not-a-video', 'EMBED_VIDEO'), null);

  const yt = parseEmbedMedia('https://youtu.be/dQw4w9WgXcQ', 'EMBED_VIDEO');
  assert.equal(yt?.kind, 'iframe');
  assert.equal(yt?.src, 'https://www.youtube.com/embed/dQw4w9WgXcQ');

  const safeEmbed = parseEmbedMedia('https://example.org/chart', 'EMBED');
  assert.equal(safeEmbed?.kind, 'iframe');
  assert.equal(safeEmbed?.src, 'https://example.org/chart');
});

test('Live petition count reconciliation: reflects deleted responses and heals prior drift safely', () => {
  // Live count takes precedence when available (including 0 after all responses deleted)
  assert.equal(resolveEffectiveSubmissionCount({ storedCount: 5, actualCount: 3 }), 3);
  assert.equal(resolveEffectiveSubmissionCount({ storedCount: 5, actualCount: 0 }), 0);
  // Falls back cleanly to stored count when live aggregation is unavailable or invalid
  assert.equal(resolveEffectiveSubmissionCount({ storedCount: 7, actualCount: null }), 7);
  assert.equal(resolveEffectiveSubmissionCount({ storedCount: 7, actualCount: undefined }), 7);
  assert.equal(resolveEffectiveSubmissionCount({ storedCount: -4, actualCount: null }), 0);

  // Normal delete decrements by 1 and clamps at 0
  assert.equal(
    computeSubmissionCountAfterDelete({ storedCount: 5, preTxStoredCount: 5, actualCountBeforeDelete: 5 }),
    4
  );
  assert.equal(
    computeSubmissionCountAfterDelete({ storedCount: 1, preTxStoredCount: 1, actualCountBeforeDelete: 1 }),
    0
  );
  assert.equal(
    computeSubmissionCountAfterDelete({ storedCount: 0, preTxStoredCount: 0, actualCountBeforeDelete: 0 }),
    0
  );

  // Historical drift (previously deleted responses left storedCount > actualCount) heals cleanly on delete
  assert.equal(
    computeSubmissionCountAfterDelete({ storedCount: 10, preTxStoredCount: 10, actualCountBeforeDelete: 7 }),
    6
  );

  // Concurrent new submission before transaction commits: preTxStoredCount !== storedCount -> only decrement by 1
  assert.equal(
    computeSubmissionCountAfterDelete({ storedCount: 6, preTxStoredCount: 5, actualCountBeforeDelete: 6 }),
    5
  );

  // Concurrent new submission created doc before form counter increment: actualCount > storedCount -> only decrement by 1
  assert.equal(
    computeSubmissionCountAfterDelete({ storedCount: 5, preTxStoredCount: 5, actualCountBeforeDelete: 6 }),
    4
  );

  // Fallback when aggregation count is unavailable
  assert.equal(
    computeSubmissionCountAfterDelete({ storedCount: 4, preTxStoredCount: 4, actualCountBeforeDelete: null }),
    3
  );
});






