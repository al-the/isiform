import React from 'react';
import { Plus, Trash2, Layers, X } from 'lucide-react';
import {
  createUuid,
  OPERATOR_LABELS,
  getOperatorsForWidgetType,
  COMPARISON_OPERATORS,
  COUNTRIES,
} from '../../shared/engine.js';

const NO_VALUE_OPERATORS = new Set(['IS_EMPTY', 'IS_NOT_EMPTY']);
const MULTI_VALUE_OPERATORS = new Set(['IS_ANY_OF', 'IS_NOT_ANY_OF', 'IS_EVERY_OF']);
const SINGLE_OPTION_OPERATORS = new Set(['IS', 'IS_NOT', 'CONTAINS', 'DOES_NOT_CONTAIN']);
const NUMERIC_WIDGET_TYPES = new Set([
  'INPUT_NUMBER',
  'LINEAR_SCALE',
  'RATING',
  'PAYMENT',
]);

function getDefaultOperatorForField(field) {
  if (!field) return 'IS';
  const ops = getOperatorsForWidgetType(field.widgetType);
  return ops[0] || 'IS';
}

function getDefaultValueForField(field, operator) {
  if (!field || NO_VALUE_OPERATORS.has(operator)) return '';
  if (field.options?.length > 0 && SINGLE_OPTION_OPERATORS.has(operator)) {
    return field.options[0].text || '';
  }
  return '';
}

function getCanonicalTargetId(unit) {
  return unit.kind === 'QUESTION_WIDGET' || unit.kind === 'INPUT_WIDGET'
    ? unit.groupUuid
    : unit.unitId;
}

function getTargetLabel(unit, fallbackIdx) {
  const title = unit.titleBlock?.payload?.text?.trim();
  if (title) return title;
  const text = unit.blocks?.[0]?.payload?.text?.trim();
  if (text) return text.length > 42 ? `${text.slice(0, 42)}…` : text;
  const caption = unit.blocks?.[0]?.payload?.caption?.trim();
  if (caption) return caption;
  const niceType = String(unit.widgetType || 'Block')
    .replaceAll('_', ' ')
    .toLowerCase();
  return `${niceType.charAt(0).toUpperCase()}${niceType.slice(1)} #${fallbackIdx + 1}`;
}

