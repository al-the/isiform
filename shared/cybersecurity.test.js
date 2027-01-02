import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  REPORT_SLUG_RE,
  parseCybersecurityReport,
  resolveReportBySlug,
  sortCybersecurityReports,
  sanitizeReportHref,
  parseInlineTokens,
} from './cybersecurity.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

test('canonical docs/cybersecurity/2027-01-02.md parses cleanly with valid metrics and blocks', () => {
  const reportPath = path.join(repoRoot, 'docs', 'cybersecurity', '2027-01-02.md');
  const raw = fs.readFileSync(reportPath, 'utf8');
  const report = parseCybersecurityReport('2027-01-02', raw);

  assert.equal(report.slug, '2027-01-02');
  assert.equal(report.date, '2027-01-02');
  assert.equal(report.period, 'January 2027');
  assert.equal(report.statusTone, 'green');
  assert.equal(report.metrics.prodCves, 0);
  assert.equal(report.metrics.devCves, 0);
  assert.equal(report.metrics.incidents, 0);
  assert.equal(report.metrics.openCritical, 0);
  assert.equal(report.metrics.openHigh, 0);
  assert.equal(report.metrics.openMedium, 0);
  assert.equal(report.metrics.openLow, 0);
  assert.ok(report.blocks.some((b) => b.type === 'table'));
  assert.ok(report.blocks.some((b) => b.type === 'heading' && b.level === 2));
  assert.equal(/action required|action queued/i.test(raw), false);
});

test('resolveReportBySlug matches exact date and YYYY-MM month prefix', () => {
  const r1 = parseCybersecurityReport('2027-01-02', '---\ndate: 2027-01-02\ntitle: Jan\n---\n# Jan');
  const r2 = parseCybersecurityReport('2027-02-01', '---\ndate: 2027-02-01\ntitle: Feb\n---\n# Feb');
  const sorted = sortCybersecurityReports([r1, r2]);

  assert.equal(sorted[0].slug, '2027-02-01');
  assert.equal(resolveReportBySlug(sorted, '2027-01-02')?.slug, '2027-01-02');
  assert.equal(resolveReportBySlug(sorted, '2027-01')?.slug, '2027-01-02');
  assert.equal(resolveReportBySlug(sorted, '2099-01-01'), null);
  assert.equal(REPORT_SLUG_RE.test('2027-01-02'), true);
  assert.equal(REPORT_SLUG_RE.test('README'), false);
});

test('sanitizeReportHref and parseInlineTokens block unsafe schemes', () => {
  assert.equal(sanitizeReportHref('https://isiform.dev/security'), 'https://isiform.dev/security');
  assert.equal(sanitizeReportHref('/cybersecurity/2027-01-02'), '/cybersecurity/2027-01-02');
  assert.equal(sanitizeReportHref('javascript:alert(1)'), null);
  assert.equal(sanitizeReportHref('data:text/html,<script>'), null);
  assert.equal(sanitizeReportHref('//evil.example'), null);

  const tokens = parseInlineTokens('Click [bad](javascript:alert(1)) or [good](https://isiform.dev)');
  assert.equal(tokens.some((t) => t.type === 'link' && t.href.startsWith('javascript:')), false);
  assert.equal(tokens.some((t) => t.type === 'link' && t.href === 'https://isiform.dev/'), true);
});
