import React, { useEffect, useState } from 'react';
import { PenLine, Lock, GitBranch, Plus } from 'lucide-react';

const SHOW_PUBLISHED_COUNTER = true;

export default function LandingPage({ onStartDraft, onOpenRoadmap }) {
  const [publishedCount, setPublishedCount] = useState(null);

  useEffect(() => {
    if (!SHOW_PUBLISHED_COUNTER) return undefined;
    let active = true;
    async function loadStats() {
      try {
        const resp = await fetch('/api/public/stats');
        if (!resp.ok) return;
        const data = await resp.json();
        const count =
          typeof data?.totalPublishedEver === 'number'
            ? data.totalPublishedEver
            : typeof data?.publishedFormsCount === 'number'
            ? data.publishedFormsCount
            : null;
        if (active && count !== null) {
          setPublishedCount(count);
        }
      } catch {
        // Keep silent if offline
      }
    }
    loadStats();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="landing-viewport">
      {/* Soft Prismatic Rainbow Ambient Atmosphere */}
      <div className="landing-prism-ambient" aria-hidden="true" />

      {/* Transparent Centered Logo Header */}
      <header className="landing-topbar">
        <a
          href="/"
          className="brand-schoolbell-link"
          onClick={(e) => {
            e.preventDefault();
          }}
        >
          <span className="brand-schoolbell">isiform</span>
        </a>
      </header>

      {/* Single-Viewport Centered Hero Stage (No Scroll) */}
      <main className="landing-hero-stage">
        <div className="landing-hero-copy">
          <h1 className="landing-headline">
            The{' '}
            <span className="landing-headline-accent">
              simplest
              <svg
                className="landing-doodle-underline"
                viewBox="0 0 220 18"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="prismStroke" x1="0" y1="9" x2="220" y2="9" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#ff6b9d" />
                    <stop offset="28%" stopColor="#fbbf24" />
                    <stop offset="56%" stopColor="#34d399" />
                    <stop offset="80%" stopColor="#38bdf8" />
                    <stop offset="100%" stopColor="#a78bfa" />
                  </linearGradient>
                </defs>
                <path
                  d="M4 13.5C58 4.2 146 3.1 216 11.2"
                  stroke="url(#prismStroke)"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                />
              </svg>
            </span>{' '}
            way to create forms
          </h1>

          <p className="landing-subtitle">
            Write forms just like a document. Clean, calm, and ready to publish in seconds.
          </p>

          <div className="landing-cta-wrap">
            <button
              type="button"
              id="btn-draft-now"
              className="btn btn-primary landing-cta-btn"
              onClick={onStartDraft}
            >
              <span>Draft now</span>
              <PenLine size={16} />
            </button>
          </div>
        </div>

        {/* Interactive Porcelain Document Preview with Prismatic Rainbow Shadow */}
        <button
          type="button"
          className="landing-preview-sheet"
          onClick={onStartDraft}
          aria-label="Open form editor and start drafting"
        >
          <div className="landing-preview-topbar">
            <div className="meta-inline-list">
              <span className="meta-status-draft">Draft</span>
              <span className="meta-sep">·</span>
              <span>3 blocks</span>
              <span className="meta-sep">·</span>
              <span className="meta-status-e2ee">
                <Lock size={11} /> E2EE
              </span>
            </div>
            <span className="landing-preview-hint">
              <GitBranch size={12} /> Logic ready
            </span>
          </div>

          <div className="landing-preview-body">
            <div className="landing-preview-title">Event RSVP</div>
            <div className="landing-preview-row">
              <div className="landing-preview-field">
                <span className="landing-preview-label">Your name *</span>
                <span className="landing-preview-input">Alex Rivera</span>
              </div>
              <div className="landing-preview-field">
                <span className="landing-preview-label">Email address *</span>
                <span className="landing-preview-input">alex@studio.co</span>
              </div>
            </div>
            <div className="landing-preview-slash">
              <Plus size={13} />
              <span>Type &apos;/&apos; to insert questions, tables, or branching logic</span>
            </div>
          </div>
        </button>
      </main>

      {/* Quiet Copyright Footer */}
      <footer className="landing-footer">
        <nav className="landing-footer-links" aria-label="Footer links">
          <a
            href="/roadmap"
            id="link-landing-roadmap"
            className="landing-prism-link"
            onClick={(e) => {
              if (onOpenRoadmap && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                onOpenRoadmap();
              }
            }}
          >
            Roadmap
          </a>
          <span className="landing-meta-sep" aria-hidden="true">|</span>
          <a
            href="https://isiform.dev/r/FkHPhs"
            target="_blank"
            rel="noopener noreferrer"
            className="landing-prism-link"
          >
            Feedback
          </a>
          <span className="landing-meta-sep" aria-hidden="true">|</span>
          <a
            href="https://github.com/al-the/isiform/blob/main/GUIDE.md"
            target="_blank"
            rel="noopener noreferrer"
            className="landing-prism-link"
          >
            How-to
          </a>
          <span className="landing-meta-sep" aria-hidden="true">|</span>
          <a
            href="https://github.com/al-the/isiform#readme"
            target="_blank"
            rel="noopener noreferrer"
            className="landing-prism-link"
          >
            About
          </a>
        </nav>
        <p className="landing-copyright">
          All right reserved Malim AI Labs Social Enterprise
        </p>
      </footer>

      {/* Bottom-Right Prismatic Counter Sphere */}
      {SHOW_PUBLISHED_COUNTER && publishedCount !== null && (
        <div
          className="landing-counter-sphere tabular-nums"
          title={`${publishedCount.toLocaleString()} ${publishedCount === 1 ? 'form published' : 'forms published'}`}
          aria-label={`${publishedCount.toLocaleString()} ${publishedCount === 1 ? 'form published' : 'forms published'}`}
          aria-live="polite"
        >
          {publishedCount.toLocaleString()}
        </div>
      )}
    </div>
  );
}
