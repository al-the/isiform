import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeHyperlinkUrl,
  normalizeRichRuns,
  toggleRunFormat,
  applyHyperlinkToRange,
  getFormattingAtRange,
  spliceRunsForReplacement,
  resolveRichRunsWithMentions,
} from './richText.js';
import { resolveTextWithMentions } from './engine.js';

test('sanitizeHyperlinkUrl permits safe links and blocks unsafe schemes', () => {
  assert.equal(sanitizeHyperlinkUrl('https://isiform.dev/docs'), 'https://isiform.dev/docs');
  assert.equal(sanitizeHyperlinkUrl('http://example.com'), 'http://example.com/');
  assert.equal(sanitizeHyperlinkUrl('isiform.malim.my/services'), 'https://isiform.malim.my/services');
  assert.equal(sanitizeHyperlinkUrl('mailto:hello@isiform.dev'), 'mailto:hello@isiform.dev');
  assert.equal(sanitizeHyperlinkUrl('/services'), '/services');

  assert.equal(sanitizeHyperlinkUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeHyperlinkUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeHyperlinkUrl('vbscript:msgbox(1)'), null);
  assert.equal(sanitizeHyperlinkUrl('//evil.example/path'), null);
  assert.equal(sanitizeHyperlinkUrl('https://example.com/bad path'), null);
  assert.equal(sanitizeHyperlinkUrl('   '), '');
});

test('toggleRunFormat splits, toggles, and merges adjacent rich runs cleanly', () => {
  const base = 'Hello world today';

  // Bold "world"
  const b1 = toggleRunFormat(base, null, 6, 11, 'bold');
  assert.deepEqual(b1.richRuns, [
    { text: 'Hello ' },
    { text: 'world', bold: true },
    { text: ' today' },
  ]);

  // Italic overlapping "lo wor"
  const b2 = toggleRunFormat(base, b1.richRuns, 3, 9, 'italic');
  assert.deepEqual(b2.richRuns, [
    { text: 'Hel' },
    { text: 'lo ', italic: true },
    { text: 'wor', bold: true, italic: true },
    { text: 'ld', bold: true },
    { text: ' today' },
  ]);

  // Underline "world"
  const b3 = toggleRunFormat(base, b2.richRuns, 6, 11, 'underline');
  assert.deepEqual(getFormattingAtRange(base, b3.richRuns, 6, 11), {
    bold: true,
    italic: false,
    underline: true,
    href: '',
  });

  // Toggle bold off across "world"
  const b4 = toggleRunFormat(base, b3.richRuns, 6, 11, 'bold');
  assert.deepEqual(b4.richRuns, [
    { text: 'Hel' },
    { text: 'lo ', italic: true },
    { text: 'wor', italic: true, underline: true },
    { text: 'ld', underline: true },
    { text: ' today' },
  ]);

  // Toggling bold on entire range then off removes richRuns entirely
  const onlyBold = toggleRunFormat('Hi', null, 0, 2, 'bold');
  const cleared = toggleRunFormat('Hi', onlyBold.richRuns, 0, 2, 'bold');
  assert.equal(cleared.richRuns, null);
});

test('applyHyperlinkToRange applies, updates, removes, and validates URLs', () => {
  const base = 'Read our guide now';
  const linked = applyHyperlinkToRange(base, null, 9, 14, 'isiform.dev/guide');
  assert.equal(linked.error, '');
  assert.deepEqual(linked.richRuns, [
    { text: 'Read our ' },
    { text: 'guide', href: 'https://isiform.dev/guide' },
    { text: ' now' },
  ]);

  // Editing existing link while caret sits collapsed inside the link
  const edited = applyHyperlinkToRange(base, linked.richRuns, 11, 11, 'https://example.org/docs');
  assert.equal(edited.error, '');
  assert.deepEqual(edited.richRuns, [
    { text: 'Read our ' },
    { text: 'guide', href: 'https://example.org/docs' },
    { text: ' now' },
  ]);

  // Rejecting invalid protocol leaves runs intact and returns error
  const invalid = applyHyperlinkToRange(base, edited.richRuns, 9, 14, 'javascript:void(0)');
  assert.ok(invalid.error.length > 0);
  assert.deepEqual(invalid.richRuns, edited.richRuns);

  // Removing link with empty string drops href cleanly
  const unlinked = applyHyperlinkToRange(base, edited.richRuns, 11, 11, '');
  assert.equal(unlinked.error, '');
  assert.equal(unlinked.richRuns, null);
});

test('spliceRunsForReplacement preserves surrounding marks when inserting or pasting text', () => {
  const initialRuns = normalizeRichRuns('Hello world', [
    { text: 'Hello ' },
    { text: 'world', bold: true },
  ]);

  const inserted = spliceRunsForReplacement('Hello world', initialRuns, 11, 11, '\nNext line', {
    italic: true,
  });
  assert.equal(inserted.text, 'Hello world\nNext line');
  assert.deepEqual(inserted.richRuns, [
    { text: 'Hello ' },
    { text: 'world', bold: true },
    { text: '\nNext line', italic: true },
  ]);
});

test('resolveRichRunsWithMentions preserves inline formatting around piped @mentions', () => {
  const plain = 'Hi @name, read terms';
  const runs = normalizeRichRuns(plain, [
    { text: 'Hi ' },
    { text: '@name', bold: true },
    { text: ', read ' },
    { text: 'terms', underline: true, href: 'https://isiform.dev/terms' },
  ]);

  const resolved = resolveRichRunsWithMentions(
    plain,
    runs,
    [{ uuid: 'u_name', label: 'name' }],
    resolveTextWithMentions,
    (uuid) => (uuid === 'u_name' ? 'Amina' : ''),
    {}
  );

  assert.deepEqual(resolved, [
    { text: 'Hi ' },
    { text: 'Amina', bold: true },
    { text: ', read ' },
    { text: 'terms', underline: true, href: 'https://isiform.dev/terms' },
  ]);
});
