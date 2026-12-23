import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TALLY_CANONICAL_BLOCK_TYPES,
  FORMSG_EXTENSION_BLOCK_TYPES,
  BLOCK_TYPES,
  createBlock,
  createUuid,
  validateBlockStream,
  deriveRuntimeState,
  transitionFieldValidationState,
  buildAndVerifySubmission,
  reconcileQuestions,
} from './engine.js';
import { createStarterShowcaseTemplate } from './templates.js';

test('VO-01: Canonical 39 Tally block types + FormSG extension blocks and duplicate UUID rejection', () => {
  assert.equal(TALLY_CANONICAL_BLOCK_TYPES.length, 39);
  assert.equal(FORMSG_EXTENSION_BLOCK_TYPES.length, 2);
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

test('VO-04 & FormSG Extensions: YES_NO branching, REPEATABLE_TABLE submission, and hidden INPUT_FIELD omission', () => {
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
    queryParams: { utm_source: 'formsg_ref' },
  });

  assert.equal(submission.valid, true);
  const submittedFieldUuids = new Set(submission.responses.map((r) => r.fieldUuid));
  assert.equal(submittedFieldUuids.has(companyGroup), false);
  assert.equal(submittedFieldUuids.has(yesNoGroup), true);
  assert.equal(submittedFieldUuids.has(tableGroup), true);
});
