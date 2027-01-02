import React, { useRef, useLayoutEffect, useImperativeHandle, forwardRef } from 'react';
import {
  normalizeRichRuns,
  makeRichSignature,
  toggleRunFormat,
  applyMarksToRange,
  findHyperlinkBoundsAt,
  getFormattingAtRange,
  spliceRunsForReplacement,
  sanitizeHyperlinkUrl,
  hasAnyMarks,
  cleanRunMarks,
} from '../../shared/richText.js';

export function isDesktopFormattingActive() {
  if (typeof window === 'undefined') return false;
  if (window.innerWidth <= 768) return false;
  if (window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches) {
    return false;
  }
  return true;
}

function normalizeEditableText(str) {
  return String(str || '').replace(/\u00A0/g, ' ').replace(/\r/g, '');
}

function extractRunsFromElement(rootEl, allowNewline) {
  const collected = [];

  const pushText = (text, marks) => {
    const clean = normalizeEditableText(text);
    if (!clean) return;
    collected.push({ text: clean, ...marks });
  };

  const walk = (node, activeMarks, isTopLevelChild = false, childIdx = 0) => {
    if (node.nodeType === 3) {
      pushText(node.nodeValue || '', activeMarks);
      return;
    }
    if (node.nodeType !== 1) return;

    const tag = node.tagName.toUpperCase();
    if (tag === 'BR') {
      // Ignore browser's trailing placeholder <br> at the very end of the editable element
      const isLastNode = isTopLevelChild && node === rootEl.lastChild;
      if (!isLastNode && allowNewline) {
        pushText('\n', activeMarks);
      }
      return;
    }

    const nextMarks = { ...activeMarks };
    if (tag === 'B' || tag === 'STRONG') nextMarks.bold = true;
    if (tag === 'I' || tag === 'EM') nextMarks.italic = true;
    if (tag === 'U') nextMarks.underline = true;
    if (tag === 'A') {
      const safe = sanitizeHyperlinkUrl(node.getAttribute('href') || '');
      if (safe) nextMarks.href = safe;
    }

    if (node.style) {
      const fw = node.style.fontWeight;
      if (fw === 'bold' || fw === 'bolder' || (Number(fw) >= 600 && Number(fw) <= 900)) {
        nextMarks.bold = true;
      }
      if (node.style.fontStyle === 'italic' || node.style.fontStyle === 'oblique') {
        nextMarks.italic = true;
      }
      const td = node.style.textDecorationLine || node.style.textDecoration || '';
      if (td.includes('underline') && tag !== 'A') {
        nextMarks.underline = true;
      }
    }

    const isBlock = tag === 'DIV' || tag === 'P' || tag === 'LI';
    if (isBlock && childIdx > 0 && collected.length > 0) {
      pushText(allowNewline ? '\n' : ' ', activeMarks);
    }

    const children = Array.from(node.childNodes);
    children.forEach((child, idx) => walk(child, nextMarks, false, idx));
  };

  Array.from(rootEl.childNodes).forEach((child, idx) => walk(child, {}, true, idx));

  const rawJoined = collected.map((r) => r.text).join('');
  const plainText = allowNewline ? rawJoined : rawJoined.replace(/\n+/g, ' ');
  const finalRuns = collected.map((r) => ({
    ...r,
    text: allowNewline ? r.text : r.text.replace(/\n+/g, ' '),
  }));

  return {
    plainText,
    richRuns: normalizeRichRuns(plainText, finalRuns),
  };
}

function getLinearNodeLength(node) {
  if (node.nodeType === 3) return (node.nodeValue || '').length;
  if (node.nodeType === 1 && node.tagName.toUpperCase() === 'BR') return 1;
  let total = 0;
  for (let i = 0; i < node.childNodes.length; i += 1) {
    total += getLinearNodeLength(node.childNodes[i]);
  }
  return total;
}

