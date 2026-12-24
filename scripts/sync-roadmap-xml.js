#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateRoadmapMarkdown, buildRoadmapXml } from '../shared/roadmap.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const roadmapMdPath = path.join(rootDir, 'ROADMAP.md');
const roadmapXmlPath = path.join(rootDir, 'public', 'roadmap.xml');

const checkOnly = process.argv.includes('--check');

if (!fs.existsSync(roadmapMdPath)) {
  console.error('Error: ROADMAP.md is missing from repository root.');
  process.exit(1);
}

const markdown = fs.readFileSync(roadmapMdPath, 'utf8');
const validation = validateRoadmapMarkdown(markdown);

if (!validation.valid) {
  console.error('ROADMAP.md validation failed:');
  for (const err of validation.errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

const expectedXml = buildRoadmapXml(validation.parsed);

if (checkOnly) {
  if (!fs.existsSync(roadmapXmlPath)) {
    console.error('Error: public/roadmap.xml is missing. Run "npm run sync:roadmap".');
    process.exit(1);
  }
  const currentXml = fs.readFileSync(roadmapXmlPath, 'utf8');
  if (currentXml !== expectedXml) {
    console.error(
      'Error: public/roadmap.xml is out of sync with ROADMAP.md. Run "npm run sync:roadmap" and commit both files.'
    );
    process.exit(1);
  }
  console.log(
    `Roadmap verified: ${validation.parsed.stats.totalUpdates} timeline entries, ${validation.parsed.stats.plannedCount} planned milestones, ${validation.parsed.stats.contributorsCount} contributors.`
  );
  process.exit(0);
}

fs.mkdirSync(path.dirname(roadmapXmlPath), { recursive: true });
fs.writeFileSync(roadmapXmlPath, expectedXml, 'utf8');
console.log(
  `Synced public/roadmap.xml from ROADMAP.md (${validation.parsed.stats.totalUpdates} timeline entries, ${validation.parsed.stats.plannedCount} planned milestones).`
);
