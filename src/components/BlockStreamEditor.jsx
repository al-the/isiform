import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Plus,
  Trash2,
  GripVertical,
  Search,
  GitBranch,
  Calculator,
  Link2,
  ShieldCheck,
  Columns,
  EyeOff,
  Copy,
  ArrowUp,
  ArrowDown,
  Lock,
  Upload,
  Calendar,
  Clock,
  PenTool,
  X,
  Bold,
  Italic,
  Underline,
  ExternalLink,
  Unlink,
  Check,
  AlignLeft,
  AlignCenter,
} from 'lucide-react';
import {
  SLASH_CATALOG,
  OPTION_BLOCK_TYPES,
  instantiateCatalogItem,
  normalizeBlockStream,
  buildWidgetUnits,
  layoutUnitsIntoRows,
  listReferenceableFields,
  createBlock,
  createUuid,
  createShortId,
  OPERATOR_LABELS,
  getOperatorsForWidgetType,
  parseEmbedMedia,
  isAlignableBlock,
  normalizeBlockAlign,
} from '../../shared/engine.js';
import {
  toggleRunFormat,
  applyHyperlinkToRange,
  getFormattingAtRange,
  spliceRunsForReplacement,
  sanitizeHyperlinkUrl,
} from '../../shared/richText.js';
import LogicBlockEditor from './LogicBlockEditor.jsx';
import RichTextBlock, { isDesktopFormattingActive } from './RichTextBlock.jsx';

const SLASH_CATEGORIES = [
  'All',
  'Questions',
  'Layout blocks',
  'Embed blocks',
  'Advanced blocks',
  'Input blocks',
];

function useToolbarRovingFallback(toolbarRef, active) {
  useEffect(() => {
    if (!active) return undefined;
    const bar = toolbarRef.current;
    if (!bar || typeof HTMLElement === 'undefined' || 'focusGroup' in HTMLElement.prototype) {
      return undefined;
    }

    const getItems = () =>
      Array.from(bar.querySelectorAll('button')).filter(
        (el) => !el.disabled && el.getAttribute('hidden') === null
      );

    const items = getItems();
    if (items.length === 0) return undefined;

    items.forEach((btn, idx) => {
      btn.tabIndex = idx === 0 ? 0 : -1;
    });

    const onFocusIn = (e) => {
      const currentItems = getItems();
      const target = e.target?.closest?.('button');
      if (!target || !currentItems.includes(target)) return;
      currentItems.forEach((btn) => {
        btn.tabIndex = btn === target ? 0 : -1;
      });
    };

    const onKeyDown = (e) => {
      const currentItems = getItems();
      if (currentItems.length === 0) return;
      const target = e.target?.closest?.('button');
      const idx = currentItems.indexOf(target);
      if (idx === -1) return;

      const vertical = bar.getAttribute('aria-orientation') === 'vertical';
      const rtl = getComputedStyle(bar).direction === 'rtl';
      const steps = vertical
        ? { ArrowDown: 1, ArrowUp: -1 }
        : { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 };

      let nextIdx = -1;
      if (e.key in steps) {
        nextIdx = (idx + steps[e.key] + currentItems.length) % currentItems.length;
      } else if (e.key === 'Home') {
        nextIdx = 0;
      } else if (e.key === 'End') {
        nextIdx = currentItems.length - 1;
      }

      if (nextIdx !== -1) {
        e.preventDefault();
        currentItems[nextIdx].focus();
      }
    };

    bar.addEventListener('focusin', onFocusIn);
    bar.addEventListener('keydown', onKeyDown);
    return () => {
      bar.removeEventListener('focusin', onFocusIn);
      bar.removeEventListener('keydown', onKeyDown);
    };
  }, [toolbarRef, active]);
}