export function getSelectionOffsets(rootEl) {
  if (!rootEl || typeof window === 'undefined') return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!rootEl.contains(range.startContainer) || !rootEl.contains(range.endContainer)) {
    return null;
  }

  const offsetOfPoint = (targetNode, targetOffset) => {
    if (targetNode === rootEl) {
      let acc = 0;
      for (let i = 0; i < Math.min(targetOffset, rootEl.childNodes.length); i += 1) {
        acc += getLinearNodeLength(rootEl.childNodes[i]);
      }
      return acc;
    }

    let acc = 0;
    let found = false;

    const visit = (node) => {
      if (found) return;
      if (node === targetNode) {
        if (node.nodeType === 3) {
          acc += targetOffset;
        } else {
          for (let i = 0; i < Math.min(targetOffset, node.childNodes.length); i += 1) {
            acc += getLinearNodeLength(node.childNodes[i]);
          }
        }
        found = true;
        return;
      }
      if (node.nodeType === 3) {
        acc += (node.nodeValue || '').length;
        return;
      }
      if (node.nodeType === 1 && node.tagName.toUpperCase() === 'BR') {
        acc += 1;
        return;
      }
      for (let i = 0; i < node.childNodes.length; i += 1) {
        visit(node.childNodes[i]);
        if (found) return;
      }
    };

    visit(rootEl);
    return acc;
  };

  const a = offsetOfPoint(range.startContainer, range.startOffset);
  const b = offsetOfPoint(range.endContainer, range.endOffset);
  return {
    start: Math.min(a, b),
    end: Math.max(a, b),
  };
}

export function setSelectionOffsets(rootEl, start, end) {
  if (!rootEl || typeof window === 'undefined') return;
  const totalLen = getLinearNodeLength(rootEl);
  const s = Math.max(0, Math.min(totalLen, start));
  const e = Math.max(s, Math.min(totalLen, end));

  const locate = (targetOffset) => {
    let remaining = targetOffset;
    let resolved = null;

    const visit = (node) => {
      if (resolved) return;
      if (node.nodeType === 3) {
        const len = (node.nodeValue || '').length;
        if (remaining <= len) {
          resolved = { node, offset: remaining };
          return;
        }
        remaining -= len;
        return;
      }
      if (node.nodeType === 1 && node.tagName.toUpperCase() === 'BR') {
        const parent = node.parentNode;
        const idx = Array.prototype.indexOf.call(parent.childNodes, node);
        if (remaining === 0) {
          resolved = { node: parent, offset: idx };
          return;
        }
        if (remaining === 1) {
          resolved = { node: parent, offset: idx + 1 };
          return;
        }
        remaining -= 1;
        return;
      }
      for (let i = 0; i < node.childNodes.length; i += 1) {
        visit(node.childNodes[i]);
        if (resolved) return;
      }
    };

    visit(rootEl);
    if (!resolved) {
      return { node: rootEl, offset: rootEl.childNodes.length };
    }
    return resolved;
  };

  const startPt = locate(s);
  const endPt = locate(e);
  const range = document.createRange();
  range.setStart(startPt.node, startPt.offset);
  range.setEnd(endPt.node, endPt.offset);

  const sel = window.getSelection();
  if (sel) {
    sel.removeAllRanges();
    sel.addRange(range);
  }
}

function getSafeSelectionRect(rootEl, offsets) {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0) {
    const range = sel.getRangeAt(0);
    if (rootEl.contains(range.commonAncestorContainer)) {
      const rect = range.getBoundingClientRect();
      if (rect && (rect.width > 0 || rect.height > 0)) {
        return rect;
      }
      const rects = range.getClientRects();
      if (rects && rects.length > 0) return rects[0];
    }
  }
  const box = rootEl.getBoundingClientRect();
  return {
    left: box.left,
    right: box.right,
    top: box.top,
    bottom: box.bottom,
    width: Math.min(box.width, 180),
    height: box.height,
    offsets,
  };
}

