import React, { useEffect, useMemo } from 'react';
import { PenLine } from 'lucide-react';
import roadmapMarkdown from '../../ROADMAP.md?raw';
import { parseRoadmapMarkdown, SITE_ORIGIN } from '../../shared/roadmap.js';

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

function formatReadableDate(isoDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate || ''))) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function getFriendlyBadge(type) {
  if (type === 'Feature') return { label: 'New', className: 'logspot-badge-new' };
  if (type === 'Fix') return { label: 'Fixed', className: 'logspot-badge-fixed' };
  return { label: 'Improved', className: 'logspot-badge-improved' };
}

function formatContributorName(contributor) {
  const lower = contributor.handle.toLowerCase();
  if (lower === 'al-the') return 'Al.';
  if (lower === 'antigravity') return 'Antigravity';
  return contributor.display;
}

export default function RoadmapPage({ onNavigateHome, onStartDraft }) {
  const data = useMemo(() => parseRoadmapMarkdown(roadmapMarkdown), []);

  const upcomingItems = useMemo(
    () =>
      data.planned.filter(
        (item) => item.status !== 'Shipped' && item.status !== 'In Progress'
      ),
    [data.planned]
  );

  const userFacingTimeline = useMemo(
    () => data.timeline.filter((entry) => entry.type !== 'Infra'),
    [data.timeline]
  );

  useEffect(() => {
    const prevTitle = document.title;
    const pageTitle = "What's new — isiform";
    const description =
      'New features, improvements, and upcoming updates for isiform form owners.';
    document.title = pageTitle;
    setMetaTag('name', 'robots', 'index, follow');
    setMetaTag('name', 'description', description);
    setMetaTag('property', 'og:title', pageTitle);
    setMetaTag('property', 'og:description', description);
    setMetaTag('property', 'og:url', `${SITE_ORIGIN}/roadmap`);
    setMetaTag('name', 'twitter:title', pageTitle);
    setMetaTag('name', 'twitter:description', description);

    return () => {
      document.title = prevTitle;
    };
  }, []);

  const handleHomeClick = (e) => {
    if (onNavigateHome && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      onNavigateHome();
    }
  };

  const handleDraftClick = (e) => {
    if (onStartDraft && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      onStartDraft();
    }
  };

  return (
    <div className="zen-shell logspot-shell">
      {/* Minimal Top Bar: Brand + Draft CTA */}
      <header className="logspot-topbar">
        <a
          href="/"
          id="roadmap-home-link"
          className="brand-schoolbell-link logspot-brand-lockup"
          aria-label="isiform home"
          onClick={handleHomeClick}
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
          id="btn-roadmap-draft"
          className="btn btn-primary mobile-compact-cta"
          onClick={handleDraftClick}
        >
          <span>Draft now</span>
          <PenLine size={14} aria-hidden="true" />
        </a>
      </header>

      <main className="zen-main logspot-container">
        {/* Logspot-style Simple Intro Header */}
        <section className="logspot-intro" aria-labelledby="whats-new-heading">
          <h1 id="whats-new-heading" className="logspot-heading">
            What&apos;s{' '}
            <span className="landing-headline-accent">
              new
              <svg
                className="landing-doodle-underline"
                viewBox="0 0 120 18"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient
                    id="logspotPrism"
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
                  stroke="url(#logspotPrism)"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </h1>
          <p className="logspot-subtitle">
            New features, fixes, and what we&apos;re building next to make creating forms
            simple and calm. Have a suggestion?{' '}
            <a
              href="https://isiform.dev/r/FkHPhs"
              target="_blank"
              rel="noopener noreferrer"
              className="logspot-feedback-link"
            >
              Share your idea →
            </a>
          </p>
        </section>

        {/* Logspot Vertical Timeline */}
        <ol className="logspot-timeline" role="list">
          {/* Pinned Top Node: Coming Next */}
          {upcomingItems.length > 0 && (
            <li className="logspot-item logspot-item-upcoming">
              <div className="logspot-date-col">
                <span className="logspot-upcoming-label">Coming next</span>
              </div>

              <div className="logspot-rail-col" aria-hidden="true">
                <span className="logspot-dot logspot-dot-prism" />
              </div>

              <article className="logspot-body" aria-labelledby="coming-next-title">
                <h2 id="coming-next-title" className="logspot-post-title">
                  On our roadmap
                </h2>
                <p className="logspot-post-text">
                  Here is what we are working on next for form owners and respondents:
                </p>
                <ul className="logspot-bullet-list">
                  {upcomingItems.map((item) => (
                    <li key={item.id}>
                      <strong>{item.title}</strong> — {item.summary}
                    </li>
                  ))}
                </ul>
              </article>
            </li>
          )}

          {/* Chronological Shipped Updates */}
          {userFacingTimeline.map((entry) => {
            const badge = getFriendlyBadge(entry.type);
            return (
              <li key={entry.id} className="logspot-item">
                <div className="logspot-date-col">
                  <time
                    dateTime={entry.date}
                    className="logspot-date tabular-nums"
                  >
                    {formatReadableDate(entry.date)}
                  </time>
                </div>

                <div className="logspot-rail-col" aria-hidden="true">
                  <span className="logspot-dot" />
                </div>

                <article
                  className="logspot-body"
                  aria-labelledby={`post-${entry.id}`}
                >
                  <div className="logspot-post-head">
                    <span className={`logspot-badge ${badge.className}`}>
                      {badge.label}
                    </span>
                  </div>

                  <h2 id={`post-${entry.id}`} className="logspot-post-title">
                    {entry.title}
                  </h2>

                  {entry.summary && (
                    <p className="logspot-post-text">{entry.summary}</p>
                  )}

                  {entry.contributors.length > 0 && (
                    <div className="logspot-authors">
                      {entry.contributors.map((c) => {
                        const friendly = formatContributorName(c);
                        return (
                          <a
                            key={`${entry.id}-${c.handle}`}
                            href={c.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="logspot-author-pill"
                          >
                            <span
                              className="logspot-author-avatar"
                              aria-hidden="true"
                            >
                              {friendly.charAt(0).toUpperCase()}
                            </span>
                            <span>{friendly}</span>
                          </a>
                        );
                      })}
                    </div>
                  )}
                </article>
              </li>
            );
          })}
        </ol>
      </main>

      {/* Quiet Footer matching Landing Page */}
      <footer className="landing-footer logspot-footer">
        <nav className="landing-footer-links" aria-label="Footer links">
          <a href="/" className="landing-prism-link" onClick={handleHomeClick}>
            Home
          </a>
          <span className="landing-meta-sep" aria-hidden="true">
            |
          </span>
          <a
            href="https://isiform.dev/r/FkHPhs"
            target="_blank"
            rel="noopener noreferrer"
            className="landing-prism-link"
          >
            Feedback
          </a>
          <span className="landing-meta-sep" aria-hidden="true">
            |
          </span>
          <a
            href="https://github.com/al-the/isiform/blob/main/GUIDE.md"
            target="_blank"
            rel="noopener noreferrer"
            className="landing-prism-link"
          >
            How-to
          </a>
          <span className="landing-meta-sep" aria-hidden="true">
            |
          </span>
          <a
            href="/roadmap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="landing-prism-link"
          >
            RSS
          </a>
        </nav>
        <p className="landing-copyright">
          © 2026 Malim AI Labs Social Enterprise. All rights reserved.
        </p>
      </footer>
    </div>
  );
}
