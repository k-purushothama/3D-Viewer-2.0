import { useEffect, useState } from 'react';
import { Move3d, RotateCw, Scaling, X } from 'lucide-react';
import * as THREE from 'three';
import { useViewer } from '@/app/ViewerProvider';
import type { TransformMode, TransformToolEvents } from '@/viewer';
import styles from './TransformReadoutPanel.module.css';

type Tuple3 = [number, number, number];

interface ReadoutValues {
  mode: TransformMode;
  position: Tuple3;
  rotationDeg: Tuple3;
  scale: Tuple3;
}

const ZERO: Tuple3 = [0, 0, 0];
const ONE: Tuple3 = [1, 1, 1];
const AXIS_LABELS: Tuple3 = ['X', 'Y', 'Z'] as unknown as Tuple3;

function readMeshPose(mesh: THREE.Object3D): {
  position: Tuple3;
  rotationDeg: Tuple3;
  scale: Tuple3;
} {
  const e = new THREE.Euler().setFromQuaternion(mesh.quaternion);
  return {
    position: [mesh.position.x, mesh.position.y, mesh.position.z],
    rotationDeg: [
      THREE.MathUtils.radToDeg(e.x),
      THREE.MathUtils.radToDeg(e.y),
      THREE.MathUtils.radToDeg(e.z),
    ],
    scale: [mesh.scale.x, mesh.scale.y, mesh.scale.z],
  };
}

/**
 * Floating readout panel that surfaces the live position / rotation / scale
 * of the selected object while the Transform tool is active. Each axis cell
 * is editable — committing writes the new value onto the mesh and into the
 * active stage's member transform.
 *
 * Visible only when:
 *   - Transform tool is the active tool, AND
 *   - An object is attached (something is selected).
 */
export function TransformReadoutPanel() {
  const { tools, manager, activeToolId } = useViewer();
  const tool = tools?.transform ?? null;
  const [attachedId, setAttachedId] = useState<string | null>(null);
  const [pose, setPose] = useState<ReadoutValues>({
    mode: 'translate',
    position: ZERO,
    rotationDeg: ZERO,
    scale: ONE,
  });
  const [editing, setEditing] = useState<{ field: keyof ReadoutValues; axis: 0 | 1 | 2 } | null>(null);
  const [editingValue, setEditingValue] = useState('');

  // Subscribe to attached / mode changes.
  useEffect(() => {
    if (!tool) return;
    setAttachedId(null);
    const offAttached = tool.onAttachedChange((id) => setAttachedId(id));
    const offMode = tool.onModeChange((mode) =>
      setPose((p) => ({ ...p, mode })),
    );
    return () => {
      offAttached();
      offMode();
    };
  }, [tool]);

  // Refresh on every readout pulse + on drag-end (when readout is null but
  // the mesh has its final pose).
  useEffect(() => {
    if (!tool || !manager) return;
    const sync = () => {
      const id = attachedId;
      if (!id) return;
      const obj = manager.sceneObjects.get(id);
      if (!obj) return;
      setPose((p) => ({ ...p, ...readMeshPose(obj.mesh) }));
    };
    sync();
    const offReadout = tool.onReadout(() => sync());
    // Also refresh when stages change (different stage → different transform).
    const offStage = manager.bus.on('stageChange', sync);
    const offMembers = manager.bus.on('stageMembersChanged', sync);
    return () => {
      offReadout();
      offStage();
      offMembers();
    };
  }, [tool, manager, attachedId]);

  if (activeToolId !== 'transform' || !attachedId || !tool) return null;

  const startEdit = (field: keyof ReadoutValues, axis: 0 | 1 | 2) => {
    const tuple = pose[field] as Tuple3;
    setEditing({ field, axis });
    setEditingValue(formatValue(tuple[axis], field));
  };

  const commitEdit = () => {
    if (!editing || !manager || !attachedId) return;
    const obj = manager.sceneObjects.get(attachedId);
    if (!obj) {
      setEditing(null);
      return;
    }
    const numeric = parseFloat(editingValue);
    if (!Number.isFinite(numeric)) {
      setEditing(null);
      return;
    }
    if (editing.field === 'position') {
      const v = obj.mesh.position;
      if (editing.axis === 0) v.x = numeric;
      else if (editing.axis === 1) v.y = numeric;
      else v.z = numeric;
    } else if (editing.field === 'rotationDeg') {
      const e = new THREE.Euler().setFromQuaternion(obj.mesh.quaternion);
      const rad = THREE.MathUtils.degToRad(numeric);
      if (editing.axis === 0) e.x = rad;
      else if (editing.axis === 1) e.y = rad;
      else e.z = rad;
      obj.mesh.quaternion.setFromEuler(e);
    } else if (editing.field === 'scale') {
      const v = obj.mesh.scale;
      const safe = Math.max(0.001, numeric);
      if (editing.axis === 0) v.x = safe;
      else if (editing.axis === 1) v.y = safe;
      else v.z = safe;
    }
    obj.mesh.matrixAutoUpdate = false;
    obj.mesh.updateMatrix();
    obj.mesh.updateMatrixWorld(true);
    // Persist into active stage's member.
    const stageId = manager.stages.getActiveId();
    if (stageId) manager.stages.captureTransform(stageId, attachedId, obj.mesh);
    manager.requestRender();
    setPose((p) => ({ ...p, ...readMeshPose(obj.mesh) }));
    setEditing(null);
  };

  const cancelEdit = () => setEditing(null);

  const onModeChange = (m: TransformMode) => tool.setMode(m);
  const onClose = () => {
    // Closing the panel = leaving Transform mode (selection preserved).
    manager?.tools.setActive(null);
  };

  return (
    <div className={styles.panel} role="region" aria-label="Transform readout">
      <header className={styles.header}>
        <span className={styles.title}>Transform</span>
        <div className={styles.modeGroup} role="radiogroup" aria-label="Transform mode">
          <ModeBtn
            mode="translate"
            active={pose.mode === 'translate'}
            onClick={() => onModeChange('translate')}
            icon={<Move3d size={12} strokeWidth={2} />}
            label="T"
          />
          <ModeBtn
            mode="rotate"
            active={pose.mode === 'rotate'}
            onClick={() => onModeChange('rotate')}
            icon={<RotateCw size={12} strokeWidth={2} />}
            label="R"
          />
          <ModeBtn
            mode="scale"
            active={pose.mode === 'scale'}
            onClick={() => onModeChange('scale')}
            icon={<Scaling size={12} strokeWidth={2} />}
            label="S"
          />
        </div>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={onClose}
          aria-label="Close transform panel"
        >
          <X size={13} />
        </button>
      </header>

      <div className={styles.body}>
        <Row
          label="Position"
          unit="mm"
          tuple={pose.position}
          editable
          editing={editing?.field === 'position' ? editing.axis : null}
          editingValue={editingValue}
          onStartEdit={(axis) => startEdit('position', axis)}
          onChange={setEditingValue}
          onCommit={commitEdit}
          onCancel={cancelEdit}
        />
        <Row
          label="Rotation"
          unit="°"
          tuple={pose.rotationDeg}
          editable
          editing={editing?.field === 'rotationDeg' ? editing.axis : null}
          editingValue={editingValue}
          onStartEdit={(axis) => startEdit('rotationDeg', axis)}
          onChange={setEditingValue}
          onCommit={commitEdit}
          onCancel={cancelEdit}
        />
        <Row
          label="Scale"
          unit="×"
          tuple={pose.scale}
          editable
          editing={editing?.field === 'scale' ? editing.axis : null}
          editingValue={editingValue}
          onStartEdit={(axis) => startEdit('scale', axis)}
          onChange={setEditingValue}
          onCommit={commitEdit}
          onCancel={cancelEdit}
        />
      </div>
    </div>
  );
}

