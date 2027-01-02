import React, { useEffect, useMemo, useRef, useState } from 'react';
import { computePetitionProgress } from '../../shared/engine.js';

const numberFormatter = new Intl.NumberFormat();

function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function PetitionCounterBar({
  count = 0,
  settings = {},
  isPreviewMode = false,
  isClosed = false,
  compact = false,
  isOutsideForm = false,
}) {
  const progress = useMemo(
    () => computePetitionProgress(count, settings),
    [count, settings]
  );

  const [displayCount, setDisplayCount] = useState(progress.count);
  const [isPulsing, setIsPulsing] = useState(false);
  const prevTargetRef = useRef(progress.count);
  const displayCountRef = useRef(progress.count);
  displayCountRef.current = displayCount;

  useEffect(() => {
    const target = progress.count;
    const prevTarget = prevTargetRef.current;
    prevTargetRef.current = target;

    if (target > prevTarget && !prefersReducedMotion()) {
      setIsPulsing(true);
      const pulseTimer = setTimeout(() => setIsPulsing(false), 900);
      const startVal = displayCountRef.current;
      const diff = target - startVal;
      const durationMs = 460;
      const startTime = performance.now();
      let frameId = 0;

      const step = (now) => {
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / durationMs);
        const eased = 1 - Math.pow(1 - t, 3);
        const nextVal = Math.round(startVal + diff * eased);
        setDisplayCount(nextVal);
        if (t < 1) {
          frameId = requestAnimationFrame(step);
        }
      };
      frameId = requestAnimationFrame(step);

      return () => {
        clearTimeout(pulseTimer);
        cancelAnimationFrame(frameId);
      };
    }

    setIsPulsing(false);
    setDisplayCount(target);
    return undefined;
  }, [progress.count]);

  if (!progress.enabled) return null;

  const formattedDisplayCount = numberFormatter.format(displayCount);
  const formattedActualCount = numberFormatter.format(progress.count);
  const formattedGoal = numberFormatter.format(progress.goal);
  const formattedRemaining =
    progress.remaining !== null ? numberFormatter.format(progress.remaining) : '';
  const formattedOverGoal = numberFormatter.format(progress.overGoalBy);

  const statusText = isClosed
    ? 'Petition closed'
    : progress.goalReached
    ? 'Goal reached'
    : 'Live petition';

  const captionText = progress.isInfinity
    ? progress.count === 0
      ? 'Be the first to add your voice · open-ended petition'
      : 'Counting live · open-ended toward ♾️'
    : progress.goalReached
    ? progress.overGoalBy > 0
      ? `Goal reached · +${formattedOverGoal} beyond target`
      : 'Goal reached — thank you for your support'
    : progress.count === 0
    ? `Be the first to sign · ${formattedGoal} ${progress.label} goal`
    : `${formattedRemaining} more ${progress.label} to reach goal`;

  const ariaValueText = progress.isInfinity
    ? `${formattedActualCount} ${progress.label} collected, open-ended goal`
    : `${formattedActualCount} of ${formattedGoal} ${progress.label} (${progress.percent}%)`;

  const fillClasses = [
    'petition-bar-fill',
    progress.isInfinity ? 'is-infinity' : '',
    progress.count === 0 ? 'is-idle' : '',
    progress.goalReached ? 'is-complete' : '',
    isPulsing ? 'is-pulsing' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section
      className={`petition-counter-card${compact ? ' is-compact' : ''}${isOutsideForm ? ' is-live-outside' : ''}${isPulsing ? ' is-pulsing' : ''}`}
      aria-label="Live petition submission counter"
    >
      <div className="petition-counter-top">
        <span
          className={`petition-status-pill${isClosed ? ' is-closed' : ''}${progress.goalReached ? ' is-complete' : ''}`}
        >
          <span className="petition-live-dot" aria-hidden="true" />
          <span>{statusText}</span>
          {isPreviewMode && !compact && (
            <span className="petition-preview-hint">· Preview</span>
          )}
        </span>

        {progress.isInfinity ? (
          <span className="petition-meta-tag is-infinity" aria-label="Unlimited target">
            <span className="petition-meta-desktop-only">
              <span aria-hidden="true">♾️</span> Open goal
            </span>
            <span className="petition-meta-mobile-only" aria-hidden="true">
              {isClosed ? 'Closed' : 'Live'}
            </span>
          </span>
        ) : (
          <span className="petition-meta-tag tabular-nums">{progress.percent}%</span>
        )}
      </div>

      <div className="petition-counter-readout" aria-live="polite" aria-atomic="true">
        <span
          className={`petition-live-dot petition-mobile-dot${isClosed ? ' is-closed' : ''}`}
          aria-hidden="true"
        />
        <span className={`petition-count-value tabular-nums${isPulsing ? ' is-pulsing' : ''}`}>
          {formattedDisplayCount}
        </span>
        <span className="petition-count-target tabular-nums">
          <span className="petition-count-slash" aria-hidden="true">
            /
          </span>
          {progress.isInfinity ? (
            <span className="petition-infinity-glyph" role="img" aria-label="infinity">
              ♾️
            </span>
          ) : (
            <span>{formattedGoal}</span>
          )}
          <span className="petition-count-unit">{progress.label}</span>
        </span>
      </div>

      <div className="petition-bar-shell">
        <div
          className={`petition-bar-glow${progress.isInfinity ? ' is-infinity' : ''}${progress.count === 0 && !progress.isInfinity ? ' is-empty' : ''}`}
          style={{ width: `${progress.fillPercent}%` }}
          aria-hidden="true"
        />
        <div
          className="petition-bar-track"
          role="progressbar"
          aria-label={progress.isInfinity ? 'Live petition counter' : 'Petition goal progress'}
          aria-valuemin={progress.isInfinity ? undefined : 0}
          aria-valuemax={progress.isInfinity ? undefined : progress.goal}
          aria-valuenow={progress.isInfinity ? undefined : Math.min(progress.count, progress.goal)}
          aria-valuetext={ariaValueText}
        >
          <div className={fillClasses} style={{ width: `${progress.fillPercent}%` }}>
            {!progress.isInfinity && progress.count > 0 && progress.fillPercent < 100 && (
              <span className="petition-bar-spark" aria-hidden="true" />
            )}
          </div>
        </div>
      </div>

      <div className="petition-counter-caption">{captionText}</div>
    </section>
  );
}
