import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useViewer } from '@/app/ViewerProvider';
import type { SceneObject } from '@/viewer';
import type { SceneManager } from '@/viewer';
import styles from './StageSettingsModal.module.css';

interface DraftStage {
  /** Stable id used for engine writes. New stages get a fresh id. */
  id: string;
  label: string;
  protected: boolean;
  /** Object ids that are members of this stage in the draft. */
  members: Set<string>;
  /** True for stages added in this modal session (not yet on the engine). */
  isNew: boolean;
}

interface DraftState {
  stages: DraftStage[];
  /** Original (engine) ids, captured at modal open — used for delete diff. */
  originalIds: string[];
}

interface Props {
  open: boolean;
  onClose: () => void;
}

function snapshot(manager: SceneManager): DraftState {
  const list = manager.stages.list();
  return {
    stages: list.map((s) => ({
      id: s.id,
      label: s.label,
      protected: s.protected,
      members: new Set(s.listMembers().map((m) => m.objectId)),
      isNew: false,
    })),
    originalIds: list.map((s) => s.id),
  };
}

function applyDraft(manager: SceneManager, draft: DraftState): void {
  const draftIds = new Set(draft.stages.map((s) => s.id));

  // 1. Delete stages that were removed from the draft. Skip protected.
  for (const id of draft.originalIds) {
    if (!draftIds.has(id)) {
      manager.stages.removeStage(id);
    }
  }

  // 2. Create new stages.
  for (const s of draft.stages.filter((d) => d.isNew)) {
    manager.stages.createStage({
      id: s.id,
      label: s.label,
      protected: false,
    });
  }

  // 3. Rename existing stages whose label changed. Engine no-ops on equal.
  for (const s of draft.stages.filter((d) => !d.isNew)) {
    manager.stages.renameStage(s.id, s.label);
  }

  // 4. Reorder. Bubble each id into its target index. Each iteration moves
  // exactly one stage; reorder is a no-op when fromIndex === toIndex.
  const targetOrder = draft.stages.map((s) => s.id);
  for (let i = 0; i < targetOrder.length; i++) {
    const wantedId = targetOrder[i];
    if (!wantedId) continue;
    const cur = manager.stages.listIds().indexOf(wantedId);
    if (cur === -1 || cur === i) continue;
    manager.stages.reorder(cur, i);
  }

  // 5. Apply membership diff. For freshly added members, seed the transform
  // from the active stage so the object appears at its current world pose
  // rather than at the origin.
  const activeId = manager.stages.getActiveId();
  for (const draftStage of draft.stages) {
    const stage = manager.stages.getStage(draftStage.id);
    if (!stage) continue;
    const current = new Set(stage.listMembers().map((m) => m.objectId));

    for (const objectId of draftStage.members) {
      if (current.has(objectId)) continue;
      const seedSource =
        activeId && activeId !== draftStage.id
          ? manager.stages.getStage(activeId)?.getMember(objectId) ?? null
          : null;
      manager.stages.addObjectToStage(
        draftStage.id,
        objectId,
        seedSource
          ? {
              position: [...seedSource.position] as [number, number, number],
              quaternion: [...seedSource.quaternion] as [number, number, number, number],
              scale: [...seedSource.scale] as [number, number, number],
            }
          : undefined,
      );
    }

    for (const objectId of current) {
      if (!draftStage.members.has(objectId)) {
        manager.stages.removeObjectFromStage(draftStage.id, objectId);
      }
    }
  }
}

