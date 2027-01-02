import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  FileText,
  PenLine,
} from 'lucide-react';
import {
  REPORT_SLUG_RE,
  formatCyberDate,
  parseCybersecurityReport,
  resolveReportBySlug,
  sortCybersecurityReports,
} from '../../shared/cybersecurity.js';

// Automatically load every dated Markdown report in docs/cybersecurity/<date>.md at build time
const RAW_REPORT_MODULES = import.meta.glob('../../docs/cybersecurity/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const TRUST_PILLARS = [
  {
    index: '01',
    title: 'Optional End-to-End Encryption',
    body: 'Turn on E2EE Storage Mode for sensitive forms. Answers and files lock inside the respondent’s browser before upload, and only your downloaded secret key can unlock them.',
    spec: 'Web Crypto · ECDH P-256 · AES-256-GCM · Local key only',
  },
  {
    index: '02',
    title: 'Private Storage & Account Isolation',
    body: 'Every form, draft, and submission is strictly isolated to its owner. Uploaded attachments sit in private cloud storage with public bucket access disabled and owner-verified downloads.',
    spec: 'Private storage · Public access off · Owner-checked downloads',
  },
  {
    index: '03',
    title: 'Explicit AI Assistant Controls',
    body: 'Connecting Gemini or an MCP tool always requires your direct approval first. Connected assistants cannot delete forms, cannot create API keys, never see encrypted answers, and disconnect in one click.',
    spec: 'OAuth 2.1 + PKCE · Granular scopes · Zero-knowledge E2EE',
  },
  {
    index: '04',
    title: 'Open Source & Routine Verification',
    body: 'No hidden black boxes. Anyone can inspect our open-source code on GitHub, verify our automated security checks, and follow our brief monthly status summaries below.',
    spec: 'MIT License · Automated tests · Monthly status checks',
  },
];

const FAQ_ITEMS = [
  {
    id: 'faq-e2ee',
    question: 'Can isiform read answers submitted to encrypted forms?',
    answer:
      'No. When End-to-End Encrypted Storage Mode is enabled on a form, the respondent’s browser encrypts answers and file attachments before they reach our servers. Your secret key is generated on your device and never uploaded to isiform—so if you lose your key, we cannot recover those encrypted responses.',
  },
  {
    id: 'faq-storage',
    question: 'Where are uploaded files stored and who can download them?',
    answer:
      'File attachments are stored in private cloud storage with public access disabled. Downloads require verifying the form owner’s signed-in session, and encrypted forms also encrypt the file bytes and hide the original filename before upload.',
  },
  {
    id: 'faq-cadence',
    question: 'How often do you check security and update dependencies?',
    answer:
      'We run automated tests, dependency audits, and database access-rule checks on every update, and publish a brief monthly security status summary.',
  },
  {
    id: 'faq-disclosure',
    question: 'How do I report a security vulnerability responsibly?',
    answer: null,
  },
];

function loadAllReports() {
  const list = [];
  for (const [filePath, rawContent] of Object.entries(RAW_REPORT_MODULES)) {
    const fileName = filePath.split('/').pop() || '';
    const slug = fileName.replace(/\.md$/i, '');
    if (!REPORT_SLUG_RE.test(slug)) continue;
    list.push(parseCybersecurityReport(slug, rawContent));
  }
  return sortCybersecurityReports(list);
}

