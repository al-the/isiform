import React, { useState, useMemo, useEffect, useRef } from 'react';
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
  Upload,
  X,
  PenTool,
  Type,
  Check,
} from 'lucide-react';
import {
  deriveRuntimeState,
  resolveNextPageIndex,
  transitionFieldValidationState,
  reconcileQuestions,
  COUNTRIES,
  parseEmbedMedia,
  isTransparentEmbedParams,
  normalizeBlockAlign,
} from '../../shared/engine.js';
import { sanitizeHyperlinkUrl } from '../../shared/richText.js';
import { isEmbeddedIframe } from '../firebase.js';
import {
  encryptSubmissionPayload,
  encryptFileBuffer,
  isEncryptedFileAttachment,
} from '../utils/e2ee.js';
import PetitionCounterBar from './PetitionCounterBar.jsx';

function renderTextWithBreaks(text, allowNewline, keyPrefix) {
  if (!allowNewline || !text.includes('\n')) return text;
  const parts = text.split('\n');
  return parts.map((part, idx) => (
    <React.Fragment key={`${keyPrefix}-${idx}`}>
      {part}
      {idx < parts.length - 1 ? <br /> : null}
    </React.Fragment>
  ));
}

function renderFormattedInlineText(runs, fallbackText, allowNewline = false) {
  const safeRuns =
    Array.isArray(runs) && runs.length > 0
      ? runs
      : fallbackText
      ? [{ text: fallbackText }]
      : [];
  if (safeRuns.length === 0) return null;

  return safeRuns.map((run, idx) => {
    let content = renderTextWithBreaks(run.text || '', allowNewline, `r-${idx}`);
    if (run.underline) content = <u>{content}</u>;
    if (run.italic) content = <em>{content}</em>;
    if (run.bold) content = <strong>{content}</strong>;

    if (run.href) {
      const safeHref = sanitizeHyperlinkUrl(run.href);
      if (safeHref) {
        const isInternal = safeHref.startsWith('/');
        return (
          <a
            key={idx}
            href={safeHref}
            target={isInternal ? undefined : '_blank'}
            rel={isInternal ? undefined : 'noopener noreferrer'}
            className="rich-inline-link"
          >
            {content}
          </a>
        );
      }
    }

    return <React.Fragment key={idx}>{content}</React.Fragment>;
  });
}

const SAFE_SIGNATURE_DATA_URI_RE = /^data:image\/(png|jpeg|webp);base64,/i;

