import React, { useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  FolderLock,
  Lock,
  PenLine,
  ShieldCheck,
  Sparkles,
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
                        return (
                          <CellTag
                            key={cIdx}
                            scope={cIdx === 0 ? 'row' : undefined}
                            data-label={header}
                          >
                            <InlineTokens
                              tokens={parseInlineCellTokens(cellText)}
                              onNavigateInternal={onNavigateInternal}
                            />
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

function getStatusPillClass(tone) {
  if (tone === 'green') return 'cyber-pill cyber-pill-green';
  if (tone === 'red') return 'cyber-pill cyber-pill-red';
  return 'cyber-pill cyber-pill-amber';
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

  useEffect(() => {
    const prevTitle = document.title;
    const pageTitle = isDetailView
      ? activeReport
        ? `${activeReport.period} Cybersecurity Report — isiform`
        : 'Report not found — Cybersecurity — isiform'
      : 'Cybersecurity & Trust — isiform';
    const description = isDetailView && activeReport
      ? activeReport.summary || `Detailed cybersecurity report for ${activeReport.period}.`
      : 'How isiform protects your forms, uploaded files, and optional end-to-end encrypted responses.';

    document.title = pageTitle;
    // Keep /cybersecurity and dated reports outside search engine indexes
    setMetaTag('name', 'robots', 'noindex, nofollow');
    setMetaTag('name', 'description', description);
    setMetaTag('property', 'og:title', pageTitle);
    setMetaTag('property', 'og:description', description);
    setMetaTag('name', 'twitter:title', pageTitle);
    setMetaTag('name', 'twitter:description', description);

    return () => {
      document.title = prevTitle;
    };
  }, [isDetailView, activeReport]);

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
      {/* Minimal Top Bar matching RoadmapPage */}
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

        <a
          href="/"
          id="btn-cyber-draft"
          className="btn btn-primary mobile-compact-cta"
          onClick={(e) => handleLinkNav(e, '/', onStartDraft)}
        >
          <span>Draft now</span>
          <PenLine size={14} aria-hidden="true" />
        </a>
      </header>

      <main className="zen-main logspot-container cyber-container">
        {isDetailView ? (
          activeReport ? (
            /* ============================================================
               DETAIL VIEW: /cybersecurity/:dateReport (from repo .md file)
               ============================================================ */
            <article className="cyber-detail" aria-labelledby="cyber-detail-title">
              <nav className="cyber-breadcrumb" aria-label="Breadcrumb">
                <a
                  href="/cybersecurity"
                  className="cyber-back-link"
                  onClick={(e) => handleLinkNav(e, '/cybersecurity')}
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>All cybersecurity reports</span>
                </a>
              </nav>

              <header className="cyber-detail-header">
                <div className="cyber-detail-meta">
                  <span className={getStatusPillClass(activeReport.statusTone)}>
                    {activeReport.status}
                  </span>
                  <time dateTime={activeReport.date} className="cyber-meta-date tabular-nums">
                    {formatCyberDate(activeReport.date)}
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

                <div className="cyber-metrics-strip" role="list" aria-label="Report key metrics">
                  <div className="cyber-metric-card" role="listitem">
                    <span className="cyber-metric-label">Prod CVEs</span>
                    <strong className="cyber-metric-value tabular-nums">
                      {activeReport.metrics.prodCves}
                    </strong>
                  </div>
                  <div className="cyber-metric-card" role="listitem">
                    <span className="cyber-metric-label">Security incidents</span>
                    <strong className="cyber-metric-value tabular-nums">
                      {activeReport.metrics.incidents}
                    </strong>
                  </div>
                  <div className="cyber-metric-card" role="listitem">
                    <span className="cyber-metric-label">Automated tests</span>
                    <strong className="cyber-metric-value tabular-nums">
                      {activeReport.metrics.testsPassing}
                    </strong>
                  </div>
                  <div className="cyber-metric-card" role="listitem">
                    <span className="cyber-metric-label">Firestore rules</span>
                    <strong className="cyber-metric-value tabular-nums">
                      {activeReport.metrics.rulesScore}
                    </strong>
                  </div>
                </div>
              </header>

              <MarkdownReportRenderer
                blocks={activeReport.blocks}
                titleToSkip={activeReport.title}
                onNavigateInternal={(href) => onNavigatePath?.(href)}
              />

              <section className="cyber-detail-footer-nav" aria-label="Report source and archive">
                <div className="cyber-source-note">
                  <FileText size={15} aria-hidden="true" />
                  <span>
                    Rendered directly from{' '}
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
                    <h2 className="cyber-section-eyebrow">Other dated reports</h2>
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
                              {r.period} ({r.slug})
                            </a>
                          </li>
                        ))}
                    </ul>
                  </div>
                )}
              </section>
            </article>
          ) : (
            /* ============================================================
               NOT FOUND REPORT STATE
               ============================================================ */
            <section className="cyber-not-found" aria-labelledby="cyber-missing-heading">
              <nav className="cyber-breadcrumb" aria-label="Breadcrumb">
                <a
                  href="/cybersecurity"
                  className="cyber-back-link"
                  onClick={(e) => handleLinkNav(e, '/cybersecurity')}
                >
                  <ArrowLeft size={15} aria-hidden="true" />
                  <span>Back to cybersecurity overview</span>
                </a>
              </nav>
              <h1 id="cyber-missing-heading" className="cyber-detail-title">
                Report not found
              </h1>
              <p className="cyber-detail-summary">
                No security report matches <code className="cyber-inline-code">{reportSlug}</code>.
                Choose an available dated report below:
              </p>
              <ul className="cyber-report-list">
                {reports.map((r) => (
                  <li key={r.slug}>
                    <a
                      href={`/cybersecurity/${r.slug}`}
                      className="cyber-report-card"
                      onClick={(e) => handleLinkNav(e, `/cybersecurity/${r.slug}`)}
                    >
                      <div className="cyber-report-card-main">
                        <span className="cyber-report-period">{r.period}</span>
                        <strong className="cyber-report-title">{r.title}</strong>
                      </div>
                      <ArrowRight size={16} aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )
        ) : (
          /* ============================================================
             OVERVIEW VIEW: /cybersecurity (Plain-English for Normal Users)
             ============================================================ */
          <>
            <section className="logspot-intro cyber-intro" aria-labelledby="cyber-overview-heading">
              <div className="cyber-hero-kicker">
                <ShieldCheck size={15} aria-hidden="true" />
                <span>Open-Source Security &amp; Trust Center</span>
              </div>
              <h1 id="cyber-overview-heading" className="logspot-heading">
                Built for{' '}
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
              <p className="logspot-subtitle">
                How <strong>isiform</strong> keeps your forms, files, and respondent answers safe—in
                plain language, backed by open-source code and routine monthly security checks.
              </p>
            </section>

            {/* Live Health Snapshot from Latest Monthly Report */}
            {latestReport && (
              <section className="cyber-section" aria-labelledby="cyber-snapshot-heading">
                <div className="cyber-section-head">
                  <h2 id="cyber-snapshot-heading" className="cyber-section-title">
                    Current security snapshot
                  </h2>
                  <span className="cyber-section-meta tabular-nums">
                    Updated {formatCyberDate(latestReport.date)}
                  </span>
                </div>

                <div className="cyber-metrics-strip" role="list" aria-label="Current security metrics">
                  <div className="cyber-metric-card" role="listitem">
                    <span className="cyber-metric-label">Security incidents</span>
                    <strong className="cyber-metric-value cyber-value-good tabular-nums">
                      {latestReport.metrics.incidents}
                    </strong>
                    <span className="cyber-metric-sub">Zero breaches reported</span>
                  </div>
                  <div className="cyber-metric-card" role="listitem">
                    <span className="cyber-metric-label">Prod vulnerabilities</span>
                    <strong className="cyber-metric-value cyber-value-good tabular-nums">
                      {latestReport.metrics.prodCves}
                    </strong>
                    <span className="cyber-metric-sub">Clean runtime packages</span>
                  </div>
                  <div className="cyber-metric-card" role="listitem">
                    <span className="cyber-metric-label">Safety checks</span>
                    <strong className="cyber-metric-value tabular-nums">
                      {latestReport.metrics.testsPassing}
                    </strong>
                    <span className="cyber-metric-sub">Automated tests passing</span>
                  </div>
                  <div className="cyber-metric-card" role="listitem">
                    <span className="cyber-metric-label">File storage</span>
                    <strong className="cyber-metric-value">Private</strong>
                    <span className="cyber-metric-sub">Public bucket access off</span>
                  </div>
                </div>
              </section>
            )}

            {/* Plain-English Protections for Everyday Users */}
            <section className="cyber-section" aria-labelledby="cyber-pillars-heading">
              <h2 id="cyber-pillars-heading" className="cyber-section-title">
                How your data is protected
              </h2>
              <div className="cyber-pillars-grid">
                <article className="cyber-pillar-card">
                  <div className="cyber-pillar-icon" aria-hidden="true">
                    <Lock size={18} />
                  </div>
                  <h3>Optional End-to-End Encryption</h3>
                  <p>
                    Turn on E2EE Storage Mode for sensitive forms. Answers and files are locked
                    inside the respondent&apos;s browser using modern Web Crypto before being sent—only
                    your downloaded secret key can unlock them.
                  </p>
                </article>

                <article className="cyber-pillar-card">
                  <div className="cyber-pillar-icon" aria-hidden="true">
                    <FolderLock size={18} />
                  </div>
                  <h3>Private Storage &amp; Account Isolation</h3>
                  <p>
                    Every form, draft, and submission is strictly scoped to its owner. Uploaded
                    files sit in private Cloudflare R2 storage with public bucket access disabled
                    and owner-checked downloads.
                  </p>
                </article>

                <article className="cyber-pillar-card">
                  <div className="cyber-pillar-icon" aria-hidden="true">
                    <Sparkles size={18} />
                  </div>
                  <h3>Safe AI Assistant Controls</h3>
                  <p>
                    Connecting Gemini or an MCP tool always asks for your explicit approval first.
                    AI connectors cannot delete your forms, cannot create new keys, never see
                    encrypted answers, and can be disconnected in one click.
                  </p>
                </article>

                <article className="cyber-pillar-card">
                  <div className="cyber-pillar-icon" aria-hidden="true">
                    <CheckCircle2 size={18} />
                  </div>
                  <h3>100% Open Source &amp; Monthly Audits</h3>
                  <p>
                    No hidden black boxes. Anyone can inspect our code on GitHub, review our
                    database access rules, and follow our routine monthly security monitoring
                    reports below.
                  </p>
                </article>
              </div>
            </section>

            {/* Dated Reports Archive (Automatically Discovered from docs/cybersecurity/*.md) */}
            <section className="cyber-section" aria-labelledby="cyber-reports-heading">
              <div className="cyber-section-head">
                <h2 id="cyber-reports-heading" className="cyber-section-title">
                  Detailed security reports
                </h2>
                <span className="cyber-section-meta">Monthly monitoring &amp; audits</span>
              </div>

              <ul className="cyber-report-list">
                {reports.map((report) => (
                  <li key={report.slug}>
                    <a
                      href={`/cybersecurity/${report.slug}`}
                      className="cyber-report-card"
                      onClick={(e) => handleLinkNav(e, `/cybersecurity/${report.slug}`)}
                    >
                      <div className="cyber-report-card-main">
                        <div className="cyber-report-card-top">
                          <span className="cyber-report-period">{report.period}</span>
                          <span className={getStatusPillClass(report.statusTone)}>
                            {report.status}
                          </span>
                          <time
                            dateTime={report.date}
                            className="cyber-meta-date tabular-nums"
                          >
                            {formatCyberDate(report.date)}
                          </time>
                        </div>
                        <strong className="cyber-report-title">{report.title}</strong>
                        {report.summary && (
                          <p className="cyber-report-excerpt">{report.summary}</p>
                        )}
                      </div>
                      <span className="cyber-report-cta" aria-hidden="true">
                        <span>Read report</span>
                        <ArrowRight size={15} />
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>

            {/* Everyday User FAQ (Accessible native details/summary accordion) */}
            <section className="cyber-section cyber-accordion" aria-labelledby="cyber-faq-heading">
              <h2 id="cyber-faq-heading" className="cyber-section-title">
                Common questions
              </h2>

              <details className="cyber-faq-item">
                <summary className="cyber-faq-summary">
                  Can isiform read answers submitted to encrypted forms?
                </summary>
                <div className="cyber-faq-answer">
                  <p>
                    No. When End-to-End Encrypted Storage Mode is enabled on a form, the
                    respondent&apos;s browser encrypts answers and file attachments before they reach
                    our servers. Your secret key is generated on your device and never uploaded to
                    isiform—which also means if you lose your secret key, we cannot recover those
                    encrypted responses.
                  </p>
                </div>
              </details>

              <details className="cyber-faq-item">
                <summary className="cyber-faq-summary">
                  Where are uploaded files stored and who can download them?
                </summary>
                <div className="cyber-faq-answer">
                  <p>
                    File attachments are stored in a private Cloudflare R2 bucket with public access
                    disabled. Files can only be downloaded after verifying the form owner&apos;s
                    signed-in session, and encrypted forms also encrypt the file bytes and hide the
                    original filename before upload.
                  </p>
                </div>
              </details>

              <details className="cyber-faq-item">
                <summary className="cyber-faq-summary">
                  How often do you check security and update dependencies?
                </summary>
                <div className="cyber-faq-answer">
                  <p>
                    We run automated tests and database rule checks on every code change, and we
                    publish a routine cybersecurity monitoring review each month tracking
                    dependencies, security headers, infrastructure health, and open hardening items
                    with clear fix timelines (24 hours for Critical, 7 days for High, 30 days for
                    Medium).
                  </p>
                </div>
              </details>

              <details className="cyber-faq-item">
                <summary className="cyber-faq-summary">
                  How do I report a security vulnerability responsibly?
                </summary>
                <div className="cyber-faq-answer">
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
                    to report issues privately via GitHub Security Advisories or contact Malim AI
                    Labs Social Enterprise so we can fix the issue safely before disclosure.
                  </p>
                </div>
              </details>
            </section>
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
