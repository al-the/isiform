import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveBlockType,
  getAiCatalog,
  compileSimpleFormSpec,
  validateAndNormalizeAiFormInput,
  summarizeFormForAi,
  buildOpenApiSpec,
  buildAiPluginManifest,
  MCP_TOOLS,
  MCP_PROMPTS,
} from './ai-plugin.js';
import { validateBlockStream, BLOCK_TYPES } from './engine.js';

test('AI-01: Catalog exposes all 41 block types, operators, and example payload', () => {
  const catalog = getAiCatalog();
  assert.equal(catalog.service, 'isiform');
  assert.equal(catalog.totalBlockTypes, BLOCK_TYPES.length);
  assert.ok(catalog.conditionalOperators.length >= 21);
  assert.ok(catalog.logicActions.includes('SHOW_BLOCKS'));
  assert.ok(Array.isArray(catalog.exampleCreateFormPayload.fields));
  assert.ok(catalog.exampleCreateFormPayload.fields.length > 0);
});

test('AI-02: Friendly DSL aliases resolve to canonical isiform block types', () => {
  assert.equal(resolveBlockType('text'), 'INPUT_TEXT');
  assert.equal(resolveBlockType('short_text'), 'INPUT_TEXT');
  assert.equal(resolveBlockType('email'), 'INPUT_EMAIL');
  assert.equal(resolveBlockType('select'), 'DROPDOWN_OPTION');
  assert.equal(resolveBlockType('radio'), 'MULTIPLE_CHOICE_OPTION');
  assert.equal(resolveBlockType('checkboxes'), 'CHECKBOX');
  assert.equal(resolveBlockType('nps'), 'LINEAR_SCALE');
  assert.equal(resolveBlockType('yes_no'), 'YES_NO');
  assert.equal(resolveBlockType('repeatable_table'), 'REPEATABLE_TABLE');
  assert.equal(resolveBlockType('INPUT_DATE'), 'INPUT_DATE');
  assert.equal(resolveBlockType('nonexistent_widget'), '');
});

test('AI-03: compileSimpleFormSpec builds a valid normalized 1D block stream', () => {
  const compiled = compileSimpleFormSpec({
    title: 'Workshop RSVP',
    description: 'Reserve your seat.',
    fields: [
      { type: 'heading', level: 2, text: 'Attendee Info' },
      { type: 'text', label: 'Full Name', required: true, placeholder: 'Jane Doe' },
      { type: 'email', label: 'Email', required: true },
      { type: 'select', label: 'Track', options: ['Design', 'Engineering', 'Product'], required: true },
      { type: 'yes_no', label: 'Need vegetarian meal?' },
      { type: 'matrix', label: 'Topic Interest', rows: ['MCP', 'UI'], columns: ['Low', 'High'] },
      { type: 'repeatable_table', label: 'Team Members', columns: ['Name', 'Role'] },
      { type: 'thank_you_page', label: 'See you there!', description: 'Confirmation sent.' },
    ],
  });

  assert.equal(compiled.title, 'Workshop RSVP');
  const check = validateBlockStream(compiled.blocks);
  assert.equal(check.valid, true, check.error);

  const types = compiled.blocks.map((b) => b.type);
  assert.equal(types[0], 'FORM_TITLE');
  assert.ok(types.includes('INPUT_TEXT'));
  assert.ok(types.includes('INPUT_EMAIL'));
  assert.ok(types.includes('DROPDOWN_OPTION'));
  assert.ok(types.includes('YES_NO'));
  assert.ok(types.includes('MATRIX'));
  assert.ok(types.includes('REPEATABLE_TABLE'));
  assert.ok(types.includes('PAGE_BREAK'));

  // Reconciled questions should contain short IDs
  assert.ok(compiled.questions.length >= 6);
  for (const q of compiled.questions) {
    assert.ok(q.id && q.id.length >= 4);
  }
});

test('AI-04: validateAndNormalizeAiFormInput rejects invalid specs cleanly', () => {
  assert.throws(() => validateAndNormalizeAiFormInput({}), /Provide either/);
  assert.throws(
    () =>
      validateAndNormalizeAiFormInput({
        title: 'Bad Form',
        fields: [{ type: 'unknown_super_widget', label: 'Nope' }],
      }),
    /Unsupported field type/
  );
});

test('AI-05: OpenAPI 3.1 spec, AI manifest, and MCP definitions are well-formed', () => {
  const baseUrl = 'https://isiform.dev';
  const openApi = buildOpenApiSpec({ baseUrl });
  assert.equal(openApi.openapi, '3.1.0');
  assert.equal(openApi.servers[0].url, baseUrl);
  assert.ok(openApi.paths['/api/ai/catalog']);
  assert.ok(openApi.paths['/api/ai/v1/forms']);
  assert.ok(openApi.paths['/api/ai/v1/forms/{formId}']);
  assert.ok(openApi.paths['/api/ai/v1/forms/{formId}/publish']);
  assert.ok(openApi.paths['/api/ai/v1/forms/{formId}/submissions']);

  const manifest = buildAiPluginManifest({ baseUrl });
  assert.equal(manifest.api.url, `${baseUrl}/api/ai/openapi.json`);
  assert.equal(manifest.mcp.url, `${baseUrl}/api/ai/mcp`);

  assert.ok(MCP_TOOLS.length >= 8);
  assert.ok(MCP_TOOLS.some((t) => t.name === 'isiform_create_form'));
  assert.ok(MCP_TOOLS.some((t) => t.name === 'isiform_publish_form'));
  assert.ok(MCP_PROMPTS.some((p) => p.name === 'design_form'));
});

test('AI-06: summarizeFormForAi produces compact summary without raw blocks by default', () => {
  const compiled = compileSimpleFormSpec({
    title: 'Quick Poll',
    fields: [{ type: 'rating', label: 'How was it?', max: 5, required: true }],
  });
  const doc = {
    id: 'poll01',
    title: compiled.title,
    status: 'PUBLISHED',
    hasDraftBlocks: false,
    isClosed: false,
    draftBlocksJson: JSON.stringify(compiled.blocks),
    publishedBlocksJson: JSON.stringify(compiled.blocks),
    questionsJson: JSON.stringify(compiled.questions),
    settingsJson: JSON.stringify({ e2eeEnabled: true }),
    submissionCount: 42,
    createdAt: '2026-12-23T00:00:00.000Z',
    updatedAt: '2026-12-23T00:00:00.000Z',
    publishedAt: '2026-12-23T00:00:00.000Z',
  };

  const compact = summarizeFormForAi(doc, { origin: 'https://isiform.dev' });
  assert.equal(compact.id, 'poll01');
  assert.equal(compact.e2eeEnabled, true);
  assert.equal(compact.urls.liveForm, 'https://isiform.dev/r/poll01');
  assert.equal(compact.blocks, undefined);

  const full = summarizeFormForAi(doc, { origin: 'https://isiform.dev', includeBlocks: true });
  assert.ok(Array.isArray(full.blocks));
  assert.equal(full.blocks.length, compiled.blocks.length);
});