function SignaturePadInput({ id, value, placeholder, disabled, hasError, errorId, onChange, onBlur }) {
  const isDrawnValue = typeof value === 'string' && SAFE_SIGNATURE_DATA_URI_RE.test(value);
  const [mode, setMode] = useState('draw');
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef(null);
  const dprRef = useRef(1);
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    if (typeof value === 'string' && value && !SAFE_SIGNATURE_DATA_URI_RE.test(value)) {
      setMode('type');
    }
  }, []);

  // Size canvas backing store to match its CSS box × devicePixelRatio (prevents stretched/doubled strokes)
  useEffect(() => {
    if (mode !== 'draw') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    dprRef.current = dpr;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);

    const existing = valueRef.current;
    if (typeof existing === 'string' && SAFE_SIGNATURE_DATA_URI_RE.test(existing)) {
      const img = new Image();
      img.onload = () => {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        }
      };
      img.src = existing;
    }
  }, [mode]);

  const getPoint = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e) => {
    if (disabled) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture?.(e.pointerId);
    drawingRef.current = true;
    const pt = getPoint(e);
    lastPtRef.current = pt;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#111111';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.15 * dprRef.current, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const handlePointerMove = (e) => {
    if (!drawingRef.current || disabled) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const pt = getPoint(e);
    const prev = lastPtRef.current || pt;
    if (ctx) {
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 2.2 * dprRef.current;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    }
    lastPtRef.current = pt;
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPtRef.current = null;
    const canvas = canvasRef.current;
    if (canvas) {
      onChange(canvas.toDataURL('image/png'));
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    onChange('');
  };

  return (
    <div className="signature-widget">
      <div className="signature-tabs">
        <button
          type="button"
          className={`signature-tab ${mode === 'draw' ? 'active' : ''}`}
          disabled={disabled}
          onClick={() => setMode('draw')}
        >
          <PenTool size={12} /> Draw
        </button>
        <button
          type="button"
          className={`signature-tab ${mode === 'type' ? 'active' : ''}`}
          disabled={disabled}
          onClick={() => setMode('type')}
        >
          <Type size={12} /> Type
        </button>
        {value && !disabled && (
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            style={{ marginLeft: 'auto' }}
            onClick={clearCanvas}
          >
            Clear
          </button>
        )}
      </div>

      {mode === 'draw' ? (
        <div className="signature-canvas-wrap">
          <canvas
            ref={canvasRef}
            width={560}
            height={140}
            className="signature-canvas"
            aria-label="Draw your signature"
            aria-invalid={hasError ? 'true' : undefined}
            aria-describedby={hasError ? errorId : undefined}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />
          {!value && (
            <span className="signature-canvas-hint">Sign here with mouse or finger</span>
          )}
        </div>
      ) : (
        <input
          id={id}
          type="text"
          readOnly={disabled}
          className="doc-field-box"
          style={{ fontStyle: 'italic', fontSize: 17, fontFamily: 'Georgia, serif' }}
          placeholder={placeholder || 'Type full name to sign'}
          value={isDrawnValue ? '' : value ?? ''}
          aria-invalid={hasError ? 'true' : undefined}
          aria-describedby={hasError ? errorId : undefined}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
        />
      )}
    </div>
  );
}

