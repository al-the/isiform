import React, { useEffect, useState } from 'react';
import {
  PenLine,
  Lock,
  GitBranch,
  Plus,
  CheckCircle2,
  Star,
  Image as ImageIcon,
} from 'lucide-react';

const SHOW_PUBLISHED_COUNTER = true;

const SAMPLE_CARDS = [
  { key: 'quiz', label: 'Quiz', templateId: 'visual-test-quiz' },
  { key: 'rsvp', label: 'Event RSVP', templateId: 'event-rsvp' },
  { key: 'survey', label: 'Survey', templateId: 'satisfaction-survey' },
];

function getMobileStackRole(cardKey, activeCard) {
  if (cardKey === activeCard) return 'is-front';
  const order = ['quiz', 'rsvp', 'survey'];
  const activeIdx = order.indexOf(activeCard);
  const cardIdx = order.indexOf(cardKey);
  return (cardIdx - activeIdx + 3) % 3 === 2 ? 'is-back-left' : 'is-back-right';
}

const MOBILE_AUTO_SWITCH_MS = 3800;

export default function LandingPage({ onStartDraft, onSelectTemplate, onOpenRoadmap }) {
  const [publishedCount, setPublishedCount] = useState(null);
  const [activeCard, setActiveCard] = useState('rsvp');
  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 680px)').matches : false
  );
  const [timerCycleKey, setTimerCycleKey] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia('(max-width: 680px)');
    const syncViewport = () => setIsCompactViewport(mq.matches);
    syncViewport();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', syncViewport);
      return () => mq.removeEventListener('change', syncViewport);
    }
    mq.addListener(syncViewport);
    return () => mq.removeListener(syncViewport);
  }, []);

  useEffect(() => {
    if (!isCompactViewport || typeof window === 'undefined') return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const timer = window.setInterval(() => {
      setActiveCard((prev) => {
        const idx = SAMPLE_CARDS.findIndex((item) => item.key === prev);
        const nextIdx = (idx + 1) % SAMPLE_CARDS.length;
        return SAMPLE_CARDS[nextIdx].key;
      });
    }, MOBILE_AUTO_SWITCH_MS);

    return () => window.clearInterval(timer);
  }, [isCompactViewport, timerCycleKey]);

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

  const handleSelectMobileCard = (cardKey) => {
    setActiveCard(cardKey);
    setTimerCycleKey((prev) => prev + 1);
  };

  const handleSampleCardClick = (cardKey, templateId) => {
    if (isCompactViewport && activeCard !== cardKey) {
      handleSelectMobileCard(cardKey);
      return;
    }
    if (onSelectTemplate) {
      onSelectTemplate(templateId);
    } else if (onStartDraft) {
      onStartDraft();
    }
  };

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
          <sup className="landing-brand-tm" aria-label="trademark">
            ™
          </sup>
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

        {/* Fanned / Stacked 3-Card Sample Form Deck */}
        <div className="landing-deck-wrap">
          <div className="landing-card-deck" aria-label="Sample form templates">
            {/* Left Fanned Card: Visual Science Quiz */}
            <button
              type="button"
              id="card-sample-quiz"
              className={`landing-preview-sheet card-pos-left ${getMobileStackRole('quiz', activeCard)}`}
              onClick={() => handleSampleCardClick('quiz', 'visual-test-quiz')}
              aria-label="Open Visual Science Quiz template in form editor"
            >
              <div className="landing-preview-topbar">
                <div className="meta-inline-list">
                  <span className="meta-status-draft">Quiz</span>
                  <span className="meta-sep">·</span>
                  <span>3 questions</span>
                </div>
                <span className="landing-preview-hint">
                  <CheckCircle2 size={12} /> Auto-score
                </span>
              </div>

              <div className="landing-preview-body">
                <div className="landing-preview-title">Visual Science Quiz</div>
                <div className="landing-quiz-grid">
                  <div className="landing-quiz-thumb">
                    <img
                      src="/images/quiz_prism_optics_1798018515107.jpg"
                      alt="Light dispersing through a glass prism"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <div className="landing-quiz-q">
                    <span className="landing-preview-label">Which effect is shown? *</span>
                    <div className="landing-quiz-options">
                      <span className="landing-quiz-opt selected">
                        <span className="landing-quiz-radio" aria-hidden="true" />
                        <span>Dispersion</span>
                      </span>
                      <span className="landing-quiz-opt">
                        <span className="landing-quiz-radio" aria-hidden="true" />
                        <span>Diffraction</span>
                      </span>
                    </div>
                  </div>
                </div>
                <div className="landing-preview-slash">
                  <ImageIcon size={12} />
                  <span>Embedded figures &amp; live score calculation</span>
                </div>
              </div>
            </button>

            {/* Center Anchor Card: Event RSVP */}
            <button
              type="button"
              id="card-sample-rsvp"
              className={`landing-preview-sheet card-pos-center ${getMobileStackRole('rsvp', activeCard)}`}
              onClick={() => handleSampleCardClick('rsvp', 'event-rsvp')}
              aria-label="Open Event RSVP template in form editor"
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

            {/* Right Fanned Card: Satisfaction Survey */}
            <button
              type="button"
              id="card-sample-survey"
              className={`landing-preview-sheet card-pos-right ${getMobileStackRole('survey', activeCard)}`}
              onClick={() => handleSampleCardClick('survey', 'satisfaction-survey')}
              aria-label="Open Customer Satisfaction Survey template in form editor"
            >
              <div className="landing-preview-topbar">
                <div className="meta-inline-list">
                  <span className="meta-status-draft">Survey</span>
                  <span className="meta-sep">·</span>
                  <span>CSAT &amp; NPS</span>
                </div>
                <span className="landing-preview-hint">
                  <GitBranch size={12} /> Follow-up
                </span>
              </div>

              <div className="landing-preview-body">
                <div className="landing-preview-title">Satisfaction Survey</div>
                <div className="landing-survey-block">
                  <div className="landing-survey-stars-row">
                    <span className="landing-preview-label">Overall experience *</span>
                    <span className="landing-survey-stars" aria-hidden="true">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          size={13}
                          className={n <= 4 ? 'star-filled' : 'star-empty'}
                        />
                      ))}
                    </span>
                  </div>
                  <div className="landing-survey-nps" aria-hidden="true">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                      <span
                        key={num}
                        className={`landing-nps-cell tabular-nums ${num === 9 ? 'active' : ''}`}
                      >
                        {num}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="landing-preview-slash">
                  <GitBranch size={12} />
                  <span>Conditional follow-up when score &le; 3</span>
                </div>
              </div>
            </button>
          </div>

          {/* Wordless Mobile-Only Timer Auto-Switcher */}
          <div
            className="landing-deck-switcher"
            role="tablist"
            aria-label="Sample form cards"
            style={{ '--deck-timer-ms': `${MOBILE_AUTO_SWITCH_MS}ms` }}
          >
            {SAMPLE_CARDS.map((card) => {
              const isActive = activeCard === card.key;
              return (
                <button
                  key={card.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-label={`Show ${card.label} sample`}
                  className={`landing-deck-timer-btn ${isActive ? 'active' : ''}`}
                  onClick={() => handleSelectMobileCard(card.key)}
                >
                  <span className="landing-deck-timer-track" aria-hidden="true">
                    {isActive && (
                      <span
                        key={`${card.key}-${timerCycleKey}`}
                        className="landing-deck-timer-fill"
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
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
          © 2026 Malim AI Labs Social Enterprise. All rights reserved.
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
