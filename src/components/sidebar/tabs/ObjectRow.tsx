import * as Slider from '@radix-ui/react-slider';
import { Copy, Eye, EyeOff, Trash2 } from 'lucide-react';
import { useViewer } from '@/app/ViewerProvider';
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
  const { registry, selection } = useViewer();
  useSceneObject(registry!, object.id);

  const { fileName, visible, opacity, color, preset, triangleCount, source } =
    object;
  const opacityPct = Math.round(opacity * 100);

  const isPrimitive = object instanceof PrimitiveSceneObject;
  const badge = isPrimitive
    ? primitiveBadge(object.params.kind)
    : source === 'derived'
      ? 'CSG'
      : object.ext.toUpperCase();

  const isSelected = selection?.getId() === object.id;

  return (
    <div className={styles.item} data-selected={isSelected || undefined}>
      <div className={styles.itemTop}>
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
          onClick={() => object.setVisible(!visible)}
          aria-label={visible ? 'Hide object' : 'Show object'}
          aria-pressed={!visible}
          data-active={!visible || undefined}
        >
          {visible ? (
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
