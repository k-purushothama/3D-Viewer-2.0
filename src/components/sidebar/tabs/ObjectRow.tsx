import { useEffect, useReducer, useRef, type MouseEvent } from 'react';
import * as Slider from '@radix-ui/react-slider';
import { Copy, Eye, EyeOff, Trash2 } from 'lucide-react';
import { useViewer } from '@/app/ViewerProvider';
import { useSelectionStore } from '@/store';
import {
  useSceneObject,
  primitiveBadge,
  PrimitiveSceneObject,
  type SceneObject,
} from '@/viewer';
import { ColorSwatch } from './ColorSwatch';
import { MaterialMenu } from './MaterialMenu';
import { PrimitiveEditor } from '@/components/primitives/PrimitiveEditor';
import styles from './ObjectRow.module.css';

interface ObjectRowProps {
  object: SceneObject;
}

/**
 * One loaded / primitive / derived object — badge + filename + visibility +
 * delete + opacity + color + material. Primitive rows get an extra parametric
 * editor section with live re-tessellation.
 */
export function ObjectRow({ object }: ObjectRowProps) {
  const { registry, manager, selection } = useViewer();
  useSceneObject(registry!, object.id);

  const { fileName, opacity, color, preset, triangleCount, source } = object;
  const opacityPct = Math.round(opacity * 100);

  // Re-render whenever stage membership or peek state changes so the Eye
  // icon stays correct after the user switches stages or saves Stage
  // Settings. Cheap counter — the heavy computation below is read-only.
  const [, bumpStage] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    if (!manager) return;
    const offs = [
      manager.bus.on('stageChange', bumpStage),
      manager.bus.on('stageMembersChanged', bumpStage),
    ];
    return () => offs.forEach((off) => off());
  }, [manager]);

  // The Eye toggle is a TRANSIENT, per-stage, session-only show/hide. It never
  // writes to the saved stage configuration (membership is changed only in
  // Stage Settings) and is never persisted into a saved case. It works the same
  // for members (quick hide) and non-members (transient show).
  const activeStage = manager?.stages.getActive() ?? null;
  const isMember = activeStage?.hasMember(object.id) ?? false;
  const shown =
    activeStage && manager
      ? manager.stages.isObjectVisibleInStage(activeStage.id, object.id)
      : true;
  const onToggleVisibility = () => {
    if (!activeStage || !manager) return;
    manager.stages.setObjectSessionVisibility(activeStage.id, object.id, !shown);
    manager.requestRender();
  };

  const isPrimitive = object instanceof PrimitiveSceneObject;
  const badge = isPrimitive
    ? primitiveBadge(object.params.kind)
    : source === 'derived'
      ? 'CSG'
      : object.ext.toUpperCase();

  // Subscribe to the selection store so this row re-renders when selection
  // changes in the 3D view (clicking a mesh in the viewport updates the
  // sidebar row's selected styling) — keeps the two views in lock-step.
  // Multi-selection: this row is "selected" if it's anywhere in the set.
  const selectedIds = useSelectionStore((s) => s.selectedObjectIds);
  const primaryId = useSelectionStore((s) => s.selectedObjectId);
  const isSelected = selectedIds.includes(object.id);
  const isPrimary = primaryId === object.id;

  // When this row becomes the PRIMARY selection from the 3D viewport side,
  // scroll it into view so the user doesn't have to hunt for it in a long list.
  const rowRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (isPrimary && rowRef.current) {
      rowRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [isPrimary]);

  const onTitleClick = (e: MouseEvent) => {
    // Ctrl/Cmd/Shift toggle membership in the multi-selection; a plain click
    // selects just this object (or deselects when it's the only one selected).
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      selection?.toggle(object.id);
    } else {
      selection?.select(isSelected && selectedIds.length === 1 ? null : object.id);
    }
  };

  return (
    <div
      ref={rowRef}
      className={styles.item}
      data-selected={isSelected || undefined}
    >
      <div className={styles.itemTop}>
        <button
          type="button"
          className={styles.titleClick}
          onClick={onTitleClick}
          title={isSelected ? 'Deselect' : 'Select in 3D view'}
          aria-pressed={isSelected}
        >
          <span
            className={styles.fileBadge}
            data-source={source}
            title={`Source: ${source}`}
          >
            {badge}
          </span>
          <span className={styles.fileName} title={fileName}>
            {fileName}
          </span>
        </button>
        <button
          type="button"
          className={styles.iconAction}
          onClick={() => {
            const copy = registry?.duplicate(object.id);
            if (copy) selection?.select(copy.id);
          }}
          aria-label="Duplicate object"
          title="Duplicate"
        >
          <Copy size={14} strokeWidth={1.75} />
        </button>
        <button
          type="button"
          className={styles.iconAction}
          onClick={onToggleVisibility}
          aria-label={shown ? 'Hide object' : 'Show object'}
          aria-pressed={!shown}
          data-active={!shown || undefined}
          title={
            isMember
              ? shown
                ? 'Hide in 3D view'
                : 'Show in 3D view'
              : shown
                ? 'Hide (not in this stage)'
                : 'Show transiently (not in this stage)'
          }
        >
          {shown ? (
            <Eye size={14} strokeWidth={1.75} />
          ) : (
            <EyeOff size={14} strokeWidth={1.75} />
          )}
        </button>
        <button
          type="button"
          className={`${styles.iconAction} ${styles.danger}`}
          onClick={() => registry?.remove(object.id)}
          aria-label="Remove object"
        >
          <Trash2 size={14} strokeWidth={1.75} />
        </button>
      </div>

      <div className={styles.controlRow}>
        <span className={styles.controlLabel}>Opacity</span>
        <Slider.Root
          className={styles.slider}
          value={[opacityPct]}
          min={0}
          max={100}
          step={1}
          onValueChange={([v]) => object.setOpacity((v ?? 0) / 100)}
          aria-label={`Opacity for ${fileName}`}
        >
          <Slider.Track className={styles.sliderTrack}>
            <Slider.Range className={styles.sliderRange} />
          </Slider.Track>
          <Slider.Thumb className={styles.sliderThumb} />
        </Slider.Root>
        <span className={styles.controlValue}>{opacityPct} %</span>
      </div>

      <div className={styles.controlRow}>
        <span className={styles.controlLabel}>Color</span>
        <ColorSwatch
          value={color}
          onChange={(hex) => object.setColor(hex)}
        />
        <span className={styles.spacer} />
        <MaterialMenu
          value={preset}
          onChange={(p) => object.setPreset(p)}
        />
      </div>

      {preset === 'custom' && (
        <div className={styles.controlRow}>
          <span className={styles.controlLabel}>Density</span>
          <Slider.Root
            className={styles.slider}
            value={[Math.round(object.density * 100)]}
            min={0}
            max={100}
            step={1}
            onValueChange={([v]) => object.setDensity((v ?? 0) / 100)}
            aria-label={`Density for ${fileName}`}
          >
            <Slider.Track className={styles.sliderTrack}>
              <Slider.Range className={styles.sliderRange} />
            </Slider.Track>
            <Slider.Thumb className={styles.sliderThumb} />
          </Slider.Root>
          <span className={styles.controlValue}>
            {Math.round(object.density * 100)} %
          </span>
        </div>
      )}

      {isPrimitive && <PrimitiveEditor primitive={object} />}

      {triangleCount > 0 && (
        <div className={styles.meta}>
          <span>{triangleCount.toLocaleString()} triangles</span>
        </div>
      )}
    </div>
  );
}