function parseMultiTokens(val) {
  if (Array.isArray(val)) return val.map((v) => String(v)).filter(Boolean);
  if (typeof val !== 'string' || !val.trim()) return [];
  return val
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function ConditionNodeEditor({ node, isRoot = false, refFields, onChangeNode, onRemoveNode }) {
  const conditions = Array.isArray(node.conditions) ? node.conditions : [];
  const logicalOperator = node.logicalOperator === 'OR' ? 'OR' : 'AND';

  const updateChild = (idx, nextChild) => {
    const next = [...conditions];
    next[idx] = nextChild;
    onChangeNode({ ...node, conditions: next });
  };

  const removeChild = (idx) => {
    onChangeNode({ ...node, conditions: conditions.filter((_, i) => i !== idx) });
  };

  const wrapInGroup = (idx) => {
    const target = conditions[idx];
    const defaultField =
      refFields.find((f) => f.uuid === target.fieldUuid) || refFields[0] || null;
    const defaultOp = getDefaultOperatorForField(defaultField);
    updateChild(idx, {
      id: createUuid(),
      kind: 'GROUP',
      logicalOperator: 'OR',
      conditions: [
        target,
        {
          id: createUuid(),
          kind: 'SINGLE',
          fieldUuid: defaultField?.uuid || '',
          operator: defaultOp,
          valueType: 'LITERAL',
          value: getDefaultValueForField(defaultField, defaultOp),
        },
      ],
    });
  };

  const addSingleCondition = () => {
    const defaultField = refFields[0] || null;
    const defaultOp = getDefaultOperatorForField(defaultField);
    onChangeNode({
      ...node,
      conditions: [
        ...conditions,
        {
          id: createUuid(),
          kind: 'SINGLE',
          fieldUuid: defaultField?.uuid || '',
          operator: defaultOp,
          valueType: 'LITERAL',
          value: getDefaultValueForField(defaultField, defaultOp),
        },
      ],
    });
  };

  return (
    <div className="logic-group-box">
      <div className="logic-condition-row" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--fg-secondary)' }}>
            {isRoot ? 'When' : 'Group'}
          </span>
          {conditions.length >= 2 && (
            <select
              aria-label="Logical combinator"
              className="compact-select"
              value={logicalOperator}
              onChange={(e) => onChangeNode({ ...node, logicalOperator: e.target.value })}
            >
              <option value="AND">all match (AND)</option>
              <option value="OR">any match (OR)</option>
            </select>
          )}
        </div>
        <div style={{ display: 'inline-flex', gap: 4 }}>
          <button type="button" className="btn btn-ghost btn-xs" onClick={addSingleCondition}>
            <Plus size={12} /> Condition
          </button>
          {!isRoot && onRemoveNode && (
            <button type="button" className="icon-btn" onClick={onRemoveNode} title="Remove group">
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>

      {refFields.length === 0 && (
        <div style={{ fontSize: 12.5, color: 'var(--fg-muted)' }}>
          Add at least one question or variable above to build conditions.
        </div>
      )}

      {conditions.map((cond, idx) => {
        if (cond.kind === 'GROUP' || Array.isArray(cond.conditions)) {
          return (
            <ConditionNodeEditor
              key={cond.id || idx}
              node={cond}
              isRoot={false}
              refFields={refFields}
              onChangeNode={(updated) => updateChild(idx, updated)}
              onRemoveNode={() => removeChild(idx)}
            />
          );
        }

        const selectedField = refFields.find((f) => f.uuid === cond.fieldUuid);
        const allowedOps = selectedField
          ? getOperatorsForWidgetType(selectedField.widgetType)
          : COMPARISON_OPERATORS;
        const operatorList = allowedOps.includes(cond.operator)
          ? allowedOps
          : [cond.operator, ...allowedOps].filter(Boolean);

        const hideValue = NO_VALUE_OPERATORS.has(cond.operator);
        const isFieldRef = cond.valueType === 'FIELD_REFERENCE';
        const isNumericField =
          selectedField &&
          (NUMERIC_WIDGET_TYPES.has(selectedField.widgetType) ||
            (selectedField.widgetType === 'CALCULATED_FIELDS' &&
              selectedField.valueDataType !== 'TEXT'));
        const hasOptions = Boolean(selectedField?.options?.length > 0);
        const isMultiOptionPicker = hasOptions && MULTI_VALUE_OPERATORS.has(cond.operator);
        const isSingleOptionPicker = hasOptions && SINGLE_OPTION_OPERATORS.has(cond.operator);
        const isCountryPicker = selectedField?.widgetType === 'RESPONDENT_COUNTRY';

        return (
          <div key={cond.id || idx} className="logic-condition-row">
            <select
              aria-label="Condition source field"
              className="compact-select"
              value={cond.fieldUuid || ''}
              onChange={(e) => {
                const nextField = refFields.find((f) => f.uuid === e.target.value) || null;
                const nextOps = nextField
                  ? getOperatorsForWidgetType(nextField.widgetType)
                  : COMPARISON_OPERATORS;
                const nextOp = nextOps.includes(cond.operator) ? cond.operator : nextOps[0];
                updateChild(idx, {
                  ...cond,
                  fieldUuid: e.target.value,
                  operator: nextOp,
                  value: getDefaultValueForField(nextField, nextOp),
                });
              }}
            >
              <option value="">Select field...</option>
              {refFields.map((f) => (
                <option key={f.uuid} value={f.uuid}>
                  {f.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Comparison operator"
              className="compact-select"
              value={cond.operator || 'IS'}
              onChange={(e) => {
                const nextOp = e.target.value;
                const patch = { ...cond, operator: nextOp };
                if (
                  hasOptions &&
                  SINGLE_OPTION_OPERATORS.has(nextOp) &&
                  (!cond.value || String(cond.value).includes(','))
                ) {
                  patch.value = selectedField.options[0]?.text || '';
                }
                updateChild(idx, patch);
              }}
            >
              {operatorList.map((op) => (
                <option key={op} value={op}>
                  {OPERATOR_LABELS[op] || op}
                </option>
              ))}
            </select>

            {!hideValue && (
              <>
                {isFieldRef ? (
                  <select
                    aria-label="Right-hand field reference"
                    className="compact-select"
                    value={cond.referenceFieldUuid || ''}
                    onChange={(e) =>
                      updateChild(idx, { ...cond, referenceFieldUuid: e.target.value })
                    }
                  >
                    <option value="">@Field...</option>
                    {refFields.map((f) => (
                      <option key={f.uuid} value={f.uuid}>
                        @{f.label}
                      </option>
                    ))}
                  </select>
                ) : isSingleOptionPicker ? (
                  <select
                    aria-label="Comparison option value"
                    className="compact-select"
                    value={cond.value ?? ''}
                    onChange={(e) => updateChild(idx, { ...cond, value: e.target.value })}
                  >
                    <option value="">Select option...</option>
                    {selectedField.options.map((opt) => (
                      <option key={opt.uuid} value={opt.text}>
                        {opt.text}
                      </option>
                    ))}
                  </select>
                ) : isMultiOptionPicker ? (
                  <div className="logic-chip-picker" role="group" aria-label="Select matching options">
                    {selectedField.options.map((opt) => {
                      const picked = parseMultiTokens(cond.value);
                      const active = picked.includes(opt.text);
                      return (
                        <button
                          key={opt.uuid}
                          type="button"
                          className={`logic-mini-chip ${active ? 'active' : ''}`}
                          onClick={() => {
                            const nextArr = active
                              ? picked.filter((x) => x !== opt.text)
                              : [...picked, opt.text];
                            updateChild(idx, { ...cond, value: nextArr.join(', ') });
                          }}
                        >
                          {opt.text}
                        </button>
                      );
                    })}
                  </div>
                ) : isCountryPicker && SINGLE_OPTION_OPERATORS.has(cond.operator) ? (
                  <select
                    aria-label="Country comparison value"
                    className="compact-select"
                    value={cond.value ?? ''}
                    onChange={(e) => updateChild(idx, { ...cond, value: e.target.value })}
                  >
                    <option value="">Select country...</option>
                    {COUNTRIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                ) : selectedField?.widgetType === 'INPUT_DATE' ? (
                  <input
                    type="date"
                    aria-label="Comparison date"
                    className="compact-input"
                    value={cond.value ?? ''}
                    onChange={(e) => updateChild(idx, { ...cond, value: e.target.value })}
                  />
                ) : selectedField?.widgetType === 'INPUT_TIME' ? (
                  <input
                    type="time"
                    aria-label="Comparison time"
                    className="compact-input"
                    value={cond.value ?? ''}
                    onChange={(e) => updateChild(idx, { ...cond, value: e.target.value })}
                  />
                ) : isNumericField ? (
                  <input
                    type="number"
                    aria-label="Numeric comparison value"
                    className="compact-input"
                    style={{ width: 96 }}
                    placeholder="0"
                    value={cond.value ?? ''}
                    onChange={(e) => updateChild(idx, { ...cond, value: e.target.value })}
                  />
                ) : (
                  <input
                    type="text"
                    aria-label="Comparison value"
                    className="compact-input"
                    placeholder="Value..."
                    value={cond.value ?? ''}
                    onChange={(e) => updateChild(idx, { ...cond, value: e.target.value })}
                  />
                )}

                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  title="Switch between literal value and comparing against another field"
                  onClick={() =>
                    updateChild(idx, {
                      ...cond,
                      valueType: isFieldRef ? 'LITERAL' : 'FIELD_REFERENCE',
                    })
                  }
                >
                  {isFieldRef ? '@Field' : 'Value'}
                </button>
              </>
            )}

            <button
              type="button"
              className="btn btn-ghost btn-xs"
              title="Wrap in nested AND/OR group"
              onClick={() => wrapInGroup(idx)}
            >
              <Layers size={11} /> Group
            </button>

            {conditions.length > 1 && (
              <button
                type="button"
                className="icon-btn"
                title="Remove condition"
                onClick={() => removeChild(idx)}
              >
                <Trash2 size={12} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function LogicBlockEditor({
  block,
  units,
  refFields,
  pagesCount,
  onUpdatePayload,
  onCreateCalculatedField,
  onClose,
}) {
  const payload = block.payload || {};
  const actions = Array.isArray(payload.actions) ? payload.actions : [];
  const calcFields = refFields.filter((f) => f.fieldCategory === 'CALCULATED_FIELD');

  const targetableUnits = units.filter(
    (u) =>
      u.widgetType !== 'CONDITIONAL_LOGIC' &&
      u.widgetType !== 'HIDDEN_FIELDS' &&
      u.widgetType !== 'CALCULATED_FIELDS' &&
      u.widgetType !== 'CAPTCHA' &&
      u.widgetType !== 'PAGE_BREAK' &&
      u.widgetType !== 'FORM_TITLE'
  );

  const unitLabelById = new Map();
  targetableUnits.forEach((u, idx) => {
    const label = getTargetLabel(u, idx);
    unitLabelById.set(getCanonicalTargetId(u), label);
    unitLabelById.set(u.groupUuid, label);
    unitLabelById.set(u.unitId, label);
    u.allBlockUuids.forEach((id) => unitLabelById.set(id, label));
  });

  const updateAction = (idx, nextAction) => {
    const next = [...actions];
    next[idx] = nextAction;
    onUpdatePayload({ ...payload, actions: next });
  };

  const addAction = () => {
    onUpdatePayload({
      ...payload,
      actions: [...actions, { id: createUuid(), type: 'SHOW_BLOCKS', showBlocks: [] }],
    });
  };

  const removeAction = (idx) => {
    onUpdatePayload({ ...payload, actions: actions.filter((_, i) => i !== idx) });
  };

  const hasShowAction = actions.some((a) => a.type === 'SHOW_BLOCKS');

  return (
    <div className="system-drawer">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--fg)' }}>
          Conditional logic
        </span>
        {onClose && (
          <button type="button" className="btn btn-ghost btn-xs" onClick={onClose}>
            Done
          </button>
        )}
      </div>

      <ConditionNodeEditor
        node={{
          logicalOperator: payload.logicalOperator || 'AND',
          conditions: Array.isArray(payload.conditions) ? payload.conditions : [],
        }}
        isRoot
        refFields={refFields}
        onChangeNode={(updatedRoot) =>
          onUpdatePayload({
            ...payload,
            logicalOperator: updatedRoot.logicalOperator,
            conditions: updatedRoot.conditions,
          })
        }
      />

      <div className="logic-group-box">
        <div className="logic-action-row" style={{ justifyContent: 'space-between' }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--fg-secondary)' }}>Then</span>
          <button type="button" className="btn btn-ghost btn-xs" onClick={addAction}>
            <Plus size={12} /> Action
          </button>
        </div>

        {actions.map((act, idx) => {
          const actType = act.type || 'SHOW_BLOCKS';
          const blockKey = actType === 'SHOW_BLOCKS' ? 'showBlocks' : 'hideBlocks';
          const selectedTargetIds = Array.isArray(act[blockKey])
            ? act[blockKey].filter(Boolean)
            : [];
          const selectedSet = new Set(selectedTargetIds);
          const availableTargets = targetableUnits.filter((u) => {
            const cid = getCanonicalTargetId(u);
            return !selectedSet.has(cid) && !selectedSet.has(u.groupUuid) && !selectedSet.has(u.unitId);
          });

          return (
            <div key={act.id || idx} className="logic-action-row">
              <select
                aria-label="Conditional action type"
                className="compact-select"
                value={actType}
                onChange={(e) => {
                  const nextType = e.target.value;
                  updateAction(idx, {
                    id: act.id || createUuid(),
                    type: nextType,
                    showBlocks: [],
                    hideBlocks: [],
                    requireAnswer: '',
                    jumpToPage: pagesCount > 1 ? 1 : 'THANK_YOU',
                    field: calcFields[0]?.uuid || '',
                    operator: 'ADDITION',
                    valueType: 'LITERAL',
                    value: 0,
                  });
                }}
              >
                <option value="SHOW_BLOCKS">Show blocks</option>
                <option value="HIDE_BLOCKS">Hide blocks</option>
                <option value="REQUIRE_ANSWER">Require answer</option>
                <option value="CALCULATE">Calculate variable</option>
                <option value="JUMP_TO_PAGE">Jump to page</option>
                <option value="HIDE_BUTTON_TO_DISABLE_COMPLETION">Disable submit</option>
              </select>

              {(actType === 'SHOW_BLOCKS' || actType === 'HIDE_BLOCKS') && (
                <div className="logic-targets-wrap">
                  {selectedTargetIds.map((tId) => (
                    <span key={tId} className="logic-target-chip">
                      <span>{unitLabelById.get(tId) || 'Block'}</span>
                      <button
                        type="button"
                        className="logic-chip-remove"
                        aria-label={`Remove ${unitLabelById.get(tId) || 'block'}`}
                        onClick={() =>
                          updateAction(idx, {
                            ...act,
                            [blockKey]: selectedTargetIds.filter((id) => id !== tId),
                          })
                        }
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}

                  {availableTargets.length > 0 && (
                    <select
                      aria-label={
                        selectedTargetIds.length > 0 ? 'Add another target block' : 'Target block'
                      }
                      className="compact-select"
                      value=""
                      onChange={(e) => {
                        if (!e.target.value) return;
                        updateAction(idx, {
                          ...act,
                          [blockKey]: [...selectedTargetIds, e.target.value],
                        });
                      }}
                    >
                      <option value="">
                        {selectedTargetIds.length > 0 ? '+ Add block...' : 'Select block...'}
                      </option>
                      {availableTargets.map((u, uIdx) => (
                        <option key={u.unitId} value={getCanonicalTargetId(u)}>
                          {getTargetLabel(u, uIdx)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {actType === 'REQUIRE_ANSWER' && (
                <select
                  aria-label="Target field"
                  className="compact-select"
                  value={act.requireAnswer || ''}
                  onChange={(e) => updateAction(idx, { ...act, requireAnswer: e.target.value })}
                >
                  <option value="">Select question...</option>
                  {refFields
                    .filter((f) => f.fieldCategory === 'INPUT_FIELD')
                    .map((f) => (
                      <option key={f.uuid} value={f.uuid}>
                        {f.label}
                      </option>
                    ))}
                </select>
              )}

              {actType === 'JUMP_TO_PAGE' && (
                <select
                  aria-label="Jump destination"
                  className="compact-select"
                  value={act.jumpToPage ?? (pagesCount > 1 ? 1 : 'THANK_YOU')}
                  onChange={(e) =>
                    updateAction(idx, {
                      ...act,
                      jumpToPage:
                        e.target.value === 'THANK_YOU' ? 'THANK_YOU' : Number(e.target.value),
                    })
                  }
                >
                  {Array.from({ length: Math.max(1, pagesCount) }).map((_, pIdx) => (
                    <option key={pIdx} value={pIdx}>
                      Page {pIdx + 1}
                    </option>
                  ))}
                  <option value="THANK_YOU">Thank you page</option>
                </select>
              )}

              {actType === 'CALCULATE' && (
                <>
                  {calcFields.length === 0 ? (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                        No calculated variables yet.
                      </span>
                      {onCreateCalculatedField && (
                        <button
                          type="button"
                          className="btn btn-outline btn-xs"
                          onClick={() => {
                            const createdUuid = onCreateCalculatedField();
                            if (createdUuid) {
                              updateAction(idx, { ...act, field: createdUuid });
                            }
                          }}
                        >
                          <Plus size={12} /> Create variable
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <select
                        aria-label="Calculated variable"
                        className="compact-select"
                        value={act.field || ''}
                        onChange={(e) => updateAction(idx, { ...act, field: e.target.value })}
                      >
                        <option value="">Variable...</option>
                        {calcFields.map((cf) => (
                          <option key={cf.uuid} value={cf.uuid}>
                            {cf.label}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Math operator"
                        className="compact-select"
                        value={act.operator || 'ADDITION'}
                        onChange={(e) => updateAction(idx, { ...act, operator: e.target.value })}
                      >
                        <option value="ASSIGNMENT">=</option>
                        <option value="ADDITION">+</option>
                        <option value="SUBTRACTION">-</option>
                        <option value="MULTIPLICATION">*</option>
                        <option value="DIVISION">/</option>
                      </select>
                      {act.valueType === 'FIELD_REFERENCE' ? (
                        <select
                          aria-label="Operand field"
                          className="compact-select"
                          value={act.referenceFieldUuid || ''}
                          onChange={(e) =>
                            updateAction(idx, { ...act, referenceFieldUuid: e.target.value })
                          }
                        >
                          <option value="">@Field...</option>
                          {refFields.map((f) => (
                            <option key={f.uuid} value={f.uuid}>
                              @{f.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          aria-label="Operand value"
                          className="compact-input"
                          style={{ width: 84 }}
                          placeholder="0"
                          value={act.value ?? ''}
                          onChange={(e) => updateAction(idx, { ...act, value: e.target.value })}
                        />
                      )}
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() =>
                          updateAction(idx, {
                            ...act,
                            valueType:
                              act.valueType === 'FIELD_REFERENCE' ? 'LITERAL' : 'FIELD_REFERENCE',
                          })
                        }
                      >
                        {act.valueType === 'FIELD_REFERENCE' ? '@Field' : 'Literal'}
                      </button>
                    </>
                  )}
                </>
              )}

              {actions.length > 1 && (
                <button
                  type="button"
                  className="icon-btn"
                  title="Remove action"
                  onClick={() => removeAction(idx)}
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          );
        })}

        {hasShowAction && (
          <div style={{ fontSize: 11.5, color: 'var(--fg-muted)' }}>
            Blocks targeted by “Show blocks” stay hidden until this rule matches.
          </div>
        )}
      </div>
    </div>
  );
}
