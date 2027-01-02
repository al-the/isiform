// Isomorphic zero-DOM email formatting & token-claim helpers shared across Cloudflare Worker and Express server.

export const EMAIL_ADDRESS_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmailAddress(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return trimmed.length >= 5 && trimmed.length <= 254 && EMAIL_ADDRESS_RE.test(trimmed);
}

export function normalizeEmailAddress(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return isValidEmailAddress(trimmed) ? trimmed : '';
}

function decodeBase64UrlUtf8(segment) {
  const normalized = String(segment || '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4 || 4)) % 4);
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(padded, 'base64').toString('utf8');
  }
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Extracts the authenticated user's sign-in email from a Firebase ID token payload
 * AFTER the token has been verified by Firebase Admin (/verify-owner or verifyIdToken).
 */
export function extractFirebaseTokenEmail(idToken, expectedProjectId = '', { requireVerified = false } = {}) {
  if (typeof idToken !== 'string') return '';
  const parts = idToken.trim().split('.');
  if (parts.length !== 3) return '';
  try {
    const payload = JSON.parse(decodeBase64UrlUtf8(parts[1]));
    if (!payload || typeof payload !== 'object') return '';
    if (expectedProjectId && payload.aud !== expectedProjectId) {
      return '';
    }
    if (payload.email_verified === false) {
      return '';
    }
    if (requireVerified && payload.email_verified !== true) {
      return '';
    }
    const direct = normalizeEmailAddress(payload.email);
    if (direct) return direct;
    const identityEmails = payload?.firebase?.identities?.email;
    if (Array.isArray(identityEmails) && identityEmails.length > 0) {
      return normalizeEmailAddress(identityEmails[0]);
    }
    return '';
  } catch {
    return '';
  }
}

export function escapeEmailHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeEmailHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function resolveOfficialEmailLogoUrl(originUrl = 'https://isiform.dev') {
  const safeBase = (sanitizeEmailHttpUrl(originUrl) || 'https://isiform.dev').replace(/\/+$/, '');
  // Email clients require a publicly reachable HTTPS asset URL; fall back to canonical isiform.dev for localhost previews
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(safeBase)) {
    return 'https://isiform.dev/isiform-email-logo.png';
  }
  return `${safeBase}/isiform-email-logo.png`;
}

export function buildEmailBrandHeaderHtml({ badgeLabel, originUrl = 'https://isiform.dev', badgeStyle = '' }) {
  const safeHome = sanitizeEmailHttpUrl(originUrl) || 'https://isiform.dev';
  const logoUrl = resolveOfficialEmailLogoUrl(safeHome);
  const defaultBadgeStyle =
    badgeStyle ||
    'display:inline-block;margin-left:10px;padding:3px 9px;border-radius:999px;background:#eef2ff;color:#475569;font-size:11px;font-weight:500;vertical-align:middle;';

  return `<a href="${escapeEmailHtml(safeHome)}" style="text-decoration:none;display:inline-block;vertical-align:middle;">` +
    `<img src="${escapeEmailHtml(logoUrl)}" alt="isiform" width="90" height="31" style="display:inline-block;vertical-align:middle;border:0;outline:none;height:31px;width:90px;font-size:20px;font-weight:700;color:#0f172a;" />` +
    `</a>` +
    (badgeLabel
      ? `<span style="${defaultBadgeStyle}">${escapeEmailHtml(badgeLabel)}</span>`
      : '');
}

export function formatSubmittedAtUtc(submittedAt) {
  const raw = String(submittedAt || '').trim();
  if (!raw) return '';
  try {
    const dt = new Date(raw);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toUTCString().replace('GMT', 'UTC');
    }
  } catch {
    // Keep raw string
  }
  return raw;
}

/**
 * Builds a concise, non-PII response alert email for the form owner (no full answered form fields),
 * featuring the official isiform logo header matching the submission copy email.
 */
