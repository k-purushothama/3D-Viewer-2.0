import * as Popover from '@radix-ui/react-popover';
import { Shapes } from 'lucide-react';
import type { ReactNode } from 'react';
import { useViewer } from '@/app/ViewerProvider';
import { useUIStore, useCollectionsStore } from '@/store';
import {
  PRIMITIVE_LABELS,
  type PrimitiveKind,
} from '@/viewer';
import { IconButton } from '@/components/ui/IconButton';
import { PRIMITIVE_ICONS } from './primitiveIcons';
import styles from './ShapeLibraryPopover.module.css';

const KINDS: PrimitiveKind[] = [
  'sphere',
  'box',
  'cylinder',
  'cone',
  'torus',
  'capsule',
];

interface ShapeLibraryPopoverProps {
  trigger?: ReactNode;
}

export function ShapeLibraryPopover({ trigger }: ShapeLibraryPopoverProps) {
  const { primitives, manager, selection } = useViewer();
  const activeStage = useUIStore((s) => s.activeStage);
  const stageId = activeStage === 'preOp' ? 'preOp' : 'postOp';
  const ensureDefault = useCollectionsStore((s) => s.ensureDefault);

  const spawn = (kind: PrimitiveKind): void => {
    if (!primitives || !manager) return;
    const collection = ensureDefault(stageId);
    const primitive = primitives.create({
      stageId,
      collectionId: collection.id,
      kind,
    });
    selection?.select(primitive.id);
    manager.requestRender();
  };

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        {trigger ?? (
          <IconButton
            size="lg"
            label="Add a primitive shape"
            title="Add a primitive shape"
          >
            <Shapes size={18} strokeWidth={1.75} />
          </IconButton>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className={styles.popover}
          side="right"
          sideOffset={8}
          align="start"
        >
          <div className={styles.heading}>Shape library</div>
          <div className={styles.grid}>
            {KINDS.map((kind) => {
              const Icon = PRIMITIVE_ICONS[kind];
              return (
                <Popover.Close
                  key={kind}
                  className={styles.card}
                  onClick={() => spawn(kind)}
                  aria-label={`Add ${PRIMITIVE_LABELS[kind]}`}
                >
                  <Icon size={28} strokeWidth={1.5} />
                  <span>{PRIMITIVE_LABELS[kind]}</span>
                </Popover.Close>
              );
            })}
          </div>
          <p className={styles.hint}>
            Spawned at the active stage's centre with the next palette colour.
            Edit dimensions in the Objects tab after creation.
          </p>
          <Popover.Arrow className={styles.arrow} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
