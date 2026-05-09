import { useState } from 'react';
import * as THREE from 'three';
import { Eye, EyeOff, FlipVertical2, Trash2 } from 'lucide-react';
import { useViewer } from '@/app/ViewerProvider';
import type { Plane } from '@/viewer';
import { InlineRename } from './InlineRename';
import styles from './PlaneRow.module.css';

interface PlaneRowProps {
  plane: Plane;
  selected: boolean;
}

export function PlaneRow({ plane, selected }: PlaneRowProps) {
  const { planes, manager } = useViewer();
  const [renaming, setRenaming] = useState(false);

  const flyTo = () => {
    if (!planes || !manager) return;
    planes.select(plane.id);
    const half = plane.size / 2;
    const box = new THREE.Box3();
    box.setFromCenterAndSize(
      plane.point,
      new THREE.Vector3(half * 2, half * 2, Math.max(half * 0.2, 4)),
    );
    manager.fitToBox(box, 1.6);
  };

  return (
    <div
      className={styles.row}
      data-selected={selected || undefined}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        flyTo();
      }}
    >
      <span className={styles.badge}>P</span>
      {renaming ? (
        <InlineRename
          value={plane.label}
          onCommit={(next) => {
            plane.setLabel(next);
            setRenaming(false);
          }}
          onCancel={() => setRenaming(false)}
          className={styles.rename}
        />
      ) : (
        <span
          className={styles.label}
          title={plane.label}
          onDoubleClick={(e) => {
            e.stopPropagation();
            setRenaming(true);
          }}
        >
          {plane.label}
        </span>
      )}

      <button
        type="button"
        className={styles.iconBtn}
        onClick={(e) => {
          e.stopPropagation();
          plane.flipNormal();
        }}
        aria-label="Flip plane normal"
        title="Flip normal"
      >
        <FlipVertical2 size={13} strokeWidth={1.75} />
      </button>
      <button
        type="button"
        className={styles.iconBtn}
        onClick={(e) => {
          e.stopPropagation();
          plane.setVisible(!plane.visible);
        }}
        aria-label={plane.visible ? 'Hide plane' : 'Show plane'}
        aria-pressed={!plane.visible}
        data-active={!plane.visible || undefined}
      >
        {plane.visible ? (
          <Eye size={13} strokeWidth={1.75} />
        ) : (
          <EyeOff size={13} strokeWidth={1.75} />
        )}
      </button>
      <button
        type="button"
        className={`${styles.iconBtn} ${styles.danger}`}
        onClick={(e) => {
          e.stopPropagation();
          planes?.remove(plane.id);
        }}
        aria-label="Remove plane"
      >
        <Trash2 size={13} strokeWidth={1.75} />
      </button>
    </div>
  );
}
