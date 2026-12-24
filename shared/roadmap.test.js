import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseRoadmapMarkdown,
  validateRoadmapMarkdown,
  buildRoadmapXml,
  parseContributors,
  parseReferences,
} from './roadmap.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('canonical ROADMAP.md passes schema validation and matches public/roadmap.xml', () => {
  const mdPath = path.join(rootDir, 'ROADMAP.md');
  const xmlPath = path.join(rootDir, 'public', 'roadmap.xml');

  assert.ok(fs.existsSync(mdPath), 'ROADMAP.md must exist at repository root');
  assert.ok(fs.existsSync(xmlPath), 'public/roadmap.xml must exist');

  const md = fs.readFileSync(mdPath, 'utf8');
  const result = validateRoadmapMarkdown(md);
  assert.equal(
    result.valid,
    true,
    `ROADMAP.md failed validation: ${result.errors.join('; ')}`
  );

  assert.ok(result.parsed.timeline.length >= 8, 'Expected curated contribution timeline');
  assert.ok(result.parsed.planned.length >= 4, 'Expected planned roadmap milestones');
  assert.ok(result.parsed.contributors.length >= 1, 'Expected attributed contributors');

  const expectedXml = buildRoadmapXml(result.parsed);
  const actualXml = fs.readFileSync(xmlPath, 'utf8');
  assert.equal(
    actualXml,
    expectedXml,
    'public/roadmap.xml must stay strictly synchronized with ROADMAP.md (run npm run sync:roadmap)'
  );
});

test('validateRoadmapMarkdown rejects missing contributors, invalid types, or out-of-order dates', () => {
  const invalidMd = `# Test Roadmap

## Planned Roadmap

| Status | Area | Milestone | Details | Champion / Contributor | Ref |
| --- | --- | --- | --- | --- | --- |
| UnknownStatus | Core | Bad item | Some details about milestone | @alice | #1 |

## Contribution Timeline

| Date | Type | Feature or Issue Solved | Contributor | Ref |
| --- | --- | --- | --- | --- |
| 2026-12-20 | Feature | **Older entry first** — Put older date above newer date. | @alice | abc1234 |
| 2026-12-24 | InvalidType | **Newer entry below** — Missing valid type and contributor. |  |  |
`;

  const res = validateRoadmapMarkdown(invalidMd);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes('Invalid Planned Roadmap status')));
  assert.ok(res.errors.some((e) => e.includes('ordered newest-first')));
  assert.ok(res.errors.some((e) => e.includes('Invalid Type')));
  assert.ok(res.errors.some((e) => e.includes('must attribute at least one contributor')));
  assert.ok(res.errors.some((e) => e.includes('must include a commit SHA')));
});

test('parseContributors and parseReferences normalize GitHub handles, bots, issues, PRs, and SHAs', () => {
  const contributors = parseContributors('@al-the, @antigravity, Community Wanted');
  assert.equal(contributors.length, 3);
  assert.equal(contributors[0].handle, 'al-the');
  assert.equal(contributors[0].url, 'https://github.com/al-the');
  assert.equal(contributors[0].isBot, false);
  assert.equal(contributors[1].handle, 'antigravity');
  assert.equal(contributors[1].isBot, true);
  assert.equal(contributors[2].isCommunity, true);

  const refs = parseReferences('935fc38, #42, PR #99, main');
  assert.equal(refs.length, 4);
  assert.equal(refs[0].kind, 'commit');
  assert.equal(refs[0].url, 'https://github.com/al-the/isiform/commit/935fc38');
  assert.equal(refs[1].kind, 'issue');
  assert.equal(refs[1].url, 'https://github.com/al-the/isiform/issues/42');
  assert.equal(refs[2].kind, 'pr');
  assert.equal(refs[2].url, 'https://github.com/al-the/isiform/pull/99');
  assert.equal(refs[3].kind, 'branch');
});

test('buildRoadmapXml escapes XML special characters safely', () => {
  const sampleMd = `# Sample

## Planned Roadmap

| Status | Area | Milestone | Details | Champion / Contributor | Ref |
| --- | --- | --- | --- | --- | --- |
| Planned | Security & Auth | OAuth <PKCE> & "Tokens" | Support OAuth 'PKCE' & scoped keys. | @al-the | #10 |

## Contribution Timeline

| Date | Type | Feature or Issue Solved | Contributor | Ref |
| --- | --- | --- | --- | --- |
| 2026-12-24 | Fix | **Escape <script> & "quotes"** — Sanitized \`&\` and \`'\` in XML export. | @al-the | 935fc38 |
`;

  const parsed = parseRoadmapMarkdown(sampleMd);
  const xml = buildRoadmapXml(parsed);
  assert.ok(xml.includes('OAuth &lt;PKCE&gt; &amp; &quot;Tokens&quot;'));
  assert.ok(xml.includes('Escape &lt;script&gt; &amp; &quot;quotes&quot;'));
});