export function StageSettingsModal({ open, onClose }: Props) {
  const { manager } = useViewer();
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');

  // Live list of scene objects for the membership matrix.
  const [objects, setObjects] = useState<SceneObject[]>([]);
  useEffect(() => {
    if (!open || !manager) return;
    const sync = () => setObjects(manager.sceneObjects.list());
    sync();
    const offs = [
      manager.sceneObjects.bus.on('added', sync),
      manager.sceneObjects.bus.on('removed', sync),
      manager.sceneObjects.bus.on('cleared', sync),
      manager.sceneObjects.bus.on('changed', sync),
    ];
    return () => offs.forEach((off) => off());
  }, [open, manager]);

  // Re-snapshot whenever the modal opens.
  useEffect(() => {
    if (!open || !manager) {
      setDraft(null);
      setEditingId(null);
      setEditLabel('');
      return;
    }
    setDraft(snapshot(manager));
  }, [open, manager]);

  // Esc closes (cancel).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !draft) return null;

  const portalTarget =
    typeof document !== 'undefined' ? document.body : null;
  if (!portalTarget) return null;

  const setStages = (next: DraftStage[]) =>
    setDraft((d) => (d ? { ...d, stages: next } : d));

  const onAddStage = () => {
    const label = `Stage ${draft.stages.length + 1}`;
    const id = `stage-${Date.now().toString(36)}`;
    setStages([
      ...draft.stages,
      {
        id,
        label,
        protected: false,
        // Default a new stage to ALL current objects (like Pre-Op/Post-Op),
        // so the user removes what they don't want rather than adding each.
        members: new Set<string>(objects.map((o) => o.id)),
        isNew: true,
      },
    ]);
  };

  const onMove = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draft.stages.length) return;
    const next = draft.stages.slice();
    const tmp = next[idx]!;
    next[idx] = next[target]!;
    next[target] = tmp;
    setStages(next);
  };

  const onDelete = (id: string) => {
    setStages(draft.stages.filter((s) => s.id !== id));
  };

  const onCommitRename = () => {
    if (!editingId) return;
    const trimmed = editLabel.trim();
    setStages(
      draft.stages.map((s) =>
        s.id === editingId && trimmed ? { ...s, label: trimmed } : s,
      ),
    );
    setEditingId(null);
    setEditLabel('');
  };

  const onToggleMember = (stageId: string, objectId: string) => {
    setStages(
      draft.stages.map((s) => {
        if (s.id !== stageId) return s;
        const next = new Set(s.members);
        if (next.has(objectId)) next.delete(objectId);
        else next.add(objectId);
        return { ...s, members: next };
      }),
    );
  };

  /**
   * Column-header toggle: if every object is a member of this stage, clear
   * them all; otherwise add every object as a member. Lets the user flip a
   * stage's entire population with a single click.
   */
  const onToggleAll = (stageId: string) => {
    setStages(
      draft.stages.map((s) => {
        if (s.id !== stageId) return s;
        const allChecked =
          objects.length > 0 && objects.every((o) => s.members.has(o.id));
        const next = new Set<string>(allChecked ? [] : objects.map((o) => o.id));
        return { ...s, members: next };
      }),
    );
  };

  const onSave = () => {
    if (!manager) return;
    applyDraft(manager, draft);
    onClose();
  };

  const memberCount = (s: DraftStage) => s.members.size;

  return createPortal(
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-label="Stage settings"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.panel}>
        <header className={styles.header}>
          <h2 className={styles.title}>Stage Settings</h2>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={14} />
          </button>
        </header>

        <div className={styles.body}>
          <section className={styles.stagesSection}>
            <div className={styles.sectionHeader}>
              <span>Stages</span>
              <button
                type="button"
                className={styles.addBtn}
                onClick={onAddStage}
              >
                <Plus size={12} strokeWidth={2.5} />
                <span>Add stage</span>
              </button>
            </div>
            <ul className={styles.stageList}>
              {draft.stages.map((s, idx) => {
                const isEditing = editingId === s.id;
                return (
                  <li key={s.id} className={styles.stageRow}>
                    {isEditing ? (
                      <input
                        className={styles.renameInput}
                        value={editLabel}
                        autoFocus
                        onChange={(e) => setEditLabel(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') onCommitRename();
                          if (e.key === 'Escape') {
                            e.stopPropagation();
                            setEditingId(null);
                            setEditLabel('');
                          }
                        }}
                        onBlur={onCommitRename}
                      />
                    ) : (
                      <span className={styles.stageLabel}>{s.label}</span>
                    )}
                    <span className={styles.stageCount}>{memberCount(s)}</span>
                    <span className={styles.spacer} />
                    <button
                      type="button"
                      className={styles.iconBtn}
                      onClick={() => onMove(idx, -1)}
                      disabled={idx === 0}
                      aria-label="Move up"
                      title="Move up"
                    >
                      <ChevronUp size={13} />
                    </button>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      onClick={() => onMove(idx, 1)}
                      disabled={idx === draft.stages.length - 1}
                      aria-label="Move down"
                      title="Move down"
                    >
                      <ChevronDown size={13} />
                    </button>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      onClick={() => {
                        setEditingId(s.id);
                        setEditLabel(s.label);
                      }}
                      aria-label="Rename"
                      title="Rename"
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      className={styles.iconBtn}
                      onClick={() => onDelete(s.id)}
                      disabled={s.protected}
                      title={
                        s.protected
                          ? 'Built-in stages cannot be deleted'
                          : 'Delete stage'
                      }
                      aria-label="Delete stage"
                    >
                      <Trash2 size={12} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className={styles.matrixSection}>
            <div className={styles.sectionHeader}>
              <span>Membership</span>
              <span className={styles.hint}>
                Tick which stages each object appears in
              </span>
            </div>
            {objects.length === 0 ? (
              <div className={styles.emptyMatrix}>
                No objects yet. Drop a file or import to add objects.
              </div>
            ) : (
              <MatrixView
                draft={draft}
                objects={objects}
                onToggle={onToggleMember}
                onToggleAll={onToggleAll}
              />
            )}
          </section>
        </div>

        <footer className={styles.footer}>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={onClose}
          >
            Cancel
          </button>
          <button type="button" className={styles.btnPrimary} onClick={onSave}>
            Save changes
          </button>
        </footer>
      </div>
    </div>,
    portalTarget,
  );
}

function MatrixView({
  draft,
  objects,
  onToggle,
  onToggleAll,
}: {
  draft: DraftState;
  objects: SceneObject[];
  onToggle: (stageId: string, objectId: string) => void;
  onToggleAll: (stageId: string) => void;
}) {
  const stages = useMemo(() => draft.stages, [draft.stages]);
  return (
    <div className={styles.matrixScroll}>
      <table className={styles.matrix}>
        <thead>
          <tr>
            <th className={styles.objectHead}>Object</th>
            {stages.map((s) => {
              const allChecked =
                objects.length > 0 &&
                objects.every((o) => s.members.has(o.id));
              const someChecked = objects.some((o) => s.members.has(o.id));
              return (
                <th key={s.id} className={styles.stageHead} title={s.label}>
                  <div className={styles.stageHeadInner}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={allChecked}
                      className={styles.checkbox}
                      data-checked={allChecked || undefined}
                      data-indeterminate={
                        (someChecked && !allChecked) || undefined
                      }
                      onClick={() => onToggleAll(s.id)}
                      title={
                        allChecked
                          ? `Unselect all in ${s.label}`
                          : `Select all in ${s.label}`
                      }
                    >
                      {allChecked && <Check size={11} strokeWidth={3} />}
                      {!allChecked && someChecked && (
                        <span className={styles.checkboxDash} />
                      )}
                    </button>
                    <span>{s.label}</span>
                  </div>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {objects.map((obj) => (
            <tr key={obj.id}>
              <td className={styles.objectCell} title={obj.fileName}>
                {obj.fileName}
              </td>
              {stages.map((s) => {
                const checked = s.members.has(obj.id);
                return (
                  <td key={s.id} className={styles.stageCell}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      data-checked={checked || undefined}
                      onClick={() => onToggle(s.id, obj.id)}
                      className={styles.checkbox}
                    >
                      {checked && <Check size={11} strokeWidth={3} />}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
