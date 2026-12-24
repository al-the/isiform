#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateRoadmapMarkdown, buildRoadmapXml } from '../shared/roadmap.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const roadmapMdPath = path.join(rootDir, 'ROADMAP.md');
const roadmapXmlPath = path.join(rootDir, 'public', 'roadmap.xml');

function git(args) {
  return execFileSync('git', args, { cwd: rootDir, encoding: 'utf8' }).trim();
}

function printGuidanceBanner(reason) {
  const today = new Date().toISOString().slice(0, 10);
  console.error('\n========================================================================');
  console.error('  ROADMAP.md UPDATE REQUIRED (isiform Open-Source Transparency Policy)');
  console.error('========================================================================');
  console.error(`Reason: ${reason}\n`);
  console.error(
    'Every commit or pull request to main that adds a feature, fixes a bug/issue,'
  );
  console.error(
    'hardens security, or updates UI/docs/infra MUST record an entry at the top of'
  );
  console.error('the "## Contribution Timeline" table in ROADMAP.md including the contributor.\n');
  console.error('Add a row like this to ROADMAP.md:');
  console.error(
    `| ${today} | Feature | **Short Title** — Summary of feature added or issue solved. | @your-github-handle | #issue-or-sha |\n`
  );
  console.error('Then sync the XML feed and stage both files:');
  console.error('  npm run sync:roadmap');
  console.error('  git add ROADMAP.md public/roadmap.xml');
  console.error('========================================================================\n');
}

if (!fs.existsSync(roadmapMdPath)) {
  printGuidanceBanner('ROADMAP.md is missing from the repository root.');
  process.exit(1);
}

const markdown = fs.readFileSync(roadmapMdPath, 'utf8');
const validation = validateRoadmapMarkdown(markdown);
if (!validation.valid) {
  console.error('\nROADMAP.md schema validation failed:');
  for (const err of validation.errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

const args = process.argv.slice(2);
const isStagedMode = args.includes('--staged');
const rangeIdx = args.indexOf('--range');
const rangeArg = rangeIdx !== -1 ? args[rangeIdx + 1] : '';

if (isStagedMode) {
  const stagedOutput = git(['diff', '--cached', '--name-only']);
  const stagedFiles = stagedOutput ? stagedOutput.split(/\r?\n/).filter(Boolean) : [];
  if (stagedFiles.length === 0) {
    process.exit(0);
  }

  const branch = (() => {
    try {
      return git(['rev-parse', '--abbrev-ref', 'HEAD']);
    } catch {
      return 'main';
    }
  })();

  const hasRoadmapStaged = stagedFiles.includes('ROADMAP.md');

  if (!hasRoadmapStaged) {
    if (branch !== 'main' && process.env.SKIP_ROADMAP_CHECK === '1') {
      console.warn(
        '[roadmap-check] Warning: SKIP_ROADMAP_CHECK=1 set on non-main branch. Remember to update ROADMAP.md before merging to main!'
      );
      process.exit(0);
    }
    printGuidanceBanner(
      `Staged commit on branch "${branch}" modifies ${stagedFiles.length} file(s) without updating ROADMAP.md.`
    );
    if (branch !== 'main') {
      console.error(
        'Tip: For temporary WIP commits on a feature branch only, you may run with SKIP_ROADMAP_CHECK=1, but CI will strictly require ROADMAP.md before merging to main.\n'
      );
    }
    process.exit(1);
  }

  // Auto-sync public/roadmap.xml whenever ROADMAP.md is staged so they never drift
  const expectedXml = buildRoadmapXml(validation.parsed);
  const currentXml = fs.existsSync(roadmapXmlPath)
    ? fs.readFileSync(roadmapXmlPath, 'utf8')
    : '';
  if (currentXml !== expectedXml) {
    fs.writeFileSync(roadmapXmlPath, expectedXml, 'utf8');
    git(['add', 'public/roadmap.xml']);
    console.log('[roadmap-check] Auto-synced and staged public/roadmap.xml from ROADMAP.md.');
  }
  process.exit(0);
}

if (rangeArg) {
  const [base, head = 'HEAD'] = rangeArg.split('..');
  const zeroSha = /^0+$/;
  if (base && !zeroSha.test(base)) {
    const diffOutput = git(['diff', '--name-only', base, head]);
    const changedFiles = diffOutput ? diffOutput.split(/\r?\n/).filter(Boolean) : [];
    if (changedFiles.length > 0 && !changedFiles.includes('ROADMAP.md')) {
      printGuidanceBanner(
        `Commit range ${base.slice(0, 7)}..${head.slice(0, 7)} modified ${changedFiles.length} file(s) without updating ROADMAP.md.`
      );
      process.exit(1);
    }
  }
}

// Verify XML parity in non-staged / CI checks
const expectedXml = buildRoadmapXml(validation.parsed);
if (!fs.existsSync(roadmapXmlPath)) {
  console.error('Error: public/roadmap.xml is missing. Run "npm run sync:roadmap".');
  process.exit(1);
}
const currentXml = fs.readFileSync(roadmapXmlPath, 'utf8');
if (currentXml !== expectedXml) {
  console.error(
    'Error: public/roadmap.xml is out of sync with ROADMAP.md. Run "npm run sync:roadmap" and commit public/roadmap.xml.'
  );
  process.exit(1);
}

console.log(
  `[roadmap-check] Passed (${validation.parsed.stats.totalUpdates} timeline entries, ${validation.parsed.stats.contributorsCount} contributors).`
);
