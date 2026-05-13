import { useEffect, useReducer, useRef } from 'react';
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

  const { fileName, visible, opacity, color, preset, triangleCount, source } =
    object;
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

  // Eye-toggle semantics depend on whether this object is a member of the
  // active stage:
  //   - Member: toggle the global `obj.visible` (historical sidebar hide).
  //   - Non-member: toggle the per-stage transient "peek" so we can hide/show
  //     for ad-hoc planning without modifying the saved stage config.
  const activeStage = manager?.stages.getActive() ?? null;
  const isMember = activeStage?.hasMember(object.id) ?? true;
  const peeked =
    activeStage && !isMember
      ? manager!.stages.isNonMemberPeeked(activeStage.id, object.id)
      : false;
  const shown = isMember ? visible : peeked;
  const onToggleVisibility = () => {
    if (isMember) {
      object.setVisible(!visible);
    } else if (activeStage && manager) {
      manager.stages.setNonMemberPeek(activeStage.id, object.id, !peeked);
      manager.requestRender();
    }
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
  const selectedId = useSelectionStore((s) => s.selectedObjectId);
  const isSelected = selectedId === object.id;

  // When a row becomes selected from the 3D viewport side, scroll it into
  // view so the user doesn't have to hunt for it in a long list.
  const rowRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (isSelected && rowRef.current) {
      rowRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [isSelected]);

  const onTitleClick = () => {
    selection?.select(isSelected ? null : object.id);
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
