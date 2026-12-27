/**
 * Changes the theme with the new colors opening in a circle from `origin`.
 * `apply` must have changed the page by the time it returns. Without support
 * for view transitions, or for people who prefer less motion, it just changes.
 */
export function revealTheme(origin: Element, apply: () => void): void {
  const root = document.documentElement;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!document.startViewTransition || calm || root.dataset.vt) {
    apply();
    return;
  }

  const box = origin.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

  root.dataset.vt = "theme";
  const transition = document.startViewTransition(apply);
  transition.ready
    .then(() =>
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        {
          duration: 560,
          easing: "cubic-bezier(.65,0,.35,1)",
          pseudoElement: "::view-transition-new(root)",
        },
      ),
    )
    // Skipped, as when the tab is hidden. The theme has changed all the same.
    .catch(() => undefined);
  const done = () => delete root.dataset.vt;
  transition.finished.then(done, done);
}
