import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { Eye, EyeOff, FlipVertical2, Trash2 } from 'lucide-react';
import * as Slider from '@radix-ui/react-slider';
import { useViewer } from '@/app/ViewerProvider';
import type { Plane } from '@/viewer';
import { InlineRename } from './InlineRename';
import styles from './PlaneRow.module.css';

interface PlaneRowProps {
  plane: Plane;
  selected: boolean;
}

const MIN_SIZE = 10;
const MAX_SIZE = 600;

export function PlaneRow({ plane, selected }: PlaneRowProps) {
  const { planes, manager } = useViewer();
  const [renaming, setRenaming] = useState(false);
  const [width, setWidthState] = useState<number>(() => plane.width);
  const [height, setHeightState] = useState<number>(() => plane.height);

  // Re-sync local extents when the plane mutates from elsewhere.
  useEffect(() => {
    if (!planes) return;
    setWidthState(plane.width);
    setHeightState(plane.height);
    return planes.bus.on('changed', (e) => {
      if (e.id === plane.id) {
        setWidthState(plane.width);
        setHeightState(plane.height);
      }
    });
  }, [planes, plane]);

  const flyTo = () => {
    if (!planes || !manager) return;
    planes.select(plane.id);
    const box = new THREE.Box3();
    box.setFromCenterAndSize(
      plane.point,
      new THREE.Vector3(
        plane.width,
        plane.height,
        Math.max(Math.max(plane.width, plane.height) * 0.1, 4),
      ),
    );
    manager.fitToBox(box, 1.6);
  };

  const applyWidth = (v: number) => {
    if (!Number.isFinite(v)) return;
    const clamped = Math.max(MIN_SIZE, Math.min(MAX_SIZE * 4, v));
    setWidthState(clamped);
    plane.setWidth(clamped);
  };

  const applyHeight = (v: number) => {
    if (!Number.isFinite(v)) return;
    const clamped = Math.max(MIN_SIZE, Math.min(MAX_SIZE * 4, v));
    setHeightState(clamped);
    plane.setHeight(clamped);
  };

  return (
    <div
      className={styles.wrapper}
      data-selected={selected || undefined}
    >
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

      {selected && (
        <div className={styles.editor}>
          <DimensionControl
            label="Width"
            value={width}
            onChange={applyWidth}
          />
          <DimensionControl
            label="Height"
            value={height}
            onChange={applyHeight}
          />
        </div>
      )}
    </div>
  );
}

interface DimensionControlProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
}

/** One labelled slider + number input for a single plane extent (mm). */
function DimensionControl({ label, value, onChange }: DimensionControlProps) {
  return (
    <div className={styles.dimRow}>
      <span className={styles.editorLabel}>{label}</span>
      <Slider.Root
        className={styles.sliderRoot}
        value={[value]}
        min={MIN_SIZE}
        max={MAX_SIZE}
        step={5}
        onValueChange={(val) => {
          const v = val[0];
          if (typeof v === 'number') onChange(v);
        }}
        aria-label={`Plane ${label.toLowerCase()}`}
      >
        <Slider.Track className={styles.sliderTrack}>
          <Slider.Range className={styles.sliderRange} />
        </Slider.Track>
        <Slider.Thumb className={styles.sliderThumb} />
      </Slider.Root>
      <input
        type="number"
        className={styles.sizeInput}
        value={value}
        min={MIN_SIZE}
        step={1}
        onChange={(e) => onChange(parseFloat(e.currentTarget.value))}
        onClick={(e) => e.stopPropagation()}
      />
      <span className={styles.unit}>mm</span>
    </div>
  );
}