function renderRunsToElement(rootEl, plainText, richRuns, allowNewline) {
  rootEl.textContent = '';
  const text = typeof plainText === 'string' ? plainText : '';
  if (!text) return;

  const runs = normalizeRichRuns(text, richRuns) || [{ text }];

  const appendTextSegments = (parent, segText) => {
    if (!allowNewline || !segText.includes('\n')) {
      parent.appendChild(document.createTextNode(segText));
      return;
    }
    const parts = segText.split('\n');
    parts.forEach((part, idx) => {
      if (part.length > 0) {
        parent.appendChild(document.createTextNode(part));
      }
      if (idx < parts.length - 1) {
        parent.appendChild(document.createElement('br'));
      }
    });
  };

  runs.forEach((run) => {
    let container = rootEl;
    if (run.href) {
      const safeHref = sanitizeHyperlinkUrl(run.href);
      if (safeHref) {
        const a = document.createElement('a');
        a.href = safeHref;
        a.className = 'rich-inline-link';
        a.rel = 'noopener noreferrer';
        a.target = '_blank';
        container.appendChild(a);
        container = a;
      }
    }
    if (run.bold) {
      const strong = document.createElement('strong');
      container.appendChild(strong);
      container = strong;
    }
    if (run.italic) {
      const em = document.createElement('em');
      container.appendChild(em);
      container = em;
    }
    if (run.underline) {
      const u = document.createElement('u');
      container.appendChild(u);
      container = u;
    }
    appendTextSegments(container, run.text);
  });

  if (allowNewline && text.endsWith('\n')) {
    rootEl.appendChild(document.createElement('br'));
  }
}

function findWordBoundsAt(text, offset) {
  if (!text) return null;
  const clamped = Math.max(0, Math.min(text.length, offset));
  const isWordChar = (ch) => Boolean(ch) && !/\s/.test(ch);
  let idx = clamped;
  if (idx === text.length || !isWordChar(text[idx])) {
    if (idx > 0 && isWordChar(text[idx - 1])) {
      idx -= 1;
    } else {
      return null;
    }
  }
  let start = idx;
  while (start > 0 && isWordChar(text[start - 1])) start -= 1;
  let end = idx + 1;
  while (end < text.length && isWordChar(text[end])) end += 1;
  return start < end ? { start, end } : null;
}