export function buildOwnerNotificationEmail({
  formTitle,
  formId = '',
  submissionId,
  submittedAt,
  isEncrypted = false,
  workspaceUrl = 'https://isiform.dev',
  trackUrl = '',
}) {
  const cleanTitle =
    String(formTitle || 'Untitled form').replace(/[\r\n]+/g, ' ').trim().slice(0, 200) ||
    'Untitled form';
  const cleanFormId = String(formId || '').replace(/[\r\n]+/g, '').trim().slice(0, 40);
  const cleanSubId =
    String(submissionId || 'recorded').replace(/[\r\n]+/g, '').trim().slice(0, 80) || 'recorded';
  const submittedAtLabel = formatSubmittedAtUtc(submittedAt);
  const safeTitle = escapeEmailHtml(cleanTitle);
  const safeFormId = escapeEmailHtml(cleanFormId);
  const safeSubId = escapeEmailHtml(cleanSubId);
  const safeDate = escapeEmailHtml(submittedAtLabel);
  const safeWorkspaceUrl = sanitizeEmailHttpUrl(workspaceUrl) || 'https://isiform.dev';
  const safeTrackUrl = sanitizeEmailHttpUrl(trackUrl);
  const liveFormUrl = cleanFormId
    ? `${safeWorkspaceUrl.replace(/\/+$/, '')}/r/${encodeURIComponent(cleanFormId)}`
    : '';

  const storageLabel = isEncrypted
    ? 'End-to-end encrypted (Zero-Knowledge)'
    : 'Verified cloud storage';

  const brandHeaderHtml = buildEmailBrandHeaderHtml({
    badgeLabel: 'New response',
    originUrl: safeWorkspaceUrl,
    badgeStyle:
      'display:inline-block;margin-left:10px;padding:3px 9px;border-radius:999px;background:#ecfdf5;color:#047857;font-size:11px;font-weight:600;vertical-align:middle;',
  });

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>New response: ${safeTitle}</title>
  </head>
  <body style="margin:0;padding:28px 14px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
    <table role="presentation" style="width:100%;max-width:600px;margin:0 auto;border-collapse:collapse;">
      <tr>
        <td style="padding:0 4px 16px 4px;">
          ${brandHeaderHtml}
        </td>
      </tr>
      <tr>
        <td style="background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;padding:28px 26px;box-shadow:0 1px 3px rgba(15,23,42,0.04);">
          <div style="font-size:13px;font-weight:600;color:#047857;margin-bottom:6px;">
            You got a new response
          </div>
          <h1 style="margin:0 0 18px 0;font-size:22px;font-weight:700;letter-spacing:-0.02em;color:#0f172a;line-height:1.25;">
            ${safeTitle}
          </h1>

          <table role="presentation" style="width:100%;border-collapse:collapse;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
            <tr>
              <td style="padding:11px 14px;border-bottom:1px solid #e2e8f0;font-size:12.5px;color:#64748b;width:130px;">
                Receipt No.
              </td>
              <td style="padding:11px 14px;border-bottom:1px solid #e2e8f0;font-size:13.5px;font-weight:600;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#0f172a;">
                ${safeSubId}
              </td>
            </tr>
            ${
              safeDate
                ? `<tr>
                     <td style="padding:11px 14px;border-bottom:1px solid #e2e8f0;font-size:12.5px;color:#64748b;">
                       Submitted
                     </td>
                     <td style="padding:11px 14px;border-bottom:1px solid #e2e8f0;font-size:13.5px;color:#1e293b;">
                       ${safeDate}
                     </td>
                   </tr>`
                : ''
            }
            ${
              safeFormId
                ? `<tr>
                     <td style="padding:11px 14px;border-bottom:1px solid #e2e8f0;font-size:12.5px;color:#64748b;">
                       Form ID
                     </td>
                     <td style="padding:11px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#334155;">
                       ${safeFormId}
                     </td>
                   </tr>`
                : ''
            }
            <tr>
              <td style="padding:11px 14px;border-bottom:1px solid #e2e8f0;font-size:12.5px;color:#64748b;">
                Workflow status
              </td>
              <td style="padding:11px 14px;border-bottom:1px solid #e2e8f0;font-size:13.5px;color:#1e293b;font-weight:500;">
                Submitted
              </td>
            </tr>
            <tr>
              <td style="padding:11px 14px;font-size:12.5px;color:#64748b;">
                Storage mode
              </td>
              <td style="padding:11px 14px;font-size:13.5px;color:${isEncrypted ? '#15803d' : '#1e293b'};font-weight:${isEncrypted ? '600' : '400'};">
                ${escapeEmailHtml(storageLabel)}
              </td>
            </tr>
          </table>

          <p style="margin:16px 0 0 0;font-size:13px;color:#64748b;line-height:1.55;">
            ${
              isEncrypted
                ? 'To protect respondent privacy, answers stay end-to-end encrypted and are not included in email alerts. Open your workspace and unlock with your secret key to view the full submission.'
                : 'To keep respondent data private, individual answers are not included in email alerts. Open your isiform workspace to review the full response.'
            }
          </p>

          <div style="margin-top:22px;padding-top:18px;border-top:1px solid #f1f5f9;">
            <a href="${escapeEmailHtml(safeWorkspaceUrl)}" style="display:inline-block;padding:9px 16px;border-radius:8px;background:#0f172a;color:#ffffff;font-size:13px;font-weight:500;text-decoration:none;">
              View response in workspace &rarr;
            </a>
            ${
              safeTrackUrl
                ? `<a href="${escapeEmailHtml(safeTrackUrl)}" style="display:inline-block;margin-left:10px;padding:9px 14px;border-radius:8px;border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;font-size:13px;font-weight:500;text-decoration:none;">
                     Receipt status
                   </a>`
                : ''
            }
          </div>
        </td>
      </tr>
      <tr>
        <td style="padding:18px 4px 0 4px;text-align:center;font-size:12px;color:#94a3b8;">
          Sent to your form owner sign-in email because email notifications are enabled in Settings &middot;
          <a href="${escapeEmailHtml(safeWorkspaceUrl)}" style="color:#64748b;text-decoration:none;">isiform.dev</a>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const textLines = [
    `You got a new response — ${cleanTitle}`,
    `Receipt No.: ${cleanSubId}`,
    ...(submittedAtLabel ? [`Submitted: ${submittedAtLabel}`] : []),
    ...(cleanFormId ? [`Form ID: ${cleanFormId}`] : []),
    `Workflow status: Submitted`,
    `Storage mode: ${storageLabel}`,
    '',
    isEncrypted
      ? 'Answers are end-to-end encrypted and are not included in email alerts. Open your workspace with your secret key to view the full response.'
      : 'Individual answers are not included in email alerts. Open your isiform workspace to view the full response.',
    '',
    `View in workspace: ${safeWorkspaceUrl}`,
    ...(safeTrackUrl ? [`Receipt status: ${safeTrackUrl}`] : []),
    ...(liveFormUrl ? [`Live form: ${liveFormUrl}`] : []),
  ];

  const subject = `New response: ${cleanTitle} (${cleanSubId})`;

  return {
    subject,
    html,
    text: textLines.join('\n'),
  };
}
