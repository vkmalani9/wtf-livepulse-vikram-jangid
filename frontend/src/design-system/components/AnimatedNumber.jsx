import { useLayoutEffect, useRef } from 'react';

const DEFAULT_DURATION_MS = 400;

/** @param {number} t */
const easeOutCubic = (t) => 1 - (1 - t) ** 3;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/**
 * Renders a number that counts smoothly to each new value instead of jumping.
 *
 * Intermediate frames are written straight to the text node from requestAnimationFrame, so a
 * value that changes several times a second never re-renders the surrounding component tree.
 * Each tween starts from the value currently on screen, which keeps rapid updates continuous.
 *
 * @param {{
 *   value: number | null | undefined,
 *   format: (value: number) => string,
 *   durationMs?: number,
 *   className?: string,
 * }} props
 */
export function AnimatedNumber({ value, format, durationMs = DEFAULT_DURATION_MS, className }) {
  const target = typeof value === 'number' && Number.isFinite(value) ? value : null;
  const nodeRef = useRef(/** @type {HTMLSpanElement | null} */ (null));
  const shownRef = useRef(/** @type {number | null} */ (null));

  useLayoutEffect(() => {
    const node = nodeRef.current;
    if (!node) {
      return undefined;
    }
    const from = shownRef.current;
    if (target === null || from === null || from === target || prefersReducedMotion()) {
      shownRef.current = target;
      node.textContent = format(target ?? Number.NaN);
      return undefined;
    }
    let frame = 0;
    const startedAt = performance.now();
    /** @param {number} now */
    const step = (now) => {
      const progress = Math.min(1, (now - startedAt) / durationMs);
      const current = from + (target - from) * easeOutCubic(progress);
      shownRef.current = current;
      node.textContent = format(current);
      if (progress < 1) {
        frame = requestAnimationFrame(step);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs, format]);

  return <span ref={nodeRef} className={className} aria-live="polite" aria-atomic="true" />;
}
