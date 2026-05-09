/**
 * Wraps the native ResizeObserver with a debounced (next-frame) callback so we
 * batch rapid layout changes (e.g. sidebar collapse animation) into a single
 * resize call.
 */
export class ViewerResizeObserver {
  private ro: ResizeObserver;
  private rafId: number | null = null;
  private lastWidth = 0;
  private lastHeight = 0;

  constructor(
    private target: HTMLElement,
    private onResize: (width: number, height: number) => void,
  ) {
    this.ro = new ResizeObserver(this.handle);
    this.ro.observe(target);
    // Fire once on construction with current size.
    const rect = target.getBoundingClientRect();
    this.dispatch(rect.width, rect.height);
  }

  private handle = (entries: ResizeObserverEntry[]): void => {
    const entry = entries[0];
    if (!entry) return;
    const cr = entry.contentRect;
    this.dispatch(cr.width, cr.height);
  };

  private dispatch(width: number, height: number): void {
    if (width === this.lastWidth && height === this.lastHeight) return;
    this.lastWidth = width;
    this.lastHeight = height;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.onResize(width, height);
    });
  }

  dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.ro.disconnect();
  }
}
