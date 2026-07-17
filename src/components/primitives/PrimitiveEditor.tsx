import { useState } from 'react';
import * as Slider from '@radix-ui/react-slider';
import { useViewer } from '@/app/ViewerProvider';
import {
  PRIMITIVE_DEFAULTS,
  type PrimitiveSceneObject,
  type PrimitiveParams,
  useSceneObject,
} from '@/viewer';
import styles from './PrimitiveEditor.module.css';

interface PrimitiveEditorProps {
  primitive: PrimitiveSceneObject;
}

export function PrimitiveEditor({ primitive }: PrimitiveEditorProps) {
  const { registry } = useViewer();
  // Subscribe to per-id changes so the sliders track external edits (undo).
  useSceneObject(registry!, primitive.id);

  const update = (next: Partial<PrimitiveParams>): void => {
    primitive.regenerate(next);
  };

  const reset = (): void => {
    const defaults = PRIMITIVE_DEFAULTS[primitive.params.kind];
    primitive.regenerate(defaults);
  };

  return (
    <div className={styles.root}>
      <div className={styles.heading}>
        <span>Parameters</span>
        <button type="button" className={styles.resetBtn} onClick={reset}>
          Reset
        </button>
      </div>
      {renderControls(primitive.params, update)}
    </div>
  );
}

function renderControls(
  params: PrimitiveParams,
  update: (next: Partial<PrimitiveParams>) => void,
): JSX.Element {
  switch (params.kind) {
    case 'sphere':
      return (
        <>
          <Field
            label="Radius"
            value={params.radius}
            min={1}
            max={200}
            step={0.5}
            unit="mm"
            onChange={(v) => update({ kind: 'sphere', radius: v })}
          />
          <Field
            label="Segments W"
            value={params.widthSegments}
            min={6}
            max={64}
            step={1}
            integer
            onChange={(v) =>
              update({ kind: 'sphere', widthSegments: v })
            }
          />
          <Field
            label="Segments H"
            value={params.heightSegments}
            min={4}
            max={32}
            step={1}
            integer
            onChange={(v) =>
              update({ kind: 'sphere', heightSegments: v })
            }
          />
        </>
      );
    case 'box':
      return (
        <>
          <Field
            label="Width"
            value={params.width}
            min={1}
            max={500}
            step={0.5}
            unit="mm"
            onChange={(v) => update({ kind: 'box', width: v })}
          />
          <Field
            label="Height"
            value={params.height}
            min={1}
            max={500}
            step={0.5}
            unit="mm"
            onChange={(v) => update({ kind: 'box', height: v })}
          />
          <Field
            label="Depth"
            value={params.depth}
            min={1}
            max={500}
            step={0.5}
            unit="mm"
            onChange={(v) => update({ kind: 'box', depth: v })}
          />
        </>
      );
    case 'cylinder':
      return (
        <>
          <Field
            label="Radius top"
            value={params.radiusTop}
            min={0}
            max={200}
            step={0.5}
            unit="mm"
            onChange={(v) => update({ kind: 'cylinder', radiusTop: v })}
          />
          <Field
            label="Radius btm"
            value={params.radiusBottom}
            min={0}
            max={200}
            step={0.5}
            unit="mm"
            onChange={(v) =>
              update({ kind: 'cylinder', radiusBottom: v })
            }
          />
          <Field
            label="Height"
            value={params.height}
            min={1}
            max={500}
            step={0.5}
            unit="mm"
            onChange={(v) => update({ kind: 'cylinder', height: v })}
          />
          <Field
            label="Segments"
            value={params.radialSegments}
            min={3}
            max={64}
            step={1}
            integer
            onChange={(v) =>
              update({ kind: 'cylinder', radialSegments: v })
            }
          />
        </>
      );
    case 'cone':
      return (
        <>
          <Field
            label="Radius"
            value={params.radius}
            min={1}
            max={200}
            step={0.5}
            unit="mm"
            onChange={(v) => update({ kind: 'cone', radius: v })}
          />
          <Field
            label="Height"
            value={params.height}
            min={1}
            max={500}
            step={0.5}
            unit="mm"
            onChange={(v) => update({ kind: 'cone', height: v })}
          />
          <Field
            label="Segments"
            value={params.radialSegments}
            min={3}
            max={64}
            step={1}
            integer
            onChange={(v) =>
              update({ kind: 'cone', radialSegments: v })
            }
          />
        </>
      );
    case 'torus':
      return (
        <>
          <Field
            label="Radius"
            value={params.radius}
            min={1}
            max={200}
            step={0.5}
            unit="mm"
            onChange={(v) => update({ kind: 'torus', radius: v })}
          />
          <Field
            label="Tube"
            value={params.tube}
            min={1}
            max={params.radius}
            step={0.5}
            unit="mm"
            onChange={(v) => update({ kind: 'torus', tube: v })}
          />
          <Field
            label="Segments R"
            value={params.radialSegments}
            min={3}
            max={32}
            step={1}
            integer
            onChange={(v) =>
              update({ kind: 'torus', radialSegments: v })
            }
          />
          <Field
            label="Segments T"
            value={params.tubularSegments}
            min={6}
            max={64}
            step={1}
            integer
            onChange={(v) =>
              update({ kind: 'torus', tubularSegments: v })
            }
          />
        </>
      );
    case 'capsule':
      return (
        <>
          <Field
            label="Radius"
            value={params.radius}
            min={1}
            max={200}
            step={0.5}
            unit="mm"
            onChange={(v) => update({ kind: 'capsule', radius: v })}
          />
          <Field
            label="Length"
            value={params.length}
            min={1}
            max={500}
            step={0.5}
            unit="mm"
            onChange={(v) => update({ kind: 'capsule', length: v })}
          />
          <Field
            label="Caps"
            value={params.capSegments}
            min={4}
            max={32}
            step={1}
            integer
            onChange={(v) =>
              update({ kind: 'capsule', capSegments: v })
            }
          />
          <Field
            label="Segments"
            value={params.radialSegments}
            min={6}
            max={64}
            step={1}
            integer
            onChange={(v) =>
              update({ kind: 'capsule', radialSegments: v })
            }
          />
        </>
      );
  }
}

