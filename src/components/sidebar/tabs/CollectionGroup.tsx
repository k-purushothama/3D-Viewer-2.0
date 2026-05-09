import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  MoreVertical,
  Pencil,
  Trash2,
} from 'lucide-react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import type { Collection } from '@/store';
import type { SceneObject } from '@/viewer';
import { ObjectRow } from './ObjectRow';
import { InlineRename } from './InlineRename';
import styles from './CollectionGroup.module.css';

interface CollectionGroupProps {
  collection: Collection;
  objects: SceneObject[];
  onRename: (name: string) => void;
  onToggleVisibility: () => void;
  onRemove?: () => void;
  /** Default collection cannot be deleted. */
  canDelete: boolean;
}

export function CollectionGroup({
  collection,
  objects,
  onRename,
  onToggleVisibility,
  onRemove,
  canDelete,
}: CollectionGroupProps) {
  const [open, setOpen] = useState(true);
  const [renaming, setRenaming] = useState(false);

  const allHidden =
    objects.length > 0 && objects.every((o) => !o.visible);
  const groupHidden = !collection.visible || allHidden;

  return (
    <section className={styles.group} data-hidden={groupHidden || undefined}>
      <header className={styles.header}>
        <button
          type="button"
          className={styles.chev}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? 'Collapse collection' : 'Expand collection'}
        >
          {open ? (
            <ChevronDown size={14} strokeWidth={2} />
          ) : (
            <ChevronRight size={14} strokeWidth={2} />
          )}
        </button>

        {renaming ? (
          <InlineRename
            value={collection.name}
            onCommit={(next) => {
              onRename(next);
              setRenaming(false);
            }}
            onCancel={() => setRenaming(false)}
            className={styles.renameInput}
          />
        ) : (
          <button
            type="button"
            className={styles.title}
            onDoubleClick={() => setRenaming(true)}
            title="Double-click to rename"
          >
            {collection.name}
          </button>
        )}

        <span className={styles.count}>{objects.length}</span>

        <button
          type="button"
          className={styles.iconBtn}
          onClick={onToggleVisibility}
          aria-label={
            collection.visible ? 'Hide collection' : 'Show collection'
          }
          aria-pressed={!collection.visible}
        >
          {collection.visible ? (
            <Eye size={13} strokeWidth={1.75} />
          ) : (
            <EyeOff size={13} strokeWidth={1.75} />
          )}
        </button>

        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              className={styles.iconBtn}
              aria-label="Collection options"
            >
              <MoreVertical size={13} strokeWidth={1.75} />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={4}
              className={styles.menu}
            >
              <DropdownMenu.Item
                className={styles.menuItem}
                onSelect={() => setRenaming(true)}
              >
                <Pencil size={13} strokeWidth={1.75} />
                <span>Rename</span>
              </DropdownMenu.Item>
              {canDelete && onRemove && (
                <DropdownMenu.Item
                  className={`${styles.menuItem} ${styles.menuDanger}`}
                  onSelect={onRemove}
                >
                  <Trash2 size={13} strokeWidth={1.75} />
                  <span>Delete collection</span>
                </DropdownMenu.Item>
              )}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </header>

      {open && (
        <div className={styles.body}>
          {objects.length === 0 ? (
            <div className={styles.empty}>Empty</div>
          ) : (
            objects.map((obj) => <ObjectRow key={obj.id} object={obj} />)
          )}
        </div>
      )}
    </section>
  );
}
