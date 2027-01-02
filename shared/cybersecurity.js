/**
 * Isomorphic parser & zero-DOM Markdown AST builder for docs/cybersecurity/<date>.md reports.
 * Shared between Vite React UI and Node.js unit tests. Zero external dependencies.
 */

export const REPORT_SLUG_RE = /^\d{4}-\d{2}(?:-\d{2})?$/;

/**
 * Parse lightweight YAML-style frontmatter (`--- ... ---`) at the top of a report Markdown file.
 */
export function parseFrontmatter(markdown) {
  const raw = String(markdown || '').replace(/\r\n?/g, '\n');
  const match = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    return { meta: {}, body: raw.trim() };
  }
  const meta = {};
  const lines = match[1].split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = trimmed.slice(0, colonIdx).trim();
    let value = trimmed.slice(colonIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    meta[key] = value;
  }
  return { meta, body: match[2].trim() };
}

/**
 * Extract first H1 heading from Markdown body as a fallback title.
 */
function extractFirstHeading(body) {
  const m = String(body || '').match(/^#\s+(.+)$/m);
  return m ? m[1].trim() : '';
}

/**
 * Parse a single dated cybersecurity report from filename slug + raw Markdown text.
 */
export function parseCybersecurityReport(slug, markdown) {
  const cleanSlug = String(slug || '').trim();
  const { meta, body } = parseFrontmatter(markdown);
  const date = meta.date || cleanSlug;
  const title =
    meta.title || extractFirstHeading(body) || `Cybersecurity Report (${date})`;
  const toNonNegInt = (val, fallback = 0) => {
    const n = Number.parseInt(String(val ?? ''), 10);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };

  return {
    slug: cleanSlug,
    date,
    period: meta.period || formatCyberDate(date),
    title,
    status: meta.status || 'Active Monitoring',
    statusTone: ['green', 'amber', 'red'].includes(String(meta.status_tone || '').toLowerCase())
      ? String(meta.status_tone).toLowerCase()
      : 'amber',
    commit: meta.commit || '',
    summary: meta.summary || '',
    metrics: {
      prodCves: toNonNegInt(meta.prod_cves, 0),
      devCves: toNonNegInt(meta.dev_cves, 0),
      testsPassing: meta.tests_passing || '—',
      rulesScore: meta.rules_score || '—',
      incidents: toNonNegInt(meta.incidents, 0),
      openCritical: toNonNegInt(meta.open_critical, 0),
      openHigh: toNonNegInt(meta.open_high, 0),
      openMedium: toNonNegInt(meta.open_medium, 0),
      openLow: toNonNegInt(meta.open_low, 0),
    },
    body,
    blocks: parseMarkdownBlocks(body),
  };
}

/**
 * Sort reports newest date first (ISO date string descending).
 */
export function sortCybersecurityReports(reports) {
  return [...reports].sort((a, b) => String(b.date || b.slug).localeCompare(String(a.date || a.slug)));
}

/**
 * Resolve a route slug such as `2027-01-02` (exact match) or `2027-01` (latest report in that month).
 */
export function resolveReportBySlug(reports, requestedSlug) {
  const clean = String(requestedSlug || '').trim().toLowerCase();
  if (!clean) return null;
  const exact = reports.find((r) => r.slug.toLowerCase() === clean || r.date.toLowerCase() === clean);
  if (exact) return exact;
  // Friendly month prefix fallback (e.g. /cybersecurity/2027-01 -> newest 2027-01-* report)
  if (/^\d{4}-\d{2}$/.test(clean)) {
    const sorted = sortCybersecurityReports(reports);
    return sorted.find((r) => r.slug.toLowerCase().startsWith(`${clean}-`) || r.date.toLowerCase().startsWith(`${clean}-`)) || null;
  }
  return null;
}

/**
 * Format YYYY-MM-DD or YYYY-MM into a human-friendly UTC date string.
 */
export function formatCyberDate(isoDate) {
  const str = String(isoDate || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  }
  if (/^\d{4}-\d{2}$/.test(str)) {
    const [y, m] = str.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, 1));
    return dt.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    });
  }
  return str;
}

/**
 * Sanitize link hrefs parsed from Markdown (allows safe https/http/mailto or relative paths only).
 */
export function sanitizeReportHref(rawHref) {
  const href = String(rawHref || '').trim();
  if (!href) return null;
  if (href.startsWith('/') && !href.startsWith('//')) return href;
  if (href.startsWith('#')) return href;
  try {
    const parsed = new URL(href);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Parse inline Markdown tokens (`**bold**`, `` `code` ``, `[text](url)`, `*italic*`) into safe AST runs.
 */
export function parseInlineTokens(text) {
  const input = String(text || '');
  const tokens = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', text: input.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ type: 'strong', children: parseInlineTokens(raw.slice(2, -2)) });
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ type: 'code', text: raw.slice(1, -1) });
    } else if (raw.startsWith('[')) {
      const linkMatch = raw.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        const safeHref = sanitizeReportHref(linkMatch[2]);
        if (safeHref) {
          tokens.push({ type: 'link', text: linkMatch[1], href: safeHref });
        } else {
          tokens.push({ type: 'text', text: linkMatch[1] });
        }
      } else {
        tokens.push({ type: 'text', text: raw });
      }
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push({ type: 'em', text: raw.slice(1, -1) });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < input.length) {
    tokens.push({ type: 'text', text: input.slice(lastIndex) });
  }
  return tokens;
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparatorLine(line) {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function slugifyHeading(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'section';
}

/**
 * Parse Markdown body into structured, safe AST blocks (headings, paragraphs, lists, tables,
 * blockquotes, code fences, horizontal rules). Never outputs raw HTML.
 */
export function parseMarkdownBlocks(markdown) {
  const lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing fence
      blocks.push({ type: 'codeblock', lang, code: codeLines.join('\n') });
      continue;
    }

    // Headings (# .. ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2].trim();
      blocks.push({
        type: 'heading',
        level,
        id: slugifyHeading(text),
        text,
        tokens: parseInlineTokens(text),
      });
      i += 1;
      continue;
    }

    // Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1].trim())
    ) {
      const headers = splitTableRow(trimmed);
      i += 2; // skip header + separator
      const rows = [];
      while (i < lines.length) {
        const rowTrimmed = lines[i].trim();
        if (!rowTrimmed || !rowTrimmed.includes('|')) break;
        rows.push(splitTableRow(rowTrimmed));
        i += 1;
      }
      blocks.push({
        type: 'table',
        headers,
        rows,
      });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({
        type: 'blockquote',
        text: quoteLines.join(' ').trim(),
        tokens: parseInlineTokens(quoteLines.join(' ').trim()),
      });
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        const text = lines[i].trim().replace(/^[-*]\s+/, '');
        items.push({ text, tokens: parseInlineTokens(text) });
        i += 1;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const text = lines[i].trim().replace(/^\d+\.\s+/, '');
        items.push({ text, tokens: parseInlineTokens(text) });
        i += 1;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Paragraph (join consecutive non-special lines)
    const paraLines = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        /^#{1,4}\s+/.test(cur) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(cur) ||
        cur.startsWith('```') ||
        cur.startsWith('>') ||
        /^[-*]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        (cur.includes('|') && i + 1 < lines.length && isTableSeparatorLine(lines[i + 1].trim()))
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    const paraText = paraLines.join(' ').trim();
    if (paraText) {
      blocks.push({
        type: 'paragraph',
        text: paraText,
        tokens: parseInlineTokens(paraText),
      });
    }
  }

  return blocks;
}
