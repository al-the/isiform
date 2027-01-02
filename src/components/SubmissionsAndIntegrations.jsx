import React, { useState, useEffect, useRef } from 'react';
import {
  Download,
  Trash2,
  Copy,
  Check,
  Send,
  Plus,
  ExternalLink,
  Lock,
  Unlock,
  KeyRound,
  Eye,
  X,
  Bell,
  BellOff,
  ChevronDown,
  SlidersHorizontal,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  createShortId,
  buildFormEmbedSnippet,
  PETITION_MAX_GOAL,
} from '../../shared/engine.js';
import {
  generateFormKeypair,
  decryptSubmissionPayload,
  decryptFileBuffer,
  createDecryptedFileBlob,
  isEncryptedFileAttachment,
  isSafePreviewMimeType,
  normalizeMimeType,
  redactEncryptedFileKeysForDisplay,
} from '../utils/e2ee.js';
import { auth } from '../firebase.js';
import { AiPluginPanel } from './AiPluginPanel.jsx';
import PetitionCounterBar from './PetitionCounterBar.jsx';

function isFileAttachment(val) {
  return Boolean(val && typeof val === 'object' && val.__isiformFile && typeof val.key === 'string');
}

function formatSizeKb(bytes) {
  if (typeof bytes !== 'number' || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatFileLabel(val) {
  const name = val?.name || 'attachment';
  const sizeLabel = formatSizeKb(val?.size);
  return sizeLabel ? `${name} (${sizeLabel})` : name;
}

function parseSafe(jsonStr, fallback) {
  if (!jsonStr) return fallback;
  try {
    return JSON.parse(jsonStr);
  } catch {
    return fallback;
  }
}

function isEncryptedEnvelope(parsed) {
  return Boolean(
    parsed &&
      !Array.isArray(parsed) &&
      (parsed.version === 'E2EE_V1' || parsed.version === 'E2EE_V2' || parsed.version === 'E2EE_V3')
  );
}

const SAFE_RASTER_DATA_URI_RE = /^data:image\/(png|jpeg|webp);base64,/i;

function sanitizeCsvCell(raw) {
  const str = String(raw ?? '');
  const safe = /^[\s\u0000-\u001F]*[=+\-@|]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function SubmissionsPanel({
  form,
  questions,
  submissions,
  onDeleteSubmission,
  onUpdateWorkflowStatus,
  browserNotificationsEnabled,
  notificationPermission,
  onToggleBrowserNotifications,
}) {
  const [selectedSub, setSelectedSub] = useState(null);
  const [deletingSubId, setDeletingSubId] = useState('');
  const [secretKeyInput, setSecretKeyInput] = useState('');
  const [decryptedBySubId, setDecryptedBySubId] = useState({});
  const [decryptError, setDecryptError] = useState('');

  // Clear in-memory E2EE secret key when switching between forms
  useEffect(() => {
    setSecretKeyInput('');
    setDecryptedBySubId({});
    setDecryptError('');
    setSelectedSub(null);
  }, [form?.id]);

  useEffect(() => {
    if (selectedSub && !submissions.some((s) => s.id === selectedSub.id)) {
      setSelectedSub(null);
    }
  }, [submissions, selectedSub]);

  const handleDeleteClick = async (subId) => {
    if (!onDeleteSubmission || deletingSubId === subId) return;
    setDeletingSubId(subId);
    try {
      await onDeleteSubmission(subId);
    } finally {
      setDeletingSubId((prev) => (prev === subId ? '' : prev));
    }
  };

  const hasEncryptedRows = submissions.some((s) =>
    isEncryptedEnvelope(parseSafe(s.responsesJson, null))
  );

  useEffect(() => {
    let active = true;
    async function tryDecryptAll() {
      if (!secretKeyInput.trim()) {
        setDecryptedBySubId({});
        setDecryptError('');
        return;
      }
      const nextMap = {};
      let failed = false;
      for (const sub of submissions) {
        const parsed = parseSafe(sub.responsesJson, null);
        if (isEncryptedEnvelope(parsed)) {
          try {
            const plain = await decryptSubmissionPayload(secretKeyInput.trim(), parsed, {
              expectedFormId: form?.id,
            });
            nextMap[sub.id] = plain.responses || [];
          } catch {
            failed = true;
          }
        }
      }
      if (active) {
        setDecryptedBySubId(nextMap);
        setDecryptError(
          failed && Object.keys(nextMap).length === 0
            ? 'Secret key did not match these encrypted submissions.'
            : ''
        );
      }
    }
    tryDecryptAll();
    return () => {
      active = false;
    };
  }, [secretKeyInput, submissions, form?.id]);

  const getRowResponses = (sub) => {
    const parsed = parseSafe(sub.responsesJson, []);
    if (Array.isArray(parsed)) return { encrypted: false, responses: parsed };
    if (isEncryptedEnvelope(parsed)) {
      if (decryptedBySubId[sub.id]) {
        return { encrypted: false, decrypted: true, responses: decryptedBySubId[sub.id] };
      }
      return { encrypted: true, responses: [] };
    }
    return { encrypted: false, responses: [] };
  };

  const [downloadingKey, setDownloadingKey] = useState('');
  const [downloadAction, setDownloadAction] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const [previewFile, setPreviewFile] = useState(null);

  useEffect(() => {
    return () => {
      if (previewFile?.url) {
        URL.revokeObjectURL(previewFile.url);
      }
    };
  }, [previewFile]);

  useEffect(() => {
    if (!previewFile) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setPreviewFile(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewFile]);

  useEffect(() => {
    if (!secretKeyInput.trim()) {
      setPreviewFile(null);
    }
  }, [secretKeyInput]);

  const fetchProtectedFileResponse = async (fileKey) => {
    const token = await auth?.currentUser?.getIdToken();
    if (!token) throw new Error('Please sign in again to download attachments.');
    const resp = await fetch(`/api/files?key=${encodeURIComponent(fileKey)}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData?.error || 'Could not download file.');
    }
    return resp;
  };

  const triggerBlobDownload = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'attachment';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const downloadAttachment = async (fileObj) => {
    if (!isFileAttachment(fileObj)) return;
    setDownloadError('');
    setDownloadingKey(fileObj.key);
    setDownloadAction('download');
    try {
      const resp = await fetchProtectedFileResponse(fileObj.key);
      const blob = await resp.blob();
      triggerBlobDownload(blob, fileObj.name || 'attachment');
    } catch (err) {
      setDownloadError(err?.message || 'Could not download file.');
    } finally {
      setDownloadingKey('');
      setDownloadAction('');
    }
  };

  const openEncryptedAttachment = async (fileObj, mode = 'download') => {
    if (!isEncryptedFileAttachment(fileObj)) return;
    setDownloadError('');
    setDownloadingKey(fileObj.key);
    setDownloadAction(mode);
    try {
      const resp = await fetchProtectedFileResponse(fileObj.key);
      const encryptedBuffer = await resp.arrayBuffer();
      let plainBuffer;
      try {
        plainBuffer = await decryptFileBuffer(encryptedBuffer, fileObj, form.id);
      } catch {
        throw new Error(
          'Could not decrypt this attachment locally. The file may be corrupted or the key does not match this form.'
        );
      }
      const mimeType = normalizeMimeType(fileObj.type) || 'application/octet-stream';
      const blob = createDecryptedFileBlob(plainBuffer, mimeType);
      const fileName = fileObj.name || 'attachment';

      if (mode === 'preview' && isSafePreviewMimeType(mimeType)) {
        const url = URL.createObjectURL(blob);
        setPreviewFile({
          url,
          name: fileName,
          type: mimeType,
          size: fileObj.size || plainBuffer.byteLength,
          blob,
        });
      } else {
        triggerBlobDownload(blob, fileName);
      }
    } catch (err) {
      setDownloadError(err?.message || 'Could not decrypt attachment.');
    } finally {
      setDownloadingKey('');
      setDownloadAction('');
    }
  };

  const exportCsv = () => {
    if (!submissions.length) return;
    const headers = [
      'Reference ID',
      'Submitted At',
      'Workflow Status',
      ...questions.map((q) => `${q.title} [${q.id}]`),
    ];
    const rows = submissions.map((sub) => {
      const hiddenMeta = parseSafe(sub.hiddenFieldsJson, {});
      const rowData = getRowResponses(sub);
      const byQid = new Map();
      rowData.responses.forEach((r) => byQid.set(r.questionId, r.answer));
      return [
        sub.id,
        sub.submittedAt,
        hiddenMeta._workflowStatus || 'Submitted',
        ...questions.map((q) => {
          if (rowData.encrypted) return '[ENCRYPTED]';
          const val = byQid.get(q.id);
          if (val === undefined || val === null) return '';
          if (isFileAttachment(val) || isEncryptedFileAttachment(val)) return formatFileLabel(val);
          return typeof val === 'object' ? JSON.stringify(val) : String(val);
        }),
      ];
    });
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => sanitizeCsvCell(cell)).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${form.id}-responses.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="clean-view">
      <div className="clean-section">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h1 className="page-heading">Responses</h1>
            <p className="tabular-nums" style={{ margin: '6px 0 0', fontSize: 13.5, color: 'var(--fg-muted)' }}>
              {submissions.length} {submissions.length === 1 ? 'submission' : 'submissions'} · keyed by stable <code className="kbd-hint">questionId</code>
            </p>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {onToggleBrowserNotifications && notificationPermission !== 'unsupported' && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={onToggleBrowserNotifications}
                title={
                  notificationPermission === 'denied'
                    ? 'Notifications are blocked in your browser settings'
                    : browserNotificationsEnabled && notificationPermission === 'granted'
                    ? 'Pause live browser notifications for new responses'
                    : 'Get a browser notification when a new response arrives'
                }
              >
                {browserNotificationsEnabled && notificationPermission === 'granted' ? (
                  <>
                    <Bell size={14} color="var(--success)" /> Alerts on
                  </>
                ) : notificationPermission === 'denied' ? (
                  <>
                    <BellOff size={14} /> Alerts blocked
                  </>
                ) : (
                  <>
                    <Bell size={14} /> Browser alerts
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              className="btn btn-outline"
              disabled={submissions.length === 0}
              onClick={exportCsv}
            >
              <Download size={14} /> Export CSV
            </button>
          </div>
        </div>

        {downloadError && (
          <div
            role="alert"
            style={{
              padding: '10px 14px',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--danger-border)',
              background: 'var(--danger-bg)',
              color: 'var(--danger)',
              fontSize: 13,
            }}
          >
            {downloadError}
          </div>
        )}

        {/* E2EE Client-Side Unlock Bar */}
        {(hasEncryptedRows || form.settings?.e2eeEnabled) && (
          <div
            style={{
              padding: '16px 18px',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border)',
              background: 'var(--bg)',
              boxShadow: 'var(--shadow-prism-soft)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, flex: '1 1 260px' }}>
              {Object.keys(decryptedBySubId).length > 0 ? (
                <Unlock size={16} color="var(--success)" style={{ flexShrink: 0 }} />
              ) : (
                <Lock size={16} style={{ flexShrink: 0 }} />
              )}
              <span>
                <strong>Storage Mode (E2EE):</strong> Paste or upload your secret key to decrypt responses locally in your browser.
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', flex: '1 1 260px', justifyContent: 'flex-end' }}>
              <input
                type="password"
                autoComplete="new-password"
                aria-label="Form secret key"
                className="compact-input"
                style={{ flex: '1 1 180px', minWidth: 160, fontFamily: 'var(--font-mono)' }}
                placeholder="isiform_sk_..."
                value={secretKeyInput}
                onChange={(e) => setSecretKeyInput(e.target.value)}
              />
              <label className="btn btn-outline btn-xs" style={{ cursor: 'pointer' }}>
                Load .txt key
                <input
                  type="file"
                  accept=".txt"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setSecretKeyInput((await f.text()).trim());
                  }}
                />
              </label>
            </div>
            {decryptError && (
              <div style={{ width: '100%', fontSize: 12.5, color: 'var(--danger)' }}>
                {decryptError}
              </div>
            )}
          </div>
        )}

        {submissions.length === 0 ? (
          <div
            style={{
              padding: '52px 24px',
              textAlign: 'center',
              color: 'var(--fg-muted)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-lg)',
              background: 'var(--bg)',
              boxShadow: 'var(--shadow-prism-soft)',
            }}
          >
            No submissions yet. Publish your form to start collecting responses.
          </div>
        ) : (
          <div className="clean-table-wrap">
            <table className="clean-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Status</th>
                  {questions.map((q) => (
                    <th key={q.id}>
                      {q.title} <span className="kbd-hint">{q.id}</span>
                    </th>
                  ))}
                  <th />
                </tr>
              </thead>
              <tbody>
                {submissions.map((sub) => {
                  const hiddenMeta = parseSafe(sub.hiddenFieldsJson, {});
                  const status = hiddenMeta._workflowStatus || 'Submitted';
                  const rowInfo = getRowResponses(sub);
                  const byQid = new Map();
                  rowInfo.responses.forEach((r) => byQid.set(r.questionId, r.answer));

                  return (
                    <tr key={sub.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <div className="tabular-nums" style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5, fontWeight: 600 }}>
                          {sub.id}
                        </div>
                        <div className="tabular-nums" style={{ fontSize: 11.5, color: 'var(--fg-muted)' }}>
                          {new Date(sub.submittedAt).toLocaleDateString()}
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <select
                          aria-label="Submission workflow status"
                          className="compact-select"
                          value={status}
                          onChange={(e) => onUpdateWorkflowStatus?.(sub.id, e.target.value)}
                        >
                          <option value="Submitted">Submitted</option>
                          <option value="Under Review">Under Review</option>
                          <option value="Approved">Approved</option>
                          <option value="Action Required">Action Required</option>
                        </select>
                      </td>
                      {questions.map((q) => {
                        if (rowInfo.encrypted) {
                          return (
                            <td key={q.id}>
                              <span className="inline-status e2ee" style={{ fontSize: 12 }}>
                                <Lock size={11} /> Encrypted
                              </span>
                            </td>
                          );
                        }
                        const ans = byQid.get(q.id);
                        if (typeof ans === 'string' && SAFE_RASTER_DATA_URI_RE.test(ans)) {
                          return (
                            <td key={q.id}>
                              <img
                                src={ans}
                                alt="Drawn signature"
                                style={{
                                  maxHeight: 32,
                                  maxWidth: 120,
                                  objectFit: 'contain',
                                  display: 'block',
                                  background: '#fff',
                                  border: '1px solid var(--border-subtle)',
                                  borderRadius: 4,
                                  padding: 2,
                                }}
                              />
                            </td>
                          );
                        }
                        if (isEncryptedFileAttachment(ans)) {
                          const isBusy = downloadingKey === ans.key;
                          const canPreview = isSafePreviewMimeType(ans.type);
                          const sizeText = formatSizeKb(ans.size);
                          return (
                            <td key={q.id}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                  <Lock size={12} color="var(--success)" style={{ flexShrink: 0 }} />
                                  <span style={{ fontWeight: 500, wordBreak: 'break-word' }}>{ans.name}</span>
                                  {sizeText && (
                                    <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                                      · {sizeText}
                                    </span>
                                  )}
                                </div>
                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                                  {canPreview && (
                                    <button
                                      type="button"
                                      onClick={() => openEncryptedAttachment(ans, 'preview')}
                                      disabled={isBusy}
                                      className="btn btn-ghost btn-xs"
                                      style={{ padding: '2px 6px', height: 'auto', minHeight: 26, gap: 4 }}
                                    >
                                      <Eye size={12} />
                                      <span>{isBusy && downloadAction === 'preview' ? 'Decrypting…' : 'Preview'}</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => openEncryptedAttachment(ans, 'download')}
                                    disabled={isBusy}
                                    className="btn btn-ghost btn-xs"
                                    style={{ padding: '2px 6px', height: 'auto', minHeight: 26, gap: 4 }}
                                  >
                                    <Download size={12} />
                                    <span>{isBusy && downloadAction === 'download' ? 'Decrypting…' : 'Download'}</span>
                                  </button>
                                </div>
                              </div>
                            </td>
                          );
                        }
                        if (isFileAttachment(ans)) {
                          const isDownloading = downloadingKey === ans.key;
                          return (
                            <td key={q.id}>
                              <button
                                type="button"
                                onClick={() => downloadAttachment(ans)}
                                disabled={isDownloading}
                                title={`Download ${ans.name}`}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                  background: 'none',
                                  border: 'none',
                                  padding: 0,
                                  color: 'var(--fg)',
                                  fontSize: 'inherit',
                                  fontWeight: 500,
                                  cursor: isDownloading ? 'wait' : 'pointer',
                                  textDecoration: 'underline',
                                  textDecorationColor: 'var(--border-strong)',
                                  textUnderlineOffset: 3,
                                }}
                              >
                                <Download size={12} style={{ flexShrink: 0, opacity: 0.7 }} />
                                <span>{isDownloading ? 'Downloading…' : ans.name}</span>
                              </button>
                            </td>
                          );
                        }
                        const rendered =
                          ans === undefined || ans === null
                            ? '—'
                            : Array.isArray(ans)
                            ? ans
                                .map((item) =>
                                  typeof item === 'object' ? JSON.stringify(item) : String(item)
                                )
                                .join(', ')
                            : typeof ans === 'object'
                            ? JSON.stringify(ans)
                            : String(ans);
                        return <td key={q.id}>{rendered}</td>;
                      })}
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 4 }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            onClick={() => setSelectedSub(sub)}
                          >
                            JSON
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            title="Delete response"
                            disabled={deletingSubId === sub.id}
                            onClick={() => handleDeleteClick(sub.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedSub && (
        <div className="clean-section">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 13.5 }}>Payload · {selectedSub.id}</strong>
            <button type="button" className="btn btn-ghost btn-xs" onClick={() => setSelectedSub(null)}>
              Close
            </button>
          </div>
          <pre
            style={{
              margin: 0,
              padding: 14,
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border)',
              fontFamily: 'var(--font-mono)',
              fontSize: 12,
              overflowX: 'auto',
            }}
          >
            {JSON.stringify(
              {
                id: selectedSub.id,
                submittedAt: selectedSub.submittedAt,
                responses: redactEncryptedFileKeysForDisplay(
                  decryptedBySubId[selectedSub.id] || parseSafe(selectedSub.responsesJson, [])
                ),
                metadata: parseSafe(selectedSub.hiddenFieldsJson, {}),
              },
              null,
              2
            )}
          </pre>
        </div>
      )}

      {previewFile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewFile.name}`}
          onClick={() => setPreviewFile(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            background: 'rgba(15, 23, 42, 0.56)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 920,
              maxHeight: '90vh',
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-lg)',
              boxShadow: 'var(--shadow-prism-soft)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '14px 18px',
                borderBottom: '1px solid var(--border)',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--fg)', wordBreak: 'break-word' }}>
                  {previewFile.name}
                </div>
                <div className="tabular-nums" style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2 }}>
                  {formatSizeKb(previewFile.size)}
                  {formatSizeKb(previewFile.size) ? ' · ' : ''}
                  Decrypted locally in your browser
                </div>
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={() => triggerBlobDownload(previewFile.blob, previewFile.name)}
                >
                  <Download size={13} /> Download
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Close preview"
                  title="Close preview"
                  onClick={() => setPreviewFile(null)}
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div
              style={{
                flex: 1,
                overflow: 'auto',
                background: 'var(--bg-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 16,
                minHeight: 320,
              }}
            >
              {previewFile.type === 'application/pdf' ? (
                <iframe
                  src={previewFile.url}
                  title={previewFile.name}
                  style={{
                    width: '100%',
                    height: '72vh',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-sm)',
                    background: '#fff',
                  }}
                />
              ) : (
                <img
                  src={previewFile.url}
                  alt={previewFile.name}
                  referrerPolicy="no-referrer"
                  style={{
                    maxWidth: '100%',
                    maxHeight: '72vh',
                    objectFit: 'contain',
                    borderRadius: 'var(--radius-sm)',
                    display: 'block',
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function SharePanel({ form, questions, isSavedToCloud }) {
  const [copied, setCopied] = useState('');
  const [prefillQid, setPrefillQid] = useState(questions[0]?.id || '');
  const [prefillVal, setPrefillVal] = useState('');
  const [prefillLock, setPrefillLock] = useState(true);
  const [transparentEmbed, setTransparentEmbed] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const shareUrl = `${origin}/r/${form.id}`;
  const embedSnippet = buildFormEmbedSnippet({
    shareUrl,
    title: form.title,
    transparent: transparentEmbed,
  });

  const prefilledUrl = (() => {
    if (!prefillQid || !prefillVal.trim()) return shareUrl;
    const sp = new URLSearchParams();
    sp.set(`prefill_${prefillQid}`, prefillVal.trim());
    if (prefillLock) sp.set(`lock_${prefillQid}`, '1');
    return `${shareUrl}?${sp.toString()}`;
  })();

  const copy = (key, text) => {
    navigator.clipboard?.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(''), 1800);
  };

  return (
    <div className="clean-view">
      <div className="clean-section">
        <div>
          <h1 className="page-heading" style={{ marginBottom: 6 }}>
            Share form
          </h1>
          <p style={{ margin: 0, fontSize: 14, color: 'var(--fg-muted)' }}>
            Distribute your live form link, generate prefilled URLs, or embed anywhere.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            readOnly
            aria-label="Shareable respondent link"
            className="doc-field-box"
            style={{ flex: '1 1 280px', maxWidth: 480, fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
            value={shareUrl}
          />
          <button type="button" className="btn btn-outline" onClick={() => copy('url', shareUrl)}>
            {copied === 'url' ? <Check size={14} /> : <Copy size={14} />}
            {copied === 'url' ? 'Copied' : 'Copy link'}
          </button>
          {form.status === 'PUBLISHED' && isSavedToCloud && (
            <a
              href={shareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary"
            >
              <ExternalLink size={14} /> Open live form
            </a>
          )}
        </div>
      </div>

      {/* URL Prefill + Tamper-Lock Link Generator */}
      <div className="clean-section">
        <div>
          <h2 className="section-heading" style={{ marginBottom: 4 }}>
            Prefilled & locked link generator
          </h2>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--fg-muted)' }}>
            Pre-populate respondent fields via URL parameters and optionally lock them read-only.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            aria-label="Question to prefill"
            className="doc-field-box"
            style={{ flex: '1 1 200px', maxWidth: 260 }}
            value={prefillQid}
            onChange={(e) => setPrefillQid(e.target.value)}
          >
            <option value="">Select field...</option>
            {questions
              .filter((q) => q.fieldCategory === 'INPUT_FIELD')
              .map((q) => (
                <option key={q.id} value={q.id}>
                  {q.title} [{q.id}]
                </option>
              ))}
          </select>
          <input
            type="text"
            aria-label="Prefill value"
            className="doc-field-box"
            style={{ flex: '1 1 200px', maxWidth: 260 }}
            placeholder="Prefilled value..."
            value={prefillVal}
            onChange={(e) => setPrefillVal(e.target.value)}
          />
          <label style={{ fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 40 }}>
            <input
              type="checkbox"
              checked={prefillLock}
              onChange={(e) => setPrefillLock(e.target.checked)}
            />
            Lock field (read-only)
          </label>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            readOnly
            aria-label="Generated prefilled URL"
            className="doc-field-box"
            style={{ flex: '1 1 280px', maxWidth: 480, fontFamily: 'var(--font-mono)', fontSize: 12 }}
            value={prefilledUrl}
          />
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => copy('prefill', prefilledUrl)}
          >
            {copied === 'prefill' ? <Check size={14} /> : <Copy size={14} />}
            Copy prefilled link
          </button>
        </div>
      </div>

      <div className="clean-section">
        <div>
          <h2 className="section-heading" style={{ marginBottom: 4 }}>
            Embed iframe
          </h2>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--fg-muted)' }}>
            Choose the standard porcelain sheet or a transparent background that blends into your site while keeping the{' '}
            <strong>Made with isiform</strong> trademark.
          </p>
        </div>

        <div className="embed-toggle-row">
          <label className="zen-switch-label">
            <input
              type="checkbox"
              role="switch"
              className="zen-switch-input"
              checked={transparentEmbed}
              onChange={(e) => setTransparentEmbed(e.target.checked)}
            />
            <span className="zen-switch-text">Transparent background</span>
          </label>
          <span className="inline-status" style={{ color: 'var(--fg-muted)' }}>
            {transparentEmbed
              ? 'Transparent background · keeps trademark'
              : 'Standard background (current) · keeps trademark'}
          </span>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            readOnly
            aria-label="Embed snippet"
            className="doc-field-box"
            style={{ flex: '1 1 280px', maxWidth: 480, fontFamily: 'var(--font-mono)', fontSize: 12 }}
            value={embedSnippet}
          />
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => copy('embed', embedSnippet)}
          >
            {copied === 'embed' ? <Check size={14} /> : <Copy size={14} />}
            {copied === 'embed' ? 'Copied' : 'Copy code'}
          </button>
        </div>
      </div>
    </div>
  );
}

const DEFAULT_ADVANCED_SECTIONS = {
  routing: false,
  e2ee: false,
  petition: false,
  webhooks: false,
  ai: false,
};

export function SettingsAndWebhooksPanel({
  form,
  settings,
  questions,
  webhooks,
  submissionCount = 0,
  getIdToken,
  ownerEmail = '',
  openSectionRequest = null,
  onUpdateSettings,
  onToggleClosed,
  onToggleOwnerEmailNotifications,
  onCreateWebhook,
  onToggleWebhook,
  onDeleteWebhook,
  onTestWebhook,
  browserNotificationsEnabled,
  notificationPermission,
  onToggleBrowserNotifications,
}) {
  const [generatedSecretKey, setGeneratedSecretKey] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whDesc, setWhDesc] = useState('');
  const [testingId, setTestingId] = useState('');
  const [testNotice, setTestNotice] = useState('');
  const [aiConnectedCount, setAiConnectedCount] = useState(0);
  const [openSections, setOpenSections] = useState(() =>
    openSectionRequest?.section && openSectionRequest.section in DEFAULT_ADVANCED_SECTIONS
      ? { ...DEFAULT_ADVANCED_SECTIONS, [openSectionRequest.section]: true }
      : { ...DEFAULT_ADVANCED_SECTIONS }
  );
  const e2eeSectionRef = useRef(null);

  const petitionEnabled = Boolean(settings?.petitionModeEnabled);
  const petitionGoalNum =
    Number.isFinite(Number(settings?.petitionGoal)) && Number(settings?.petitionGoal) > 0
      ? Math.floor(Number(settings.petitionGoal))
      : 0;
  const petitionIsInfinity = petitionGoalNum === 0;
  const [lastFinitePetitionGoal, setLastFinitePetitionGoal] = useState(() =>
    petitionGoalNum > 0 ? petitionGoalNum : 100
  );
  const [petitionGoalDraft, setPetitionGoalDraft] = useState(() =>
    petitionGoalNum > 0 ? String(petitionGoalNum) : '100'
  );

  useEffect(() => {
    setGeneratedSecretKey('');
    if (petitionGoalNum > 0) {
      setLastFinitePetitionGoal(petitionGoalNum);
      setPetitionGoalDraft(String(petitionGoalNum));
    }
  }, [petitionGoalNum, form?.id]);

  useEffect(() => {
    const target = openSectionRequest?.section;
    if (!target || !(target in DEFAULT_ADVANCED_SECTIONS)) return;
    setOpenSections((prev) => ({ ...prev, [target]: true }));
    if (target === 'e2ee') {
      requestAnimationFrame(() => {
        e2eeSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  }, [openSectionRequest?.section, openSectionRequest?.nonce]);

  const handleSectionToggle = (key) => (e) => {
    const isOpen = e.currentTarget.open;
    setOpenSections((prev) => (prev[key] === isOpen ? prev : { ...prev, [key]: isOpen }));
  };

  const anyAdvancedOpen = Object.values(openSections).some(Boolean);
  const toggleAllAdvanced = () => {
    const nextState = !anyAdvancedOpen;
    setOpenSections({
      routing: nextState,
      e2ee: nextState,
      petition: nextState,
      webhooks: nextState,
      ai: nextState,
    });
  };

  const enableE2eeMode = async () => {
    const pair = await generateFormKeypair();
    setGeneratedSecretKey(pair.secretKey);
    setOpenSections((prev) => ({ ...prev, e2ee: true }));
    await onUpdateSettings({
      e2eeEnabled: true,
      e2eePublicKey: pair.publicKey,
      // Zero-knowledge default (RISK-06): keep respondent email receipts off unless explicitly re-enabled
      autoEmailReceipt: false,
    });
    // Auto-download secret key file for client-side E2EE decryption
    const blob = new Blob([pair.secretKey], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `isiform-secret-key-${form.id}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const disableE2eeMode = async () => {
    setGeneratedSecretKey('');
    await onUpdateSettings({
      e2eeEnabled: false,
      e2eePublicKey: '',
    });
  };

  const handleAddWebhook = async (e) => {
    e.preventDefault();
    const cleaned = whUrl.trim();
    if (!cleaned) return;
    if (!cleaned.startsWith('https://')) {
      setTestNotice('Webhook URLs must start with https://');
      return;
    }
    setTestNotice('');
    await onCreateWebhook({
      url: cleaned,
      description: whDesc.trim() || 'Webhook endpoint',
      signingLabel: `whsec_${createShortId(16)}`,
    });
    setWhUrl('');
    setWhDesc('');
  };

  const activeRoutingCustomizations = [
    Boolean(settings.uniqueSubmissionKey),
    Boolean(settings.redirectOnCompletion?.trim()),
    settings.enableStatusTracker === false,
  ].filter(Boolean).length;

  const activeWebhookCount = webhooks.filter((wh) => wh.isActive !== false).length;

  return (
    <div className="clean-view settings-view">
      {/* Page Header */}
      <header className="settings-page-header">
        <div>
          <h1 className="page-heading">Settings</h1>
          <p className="settings-page-subtitle">
            Control form availability, notifications, and optional advanced tools.
          </p>
        </div>
        <span className={`settings-status-pill ${form.isClosed ? 'is-muted' : 'is-active'}`}>
          <span className="settings-status-dot" aria-hidden="true" />
          {form.isClosed ? 'Closed' : 'Accepting responses'}
        </span>
      </header>

      {/* Basic Settings */}
      <section className="settings-group" aria-labelledby="settings-basic-heading">
        <div className="settings-group-header">
          <h2 id="settings-basic-heading" className="settings-group-title">
            Basic settings
          </h2>
        </div>

        {/* General Card */}
        <div className="settings-card">
          <div className="settings-card-section-label">General</div>

          <label className="settings-toggle-row">
            <span className="settings-toggle-copy">
              <span className="settings-toggle-title">Close form to new submissions</span>
              <span className="settings-toggle-desc">
                Pause incoming responses while keeping your form link and existing entries intact.
              </span>
            </span>
            <input
              type="checkbox"
              role="switch"
              className="zen-switch-input"
              checked={Boolean(form.isClosed)}
              onChange={(e) => onToggleClosed(e.target.checked)}
            />
          </label>

          <div className="settings-field-grid">
            <div className="settings-field">
              <label htmlFor="settings-submit-label" className="settings-field-label">
                Submit button label
              </label>
              <input
                id="settings-submit-label"
                type="text"
                className="doc-field-box"
                value={settings.submitButtonLabel || 'Submit'}
                onChange={(e) => onUpdateSettings({ submitButtonLabel: e.target.value })}
              />
            </div>

            <div className="settings-field">
              <label htmlFor="settings-submission-limit" className="settings-field-label">
                Response limit
              </label>
              <input
                id="settings-submission-limit"
                type="number"
                min={0}
                className="doc-field-box tabular-nums"
                value={settings.submissionLimit ?? 0}
                onChange={(e) =>
                  onUpdateSettings({ submissionLimit: Math.max(0, Number(e.target.value) || 0) })
                }
              />
              <span className="settings-field-hint">Set to 0 for unlimited responses.</span>
            </div>
          </div>
        </div>

        {/* Notifications & Receipts Card */}
        <div className="settings-card">
          <div className="settings-card-section-label">Notifications &amp; receipts</div>

          <div className="settings-toggle-list">
            <label className="settings-toggle-row">
              <span className="settings-toggle-copy">
                <span className="settings-toggle-title">Email me when a new response arrives</span>
                <span className="settings-toggle-desc">
                  {ownerEmail
                    ? `Sends instant alerts to ${ownerEmail}.`
                    : 'Uses your sign-in email address.'}
                </span>
              </span>
              <input
                type="checkbox"
                role="switch"
                name="notifyOwnerByEmail"
                className="zen-switch-input"
                checked={Boolean(settings.notifyOwnerByEmail)}
                onChange={(e) =>
                  onToggleOwnerEmailNotifications
                    ? onToggleOwnerEmailNotifications(e.target.checked)
                    : onUpdateSettings({ notifyOwnerByEmail: e.target.checked })
                }
              />
            </label>

            {onToggleBrowserNotifications && notificationPermission !== 'unsupported' && (
              <label className="settings-toggle-row">
                <span className="settings-toggle-copy">
                  <span className="settings-toggle-title">Browser notifications</span>
                  <span className="settings-toggle-desc">
                    {notificationPermission === 'denied'
                      ? 'Blocked in your browser settings.'
                      : 'Show a desktop alert whenever someone submits this form.'}
                  </span>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  className="zen-switch-input"
                  checked={Boolean(browserNotificationsEnabled && notificationPermission === 'granted')}
                  onChange={() => onToggleBrowserNotifications()}
                />
              </label>
            )}

            <label className="settings-toggle-row">
              <span className="settings-toggle-copy">
                <span className="settings-toggle-title">Submission receipt &amp; Reference ID</span>
                <span className="settings-toggle-desc">
                  Show an official confirmation receipt and Reference ID after completion.
                </span>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="zen-switch-input"
                checked={settings.enableReceipt !== false}
                onChange={(e) => onUpdateSettings({ enableReceipt: e.target.checked })}
              />
            </label>

            <label className="settings-toggle-row">
              <span className="settings-toggle-copy">
                <span className="settings-toggle-title">Auto-email copy to respondent</span>
                <span className="settings-toggle-desc">
                  {settings.e2eeEnabled
                    ? 'Off by default in E2EE mode so respondent emails stay inside encrypted storage.'
                    : 'Automatically send an HTML summary when an email field is filled.'}
                </span>
              </span>
              <input
                type="checkbox"
                role="switch"
                name="autoEmailReceipt"
                className="zen-switch-input"
                checked={
                  settings.e2eeEnabled
                    ? settings.autoEmailReceipt === true
                    : settings.autoEmailReceipt !== false
                }
                onChange={(e) => onUpdateSettings({ autoEmailReceipt: e.target.checked })}
              />
            </label>
          </div>
        </div>
      </section>

      {/* Advanced Settings (Collapsed by Default) */}
      <section className="settings-group" aria-labelledby="settings-advanced-heading">
        <div className="settings-group-header">
          <div>
            <h2 id="settings-advanced-heading" className="settings-group-title">
              Advanced settings
            </h2>
            <p className="settings-group-subtitle">
              Optional security, routing, campaign, and developer integrations.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={toggleAllAdvanced}
          >
            {anyAdvancedOpen ? 'Collapse all' : 'Expand all'}
          </button>
        </div>

        <div className="settings-disclosure-stack">
          {/* 1. Submission Rules & Routing */}
          <details
            className="settings-disclosure"
            open={openSections.routing}
            onToggle={handleSectionToggle('routing')}
          >
            <summary className="settings-disclosure-summary">
              <span className="settings-disclosure-icon" aria-hidden="true">
                <SlidersHorizontal size={15} />
              </span>
              <span className="settings-disclosure-meta">
                <span className="settings-disclosure-title">Submission rules &amp; routing</span>
                <span className="settings-disclosure-desc">
                  Completion redirect, field deduplication, and public status tracker
                </span>
              </span>
              <span className="settings-disclosure-trailing">
                <span
                  className={`settings-status-pill ${
                    activeRoutingCustomizations > 0 ? 'is-active' : 'is-muted'
                  }`}
                >
                  {activeRoutingCustomizations > 0
                    ? `${activeRoutingCustomizations} custom`
                    : 'Default'}
                </span>
                <span className="settings-disclosure-chevron" aria-hidden="true">
                  <ChevronDown size={16} />
                </span>
              </span>
            </summary>

            <div className="settings-disclosure-body">
              <div className="settings-field-grid">
                <div className="settings-field">
                  <label htmlFor="settings-dedupe-field" className="settings-field-label">
                    Deduplicate by field
                  </label>
                  <select
                    id="settings-dedupe-field"
                    className="doc-field-box"
                    value={settings.uniqueSubmissionKey || ''}
                    onChange={(e) => onUpdateSettings({ uniqueSubmissionKey: e.target.value })}
                  >
                    <option value="">Allow multiple submissions</option>
                    {questions
                      .filter((q) => q.fieldCategory === 'INPUT_FIELD')
                      .map((q) => (
                        <option key={q.id} value={q.id}>
                          Unique {q.title} [{q.id}]
                        </option>
                      ))}
                  </select>
                </div>

                <div className="settings-field">
                  <label htmlFor="settings-redirect-url" className="settings-field-label">
                    Redirect URL on completion
                  </label>
                  <input
                    id="settings-redirect-url"
                    type="url"
                    className="doc-field-box"
                    placeholder="https://..."
                    value={settings.redirectOnCompletion || ''}
                    onChange={(e) => onUpdateSettings({ redirectOnCompletion: e.target.value })}
                  />
                </div>
              </div>

              <label className="settings-toggle-row settings-toggle-row--bordered">
                <span className="settings-toggle-copy">
                  <span className="settings-toggle-title">Public status tracker page</span>
                  <span className="settings-toggle-desc">
                    Let respondents check live submission status via <code className="kbd-hint">/track/sub_...</code>.
                  </span>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  name="enableStatusTracker"
                  className="zen-switch-input"
                  checked={settings.enableStatusTracker !== false}
                  onChange={(e) => onUpdateSettings({ enableStatusTracker: e.target.checked })}
                />
              </label>
            </div>
          </details>

          {/* 2. End-to-End Encrypted Storage Mode */}
          <details
            ref={e2eeSectionRef}
            className="settings-disclosure"
            open={openSections.e2ee}
            onToggle={handleSectionToggle('e2ee')}
          >
            <summary className="settings-disclosure-summary">
              <span className="settings-disclosure-icon" aria-hidden="true">
                <KeyRound size={15} />
              </span>
              <span className="settings-disclosure-meta">
                <span className="settings-disclosure-title">End-to-End Encryption</span>
                <span className="settings-disclosure-desc">
                  Zero-knowledge browser encryption (ECDH P-256 + AES-256-GCM)
                </span>
              </span>
              <span className="settings-disclosure-trailing">
                <span className={`settings-status-pill ${settings.e2eeEnabled ? 'is-active' : 'is-muted'}`}>
                  {settings.e2eeEnabled ? 'Active' : 'Off'}
                </span>
                <span className="settings-disclosure-chevron" aria-hidden="true">
                  <ChevronDown size={16} />
                </span>
              </span>
            </summary>

            <div className="settings-disclosure-body">
              <div className="settings-inline-action">
                <p className="settings-body-text">
                  Respondent browsers encrypt answers and file attachments locally (ECDH P-256 + per-file AES-256-GCM) before submission. Uploaded files are stored anonymously as <code className="kbd-hint">.enc</code> blobs, and only your downloaded secret key can decrypt responses and files.
                </p>

                {settings.e2eeEnabled ? (
                  <button type="button" className="btn btn-outline" onClick={disableE2eeMode}>
                    Disable E2EE
                  </button>
                ) : (
                  <button type="button" className="btn btn-primary" onClick={enableE2eeMode}>
                    <Lock size={14} /> Enable E2EE &amp; download key
                  </button>
                )}
              </div>

              {generatedSecretKey && (
                <div className="receipt-box">
                  <div style={{ fontWeight: 600, fontSize: 13 }}>
                    Save your secret key — we never store a copy on the server:
                  </div>
                  <code
                    style={{
                      display: 'block',
                      wordBreak: 'break-all',
                      fontFamily: 'var(--font-mono)',
                      fontSize: 12.5,
                      padding: 12,
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius-xs)',
                    }}
                  >
                    {generatedSecretKey}
                  </code>
                </div>
              )}
            </div>
          </details>

          {/* 3. Live Petition Counter Bar */}
          <details
            className="settings-disclosure"
            open={openSections.petition}
            onToggle={handleSectionToggle('petition')}
          >
            <summary className="settings-disclosure-summary">
              <span className="settings-disclosure-icon" aria-hidden="true">
                <Users size={15} />
              </span>
              <span className="settings-disclosure-meta">
                <span className="settings-disclosure-title">Live petition counter</span>
                <span className="settings-disclosure-desc">
                  Animated public submission bar toward a target or infinity
                </span>
              </span>
              <span className="settings-disclosure-trailing">
                <span className={`settings-status-pill tabular-nums ${petitionEnabled ? 'is-active' : 'is-muted'}`}>
                  {petitionEnabled
                    ? petitionIsInfinity
                      ? 'Open · ♾️'
                      : `Target ${petitionGoalNum.toLocaleString()}`
                    : 'Off'}
                </span>
                <span className="settings-disclosure-chevron" aria-hidden="true">
                  <ChevronDown size={16} />
                </span>
              </span>
            </summary>

            <div className="settings-disclosure-body">
              <label className="settings-toggle-row">
                <span className="settings-toggle-copy">
                  <span className="settings-toggle-title">Enable live petition counter bar</span>
                  <span className="settings-toggle-desc">
                    {petitionEnabled
                      ? petitionIsInfinity
                        ? 'Active · open-ended toward ♾️'
                        : `Active · target ${petitionGoalNum.toLocaleString()}`
                      : 'Off · submission count stays private'}
                  </span>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  name="petitionModeEnabled"
                  className="zen-switch-input"
                  checked={petitionEnabled}
                  onChange={(e) => onUpdateSettings({ petitionModeEnabled: e.target.checked })}
                />
              </label>

              {petitionEnabled && (
                <div className="petition-settings-panel">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <span className="settings-field-label">Target mode</span>
                    <div className="petition-mode-segment" role="group" aria-label="Petition goal mode">
                      <button
                        type="button"
                        className={`petition-mode-btn${!petitionIsInfinity ? ' active' : ''}`}
                        aria-pressed={!petitionIsInfinity}
                        onClick={() => {
                          const nextGoal = Math.max(1, lastFinitePetitionGoal || 100);
                          onUpdateSettings({ petitionGoal: nextGoal });
                        }}
                      >
                        Desired amount
                      </button>
                      <button
                        type="button"
                        className={`petition-mode-btn${petitionIsInfinity ? ' active' : ''}`}
                        aria-pressed={petitionIsInfinity}
                        onClick={() => {
                          if (petitionGoalNum > 0) setLastFinitePetitionGoal(petitionGoalNum);
                          onUpdateSettings({ petitionGoal: 0 });
                        }}
                      >
                        <span aria-hidden="true">♾️</span> Infinity
                      </button>
                    </div>
                  </div>

                  <div className="settings-field-grid">
                    {!petitionIsInfinity ? (
                      <div className="settings-field">
                        <label htmlFor="petition-goal-input" className="settings-field-label">
                          Desired target amount
                        </label>
                        <input
                          id="petition-goal-input"
                          type="number"
                          min={1}
                          max={PETITION_MAX_GOAL}
                          className="doc-field-box tabular-nums"
                          value={petitionGoalDraft}
                          onChange={(e) => {
                            const rawStr = e.target.value;
                            setPetitionGoalDraft(rawStr);
                            if (rawStr.trim() === '') return;
                            const parsed = Math.floor(Number(rawStr));
                            if (Number.isFinite(parsed) && parsed >= 1) {
                              const nextGoal = Math.min(PETITION_MAX_GOAL, parsed);
                              setLastFinitePetitionGoal(nextGoal);
                              onUpdateSettings({ petitionGoal: nextGoal });
                            }
                          }}
                          onBlur={() => {
                            const parsed = Math.floor(Number(petitionGoalDraft));
                            const fallback = Math.max(1, lastFinitePetitionGoal || 100);
                            const nextGoal =
                              Number.isFinite(parsed) && parsed >= 1
                                ? Math.min(PETITION_MAX_GOAL, parsed)
                                : fallback;
                            setLastFinitePetitionGoal(nextGoal);
                            setPetitionGoalDraft(String(nextGoal));
                            if (nextGoal !== petitionGoalNum) {
                              onUpdateSettings({ petitionGoal: nextGoal });
                            }
                          }}
                        />
                        <div className="petition-preset-row" aria-label="Quick goal presets">
                          {[100, 500, 1000, 5000, 10000].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              className={`petition-preset-chip${petitionGoalNum === preset ? ' active' : ''}`}
                              onClick={() => {
                                setLastFinitePetitionGoal(preset);
                                setPetitionGoalDraft(String(preset));
                                onUpdateSettings({ petitionGoal: preset });
                              }}
                            >
                              {preset.toLocaleString()}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4 }}>
                        <span className="settings-field-label">Open-ended target</span>
                        <p className="settings-body-text">
                          Displays a continuous animated prismatic bar counting live toward ♾️ with no cap.
                        </p>
                      </div>
                    )}

                    <div className="settings-field">
                      <label htmlFor="petition-label-input" className="settings-field-label">
                        Counter label
                      </label>
                      <input
                        id="petition-label-input"
                        type="text"
                        maxLength={32}
                        className="doc-field-box"
                        placeholder="signatures"
                        value={settings.petitionLabel ?? 'signatures'}
                        onChange={(e) => onUpdateSettings({ petitionLabel: e.target.value.slice(0, 32) })}
                      />
                      <span className="settings-field-hint">
                        Shown beside the counter (e.g. signatures, supporters, pledges).
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--fg-muted)' }}>
                      Bar preview
                    </span>
                    <PetitionCounterBar
                      count={submissionCount}
                      settings={settings}
                      isPreviewMode
                      compact
                    />
                  </div>
                </div>
              )}
            </div>
          </details>

          {/* 4. Signed Webhooks */}
          <details
            className="settings-disclosure"
            open={openSections.webhooks}
            onToggle={handleSectionToggle('webhooks')}
          >
            <summary className="settings-disclosure-summary">
              <span className="settings-disclosure-icon" aria-hidden="true">
                <Send size={15} />
              </span>
              <span className="settings-disclosure-meta">
                <span className="settings-disclosure-title">Signed webhooks</span>
                <span className="settings-disclosure-desc">
                  Dispatch HMAC-SHA256 signed FORM_RESPONSE payloads on submit
                </span>
              </span>
              <span className="settings-disclosure-trailing">
                <span
                  className={`settings-status-pill tabular-nums ${
                    activeWebhookCount > 0 ? 'is-active' : 'is-muted'
                  }`}
                >
                  {webhooks.length === 0
                    ? 'None'
                    : activeWebhookCount === webhooks.length
                      ? `${webhooks.length} active`
                      : `${activeWebhookCount}/${webhooks.length} active`}
                </span>
                <span className="settings-disclosure-chevron" aria-hidden="true">
                  <ChevronDown size={16} />
                </span>
              </span>
            </summary>

            <div className="settings-disclosure-body">
              <p className="settings-body-text">
                Dispatches <code className="kbd-hint">FORM_RESPONSE</code> payloads signed with{' '}
                <code className="kbd-hint">X-Isiform-Signature</code> (HMAC-SHA256).
              </p>

              <form onSubmit={handleAddWebhook} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <input
                  type="url"
                  required
                  aria-label="Webhook URL"
                  className="doc-field-box"
                  style={{ flex: '1 1 240px', maxWidth: 360 }}
                  placeholder="https://hooks.example.com/isiform"
                  value={whUrl}
                  onChange={(e) => setWhUrl(e.target.value)}
                />
                <input
                  type="text"
                  aria-label="Webhook label"
                  className="doc-field-box"
                  style={{ flex: '1 1 160px', maxWidth: 220 }}
                  placeholder="Label (optional)"
                  value={whDesc}
                  onChange={(e) => setWhDesc(e.target.value)}
                />
                <button type="submit" className="btn btn-outline">
                  <Plus size={14} /> Add webhook
                </button>
              </form>

              {testNotice && <div style={{ fontSize: 13, color: 'var(--fg-secondary)' }}>{testNotice}</div>}

              {webhooks.length > 0 && (
                <div className="clean-table-wrap">
                  <table className="clean-table">
                    <thead>
                      <tr>
                        <th>Endpoint</th>
                        <th>Signing ID</th>
                        <th>Status</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {webhooks.map((wh) => (
                        <tr key={wh.id}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{wh.description}</div>
                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--fg-muted)' }}>
                              {wh.url}
                            </div>
                          </td>
                          <td>
                            <span className="kbd-hint">{wh.signingLabel}</span>
                          </td>
                          <td>
                            <span className={`inline-status tabular-nums ${wh.lastDeliveryStatus === 'delivered' ? 'live' : ''}`}>
                              {wh.lastDeliveryStatus || 'idle'} · {wh.deliveryCount || 0}
                            </span>
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'inline-flex', gap: 4 }}>
                              <button
                                type="button"
                                className="btn btn-outline btn-xs"
                                disabled={testingId === wh.id}
                                onClick={async () => {
                                  setTestingId(wh.id);
                                  setTestNotice('');
                                  try {
                                    const r = await onTestWebhook(wh.id);
                                    setTestNotice(`Test ping: ${r.deliveryStatus} (HTTP ${r.statusCode || 'net'})`);
                                  } catch (err) {
                                    setTestNotice(err?.message || 'Ping failed');
                                  } finally {
                                    setTestingId('');
                                  }
                                }}
                              >
                                <Send size={11} /> Test
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-xs"
                                onClick={() => onToggleWebhook(wh.id, !wh.isActive)}
                              >
                                {wh.isActive ? 'Pause' : 'Resume'}
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                onClick={() => onDeleteWebhook(wh.id)}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </details>

          {/* 5. AI Assistant */}
          <details
            className="settings-disclosure"
            open={openSections.ai}
            onToggle={handleSectionToggle('ai')}
          >
            <summary className="settings-disclosure-summary">
              <span className="settings-disclosure-icon" aria-hidden="true">
                <Sparkles size={15} />
              </span>
              <span className="settings-disclosure-meta">
                <span className="settings-disclosure-title">AI Assistant</span>
                <span className="settings-disclosure-desc">
                  Connect Google Gemini or MCP clients to write and publish forms
                </span>
              </span>
              <span className="settings-disclosure-trailing">
                <span className={`settings-status-pill tabular-nums ${aiConnectedCount > 0 ? 'is-active' : 'is-muted'}`}>
                  {aiConnectedCount > 0 ? `${aiConnectedCount} connected` : 'Not connected'}
                </span>
                <span className="settings-disclosure-chevron" aria-hidden="true">
                  <ChevronDown size={16} />
                </span>
              </span>
            </summary>

            <div className="settings-disclosure-body">
              <AiPluginPanel
                form={form}
                getIdToken={getIdToken}
                embedded
                onConnectedCountChange={setAiConnectedCount}
              />
            </div>
          </details>
        </div>
      </section>
    </div>
  );
}