const RichTextBlock = forwardRef(function RichTextBlock(
  {
    blockUuid,
    value = '',
    richRuns = null,
    className = '',
    placeholder = '',
    allowNewline = true,
    onUpdateRichText,
    onSlashTrigger,
    onMentionTrigger,
    onEnter,
    onSelectionStateChange,
    onOpenLinkPopover,
    'aria-label': ariaLabel,
  },
  ref
) {
  const elRef = useRef(null);
  const lastSyncedSigRef = useRef(null);
  const prevTextRef = useRef(value || '');
  const desiredSelectionRef = useRef(null);
  const pendingMarksRef = useRef(null);

  useImperativeHandle(ref, () => ({
    focusRange(start, end) {
      const el = elRef.current;
      if (!el) return null;
      el.focus({ preventScroll: true });
      setSelectionOffsets(el, start, end);
      return getSafeSelectionRect(el, { start, end });
    },
  }));

  useLayoutEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const incomingText = typeof value === 'string' ? value : '';
    const incomingSig = makeRichSignature(incomingText, richRuns);
    prevTextRef.current = incomingText;

    if (lastSyncedSigRef.current !== incomingSig) {
      const isFocused = document.activeElement === el;
      const saved = desiredSelectionRef.current || (isFocused ? getSelectionOffsets(el) : null);
      renderRunsToElement(el, incomingText, richRuns, allowNewline);
      lastSyncedSigRef.current = incomingSig;

      if (desiredSelectionRef.current || (isFocused && saved)) {
        const target = desiredSelectionRef.current || saved;
        if (desiredSelectionRef.current?.forceFocus && !isFocused) {
          el.focus({ preventScroll: true });
        }
        setSelectionOffsets(el, target.start, target.end);
      }
      desiredSelectionRef.current = null;
    } else if (desiredSelectionRef.current) {
      const target = desiredSelectionRef.current;
      if (target.forceFocus && document.activeElement !== el) {
        el.focus({ preventScroll: true });
      }
      setSelectionOffsets(el, target.start, target.end);
      desiredSelectionRef.current = null;
    }
  }, [value, richRuns, allowNewline]);

  const notifySelection = () => {
    if (!onSelectionStateChange || !isDesktopFormattingActive()) return;
    const el = elRef.current;
    if (!el || document.activeElement !== el) return;
    const offsets = getSelectionOffsets(el);
    if (!offsets) {
      onSelectionStateChange(null);
      return;
    }

    if (offsets.end > offsets.start) {
      const rect = getSafeSelectionRect(el, offsets);
      const formats = getFormattingAtRange(value, richRuns, offsets.start, offsets.end);
      onSelectionStateChange({
        blockUuid,
        selStart: offsets.start,
        selEnd: offsets.end,
        rect,
        formats,
      });
      return;
    }

    const linkBounds = findHyperlinkBoundsAt(value, richRuns, offsets.start);
    if (linkBounds) {
      const rect = getSafeSelectionRect(el, offsets);
      const formats = getFormattingAtRange(value, richRuns, linkBounds.start, linkBounds.end);
      onSelectionStateChange({
        blockUuid,
        selStart: linkBounds.start,
        selEnd: linkBounds.end,
        rect,
        formats,
        fromLinkClick: true,
      });
      return;
    }

    onSelectionStateChange(null);
  };

  const handleInput = () => {
    const el = elRef.current;
    if (!el) return;
    const { plainText, richRuns: extractedRuns } = extractRunsFromElement(el, allowNewline);
    if (!plainText && el.firstChild) {
      el.textContent = '';
    }

    let nextRuns = extractedRuns;
    const prevPlain = prevTextRef.current;
    const offsetsAfter = getSelectionOffsets(el);

    if (
      pendingMarksRef.current &&
      offsetsAfter &&
      plainText.length > prevPlain.length
    ) {
      const addedLen = plainText.length - prevPlain.length;
      const insStart = Math.max(0, offsetsAfter.end - addedLen);
      const applied = applyMarksToRange(
        plainText,
        extractedRuns,
        insStart,
        insStart + addedLen,
        pendingMarksRef.current
      );
      nextRuns = applied.richRuns;
      desiredSelectionRef.current = {
        start: offsetsAfter.end,
        end: offsetsAfter.end,
      };
    } else {
      lastSyncedSigRef.current = makeRichSignature(plainText, nextRuns);
    }

    prevTextRef.current = plainText;
    onUpdateRichText?.(plainText, nextRuns, { immediate: false });

    if (plainText === '/' && onSlashTrigger) {
      onSlashTrigger(el);
    } else if (plainText.endsWith('@') && onMentionTrigger) {
      onMentionTrigger(el);
    }

    if (isDesktopFormattingActive()) {
      onSelectionStateChange?.(null);
    }
  };

  const applyShortcutFormat = (formatKey) => {
    const el = elRef.current;
    if (!el) return;
    const offsets = getSelectionOffsets(el);
    if (!offsets) return;

    if (offsets.start === offsets.end) {
      const base =
        pendingMarksRef.current ||
        getFormattingAtRange(value, richRuns, offsets.start, offsets.end);
      pendingMarksRef.current = {
        ...base,
        [formatKey]: !base[formatKey],
      };
      return;
    }

    pendingMarksRef.current = null;
    const res = toggleRunFormat(value, richRuns, offsets.start, offsets.end, formatKey);
    desiredSelectionRef.current = {
      start: offsets.start,
      end: offsets.end,
      forceFocus: true,
    };
    onUpdateRichText?.(res.text, res.richRuns, { immediate: true });

    if (isDesktopFormattingActive()) {
      const rect = getSafeSelectionRect(el, offsets);
      const formats = getFormattingAtRange(res.text, res.richRuns, offsets.start, offsets.end);
      onSelectionStateChange?.({
        blockUuid,
        selStart: offsets.start,
        selEnd: offsets.end,
        rect,
        formats,
      });
    }
  };

  const handleKeyDown = (e) => {
    if (e.isComposing) return;

    const desktop = isDesktopFormattingActive();
    const mod = e.metaKey || e.ctrlKey;
    const lowerKey = typeof e.key === 'string' ? e.key.toLowerCase() : '';

    if (desktop && mod && !e.altKey && !e.shiftKey) {
      if (lowerKey === 'b' || lowerKey === 'i' || lowerKey === 'u') {
        e.preventDefault();
        e.stopPropagation();
        applyShortcutFormat(lowerKey === 'b' ? 'bold' : lowerKey === 'i' ? 'italic' : 'underline');
        return;
      }
      if (lowerKey === 'k') {
        e.preventDefault();
        e.stopPropagation();
        const el = elRef.current;
        if (!el) return;
        const offsets = getSelectionOffsets(el) || { start: 0, end: 0 };
        let selStart = offsets.start;
        let selEnd = offsets.end;
        if (selStart === selEnd) {
          const linkBounds = findHyperlinkBoundsAt(value, richRuns, selStart);
          if (linkBounds) {
            selStart = linkBounds.start;
            selEnd = linkBounds.end;
          } else {
            const wordBounds = findWordBoundsAt(value, selStart);
            if (wordBounds) {
              selStart = wordBounds.start;
              selEnd = wordBounds.end;
              setSelectionOffsets(el, selStart, selEnd);
            }
          }
        }
        const rect = getSafeSelectionRect(el, { start: selStart, end: selEnd });
        const formats = getFormattingAtRange(value, richRuns, selStart, selEnd);
        onOpenLinkPopover?.({
          blockUuid,
          selStart,
          selEnd,
          rect,
          formats,
        });
        return;
      }
    }

    if (e.key === 'Enter') {
      if (onEnter && !e.shiftKey) {
        e.preventDefault();
        onEnter(e);
        return;
      }
      e.preventDefault();
      if (!allowNewline) return;
      const el = elRef.current;
      const offsets = (el && getSelectionOffsets(el)) || { start: value.length, end: value.length };
      const activeCaretMarks =
        pendingMarksRef.current ||
        cleanRunMarks(getFormattingAtRange(value, richRuns, offsets.start, offsets.end));
      const res = spliceRunsForReplacement(
        value,
        richRuns,
        offsets.start,
        offsets.end,
        '\n',
        hasAnyMarks(activeCaretMarks) ? activeCaretMarks : null
      );
      desiredSelectionRef.current = {
        start: offsets.start + 1,
        end: offsets.start + 1,
        forceFocus: true,
      };
      onUpdateRichText?.(res.text, res.richRuns, { immediate: true });
      return;
    }

    if (
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight' ||
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown' ||
      e.key === 'Home' ||
      e.key === 'End'
    ) {
      pendingMarksRef.current = null;
    }
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const el = elRef.current;
    if (!el) return;
    const rawPlain = e.clipboardData?.getData('text/plain') || '';
    const pasted = allowNewline
      ? rawPlain.replace(/\r\n?/g, '\n')
      : rawPlain.replace(/\r?\n+/g, ' ');
    const offsets = getSelectionOffsets(el) || { start: value.length, end: value.length };
    const override = pendingMarksRef.current ? cleanRunMarks(pendingMarksRef.current) : null;
    const res = spliceRunsForReplacement(
      value,
      richRuns,
      offsets.start,
      offsets.end,
      pasted,
      override
    );
    pendingMarksRef.current = null;
    const caretEnd = offsets.start + pasted.length;
    desiredSelectionRef.current = { start: caretEnd, end: caretEnd, forceFocus: true };
    onUpdateRichText?.(res.text, res.richRuns, { immediate: true });
  };

  const handleClick = (e) => {
    const anchor = e.target?.closest?.('a');
    if (anchor) {
      e.preventDefault();
    }
    notifySelection();
  };

  return (
    <div
      ref={elRef}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline={allowNewline ? 'true' : 'false'}
      aria-label={ariaLabel}
      data-placeholder={placeholder}
      data-rich-block={blockUuid}
      className={`rich-editable ${className}`}
      onInput={handleInput}
      onKeyDown={handleKeyDown}
      onKeyUp={notifySelection}
      onMouseUp={notifySelection}
      onSelect={notifySelection}
      onClick={handleClick}
      onPaste={handlePaste}
      onBlur={() => {
        pendingMarksRef.current = null;
      }}
    />
  );
});

export default RichTextBlock;
