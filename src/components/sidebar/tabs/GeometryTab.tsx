import { useState } from 'react';
import {
  Axis3d,
  ChevronDown,
  ChevronRight,
  FlipHorizontal2,
  Layers,
  Move3d,
  Plus,
  Scissors,
  Square,
} from 'lucide-react';
import * as THREE from 'three';
import { useViewer } from '@/app/ViewerProvider';
import { useUIStore, toast } from '@/store';
import { usePlanes, useSections } from '@/viewer';
import type { PlaneTemplate } from '@/viewer';
import { planeFromTemplate } from '@/viewer/geometry/PlaneFactory';
import { PlaneRow } from './PlaneRow';
import { SectionRow } from './SectionRow';
import styles from './GeometryTab.module.css';

export function GeometryTab() {
  const { planes, sections, manager, setActiveTool, activeToolId } =
    useViewer();
  const activeStage = useUIStore((s) => s.activeStage);
  const stageId = activeStage;
  const { items: planeItems, selectedId: selectedPlaneId } = usePlanes(
    planes,
    stageId,
  );
  const sectionItems = useSections(sections, stageId);

  const [planesOpen, setPlanesOpen] = useState(true);
  const [sectionsOpen, setSectionsOpen] = useState(true);
  const [toolsOpen, setToolsOpen] = useState(true);

  const noEngine = !manager;

  return (
    <div className={styles.root}>
      {/* ---------- Tools shortcuts ---------- */}
      <section className={styles.group}>
        <header className={styles.header}>
          <button
            type="button"
            className={styles.chev}
            onClick={() => setToolsOpen((v) => !v)}
            aria-expanded={toolsOpen}
          >
            {toolsOpen ? (
              <ChevronDown size={14} strokeWidth={2} />
            ) : (
              <ChevronRight size={14} strokeWidth={2} />
            )}
          </button>
          <span className={styles.title}>Tools</span>
        </header>
        {toolsOpen && (
          <div className={styles.toolsRow}>
            <ToolBtn
              label="Transform"
              Icon={Move3d}
              active={activeToolId === 'transform'}
              onClick={() => setActiveTool('transform')}
            />
            <ToolBtn
              label="Plane"
              Icon={Square}
              active={activeToolId === 'plane'}
              onClick={() => setActiveTool('plane')}
            />
            <ToolBtn
              label="Mirror"
              Icon={FlipHorizontal2}
              active={activeToolId === 'mirror'}
              onClick={() => setActiveTool('mirror')}
            />
            <ToolBtn
              label="Section"
              Icon={Layers}
              active={activeToolId === 'section'}
              onClick={() => setActiveTool('section')}
            />
            <ToolBtn
              label="Cut"
              Icon={Scissors}
              active={activeToolId === 'cut'}
              onClick={() => setActiveTool('cut')}
            />
          </div>
        )}
      </section>

      {/* ---------- Planes ---------- */}
      <section className={styles.group}>
        <header className={styles.header}>
          <button
            type="button"
            className={styles.chev}
            onClick={() => setPlanesOpen((v) => !v)}
            aria-expanded={planesOpen}
          >
            {planesOpen ? (
              <ChevronDown size={14} strokeWidth={2} />
            ) : (
              <ChevronRight size={14} strokeWidth={2} />
            )}
          </button>
          <Square size={13} strokeWidth={1.75} className={styles.kindIcon} />
          <span className={styles.title}>Planes</span>
          <span className={styles.count}>{planeItems.length}</span>
          <TemplateMenu
            disabled={noEngine}
            onPick={(t) => {
              // Add the template plane directly via PlaneFactory so this
              // works without the Plane tool being activated first — the
              // tool's applyTemplate() path relied on a ctx that's only set
              // after activate().
              if (!manager || !planes) return;
              const resolution = new THREE.Vector2();
              manager.renderer.getSize(resolution);
              const plane = planeFromTemplate(
                {
                  stageId,
                  stages: manager.stages,
                  resolution,
                  disposal: manager.registry,
                },
                t,
              );
              planes.add(plane);
              planes.select(plane.id);
              toast.success(`Added ${plane.label}`);
            }}
          />
        </header>
        {planesOpen && (
          <div className={styles.body}>
            {planeItems.length === 0 ? (
              <div className={styles.empty}>
                Use the Plane tool to define a reference plane, or pick a
                template.
              </div>
            ) : (
              planeItems.map((p) => (
                <PlaneRow
                  key={p.id}
                  plane={p}
                  selected={selectedPlaneId === p.id}
                />
              ))
            )}
          </div>
        )}
      </section>

      {/* ---------- Sections ---------- */}
      <section className={styles.group}>
        <header className={styles.header}>
          <button
            type="button"
            className={styles.chev}
            onClick={() => setSectionsOpen((v) => !v)}
            aria-expanded={sectionsOpen}
          >
            {sectionsOpen ? (
              <ChevronDown size={14} strokeWidth={2} />
            ) : (
              <ChevronRight size={14} strokeWidth={2} />
            )}
          </button>
          <Layers size={13} strokeWidth={1.75} className={styles.kindIcon} />
          <span className={styles.title}>Sections</span>
          <span className={styles.count}>{sectionItems.length}</span>
        </header>
        {sectionsOpen && (
          <div className={styles.body}>
            {sectionItems.length === 0 ? (
              <div className={styles.empty}>
                Activate the Section tool to clip the scene with a plane.
              </div>
            ) : (
              sectionItems.map((s) => <SectionRow key={s.id} section={s} />)
            )}
          </div>
        )}
      </section>
    </div>
  );
}

interface ToolBtnProps {
  label: string;
  Icon: typeof Square;
  active: boolean;
  onClick: () => void;
}

function ToolBtn({ label, Icon, active, onClick }: ToolBtnProps) {
  return (
    <button
      type="button"
      className={styles.toolBtn}
      data-active={active || undefined}
      onClick={onClick}
    >
      <Icon size={14} strokeWidth={1.75} />
      <span>{label}</span>
    </button>
  );
}

interface TemplateMenuProps {
  disabled: boolean;
  onPick: (template: PlaneTemplate) => void;
}

function TemplateMenu({ disabled, onPick }: TemplateMenuProps) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.templateWrap}>
      <button
        type="button"
        className={styles.templateBtn}
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
        aria-label="Add plane from template"
        title="Add from template"
      >
        <Plus size={13} strokeWidth={2} />
      </button>
      {open && (
        <div className={styles.templateMenu}>
          {(
            [
              { id: 'axial', label: 'Axial plane' },
              { id: 'coronal', label: 'Coronal plane' },
              { id: 'sagittal', label: 'Sagittal plane' },
            ] as Array<{ id: PlaneTemplate; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              className={styles.templateItem}
              onClick={() => {
                onPick(t.id);
                setOpen(false);
              }}
            >
              <Axis3d size={13} strokeWidth={1.75} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