export default function RespondentRuntime({
  formId,
  title,
  blocks,
  questions = [],
  settings = {},
  submissionCount = 0,
  isPreviewMode = false,
  isTransparentEmbed = false,
  initialQueryParams = {},
  onSubmitLiveResponse,
}) {
  const [answers, setAnswers] = useState({});
  const [lockedFieldUuids, setLockedFieldUuids] = useState(() => new Set());
  const [validationMap, setValidationMap] = useState({});
  const [fileErrorMap, setFileErrorMap] = useState({});
  const [uploadingFileMap, setUploadingFileMap] = useState({});
  const [honeypotVal, setHoneypotVal] = useState('');
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [pageHistory, setPageHistory] = useState([]);
  const [completedState, setCompletedState] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitServerError, setSubmitServerError] = useState('');
  const [showPreviewEscapeHatch, setShowPreviewEscapeHatch] = useState(false);
  const [previewBonusCount, setPreviewBonusCount] = useState(0);

  useEffect(() => {
    setPreviewBonusCount(0);
  }, [formId]);

  const displayedSubmissionCount = Math.max(
    0,
    (Number.isFinite(Number(submissionCount)) ? Math.floor(Number(submissionCount)) : 0) +
      (isPreviewMode ? previewBonusCount : 0)
  );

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

  const transparentMode = useMemo(
    () => Boolean(isTransparentEmbed || isTransparentEmbedParams(effectiveQueryParams)),
    [isTransparentEmbed, effectiveQueryParams]
  );
  const openLinksInNewTab = useMemo(
    () => Boolean(isPreviewMode || transparentMode || isEmbeddedIframe()),
    [isPreviewMode, transparentMode]
  );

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
      if (isPreviewMode && settings?.petitionModeEnabled) {
        setPreviewBonusCount((prev) => prev + 1);
      }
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
        ...(runtime.hasCaptcha ? { _hp_website: honeypotVal } : {}),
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
        const encryptedEnvelope = await encryptSubmissionPayload(
          settings.e2eePublicKey,
          {
            responses: structuredResponses,
            calculatedFields: runtime.calculatedValues,
            hiddenFields: runtime.hiddenNameMap,
            encryptedAt: new Date().toISOString(),
          },
          formId ? { formId } : {}
        );
        payloadBody = {
          encryptedEnvelope,
          ...(runtime.hasCaptcha ? { _hp_website: honeypotVal } : {}),
        };
      }

      const result = await onSubmitLiveResponse(payloadBody);
      if (result?.redirectUrl) {
        try {
          const parsedRedirect = new URL(result.redirectUrl);
          if (parsedRedirect.protocol === 'https:') {
            window.location.href = parsedRedirect.toString();
            return;
          }
        } catch {
          // Ignore malformed redirect URL
        }
      }
      const submissionId = result?.submissionId || 'recorded';
      const submittedAt = result?.submittedAt || new Date().toISOString();
      const isEncrypted = Boolean(result?.isEncrypted || settings?.e2eeEnabled);
      const receiptToken = typeof result?.receiptToken === 'string' ? result.receiptToken : '';

      // Privacy default (RISK-06): for E2EE forms, email receipts are strictly opt-in (autoEmailReceipt === true)
      const shouldSendEmailReceipt = isEncrypted
        ? settings?.autoEmailReceipt === true
        : settings?.autoEmailReceipt !== false;

      let emailReceiptSentTo = '';
      if (!isPreviewMode && formId && receiptToken && shouldSendEmailReceipt) {
        const emailQ = resolvedQuestions.find((q) => {
          if (q.type !== 'INPUT_EMAIL') return false;
          const fUuid = q.fields?.[0]?.uuid;
          const raw = fUuid ? answers[fUuid] : '';
          return typeof raw === 'string' && raw.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw.trim());
        });
        if (emailQ) {
          const recipient = answers[emailQ.fields[0].uuid].trim();
          const items = resolvedQuestions.map((q) => {
            const fUuid = q.fields?.[0]?.uuid;
            const rawVal = fUuid ? answers[fUuid] ?? null : null;
            if (isEncrypted) {
              if (isEncryptedFileAttachment(rawVal)) {
                return { label: q.title || 'Question', value: { __isiformEncryptedFile: true } };
              }
              return {
                label: q.title || 'Question',
                value:
                  rawVal !== null && rawVal !== '' && !(Array.isArray(rawVal) && rawVal.length === 0)
                    ? '[End-to-end encrypted]'
                    : null,
              };
            }
            return {
              label: q.title || 'Question',
              value: rawVal,
            };
          });
          try {
            const mailResp = await fetch('/api/public/receipt-email', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                formId,
                to: recipient,
                submissionId,
                receiptToken,
                submittedAt,
                isEncrypted,
                enableStatusTracker: settings?.enableStatusTracker !== false,
                items,
              }),
            });
            const mailData = await mailResp.json().catch(() => ({}));
            if (mailResp.ok && mailData?.ok) {
              emailReceiptSentTo = recipient;
            }
          } catch {
            // Never block completion screen if email delivery fails
          }
        }
      }

      setCompletedState({
        thankYouIndex: step.thankYouIndex ?? 0,
        submissionId,
        submittedAt,
        isEncrypted,
        emailReceiptSentTo,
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
    setFileErrorMap({});
    setHoneypotVal('');
    setCurrentPageIndex(0);
    setPageHistory([]);
    setCompletedState(null);
    setShowPreviewEscapeHatch(false);
    setSubmitServerError('');
    setPreviewBonusCount(0);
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
      const isCentered = normalizeBlockAlign(b.payload?.align) === 'center';
      const alignClass = isCentered ? 'block-align-center' : undefined;
      if (b.type === 'FORM_TITLE') {
        return (
          <h1
            key={b.uuid}
            className={`title-h1-input${isCentered ? ' block-align-center' : ''}`}
            style={{ margin: 0 }}
          >
            {unit.resolvedText
              ? renderFormattedInlineText(unit.resolvedTextRuns, unit.resolvedText, false)
              : 'Untitled'}
          </h1>
        );
      }
      if (b.type === 'HEADING_1') {
        return (
          <h2 key={b.uuid} className={alignClass} style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.025em', margin: 0 }}>
            {renderFormattedInlineText(unit.resolvedTextRuns, unit.resolvedText, false)}
          </h2>
        );
      }
      if (b.type === 'HEADING_2') {
        return (
          <h2 key={b.uuid} className={alignClass} style={{ fontSize: 19, fontWeight: 600, letterSpacing: '-0.02em', margin: 0 }}>
            {renderFormattedInlineText(unit.resolvedTextRuns, unit.resolvedText, false)}
          </h2>
        );
      }
      if (b.type === 'HEADING_3') {
        return (
          <h3 key={b.uuid} className={alignClass} style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>
            {renderFormattedInlineText(unit.resolvedTextRuns, unit.resolvedText, false)}
          </h3>
        );
      }
      if (b.type === 'TITLE') {
        if (!unit.resolvedText) return null;
        return (
          <p key={b.uuid} className={alignClass} style={{ margin: 0, fontSize: 15, fontWeight: 600, letterSpacing: '-0.01em' }}>
            {renderFormattedInlineText(unit.resolvedTextRuns, unit.resolvedText, false)}
          </p>
        );
      }
      if (b.type === 'TEXT') {
        if (!unit.resolvedText) return null;
        return (
          <p key={b.uuid} className={alignClass} style={{ margin: 0, color: 'var(--fg-secondary)', fontSize: 15, lineHeight: 1.65 }}>
            {renderFormattedInlineText(unit.resolvedTextRuns, unit.resolvedText, true)}
          </p>
        );
      }
      if (b.type === 'LABEL') {
        return (
          <span key={b.uuid} className={alignClass} style={{ fontSize: 13, color: 'var(--fg-muted)' }}>
            {renderFormattedInlineText(unit.resolvedTextRuns, unit.resolvedText, false)}
          </span>
        );
      }
      if (b.type === 'DIVIDER') {
        return <hr key={b.uuid} style={{ border: 'none', borderTop: '1px solid var(--border)', width: '100%' }} />;
      }
      if (b.type === 'IMAGE' && b.payload?.url) {
        const media = parseEmbedMedia(b.payload.url, 'IMAGE');
        if (!media) return null;
        return (
          <figure key={b.uuid} className={`embedded-figure${isCentered ? ' is-centered' : ''}`}>
            <img
              src={media.src}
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
      if (b.type === 'EMBED_VIDEO' && b.payload?.url) {
        const media = parseEmbedMedia(b.payload.url, 'EMBED_VIDEO');
        if (!media) return null;
        const isShortVideo = /youtube\.com\/shorts\//i.test(String(b.payload?.url || ''));
        return (
          <figure key={b.uuid} className={`embedded-figure${isCentered ? ' is-centered' : ''}`}>
            {media.kind === 'video' ? (
              <video
                controls
                src={media.src}
                className="embedded-figure-video is-runtime"
              />
            ) : (
              <iframe
                src={media.src}
                title={b.payload.caption || 'Embedded video'}
                sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
                referrerPolicy="strict-origin-when-cross-origin"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className={`embedded-figure-iframe${isShortVideo ? ' is-short' : ''}`}
              />
            )}
            {b.payload.caption && (
              <figcaption className="embedded-figcaption">{b.payload.caption}</figcaption>
            )}
          </figure>
        );
      }
      if (b.type === 'EMBED' && b.payload?.url) {
        const media = parseEmbedMedia(b.payload.url, 'EMBED');
        if (!media) return null;
        return (
          <iframe
            key={b.uuid}
            src={media.src}
            title="Embedded content"
            sandbox="allow-scripts allow-presentation"
            referrerPolicy="no-referrer"
            style={{
              width: '100%',
              height: Number(b.payload.height) || 320,
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
            }}
          />
        );
      }
      if (b.type === 'EMBED_AUDIO' && b.payload?.url) {
        const media = parseEmbedMedia(b.payload.url, 'EMBED_AUDIO');
        if (!media) return null;
        return (
          <figure key={b.uuid} className="embedded-figure">
            <audio controls src={media.src} style={{ width: '100%' }} />
            {b.payload.caption && (
              <figcaption className="embedded-figcaption">{b.payload.caption}</figcaption>
            )}
          </figure>
        );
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
          const minRows = Math.max(1, Number(firstBlock?.payload?.minRows || 1));
          const maxRows = Math.max(minRows, Number(firstBlock?.payload?.maxRows || 10));
          const allowAddRows = firstBlock?.payload?.allowAddRows !== false;
          const makeEmptyRow = () => {
            const obj = {};
            cols.forEach((c) => {
              obj[c.label || c.id] = '';
            });
            return obj;
          };
          const currentRows =
            Array.isArray(val) && val.length > 0
              ? val
              : Array.from({ length: minRows }, () => makeEmptyRow());

          const updateCell = (rIdx, colKey, cellVal) => {
            if (isLocked) return;
            const copy = currentRows.map((r, i) =>
              i === rIdx ? { ...r, [colKey]: cellVal } : r
            );
            handleAnswerInput(unit, copy);
          };

          const addTableRow = () => {
            if (isLocked || !allowAddRows || currentRows.length >= maxRows) return;
            handleAnswerInput(unit, [...currentRows, makeEmptyRow()]);
          };

          const removeTableRow = (rIdx) => {
            if (isLocked || currentRows.length <= minRows) return;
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
                              readOnly={isLocked}
                              className="table-cell-input"
                              placeholder={c.placeholder || ''}
                              value={rowObj[colKey] ?? ''}
                              onChange={(e) => updateCell(rIdx, colKey, e.target.value)}
                            />
                          </td>
                        );
                      })}
                      <td style={{ textAlign: 'center' }}>
                        {!isLocked && currentRows.length > minRows && (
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
              {!isLocked && allowAddRows && currentRows.length < maxRows && (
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

        {wt === 'CHECKBOX' && (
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

        {wt === 'MULTI_SELECT_OPTION' && (
          <div
            className="multi-tag-grid"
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
                  className={`multi-tag-chip ${checked ? 'selected' : ''}`}
                  onClick={() =>
                    handleAnswerInput(
                      unit,
                      checked ? arr.filter((x) => x !== optText) : [...arr, optText]
                    )
                  }
                >
                  {checked && <Check size={13} />}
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
                    disabled={isLocked}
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
            <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
              {Array.from({ length: maxStars }).map((_, sIdx) => {
                const sv = sIdx + 1;
                return (
                  <button
                    key={sv}
                    type="button"
                    disabled={isLocked}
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
          const isConfirmed = Array.isArray(val) && val.length === defaultOrder.length;
          const moveItem = (idx, dir) => {
            if (isLocked) return;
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
                  className={`respondent-choice ${isConfirmed ? 'selected' : ''}`}
                  style={{ justifyContent: 'space-between', cursor: isLocked ? 'default' : 'pointer' }}
                  onClick={() => {
                    if (!isLocked && !isConfirmed) handleAnswerInput(unit, currentOrder);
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
                      aria-label={`Move ${itemText} up`}
                      disabled={isLocked || idx === 0}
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
                      aria-label={`Move ${itemText} down`}
                      disabled={isLocked || idx === currentOrder.length - 1}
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
              {!isLocked && !isConfirmed && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 }}>
                  <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                    Use arrows to reorder, or confirm the current order.
                  </span>
                  <button
                    type="button"
                    className="btn btn-outline btn-xs"
                    onClick={() => handleAnswerInput(unit, currentOrder)}
                  >
                    <Check size={12} /> Confirm order
                  </button>
                </div>
              )}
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
                              disabled={isLocked}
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

        {wt === 'FILE_UPLOAD' && (() => {
          const accept = firstBlock?.payload?.accept || '*';
          const maxSizeMb = Number(firstBlock?.payload?.maxSizeMb || 10);
          const isE2eeForm = Boolean(settings?.e2eeEnabled && settings?.e2eePublicKey);
          const localFileErr = fileErrorMap[fieldId] || '';
          const uploadPhase = uploadingFileMap[fieldId] || '';
          const isUploading = Boolean(uploadPhase);
          const isEncryptedFile = isEncryptedFileAttachment(val);
          const fileDisplayLabel =
            val && typeof val === 'object' && (val.__isiformFile || val.__isiformEncryptedFile)
              ? `${val.name} (${Math.max(1, Math.round((val.size || 0) / 1024))} KB)`
              : typeof val === 'string'
              ? val
              : '';
          const handlePickedFile = async (f) => {
            if (!f) {
              setFileErrorMap((prev) => ({ ...prev, [fieldId]: '' }));
              setUploadingFileMap((prev) => ({ ...prev, [fieldId]: '' }));
              handleAnswerInput(unit, '');
              return;
            }
            if (f.size > maxSizeMb * 1024 * 1024) {
              setFileErrorMap((prev) => ({
                ...prev,
                [fieldId]: `File exceeds the ${maxSizeMb} MB limit (${(f.size / (1024 * 1024)).toFixed(1)} MB).`,
              }));
              return;
            }
            setFileErrorMap((prev) => ({ ...prev, [fieldId]: '' }));
            if (isPreviewMode || !formId) {
              handleAnswerInput(unit, `${f.name} (${Math.max(1, Math.round(f.size / 1024))} KB)`);
              return;
            }

            try {
              const fd = new FormData();
              let encryptedMetadata = null;

              if (isE2eeForm) {
                setUploadingFileMap((prev) => ({ ...prev, [fieldId]: 'encrypting' }));
                const plainBuffer = await f.arrayBuffer();
                const encryptedResult = await encryptFileBuffer(plainBuffer, {
                  formId,
                  fileName: f.name,
                  fileType: f.type || 'application/octet-stream',
                });
                encryptedMetadata = encryptedResult.metadata;
                fd.append('encrypted', '1');
                fd.append('file', encryptedResult.encryptedBlob, 'payload.enc');
                setUploadingFileMap((prev) => ({ ...prev, [fieldId]: 'uploading-encrypted' }));
              } else {
                setUploadingFileMap((prev) => ({ ...prev, [fieldId]: 'uploading' }));
                fd.append('file', f);
              }

              const resp = await fetch(`/api/public/forms/${encodeURIComponent(formId)}/upload`, {
                method: 'POST',
                body: fd,
              });
              const data = await resp.json().catch(() => ({}));
              if (!resp.ok || !data?.key) {
                throw new Error(data?.error || 'Upload failed. Please try again.');
              }

              if (isE2eeForm && encryptedMetadata) {
                handleAnswerInput(unit, {
                  ...encryptedMetadata,
                  key: data.key,
                  encryptedSize: data.size || encryptedMetadata.encryptedSize,
                });
              } else {
                handleAnswerInput(unit, {
                  __isiformFile: true,
                  name: data.name || f.name,
                  size: data.size || f.size,
                  type: data.type || f.type || 'application/octet-stream',
                  key: data.key,
                });
              }
            } catch (err) {
              setFileErrorMap((prev) => ({
                ...prev,
                [fieldId]: err?.message || 'Upload failed. Please try again.',
              }));
              handleAnswerInput(unit, '');
            } finally {
              setUploadingFileMap((prev) => ({ ...prev, [fieldId]: '' }));
            }
          };
          const uploadStatusText =
            uploadPhase === 'encrypting'
              ? 'Encrypting file locally...'
              : uploadPhase === 'uploading-encrypted'
              ? 'Uploading encrypted file...'
              : 'Uploading file...';
          return (
            <div>
              {isUploading ? (
                <div className="uploaded-file-pill" aria-live="polite">
                  {isE2eeForm ? (
                    <Lock size={14} color="var(--fg-secondary)" />
                  ) : (
                    <Upload size={14} color="var(--fg-secondary)" />
                  )}
                  <span style={{ flex: 1, fontSize: 13.5, color: 'var(--fg-secondary)' }}>
                    {uploadStatusText}
                  </span>
                </div>
              ) : fileDisplayLabel ? (
                <div className="uploaded-file-pill">
                  {isEncryptedFile ? (
                    <Lock size={14} color="var(--success)" />
                  ) : (
                    <Upload size={14} color="var(--fg-secondary)" />
                  )}
                  <span style={{ flex: 1, fontSize: 13.5, wordBreak: 'break-word' }}>
                    {fileDisplayLabel}
                    {isEncryptedFile ? (
                      <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--fg-muted)' }}>
                        · Encrypted
                      </span>
                    ) : null}
                  </span>
                  {!isLocked && (
                    <button
                      type="button"
                      className="icon-btn"
                      title="Remove file"
                      aria-label="Remove uploaded file"
                      onClick={() => handlePickedFile(null)}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              ) : (
                <label
                  htmlFor={`input_${fieldId}`}
                  className={`runtime-file-dropzone ${isLocked ? 'disabled' : ''}`}
                  onDragOver={(e) => {
                    if (!isLocked) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    if (isLocked) return;
                    e.preventDefault();
                    const f = e.dataTransfer?.files?.[0];
                    if (f) handlePickedFile(f);
                  }}
                >
                  <Upload size={16} color="var(--fg-muted)" />
                  <span style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)' }}>
                    Click to choose a file or drag and drop
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                    {accept !== '*' ? `${accept} · ` : ''}Max {maxSizeMb} MB
                    {isE2eeForm ? ' · Encrypted locally before upload' : ''}
                  </span>
                  <input
                    id={`input_${fieldId}`}
                    type="file"
                    disabled={isLocked}
                    accept={accept}
                    style={{ display: 'none' }}
                    onChange={(e) => handlePickedFile(e.target.files?.[0] || null)}
                  />
                </label>
              )}
              {localFileErr && (
                <div className="isiform-validation-error" role="alert">
                  <AlertCircle size={13} />
                  <span>{localFileErr}</span>
                </div>
              )}
            </div>
          );
        })()}

        {wt === 'SIGNATURE' && (
          <SignaturePadInput
            id={`input_${fieldId}`}
            value={val ?? ''}
            placeholder={firstBlock?.payload?.placeholder || 'Type full name to sign'}
            disabled={isLocked}
            hasError={hasError}
            errorId={errorId}
            onChange={(nextSig) => handleAnswerInput(unit, nextSig)}
            onBlur={() => handleFieldBlur(unit)}
          />
        )}

        {wt === 'PAYMENT' && (
          <div style={{ fontSize: 13.5, color: 'var(--fg-muted)' }}>
            Payment collection is currently disabled on this form.
          </div>
        )}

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
      <div
        className={`porcelain-stage${transparentMode ? ' is-transparent-embed' : ''}`}
        style={accentStyle}
      >
        {!isPreviewMode && settings?.petitionModeEnabled && (
          <PetitionCounterBar
            count={displayedSubmissionCount}
            settings={settings}
            isOutsideForm
          />
        )}
        <div className="doc-page">
          {isPreviewMode && settings?.petitionModeEnabled && (
            <PetitionCounterBar
              count={displayedSubmissionCount}
              settings={settings}
              isPreviewMode
            />
          )}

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
                {completedState.emailReceiptSentTo && (
                  <div style={{ color: 'var(--success)', fontSize: 13 }}>
                    Copy emailed to <strong>{completedState.emailReceiptSentTo}</strong>
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-outline btn-xs" onClick={downloadReceipt}>
                  <Download size={13} /> Download receipt
                </button>
                {!isPreviewMode && settings?.enableStatusTracker !== false && (
                  <a
                    href={`/track/${completedState.submissionId}`}
                    className="btn btn-outline btn-xs"
                    target={openLinksInNewTab ? '_blank' : undefined}
                    rel={openLinksInNewTab ? 'noopener noreferrer' : undefined}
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
            target={openLinksInNewTab ? '_blank' : undefined}
            rel={openLinksInNewTab ? 'noopener noreferrer' : undefined}
            aria-label="Powered by isiform"
          >
            <span>Made with</span>
            <span className="brand-schoolbell published-trademark-logo">isiform</span>
          </a>
          {!isPreviewMode && (
            <p className="published-disclaimer">
              This content is created by the owner of the form. The data you submit will be sent to
              the form owner. isiform is not responsible for the privacy or security practices of
              its customers, including those of this form owner. Never submit passwords through
              this form.
            </p>
          )}
        </footer>
      </div>
    );
  }

  const isLastRespondentPage =
    activePage?.jumpTarget === 'THANK_YOU' ||
    (safePageIdx >= pages.length - 1 && activePage?.jumpTarget === null);
  const primaryButtonLabel = isLastRespondentPage
    ? settings?.submitButtonLabel || activePage?.buttonLabel || 'Submit'
    : activePage?.buttonLabel || 'Next';

  return (
    <div className={transparentMode ? 'is-transparent-embed' : undefined} style={accentStyle}>
      {pages.length > 1 && !isPreviewMode && (
        <div className="top-progress-line">
          <div
            className="top-progress-fill"
            style={{ width: `${Math.round(((safePageIdx + 1) / pages.length) * 100)}%` }}
          />
        </div>
      )}

      <div className="porcelain-stage">
        {!isPreviewMode && settings?.petitionModeEnabled && (
          <PetitionCounterBar
            count={displayedSubmissionCount}
            settings={settings}
            isOutsideForm
          />
        )}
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
                {isPreviewMode && settings?.petitionModeEnabled && (
                  <button
                    type="button"
                    className="btn btn-outline btn-xs"
                    title="Simulate a live signature in preview"
                    onClick={() => setPreviewBonusCount((prev) => prev + 1)}
                  >
                    <Plus size={12} /> +1 sign
                  </button>
                )}
                <button type="button" className="btn btn-ghost btn-xs" onClick={resetPreview}>
                  <RotateCcw size={13} /> Reset
                </button>
              </div>
            </div>
          )}

          {isPreviewMode && settings?.petitionModeEnabled && (
            <PetitionCounterBar
              count={displayedSubmissionCount}
              settings={settings}
              isPreviewMode
            />
          )}

          <form
            id={`respondent-form-${formId || 'preview'}`}
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              advanceOrSubmit(false);
            }}
          >
            {runtime.hasCaptcha && (
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: '-9999px',
                  width: 1,
                  height: 1,
                  overflow: 'hidden',
                }}
              >
                <label>
                  Website
                  <input
                    type="text"
                    name="_hp_website"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypotVal}
                    onChange={(e) => setHoneypotVal(e.target.value)}
                  />
                </label>
              </div>
            )}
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
                    disabled={submitting || Object.values(uploadingFileMap).some(Boolean)}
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
            target={openLinksInNewTab ? '_blank' : undefined}
            rel={openLinksInNewTab ? 'noopener noreferrer' : undefined}
            aria-label="Powered by isiform"
          >
            <span>Made with</span>
            <span className="brand-schoolbell published-trademark-logo">isiform</span>
          </a>
          {!isPreviewMode && (
            <p className="published-disclaimer">
              This content is created by the owner of the form. The data you submit will be sent to
              the form owner. isiform is not responsible for the privacy or security practices of
              its customers, including those of this form owner. Never submit passwords through
              this form.
            </p>
          )}
        </footer>
      </div>
    </div>
  );
}
