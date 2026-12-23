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
} from '../../shared/engine.js';
import LogicBlockEditor from './LogicBlockEditor.jsx';

const SLASH_CATEGORIES = [
  'All',
  'Questions',
  'Layout blocks',
  'Embed blocks',
  'Advanced blocks',
  'Input blocks',
];

function summarizeLogicRule(block, refFields) {
  const conds = block.payload?.conditions || [];
  const actions = block.payload?.actions || [];
  const first = conds[0];
  let whenPart = 'condition';
  if (first && first.fieldUuid) {
    const f = refFields.find((rf) => rf.uuid === first.fieldUuid);
    const fname = f ? f.label : 'Field';
    const op = OPERATOR_LABELS[first.operator] || first.operator || 'is';
    const val =
      first.operator === 'IS_EMPTY' || first.operator === 'IS_NOT_EMPTY'
        ? ''
        : ` "${first.value ?? ''}"`;
    whenPart = `${fname} ${op}${val}`;
    if (conds.length > 1) whenPart += ` (+${conds.length - 1})`;
  }
  const thenPart =
    actions
      .map((a) => {
        if (a.type === 'SHOW_BLOCKS') return 'Show block';
        if (a.type === 'HIDE_BLOCKS') return 'Hide block';
        if (a.type === 'REQUIRE_ANSWER') return 'Require';
        if (a.type === 'CALCULATE') return 'Calculate';
        if (a.type === 'JUMP_TO_PAGE') return 'Jump page';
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

export default function BlockStreamEditor({
  blocks,
  formStatusLabel = 'Draft',
  isPublishedLive = false,
  e2eeEnabled = false,
  onChangeBlocks,
  onOpenEncryptionSettings,
}) {
  const [slashState, setSlashState] = useState(null);
  const [mentionState, setMentionState] = useState(null);
  const [contextUnitId, setContextUnitId] = useState(null);
  const [activeMobileUnitId, setActiveMobileUnitId] = useState(null);
  const [expandedSystemIds, setExpandedSystemIds] = useState(() => new Set());
  const [bottomComposer, setBottomComposer] = useState('');
  const slashInputRef = useRef(null);

  const units = useMemo(() => buildWidgetUnits(blocks), [blocks]);
  const rows = useMemo(() => layoutUnitsIntoRows(units), [units]);
  const refFields = useMemo(() => listReferenceableFields(blocks), [blocks]);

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
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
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

  const commitBlocks = (nextRaw) => onChangeBlocks(normalizeBlockStream(nextRaw));

  const updateBlockPayload = (uuid, patch) => {
    commitBlocks(
      blocks.map((b) => (b.uuid === uuid ? { ...b, payload: { ...b.payload, ...patch } } : b))
    );
  };

  const updateGroupPayload = (groupUuid, patch) => {
    commitBlocks(
      blocks.map((b) =>
        b.groupUuid === groupUuid ? { ...b, payload: { ...b.payload, ...patch } } : b
      )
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

  const insertCatalogEntry = (item) => {
    if (!slashState) return;
    const instantiated = instantiateCatalogItem(item);
    const next = [...blocks];
    if (slashState.replaceBlockUuid) {
      const idx = next.findIndex((b) => b.uuid === slashState.replaceBlockUuid);
      if (idx !== -1) next.splice(idx, 1, ...instantiated);
      else next.push(...instantiated);
    } else {
      const pos = Math.min(next.length, Math.max(0, slashState.insertAfterIndex + 1));
      next.splice(pos, 0, ...instantiated);
    }
    // Auto-expand newly inserted logic/calc/hidden blocks so author can configure immediately
    instantiated.forEach((b) => {
      if (
        b.type === 'CONDITIONAL_LOGIC' ||
        b.type === 'CALCULATED_FIELDS' ||
        b.type === 'HIDDEN_FIELDS'
      ) {
        setExpandedSystemIds((prev) => new Set(prev).add(b.uuid));
      }
    });
    setSlashState(null);
    setBottomComposer('');
    commitBlocks(next);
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
    const cleaned = prevText.endsWith('@') ? prevText.slice(0, -1) : prevText;
    updateBlockPayload(targetBlockUuid, {
      text: `${cleaned}${cleaned && !cleaned.endsWith(' ') ? ' ' : ''}${tokenExpr}`,
    });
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
    const clones = [];
    if (unit.titleBlock) {
      clones.push(
        createBlock('TITLE', unit.titleBlock.groupType, {
          ...unit.titleBlock.payload,
          text: `${unit.titleBlock.payload?.text || 'Question'} (copy)`,
        })
      );
    }
    unit.blocks.forEach((b) => {
      clones.push(createBlock(b.type, b.groupType, { ...b.payload }, { groupUuid: newGroupUuid }));
    });
    const pos = lastBlockIndexOfUnit(unit) + 1;
    const next = [...blocks];
    next.splice(pos, 0, ...clones);
    commitBlocks(next);
    setContextUnitId(null);
  };

  const moveUnit = (unitIndex, dir) => {
    const targetIdx = unitIndex + dir;
    if (targetIdx < 0 || targetIdx >= units.length) return;
    const copy = [...units];
    const [moved] = copy.splice(unitIndex, 1);
    copy.splice(targetIdx, 0, moved);
    const flat = [];
    copy.forEach((u) => {
      if (u.titleBlock) flat.push(u.titleBlock);
      flat.push(...u.blocks);
    });
    commitBlocks(flat);
    setContextUnitId(null);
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
    const pos = lastBlockIndexOfUnit(unit) + 1;
    const logicBlock = createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
      logicalOperator: 'AND',
      conditions: [
        {
          id: createUuid(),
          kind: 'SINGLE',
          fieldUuid: unit.groupUuid,
          operator: 'IS_NOT_EMPTY',
          valueType: 'LITERAL',
          value: '',
        },
      ],
      actions: [{ id: createUuid(), type: 'SHOW_BLOCKS', showBlocks: [] }],
    });
    const next = [...blocks];
    next.splice(pos, 0, logicBlock);
    setExpandedSystemIds((prev) => new Set(prev).add(logicBlock.uuid));
    commitBlocks(next);
    setContextUnitId(null);
  };

  const handleTextWatch = (e, blockUuid, blockIndex, val) => {
    updateBlockPayload(blockUuid, { text: val });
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

    return (
      <div
        key={unit.unitId}
        className={`unit-block ${isHidden ? 'is-hidden-default' : ''} ${
          isMobileActive ? 'is-mobile-active' : ''
        }`}
        onFocus={() => setActiveMobileUnitId(unit.unitId)}
        onClick={() => setActiveMobileUnitId(unit.unitId)}
      >
        {/* Desktop Whisper-Light Left Gutter */}
        <div className={`unit-gutter ${isMenuOpen ? 'is-open' : ''}`}>
          <button
            type="button"
            className="gutter-icon slash-open-trigger"
            title="Add block below (/)"
            onClick={(e) => openSlashMenuAt(e.currentTarget, lastIdx)}
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            className="gutter-icon danger"
            title="Click to delete the question group / Alt-click to delete this block"
            onClick={(e) => handleDeleteUnit(e, unit)}
          >
            <Trash2 size={13} />
          </button>
          <button
            type="button"
            className="gutter-icon gutter-menu-trigger"
            title="Block settings"
            onClick={() => setContextUnitId(isMenuOpen ? null : unit.unitId)}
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
            </button>
          </div>
        )}

        {/* 1. PAGE_BREAK -> Tally minimalist hairline divider with centered pill */}
        {unit.kind === 'PAGE_BREAK' && b0 && (
          <div>
            <div className="tally-page-break">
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
          if (b0.type === 'FORM_TITLE') {
            return (
              <AutoGrow
                type="text"
                aria-label="Form title"
                className="bare-input title-h1-input"
                placeholder="Form title"
                value={b0.payload?.text ?? ''}
                onChange={(e) => handleTextWatch(e, b0.uuid, bIdx, e.target.value)}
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
              <AutoGrow
                type="text"
                aria-label={b0.type}
                className={`bare-input ${cls}`}
                placeholder={b0.type.replace('_', ' ').toLowerCase()}
                value={b0.payload?.text ?? ''}
                onChange={(e) => handleTextWatch(e, b0.uuid, bIdx, e.target.value)}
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
              <AutoGrow
                type="text"
                aria-label={b0.type}
                className={`bare-input ${cls}`}
                placeholder="Type '/' to insert blocks, or '@' to mention..."
                value={b0.payload?.text ?? ''}
                onChange={(e) => handleTextWatch(e, b0.uuid, bIdx, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const next = [...blocks];
                    next.splice(bIdx + 1, 0, createBlock('TEXT', 'TEXT', { text: '' }));
                    commitBlocks(next);
                  }
                }}
              />
            );
          }
          if (b0.type === 'DIVIDER') {
            return <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '8px 0' }} />;
          }
          if (
            b0.type === 'IMAGE' ||
            b0.type === 'EMBED' ||
            b0.type === 'EMBED_VIDEO' ||
            b0.type === 'EMBED_AUDIO'
          ) {
            return (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Link2 size={14} color="var(--fg-muted)" />
                <input
                  type="url"
                  className="tally-field-box"
                  placeholder={`Paste ${b0.type.toLowerCase().replace('embed_', '')} URL...`}
                  value={b0.payload?.url ?? ''}
                  onChange={(e) => updateBlockPayload(b0.uuid, { url: e.target.value })}
                />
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
                    {summarizeLogicRule(b0, refFields)}
                  </span>
                </button>
                {isOpen && (
                  <LogicBlockEditor
                    block={b0}
                    units={units}
                    refFields={refFields}
                    pagesCount={pagesCount}
                    onUpdatePayload={(nextPayload) => updateBlockPayload(b0.uuid, nextPayload)}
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
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 12, fontWeight: 600 }}>Calculated variables</span>
                      <div style={{ display: 'inline-flex', gap: 4 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() =>
                            updateBlockPayload(b0.uuid, {
                              fields: [
                                ...fields,
                                { uuid: createUuid(), name: 'total', type: 'NUMBER', initialValue: 0 },
                              ],
                            })
                          }
                        >
                          <Plus size={12} /> Variable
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
                            copy[idx] = { ...cf, type: e.target.value };
                            updateBlockPayload(b0.uuid, { fields: copy });
                          }}
                        >
                          <option value="NUMBER">Number</option>
                          <option value="TEXT">Text</option>
                        </select>
                        <input
                          type="text"
                          className="compact-input"
                          style={{ width: 90 }}
                          placeholder="Initial"
                          value={cf.initialValue ?? 0}
                          onChange={(e) => {
                            const copy = [...fields];
                            copy[idx] = {
                              ...cf,
                              initialValue:
                                (cf.type || 'NUMBER') === 'NUMBER'
                                  ? Number(e.target.value) || 0
                                  : e.target.value,
                            };
                            updateBlockPayload(b0.uuid, { fields: copy });
                          }}
                        />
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
                <ShieldCheck size={13} /> Spam honeypot active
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
                  <input
                    type="text"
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

              {/* Single-line inputs look 1:1 like Tally's crisp clean input boxes */}
              {(wt === 'INPUT_TEXT' ||
                wt === 'INPUT_EMAIL' ||
                wt === 'INPUT_NUMBER' ||
                wt === 'INPUT_PHONE_NUMBER' ||
                wt === 'INPUT_LINK' ||
                wt === 'INPUT_DATE' ||
                wt === 'INPUT_TIME' ||
                wt === 'RESPONDENT_COUNTRY' ||
                wt === 'FILE_UPLOAD') && (
                <input
                  type="text"
                  aria-label="Edit input placeholder"
                  className="tally-field-box"
                  value={b0.payload?.placeholder ?? ''}
                  placeholder={
                    wt === 'INPUT_DATE'
                      ? 'yyyy-mm-dd'
                      : wt === 'INPUT_TIME'
                      ? 'hh:mm'
                      : wt === 'FILE_UPLOAD'
                      ? 'Choose file or drag here'
                      : wt === 'RESPONDENT_COUNTRY'
                      ? 'Select country...'
                      : 'Placeholder text (optional)'
                  }
                  onChange={(e) => updateBlockPayload(b0.uuid, { placeholder: e.target.value })}
                />
              )}

              {wt === 'TEXTAREA' && (
                <textarea
                  rows={3}
                  aria-label="Edit long answer placeholder"
                  className="tally-textarea"
                  value={b0.payload?.placeholder ?? ''}
                  placeholder="Placeholder text (optional)"
                  onChange={(e) => updateBlockPayload(b0.uuid, { placeholder: e.target.value })}
                />
              )}

              {/* FormSG Yes / No Toggle */}
              {wt === 'YES_NO' && (
                <div className="yesno-group">
                  <span className="yesno-btn" style={{ display: 'inline-flex', alignItems: 'center' }}>
                    {b0.payload?.yesLabel || 'Yes'}
                  </span>
                  <span className="yesno-btn" style={{ display: 'inline-flex', alignItems: 'center' }}>
                    {b0.payload?.noLabel || 'No'}
                  </span>
                </div>
              )}

              {/* FormSG Repeatable Table */}
              {wt === 'REPEATABLE_TABLE' && (() => {
                const cols = Array.isArray(b0.payload?.columns) ? b0.payload.columns : [];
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
                    <div className="repeatable-table-footer">
                      <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                        Respondents can dynamically add rows
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* Sibling Option Lists (Multiple choice, Checkboxes, Dropdown, Multi-select, Ranking) */}
              {OPTION_BLOCK_TYPES.has(wt) && (
                <div className="tally-options-list">
                  {unit.blocks.map((opt, oIdx) => (
                    <div key={opt.uuid} className="tally-option-item">
                      {wt === 'MULTIPLE_CHOICE_OPTION' ? (
                        <span className="tally-radio-dot" />
                      ) : wt === 'RANKING_OPTION' || wt === 'DROPDOWN_OPTION' ? (
                        <span className="tally-rank-num">{oIdx + 1}</span>
                      ) : (
                        <span className="tally-checkbox-sq" />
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

              {/* Linear Scale */}
              {wt === 'LINEAR_SCALE' && (() => {
                const min = Number(b0.payload?.min ?? 1);
                const max = Number(b0.payload?.max ?? 10);
                const nums = [];
                for (let n = min; n <= Math.min(min + 12, max); n += 1) nums.push(n);
                return (
                  <div>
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
                  </div>
                );
              })()}

              {/* Rating */}
              {wt === 'RATING' && (
                <div style={{ display: 'inline-flex', gap: 6, fontSize: 22, color: 'var(--fg-faint)' }}>
                  {Array.from({ length: Number(b0.payload?.maxStars ?? 5) }).map((_, i) => (
                    <span key={i}>★</span>
                  ))}
                </div>
              )}

              {/* Signature */}
              {wt === 'SIGNATURE' && (
                <input
                  type="text"
                  className="tally-field-box"
                  value={b0.payload?.placeholder ?? ''}
                  placeholder="Type full name to sign"
                  onChange={(e) => updateBlockPayload(b0.uuid, { placeholder: e.target.value })}
                />
              )}

              {/* Payment */}
              {wt === 'PAYMENT' && (
                <div className="logic-condition-row">
                  <select
                    className="compact-select"
                    value={b0.payload?.currency || 'USD'}
                    onChange={(e) => updateBlockPayload(b0.uuid, { currency: e.target.value })}
                  >
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="GBP">GBP</option>
                    <option value="MYR">MYR</option>
                    <option value="SGD">SGD</option>
                  </select>
                  <input
                    type="number"
                    className="compact-input"
                    style={{ width: 90 }}
                    value={b0.payload?.baseAmount ?? 29}
                    onChange={(e) =>
                      updateBlockPayload(b0.uuid, { baseAmount: Number(e.target.value) })
                    }
                  />
                  <select
                    className="compact-select"
                    value={b0.payload?.amountFieldUuid || ''}
                    onChange={(e) =>
                      updateBlockPayload(b0.uuid, { amountFieldUuid: e.target.value })
                    }
                  >
                    <option value="">Fixed amount</option>
                    {refFields
                      .filter((f) => f.fieldCategory === 'CALCULATED_FIELD')
                      .map((cf) => (
                        <option key={cf.uuid} value={cf.uuid}>
                          From @{cf.label}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {/* Matrix */}
              {wt === 'MATRIX' && (() => {
                const mRows = unit.blocks.filter((x) => x.type === 'MATRIX_ROW');
                const mCols = unit.blocks.filter((x) => x.type === 'MATRIX_COLUMN');
                return (
                  <div className="repeatable-table-box">
                    <table className="repeatable-table">
                      <thead>
                        <tr>
                          <th />
                          {mCols.map((c) => (
                            <th key={c.uuid} style={{ textAlign: 'center' }}>
                              <input
                                type="text"
                                className="bare-input"
                                style={{ textAlign: 'center', fontWeight: 600 }}
                                value={c.payload?.text ?? ''}
                                onChange={(e) =>
                                  updateBlockPayload(c.uuid, { text: e.target.value })
                                }
                              />
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {mRows.map((r) => (
                          <tr key={r.uuid}>
                            <td>
                              <input
                                type="text"
                                className="bare-input"
                                value={r.payload?.text ?? ''}
                                onChange={(e) =>
                                  updateBlockPayload(r.uuid, { text: e.target.value })
                                }
                              />
                            </td>
                            {mCols.map((c) => (
                              <td key={c.uuid} style={{ textAlign: 'center' }}>
                                <span className="tally-radio-dot" style={{ display: 'inline-block' }} />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>
          );
        })()}

        {/* Mobile Touch Action Strip (Visible <= 768px when block is focused/tapped) */}
        {isMobileActive && (
          <div className="mobile-unit-bar">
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
              <GripVertical size={14} /> Options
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
        )}
      </div>
    );
  };

  return (
    <div className="porcelain-stage">
      <div className="tally-page">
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

          <div className="tally-quick-actions">
            <button
              type="button"
              className="quick-action-link slash-open-trigger"
              onClick={(e) => openSlashMenuAt(e.currentTarget, blocks.length - 1)}
            >
              <Plus size={13} /> Insert block
            </button>
            <button
              type="button"
              className="quick-action-link"
              onClick={() => {
                const logicBlock = createBlock('CONDITIONAL_LOGIC', 'CONDITIONAL_LOGIC', {
                  logicalOperator: 'AND',
                  conditions: [
                    {
                      id: createUuid(),
                      kind: 'SINGLE',
                      fieldUuid: refFields[0]?.uuid || '',
                      operator: 'IS',
                      valueType: 'LITERAL',
                      value: '',
                    },
                  ],
                  actions: [{ id: createUuid(), type: 'SHOW_BLOCKS', showBlocks: [] }],
                });
                setExpandedSystemIds((prev) => new Set(prev).add(logicBlock.uuid));
                commitBlocks([...blocks, logicBlock]);
              }}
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
            id="tally-bottom-prompt"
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
              {refFields.map((f) => (
                <button
                  key={f.uuid}
                  type="button"
                  className="slash-item"
                  onClick={() =>
                    insertMentionToken(mentionState.targetBlockUuid, `{{@${f.uuid}|}}`)
                  }
                >
                  <span className="slash-item-title">@{f.label}</span>
                  <span className="kbd-hint">{f.fieldCategory.replace('_FIELD', '')}</span>
                </button>
              ))}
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
      </div>
    </div>
  );
}