function setMetaTag(attr, key, content) {
  if (typeof document === 'undefined') return;
  let tag = document.querySelector(`meta[${attr}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function parseInlineCellTokens(cellText) {
  const input = String(cellText || '');
  const tokens = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match;
  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', text: input.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push({ type: 'strong', children: [{ type: 'text', text: raw.slice(2, -2) }] });
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ type: 'code', text: raw.slice(1, -1) });
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push({ type: 'em', text: raw.slice(1, -1) });
    }
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < input.length) {
    tokens.push({ type: 'text', text: input.slice(lastIndex) });
  }
  return tokens;
}

function InlineTokens({ tokens, onNavigateInternal }) {
  if (!Array.isArray(tokens)) return null;
  return tokens.map((tok, idx) => {
    if (tok.type === 'text') return <React.Fragment key={idx}>{tok.text}</React.Fragment>;
    if (tok.type === 'strong') {
      return (
        <strong key={idx}>
          <InlineTokens tokens={tok.children} onNavigateInternal={onNavigateInternal} />
        </strong>
      );
    }
    if (tok.type === 'em') return <em key={idx}>{tok.text}</em>;
    if (tok.type === 'code') {
      return (
        <code key={idx} className="cyber-inline-code">
          {tok.text}
        </code>
      );
    }
    if (tok.type === 'link') {
      const isInternal = tok.href.startsWith('/') || tok.href.startsWith('#');
      return (
        <a
          key={idx}
          href={tok.href}
          className="logspot-feedback-link"
          target={isInternal ? undefined : '_blank'}
          rel={isInternal ? undefined : 'noopener noreferrer'}
          onClick={(e) => {
            if (
              isInternal &&
              tok.href.startsWith('/') &&
              onNavigateInternal &&
              !e.metaKey &&
              !e.ctrlKey &&
              !e.shiftKey &&
              !e.altKey
            ) {
              e.preventDefault();
              onNavigateInternal(tok.href);
            }
          }}
        >
          {tok.text}
        </a>
      );
    }
    return null;
  });
}

function MarkdownReportRenderer({ blocks, titleToSkip, onNavigateInternal }) {
  let skippedFirstH1 = false;
  return (
    <div className="cyber-md-body">
      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          if (block.level === 1 && !skippedFirstH1 && (!titleToSkip || block.text === titleToSkip)) {
            skippedFirstH1 = true;
            return null;
          }
          const HeadingTag = block.level <= 2 ? 'h2' : block.level === 3 ? 'h3' : 'h4';
          return (
            <HeadingTag key={idx} id={block.id} className={`cyber-md-h${block.level}`}>
              <InlineTokens tokens={block.tokens} onNavigateInternal={onNavigateInternal} />
            </HeadingTag>
          );
        }
        if (block.type === 'paragraph') {
          return (
            <p key={idx} className="cyber-md-p">
              <InlineTokens tokens={block.tokens} onNavigateInternal={onNavigateInternal} />
            </p>
          );
        }
        if (block.type === 'hr') {
          return <hr key={idx} className="cyber-md-hr" />;
        }
        if (block.type === 'blockquote') {
          return (
            <blockquote key={idx} className="cyber-md-quote">
              <InlineTokens tokens={block.tokens} onNavigateInternal={onNavigateInternal} />
            </blockquote>
          );
        }
        if (block.type === 'codeblock') {
          return (
            <pre key={idx} className="cyber-md-pre">
              <code>{block.code}</code>
            </pre>
          );
        }
        if (block.type === 'list') {
          const ListTag = block.ordered ? 'ol' : 'ul';
          return (
            <ListTag key={idx} className={`cyber-md-list ${block.ordered ? 'is-ordered' : ''}`}>
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx}>
                  <InlineTokens tokens={item.tokens} onNavigateInternal={onNavigateInternal} />
                </li>
              ))}
            </ListTag>
          );
        }
        if (block.type === 'table') {
          return (
            <div
              key={idx}
              tabIndex={0}
              role="region"
              aria-label={block.headers[0] ? `${block.headers[0]} table` : 'Report data table'}
              className="cyber-table-wrap"
            >
              <table className="cyber-table">
                <thead>
                  <tr>
                    {block.headers.map((header, hIdx) => (
                      <th key={hIdx} scope="col">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {block.headers.map((header, cIdx) => {
                        const cellText = row[cIdx] ?? '';
                        const CellTag = cIdx === 0 ? 'th' : 'td';
                        const isHealthyCell =
                          cIdx > 0 && /^healthy$/i.test(String(cellText).trim());
                        return (
                          <CellTag
                            key={cIdx}
                            scope={cIdx === 0 ? 'row' : undefined}
                            data-label={header}
                          >
                            {isHealthyCell ? (
                              <span className="cyber-status-inline cyber-status-inline--green">
                                <span className="cyber-status-dot" aria-hidden="true" />
                                {cellText}
                              </span>
                            ) : (
                              <InlineTokens
                                tokens={parseInlineCellTokens(cellText)}
                                onNavigateInternal={onNavigateInternal}
                              />
                            )}
                          </CellTag>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        return null;
      })}
    </div>
  );
}

function StatusBadge({ status, tone }) {
  const toneClass =
    tone === 'green'
      ? 'cyber-pill-green'
      : tone === 'red'
      ? 'cyber-pill-red'
      : 'cyber-pill-amber';
  return (
    <span className={`cyber-pill ${toneClass}`}>
      <span className="cyber-status-dot" aria-hidden="true" />
      {status}
    </span>
  );
}

function E2eeFlowDiagram() {
  return (
    <figure className="cyber-flow-card" aria-labelledby="cyber-flow-caption">
      <div className="cyber-flow-head">
        <span className="cyber-eyebrow-mono">HOW E2EE STORAGE MODE WORKS</span>
        <span className="cyber-flow-note">Optional per form · Zero-knowledge storage</span>
      </div>

      <ol className="cyber-flow-steps">
        <li className="cyber-flow-step">
          <div className="cyber-flow-step-top">
            <span className="cyber-flow-step-num" aria-hidden="true">1</span>
            <svg
              className="cyber-flow-glyph"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="4" width="18" height="13" rx="2" />
              <path d="M8 20h8" />
              <path d="M12 17v3" />
              <rect x="9.5" y="9" width="5" height="4" rx="1" />
              <path d="M10.5 9V7.8a1.5 1.5 0 0 1 3 0V9" />
            </svg>
          </div>
          <h3>Locked in the browser</h3>
          <p>Answers and file uploads are encrypted on the respondent’s device before leaving.</p>
        </li>

        <li className="cyber-flow-step">
          <div className="cyber-flow-step-top">
            <span className="cyber-flow-step-num" aria-hidden="true">2</span>
            <svg
              className="cyber-flow-glyph"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 3 4 7v6c0 5 3.4 7.8 8 9 4.6-1.2 8-4 8-9V7l-8-4Z" />
              <path d="M9.5 12h5" />
            </svg>
          </div>
          <h3>Stored unreadable</h3>
          <p>Our servers and private file storage only ever receive scrambled ciphertext.</p>
        </li>

        <li className="cyber-flow-step">
          <div className="cyber-flow-step-top">
            <span className="cyber-flow-step-num" aria-hidden="true">3</span>
            <svg
              className="cyber-flow-glyph"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="8.5" cy="12" r="3.5" />
              <path d="M12 12h9" />
              <path d="M18 12v3" />
              <path d="M21 12v2.2" />
            </svg>
          </div>
          <h3>Unlocked only by you</h3>
          <p>Responses decrypt locally in your browser using the secret key saved on your device.</p>
        </li>
      </ol>

      <figcaption id="cyber-flow-caption" className="cyber-sr-only">
        Three-step flow showing that form answers and files are encrypted in the respondent browser, stored as unreadable ciphertext, and decrypted locally only with the form owner’s secret key.
      </figcaption>
    </figure>
  );
}

export default function CybersecurityPage({
  reportSlug = '',
  onNavigateHome,
  onStartDraft,
  onNavigatePath,
}) {
  const reports = useMemo(() => loadAllReports(), []);
  const latestReport = reports[0] || null;
  const activeReport = useMemo(
    () => (reportSlug ? resolveReportBySlug(reports, reportSlug) : null),
    [reports, reportSlug]
  );
  const isDetailView = Boolean(reportSlug);

  const faqContainerRef = useRef(null);
  const [allFaqExpanded, setAllFaqExpanded] = useState(false);

  useEffect(() => {
    const prevTitle = document.title;
    const pageTitle = isDetailView
      ? activeReport
        ? `${activeReport.period} Security Summary — isiform`
        : 'Report not found — Security & Trust — isiform'
      : 'Security & Trust — isiform';
    const description =
      isDetailView && activeReport
        ? activeReport.summary || `Monthly security status summary for ${activeReport.period}.`
        : 'How isiform protects your forms, uploaded files, and optional end-to-end encrypted responses.';

    document.title = pageTitle;
    setMetaTag(
      'name',
      'robots',
      isDetailView && !activeReport ? 'noindex, nofollow' : 'index, follow'
    );
    setMetaTag('name', 'description', description);
    setMetaTag('property', 'og:title', pageTitle);
    setMetaTag('property', 'og:description', description);
    setMetaTag('name', 'twitter:title', pageTitle);
    setMetaTag('name', 'twitter:description', description);

    return () => {
      document.title = prevTitle;
    };
  }, [isDetailView, activeReport]);

  const syncFaqToggleState = () => {
    const root = faqContainerRef.current;
    if (!root) return;
    const items = root.querySelectorAll('details.cyber-faq-item');
    if (items.length === 0) return;
    const everyOpen = Array.prototype.every.call(items, (el) => el.open);
    setAllFaqExpanded(everyOpen);
  };

  const handleToggleAllFaq = () => {
    const root = faqContainerRef.current;
    if (!root) return;
    const nextOpen = !allFaqExpanded;
    root.querySelectorAll('details.cyber-faq-item').forEach((el) => {
      el.open = nextOpen;
    });
    setAllFaqExpanded(nextOpen);
  };

  const handleLinkNav = (e, path, cb) => {
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      if (cb) {
        e.preventDefault();
        cb();
      } else if (onNavigatePath && path) {
        e.preventDefault();
        onNavigatePath(path);
      }
    }
  };

  return (
    <div className="zen-shell logspot-shell cyber-shell">
      {/* Minimal Top Bar matching isiform brand system */}
      <header className="logspot-topbar cyber-topbar">
        <a
          href="/"
          id="cyber-home-link"
          className="brand-schoolbell-link logspot-brand-lockup"
          aria-label="isiform home"
          onClick={(e) => handleLinkNav(e, '/', onNavigateHome)}
        >
          <img
            src="/favicon.ico"
            alt=""
            className="logspot-brand-icon"
            width="22"
            height="22"
          />
          <span className="logspot-brand-x" aria-hidden="true">
            ×
          </span>
          <span className="brand-schoolbell">isiform</span>
        </a>

        <div className="cyber-topbar-actions">
          <a
            href="https://github.com/al-the/isiform/blob/main/SECURITY.md"
            target="_blank"
            rel="noopener noreferrer"
            className="cyber-topbar-textlink"
          >
            Security Policy
            <ArrowUpRight size={13} aria-hidden="true" />
          </a>
          <a
            href="/"
            id="btn-cyber-draft"
            className="btn btn-primary mobile-compact-cta"
            onClick={(e) => handleLinkNav(e, '/', onStartDraft)}
          >
            <span>Draft now</span>
            <PenLine size={14} aria-hidden="true" />
          </a>
        </div>
      </header>

      <main className="zen-main logspot-container cyber-container">
        {isDetailView ? (
          activeReport ? (
            /* ============================================================
               DETAIL VIEW: /cybersecurity/:dateReport (Editorial Paper Dossier)
               ============================================================ */
            <article className="cyber-detail" aria-labelledby="cyber-detail-title">
              <nav className="cyber-breadcrumb" aria-label="Breadcrumb">
                <a
                  href="/cybersecurity"
                  id="cyber-back-overview"
                  className="cyber-back-link"
                  onClick={(e) => handleLinkNav(e, '/cybersecurity')}
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Security &amp; Trust</span>
                </a>
                <span className="cyber-breadcrumb-sep" aria-hidden="true">/</span>
                <span className="cyber-breadcrumb-current">{activeReport.period}</span>
              </nav>

              <div className="cyber-paper-sheet">
                <header className="cyber-detail-header">
                  <div className="cyber-detail-meta">
                    <StatusBadge status={activeReport.status} tone={activeReport.statusTone} />
                    <time dateTime={activeReport.date} className="cyber-meta-date tabular-nums">
                      Reviewed {formatCyberDate(activeReport.date)}
                    </time>
                    {activeReport.commit && (
                      <code className="cyber-inline-code tabular-nums">
                        {activeReport.commit}
                      </code>
                    )}
                  </div>

                  <h1 id="cyber-detail-title" className="cyber-detail-title">
                    {activeReport.title}
                  </h1>

                  {activeReport.summary && (
                    <p className="cyber-detail-summary">{activeReport.summary}</p>
                  )}

                  <dl className="cyber-ledger" aria-label="Summary metrics">
                    <div className="cyber-ledger-cell">
                      <dt>Prod CVEs</dt>
                      <dd className="cyber-value-good tabular-nums">
                        {activeReport.metrics.prodCves}
                      </dd>
                    </div>
                    <div className="cyber-ledger-cell">
                      <dt>Incidents</dt>
                      <dd className="cyber-value-good tabular-nums">
                        {activeReport.metrics.incidents}
                      </dd>
                    </div>
                    <div className="cyber-ledger-cell">
                      <dt>Automated checks</dt>
                      <dd className="tabular-nums">{activeReport.metrics.testsPassing}</dd>
                    </div>
                    <div className="cyber-ledger-cell">
                      <dt>Access rules</dt>
                      <dd>{activeReport.metrics.rulesScore}</dd>
                    </div>
                  </dl>
                </header>

                <MarkdownReportRenderer
                  blocks={activeReport.blocks}
                  titleToSkip={activeReport.title}
                  onNavigateInternal={(href) => onNavigatePath?.(href)}
                />

                <footer className="cyber-detail-footer-nav" aria-label="Report source and archive">
                  <div className="cyber-source-note">
                    <FileText size={14} aria-hidden="true" />
                    <span>
                      Source document:{' '}
                      <a
                        href={`https://github.com/al-the/isiform/blob/main/docs/cybersecurity/${activeReport.slug}.md`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="logspot-feedback-link"
                      >
                        docs/cybersecurity/{activeReport.slug}.md
                      </a>
                    </span>
                  </div>

                  {reports.length > 1 && (
                    <div className="cyber-other-reports">
                      <h2 className="cyber-eyebrow-mono">Other monthly summaries</h2>
                      <ul className="cyber-report-pills">
                        {reports
                          .filter((r) => r.slug !== activeReport.slug)
                          .map((r) => (
                            <li key={r.slug}>
                              <a
                                href={`/cybersecurity/${r.slug}`}
                                className="cyber-archive-chip"
                                onClick={(e) => handleLinkNav(e, `/cybersecurity/${r.slug}`)}
                              >
                                {r.period}
                              </a>
                            </li>
                          ))}
                      </ul>
                    </div>
                  )}
                </footer>
              </div>
            </article>
          ) : (
            /* ============================================================
               NOT FOUND REPORT STATE
               ============================================================ */
            <section className="cyber-paper-sheet cyber-not-found" aria-labelledby="cyber-missing-heading">
              <nav className="cyber-breadcrumb" aria-label="Breadcrumb">
                <a
                  href="/cybersecurity"
                  className="cyber-back-link"
                  onClick={(e) => handleLinkNav(e, '/cybersecurity')}
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Back to Security &amp; Trust</span>
                </a>
              </nav>
              <h1 id="cyber-missing-heading" className="cyber-detail-title">
                Report not found
              </h1>
              <p className="cyber-detail-summary">
                No security summary matches <code className="cyber-inline-code">{reportSlug}</code>.
                Select an available monthly summary below:
              </p>
              <ul className="cyber-report-list">
                {reports.map((r) => (
                  <li key={r.slug}>
                    <article className="cyber-dossier-card">
                      <header className="cyber-dossier-card-head">
                        <span className="cyber-report-period">{r.period}</span>
                        <StatusBadge status={r.status} tone={r.statusTone} />
                      </header>
                      <h2 className="cyber-report-title">
                        <a
                          href={`/cybersecurity/${r.slug}`}
                          className="cyber-card-link"
                          onClick={(e) => handleLinkNav(e, `/cybersecurity/${r.slug}`)}
                        >
                          {r.title}
                        </a>
                      </h2>
                      <span className="cyber-report-cta" aria-hidden="true">
                        Read summary <ArrowRight size={14} />
                      </span>
                    </article>
                  </li>
                ))}
              </ul>
            </section>
          )
        ) : (
          /* ============================================================
             OVERVIEW VIEW: /cybersecurity (Serene Editorial Trust Dossier)
             ============================================================ */
          <>
            <section className="cyber-hero" aria-labelledby="cyber-overview-heading">
              <p className="cyber-eyebrow-mono">SECURITY &amp; TRUST · OPEN-SOURCE FORMS</p>
              <h1 id="cyber-overview-heading" className="cyber-hero-title">
                Quietly built for{' '}
                <span className="landing-headline-accent">
                  trust
                  <svg
                    className="landing-doodle-underline"
                    viewBox="0 0 120 18"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient
                        id="cyberPrism"
                        x1="0"
                        y1="9"
                        x2="120"
                        y2="9"
                        gradientUnits="userSpaceOnUse"
                      >
                        <stop offset="0%" stopColor="#ff6b9d" />
                        <stop offset="28%" stopColor="#fbbf24" />
                        <stop offset="56%" stopColor="#34d399" />
                        <stop offset="80%" stopColor="#38bdf8" />
                        <stop offset="100%" stopColor="#a78bfa" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M4 13.5C34 4.8 82 3.8 116 11.2"
                      stroke="url(#cyberPrism)"
                      strokeWidth="4.2"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              </h1>
              <p className="cyber-hero-subtitle">
                How <strong>isiform</strong> protects your forms, uploaded files, and optional
                end-to-end encrypted answers—explained plainly and backed by open-source code.
              </p>

              {/* Unified Porcelain Status Ledger */}
              {latestReport && (
                <div className="cyber-status-strip" aria-label="Current security posture">
                  <div className="cyber-status-strip-bar">
                    <div className="cyber-status-strip-left">
                      <StatusBadge status={latestReport.status} tone={latestReport.statusTone} />
                      <time dateTime={latestReport.date} className="cyber-meta-date tabular-nums">
                        Last reviewed {formatCyberDate(latestReport.date)}
                      </time>
                    </div>
                    <a
                      href={`/cybersecurity/${latestReport.slug}`}
                      id="cyber-latest-summary-link"
                      className="cyber-strip-link"
                      onClick={(e) => handleLinkNav(e, `/cybersecurity/${latestReport.slug}`)}
                    >
                      <span>{latestReport.period} summary</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </a>
                  </div>

                  <dl className="cyber-ledger">
                    <div className="cyber-ledger-cell">
                      <dt>Security incidents</dt>
                      <dd className="cyber-value-good tabular-nums">
                        {latestReport.metrics.incidents}
                      </dd>
                    </div>
                    <div className="cyber-ledger-cell">
                      <dt>Known vulnerabilities</dt>
                      <dd className="cyber-value-good tabular-nums">
                        {latestReport.metrics.prodCves}
                      </dd>
                    </div>
                    <div className="cyber-ledger-cell">
                      <dt>Automated checks</dt>
                      <dd className="tabular-nums">{latestReport.metrics.testsPassing}</dd>
                    </div>
                    <div className="cyber-ledger-cell">
                      <dt>File storage</dt>
                      <dd>Private</dd>
                    </div>
                  </dl>
                </div>
              )}
            </section>

            {/* Clear Visual Mental Model of E2EE */}
            <section className="cyber-section" aria-label="End-to-end encryption overview">
              <E2eeFlowDiagram />
            </section>

            {/* Editorial Numbered Protections (01–04) */}
            <section className="cyber-section" aria-labelledby="cyber-pillars-heading">
              <div className="cyber-section-head">
                <h2 id="cyber-pillars-heading" className="cyber-section-title">
                  How your data stays protected
                </h2>
                <span className="cyber-section-meta">Four core safeguards</span>
              </div>

              <ol className="cyber-pillars-ledger">
                {TRUST_PILLARS.map((pillar) => (
                  <li key={pillar.index} className="cyber-pillar-entry">
                    <span className="cyber-pillar-index tabular-nums" aria-hidden="true">
                      {pillar.index}
                    </span>
                    <div className="cyber-pillar-body">
                      <h3>{pillar.title}</h3>
                      <p>{pillar.body}</p>
                      <span className="cyber-pillar-spec">{pillar.spec}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {/* Monthly Status Summaries Archive (Stretched-Link Cards) */}
            <section className="cyber-section" aria-labelledby="cyber-reports-heading">
              <div className="cyber-section-head">
                <h2 id="cyber-reports-heading" className="cyber-section-title">
                  Monthly security summaries
                </h2>
                <span className="cyber-section-meta">Routine status records</span>
              </div>

              <ul className="cyber-report-list">
                {reports.map((report) => (
                  <li key={report.slug}>
                    <article className="cyber-dossier-card">
                      <header className="cyber-dossier-card-head">
                        <span className="cyber-report-period">{report.period}</span>
                        <StatusBadge status={report.status} tone={report.statusTone} />
                        <time
                          dateTime={report.date}
                          className="cyber-meta-date tabular-nums"
                        >
                          {formatCyberDate(report.date)}
                        </time>
                      </header>
                      <h3 className="cyber-report-title">
                        <a
                          href={`/cybersecurity/${report.slug}`}
                          className="cyber-card-link"
                          onClick={(e) => handleLinkNav(e, `/cybersecurity/${report.slug}`)}
                        >
                          {report.title}
                        </a>
                      </h3>
                      {report.summary && (
                        <p className="cyber-report-excerpt">{report.summary}</p>
                      )}
                      <span className="cyber-report-cta" aria-hidden="true">
                        <span>Read summary</span>
                        <ArrowRight size={14} />
                      </span>
                    </article>
                  </li>
                ))}
              </ul>
            </section>

            {/* Common Questions — Accessible Native <details> Accordion */}
            <section
              ref={faqContainerRef}
              className="cyber-section cyber-accordion"
              aria-labelledby="cyber-faq-heading"
            >
              <div className="cyber-section-head">
                <h2 id="cyber-faq-heading" className="cyber-section-title">
                  Common questions
                </h2>
                <button
                  type="button"
                  id="cyber-faq-toggle-all"
                  className="cyber-text-button"
                  aria-expanded={allFaqExpanded}
                  onClick={handleToggleAllFaq}
                >
                  {allFaqExpanded ? 'Collapse all' : 'Expand all'}
                </button>
              </div>

              {FAQ_ITEMS.map((item) => (
                <details
                  key={item.id}
                  className="cyber-faq-item"
                  onToggle={syncFaqToggleState}
                >
                  <summary className="cyber-faq-summary">{item.question}</summary>
                  <div className="cyber-faq-answer">
                    {item.answer ? (
                      <p>{item.answer}</p>
                    ) : (
                      <p>
                        Please do not post exploit details in a public GitHub issue. Follow{' '}
                        <a
                          href="https://github.com/al-the/isiform/blob/main/SECURITY.md"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="logspot-feedback-link"
                        >
                          SECURITY.md
                        </a>{' '}
                        to report issues privately via GitHub Security Advisories or contact Malim
                        AI Labs Social Enterprise so we can resolve them safely before disclosure.
                      </p>
                    )}
                  </div>
                </details>
              ))}
            </section>

            {/* Quiet Responsible Disclosure Callout */}
            <aside className="cyber-disclosure-bar" aria-label="Responsible disclosure">
              <div className="cyber-disclosure-copy">
                <strong>Spotted a security issue?</strong>
                <span>
                  Report it privately through GitHub Security Advisories—we review and fix reports
                  before any public disclosure.
                </span>
              </div>
              <a
                href="https://github.com/al-the/isiform/blob/main/SECURITY.md"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-outline"
              >
                Read SECURITY.md
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </aside>
          </>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="landing-footer logspot-footer">
        <nav className="landing-footer-links" aria-label="Footer links">
          <a
            href="/"
            className="landing-prism-link"
            onClick={(e) => handleLinkNav(e, '/', onNavigateHome)}
          >
            Home
          </a>
          <span className="landing-meta-sep" aria-hidden="true">
            |
          </span>
          <a
            href="https://github.com/al-the/isiform/blob/main/SECURITY.md"
            target="_blank"
            rel="noopener noreferrer"
            className="landing-prism-link"
          >
            Security Policy
          </a>
          <span className="landing-meta-sep" aria-hidden="true">
            |
          </span>
          <a
            href="https://github.com/al-the/isiform/blob/main/TERMS.md"
            target="_blank"
            rel="noopener noreferrer"
            className="landing-prism-link"
          >
            Terms &amp; Compliance
          </a>
          <span className="landing-meta-sep" aria-hidden="true">
            |
          </span>
          <a
            href="https://github.com/al-the/isiform"
            target="_blank"
            rel="noopener noreferrer"
            className="landing-prism-link"
          >
            GitHub
          </a>
        </nav>
        <p className="landing-copyright">
          © 2026 Malim AI Labs Social Enterprise. All rights reserved.
        </p>
      </footer>
    </div>
  );
}