function MediaAlignToolbar({ align, label, onChange }) {
  const toolbarRef = useRef(null);
  useToolbarRovingFallback(toolbarRef, true);
  const isCentered = align === 'center';

  return (
    <div
      ref={toolbarRef}
      className="media-align-toolbar desktop-format-only"
      role="toolbar"
      aria-label={label}
      {...({ focusgroup: 'toolbar wrap' })}
    >
      <div role="group" aria-label={label} className="media-align-group">
        <button
          type="button"
          className={`selection-format-btn media-align-btn ${!isCentered ? 'active' : ''}`}
          aria-label="Align left"
          title="Align left"
          aria-pressed={!isCentered}
          onClick={(e) => {
            e.stopPropagation();
            onChange('left');
          }}
        >
          <AlignLeft size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`selection-format-btn media-align-btn ${isCentered ? 'active' : ''}`}
          aria-label="Align center"
          title="Align center"
          aria-pressed={isCentered}
          onClick={(e) => {
            e.stopPropagation();
            onChange('center');
          }}
        >
          <AlignCenter size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function getSmartDefaultCondition(field) {
  if (!field) {
    return {
      id: createUuid(),
      kind: 'SINGLE',
      fieldUuid: '',
      operator: 'IS',
      valueType: 'LITERAL',
      value: '',
    };
  }
  const allowedOps = getOperatorsForWidgetType(field.widgetType);
  let operator = allowedOps[0] || 'IS';
  let value = '';
  if (field.options?.length > 0) {
    value = field.options[0].text || '';
  } else if (
    field.widgetType === 'INPUT_TEXT' ||
    field.widgetType === 'TEXTAREA' ||
    field.widgetType === 'INPUT_EMAIL' ||
    field.widgetType === 'INPUT_PHONE_NUMBER' ||
    field.widgetType === 'INPUT_LINK'
  ) {
    operator = 'IS_NOT_EMPTY';
    value = '';
  }
  return {
    id: createUuid(),
    kind: 'SINGLE',
    fieldUuid: field.uuid,
    operator,
    valueType: 'LITERAL',
    value,
  };
}

function summarizeLogicRule(block, refFields, units = []) {
  const conds = block.payload?.conditions || [];
  const actions = block.payload?.actions || [];
  const first = conds[0];
  let whenPart = 'Configure condition';
  if (first && first.fieldUuid) {
    const f = refFields.find((rf) => rf.uuid === first.fieldUuid);
    const fname = f ? f.label : 'Field';
    const op = OPERATOR_LABELS[first.operator] || first.operator || 'is';
    const val =
      first.operator === 'IS_EMPTY' || first.operator === 'IS_NOT_EMPTY'
        ? ''
        : first.valueType === 'FIELD_REFERENCE'
        ? ` @${refFields.find((rf) => rf.uuid === first.referenceFieldUuid)?.label || 'field'}`
        : ` "${first.value ?? ''}"`;
    whenPart = `${fname} ${op}${val}`;
    if (conds.length > 1) whenPart += ` (+${conds.length - 1})`;
  } else if (first && (first.kind === 'GROUP' || Array.isArray(first.conditions))) {
    whenPart = `(${first.conditions?.length || 0} grouped conditions)`;
    if (conds.length > 1) whenPart += ` (+${conds.length - 1})`;
  }

  const resolveTargetName = (targetId) => {
    const u = units.find(
      (item) =>
        item.groupUuid === targetId ||
        item.unitId === targetId ||
        item.allBlockUuids?.includes(targetId)
    );
    return u ? getUnitSummaryLabel(u) : '';
  };

  const thenPart =
    actions
      .map((a) => {
        if (a.type === 'SHOW_BLOCKS') {
          const list = (a.showBlocks || []).filter(Boolean);
          if (list.length === 0) return 'Show block (none)';
          if (list.length === 1) {
            const name = resolveTargetName(list[0]);
            return name ? `Show "${name}"` : 'Show 1 block';
          }
          return `Show ${list.length} blocks`;
        }
        if (a.type === 'HIDE_BLOCKS') {
          const list = (a.hideBlocks || []).filter(Boolean);
          if (list.length === 0) return 'Hide block (none)';
          if (list.length === 1) {
            const name = resolveTargetName(list[0]);
            return name ? `Hide "${name}"` : 'Hide 1 block';
          }
          return `Hide ${list.length} blocks`;
        }
        if (a.type === 'REQUIRE_ANSWER') {
          const f = refFields.find((rf) => rf.uuid === a.requireAnswer);
          return f ? `Require "${f.label}"` : 'Require answer';
        }
        if (a.type === 'CALCULATE') {
          const cf = refFields.find((rf) => rf.uuid === a.field);
          return cf ? `Calculate ${cf.label}` : 'Calculate';
        }
        if (a.type === 'JUMP_TO_PAGE') {
          return a.jumpToPage === 'THANK_YOU'
            ? 'Jump → Thank you'
            : `Jump → Page ${Number(a.jumpToPage || 0) + 1}`;
        }
        if (a.type === 'HIDE_BUTTON_TO_DISABLE_COMPLETION') return 'Disable submit';
        return a.type;
      })
      .join(', ') || 'No action';
  return `When ${whenPart} → ${thenPart}`;
}

function AutoGrow({ value, onChange, onKeyDown, className, placeholder, ...rest }) {
  const ref = React.useRef(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      className={className}
      placeholder={placeholder}
      value={value}
      onChange={onChange}
      onKeyDown={onKeyDown}
      aria-label={rest['aria-label']}
      style={{ resize: 'none', overflow: 'hidden', whiteSpace: 'pre-wrap', width: '100%' }}
    />
  );
}

function getUnitSummaryLabel(unit) {
  const title = unit.titleBlock?.payload?.text?.trim();
  if (title) return title;
  const b0 = unit.blocks?.[0];
  const txt = b0?.payload?.text?.trim();
  if (txt) return txt;
  const labels = {
    FORM_TITLE: 'Form title',
    PAGE_BREAK: b0?.payload?.isThankYouPage ? 'Thank you page' : 'Page break',
    IMAGE: b0?.payload?.caption?.trim() || 'Image',
    EMBED: 'Embed',
    EMBED_VIDEO: 'Video embed',
    EMBED_AUDIO: 'Audio embed',
    DIVIDER: 'Divider',
    CONDITIONAL_LOGIC: 'Conditional logic',
    CALCULATED_FIELDS: 'Calculated fields',
    HIDDEN_FIELDS: 'Hidden fields',
    REPEATABLE_TABLE: 'Repeatable table',
    YES_NO: 'Yes / No',
  };
  return labels[unit.widgetType] || String(unit.widgetType || 'Block').replaceAll('_', ' ').toLowerCase();
}

export default function BlockStreamEditor({
  blocks,
  formStatusLabel = 'Draft',
  isPublishedLive = false,
  e2eeEnabled = false,
  onChangeBlocks,
  onUndo,
  onRedo,
  onOpenEncryptionSettings,
}) {
  const [slashState, setSlashState] = useState(null);
  const [mentionState, setMentionState] = useState(null);
  const [contextUnitId, setContextUnitId] = useState(null);
  const [activeMobileUnitId, setActiveMobileUnitId] = useState(null);
  const [expandedSystemIds, setExpandedSystemIds] = useState(() => new Set());
  const [bottomComposer, setBottomComposer] = useState('');
  const [dragState, setDragState] = useState(null);
  const [recentlyMovedUnitId, setRecentlyMovedUnitId] = useState(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [selectionToolbar, setSelectionToolbar] = useState(null);

  const slashInputRef = useRef(null);
  const linkInputRef = useRef(null);
  const selectionToolbarRef = useRef(null);
  const unitElMapRef = useRef(new Map());

  useToolbarRovingFallback(
    selectionToolbarRef,
    Boolean(selectionToolbar && !selectionToolbar.linkMode)
  );
  const richBlockRefs = useRef(new Map());
  const dragPendingRef = useRef(null);
  const suppressMenuClickRef = useRef(false);
  const moveFlashTimerRef = useRef(null);
  const unitsRef = useRef([]);
  const relocateUnitRef = useRef(null);
  const onUndoRef = useRef(onUndo);
  onUndoRef.current = onUndo;
  const onRedoRef = useRef(onRedo);
  onRedoRef.current = onRedo;

  const units = useMemo(() => buildWidgetUnits(blocks), [blocks]);
  const rows = useMemo(() => layoutUnitsIntoRows(units), [units]);
  const refFields = useMemo(() => listReferenceableFields(blocks), [blocks]);

  unitsRef.current = units;

  const unitIndexMap = useMemo(() => {
    const m = new Map();
    units.forEach((u, idx) => m.set(u.unitId, idx));
    return m;
  }, [units]);

  const pagesCount = useMemo(
    () => blocks.filter((b) => b.type === 'PAGE_BREAK' && !b.payload?.isThankYouPage).length + 1,
    [blocks]
  );

  useEffect(() => {
    if (slashState && slashInputRef.current) slashInputRef.current.focus();
  }, [slashState]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (!e.target.closest('.context-menu') && !e.target.closest('.gutter-menu-trigger')) {
        setContextUnitId(null);
      }
      if (!e.target.closest('.slash-palette') && !e.target.closest('.slash-open-trigger')) {
        setSlashState(null);
        setMentionState(null);
      }
      if (
        !e.target.closest('.selection-format-popover') &&
        !e.target.closest('.rich-editable')
      ) {
        setSelectionToolbar(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Desktop-only Undo (Ctrl/Cmd+Z) & Redo (Ctrl/Cmd+Shift+Z or Ctrl+Y)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (!isDesktopFormattingActive() || e.isComposing) return;
      const target = e.target;
      if (target?.closest?.('.selection-format-popover')) return;
      const mod = e.metaKey || e.ctrlKey;
      if (!mod || e.altKey) return;
      const key = typeof e.key === 'string' ? e.key.toLowerCase() : '';

      const isUndo = !e.shiftKey && key === 'z';
      const isRedo =
        (e.shiftKey && key === 'z') || (e.ctrlKey && !e.metaKey && !e.shiftKey && key === 'y');

      if (isUndo && onUndoRef.current) {
        const handled = onUndoRef.current();
        if (handled) {
          e.preventDefault();
          setSlashState(null);
          setMentionState(null);
          setSelectionToolbar(null);
        }
      } else if (isRedo && onRedoRef.current) {
        const handled = onRedoRef.current();
        if (handled) {
          e.preventDefault();
          setSlashState(null);
          setMentionState(null);
          setSelectionToolbar(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  useEffect(() => {
    const computeDropTarget = (draggedUnitId, clientX, clientY) => {
      const currentUnits = unitsRef.current;
      let bestUnitId = null;
      let bestPlacement = 'after';
      let bestScore = Infinity;

      for (let i = 0; i < currentUnits.length; i += 1) {
        const u = currentUnits[i];
        if (u.unitId === draggedUnitId) continue;
        const el = unitElMapRef.current.get(u.unitId);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const midY = (rect.top + rect.bottom) / 2;
        const vertDist =
          clientY >= rect.top && clientY <= rect.bottom
            ? Math.abs(clientY - midY) * 0.25
            : Math.min(Math.abs(clientY - rect.top), Math.abs(clientY - rect.bottom)) + 40;
        const horizPenalty =
          clientX >= rect.left && clientX <= rect.right
            ? 0
            : Math.min(Math.abs(clientX - rect.left), Math.abs(clientX - rect.right)) * 0.35;
        const score = vertDist + horizPenalty;
        if (score < bestScore) {
          bestScore = score;
          bestUnitId = u.unitId;
          bestPlacement = clientY < midY ? 'before' : 'after';
        }
      }
      return { targetUnitId: bestUnitId, placement: bestPlacement };
    };

    const onPointerMove = (e) => {
      const pending = dragPendingRef.current;
      if (!pending || e.pointerId !== pending.pointerId) return;

      const dist = Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY);
      const threshold = pending.isTouchHandle ? 4 : 6;
      if (!pending.started) {
        if (dist < threshold) return;
        pending.started = true;
        suppressMenuClickRef.current = true;
        setContextUnitId(null);
        setSlashState(null);
        setMentionState(null);
        document.body.classList.add('isiform-reordering');
      }

      if (e.cancelable) e.preventDefault();

      // Gentle edge auto-scrolling when dragging near top or bottom of viewport
      if (e.clientY < 76) {
        window.scrollBy(0, -10);
      } else if (e.clientY > window.innerHeight - 96) {
        window.scrollBy(0, 10);
      }

      const { targetUnitId, placement } = computeDropTarget(
        pending.unitId,
        e.clientX,
        e.clientY
      );
      pending.targetUnitId = targetUnitId;
      pending.placement = placement;

      setDragState({
        unitId: pending.unitId,
        label: pending.label,
        pointerX: e.clientX,
        pointerY: e.clientY,
        targetUnitId,
        placement,
      });
    };

    const finishDrag = (e, cancelled) => {
      const pending = dragPendingRef.current;
      if (!pending || (e && e.pointerId !== undefined && e.pointerId !== pending.pointerId)) {
        return;
      }
      dragPendingRef.current = null;
      document.body.classList.remove('isiform-reordering');
      setDragState(null);

      if (pending.started) {
        if (!cancelled && pending.targetUnitId && pending.targetUnitId !== pending.unitId) {
          const currentUnits = unitsRef.current;
          const fromIdx = currentUnits.findIndex((u) => u.unitId === pending.unitId);
          const targetIdx = currentUnits.findIndex((u) => u.unitId === pending.targetUnitId);
          if (fromIdx !== -1 && targetIdx !== -1) {
            const desiredSlot = pending.placement === 'before' ? targetIdx : targetIdx + 1;
            const destIdx = desiredSlot > fromIdx ? desiredSlot - 1 : desiredSlot;
            if (destIdx !== fromIdx) {
              relocateUnitRef.current?.(fromIdx, destIdx);
            }
          }
        }
        window.setTimeout(() => {
          suppressMenuClickRef.current = false;
        }, 0);
      }
    };

    const onPointerUp = (e) => finishDrag(e, false);
    const onPointerCancel = (e) => finishDrag(e, true);

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    return () => {
      document.body.classList.remove('isiform-reordering');
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (moveFlashTimerRef.current) clearTimeout(moveFlashTimerRef.current);
    };
  }, []);

  const filteredCatalog = useMemo(() => {
    if (!slashState) return [];
    const q = (slashState.query || '').trim().toLowerCase();
    return SLASH_CATALOG.filter((item) => {
      if (slashState.category !== 'All' && item.category !== slashState.category) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.includes(q))
      );
    });
  }, [slashState]);

  const commitBlocks = (nextRaw, options = { immediate: true }) =>
    onChangeBlocks(normalizeBlockStream(nextRaw), options);

  const updateBlockPayload = (uuid, patch, meta = { immediate: false }) => {
    commitBlocks(
      blocks.map((b) => (b.uuid === uuid ? { ...b, payload: { ...b.payload, ...patch } } : b)),
      { immediate: Boolean(meta?.immediate), blockUuid: uuid }
    );
  };

  const updateLayoutRichText = (uuid, nextText, nextRichRuns, meta = { immediate: false }) => {
    commitBlocks(
      blocks.map((b) => {
        if (b.uuid !== uuid) return b;
        const nextPayload = { ...b.payload, text: nextText };
        if (Array.isArray(nextRichRuns) && nextRichRuns.length > 0) {
          nextPayload.richRuns = nextRichRuns;
        } else {
          delete nextPayload.richRuns;
        }
        return { ...b, payload: nextPayload };
      }),
      { immediate: Boolean(meta?.immediate), blockUuid: uuid }
    );
  };

  const updateBlockAlign = (uuid, nextAlign) => {
    const normalized = normalizeBlockAlign(nextAlign);
    commitBlocks(
      blocks.map((b) => {
        if (b.uuid !== uuid) return b;
        const nextPayload = { ...b.payload };
        if (normalized === 'center') {
          nextPayload.align = 'center';
        } else {
          delete nextPayload.align;
        }
        return { ...b, payload: nextPayload };
      }),
      { immediate: true, blockUuid: uuid }
    );
  };

  const updateGroupPayload = (groupUuid, patch) => {
    commitBlocks(
      blocks.map((b) =>
        b.groupUuid === groupUuid ? { ...b, payload: { ...b.payload, ...patch } } : b
      ),
      { immediate: true }
    );
  };

  const toggleExpanded = (id) => {
    setExpandedSystemIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const lastBlockIndexOfUnit = (unit) => {
    const lastUuid = unit.allBlockUuids[unit.allBlockUuids.length - 1];
    return blocks.findIndex((b) => b.uuid === lastUuid);
  };

  // Group vs Atomic Deletion (EV-001, EV-003): Alt-click deletes only the single block; normal click deletes the whole unit
  const handleDeleteUnit = (e, unit) => {
    if (blocks.length <= 1) return;
    if (e.altKey) {
      const targetUuid = unit.titleBlock ? unit.titleBlock.uuid : unit.blocks[0]?.uuid;
      commitBlocks(blocks.filter((b) => b.uuid !== targetUuid));
      return;
    }
    const toRemove = new Set(unit.allBlockUuids);
    const remaining = blocks.filter((b) => !toRemove.has(b.uuid));
    commitBlocks(
      remaining.length > 0 ? remaining : [createBlock('FORM_TITLE', 'TEXT', { text: '' })]
    );
  };

  const openSlashMenuAt = (anchorEl, insertAfterIndex, replaceBlockUuid = null, initialQuery = '') => {
    const rect = anchorEl?.getBoundingClientRect?.() || { left: 220, bottom: 200 };
    const top = Math.min(window.innerHeight - 400, Math.max(20, rect.bottom + 6));
    const left = Math.min(window.innerWidth - 350, Math.max(16, rect.left));
    setSlashState({
      insertAfterIndex,
      replaceBlockUuid,
      query: initialQuery,
      category: 'All',
      highlight: 0,
      x: left,
      y: top,
    });
  };

  const focusAndScrollUnit = (unitId) => {
    setRecentlyMovedUnitId(unitId);
    if (moveFlashTimerRef.current) clearTimeout(moveFlashTimerRef.current);
    moveFlashTimerRef.current = setTimeout(() => setRecentlyMovedUnitId(null), 900);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const el = unitElMapRef.current.get(unitId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    });
  };

  const insertCatalogEntry = (item) => {
    if (!slashState) return;
    const instantiated = instantiateCatalogItem(item);
    // If inserting CONDITIONAL_LOGIC via slash menu, seed its first condition from available fields
    instantiated.forEach((b) => {
      if (b.type === 'CONDITIONAL_LOGIC' && refFields.length > 0) {
        const preferred =
          refFields.find((f) => f.options && f.options.length > 0) || refFields[0];
        b.payload = {
          ...b.payload,
          conditions: [getSmartDefaultCondition(preferred)],
        };
      }
    });
    const next = [...blocks];
    if (slashState.replaceBlockUuid) {
      const idx = next.findIndex((b) => b.uuid === slashState.replaceBlockUuid);
      if (idx !== -1) next.splice(idx, 1, ...instantiated);
      else next.push(...instantiated);
    } else {
      let pos = Math.min(next.length, Math.max(0, slashState.insertAfterIndex + 1));
      const anchor = next[slashState.insertAfterIndex];
      const anchorColList = anchor?.payload?.columnListUuid;
      if (anchorColList) {
        while (pos < next.length && next[pos]?.payload?.columnListUuid === anchorColList) {
          pos += 1;
        }
      }
      next.splice(pos, 0, ...instantiated);
    }
    // Auto-expand newly inserted logic/calc/hidden blocks so author can configure immediately
    let scrollTargetId = null;
    instantiated.forEach((b) => {
      if (
        b.type === 'CONDITIONAL_LOGIC' ||
        b.type === 'CALCULATED_FIELDS' ||
        b.type === 'HIDDEN_FIELDS'
      ) {
        setExpandedSystemIds((prev) => new Set(prev).add(b.uuid));
        scrollTargetId = b.uuid;
      }
    });
    setSlashState(null);
    setBottomComposer('');
    commitBlocks(next);
    if (scrollTargetId) focusAndScrollUnit(scrollTargetId);
  };

  const insertSiblingOptionAfter = (optionBlock) => {
    const idx = blocks.findIndex((b) => b.uuid === optionBlock.uuid);
    const sibling = createBlock(
      optionBlock.type,
      optionBlock.groupType,
      {
        text: '',
        isRequired: Boolean(optionBlock.payload?.isRequired),
        isHidden: Boolean(optionBlock.payload?.isHidden),
        columnListUuid: optionBlock.payload?.columnListUuid || null,
        columnUuid: optionBlock.payload?.columnUuid || null,
        columnRatio: optionBlock.payload?.columnRatio || 100,
      },
      { groupUuid: optionBlock.groupUuid }
    );
    const next = [...blocks];
    next.splice(idx + 1, 0, sibling);
    commitBlocks(next);
  };

  const removeSingleOptionBlock = (optionBlock, unit) => {
    if (unit.blocks.length <= 1) return;
    commitBlocks(blocks.filter((b) => b.uuid !== optionBlock.uuid));
  };

  const insertMentionToken = (targetBlockUuid, tokenExpr) => {
    const target = blocks.find((b) => b.uuid === targetBlockUuid);
    if (!target) return;
    const prevText = target.payload?.text || '';
    const cleanedLen = prevText.endsWith('@') ? prevText.length - 1 : prevText.length;
    const needsSpace = cleanedLen > 0 && !prevText.slice(0, cleanedLen).endsWith(' ');
    const inserted = `${needsSpace ? ' ' : ''}${tokenExpr}`;
    const res = spliceRunsForReplacement(
      prevText,
      target.payload?.richRuns || null,
      cleanedLen,
      prevText.length,
      inserted
    );
    updateLayoutRichText(targetBlockUuid, res.text, res.richRuns, { immediate: true });
    setMentionState(null);
  };

  // Context menu actions
  const toggleUnitRequired = (unit) => {
    const currentlyReq = unit.blocks.some((b) => Boolean(b.payload?.isRequired));
    updateGroupPayload(unit.groupUuid, { isRequired: !currentlyReq });
    setContextUnitId(null);
  };

  const toggleUnitHidden = (unit) => {
    const currentlyHidden =
      Boolean(unit.titleBlock?.payload?.isHidden) ||
      unit.blocks.every((b) => Boolean(b.payload?.isHidden));
    const targetSet = new Set(unit.allBlockUuids);
    commitBlocks(
      blocks.map((b) =>
        targetSet.has(b.uuid) ? { ...b, payload: { ...b.payload, isHidden: !currentlyHidden } } : b
      )
    );
    setContextUnitId(null);
  };

  const duplicateUnit = (unit) => {
    const newGroupUuid = createUuid();
    const stripColumnMeta = (payload = {}) => {
      const cleaned = { ...payload };
      delete cleaned.columnListUuid;
      delete cleaned.columnUuid;
      delete cleaned.columnRatio;
      return cleaned;
    };
    const clones = [];
    if (unit.titleBlock) {
      clones.push(
        createBlock('TITLE', unit.titleBlock.groupType, {
          ...stripColumnMeta(unit.titleBlock.payload),
          text: `${unit.titleBlock.payload?.text || 'Question'} (copy)`,
        })
      );
    }
    unit.blocks.forEach((b) => {
      const nextPayload = stripColumnMeta(b.payload);
      if ((b.type === 'HIDDEN_FIELDS' || b.type === 'CALCULATED_FIELDS') && Array.isArray(nextPayload.fields)) {
        nextPayload.fields = nextPayload.fields.map((f) => ({ ...f, uuid: createUuid() }));
      }
      if (b.type === 'CONDITIONAL_LOGIC') {
        if (Array.isArray(nextPayload.conditions)) {
          nextPayload.conditions = nextPayload.conditions.map((c) => ({ ...c, id: createUuid() }));
        }
        if (Array.isArray(nextPayload.actions)) {
          nextPayload.actions = nextPayload.actions.map((a) => ({ ...a, id: createUuid() }));
        }
      }
      clones.push(createBlock(b.type, b.groupType, nextPayload, { groupUuid: newGroupUuid }));
    });
    let pos = lastBlockIndexOfUnit(unit) + 1;
    if (unit.columnListUuid) {
      while (pos < blocks.length && blocks[pos]?.payload?.columnListUuid === unit.columnListUuid) {
        pos += 1;
      }
    }
    const next = [...blocks];
    next.splice(pos, 0, ...clones);
    commitBlocks(next);
    setContextUnitId(null);
  };

  const stripColumnPayload = (block) => {
    if (!block?.payload?.columnListUuid && !block?.payload?.columnUuid) return block;
    const cleaned = { ...block.payload };
    delete cleaned.columnListUuid;
    delete cleaned.columnUuid;
    delete cleaned.columnRatio;
    return { ...block, payload: cleaned };
  };

  const relocateUnit = (fromIndex, targetIdx, options = {}) => {
    const clampedTarget = Math.max(0, Math.min(units.length - 1, targetIdx));
    if (fromIndex < 0 || fromIndex >= units.length || fromIndex === clampedTarget) return;

    const copy = [...units];
    const [moved] = copy.splice(fromIndex, 1);

    // Avoid splitting another intact multi-column row if inserting between its columns
    let finalTarget = clampedTarget;
    const prevU = copy[finalTarget - 1];
    const nextU = copy[finalTarget];
    if (
      prevU?.columnListUuid &&
      nextU?.columnListUuid &&
      prevU.columnListUuid === nextU.columnListUuid &&
      prevU.columnListUuid !== moved.columnListUuid
    ) {
      finalTarget = finalTarget > fromIndex ? finalTarget + 1 : finalTarget - 1;
      finalTarget = Math.max(0, Math.min(copy.length, finalTarget));
    }

    // Check whether this is a side-by-side swap inside the same 2-column row
    const sameColNeighbor =
      moved.columnListUuid &&
      ((copy[finalTarget - 1]?.columnListUuid === moved.columnListUuid) ||
        (copy[finalTarget]?.columnListUuid === moved.columnListUuid));

    const movedColList = moved.columnListUuid;
    const movedForInsert =
      movedColList && !sameColNeighbor
        ? {
            ...moved,
            columnListUuid: null,
            columnUuid: null,
            titleBlock: moved.titleBlock ? stripColumnPayload(moved.titleBlock) : null,
            blocks: moved.blocks.map(stripColumnPayload),
          }
        : moved;

    copy.splice(finalTarget, 0, movedForInsert);

    // If removing moved from a column row left a single orphan column, make that orphan full width
    const remainingColCounts = new Map();
    copy.forEach((u) => {
      if (u.columnListUuid) {
        remainingColCounts.set(u.columnListUuid, (remainingColCounts.get(u.columnListUuid) || 0) + 1);
      }
    });

    const flat = [];
    copy.forEach((u) => {
      const shouldCleanOrphan = u.columnListUuid && remainingColCounts.get(u.columnListUuid) <= 1;
      if (u.titleBlock) {
        flat.push(shouldCleanOrphan ? stripColumnPayload(u.titleBlock) : u.titleBlock);
      }
      u.blocks.forEach((b) => {
        flat.push(shouldCleanOrphan ? stripColumnPayload(b) : b);
      });
    });

    commitBlocks(flat);
    setContextUnitId(null);
    setActiveMobileUnitId(moved.unitId);

    setRecentlyMovedUnitId(moved.unitId);
    if (moveFlashTimerRef.current) clearTimeout(moveFlashTimerRef.current);
    moveFlashTimerRef.current = setTimeout(() => setRecentlyMovedUnitId(null), 520);

    setLiveAnnouncement(
      `Moved ${getUnitSummaryLabel(moved)} to position ${finalTarget + 1} of ${copy.length}.`
    );

    requestAnimationFrame(() => {
      const el = unitElMapRef.current.get(moved.unitId);
      if (el) {
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        if (options.focusMode === 'grip') {
          const grip = el.querySelector(options.gripSelector || '.drag-handle');
          grip?.focus({ preventScroll: true });
        } else if (options.focusMode === 'keep' && options.activeEl?.isConnected) {
          options.activeEl.focus({ preventScroll: true });
        }
      }
    });
  };

  relocateUnitRef.current = relocateUnit;

  const moveUnit = (unitIndex, dir, options) => {
    relocateUnit(unitIndex, unitIndex + dir, options);
  };

  const startDragPointer = (e, unit, isTouchHandle = false) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    dragPendingRef.current = {
      unitId: unit.unitId,
      label: getUnitSummaryLabel(unit),
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      started: false,
      isTouchHandle,
      targetUnitId: null,
      placement: 'after',
    };
  };

  const handleGripKeyDown = (e, unit, unitIndex, gripSelector = '.drag-handle') => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      moveUnit(unitIndex, -1, { focusMode: 'grip', gripSelector });
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      moveUnit(unitIndex, 1, { focusMode: 'grip', gripSelector });
    } else if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      relocateUnit(unitIndex, 0, { focusMode: 'grip', gripSelector });
    } else if (e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      relocateUnit(unitIndex, units.length - 1, { focusMode: 'grip', gripSelector });
    }
  };

  const handleUnitKeyDown = (e, unit, unitIndex) => {
    const isMoveUp =
      e.key === 'ArrowUp' &&
      (e.altKey || ((e.metaKey || e.ctrlKey) && e.shiftKey));
    const isMoveDown =
      e.key === 'ArrowDown' &&
      (e.altKey || ((e.metaKey || e.ctrlKey) && e.shiftKey));
    if (isMoveUp) {
      e.preventDefault();
      e.stopPropagation();
      moveUnit(unitIndex, -1, { focusMode: 'keep', activeEl: document.activeElement });
    } else if (isMoveDown) {
      e.preventDefault();
      e.stopPropagation();
      moveUnit(unitIndex, 1, { focusMode: 'keep', activeEl: document.activeElement });
    }
  };

  const pairSideBySide = (unitIndex, leftRatio = 50) => {
    const leftUnit = units[unitIndex];
    const rightUnit = units[unitIndex + 1];
    if (!leftUnit || !rightUnit || rightUnit.kind === 'PAGE_BREAK') return;
    const colListUuid = createUuid();
    const leftColUuid = createUuid();
    const rightColUuid = createUuid();
    const leftSet = new Set(leftUnit.allBlockUuids);
    const rightSet = new Set(rightUnit.allBlockUuids);

    commitBlocks(
      blocks.map((b) => {
        if (leftSet.has(b.uuid)) {
          return {
            ...b,
            payload: {
              ...b.payload,
              columnListUuid: colListUuid,
              columnUuid: leftColUuid,
              columnRatio: leftRatio,
            },
          };
        }
        if (rightSet.has(b.uuid)) {
          return {
            ...b,
            payload: {
              ...b.payload,
              columnListUuid: colListUuid,
              columnUuid: rightColUuid,
              columnRatio: 100 - leftRatio,
            },
          };
        }
        return b;
      })
    );
    setContextUnitId(null);
  };

  const unpairColumns = (unit) => {
    const targetColList = unit.columnListUuid;
    const unitSet = new Set(unit.allBlockUuids);
    commitBlocks(
      blocks.map((b) => {
        if (unitSet.has(b.uuid) || (targetColList && b.payload?.columnListUuid === targetColList)) {
          const cleaned = { ...b.payload };
          delete cleaned.columnListUuid;
          delete cleaned.columnUuid;
          delete cleaned.columnRatio;
          return { ...b, payload: cleaned };
        }
        return b;
      })
    );
    setContextUnitId(null);
  };

  const insertLogicBelowUnit = (unit) => {
    let pos = lastBlockIndexOfUnit(unit) + 1;
    if (unit.columnListUuid) {
      while (pos < blocks.length && blocks[pos]?.payload?.columnListUuid === unit.columnListUuid) {
        pos += 1;
      }
    }
    const matchingField = refFields.find((f) => f.uuid === unit.groupUuid) || refFields[0] || null;
    const logicBlock = createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
      logicalOperator: 'AND',
      conditions: [getSmartDefaultCondition(matchingField)],
      actions: [{ id: createUuid(), type: 'SHOW_BLOCKS', showBlocks: [] }],
    });
    const next = [...blocks];
    next.splice(pos, 0, logicBlock);
    setExpandedSystemIds((prev) => new Set(prev).add(logicBlock.uuid));
    commitBlocks(next);
    setContextUnitId(null);
    focusAndScrollUnit(logicBlock.uuid);
  };

  const insertLogicQuickAction = () => {
    // Insert before the first Thank You PAGE_BREAK so logic executes on the active form page, not after completion
    const thankYouIdx = blocks.findIndex(
      (b) => b.type === 'PAGE_BREAK' && Boolean(b.payload?.isThankYouPage)
    );
    const insertPos = thankYouIdx !== -1 ? thankYouIdx : blocks.length;
    const preferredField =
      refFields.find((f) => f.options && f.options.length > 0) || refFields[0] || null;
    const logicBlock = createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
      logicalOperator: 'AND',
      conditions: [getSmartDefaultCondition(preferredField)],
      actions: [{ id: createUuid(), type: 'SHOW_BLOCKS', showBlocks: [] }],
    });
    const next = [...blocks];
    next.splice(insertPos, 0, logicBlock);
    setExpandedSystemIds((prev) => new Set(prev).add(logicBlock.uuid));
    commitBlocks(next);
    focusAndScrollUnit(logicBlock.uuid);
  };

  const createCalculatedFieldBefore = (anchorBlockUuid) => {
    const varUuid = createUuid();
    const calcBlock = createBlock('CALCULATED_FIELDS', 'CALCULATED_FIELDS', {
      fields: [{ uuid: varUuid, name: 'score', type: 'NUMBER', initialValue: 0 }],
    });
    const idx = blocks.findIndex((b) => b.uuid === anchorBlockUuid);
    const next = [...blocks];
    if (idx !== -1) next.splice(idx, 0, calcBlock);
    else next.push(calcBlock);
    setExpandedSystemIds((prev) => new Set(prev).add(calcBlock.uuid));
    commitBlocks(next);
    return varUuid;
  };

  const addMatrixMember = (unit, memberType) => {
    const existing = unit.blocks.filter((b) => b.type === memberType);
    const lastIdx = lastBlockIndexOfUnit(unit);
    const newBlock = createBlock(
      memberType,
      'MATRIX',
      {
        text: memberType === 'MATRIX_ROW' ? `Row ${existing.length + 1}` : `Col ${existing.length + 1}`,
        index: existing.length,
      },
      { groupUuid: unit.groupUuid }
    );
    const next = [...blocks];
    next.splice(lastIdx + 1, 0, newBlock);
    commitBlocks(next);
  };

  const removeMatrixMember = (memberUuid, unit, memberType) => {
    const existing = unit.blocks.filter((b) => b.type === memberType);
    if (existing.length <= 1) return;
    commitBlocks(blocks.filter((b) => b.uuid !== memberUuid));
  };

  const handleTextWatch = (e, blockUuid, blockIndex, val) => {
    updateBlockPayload(blockUuid, { text: val }, { immediate: false });
    if (val === '/') {
      openSlashMenuAt(e.currentTarget, blockIndex, blockUuid, '');
    } else if (val.endsWith('@')) {
      const rect = e.currentTarget.getBoundingClientRect();
      setMentionState({
        targetBlockUuid: blockUuid,
        x: Math.min(window.innerWidth - 340, rect.left + 16),
        y: Math.min(window.innerHeight - 320, rect.bottom + 6),
      });
    }
  };

  const handleLayoutRichWatch = (anchorEl, blockUuid, blockIndex, nextText, nextRichRuns, meta) => {
    updateLayoutRichText(blockUuid, nextText, nextRichRuns, meta);
    if (nextText === '/' && anchorEl) {
      openSlashMenuAt(anchorEl, blockIndex, blockUuid, '');
    } else if (nextText.endsWith('@') && anchorEl) {
      const rect = anchorEl.getBoundingClientRect();
      setMentionState({
        targetBlockUuid: blockUuid,
        x: Math.min(window.innerWidth - 340, rect.left + 16),
        y: Math.min(window.innerHeight - 320, rect.bottom + 6),
      });
    }
  };

  const handleRichSelectionChange = (selInfo) => {
    if (!selInfo) {
      setSelectionToolbar((prev) => (prev?.linkMode ? prev : null));
      return;
    }
    setSelectionToolbar({
      ...selInfo,
      linkMode: false,
      urlDraft: selInfo.formats?.href || '',
      urlError: '',
    });
  };

  const handleOpenLinkPopover = (selInfo) => {
    if (!selInfo) return;
    if (selInfo.selStart === selInfo.selEnd && !selInfo.formats?.href) {
      setLiveAnnouncement('Select text first to add a hyperlink.');
      return;
    }
    setSelectionToolbar({
      ...selInfo,
      linkMode: true,
      urlDraft: selInfo.formats?.href || '',
      urlError: '',
    });
    requestAnimationFrame(() => {
      linkInputRef.current?.focus();
      linkInputRef.current?.select?.();
    });
  };

  const handleToolbarToggleFormat = (formatKey) => {
    if (!selectionToolbar) return;
    const { blockUuid, selStart, selEnd } = selectionToolbar;
    const b = blocks.find((item) => item.uuid === blockUuid);
    if (!b) return;
    const res = toggleRunFormat(
      b.payload?.text || '',
      b.payload?.richRuns || null,
      selStart,
      selEnd,
      formatKey
    );
    updateLayoutRichText(blockUuid, res.text, res.richRuns, { immediate: true });
    const nextFormats = getFormattingAtRange(res.text, res.richRuns, selStart, selEnd);
    setSelectionToolbar((prev) => (prev ? { ...prev, formats: nextFormats } : null));
    requestAnimationFrame(() => {
      richBlockRefs.current.get(blockUuid)?.focusRange(selStart, selEnd);
    });
  };

  const handleApplyHyperlink = (rawUrl) => {
    if (!selectionToolbar) return;
    const { blockUuid, selStart, selEnd } = selectionToolbar;
    const b = blocks.find((item) => item.uuid === blockUuid);
    if (!b) return;
    const res = applyHyperlinkToRange(
      b.payload?.text || '',
      b.payload?.richRuns || null,
      selStart,
      selEnd,
      rawUrl
    );
    if (res.error) {
      setSelectionToolbar((prev) => (prev ? { ...prev, urlError: res.error } : null));
      return;
    }
    updateLayoutRichText(blockUuid, res.text, res.richRuns, { immediate: true });
    setSelectionToolbar(null);
    requestAnimationFrame(() => {
      richBlockRefs.current.get(blockUuid)?.focusRange(selStart, selEnd);
    });
  };

  const handleToolbarSetAlign = (nextAlign) => {
    if (!selectionToolbar) return;
    const { blockUuid, selStart, selEnd } = selectionToolbar;
    updateBlockAlign(blockUuid, nextAlign);
    requestAnimationFrame(() => {
      const nextRect = richBlockRefs.current.get(blockUuid)?.focusRange(selStart, selEnd);
      if (nextRect) {
        setSelectionToolbar((prev) =>
          prev && prev.blockUuid === blockUuid ? { ...prev, rect: nextRect } : prev
        );
      }
    });
  };

  const renderUnit = (unit) => {
    const unitIndex = unitIndexMap.get(unit.unitId) ?? 0;
    const isMenuOpen = contextUnitId === unit.unitId;
    const isHidden =
      Boolean(unit.titleBlock?.payload?.isHidden) ||
      unit.blocks.every((b) => Boolean(b.payload?.isHidden));
    const isRequired = unit.blocks.some((b) => Boolean(b.payload?.isRequired));
    const lastIdx = lastBlockIndexOfUnit(unit);
    const b0 = unit.blocks[0];

    const isMobileActive = activeMobileUnitId === unit.unitId || isMenuOpen;
    const isDraggingThis = dragState?.unitId === unit.unitId;
    const isDropBefore =
      dragState?.targetUnitId === unit.unitId && dragState?.placement === 'before';
    const isDropAfter =
      dragState?.targetUnitId === unit.unitId && dragState?.placement === 'after';
    const isJustMoved = recentlyMovedUnitId === unit.unitId;

    return (
      <div
        key={unit.unitId}
        ref={(node) => {
          if (node) unitElMapRef.current.set(unit.unitId, node);
          else unitElMapRef.current.delete(unit.unitId);
        }}
        data-unit-id={unit.unitId}
        className={`unit-block ${isHidden ? 'is-hidden-default' : ''} ${
          isMobileActive ? 'is-mobile-active' : ''
        } ${isDraggingThis ? 'is-dragging' : ''} ${isDropBefore ? 'drop-before' : ''} ${
          isDropAfter ? 'drop-after' : ''
        } ${isJustMoved ? 'is-just-moved' : ''}`}
        onFocus={() => setActiveMobileUnitId(unit.unitId)}
        onClick={() => setActiveMobileUnitId(unit.unitId)}
        onKeyDown={(e) => handleUnitKeyDown(e, unit, unitIndex)}
      >
        {/* Desktop Whisper-Light Left Gutter */}
        <div className={`unit-gutter ${isMenuOpen ? 'is-open' : ''}`}>
          <button
            type="button"
            className="gutter-icon slash-open-trigger"
            title="Add block below (/)"
            aria-label="Add block below"
            onClick={(e) => openSlashMenuAt(e.currentTarget, lastIdx)}
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            className="gutter-icon danger"
            title="Click to delete the question group / Alt-click to delete this block"
            aria-label="Delete block"
            onClick={(e) => handleDeleteUnit(e, unit)}
          >
            <Trash2 size={13} />
          </button>
          <button
            type="button"
            className="gutter-icon gutter-menu-trigger drag-handle"
            title="Drag to move · Click for options · ↑/↓ keys to reorder"
            aria-label={`Reorder or open options for ${getUnitSummaryLabel(unit)}. Press Up or Down arrow to move.`}
            onPointerDown={(e) => startDragPointer(e, unit, false)}
            onKeyDown={(e) => handleGripKeyDown(e, unit, unitIndex, '.drag-handle')}
            onClick={() => {
              if (suppressMenuClickRef.current) {
                suppressMenuClickRef.current = false;
                return;
              }
              setContextUnitId(isMenuOpen ? null : unit.unitId);
            }}
          >
            <GripVertical size={14} />
          </button>
        </div>

        {/* Minimalist 6-Dot Context Popover (Bottom Sheet on Mobile) */}
        {isMenuOpen && (
          <div className="context-menu" role="menu">
            <div className="sheet-handle" />
            {(unit.kind === 'QUESTION_WIDGET' || unit.kind === 'INPUT_WIDGET') && (
              <button
                type="button"
                className="context-btn"
                onClick={() => toggleUnitRequired(unit)}
              >
                <span>Required</span>
                <strong>{isRequired ? 'Yes' : 'No'}</strong>
              </button>
            )}

            <button
              type="button"
              className="context-btn"
              onClick={() => toggleUnitHidden(unit)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <EyeOff size={13} /> Hide by default
              </span>
              <strong>{isHidden ? 'Yes' : 'No'}</strong>
            </button>

            {(unit.kind === 'QUESTION_WIDGET' || unit.kind === 'INPUT_WIDGET') && (
              <button
                type="button"
                className="context-btn"
                onClick={() => insertLogicBelowUnit(unit)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <GitBranch size={13} /> Add logic
                </span>
              </button>
            )}

            {unit.kind === 'STATIC_BLOCK' && b0 && isAlignableBlock(b0) && (
              <button
                type="button"
                className="context-btn desktop-format-only"
                onClick={() => {
                  const next = normalizeBlockAlign(b0.payload?.align) === 'center' ? 'left' : 'center';
                  updateBlockAlign(b0.uuid, next);
                  setContextUnitId(null);
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {normalizeBlockAlign(b0.payload?.align) === 'center' ? (
                    <AlignCenter size={13} aria-hidden="true" />
                  ) : (
                    <AlignLeft size={13} aria-hidden="true" />
                  )}
                  Alignment
                </span>
                <strong>{normalizeBlockAlign(b0.payload?.align) === 'center' ? 'Center' : 'Left'}</strong>
              </button>
            )}

            <div className="context-sep" />

            {!unit.columnListUuid &&
              units[unitIndex + 1] &&
              units[unitIndex + 1].kind !== 'PAGE_BREAK' && (
                <button
                  type="button"
                  className="context-btn"
                  onClick={() => pairSideBySide(unitIndex, 50)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Columns size={13} /> Side-by-side (2 columns)
                  </span>
                </button>
              )}

            {unit.columnListUuid && (
              <button
                type="button"
                className="context-btn"
                onClick={() => unpairColumns(unit)}
              >
                <span>Make full width</span>
              </button>
            )}

            <button type="button" className="context-btn" onClick={() => duplicateUnit(unit)}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Copy size={13} /> Duplicate
              </span>
            </button>

            <button
              type="button"
              className="context-btn"
              disabled={unitIndex === 0}
              onClick={() => moveUnit(unitIndex, -1)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <ArrowUp size={13} /> Move up
              </span>
              <span className="kbd-shortcut">Alt ↑</span>
            </button>

            <button
              type="button"
              className="context-btn"
              disabled={unitIndex >= units.length - 1}
              onClick={() => moveUnit(unitIndex, 1)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <ArrowDown size={13} /> Move down
              </span>
              <span className="kbd-shortcut">Alt ↓</span>
            </button>
          </div>
        )}

        {/* 1. PAGE_BREAK -> Minimalist hairline divider with centered chip */}
        {unit.kind === 'PAGE_BREAK' && b0 && (
          <div>
            <div className="doc-page-break">
              <button
                type="button"
                className="page-break-pill"
                onClick={() => toggleExpanded(b0.uuid)}
              >
                <span>
                  {b0.payload?.isThankYouPage
                    ? 'Thank you page'
                    : `Page ${(b0.payload?.index ?? 0) + 1} · ${b0.payload?.button?.label || 'Next'} →`}
                </span>
              </button>
            </div>
            {expandedSystemIds.has(b0.uuid) && (
              <div className="system-drawer">
                <div className="logic-condition-row" style={{ justifyContent: 'space-between' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 12.5 }}>Button label</span>
                    <input
                      type="text"
                      className="compact-input"
                      value={b0.payload?.button?.label || 'Next'}
                      onChange={(e) =>
                        updateBlockPayload(b0.uuid, {
                          button: { ...(b0.payload?.button || {}), label: e.target.value },
                        })
                      }
                    />
                    <label style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <input
                        type="checkbox"
                        checked={Boolean(b0.payload?.isThankYouPage)}
                        onChange={(e) =>
                          updateBlockPayload(b0.uuid, { isThankYouPage: e.target.checked })
                        }
                      />
                      Thank you screen
                    </label>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    onClick={() => toggleExpanded(b0.uuid)}
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 2. STATIC BLOCKS (Typography, Embeds, Collapsible Logic/Variables) */}
        {unit.kind === 'STATIC_BLOCK' && b0 && (() => {
          const bIdx = blocks.findIndex((x) => x.uuid === b0.uuid);
          const isCentered = normalizeBlockAlign(b0.payload?.align) === 'center';
          const alignClass = isCentered ? ' block-align-center' : '';
          if (b0.type === 'FORM_TITLE') {
            return (
              <RichTextBlock
                ref={(node) => {
                  if (node) richBlockRefs.current.set(b0.uuid, node);
                  else richBlockRefs.current.delete(b0.uuid);
                }}
                blockUuid={b0.uuid}
                aria-label="Form title"
                className={`bare-input title-h1-input${alignClass}`}
                placeholder="Form title"
                allowNewline={false}
                value={b0.payload?.text ?? ''}
                richRuns={b0.payload?.richRuns || null}
                onUpdateRichText={(nextText, nextRuns, meta) =>
                  handleLayoutRichWatch(null, b0.uuid, bIdx, nextText, nextRuns, meta)
                }
                onSelectionStateChange={handleRichSelectionChange}
                onOpenLinkPopover={handleOpenLinkPopover}
              />
            );
          }
          if (b0.type === 'HEADING_1' || b0.type === 'HEADING_2' || b0.type === 'HEADING_3') {
            const cls =
              b0.type === 'HEADING_1'
                ? 'heading-1-input'
                : b0.type === 'HEADING_2'
                ? 'heading-2-input'
                : 'heading-3-input';
            return (
              <RichTextBlock
                ref={(node) => {
                  if (node) richBlockRefs.current.set(b0.uuid, node);
                  else richBlockRefs.current.delete(b0.uuid);
                }}
                blockUuid={b0.uuid}
                aria-label={b0.type}
                className={`bare-input ${cls}${alignClass}`}
                placeholder={b0.type.replace('_', ' ').toLowerCase()}
                allowNewline={false}
                value={b0.payload?.text ?? ''}
                richRuns={b0.payload?.richRuns || null}
                onUpdateRichText={(nextText, nextRuns, meta) =>
                  handleLayoutRichWatch(null, b0.uuid, bIdx, nextText, nextRuns, meta)
                }
                onSelectionStateChange={handleRichSelectionChange}
                onOpenLinkPopover={handleOpenLinkPopover}
              />
            );
          }
          if (b0.type === 'TEXT' || b0.type === 'LABEL' || b0.type === 'TITLE') {
            const cls =
              b0.type === 'LABEL'
                ? 'caption-input'
                : b0.type === 'TITLE'
                ? 'question-prompt-input'
                : 'paragraph-input';
            return (
              <RichTextBlock
                ref={(node) => {
                  if (node) richBlockRefs.current.set(b0.uuid, node);
                  else richBlockRefs.current.delete(b0.uuid);
                }}
                blockUuid={b0.uuid}
                aria-label={b0.type}
                className={`bare-input ${cls}${alignClass}`}
                placeholder="Type '/' to insert blocks, or '@' to mention..."
                allowNewline={b0.type === 'TEXT'}
                value={b0.payload?.text ?? ''}
                richRuns={b0.payload?.richRuns || null}
                onUpdateRichText={(nextText, nextRuns, meta) =>
                  handleLayoutRichWatch(
                    richBlockRefs.current.get(b0.uuid)
                      ? document.querySelector(`[data-rich-block="${b0.uuid}"]`)
                      : null,
                    b0.uuid,
                    bIdx,
                    nextText,
                    nextRuns,
                    meta
                  )
                }
                onEnter={() => {
                  const next = [...blocks];
                  next.splice(bIdx + 1, 0, createBlock('TEXT', 'TEXT', { text: '' }));
                  commitBlocks(next, { immediate: true });
                }}
                onSelectionStateChange={handleRichSelectionChange}
                onOpenLinkPopover={handleOpenLinkPopover}
              />
            );
          }
          if (b0.type === 'DIVIDER') {
            return <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '8px 0' }} />;
          }
          if (b0.type === 'IMAGE') {
            const media = parseEmbedMedia(b0.payload?.url, 'IMAGE');
            return (
              <div className="editor-image-block">
                {media && (
                  <figure className={`embedded-figure${isCentered ? ' is-centered' : ''}`}>
                    <img
                      src={media.src}
                      alt={b0.payload.alt || 'Embedded image'}
                      referrerPolicy="no-referrer"
                      className="editor-image-preview"
                    />
                    {b0.payload?.caption && (
                      <figcaption className="embedded-figcaption">{b0.payload.caption}</figcaption>
                    )}
                  </figure>
                )}
                <div className="editor-image-controls">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '2 1 240px' }}>
                    <Link2 size={14} color="var(--fg-muted)" style={{ flexShrink: 0 }} />
                    <input
                      type="url"
                      className="doc-field-box"
                      placeholder="Paste image URL or /images/..."
                      value={b0.payload?.url ?? ''}
                      onChange={(e) => updateBlockPayload(b0.uuid, { url: e.target.value })}
                    />
                  </div>
                  <label className="btn btn-outline btn-xs" style={{ cursor: 'pointer', flexShrink: 0 }}>
                    <Upload size={12} /> Upload
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (file.size > 450 * 1024) {
                          setLiveAnnouncement('Please choose an image under 450 KB or paste an image URL.');
                          return;
                        }
                        const reader = new FileReader();
                        reader.onload = () => {
                          if (typeof reader.result === 'string') {
                            updateBlockPayload(b0.uuid, {
                              url: reader.result,
                              alt: b0.payload?.alt || file.name.replace(/\.[^.]+$/, ''),
                            });
                          }
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                  <MediaAlignToolbar
                    align={isCentered ? 'center' : 'left'}
                    label="Image alignment"
                    onChange={(next) => updateBlockAlign(b0.uuid, next)}
                  />
                </div>
                <div className="editor-image-controls">
                  <input
                    type="text"
                    className="doc-field-box"
                    style={{ flex: '1 1 180px' }}
                    placeholder="Caption (optional)"
                    value={b0.payload?.caption ?? ''}
                    onChange={(e) => updateBlockPayload(b0.uuid, { caption: e.target.value })}
                  />
                  <input
                    type="text"
                    className="doc-field-box"
                    style={{ flex: '1 1 180px' }}
                    placeholder="Alt text for accessibility (optional)"
                    value={b0.payload?.alt ?? ''}
                    onChange={(e) => updateBlockPayload(b0.uuid, { alt: e.target.value })}
                  />
                </div>
              </div>
            );
          }
          if (
            b0.type === 'EMBED' ||
            b0.type === 'EMBED_VIDEO' ||
            b0.type === 'EMBED_AUDIO'
          ) {
            const media = parseEmbedMedia(b0.payload?.url, b0.type);
            const isShortVideo =
              b0.type === 'EMBED_VIDEO' && /youtube\.com\/shorts\//i.test(String(b0.payload?.url || ''));
            const embedPlaceholder =
              b0.type === 'EMBED_VIDEO'
                ? 'Paste YouTube, Vimeo, Loom, or .mp4 URL...'
                : b0.type === 'EMBED_AUDIO'
                ? 'Paste audio URL (.mp3, .wav, .ogg)...'
                : 'Paste webpage embed URL (https://...)...';
            return (
              <div className="editor-image-block">
                {media && b0.type === 'EMBED_VIDEO' && (
                  <figure className={`embedded-figure${isCentered ? ' is-centered' : ''}`}>
                    {media.kind === 'video' ? (
                      <video
                        controls
                        src={media.src}
                        className="embedded-figure-video"
                      />
                    ) : (
                      <iframe
                        src={media.src}
                        title={b0.payload?.caption || 'Embedded video'}
                        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
                        referrerPolicy="strict-origin-when-cross-origin"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className={`embedded-figure-iframe${isShortVideo ? ' is-short' : ''}`}
                      />
                    )}
                    {b0.payload?.caption && (
                      <figcaption className="embedded-figcaption">{b0.payload.caption}</figcaption>
                    )}
                  </figure>
                )}
                {media && b0.type === 'EMBED_AUDIO' && (
                  <figure className="embedded-figure">
                    <audio controls src={media.src} style={{ width: '100%' }} />
                    {b0.payload?.caption && (
                      <figcaption className="embedded-figcaption">{b0.payload.caption}</figcaption>
                    )}
                  </figure>
                )}
                {media && b0.type === 'EMBED' && (
                  <iframe
                    src={media.src}
                    title="Embedded webpage"
                    sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
                    referrerPolicy="no-referrer"
                    style={{
                      width: '100%',
                      height: Number(b0.payload?.height) || 320,
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius-md)',
                    }}
                  />
                )}
                <div className="editor-image-controls">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      flex: b0.type === 'EMBED_VIDEO' ? '2 1 240px' : '2 1 260px',
                    }}
                  >
                    <Link2 size={14} color="var(--fg-muted)" style={{ flexShrink: 0 }} />
                    <input
                      type="url"
                      className="doc-field-box"
                      placeholder={embedPlaceholder}
                      value={b0.payload?.url ?? ''}
                      onChange={(e) => updateBlockPayload(b0.uuid, { url: e.target.value })}
                    />
                  </div>
                  {b0.type === 'EMBED' ? (
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--fg-muted)' }}>
                      Height
                      <input
                        type="number"
                        min={160}
                        max={900}
                        step={20}
                        className="compact-input"
                        style={{ width: 82 }}
                        value={b0.payload?.height ?? 320}
                        onChange={(e) =>
                          updateBlockPayload(b0.uuid, {
                            height: Math.max(160, Math.min(900, Number(e.target.value) || 320)),
                          })
                        }
                      />
                      px
                    </label>
                  ) : (
                    <input
                      type="text"
                      className="doc-field-box"
                      style={{ flex: b0.type === 'EMBED_VIDEO' ? '1 1 150px' : '1 1 180px' }}
                      placeholder="Caption (optional)"
                      value={b0.payload?.caption ?? ''}
                      onChange={(e) => updateBlockPayload(b0.uuid, { caption: e.target.value })}
                    />
                  )}
                  {b0.type === 'EMBED_VIDEO' && (
                    <MediaAlignToolbar
                      align={isCentered ? 'center' : 'left'}
                      label="Video alignment"
                      onChange={(next) => updateBlockAlign(b0.uuid, next)}
                    />
                  )}
                </div>
              </div>
            );
          }
          if (b0.type === 'CONDITIONAL_LOGIC') {
            const isOpen = expandedSystemIds.has(b0.uuid);
            return (
              <div>
                <button
                  type="button"
                  className="system-chip"
                  onClick={() => toggleExpanded(b0.uuid)}
                >
                  <GitBranch size={13} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {summarizeLogicRule(b0, refFields, units)}
                  </span>
                </button>
                {isOpen && (
                  <LogicBlockEditor
                    block={b0}
                    units={units}
                    refFields={refFields}
                    pagesCount={pagesCount}
                    onUpdatePayload={(nextPayload) => updateBlockPayload(b0.uuid, nextPayload)}
                    onCreateCalculatedField={() => createCalculatedFieldBefore(b0.uuid)}
                    onClose={() => toggleExpanded(b0.uuid)}
                  />
                )}
              </div>
            );
          }
          if (b0.type === 'CALCULATED_FIELDS') {
            const isOpen = expandedSystemIds.has(b0.uuid);
            const fields = b0.payload?.fields || [];
            const summary = fields.map((f) => `${f.name} = ${f.initialValue ?? 0}`).join(', ');
            return (
              <div>
                <button
                  type="button"
                  className="system-chip"
                  onClick={() => toggleExpanded(b0.uuid)}
                >
                  <Calculator size={13} />
                  <span>Calculated · {summary || 'Add variable'}</span>
                </button>
                {isOpen && (
                  <div className="system-drawer">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                      <span style={{ fontSize: 12, fontWeight: 600 }}>Calculated variables</span>
                      <div style={{ display: 'inline-flex', gap: 4 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() =>
                            updateBlockPayload(b0.uuid, {
                              fields: [
                                ...fields,
                                { uuid: createUuid(), name: `var_${fields.length + 1}`, type: 'NUMBER', initialValue: 0 },
                              ],
                            })
                          }
                        >
                          <Plus size={12} /> Variable
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() => {
                            const targetVar = fields[0]?.uuid || '';
                            const preferredField =
                              refFields.find((f) => f.fieldCategory === 'INPUT_FIELD') || refFields[0] || null;
                            const logicBlock = createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
                              logicalOperator: 'AND',
                              conditions: [getSmartDefaultCondition(preferredField)],
                              actions: [
                                {
                                  id: createUuid(),
                                  type: 'CALCULATE',
                                  field: targetVar,
                                  operator: 'ADDITION',
                                  valueType: 'LITERAL',
                                  value: 1,
                                },
                              ],
                            });
                            const pos = bIdx + 1;
                            const next = [...blocks];
                            next.splice(pos, 0, logicBlock);
                            setExpandedSystemIds((prev) => new Set(prev).add(logicBlock.uuid));
                            commitBlocks(next);
                            focusAndScrollUnit(logicBlock.uuid);
                          }}
                        >
                          <GitBranch size={12} /> Add rule
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() => toggleExpanded(b0.uuid)}
                        >
                          Done
                        </button>
                      </div>
                    </div>
                    {fields.map((cf, idx) => (
                      <div key={cf.uuid || idx} className="logic-condition-row">
                        <input
                          type="text"
                          className="compact-input"
                          placeholder="Variable name"
                          value={cf.name || ''}
                          onChange={(e) => {
                            const copy = [...fields];
                            copy[idx] = { ...cf, name: e.target.value };
                            updateBlockPayload(b0.uuid, { fields: copy });
                          }}
                        />
                        <select
                          className="compact-select"
                          value={cf.type || 'NUMBER'}
                          onChange={(e) => {
                            const copy = [...fields];
                            copy[idx] = {
                              ...cf,
                              type: e.target.value,
                              initialValue: e.target.value === 'TEXT' ? '' : 0,
                            };
                            updateBlockPayload(b0.uuid, { fields: copy });
                          }}
                        >
                          <option value="NUMBER">Number</option>
                          <option value="TEXT">Text</option>
                        </select>
                        <input
                          type={(cf.type || 'NUMBER') === 'NUMBER' ? 'number' : 'text'}
                          className="compact-input"
                          style={{ width: 96 }}
                          placeholder="Initial"
                          value={cf.initialValue ?? 0}
                          onChange={(e) => {
                            const copy = [...fields];
                            const raw = e.target.value;
                            copy[idx] = {
                              ...cf,
                              initialValue:
                                (cf.type || 'NUMBER') === 'NUMBER'
                                  ? raw === '' || raw === '-'
                                    ? raw
                                    : Number(raw)
                                  : raw,
                            };
                            updateBlockPayload(b0.uuid, { fields: copy });
                          }}
                        />
                        {fields.length > 1 && (
                          <button
                            type="button"
                            className="icon-btn"
                            title="Remove variable"
                            onClick={() =>
                              updateBlockPayload(b0.uuid, {
                                fields: fields.filter((_, i) => i !== idx),
                              })
                            }
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          }
          if (b0.type === 'HIDDEN_FIELDS') {
            const isOpen = expandedSystemIds.has(b0.uuid);
            const fields = b0.payload?.fields || [];
            const summary = fields.map((f) => `?${f.name}`).join(', ');
            return (
              <div>
                <button
                  type="button"
                  className="system-chip"
                  onClick={() => toggleExpanded(b0.uuid)}
                >
                  <Link2 size={13} />
                  <span>Hidden URL fields · {summary || 'Add param'}</span>
                </button>
                {isOpen && (
                  <div className="system-drawer">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 12, fontWeight: 600 }}>Hidden URL parameters</span>
                      <div style={{ display: 'inline-flex', gap: 4 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() =>
                            updateBlockPayload(b0.uuid, {
                              fields: [
                                ...fields,
                                { uuid: createUuid(), name: 'ref', defaultValue: '' },
                              ],
                            })
                          }
                        >
                          <Plus size={12} /> Param
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() => toggleExpanded(b0.uuid)}
                        >
                          Done
                        </button>
                      </div>
                    </div>
                    {fields.map((hf, idx) => (
                      <div key={hf.uuid || idx} className="logic-condition-row">
                        <input
                          type="text"
                          className="compact-input"
                          placeholder="utm_source"
                          value={hf.name || ''}
                          onChange={(e) => {
                            const copy = [...fields];
                            copy[idx] = { ...hf, name: e.target.value };
                            updateBlockPayload(b0.uuid, { fields: copy });
                          }}
                        />
                        <input
                          type="text"
                          className="compact-input"
                          placeholder="Fallback value"
                          value={hf.defaultValue ?? ''}
                          onChange={(e) => {
                            const copy = [...fields];
                            copy[idx] = { ...hf, defaultValue: e.target.value };
                            updateBlockPayload(b0.uuid, { fields: copy });
                          }}
                        />
                        {fields.length > 1 && (
                          <button
                            type="button"
                            className="icon-btn"
                            title="Remove parameter"
                            onClick={() =>
                              updateBlockPayload(b0.uuid, {
                                fields: fields.filter((_, i) => i !== idx),
                              })
                            }
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          }
          if (b0.type === 'CAPTCHA') {
            return (
              <span className="system-chip">
                <ShieldCheck size={13} /> Spam honeypot active (invisible bot guard)
              </span>
            );
          }
          return null;
        })()}

        {/* 3. WYSIWYG QUESTION & BARE INPUT WIDGETS */}
        {(unit.kind === 'QUESTION_WIDGET' || unit.kind === 'INPUT_WIDGET') && b0 && (() => {
          const wt = unit.widgetType;
          const titleIdx = unit.titleBlock
            ? blocks.findIndex((x) => x.uuid === unit.titleBlock.uuid)
            : -1;

          return (
            <div>
              {unit.titleBlock && (
                <div className="question-prompt-wrap">
                  <AutoGrow
                    aria-label="Question title"
                    className="bare-input question-prompt-input"
                    placeholder="Type a question..."
                    value={unit.titleBlock.payload?.text ?? ''}
                    onChange={(e) =>
                      handleTextWatch(e, unit.titleBlock.uuid, titleIdx, e.target.value)
                    }
                  />
                  {isRequired && (
                    <span className="req-star" title="Required">
                      *
                    </span>
                  )}
                  {isHidden && <span className="subtle-tag">Hidden</span>}
                </div>
              )}

              {/* Single-line text / email / phone / link / country inputs */}
              {(wt === 'INPUT_TEXT' ||
                wt === 'INPUT_EMAIL' ||
                wt === 'INPUT_PHONE_NUMBER' ||
                wt === 'INPUT_LINK' ||
                wt === 'RESPONDENT_COUNTRY') && (
                <input
                  type="text"
                  aria-label="Edit input placeholder"
                  className="doc-field-box"
                  value={b0.payload?.placeholder ?? ''}
                  placeholder={
                    wt === 'RESPONDENT_COUNTRY'
                      ? 'Select country...'
                      : 'Placeholder text (optional)'
                  }
                  onChange={(e) => updateBlockPayload(b0.uuid, { placeholder: e.target.value })}
                />
              )}

              {/* Number input with optional min/max bounds */}
              {wt === 'INPUT_NUMBER' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <input
                    type="text"
                    aria-label="Edit number placeholder"
                    className="doc-field-box"
                    value={b0.payload?.placeholder ?? ''}
                    placeholder="Number placeholder (optional)"
                    onChange={(e) => updateBlockPayload(b0.uuid, { placeholder: e.target.value })}
                  />
                  <div className="block-config-inline">
                    <label className="block-config-field">
                      <span>Min</span>
                      <input
                        type="number"
                        className="compact-input"
                        style={{ width: 78 }}
                        placeholder="Any"
                        value={b0.payload?.min ?? ''}
                        onChange={(e) =>
                          updateBlockPayload(b0.uuid, {
                            min: e.target.value === '' ? '' : Number(e.target.value),
                          })
                        }
                      />
                    </label>
                    <label className="block-config-field">
                      <span>Max</span>
                      <input
                        type="number"
                        className="compact-input"
                        style={{ width: 78 }}
                        placeholder="Any"
                        value={b0.payload?.max ?? ''}
                        onChange={(e) =>
                          updateBlockPayload(b0.uuid, {
                            max: e.target.value === '' ? '' : Number(e.target.value),
                          })
                        }
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* Date / Time preview boxes */}
              {(wt === 'INPUT_DATE' || wt === 'INPUT_TIME') && (
                <div className="doc-field-box doc-field-preview-row" aria-label={wt === 'INPUT_DATE' ? 'Date picker preview' : 'Time picker preview'}>
                  {wt === 'INPUT_DATE' ? (
                    <>
                      <Calendar size={14} color="var(--fg-muted)" />
                      <span>YYYY-MM-DD (calendar picker)</span>
                    </>
                  ) : (
                    <>
                      <Clock size={14} color="var(--fg-muted)" />
                      <span>HH:MM (time picker)</span>
                    </>
                  )}
                </div>
              )}

              {/* File Upload with accept & maxSizeMb controls */}
              {wt === 'FILE_UPLOAD' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="editor-upload-preview">
                    <Upload size={15} color="var(--fg-muted)" />
                    <span>
                      Respondents can upload files ({b0.payload?.accept || 'any format'} · max {b0.payload?.maxSizeMb || 10} MB)
                    </span>
                  </div>
                  <div className="block-config-inline">
                    <label className="block-config-field" style={{ flex: '1 1 180px' }}>
                      <span>Accepted</span>
                      <input
                        type="text"
                        className="compact-input"
                        style={{ flex: 1 }}
                        placeholder=".pdf,.png,.jpg,.docx"
                        value={b0.payload?.accept ?? '.pdf,.png,.jpg,.docx'}
                        onChange={(e) => updateBlockPayload(b0.uuid, { accept: e.target.value })}
                      />
                    </label>
                    <label className="block-config-field">
                      <span>Max MB</span>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        className="compact-input"
                        style={{ width: 72 }}
                        value={b0.payload?.maxSizeMb ?? 10}
                        onChange={(e) =>
                          updateBlockPayload(b0.uuid, {
                            maxSizeMb: Math.max(1, Math.min(100, Number(e.target.value) || 10)),
                          })
                        }
                      />
                    </label>
                  </div>
                  <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                    Maximum upload size is 10 MB per file.
                  </span>
                </div>
              )}

              {wt === 'TEXTAREA' && (
                <textarea
                  rows={3}
                  aria-label="Edit long answer placeholder"
                  className="doc-textarea"
                  value={b0.payload?.placeholder ?? ''}
                  placeholder="Placeholder text (optional)"
                  onChange={(e) => updateBlockPayload(b0.uuid, { placeholder: e.target.value })}
                />
              )}

              {/* Yes / No Toggle (inline editable pill labels) */}
              {wt === 'YES_NO' && (
                <div className="yesno-group">
                  <div className="yesno-btn yesno-edit-pill">
                    <input
                      type="text"
                      aria-label="Yes button label"
                      className="bare-input"
                      style={{ fontWeight: 500, fontSize: 14, width: 'auto', minWidth: 56 }}
                      value={b0.payload?.yesLabel ?? 'Yes'}
                      placeholder="Yes"
                      onChange={(e) => updateBlockPayload(b0.uuid, { yesLabel: e.target.value })}
                    />
                  </div>
                  <div className="yesno-btn yesno-edit-pill">
                    <input
                      type="text"
                      aria-label="No button label"
                      className="bare-input"
                      style={{ fontWeight: 500, fontSize: 14, width: 'auto', minWidth: 56 }}
                      value={b0.payload?.noLabel ?? 'No'}
                      placeholder="No"
                      onChange={(e) => updateBlockPayload(b0.uuid, { noLabel: e.target.value })}
                    />
                  </div>
                </div>
              )}

              {/* Repeatable Table */}
              {wt === 'REPEATABLE_TABLE' && (() => {
                const cols = Array.isArray(b0.payload?.columns) ? b0.payload.columns : [];
                const allowAdd = b0.payload?.allowAddRows !== false;
                return (
                  <div className="repeatable-table-box">
                    <table className="repeatable-table">
                      <thead>
                        <tr>
                          {cols.map((col, cIdx) => (
                            <th key={col.id || cIdx}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                <input
                                  type="text"
                                  aria-label={`Column ${cIdx + 1} header`}
                                  className="bare-input"
                                  style={{ fontWeight: 600, fontSize: 12.5 }}
                                  value={col.label || ''}
                                  placeholder={`Column ${cIdx + 1}`}
                                  onChange={(e) => {
                                    const nextCols = [...cols];
                                    nextCols[cIdx] = { ...col, label: e.target.value };
                                    updateBlockPayload(b0.uuid, { columns: nextCols });
                                  }}
                                />
                                {cols.length > 1 && (
                                  <button
                                    type="button"
                                    className="gutter-icon danger"
                                    title="Remove column"
                                    onClick={() =>
                                      updateBlockPayload(b0.uuid, {
                                        columns: cols.filter((_, i) => i !== cIdx),
                                      })
                                    }
                                  >
                                    ×
                                  </button>
                                )}
                              </div>
                            </th>
                          ))}
                          <th style={{ width: 92 }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() =>
                                updateBlockPayload(b0.uuid, {
                                  columns: [
                                    ...cols,
                                    {
                                      id: createShortId(5),
                                      label: `Column ${cols.length + 1}`,
                                      placeholder: '',
                                    },
                                  ],
                                })
                              }
                            >
                              + Col
                            </button>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          {cols.map((col, cIdx) => (
                            <td key={col.id || cIdx}>
                              <input
                                type="text"
                                className="table-cell-input"
                                value={col.placeholder || ''}
                                placeholder="Cell placeholder..."
                                onChange={(e) => {
                                  const nextCols = [...cols];
                                  nextCols[cIdx] = { ...col, placeholder: e.target.value };
                                  updateBlockPayload(b0.uuid, { columns: nextCols });
                                }}
                              />
                            </td>
                          ))}
                          <td />
                        </tr>
                      </tbody>
                    </table>
                    <div className="repeatable-table-footer" style={{ flexWrap: 'wrap', gap: 10 }}>
                      <label className="block-config-field">
                        <span>Min rows</span>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          className="compact-input"
                          style={{ width: 60, height: 28 }}
                          value={b0.payload?.minRows ?? 1}
                          onChange={(e) => {
                            const nextMin = Math.max(1, Math.min(20, Number(e.target.value) || 1));
                            const curMax = Number(b0.payload?.maxRows ?? 10);
                            updateBlockPayload(b0.uuid, {
                              minRows: nextMin,
                              maxRows: Math.max(nextMin, curMax),
                            });
                          }}
                        />
                      </label>
                      <label className="block-config-field">
                        <span>Max rows</span>
                        <input
                          type="number"
                          min={1}
                          max={50}
                          className="compact-input"
                          style={{ width: 60, height: 28 }}
                          value={b0.payload?.maxRows ?? 10}
                          onChange={(e) =>
                            updateBlockPayload(b0.uuid, {
                              maxRows: Math.max(
                                Number(b0.payload?.minRows ?? 1),
                                Math.min(50, Number(e.target.value) || 10)
                              ),
                            })
                          }
                        />
                      </label>
                      <label className="block-config-field" style={{ cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={allowAdd}
                          onChange={(e) =>
                            updateBlockPayload(b0.uuid, { allowAddRows: e.target.checked })
                          }
                        />
                        <span>Allow adding rows</span>
                      </label>
                    </div>
                  </div>
                );
              })()}

              {/* Sibling Option Lists (Multiple choice, Checkboxes, Dropdown, Multi-select, Ranking) */}
              {OPTION_BLOCK_TYPES.has(wt) && (
                <div className="doc-options-list">
                  {unit.blocks.map((opt, oIdx) => (
                    <div key={opt.uuid} className="doc-option-item">
                      {wt === 'MULTIPLE_CHOICE_OPTION' ? (
                        <span className="doc-radio-dot" />
                      ) : wt === 'RANKING_OPTION' || wt === 'DROPDOWN_OPTION' ? (
                        <span className="doc-rank-num">{oIdx + 1}</span>
                      ) : (
                        <span className="doc-checkbox-sq" />
                      )}
                      <input
                        type="text"
                        aria-label={`Option ${oIdx + 1}`}
                        className="bare-input"
                        style={{ fontSize: 14.5 }}
                        value={opt.payload?.text ?? ''}
                        placeholder={`Option ${oIdx + 1} (press Enter for next)`}
                        onChange={(e) => updateBlockPayload(opt.uuid, { text: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            insertSiblingOptionAfter(opt);
                          } else if (
                            e.key === 'Backspace' &&
                            !opt.payload?.text &&
                            unit.blocks.length > 1
                          ) {
                            e.preventDefault();
                            removeSingleOptionBlock(opt, unit);
                          }
                        }}
                      />
                      {unit.blocks.length > 1 && (
                        <button
                          type="button"
                          className="option-remove-btn"
                          title="Remove option"
                          aria-label={`Remove option ${oIdx + 1}`}
                          onClick={() => removeSingleOptionBlock(opt, unit)}
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>
                  ))}
                  <div>
                    <button
                      type="button"
                      className="quick-action-link"
                      style={{ marginTop: 2 }}
                      onClick={() =>
                        insertSiblingOptionAfter(unit.blocks[unit.blocks.length - 1])
                      }
                    >
                      <Plus size={12} /> Add option
                    </button>
                  </div>
                </div>
              )}

              {/* Linear Scale with editable min, max, and endpoint labels */}
              {wt === 'LINEAR_SCALE' && (() => {
                const min = Number(b0.payload?.min ?? 1);
                const max = Number(b0.payload?.max ?? 10);
                const nums = [];
                for (let n = min; n <= Math.min(min + 12, max); n += 1) nums.push(n);
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div className="scale-pills">
                      {nums.map((n) => (
                        <span
                          key={n}
                          className="scale-num-btn"
                          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                        >
                          {n}
                        </span>
                      ))}
                    </div>
                    <div className="block-config-inline">
                      <label className="block-config-field">
                        <span>From</span>
                        <select
                          aria-label="Scale minimum"
                          className="compact-select"
                          value={min}
                          onChange={(e) => {
                            const nextMin = Number(e.target.value);
                            updateBlockPayload(b0.uuid, {
                              min: nextMin,
                              max: Math.max(nextMin + 1, max),
                            });
                          }}
                        >
                          <option value={0}>0</option>
                          <option value={1}>1</option>
                        </select>
                      </label>
                      <label className="block-config-field">
                        <span>To</span>
                        <select
                          aria-label="Scale maximum"
                          className="compact-select"
                          value={max}
                          onChange={(e) =>
                            updateBlockPayload(b0.uuid, { max: Number(e.target.value) })
                          }
                        >
                          {[3, 4, 5, 6, 7, 8, 9, 10].map((v) => (
                            <option key={v} value={v}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </label>
                      <input
                        type="text"
                        aria-label="Low endpoint label"
                        className="compact-input"
                        style={{ flex: '1 1 120px' }}
                        placeholder="Low label (e.g. Not likely)"
                        value={b0.payload?.minLabel ?? ''}
                        onChange={(e) => updateBlockPayload(b0.uuid, { minLabel: e.target.value })}
                      />
                      <input
                        type="text"
                        aria-label="High endpoint label"
                        className="compact-input"
                        style={{ flex: '1 1 120px' }}
                        placeholder="High label (e.g. Very likely)"
                        value={b0.payload?.maxLabel ?? ''}
                        onChange={(e) => updateBlockPayload(b0.uuid, { maxLabel: e.target.value })}
                      />
                    </div>
                  </div>
                );
              })()}

              {/* Rating with editable star count */}
              {wt === 'RATING' && (() => {
                const maxStars = Number(b0.payload?.maxStars ?? 5);
                return (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                    <div style={{ display: 'inline-flex', gap: 6, fontSize: 22, color: 'var(--fg-faint)' }}>
                      {Array.from({ length: maxStars }).map((_, i) => (
                        <span key={i}>★</span>
                      ))}
                    </div>
                    <label className="block-config-field">
                      <span>Stars</span>
                      <select
                        aria-label="Maximum stars"
                        className="compact-select"
                        value={maxStars}
                        onChange={(e) =>
                          updateBlockPayload(b0.uuid, { maxStars: Number(e.target.value) })
                        }
                      >
                        {[3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                          <option key={n} value={n}>
                            {n} stars
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                );
              })()}

              {/* Signature (Draw pad + Type mode preview) */}
              {wt === 'SIGNATURE' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="editor-signature-preview">
                    <PenTool size={15} color="var(--fg-muted)" />
                    <span>Respondents can draw on a signature pad or type their full name</span>
                  </div>
                  <input
                    type="text"
                    aria-label="Typed signature placeholder"
                    className="doc-field-box"
                    value={b0.payload?.placeholder ?? ''}
                    placeholder="Type full name to sign"
                    onChange={(e) => updateBlockPayload(b0.uuid, { placeholder: e.target.value })}
                  />
                </div>
              )}

              {/* Payment (disabled) */}
              {wt === 'PAYMENT' && (
                <div className="doc-field-box" style={{ fontSize: 13, color: 'var(--fg-muted)' }}>
                  Payment block is currently disabled and cannot be edited. You may safely remove this block.
                </div>
              )}

              {/* Matrix (with full +Row, +Col, and remove controls) */}
              {wt === 'MATRIX' && (() => {
                const mRows = unit.blocks.filter((x) => x.type === 'MATRIX_ROW');
                const mCols = unit.blocks.filter((x) => x.type === 'MATRIX_COLUMN');
                return (
                  <div className="repeatable-table-box">
                    <table className="repeatable-table">
                      <thead>
                        <tr>
                          <th />
                          {mCols.map((c, cIdx) => (
                            <th key={c.uuid} style={{ textAlign: 'center' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 2, justifyContent: 'center' }}>
                                <input
                                  type="text"
                                  aria-label={`Matrix column ${cIdx + 1}`}
                                  className="bare-input"
                                  style={{ textAlign: 'center', fontWeight: 600, fontSize: 12.5 }}
                                  value={c.payload?.text ?? ''}
                                  placeholder={`Col ${cIdx + 1}`}
                                  onChange={(e) =>
                                    updateBlockPayload(c.uuid, { text: e.target.value })
                                  }
                                />
                                {mCols.length > 1 && (
                                  <button
                                    type="button"
                                    className="gutter-icon danger"
                                    title="Remove column"
                                    onClick={() => removeMatrixMember(c.uuid, unit, 'MATRIX_COLUMN')}
                                  >
                                    ×
                                  </button>
                                )}
                              </div>
                            </th>
                          ))}
                          <th style={{ width: 82 }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() => addMatrixMember(unit, 'MATRIX_COLUMN')}
                            >
                              + Col
                            </button>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {mRows.map((r, rIdx) => (
                          <tr key={r.uuid}>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                <input
                                  type="text"
                                  aria-label={`Matrix row ${rIdx + 1}`}
                                  className="bare-input"
                                  value={r.payload?.text ?? ''}
                                  placeholder={`Row ${rIdx + 1}`}
                                  onChange={(e) =>
                                    updateBlockPayload(r.uuid, { text: e.target.value })
                                  }
                                />
                                {mRows.length > 1 && (
                                  <button
                                    type="button"
                                    className="gutter-icon danger"
                                    title="Remove row"
                                    onClick={() => removeMatrixMember(r.uuid, unit, 'MATRIX_ROW')}
                                  >
                                    ×
                                  </button>
                                )}
                              </div>
                            </td>
                            {mCols.map((c) => (
                              <td key={c.uuid} style={{ textAlign: 'center' }}>
                                <span className="doc-radio-dot" style={{ display: 'inline-block' }} />
                              </td>
                            ))}
                            <td />
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="repeatable-table-footer">
                      <button
                        type="button"
                        className="btn btn-ghost btn-xs"
                        onClick={() => addMatrixMember(unit, 'MATRIX_ROW')}
                      >
                        <Plus size={12} /> Add row
                      </button>
                      <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                        {mRows.length} rows × {mCols.length} columns
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>
          );
        })()}

        {/* Mobile Touch Action Strip (Visible <= 768px when block is focused/tapped) */}
        {isMobileActive && (
          <div className="mobile-unit-bar">
            <div className="mobile-unit-group">
              <button
                type="button"
                className="mobile-unit-btn drag-handle-touch"
                aria-label={`Drag to move ${getUnitSummaryLabel(unit)}`}
                title="Drag to relocate"
                onPointerDown={(e) => startDragPointer(e, unit, true)}
                onKeyDown={(e) => handleGripKeyDown(e, unit, unitIndex, '.drag-handle-touch')}
                onClick={(e) => e.stopPropagation()}
              >
                <GripVertical size={15} />
              </button>
              <button
                type="button"
                className="mobile-unit-btn"
                aria-label="Move block up"
                disabled={unitIndex === 0}
                onClick={(e) => {
                  e.stopPropagation();
                  moveUnit(unitIndex, -1);
                }}
              >
                <ArrowUp size={15} />
              </button>
              <button
                type="button"
                className="mobile-unit-btn"
                aria-label="Move block down"
                disabled={unitIndex >= units.length - 1}
                onClick={(e) => {
                  e.stopPropagation();
                  moveUnit(unitIndex, 1);
                }}
              >
                <ArrowDown size={15} />
              </button>
            </div>

            <div className="mobile-unit-group">
              <button
                type="button"
                className="mobile-unit-btn slash-open-trigger"
                onClick={(e) => {
                  e.stopPropagation();
                  openSlashMenuAt(e.currentTarget, lastIdx);
                }}
              >
                <Plus size={14} /> Add
              </button>
              <button
                type="button"
                className="mobile-unit-btn gutter-menu-trigger"
                onClick={(e) => {
                  e.stopPropagation();
                  setContextUnitId(isMenuOpen ? null : unit.unitId);
                }}
              >
                Options
              </button>
              <button
                type="button"
                className="mobile-unit-btn danger"
                aria-label="Delete block"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteUnit(e, unit);
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="porcelain-stage">
      <div className="doc-page">
        {/* Serene Unboxed Document Metadata & Quick Actions Strip */}
        <div className="doc-meta-strip">
          <div className="meta-inline-list">
            <span className={isPublishedLive ? 'meta-status-live' : 'meta-status-draft'}>
              {formStatusLabel}
            </span>
            <span className="meta-sep">·</span>
            <span>{units.length} {units.length === 1 ? 'block' : 'blocks'}</span>
            {e2eeEnabled && (
              <>
                <span className="meta-sep">·</span>
                <span className="meta-status-e2ee" title="End-to-End Encrypted Storage Mode">
                  <Lock size={12} /> E2EE
                </span>
              </>
            )}
          </div>

          <div className="doc-quick-actions">
            <button
              type="button"
              className="quick-action-link slash-open-trigger"
              onClick={(e) => {
                const tyIdx = blocks.findIndex(
                  (b) => b.type === 'PAGE_BREAK' && Boolean(b.payload?.isThankYouPage)
                );
                const insertAfter = tyIdx > 0 ? tyIdx - 1 : blocks.length - 1;
                openSlashMenuAt(e.currentTarget, insertAfter);
              }}
            >
              <Plus size={13} /> Insert block
            </button>
            <button
              type="button"
              className="quick-action-link"
              onClick={insertLogicQuickAction}
            >
              <GitBranch size={13} /> Add logic
            </button>
            {onOpenEncryptionSettings && (
              <button
                type="button"
                className="quick-action-link"
                onClick={onOpenEncryptionSettings}
              >
                <Lock size={12} />
                {e2eeEnabled ? 'Encryption active' : 'Enable E2EE'}
              </button>
            )}
          </div>
        </div>

        {/* WYSIWYG 1D Stream with Live Multi-Column Rows */}
        <div className="editor-stream">
          {rows.map((row) => (
            <div
              key={row.rowId}
              className={`editor-row ${row.isMultiColumn ? 'is-multicol' : ''}`}
            >
              {row.columns.map((col) => (
                <div
                  key={col.columnId}
                  className="editor-col"
                  style={{ width: `${col.ratio}%` }}
                >
                  {col.units.map((u) => renderUnit(u))}
                </div>
              ))}
            </div>
          ))}
        </div>

        {/* Minimalist Bottom Composer Line */}
        <div style={{ marginTop: 32, paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}>
          <input
            type="text"
            id="doc-bottom-prompt"
            className="bare-input paragraph-input slash-open-trigger"
            placeholder="Type '/' to insert blocks"
            value={bottomComposer}
            onChange={(e) => {
              const v = e.target.value;
              setBottomComposer(v);
              if (v.startsWith('/')) {
                openSlashMenuAt(e.currentTarget, blocks.length - 1, null, v.slice(1));
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && bottomComposer.trim()) {
                e.preventDefault();
                commitBlocks([
                  ...blocks,
                  createBlock('TEXT', 'TEXT', { text: bottomComposer }),
                ]);
                setBottomComposer('');
              }
            }}
          />
        </div>

        {/* Floating Minimalist "/" Command Palette (Frosted Bottom Sheet on Mobile) */}
        {slashState && (
          <div
            className="slash-palette"
            style={{ left: slashState.x, top: slashState.y }}
            role="dialog"
            aria-label="Insert block menu"
          >
            <div className="sheet-handle" />
            <div className="slash-search">
              <Search size={15} color="var(--fg-muted)" />
              <input
                ref={slashInputRef}
                type="text"
                placeholder="Search blocks (e.g. email, table, yes/no, logic)..."
                value={slashState.query}
                onChange={(e) =>
                  setSlashState({ ...slashState, query: e.target.value, highlight: 0 })
                }
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setSlashState(null);
                    setBottomComposer('');
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSlashState((s) => ({
                      ...s,
                      highlight: Math.min(filteredCatalog.length - 1, s.highlight + 1),
                    }));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSlashState((s) => ({
                      ...s,
                      highlight: Math.max(0, s.highlight - 1),
                    }));
                  } else if (e.key === 'Enter' && filteredCatalog[slashState.highlight]) {
                    e.preventDefault();
                    insertCatalogEntry(filteredCatalog[slashState.highlight]);
                  }
                }}
              />
            </div>

            <div className="slash-tabs">
              {SLASH_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`slash-tab ${slashState.category === cat ? 'active' : ''}`}
                  onClick={() => setSlashState({ ...slashState, category: cat, highlight: 0 })}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="slash-items">
              {filteredCatalog.length === 0 ? (
                <div style={{ padding: 14, fontSize: 13, color: 'var(--fg-muted)' }}>
                  No matching blocks
                </div>
              ) : (
                filteredCatalog.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`slash-item ${idx === slashState.highlight ? 'active' : ''}`}
                    onClick={() => insertCatalogEntry(item)}
                  >
                    <div>
                      <div className="slash-item-title">{item.label}</div>
                      <div className="slash-item-sub">{item.description}</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        {/* "@" Answer Piping Palette */}
        {mentionState && (
          <div
            className="slash-palette"
            style={{ left: mentionState.x, top: mentionState.y, maxHeight: 300 }}
            role="dialog"
            aria-label="Mention answer"
          >
            <div className="sheet-handle" />
            <div
              style={{
                padding: '10px 14px',
                borderBottom: '1px solid var(--border-subtle)',
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--fg-muted)',
              }}
            >
              Insert answer (@mention)
            </div>
            <div className="slash-items">
              {refFields.map((f) => {
                const cleanLabel = (f.label || '').trim();
                const isUniqueLabel =
                  cleanLabel &&
                  !cleanLabel.includes('|') &&
                  !cleanLabel.includes('}') &&
                  refFields.filter((other) => (other.label || '').trim().toLowerCase() === cleanLabel.toLowerCase()).length === 1;
                const tokenRef = isUniqueLabel ? cleanLabel : f.uuid;
                return (
                  <button
                    key={f.uuid}
                    type="button"
                    className="slash-item"
                    onClick={() =>
                      insertMentionToken(mentionState.targetBlockUuid, `{{@${tokenRef}|}}`)
                    }
                  >
                    <span className="slash-item-title">@{f.label}</span>
                    <span className="kbd-hint">{f.fieldCategory.replace('_FIELD', '')}</span>
                  </button>
                );
              })}
              <button
                type="button"
                className="slash-item"
                onClick={() => insertMentionToken(mentionState.targetBlockUuid, '{{@today}}')}
              >
                <span className="slash-item-title">@Today</span>
                <span className="kbd-hint">DATE</span>
              </button>
            </div>
          </div>
        )}
        {/* Floating Drag Preview Ghost (Mouse & Touch) */}
        {dragState && (
          <div
            className="drag-ghost-chip"
            aria-hidden="true"
            style={{
              left: Math.min(window.innerWidth - 220, Math.max(12, dragState.pointerX + 14)),
              top: Math.min(window.innerHeight - 54, Math.max(12, dragState.pointerY - 22)),
            }}
          >
            <GripVertical size={14} color="var(--fg-muted)" />
            <span className="drag-ghost-label">{dragState.label}</span>
          </div>
        )}

        {/* Desktop Floating Text Formatting, Hyperlink & Alignment Popover (Layout blocks only) */}
        {selectionToolbar && isDesktopFormattingActive() && (() => {
          const rect = selectionToolbar.rect || { left: 200, top: 200, width: 120, bottom: 224 };
          const popoverWidth = selectionToolbar.linkMode ? 320 : 286;
          const centerX = (rect.left || 0) + (rect.width || 0) / 2;
          const left = Math.min(
            window.innerWidth - popoverWidth - 12,
            Math.max(12, centerX - popoverWidth / 2)
          );
          const placeBelow = (rect.top || 0) < 76;
          const top = placeBelow ? (rect.bottom || 0) + 8 : Math.max(12, (rect.top || 0) - 48);
          const safeHref = selectionToolbar.formats?.href
            ? sanitizeHyperlinkUrl(selectionToolbar.formats.href)
            : '';
          const activeBlock = blocks.find((item) => item.uuid === selectionToolbar.blockUuid);
          const currentAlign = normalizeBlockAlign(activeBlock?.payload?.align);

          return (
            <div
              ref={selectionToolbarRef}
              className="selection-format-popover"
              style={{ left, top }}
              role="toolbar"
              aria-label="Text formatting and alignment"
              {...({ focusgroup: 'toolbar wrap' })}
              onMouseDown={(e) => {
                if (!e.target.closest('input')) e.preventDefault();
              }}
            >
              {selectionToolbar.linkMode ? (
                <form
                  className="selection-link-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleApplyHyperlink(selectionToolbar.urlDraft || '');
                  }}
                >
                  <div className="selection-link-row">
                    <Link2 size={14} aria-hidden="true" style={{ color: 'var(--fg-muted)', flexShrink: 0 }} />
                    <input
                      ref={linkInputRef}
                      type="text"
                      className="selection-link-input"
                      placeholder="Paste or type URL (https://...)"
                      aria-label="Hyperlink URL"
                      value={selectionToolbar.urlDraft || ''}
                      onChange={(e) =>
                        setSelectionToolbar((prev) =>
                          prev ? { ...prev, urlDraft: e.target.value, urlError: '' } : null
                        )
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          e.stopPropagation();
                          const { blockUuid, selStart, selEnd } = selectionToolbar;
                          setSelectionToolbar(null);
                          requestAnimationFrame(() => {
                            richBlockRefs.current.get(blockUuid)?.focusRange(selStart, selEnd);
                          });
                        }
                      }}
                    />
                    <button
                      type="submit"
                      className="selection-format-btn active"
                      title="Apply link (Enter)"
                      aria-label="Apply hyperlink"
                    >
                      <Check size={14} aria-hidden="true" />
                    </button>
                    {safeHref && (
                      <>
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="selection-format-btn"
                          title="Open link in new tab"
                          aria-label="Open link"
                        >
                          <ExternalLink size={13} aria-hidden="true" />
                        </a>
                        <button
                          type="button"
                          className="selection-format-btn danger"
                          title="Remove link"
                          aria-label="Remove hyperlink"
                          onClick={() => handleApplyHyperlink('')}
                        >
                          <Unlink size={13} aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                  {selectionToolbar.urlError && (
                    <div className="selection-link-error" role="alert">
                      {selectionToolbar.urlError}
                    </div>
                  )}
                </form>
              ) : (
                <div className="selection-format-actions">
                  <div role="group" aria-label="Text style" className="selection-format-group">
                    <button
                      type="button"
                      className={`selection-format-btn ${selectionToolbar.formats?.bold ? 'active' : ''}`}
                      title="Bold (Ctrl/⌘ + B)"
                      aria-label="Bold"
                      aria-pressed={Boolean(selectionToolbar.formats?.bold)}
                      onClick={() => handleToolbarToggleFormat('bold')}
                    >
                      <Bold size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={`selection-format-btn ${selectionToolbar.formats?.italic ? 'active' : ''}`}
                      title="Italic (Ctrl/⌘ + I)"
                      aria-label="Italic"
                      aria-pressed={Boolean(selectionToolbar.formats?.italic)}
                      onClick={() => handleToolbarToggleFormat('italic')}
                    >
                      <Italic size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={`selection-format-btn ${selectionToolbar.formats?.underline ? 'active' : ''}`}
                      title="Underline (Ctrl/⌘ + U)"
                      aria-label="Underline"
                      aria-pressed={Boolean(selectionToolbar.formats?.underline)}
                      onClick={() => handleToolbarToggleFormat('underline')}
                    >
                      <Underline size={14} aria-hidden="true" />
                    </button>
                  </div>
                  <span className="selection-format-sep" role="separator" aria-orientation="vertical" />
                  <button
                    type="button"
                    className={`selection-format-btn link-btn ${safeHref ? 'active' : ''}`}
                    title="Hyperlink selected text (Ctrl/⌘ + K)"
                    aria-label={safeHref ? 'Edit hyperlink' : 'Add hyperlink'}
                    onClick={() => handleOpenLinkPopover(selectionToolbar)}
                  >
                    <Link2 size={13} aria-hidden="true" />
                    <span>{safeHref ? 'Edit link' : 'Link'}</span>
                  </button>
                  <span className="selection-format-sep" role="separator" aria-orientation="vertical" />
                  <div role="group" aria-label="Text alignment" className="selection-format-group">
                    <button
                      type="button"
                      className={`selection-format-btn ${currentAlign !== 'center' ? 'active' : ''}`}
                      title="Align left"
                      aria-label="Align left"
                      aria-pressed={currentAlign !== 'center'}
                      onClick={() => handleToolbarSetAlign('left')}
                    >
                      <AlignLeft size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className={`selection-format-btn ${currentAlign === 'center' ? 'active' : ''}`}
                      title="Align center"
                      aria-label="Align center"
                      aria-pressed={currentAlign === 'center'}
                      onClick={() => handleToolbarSetAlign('center')}
                    >
                      <AlignCenter size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Accessible Reorder Announcement */}
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {liveAnnouncement}
        </div>
      </div>
    </div>
  );
}
