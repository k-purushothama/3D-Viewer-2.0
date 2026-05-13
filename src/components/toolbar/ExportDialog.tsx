import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Download, X } from 'lucide-react';
import { useViewer } from '@/app/ViewerProvider';
import { toast } from '@/store';
import {
  planeToStl,
  safeStlFilename,
  sceneObjectToStl,
} from '@/serialization/stlExporter';
import { downloadBlob, packZip, type ZipFile } from '@/serialization/zipWriter';
import type { Plane, SceneObject } from '@/viewer';
import styles from './ExportDialog.module.css';

interface Props {
  open: boolean;
  onClose: () => void;
}

interface Section {
  id: string;
  /** Subfolder in the ZIP. */
  folder: string;
  /** Section heading shown in the dialog. */
  label: string;
  /** Hint shown next to the heading. */
  hint: string;
  /** Per-item rows (name shown to user, key used for selection). */
  items: Array<{ id: string; label: string; sublabel?: string }>;
}

/**
 * Multi-section export dialog. Each section corresponds to a logical
 * grouping (imported models, derived geometry, primitives, planes) and the
 * user can tick a subset of items in each. On confirm, every selected item
 * is exported as STL (with current world transform baked into vertices)
 * and packaged into a single ZIP for download.
 */
export function ExportDialog({ open, onClose }: Props) {
  const { manager } = useViewer();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  // Live snapshot of exportables. Re-read whenever the dialog opens so a
  // freshly-imported file shows up without re-mounting.
  const sections = useMemo<Section[]>(() => {
    if (!manager || !open) return [];
    return buildSections(manager.sceneObjects.list(), manager.planes.list());
  }, [manager, open]);

  // Default selection: everything in every section. Most users will export
  // the whole planning set; tweaking down is faster than ticking up.
  useEffect(() => {
    if (!open) return;
    const all = new Set<string>();
    for (const sec of sections) {
      for (const it of sec.items) all.add(`${sec.id}::${it.id}`);
    }
    setSelected(all);
  }, [open, sections]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;
  const portalTarget =
    typeof document !== 'undefined' ? document.body : null;
  if (!portalTarget) return null;

  const totalAvailable = sections.reduce((n, s) => n + s.items.length, 0);
  const selectedCount = selected.size;

  const isItemSelected = (sectionId: string, itemId: string): boolean =>
    selected.has(`${sectionId}::${itemId}`);

  const toggleItem = (sectionId: string, itemId: string): void => {
    setSelected((prev) => {
      const next = new Set(prev);
      const key = `${sectionId}::${itemId}`;
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSection = (section: Section): void => {
    setSelected((prev) => {
      const next = new Set(prev);
      const allChecked = section.items.every((it) =>
        next.has(`${section.id}::${it.id}`),
      );
      if (allChecked) {
        for (const it of section.items) next.delete(`${section.id}::${it.id}`);
      } else {
        for (const it of section.items) next.add(`${section.id}::${it.id}`);
      }
      return next;
    });
  };

  const onExport = async (): Promise<void> => {
    if (!manager || selectedCount === 0) return;
    setBusy(true);
    try {
      const files: ZipFile[] = [];
      const usedNames = new Set<string>();
      const claimName = (folder: string, base: string): string => {
        let name = `${folder}/${base}`;
        if (!usedNames.has(name)) {
          usedNames.add(name);
          return name;
        }
        // Disambiguate duplicate names by appending (2), (3), ...
        const dot = base.lastIndexOf('.');
        const stem = dot >= 0 ? base.slice(0, dot) : base;
        const ext = dot >= 0 ? base.slice(dot) : '';
        for (let i = 2; i < 999; i++) {
          name = `${folder}/${stem} (${i})${ext}`;
          if (!usedNames.has(name)) {
            usedNames.add(name);
            return name;
          }
        }
        return name;
      };

      const objects = manager.sceneObjects.list();
      const planes = manager.planes.list();
      for (const sec of sections) {
        for (const it of sec.items) {
          if (!isItemSelected(sec.id, it.id)) continue;
          if (sec.id === 'planes') {
            const plane = planes.find((p) => p.id === it.id);
            if (!plane) continue;
            const bytes = planeToStl(plane);
            files.push({
              name: claimName(sec.folder, safeStlFilename(plane.label)),
              data: bytes,
            });
          } else {
            const obj = objects.find((o) => o.id === it.id);
            if (!obj) continue;
            const bytes = sceneObjectToStl(obj);
            files.push({
              name: claimName(sec.folder, safeStlFilename(obj.fileName)),
              data: bytes,
            });
          }
        }
      }

      if (files.length === 0) {
        toast.warning('No files selected to export.');
        setBusy(false);
        return;
      }

      const stamp = new Date()
        .toISOString()
        .replace(/[:T.]/g, '-')
        .replace(/Z$/, '');
      const zipName = `3d-surgical-export-${stamp}.zip`;
      const blob = packZip(files);
      downloadBlob(blob, zipName);
      toast.success(
        `Exported ${files.length} file${files.length === 1 ? '' : 's'} → ${zipName}`,
      );
      onClose();
    } catch (err) {
      toast.error(
        `Export failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Export"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className={styles.panel}>
        <header className={styles.header}>
          <h2 className={styles.title}>Export</h2>
          <span className={styles.subtitle}>
            STL · {selectedCount}/{totalAvailable} selected
          </span>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
          >
            <X size={14} />
          </button>
        </header>

        <div className={styles.body}>
          {sections.length === 0 ? (
            <div className={styles.empty}>
              Nothing to export yet — import a model or build geometry first.
            </div>
          ) : (
            sections.map((sec) => (
              <SectionBlock
                key={sec.id}
                section={sec}
                isSelected={isItemSelected}
                onToggleItem={toggleItem}
                onToggleSection={() => toggleSection(sec)}
              />
            ))
          )}
        </div>

        <footer className={styles.footer}>
          <p className={styles.note}>
            Files are exported with their current world coordinates baked in.
          </p>
          <span className={styles.spacer} />
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className={styles.btnPrimary}
            onClick={onExport}
            disabled={busy || selectedCount === 0}
          >
            <Download size={14} strokeWidth={2} />
            <span>{busy ? 'Exporting…' : `Export ${selectedCount} as ZIP`}</span>
          </button>
        </footer>
      </div>
    </div>,
    portalTarget,
  );
}

function SectionBlock({
  section,
  isSelected,
  onToggleItem,
  onToggleSection,
}: {
  section: Section;
  isSelected: (sectionId: string, itemId: string) => boolean;
  onToggleItem: (sectionId: string, itemId: string) => void;
  onToggleSection: () => void;
}) {
  const allChecked =
    section.items.length > 0 &&
    section.items.every((it) => isSelected(section.id, it.id));
  const someChecked = section.items.some((it) => isSelected(section.id, it.id));

  return (
    <section className={styles.section}>
      <header className={styles.sectionHeader}>
        <button
          type="button"
          role="checkbox"
          aria-checked={allChecked}
          className={styles.checkbox}
          data-checked={allChecked || undefined}
          data-indeterminate={(someChecked && !allChecked) || undefined}
          onClick={onToggleSection}
          disabled={section.items.length === 0}
          title={
            allChecked
              ? `Deselect all in ${section.label}`
              : `Select all in ${section.label}`
          }
        >
          {allChecked && <Check size={11} strokeWidth={3} />}
          {!allChecked && someChecked && <span className={styles.checkboxDash} />}
        </button>
        <span className={styles.sectionTitle}>{section.label}</span>
        <span className={styles.sectionHint}>{section.hint}</span>
        <span className={styles.sectionCount}>{section.items.length}</span>
      </header>
      {section.items.length === 0 ? (
        <div className={styles.sectionEmpty}>None</div>
      ) : (
        <ul className={styles.itemList}>
          {section.items.map((it) => {
            const checked = isSelected(section.id, it.id);
            return (
              <li
                key={it.id}
                className={styles.item}
                data-selected={checked || undefined}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  className={styles.checkbox}
                  data-checked={checked || undefined}
                  onClick={() => onToggleItem(section.id, it.id)}
                >
                  {checked && <Check size={11} strokeWidth={3} />}
                </button>
                <span className={styles.itemLabel} title={it.label}>
                  {it.label}
                </span>
                {it.sublabel && (
                  <span className={styles.itemSublabel}>{it.sublabel}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * Group the world's contents into the four sections shown in the dialog.
 * Mirrored / boolean / cut results all carry source='derived' on the
 * SceneObject, so they share the "Derived geometry" bucket — the per-item
 * sublabel surfaces the granular kind where the data carries it.
 */
function buildSections(objects: SceneObject[], planes: Plane[]): Section[] {
  const loaded: Section['items'] = [];
  const derived: Section['items'] = [];
  const primitives: Section['items'] = [];

  for (const obj of objects) {
    const row = {
      id: obj.id,
      label: obj.fileName,
      sublabel: `${obj.triangleCount.toLocaleString()} tri`,
    };
    if (obj.source === 'derived') derived.push(row);
    else if (obj.source === 'primitive') primitives.push(row);
    else loaded.push(row);
  }

  const planeItems: Section['items'] = planes.map((p) => ({
    id: p.id,
    label: p.label,
    sublabel: `${p.size.toFixed(0)} mm`,
  }));

  return [
    {
      id: 'loaded',
      folder: 'imported',
      label: 'Imported models',
      hint: 'STL · OBJ · 3MF',
      items: loaded,
    },
    {
      id: 'derived',
      folder: 'derived',
      label: 'Derived geometry',
      hint: 'Boolean · Mirror · Cut · Duplicate',
      items: derived,
    },
    {
      id: 'primitives',
      folder: 'primitives',
      label: 'Primitives',
      hint: 'Sphere · Box · Cylinder · …',
      items: primitives,
    },
    {
      id: 'planes',
      folder: 'planes',
      label: 'Planes',
      hint: 'Reference geometry',
      items: planeItems,
    },
  ];
}
