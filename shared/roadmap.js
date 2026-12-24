// Isomorphic Roadmap & Contribution Timeline Parser, Validator, and XML Serializer
// Zero-DOM module shared across React (/roadmap), Vite build, CLI verification scripts, and Node tests.

export const REPO_SLUG = 'al-the/isiform';
export const REPO_URL = `https://github.com/${REPO_SLUG}`;
export const SITE_ORIGIN = 'https://isiform.dev';

export const ALLOWED_TIMELINE_TYPES = [
  'Feature',
  'Fix',
  'Security',
  'UI',
  'Docs',
  'Infra',
];

export const ALLOWED_ROADMAP_STATUSES = [
  'In Progress',
  'Planned',
  'Exploring',
  'Community Wanted',
  'Shipped',
];

const AI_AGENT_HANDLES = new Set(['antigravity']);

function splitMarkdownRow(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return null;
  const inner = trimmed.slice(1, -1);
  const cells = [];
  let current = '';
  let escaped = false;
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (escaped) {
      current += ch;
      escaped = false;
    } else if (ch === '\\') {
      escaped = true;
    } else if (ch === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function isSeparatorRow(cells) {
  return (
    Array.isArray(cells) &&
    cells.length > 0 &&
    cells.every((c) => /^:?-{2,}:?$/.test(c.replace(/\s+/g, '')))
  );
}

function stripInlineMarkdown(text) {
  return String(text || '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .trim();
}

export function parseTitleAndSummary(rawCell) {
  const raw = String(rawCell || '').trim();
  const boldDashMatch = raw.match(/^\*\*([^*]+)\*\*\s*(?:—|--|–|-|:)\s*(.+)$/);
  if (boldDashMatch) {
    return {
      title: stripInlineMarkdown(boldDashMatch[1]),
      summary: stripInlineMarkdown(boldDashMatch[2]),
      rawMarkdown: raw,
    };
  }
  const boldOnlyMatch = raw.match(/^\*\*([^*]+)\*\*$/);
  if (boldOnlyMatch) {
    const clean = stripInlineMarkdown(boldOnlyMatch[1]);
    return { title: clean, summary: '', rawMarkdown: raw };
  }
  const plainDashMatch = raw.match(/^([^—–]{3,90}?)\s+(?:—|--|–)\s+(.+)$/);
  if (plainDashMatch) {
    return {
      title: stripInlineMarkdown(plainDashMatch[1]),
      summary: stripInlineMarkdown(plainDashMatch[2]),
      rawMarkdown: raw,
    };
  }
  const clean = stripInlineMarkdown(raw);
  return { title: clean, summary: '', rawMarkdown: raw };
}

export function parseContributors(rawCell) {
  const raw = String(rawCell || '').trim();
  if (!raw) return [];
  const parts = raw
    .split(/[,&/]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const contributors = [];
  for (const part of parts) {
    const mdLinkMatch = part.match(/^\[@?([a-zA-Z0-9_-]+)\]\((https?:\/\/[^)]+)\)$/);
    if (mdLinkMatch) {
      const handle = mdLinkMatch[1];
      contributors.push({
        handle,
        display: `@${handle}`,
        url: mdLinkMatch[2],
        isBot: AI_AGENT_HANDLES.has(handle.toLowerCase()),
      });
      continue;
    }

    const handleMatch = part.match(/^@([a-zA-Z0-9](?:[a-zA-Z0-9_-]{0,38}))$/);
    if (handleMatch) {
      const handle = handleMatch[1];
      const isBot = AI_AGENT_HANDLES.has(handle.toLowerCase());
      contributors.push({
        handle,
        display: `@${handle}`,
        url: isBot ? `${REPO_URL}/commits/main` : `https://github.com/${handle}`,
        isBot,
      });
      continue;
    }

    const plainLabel = stripInlineMarkdown(part);
    if (plainLabel) {
      const normalizedHandle = plainLabel.replace(/^@/, '');
      const isCommunity = /community|open|wanted|unassigned/i.test(plainLabel);
      contributors.push({
        handle: isCommunity ? 'community' : normalizedHandle,
        display: isCommunity ? plainLabel : `@${normalizedHandle}`,
        url: isCommunity
          ? `${REPO_URL}/issues`
          : AI_AGENT_HANDLES.has(normalizedHandle.toLowerCase())
          ? `${REPO_URL}/commits/main`
          : `https://github.com/${encodeURIComponent(normalizedHandle)}`,
        isBot: AI_AGENT_HANDLES.has(normalizedHandle.toLowerCase()),
        isCommunity,
      });
    }
  }
  return contributors;
}

export function parseReferences(rawCell) {
  const raw = String(rawCell || '').trim();
  if (!raw || raw === '—' || raw === '-') return [];

  const tokens = raw
    .split(/\s*,\s*/)
    .map((t) => t.trim())
    .filter(Boolean);

  const refs = [];
  for (const token of tokens) {
    const mdMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
    if (mdMatch) {
      refs.push({ label: mdMatch[1].trim(), url: mdMatch[2].trim(), kind: 'link' });
      continue;
    }

    const prMatch = token.match(/^(?:PR\s*)?#(\d+)$/i);
    if (prMatch) {
      const num = prMatch[1];
      const isPr = /^PR/i.test(token);
      refs.push({
        label: isPr ? `PR #${num}` : `#${num}`,
        url: `${REPO_URL}/${isPr ? 'pull' : 'issues'}/${num}`,
        kind: isPr ? 'pr' : 'issue',
      });
      continue;
    }

    const issueMatch = token.match(/^Issue\s*#(\d+)$/i);
    if (issueMatch) {
      const num = issueMatch[1];
      refs.push({
        label: `#${num}`,
        url: `${REPO_URL}/issues/${num}`,
        kind: 'issue',
      });
      continue;
    }

    const shaMatch = token.match(/^`?([0-9a-f]{7,40})`?$/i);
    if (shaMatch) {
      const sha = shaMatch[1].toLowerCase();
      refs.push({
        label: sha.slice(0, 7),
        url: `${REPO_URL}/commit/${sha}`,
        kind: 'commit',
      });
      continue;
    }

    if (/^`?HEAD`?$/i.test(token) || /^`?main`?$/i.test(token)) {
      refs.push({
        label: 'main',
        url: `${REPO_URL}/commits/main`,
        kind: 'branch',
      });
      continue;
    }

    const clean = stripInlineMarkdown(token);
    if (clean) {
      refs.push({
        label: clean,
        url: clean.startsWith('#roadmap-') ? `${SITE_ORIGIN}/roadmap` : `${REPO_URL}`,
        kind: 'tag',
      });
    }
  }
  return refs;
}

function extractSectionTables(markdown) {
  const lines = String(markdown || '').split(/\r?\n/);
  const sections = {};
  let currentHeading = '';

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const headingMatch = line.match(/^##\s+(.+?)\s*$/);
    if (headingMatch) {
      currentHeading = headingMatch[1].trim().toLowerCase();
      if (!sections[currentHeading]) sections[currentHeading] = [];
      continue;
    }
    if (!currentHeading) continue;
    const row = splitMarkdownRow(line);
    if (row) {
      sections[currentHeading].push({ lineNumber: i + 1, cells: row });
    }
  }

  return sections;
}

function parseTableRows(rawRows) {
  if (!Array.isArray(rawRows) || rawRows.length < 2) return [];
  const dataRows = [];
  let seenSeparator = false;
  for (let i = 1; i < rawRows.length; i += 1) {
    if (!seenSeparator && isSeparatorRow(rawRows[i].cells)) {
      seenSeparator = true;
      continue;
    }
    if (seenSeparator) {
      dataRows.push(rawRows[i]);
    }
  }
  return dataRows;
}

export function parseRoadmapMarkdown(markdown) {
  const sections = extractSectionTables(markdown);

  const plannedKey = Object.keys(sections).find((k) => k.includes('planned roadmap'));
  const timelineKey = Object.keys(sections).find((k) => k.includes('contribution timeline'));

  const plannedRows = plannedKey ? parseTableRows(sections[plannedKey]) : [];
  const timelineRows = timelineKey ? parseTableRows(sections[timelineKey]) : [];

  const planned = plannedRows.map((row, idx) => {
    const [status = '', area = '', milestone = '', details = '', contributorCell = '', refCell = ''] =
      row.cells;
    return {
      id: `plan-${idx + 1}`,
      lineNumber: row.lineNumber,
      status: stripInlineMarkdown(status),
      area: stripInlineMarkdown(area),
      title: stripInlineMarkdown(milestone),
      summary: stripInlineMarkdown(details),
      contributors: parseContributors(contributorCell),
      references: parseReferences(refCell),
    };
  });

  const timeline = timelineRows.map((row, idx) => {
    const [date = '', type = '', workCell = '', contributorCell = '', refCell = ''] = row.cells;
    const parsedWork = parseTitleAndSummary(workCell);
    return {
      id: `entry-${idx + 1}`,
      lineNumber: row.lineNumber,
      date: stripInlineMarkdown(date),
      type: stripInlineMarkdown(type),
      title: parsedWork.title,
      summary: parsedWork.summary,
      contributors: parseContributors(contributorCell),
      references: parseReferences(refCell),
    };
  });

  // Aggregate unique human & agent contributors across timeline
  const contributorMap = new Map();
  for (const item of timeline) {
    for (const c of item.contributors) {
      if (c.isCommunity) continue;
      const key = c.handle.toLowerCase();
      const existing = contributorMap.get(key);
      if (existing) {
        existing.contributions += 1;
        if (item.date > existing.latestDate) existing.latestDate = item.date;
      } else {
        contributorMap.set(key, {
          handle: c.handle,
          display: c.display,
          url: c.url,
          isBot: Boolean(c.isBot),
          contributions: 1,
          latestDate: item.date,
        });
      }
    }
  }

  const contributors = Array.from(contributorMap.values()).sort(
    (a, b) => b.contributions - a.contributions || a.handle.localeCompare(b.handle)
  );

  const stats = {
    totalUpdates: timeline.length,
    featuresCount: timeline.filter((t) => t.type === 'Feature').length,
    fixesAndSecurityCount: timeline.filter((t) => t.type === 'Fix' || t.type === 'Security').length,
    uiAndDocsCount: timeline.filter((t) => t.type === 'UI' || t.type === 'Docs' || t.type === 'Infra')
      .length,
    plannedCount: planned.length,
    contributorsCount: contributors.length,
    lastUpdated: timeline[0]?.date || '',
  };

  return {
    project: 'isiform',
    repositoryUrl: REPO_URL,
    siteUrl: `${SITE_ORIGIN}/roadmap`,
    xmlUrl: `${SITE_ORIGIN}/roadmap.xml`,
    stats,
    contributors,
    planned,
    timeline,
  };
}

export function validateRoadmapMarkdown(markdown) {
  const errors = [];
  if (!markdown || typeof markdown !== 'string' || !markdown.trim()) {
    return { valid: false, errors: ['ROADMAP.md is empty or missing.'], parsed: null };
  }

  const parsed = parseRoadmapMarkdown(markdown);

  if (parsed.planned.length === 0) {
    errors.push('Missing or empty "## Planned Roadmap" Markdown table in ROADMAP.md.');
  }
  if (parsed.timeline.length === 0) {
    errors.push('Missing or empty "## Contribution Timeline" Markdown table in ROADMAP.md.');
  }

  const allowedTypesSet = new Set(ALLOWED_TIMELINE_TYPES);
  const allowedStatusesSet = new Set(ALLOWED_ROADMAP_STATUSES);

  for (const item of parsed.planned) {
    if (!allowedStatusesSet.has(item.status)) {
      errors.push(
        `Line ${item.lineNumber}: Invalid Planned Roadmap status "${item.status}". Allowed: ${ALLOWED_ROADMAP_STATUSES.join(', ')}.`
      );
    }
    if (!item.area) {
      errors.push(`Line ${item.lineNumber}: Planned Roadmap item is missing Area.`);
    }
    if (!item.title || item.title.length < 3) {
      errors.push(`Line ${item.lineNumber}: Planned Roadmap item is missing Milestone title.`);
    }
    if (!item.summary || item.summary.length < 8) {
      errors.push(`Line ${item.lineNumber}: Planned Roadmap item is missing Details.`);
    }
    if (item.contributors.length === 0) {
      errors.push(
        `Line ${item.lineNumber}: Planned Roadmap item "${item.title}" must specify a Champion / Contributor (or "Community Wanted").`
      );
    }
  }

  let previousDate = '9999-99-99';
  for (const entry of parsed.timeline) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) {
      errors.push(
        `Line ${entry.lineNumber}: Invalid date "${entry.date}". Use ISO YYYY-MM-DD format.`
      );
    } else if (entry.date > previousDate) {
      errors.push(
        `Line ${entry.lineNumber}: Contribution Timeline must be ordered newest-first (${entry.date} appeared after ${previousDate}). Put new entries at the top of the table.`
      );
    } else {
      previousDate = entry.date;
    }

    if (!allowedTypesSet.has(entry.type)) {
      errors.push(
        `Line ${entry.lineNumber}: Invalid Type "${entry.type}". Allowed: ${ALLOWED_TIMELINE_TYPES.join(', ')}.`
      );
    }

    if (!entry.title || entry.title.length < 4) {
      errors.push(
        `Line ${entry.lineNumber}: Entry must include a descriptive Feature or Issue Solved title.`
      );
    }

    const validContributors = entry.contributors.filter((c) => !c.isCommunity && c.handle);
    if (validContributors.length === 0) {
      errors.push(
        `Line ${entry.lineNumber}: Entry "${entry.title}" must attribute at least one contributor (e.g. @username).`
      );
    }

    if (entry.references.length === 0) {
      errors.push(
        `Line ${entry.lineNumber}: Entry "${entry.title}" must include a commit SHA, PR/Issue number (e.g. #12), or main reference.`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    parsed,
  };
}

function escapeXml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildRoadmapXml(parsedData) {
  const data =
    typeof parsedData === 'string' ? parseRoadmapMarkdown(parsedData) : parsedData;

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<!-- Auto-generated from ROADMAP.md. Update ROADMAP.md on every commit to main and run "npm run sync:roadmap". -->`,
    `<roadmap project="${escapeXml(data.project)}" repository="${escapeXml(data.repositoryUrl)}" page="${escapeXml(data.siteUrl)}" lastUpdated="${escapeXml(data.stats.lastUpdated)}">`,
    '  <governance>',
    '    <policy>Every commit or pull request merged to main that adds a feature or resolves an issue/bug/security item MUST update ROADMAP.md (and sync public/roadmap.xml) with the date, type, description, reference, and contributor handle.</policy>',
    `    <source>${escapeXml(`${data.repositoryUrl}/blob/main/ROADMAP.md`)}</source>`,
    `    <contributing>${escapeXml(`${data.repositoryUrl}/blob/main/CONTRIBUTING.md`)}</contributing>`,
    '  </governance>',
    `  <summary totalUpdates="${data.stats.totalUpdates}" features="${data.stats.featuresCount}" fixesAndSecurity="${data.stats.fixesAndSecurityCount}" uiAndDocs="${data.stats.uiAndDocsCount}" plannedMilestones="${data.stats.plannedCount}" contributors="${data.stats.contributorsCount}" />`,
    '  <contributors>',
  ];

  for (const c of data.contributors) {
    lines.push(
      `    <contributor handle="${escapeXml(c.handle)}" url="${escapeXml(c.url)}" contributions="${c.contributions}" latestDate="${escapeXml(c.latestDate)}"${c.isBot ? ' role="ai-pair-programmer"' : ''} />`
    );
  }

  lines.push('  </contributors>');
  lines.push('  <planned>');

  for (const item of data.planned) {
    lines.push(
      `    <milestone id="${escapeXml(item.id)}" status="${escapeXml(item.status)}" area="${escapeXml(item.area)}">`,
      `      <title>${escapeXml(item.title)}</title>`,
      `      <details>${escapeXml(item.summary)}</details>`,
      '      <champions>'
    );
    for (const c of item.contributors) {
      lines.push(
        `        <champion display="${escapeXml(c.display)}" url="${escapeXml(c.url)}" />`
      );
    }
    lines.push('      </champions>');
    if (item.references.length > 0) {
      lines.push('      <references>');
      for (const r of item.references) {
        lines.push(
          `        <ref kind="${escapeXml(r.kind)}" label="${escapeXml(r.label)}" url="${escapeXml(r.url)}" />`
        );
      }
      lines.push('      </references>');
    }
    lines.push('    </milestone>');
  }

  lines.push('  </planned>');
  lines.push('  <timeline>');

  for (const entry of data.timeline) {
    lines.push(
      `    <entry id="${escapeXml(entry.id)}" date="${escapeXml(entry.date)}" type="${escapeXml(entry.type)}">`,
      `      <title>${escapeXml(entry.title)}</title>`
    );
    if (entry.summary) {
      lines.push(`      <summary>${escapeXml(entry.summary)}</summary>`);
    }
    lines.push('      <contributors>');
    for (const c of entry.contributors) {
      lines.push(
        `        <contributor handle="${escapeXml(c.handle)}" display="${escapeXml(c.display)}" url="${escapeXml(c.url)}" />`
      );
    }
    lines.push('      </contributors>');
    lines.push('      <references>');
    for (const r of entry.references) {
      lines.push(
        `        <ref kind="${escapeXml(r.kind)}" label="${escapeXml(r.label)}" url="${escapeXml(r.url)}" />`
      );
    }
    lines.push('      </references>');
    lines.push('    </entry>');
  }

  lines.push('  </timeline>');
  lines.push('</roadmap>', '');

  return lines.join('\n');
}
