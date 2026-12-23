import React, { useState, useMemo, useEffect } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  RotateCcw,
  ArrowUp,
  ArrowDown,
  Lock,
  Download,
  ExternalLink,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  deriveRuntimeState,
  resolveNextPageIndex,
  transitionFieldValidationState,
  reconcileQuestions,
} from '../../shared/engine.js';
import { encryptSubmissionPayload } from '../utils/e2ee.js';

const COUNTRIES = [
  'Malaysia',
  'Singapore',
  'United States',
  'United Kingdom',
  'Germany',
  'Japan',
  'Australia',
  'Canada',
  'India',
  'Indonesia',
  'France',
  'Netherlands',
  'Brazil',
];

export default function RespondentRuntime({
  formId,
  title,
  blocks,
  questions = [],
  settings = {},
  isPreviewMode = false,
  initialQueryParams = {},
  onSubmitLiveResponse,
}) {
  const [answers, setAnswers] = useState({});
  const [lockedFieldUuids, setLockedFieldUuids] = useState(() => new Set());
  const [validationMap, setValidationMap] = useState({});
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [pageHistory, setPageHistory] = useState([]);
  const [completedState, setCompletedState] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitServerError, setSubmitServerError] = useState('');
  const [showPreviewEscapeHatch, setShowPreviewEscapeHatch] = useState(false);

  const [simulatedQueryStr, setSimulatedQueryStr] = useState(() => {
    const entries = Object.entries(initialQueryParams);
    return entries.length > 0 ? entries.map(([k, v]) => `${k}=${v}`).join('&') : '';
  });

  const effectiveQueryParams = useMemo(() => {
    if (!isPreviewMode) return initialQueryParams;
    const out = {};
    const sp = new URLSearchParams(simulatedQueryStr);
    for (const [k, v] of sp.entries()) out[k] = v;
    return out;
  }, [isPreviewMode, initialQueryParams, simulatedQueryStr]);

  const resolvedQuestions = useMemo(
    () => (questions.length > 0 ? questions : reconcileQuestions(blocks)),
    [questions, blocks]
  );

  // URL Prefill + Field Lock (?prefill_<questionId>=Value&lock_<questionId>=1)
  useEffect(() => {
    const prefilled = {};
    const locked = new Set();
    const allowLock = settings?.allowPrefillLock !== false;

    resolvedQuestions.forEach((q) => {
      const fUuid = q.fields?.[0]?.uuid;
      if (!fUuid) return;
      const valByQid = effectiveQueryParams[`prefill_${q.id}`];
      const valByUuid = effectiveQueryParams[`prefill_${fUuid}`];
      const rawVal = valByQid !== undefined ? valByQid : valByUuid;
      if (rawVal !== undefined && rawVal !== '') {
        prefilled[fUuid] = rawVal;
        if (
          allowLock &&
          (effectiveQueryParams[`lock_${q.id}`] === '1' ||
            effectiveQueryParams[`lock_${fUuid}`] === '1' ||
            effectiveQueryParams.lock === '1')
        ) {
          locked.add(fUuid);
        }
      }
    });

    if (Object.keys(prefilled).length > 0) {
      setAnswers((prev) => ({ ...prefilled, ...prev }));
      setLockedFieldUuids(locked);
    }
  }, [resolvedQuestions, effectiveQueryParams, settings?.allowPrefillLock]);

  const runtime = useMemo(
    () =>
      deriveRuntimeState(blocks, answers, effectiveQueryParams, {
        formTitle: title,
      }),
    [blocks, answers, effectiveQueryParams, title]
  );

  const pages = runtime.respondentPages;
  const safePageIdx = Math.min(currentPageIndex, Math.max(0, pages.length - 1));
  const activePage = pages[safePageIdx];

  const handleAnswerInput = (unit, nextVal) => {
    if (lockedFieldUuids.has(unit.groupUuid)) return;
    setAnswers((prev) => ({ ...prev, [unit.groupUuid]: nextVal }));
    setValidationMap((prev) => {
      const current = prev[unit.groupUuid]?.state || 'IDLE';
      const transitioned = transitionFieldValidationState(current, 'INPUT', unit, nextVal);
      return { ...prev, [unit.groupUuid]: transitioned };
    });
  };

  const handleFieldBlur = (unit) => {
    const val = answers[unit.groupUuid];
    setValidationMap((prev) => {
      const current = prev[unit.groupUuid]?.state || 'IDLE';
      const transitioned = transitionFieldValidationState(current, 'BLUR', unit, val);
      return { ...prev, [unit.groupUuid]: transitioned };
    });
  };

  const validateCurrentPage = () => {
    if (!activePage) return true;
    let allValid = true;
    const nextValidation = { ...validationMap };

    activePage.units.forEach((unit) => {
      if (unit.kind !== 'QUESTION_WIDGET' && unit.kind !== 'INPUT_WIDGET') return;
      const current = nextValidation[unit.groupUuid]?.state || 'IDLE';
      const transitioned = transitionFieldValidationState(
        current,
        'SUBMIT',
        unit,
        answers[unit.groupUuid]
      );
      nextValidation[unit.groupUuid] = transitioned;
      if (transitioned.state !== 'IDLE') allValid = false;
    });

    setValidationMap(nextValidation);
    setShowPreviewEscapeHatch(!allValid && isPreviewMode);
    return allValid;
  };

  const advanceOrSubmit = async (bypassValidation = false) => {
    setSubmitServerError('');
    if (!bypassValidation && !validateCurrentPage()) return;
    setShowPreviewEscapeHatch(false);

    const step = resolveNextPageIndex(safePageIdx, pages, runtime.thankYouPages);
    if (!step.done) {
      setPageHistory((prev) => [...prev, safePageIdx]);
      setCurrentPageIndex(step.nextPageIndex);
      return;
    }

    if (isPreviewMode || !onSubmitLiveResponse) {
      setCompletedState({
        thankYouIndex: step.thankYouIndex ?? 0,
        submissionId: 'sub_preview_demo',
        submittedAt: new Date().toISOString(),
        isEncrypted: Boolean(settings?.e2eeEnabled),
      });
      return;
    }

    setSubmitting(true);
    try {
      let payloadBody = {
        answers,
        queryParams: effectiveQueryParams,
      };

      // End-to-End Encrypted Storage Mode: encrypt in browser before network request!
      if (settings?.e2eeEnabled && settings?.e2eePublicKey) {
        const structuredResponses = resolvedQuestions.map((q) => {
          const fUuid = q.fields?.[0]?.uuid;
          return {
            questionId: q.id,
            title: q.title,
            type: q.type,
            answer: fUuid ? answers[fUuid] ?? null : null,
          };
        });
        const encryptedEnvelope = await encryptSubmissionPayload(settings.e2eePublicKey, {
          responses: structuredResponses,
          calculatedFields: runtime.calculatedValues,
          hiddenFields: runtime.hiddenNameMap,
          encryptedAt: new Date().toISOString(),
        });
        payloadBody = { encryptedEnvelope };
      }

      const result = await onSubmitLiveResponse(payloadBody);
      if (result?.redirectUrl) {
        window.location.href = result.redirectUrl;
        return;
      }
      setCompletedState({
        thankYouIndex: step.thankYouIndex ?? 0,
        submissionId: result?.submissionId || 'recorded',
        submittedAt: result?.submittedAt || new Date().toISOString(),
        isEncrypted: Boolean(result?.isEncrypted || settings?.e2eeEnabled),
      });
    } catch (err) {
      setSubmitServerError(err?.message || 'Unable to submit response.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBackNavigation = () => {
    if (pageHistory.length === 0) return;
    const copy = [...pageHistory];
    const prevIdx = copy.pop();
    setPageHistory(copy);
    setCurrentPageIndex(prevIdx);
    setShowPreviewEscapeHatch(false);
  };

  const resetPreview = () => {
    setAnswers({});
    setValidationMap({});
    setCurrentPageIndex(0);
    setPageHistory([]);
    setCompletedState(null);
    setShowPreviewEscapeHatch(false);
    setSubmitServerError('');
  };

  const downloadReceipt = () => {
    if (!completedState) return;
    const receiptText = [
      `isiform Official Submission Receipt`,
      `===================================`,
      `Form: ${title}`,
      `Reference ID: ${completedState.submissionId}`,
      `Submitted At: ${completedState.submittedAt}`,
      `Storage Security: ${completedState.isEncrypted ? 'End-to-End Encrypted (Zero-Knowledge)' : 'Verified Server Storage'}`,
      `Track Status: ${typeof window !== 'undefined' ? window.location.origin : ''}/track/${completedState.submissionId}`,
    ].join('\n');
    const blob = new Blob([receiptText], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `receipt-${completedState.submissionId}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const accentStyle = {
    '--accent-color': settings?.accentColor || '#111111',
  };

  const renderUnit = (unit) => {
    if (unit.kind === 'STATIC_BLOCK') {
      const b = unit.blocks[0];
      if (!b) return null;
      if (b.type === 'FORM_TITLE') {
        return (
          <h1
            key={b.uuid}
            className="title-h1-input"
            style={{ margin: 0 }}
          >
            {unit.resolvedText || 'Untitled'}
          </h1>
        );
      }
      if (b.type === 'HEADING_1') {
        return (
          <h2 key={b.uuid} style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.025em', margin: 0 }}>
            {unit.resolvedText}
          </h2>
        );
      }
      if (b.type === 'HEADING_2') {
        return (
          <h2 key={b.uuid} style={{ fontSize: 19, fontWeight: 600, letterSpacing: '-0.02em', margin: 0 }}>
            {unit.resolvedText}
          </h2>
        );
      }
      if (b.type === 'HEADING_3') {
        return (
          <h3 key={b.uuid} style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>
            {unit.resolvedText}
          </h3>
        );
      }
      if (b.type === 'TEXT') {
        if (!unit.resolvedText) return null;
        return (
          <p key={b.uuid} style={{ margin: 0, color: 'var(--fg-secondary)', fontSize: 15 }}>
            {unit.resolvedText}
          </p>
        );
      }
      if (b.type === 'LABEL') {
        return (
          <span key={b.uuid} style={{ fontSize: 13, color: 'var(--fg-muted)' }}>
            {unit.resolvedText}
          </span>
        );
      }
      if (b.type === 'DIVIDER') {
        return <hr key={b.uuid} style={{ border: 'none', borderTop: '1px solid var(--border)', width: '100%' }} />;
      }
      if (b.type === 'IMAGE' && b.payload?.url) {
        return (
          <figure key={b.uuid} className="embedded-figure">
            <img
              src={b.payload.url}
              alt={b.payload.alt || 'Embedded image'}
              referrerPolicy="no-referrer"
              className="embedded-figure-img"
            />
            {b.payload.caption && (
              <figcaption className="embedded-figcaption">{b.payload.caption}</figcaption>
            )}
          </figure>
        );
      }
      if ((b.type === 'EMBED' || b.type === 'EMBED_VIDEO') && b.payload?.url) {
        return (
          <iframe
            key={b.uuid}
            src={b.payload.url}
            title="Embedded media"
            style={{
              width: '100%',
              height: b.payload.height || 300,
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
            }}
          />
        );
      }
      if (b.type === 'EMBED_AUDIO' && b.payload?.url) {
        return <audio key={b.uuid} controls src={b.payload.url} style={{ width: '100%' }} />;
      }
      return null;
    }

    const fieldId = unit.groupUuid;
    const errorId = `error_${fieldId}`;
    const vEntry = validationMap[fieldId];
    const hasError = vEntry && vEntry.state !== 'IDLE' && Boolean(vEntry.message);
    const val = answers[fieldId];
    const isLocked = lockedFieldUuids.has(fieldId);
    const firstBlock = unit.blocks[0];
    const wt = unit.widgetType;

    return (
      <div key={unit.unitId}>
        {unit.resolvedTitle && (
          <label
            htmlFor={`input_${fieldId}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 15,
              fontWeight: 600,
              letterSpacing: '-0.01em',
              marginBottom: 7,
            }}
          >
            <span>{unit.resolvedTitle}</span>
            {unit.isRequired && <span className="req-star">*</span>}
            {isLocked && (
              <span className="subtle-tag" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                <Lock size={10} /> Prefilled
              </span>
            )}
          </label>
        )}

        {(wt === 'INPUT_TEXT' ||
          wt === 'INPUT_EMAIL' ||
          wt === 'INPUT_NUMBER' ||
          wt === 'INPUT_PHONE_NUMBER' ||
          wt === 'INPUT_LINK' ||
          wt === 'INPUT_DATE' ||
          wt === 'INPUT_TIME') && (
          <input
            id={`input_${fieldId}`}
            className="doc-field-box"
            readOnly={isLocked}
            type={
              wt === 'INPUT_DATE'
                ? 'date'
                : wt === 'INPUT_TIME'
                ? 'time'
                : wt === 'INPUT_PHONE_NUMBER'
                ? 'tel'
                : 'text'
            }
            inputMode={wt === 'INPUT_NUMBER' ? 'decimal' : wt === 'INPUT_EMAIL' ? 'email' : undefined}
            placeholder={firstBlock?.payload?.placeholder || ''}
            value={val ?? ''}
            aria-required={unit.isRequired}
            aria-invalid={hasError ? 'true' : undefined}
            aria-describedby={hasError ? errorId : undefined}
            onChange={(e) => handleAnswerInput(unit, e.target.value)}
            onBlur={() => handleFieldBlur(unit)}
          />
        )}

        {wt === 'TEXTAREA' && (
          <textarea
            id={`input_${fieldId}`}
            className="doc-textarea"
            readOnly={isLocked}
            rows={firstBlock?.payload?.rows || 3}
            placeholder={firstBlock?.payload?.placeholder || ''}
            value={val ?? ''}
            aria-required={unit.isRequired}
            aria-invalid={hasError ? 'true' : undefined}
            aria-describedby={hasError ? errorId : undefined}
            onChange={(e) => handleAnswerInput(unit, e.target.value)}
            onBlur={() => handleFieldBlur(unit)}
          />
        )}

        {/* Yes / No Segmented Toggle */}
        {wt === 'YES_NO' && (() => {
          const yesLabel = firstBlock?.payload?.yesLabel || 'Yes';
          const noLabel = firstBlock?.payload?.noLabel || 'No';
          return (
            <div
              className="yesno-group"
              role="radiogroup"
              aria-invalid={hasError ? 'true' : undefined}
              aria-describedby={hasError ? errorId : undefined}
            >
              {[yesLabel, noLabel].map((choice) => (
                <button
                  key={choice}
                  type="button"
                  role="radio"
                  disabled={isLocked}
                  aria-checked={val === choice}
                  className={`yesno-btn ${val === choice ? 'selected' : ''}`}
                  onClick={() => handleAnswerInput(unit, choice)}
                >
                  {choice}
                </button>
              ))}
            </div>
          );
        })()}

        {/* Repeatable Table */}
        {wt === 'REPEATABLE_TABLE' && (() => {
          const cols = Array.isArray(firstBlock?.payload?.columns) ? firstBlock.payload.columns : [];
          const maxRows = Number(firstBlock?.payload?.maxRows || 10);
          const makeEmptyRow = () => {
            const obj = {};
            cols.forEach((c) => {
              obj[c.label || c.id] = '';
            });
            return obj;
          };
          const currentRows =
            Array.isArray(val) && val.length > 0 ? val : [makeEmptyRow()];

          const updateCell = (rIdx, colKey, cellVal) => {
            const copy = currentRows.map((r, i) =>
              i === rIdx ? { ...r, [colKey]: cellVal } : r
            );
            handleAnswerInput(unit, copy);
          };

          const addTableRow = () => {
            if (currentRows.length >= maxRows) return;
            handleAnswerInput(unit, [...currentRows, makeEmptyRow()]);
          };

          const removeTableRow = (rIdx) => {
            if (currentRows.length <= 1) return;
            handleAnswerInput(
              unit,
              currentRows.filter((_, i) => i !== rIdx)
            );
          };

          return (
            <div className="repeatable-table-box">
              <table className="repeatable-table">
                <thead>
                  <tr>
                    {cols.map((c, cIdx) => (
                      <th key={c.id || cIdx}>{c.label || `Column ${cIdx + 1}`}</th>
                    ))}
                    <th style={{ width: 38 }} />
                  </tr>
                </thead>
                <tbody>
                  {currentRows.map((rowObj, rIdx) => (
                    <tr key={rIdx}>
                      {cols.map((c, cIdx) => {
                        const colKey = c.label || c.id;
                        return (
                          <td key={c.id || cIdx}>
                            <input
                              type="text"
                              className="table-cell-input"
                              placeholder={c.placeholder || ''}
                              value={rowObj[colKey] ?? ''}
                              onChange={(e) => updateCell(rIdx, colKey, e.target.value)}
                            />
                          </td>
                        );
                      })}
                      <td style={{ textAlign: 'center' }}>
                        {currentRows.length > 1 && (
                          <button
                            type="button"
                            className="gutter-icon danger"
                            onClick={() => removeTableRow(rIdx)}
                            title="Remove row"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {currentRows.length < maxRows && (
                <div className="repeatable-table-footer">
                  <button type="button" className="btn btn-ghost btn-xs" onClick={addTableRow}>
                    <Plus size={12} /> Add another row
                  </button>
                  <span style={{ fontSize: 11.5, color: 'var(--fg-muted)' }}>
                    {currentRows.length} / {maxRows} rows
                  </span>
                </div>
              )}
            </div>
          );
        })()}

        {wt === 'MULTIPLE_CHOICE_OPTION' && (
          <div
            className="doc-options-list"
            role="radiogroup"
            aria-invalid={hasError ? 'true' : undefined}
            aria-describedby={hasError ? errorId : undefined}
          >
            {unit.blocks.map((opt, oIdx) => {
              const optText = opt.payload?.text || `Option ${oIdx + 1}`;
              const selected = val === optText;
              return (
                <button
                  key={opt.uuid}
                  type="button"
                  role="radio"
                  disabled={isLocked}
                  aria-checked={selected}
                  className={`respondent-choice ${selected ? 'selected' : ''}`}
                  onClick={() => handleAnswerInput(unit, optText)}
                >
                  <span className="choice-badge">{String.fromCharCode(65 + (oIdx % 26))}</span>
                  <span>{optText}</span>
                </button>
              );
            })}
          </div>
        )}

        {(wt === 'CHECKBOX' || wt === 'MULTI_SELECT_OPTION') && (
          <div
            className="doc-options-list"
            role="group"
            aria-invalid={hasError ? 'true' : undefined}
            aria-describedby={hasError ? errorId : undefined}
          >
            {unit.blocks.map((opt, oIdx) => {
              const optText = opt.payload?.text || `Option ${oIdx + 1}`;
              const arr = Array.isArray(val) ? val : [];
              const checked = arr.includes(optText);
              return (
                <button
                  key={opt.uuid}
                  type="button"
                  disabled={isLocked}
                  aria-pressed={checked}
                  className={`respondent-choice ${checked ? 'selected' : ''}`}
                  onClick={() =>
                    handleAnswerInput(
                      unit,
                      checked ? arr.filter((x) => x !== optText) : [...arr, optText]
                    )
                  }
                >
                  <span className="choice-badge">{checked ? '✓' : oIdx + 1}</span>
                  <span>{optText}</span>
                </button>
              );
            })}
          </div>
        )}

        {wt === 'DROPDOWN_OPTION' && (
          <select
            id={`input_${fieldId}`}
            className="doc-field-box"
            disabled={isLocked}
            value={val ?? ''}
            aria-invalid={hasError ? 'true' : undefined}
            aria-describedby={hasError ? errorId : undefined}
            onChange={(e) => handleAnswerInput(unit, e.target.value)}
            onBlur={() => handleFieldBlur(unit)}
          >
            <option value="">Select an option...</option>
            {unit.blocks.map((opt, oIdx) => {
              const t = opt.payload?.text || `Option ${oIdx + 1}`;
              return (
                <option key={opt.uuid} value={t}>
                  {t}
                </option>
              );
            })}
          </select>
        )}

        {wt === 'RESPONDENT_COUNTRY' && (
          <select
            id={`input_${fieldId}`}
            className="doc-field-box"
            disabled={isLocked}
            value={val ?? ''}
            aria-invalid={hasError ? 'true' : undefined}
            aria-describedby={hasError ? errorId : undefined}
            onChange={(e) => handleAnswerInput(unit, e.target.value)}
            onBlur={() => handleFieldBlur(unit)}
          >
            <option value="">{firstBlock?.payload?.placeholder || 'Select country...'}</option>
            {COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}

        {wt === 'LINEAR_SCALE' && (() => {
          const min = Number(firstBlock?.payload?.min ?? 1);
          const max = Number(firstBlock?.payload?.max ?? 10);
          const nums = [];
          for (let n = min; n <= Math.min(min + 12, max); n += 1) nums.push(n);
          return (
            <div>
              <div className="scale-pills">
                {nums.map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`scale-num-btn ${Number(val) === n && val !== undefined && val !== '' ? 'selected' : ''}`}
                    onClick={() => handleAnswerInput(unit, n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
              {(firstBlock?.payload?.minLabel || firstBlock?.payload?.maxLabel) && (
                <div style={{ display: 'flex', justifyContent: 'space-between', maxWidth: 420, fontSize: 12, color: 'var(--fg-muted)', marginTop: 6 }}>
                  <span>{firstBlock?.payload?.minLabel}</span>
                  <span>{firstBlock?.payload?.maxLabel}</span>
                </div>
              )}
            </div>
          );
        })()}

        {wt === 'RATING' && (() => {
          const maxStars = Number(firstBlock?.payload?.maxStars ?? 5);
          const currentStars = Number(val) || 0;
          return (
            <div style={{ display: 'inline-flex', gap: 6 }}>
              {Array.from({ length: maxStars }).map((_, sIdx) => {
                const sv = sIdx + 1;
                return (
                  <button
                    key={sv}
                    type="button"
                    aria-label={`${sv} star`}
                    className={`scale-num-btn ${currentStars >= sv ? 'selected' : ''}`}
                    onClick={() => handleAnswerInput(unit, sv)}
                  >
                    ★
                  </button>
                );
              })}
            </div>
          );
        })()}

        {wt === 'RANKING_OPTION' && (() => {
          const defaultOrder = unit.blocks.map((b, i) => b.payload?.text || `Item ${i + 1}`);
          const currentOrder =
            Array.isArray(val) && val.length === defaultOrder.length ? val : defaultOrder;
          const moveItem = (idx, dir) => {
            const target = idx + dir;
            if (target < 0 || target >= currentOrder.length) return;
            const copy = [...currentOrder];
            const [item] = copy.splice(idx, 1);
            copy.splice(target, 0, item);
            handleAnswerInput(unit, copy);
          };
          return (
            <div className="doc-options-list">
              {currentOrder.map((itemText, idx) => (
                <div
                  key={`${itemText}-${idx}`}
                  className={`respondent-choice ${Array.isArray(val) ? 'selected' : ''}`}
                  style={{ justifyContent: 'space-between', cursor: 'default' }}
                  onClick={() => {
                    if (!Array.isArray(val)) handleAnswerInput(unit, currentOrder);
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                    <span className="choice-badge">{idx + 1}</span>
                    <span>{itemText}</span>
                  </span>
                  <span style={{ display: 'inline-flex', gap: 2 }}>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={idx === 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        moveItem(idx, -1);
                      }}
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={idx === currentOrder.length - 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        moveItem(idx, 1);
                      }}
                    >
                      <ArrowDown size={13} />
                    </button>
                  </span>
                </div>
              ))}
            </div>
          );
        })()}

        {wt === 'MATRIX' && (() => {
          const mRows = unit.blocks.filter((b) => b.type === 'MATRIX_ROW');
          const mCols = unit.blocks.filter((b) => b.type === 'MATRIX_COLUMN');
          const currentObj = val && typeof val === 'object' && !Array.isArray(val) ? val : {};
          return (
            <div className="repeatable-table-box">
              <table className="repeatable-table">
                <thead>
                  <tr>
                    <th />
                    {mCols.map((c) => (
                      <th key={c.uuid} style={{ textAlign: 'center' }}>
                        {c.payload?.text}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {mRows.map((r) => (
                    <tr key={r.uuid}>
                      <td>{r.payload?.text}</td>
                      {mCols.map((c) => {
                        const colLabel = c.payload?.text || c.uuid;
                        return (
                          <td key={c.uuid} style={{ textAlign: 'center' }}>
                            <input
                              type="radio"
                              name={`matrix_${fieldId}_${r.uuid}`}
                              checked={currentObj[r.uuid] === colLabel}
                              onChange={() =>
                                handleAnswerInput(unit, { ...currentObj, [r.uuid]: colLabel })
                              }
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })()}

        {wt === 'FILE_UPLOAD' && (
          <div>
            <input
              id={`input_${fieldId}`}
              type="file"
              accept={firstBlock?.payload?.accept || '*'}
              className="doc-field-box"
              style={{ paddingTop: 6 }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                handleAnswerInput(
                  unit,
                  f ? `${f.name} (${Math.max(1, Math.round(f.size / 1024))} KB)` : ''
                );
              }}
            />
          </div>
        )}

        {wt === 'SIGNATURE' && (
          <input
            id={`input_${fieldId}`}
            type="text"
            className="doc-field-box"
            style={{ fontStyle: 'italic', fontSize: 16 }}
            placeholder={firstBlock?.payload?.placeholder || 'Type full name to sign'}
            value={val ?? ''}
            aria-invalid={hasError ? 'true' : undefined}
            aria-describedby={hasError ? errorId : undefined}
            onChange={(e) => handleAnswerInput(unit, e.target.value)}
            onBlur={() => handleFieldBlur(unit)}
          />
        )}

        {wt === 'PAYMENT' && (() => {
          const boundUuid = firstBlock?.payload?.amountFieldUuid;
          const liveAmount =
            boundUuid && runtime.calculatedValues[boundUuid] !== undefined
              ? runtime.calculatedValues[boundUuid]
              : firstBlock?.payload?.baseAmount ?? 29;
          const currency = firstBlock?.payload?.currency || 'USD';
          const confirmed = Boolean(val);
          return (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 12 }}>
              <button
                type="button"
                className={`btn ${confirmed ? 'btn-primary' : 'btn-outline'} btn-lg`}
                onClick={() =>
                  handleAnswerInput(unit, confirmed ? '' : `Authorized ${currency} ${liveAmount}`)
                }
              >
                {confirmed ? `Authorized ${currency} ${liveAmount} ✓` : `Pay ${currency} ${liveAmount}`}
              </button>
            </div>
          );
        })()}

        {hasError && (
          <div
            id={errorId}
            className="isiform-validation-error"
            role="alert"
          >
            <AlertCircle size={13} />
            <span>{vEntry.message}</span>
          </div>
        )}
      </div>
    );
  };

  // Terminal Thank-You + Official Receipt & Status Tracker Link
  if (completedState) {
    const tyPage =
      runtime.thankYouPages[completedState.thankYouIndex] || runtime.thankYouPages[0];
    return (
      <div className="porcelain-stage" style={accentStyle}>
        <div className="doc-page">
          {tyPage && tyPage.rows.length > 0 ? (
            <div className="runtime-rows">
              {tyPage.rows.map((row) => (
                <div key={row.rowId} className="runtime-row">
                  {row.columns.map((col) => (
                    <div
                      key={col.columnId}
                      className="runtime-col"
                      style={{ width: `${col.ratio}%` }}
                    >
                      {col.units.map((u) => renderUnit(u))}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <div>
              <h1 className="page-heading" style={{ marginBottom: 8 }}>
                Thank you
              </h1>
              <p style={{ color: 'var(--fg-secondary)', margin: 0 }}>
                Your response has been submitted.
              </p>
            </div>
          )}

          {settings?.enableReceipt !== false && (
            <div className="receipt-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--fg-secondary)' }}>
                  Submission receipt
                </span>
                {completedState.isEncrypted && (
                  <span className="inline-status e2ee">
                    <Lock size={12} /> End-to-end encrypted
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13.5 }}>
                <div>
                  <span style={{ color: 'var(--fg-muted)' }}>Reference ID: </span>
                  <code className="tabular-nums" style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                    {completedState.submissionId}
                  </code>
                </div>
                <div>
                  <span style={{ color: 'var(--fg-muted)' }}>Timestamp: </span>
                  <span className="tabular-nums">
                    {new Date(completedState.submittedAt).toLocaleString()}
                  </span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-outline btn-xs" onClick={downloadReceipt}>
                  <Download size={13} /> Download receipt
                </button>
                {!isPreviewMode && settings?.enableStatusTracker !== false && (
                  <a
                    href={`/track/${completedState.submissionId}`}
                    className="btn btn-outline btn-xs"
                  >
                    <ExternalLink size={13} /> Track status
                  </a>
                )}
              </div>
            </div>
          )}

          {isPreviewMode && (
            <div style={{ marginTop: 26 }}>
              <button type="button" className="btn btn-outline" onClick={resetPreview}>
                <RotateCcw size={14} /> Restart preview
              </button>
            </div>
          )}
        </div>

        <footer className="published-trademark">
          <a
            href="/"
            className="published-trademark-link"
            target={isPreviewMode ? '_blank' : undefined}
            rel={isPreviewMode ? 'noopener noreferrer' : undefined}
            aria-label="Powered by isiform"
          >
            <span>Made with</span>
            <span className="brand-schoolbell published-trademark-logo">isiform</span>
          </a>
        </footer>
      </div>
    );
  }

  const isLastRespondentPage = safePageIdx >= pages.length - 1 && activePage?.jumpTarget === null;
  const primaryButtonLabel = isLastRespondentPage
    ? settings?.submitButtonLabel || activePage?.buttonLabel || 'Submit'
    : activePage?.buttonLabel || 'Next';

  return (
    <div style={accentStyle}>
      {pages.length > 1 && !isPreviewMode && (
        <div className="top-progress-line">
          <div
            className="top-progress-fill"
            style={{ width: `${Math.round(((safePageIdx + 1) / pages.length) * 100)}%` }}
          />
        </div>
      )}

      <div className="porcelain-stage">
        <div className="doc-page">
          {/* Minimalist Preview Bar (only in Studio Preview tab) */}
          {isPreviewMode && (
            <div className="doc-meta-strip">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', flex: '1 1 220px' }}>
                <span className="inline-status" style={{ fontWeight: 600, color: 'var(--fg)' }}>
                  Live preview
                </span>
                <span className="meta-sep">·</span>
                <input
                  type="text"
                  aria-label="Simulated URL query parameters"
                  className="compact-input"
                  style={{ flex: '1 1 180px', maxWidth: 240, fontFamily: 'var(--font-mono)', fontSize: 12 }}
                  value={simulatedQueryStr}
                  onChange={(e) => setSimulatedQueryStr(e.target.value)}
                  placeholder="?utm_source=demo"
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {Object.entries(runtime.calculatedValues).map(([cfUuid, cfVal]) => (
                  <span key={cfUuid} className="kbd-hint">
                    {runtime.calculatedNames[cfUuid]}={String(cfVal)}
                  </span>
                ))}
                <button type="button" className="btn btn-ghost btn-xs" onClick={resetPreview}>
                  <RotateCcw size={13} /> Reset
                </button>
              </div>
            </div>
          )}

          <form
            id={`respondent-form-${formId || 'preview'}`}
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              advanceOrSubmit(false);
            }}
          >
            <div className="runtime-rows">
              {activePage?.rows.map((row) => (
                <div
                  key={row.rowId}
                  className={`runtime-row ${row.isMultiColumn ? 'is-multicol' : ''}`}
                >
                  {row.columns.map((col) => (
                    <div
                      key={col.columnId}
                      className="runtime-col"
                      style={{ width: `${col.ratio}%` }}
                    >
                      {col.units.map((u) => renderUnit(u))}
                    </div>
                  ))}
                </div>
              ))}
            </div>

            {submitServerError && (
              <div className="isiform-validation-error" role="alert" style={{ marginTop: 18 }}>
                <AlertCircle size={14} />
                <span>{submitServerError}</span>
              </div>
            )}

            <div
              style={{
                marginTop: 34,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                {pageHistory.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-outline btn-lg"
                    onClick={handleBackNavigation}
                  >
                    <ArrowLeft size={16} /> Back
                  </button>
                )}

                {runtime.completionDisabled ? (
                  <span className="inline-status" style={{ color: 'var(--fg-muted)' }}>
                    Submission disabled for selected answers
                  </span>
                ) : (
                  <button
                    type="submit"
                    className="btn btn-primary btn-lg"
                    style={{
                      background:
                        settings?.accentColor && settings.accentColor !== '#111111'
                          ? settings.accentColor
                          : undefined,
                    }}
                    disabled={submitting}
                  >
                    <span>{submitting ? 'Submitting...' : primaryButtonLabel}</span>
                    <ArrowRight size={16} />
                  </button>
                )}

                {isPreviewMode && showPreviewEscapeHatch && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => advanceOrSubmit(true)}
                  >
                    Continue anyway
                  </button>
                )}
              </div>

              {settings?.e2eeEnabled && (
                <span className="inline-status e2ee" style={{ fontSize: 12 }}>
                  <Lock size={12} /> End-to-end encrypted
                </span>
              )}
            </div>
          </form>
        </div>

        <footer className="published-trademark">
          <a
            href="/"
            className="published-trademark-link"
            target={isPreviewMode ? '_blank' : undefined}
            rel={isPreviewMode ? 'noopener noreferrer' : undefined}
            aria-label="Powered by isiform"
          >
            <span>Made with</span>
            <span className="brand-schoolbell published-trademark-logo">isiform</span>
          </a>
        </footer>
      </div>
    </div>
  );
}
