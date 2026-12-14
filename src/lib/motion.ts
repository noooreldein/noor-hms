/** One place that answers "does this person want motion?".
 *
 *  A CSS media query can stop a transition, but it cannot stop a number that a
 *  component animates from requestAnimationFrame — the JS has to ask, before the
 *  first frame, and every animated component asks here so the answer never splits. */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
