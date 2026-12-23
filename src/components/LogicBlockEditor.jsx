import React from 'react';
import { Plus, Trash2, Layers } from 'lucide-react';
import {
  createUuid,
  OPERATOR_LABELS,
  getOperatorsForWidgetType,
  COMPARISON_OPERATORS,
} from '../../shared/engine.js';

const NO_VALUE_OPERATORS = new Set(['IS_EMPTY', 'IS_NOT_EMPTY']);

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
    updateChild(idx, {
      id: createUuid(),
      kind: 'GROUP',
      logicalOperator: 'OR',
      conditions: [
        target,
        {
          id: createUuid(),
          kind: 'SINGLE',
          fieldUuid: target.fieldUuid || (refFields[0]?.uuid ?? ''),
          operator: 'IS',
          valueType: 'LITERAL',
          value: '',
        },
      ],
    });
  };

  const addSingleCondition = () => {
    onChangeNode({
      ...node,
      conditions: [
        ...conditions,
        {
          id: createUuid(),
          kind: 'SINGLE',
          fieldUuid: refFields[0]?.uuid || '',
          operator: 'IS',
          valueType: 'LITERAL',
          value: '',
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

        return (
          <div key={cond.id || idx} className="logic-condition-row">
            <select
              aria-label="Condition source field"
              className="compact-select"
              value={cond.fieldUuid || ''}
              onChange={(e) => {
                const nextField = refFields.find((f) => f.uuid === e.target.value);
                const nextOps = nextField ? getOperatorsForWidgetType(nextField.widgetType) : COMPARISON_OPERATORS;
                updateChild(idx, {
                  ...cond,
                  fieldUuid: e.target.value,
                  operator: nextOps.includes(cond.operator) ? cond.operator : nextOps[0],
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
              onChange={(e) => updateChild(idx, { ...cond, operator: e.target.value })}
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
                ) : selectedField?.options?.length > 0 &&
                  (cond.operator === 'IS' || cond.operator === 'IS_NOT') ? (
                  <select
                    aria-label="Comparison option value"
                    className="compact-select"
                    value={cond.value ?? ''}
                    onChange={(e) => updateChild(idx, { ...cond, value: e.target.value })}
                  >
                    <option value="">Value...</option>
                    {selectedField.options.map((opt) => (
                      <option key={opt.uuid} value={opt.text}>
                        {opt.text}
                      </option>
                    ))}
                  </select>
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
              <button type="button" className="icon-btn" onClick={() => removeChild(idx)}>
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
  onClose,
}) {
  const payload = block.payload || {};
  const actions = Array.isArray(payload.actions) ? payload.actions : [];
  const calcFields = refFields.filter((f) => f.fieldCategory === 'CALCULATED_FIELD');
  const targetableUnits = units.filter(
    (u) =>
      u.widgetType !== 'CONDITIONAL_LOGIC' &&
      u.widgetType !== 'PAGE_BREAK' &&
      u.widgetType !== 'FORM_TITLE'
  );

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
                    jumpToPage: 0,
                    field: calcFields[0]?.uuid || '',
                    operator: 'ADDITION',
                    valueType: 'LITERAL',
                    value: 0,
                  });
                }}
              >
                <option value="SHOW_BLOCKS">Show block</option>
                <option value="HIDE_BLOCKS">Hide block</option>
                <option value="REQUIRE_ANSWER">Require answer</option>
                <option value="CALCULATE">Calculate variable</option>
                <option value="JUMP_TO_PAGE">Jump to page</option>
                <option value="HIDE_BUTTON_TO_DISABLE_COMPLETION">Disable submit</option>
              </select>

              {(actType === 'SHOW_BLOCKS' || actType === 'HIDE_BLOCKS') && (
                <select
                  aria-label="Target block"
                  className="compact-select"
                  value={
                    (actType === 'SHOW_BLOCKS' ? act.showBlocks?.[0] : act.hideBlocks?.[0]) || ''
                  }
                  onChange={(e) => {
                    const val = e.target.value ? [e.target.value] : [];
                    updateAction(
                      idx,
                      actType === 'SHOW_BLOCKS'
                        ? { ...act, showBlocks: val }
                        : { ...act, hideBlocks: val }
                    );
                  }}
                >
                  <option value="">Select block...</option>
                  {targetableUnits.map((u, uIdx) => (
                    <option key={u.unitId} value={u.groupUuid}>
                      {u.titleBlock?.payload?.text ||
                        u.blocks[0]?.payload?.text ||
                        `${u.widgetType} #${uIdx + 1}`}
                    </option>
                  ))}
                </select>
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
                  value={act.jumpToPage ?? 0}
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
                      style={{ width: 76 }}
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

              {actions.length > 1 && (
                <button type="button" className="icon-btn" onClick={() => removeAction(idx)}>
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
