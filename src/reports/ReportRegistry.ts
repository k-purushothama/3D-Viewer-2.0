import { EventBus } from '@/viewer';
import type { Report } from './types';

export interface ReportRegistryEvents {
  added: { report: Report };
  removed: { id: string };
  changed: { id: string };
  cleared: void;
  [key: string]: unknown;
}

/**
 * In-memory event-emitting cache of Reports for the active case.
 * Mirrors the SceneObjectRegistry pattern; the React layer subscribes via
 * `useReports`.
 */
export class ReportRegistry {
  readonly bus = new EventBus<ReportRegistryEvents>();
  private byId = new Map<string, Report>();

  list(): Report[] {
    return Array.from(this.byId.values()).sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  get(id: string): Report | undefined {
    return this.byId.get(id);
  }

  add(report: Report): void {
    this.byId.set(report.id, report);
    this.bus.emit('added', { report });
  }

  /** Replace one row's fields; emits 'changed'. Adds if missing. */
  update(id: string, patch: Partial<Report>): void {
    const existing = this.byId.get(id);
    if (!existing) return;
    const merged = { ...existing, ...patch };
    this.byId.set(id, merged);
    this.bus.emit('changed', { id });
  }

  remove(id: string): void {
    if (!this.byId.has(id)) return;
    this.byId.delete(id);
    this.bus.emit('removed', { id });
  }

  /** Bulk replacement — used when the case is loaded or switched. */
  setAll(reports: Report[]): void {
    this.byId.clear();
    for (const r of reports) this.byId.set(r.id, r);
    this.bus.emit('cleared', undefined);
    for (const r of reports) this.bus.emit('added', { report: r });
  }

  clear(): void {
    this.byId.clear();
    this.bus.emit('cleared', undefined);
  }

  dispose(): void {
    this.byId.clear();
    this.bus.clear();
  }
}