function formatValue(v: number, field: keyof ReadoutValues): string {
  if (field === 'rotationDeg') return v.toFixed(1);
  if (field === 'scale') return v.toFixed(3);
  return v.toFixed(2);
}

function ModeBtn({
  active,
  onClick,
  icon,
  label,
}: {
  mode: TransformMode;
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      className={styles.modeBtn}
      data-active={active || undefined}
      onClick={onClick}
      title={label}
      aria-pressed={active}
    >
      {icon}
    </button>
  );
}

function Row({
  label,
  unit,
  tuple,
  editable,
  editing,
  editingValue,
  onStartEdit,
  onChange,
  onCommit,
  onCancel,
}: {
  label: string;
  unit: string;
  tuple: Tuple3;
  editable: boolean;
  editing: 0 | 1 | 2 | null;
  editingValue: string;
  onStartEdit: (axis: 0 | 1 | 2) => void;
  onChange: (v: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  return (
    <div className={styles.row}>
      <span className={styles.rowLabel}>{label}</span>
      <div className={styles.cells}>
        {[0, 1, 2].map((axis) => {
          const v = tuple[axis as 0 | 1 | 2];
          const isEditing = editing === axis;
          return (
            <div key={axis} className={styles.cell}>
              <span className={styles.axisLabel}>
                {AXIS_LABELS[axis as 0 | 1 | 2]}
              </span>
              {isEditing ? (
                <input
                  className={styles.input}
                  value={editingValue}
                  autoFocus
                  inputMode="decimal"
                  onChange={(e) => onChange(e.target.value)}
                  onBlur={onCommit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onCommit();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      onCancel();
                    }
                  }}
                />
              ) : (
                <button
                  type="button"
                  className={styles.value}
                  onClick={() => editable && onStartEdit(axis as 0 | 1 | 2)}
                  title="Click to edit"
                >
                  {formatValueByLabel(v, label)}
                </button>
              )}
            </div>
          );
        })}
        <span className={styles.unit}>{unit}</span>
      </div>
    </div>
  );
}

function formatValueByLabel(v: number, label: string): string {
  if (label === 'Rotation') return v.toFixed(1);
  if (label === 'Scale') return v.toFixed(3);
  return v.toFixed(2);
}