interface FieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  integer?: boolean;
  onChange: (v: number) => void;
}

function Field({
  label,
  value,
  min,
  max,
  step,
  unit,
  integer,
  onChange,
}: FieldProps) {
  // The number input holds a free-text draft while the user is typing so they
  // can clear it / type partial values without it snapping back. `null` means
  // "not editing" — show the live value formatted. The committed value is
  // clamped downstream (clampPrimitiveParams), so the field stays in range.
  const [draft, setDraft] = useState<string | null>(null);
  const display = integer ? Math.round(value).toString() : value.toFixed(1);

  const commit = (raw: string): void => {
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed)) onChange(parsed);
    setDraft(null);
  };

  return (
    <div className={styles.field}>
      <span className={styles.label}>{label}</span>
      <Slider.Root
        className={styles.slider}
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={([v]) => onChange(v ?? value)}
        aria-label={label}
      >
        <Slider.Track className={styles.sliderTrack}>
          <Slider.Range className={styles.sliderRange} />
        </Slider.Track>
        <Slider.Thumb className={styles.sliderThumb} />
      </Slider.Root>
      <div className={styles.valueGroup}>
        <input
          className={styles.valueInput}
          type="number"
          inputMode="decimal"
          value={draft ?? display}
          min={min}
          max={max}
          step={step}
          onChange={(e) => setDraft(e.currentTarget.value)}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => commit(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commit(e.currentTarget.value);
              e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              setDraft(null);
              e.currentTarget.blur();
            }
          }}
          aria-label={`${label} value`}
        />
        {unit ? <span className={styles.unit}>{unit}</span> : null}
      </div>
    </div>
  );
}
