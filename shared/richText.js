// Isomorphic rich inline text utilities for isiform
// Stores plain text in payload.text and optional formatted runs in payload.richRuns:
// Array<{ text: string, bold?: boolean, italic?: boolean, underline?: boolean, href?: string }>

const DOMAIN_LIKE_RE = /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+([/:?#][^\s]*)?$/;
const MAILTO_RE = /^mailto:[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

export function sanitizeHyperlinkUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  // Reject control chars or internal whitespace
  if (/[\u0000-\u001F\u007F\s]/.test(trimmed)) return null;

  // Allow safe same-origin relative path (never protocol-relative //)
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }

  if (MAILTO_RE.test(trimmed)) {
    return trimmed;
  }

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    if (DOMAIN_LIKE_RE.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function cleanRunMarks(run) {
  const out = {};
  if (run?.bold) out.bold = true;
  if (run?.italic) out.italic = true;
  if (run?.underline) out.underline = true;
  if (typeof run?.href === 'string' && run.href) {
    const safe = sanitizeHyperlinkUrl(run.href);
    if (safe) out.href = safe;
  }
  return out;
}

export function hasAnyMarks(run) {
  return Boolean(run?.bold || run?.italic || run?.underline || run?.href);
}

export function sameMarks(a, b) {
  return (
    Boolean(a?.bold) === Boolean(b?.bold) &&
    Boolean(a?.italic) === Boolean(b?.italic) &&
    Boolean(a?.underline) === Boolean(b?.underline) &&
    (a?.href || '') === (b?.href || '')
  );
}

export function normalizeRichRuns(plainText, rawRuns) {
  const text = typeof plainText === 'string' ? plainText : '';
  if (!Array.isArray(rawRuns) || rawRuns.length === 0) return null;

  const cleaned = [];
  for (let i = 0; i < rawRuns.length; i += 1) {
    const r = rawRuns[i];
    if (!r || typeof r.text !== 'string' || r.text.length === 0) continue;
    const marks = cleanRunMarks(r);
    const prev = cleaned[cleaned.length - 1];
    if (prev && sameMarks(prev, marks)) {
      prev.text += r.text;
    } else {
      cleaned.push({ text: r.text, ...marks });
    }
  }

  const joined = cleaned.map((r) => r.text).join('');
  if (joined !== text) {
    return null;
  }

  if (cleaned.length === 0 || !cleaned.some(hasAnyMarks)) {
    return null;
  }

  return cleaned;
}

function getEffectiveRuns(plainText, rawRuns) {
  const text = typeof plainText === 'string' ? plainText : '';
  const normalized = normalizeRichRuns(text, rawRuns);
  if (normalized) return normalized;
  return text ? [{ text }] : [];
}

function splitRunsAt(runs, offset) {
  const out = [];
  let cursor = 0;
  for (let i = 0; i < runs.length; i += 1) {
    const r = runs[i];
    const len = r.text.length;
    const end = cursor + len;
    if (offset > cursor && offset < end) {
      const splitAt = offset - cursor;
      const marks = cleanRunMarks(r);
      out.push({ text: r.text.slice(0, splitAt), ...marks });
      out.push({ text: r.text.slice(splitAt), ...marks });
    } else {
      out.push({ ...r });
    }
    cursor = end;
  }
  return out;
}

function sliceRunsRange(plainText, rawRuns, start, end, mapper) {
  const text = typeof plainText === 'string' ? plainText : '';
  const s = Math.max(0, Math.min(text.length, start));
  const e = Math.max(s, Math.min(text.length, end));
  if (s >= e) return normalizeRichRuns(text, rawRuns);

  let runs = getEffectiveRuns(text, rawRuns);
  runs = splitRunsAt(runs, s);
  runs = splitRunsAt(runs, e);

  let cursor = 0;
  const overlapping = [];
  const indexed = runs.map((r) => {
    const rStart = cursor;
    const rEnd = cursor + r.text.length;
    cursor = rEnd;
    const isInside = rStart >= s && rEnd <= e;
    if (isInside) overlapping.push(r);
    return { run: r, isInside };
  });

  const nextRuns = indexed.map(({ run, isInside }) => (isInside ? mapper(run, overlapping) : run));
  return normalizeRichRuns(text, nextRuns);
}

export function getFormattingAtRange(plainText, rawRuns, start, end) {
  const text = typeof plainText === 'string' ? plainText : '';
  const s = Math.max(0, Math.min(text.length, start));
  const e = Math.max(s, Math.min(text.length, end));
  const runs = getEffectiveRuns(text, rawRuns);

  if (runs.length === 0) {
    return { bold: false, italic: false, underline: false, href: '' };
  }

  if (s === e) {
    const probe = s > 0 ? s - 1 : 0;
    let cursor = 0;
    for (let i = 0; i < runs.length; i += 1) {
      const r = runs[i];
      const next = cursor + r.text.length;
      if (probe >= cursor && probe < next) {
        return {
          bold: Boolean(r.bold),
          italic: Boolean(r.italic),
          underline: Boolean(r.underline),
          href: r.href || '',
        };
      }
      cursor = next;
    }
    return { bold: false, italic: false, underline: false, href: '' };
  }

  let cursor = 0;
  const hits = [];
  for (let i = 0; i < runs.length; i += 1) {
    const r = runs[i];
    const rStart = cursor;
    const rEnd = cursor + r.text.length;
    cursor = rEnd;
    if (rEnd > s && rStart < e) {
      hits.push(r);
    }
  }

  if (hits.length === 0) {
    return { bold: false, italic: false, underline: false, href: '' };
  }

  const firstHref = hits.find((r) => Boolean(r.href))?.href || '';
  return {
    bold: hits.every((r) => Boolean(r.bold)),
    italic: hits.every((r) => Boolean(r.italic)),
    underline: hits.every((r) => Boolean(r.underline)),
    href: firstHref,
  };
}

export function findHyperlinkBoundsAt(plainText, rawRuns, offset) {
  const text = typeof plainText === 'string' ? plainText : '';
  const runs = getEffectiveRuns(text, rawRuns);
  const pos = Math.max(0, Math.min(text.length, offset));
  let cursor = 0;
  let targetIdx = -1;

  for (let i = 0; i < runs.length; i += 1) {
    const rEnd = cursor + runs[i].text.length;
    if ((pos > cursor && pos <= rEnd) || (pos === 0 && cursor === 0)) {
      if (runs[i].href) targetIdx = i;
      break;
    }
    cursor = rEnd;
  }

  if (targetIdx === -1) return null;
  const href = runs[targetIdx].href;
  let firstIdx = targetIdx;
  while (firstIdx > 0 && runs[firstIdx - 1].href === href) firstIdx -= 1;
  let lastIdx = targetIdx;
  while (lastIdx < runs.length - 1 && runs[lastIdx + 1].href === href) lastIdx += 1;

  let start = 0;
  for (let i = 0; i < firstIdx; i += 1) start += runs[i].text.length;
  let end = start;
  for (let i = firstIdx; i <= lastIdx; i += 1) end += runs[i].text.length;

  return { start, end, href };
}

export function toggleRunFormat(plainText, rawRuns, start, end, formatKey) {
  if (formatKey !== 'bold' && formatKey !== 'italic' && formatKey !== 'underline') {
    return { text: plainText, richRuns: normalizeRichRuns(plainText, rawRuns) };
  }
  const nextRuns = sliceRunsRange(plainText, rawRuns, start, end, (run, overlapping) => {
    const allActive = overlapping.length > 0 && overlapping.every((item) => Boolean(item[formatKey]));
    const updated = { ...run };
    if (allActive) {
      delete updated[formatKey];
    } else {
      updated[formatKey] = true;
    }
    return updated;
  });
  return { text: plainText, richRuns: nextRuns };
}

export function applyMarksToRange(plainText, rawRuns, start, end, marks = {}) {
  const nextRuns = sliceRunsRange(plainText, rawRuns, start, end, (run) => {
    const updated = { ...run };
    ['bold', 'italic', 'underline'].forEach((k) => {
      if (k in marks) {
        if (marks[k]) updated[k] = true;
        else delete updated[k];
      }
    });
    if ('href' in marks) {
      const safe = marks.href ? sanitizeHyperlinkUrl(marks.href) : '';
      if (safe) updated.href = safe;
      else delete updated.href;
    }
    return updated;
  });
  return { text: plainText, richRuns: nextRuns };
}

export function applyHyperlinkToRange(plainText, rawRuns, start, end, rawUrl) {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  const text = typeof plainText === 'string' ? plainText : '';
  let s = Math.max(0, Math.min(text.length, start));
  let e = Math.max(s, Math.min(text.length, end));

  if (!trimmed) {
    if (s === e) {
      const bounds = findHyperlinkBoundsAt(text, rawRuns, s);
      if (bounds) {
        s = bounds.start;
        e = bounds.end;
      }
    }
    const nextRuns = sliceRunsRange(text, rawRuns, s, e, (run) => {
      const updated = { ...run };
      delete updated.href;
      return updated;
    });
    return { text, richRuns: nextRuns, error: '' };
  }

  const safeUrl = sanitizeHyperlinkUrl(trimmed);
  if (!safeUrl) {
    return {
      text,
      richRuns: normalizeRichRuns(text, rawRuns),
      error: 'Enter a valid https://, http://, or mailto: URL',
    };
  }

  if (s === e) {
    const bounds = findHyperlinkBoundsAt(text, rawRuns, s);
    if (bounds) {
      s = bounds.start;
      e = bounds.end;
    }
  }

  const nextRuns = sliceRunsRange(text, rawRuns, s, e, (run) => ({
    ...run,
    href: safeUrl,
  }));
  return { text, richRuns: nextRuns, error: '' };
}

export function spliceRunsForReplacement(
  plainText,
  rawRuns,
  start,
  end,
  insertedText,
  overrideMarks = null
) {
  const text = typeof plainText === 'string' ? plainText : '';
  const ins = typeof insertedText === 'string' ? insertedText : '';
  const s = Math.max(0, Math.min(text.length, start));
  const e = Math.max(s, Math.min(text.length, end));

  const nextText = text.slice(0, s) + ins + text.slice(e);
  if (!rawRuns && !overrideMarks) {
    return { text: nextText, richRuns: null };
  }

  let runs = getEffectiveRuns(text, rawRuns);
  runs = splitRunsAt(runs, s);
  runs = splitRunsAt(runs, e);

  const before = [];
  const after = [];
  let cursor = 0;
  let caretMarks = null;

  for (let i = 0; i < runs.length; i += 1) {
    const r = runs[i];
    const rStart = cursor;
    const rEnd = cursor + r.text.length;
    cursor = rEnd;
    if (rEnd <= s) {
      before.push(r);
      caretMarks = cleanRunMarks(r);
    } else if (rStart >= e) {
      after.push(r);
    } else if (!caretMarks) {
      caretMarks = cleanRunMarks(r);
    }
  }

  const insertMarks = overrideMarks ? cleanRunMarks(overrideMarks) : caretMarks || {};
  const combined = [...before];
  if (ins.length > 0) {
    combined.push({ text: ins, ...insertMarks });
  }
  combined.push(...after);

  return {
    text: nextText,
    richRuns: normalizeRichRuns(nextText, combined),
  };
}

export function makeRichSignature(plainText, rawRuns) {
  const text = typeof plainText === 'string' ? plainText : '';
  const runs = normalizeRichRuns(text, rawRuns);
  if (!runs) return `plain:${text}`;
  return JSON.stringify(runs);
}

export function resolveRichRunsWithMentions(
  plainText,
  rawRuns,
  mentions,
  resolveTextFn,
  getValueByFieldUuid,
  metadata
) {
  const text = typeof plainText === 'string' ? plainText : '';
  const normalized = normalizeRichRuns(text, rawRuns);
  if (!normalized) {
    const resolved = resolveTextFn(text, mentions, getValueByFieldUuid, metadata);
    return resolved ? [{ text: resolved }] : [];
  }
  return normalized
    .map((run) => ({
      ...run,
      text: resolveTextFn(run.text, mentions, getValueByFieldUuid, metadata),
    }))
    .filter((run) => run.text.length > 0);
}
