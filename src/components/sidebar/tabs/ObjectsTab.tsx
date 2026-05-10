import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, FolderPlus, Plus, Upload } from 'lucide-react';
import { useViewer } from '@/app/ViewerProvider';
import { useUIStore, useCollectionsStore } from '@/store';
import type { SceneObject } from '@/viewer';
import { CollectionGroup } from './CollectionGroup';
import styles from './ObjectsTab.module.css';

const DEFAULT_COLLECTION_NAME = 'Default';

export function ObjectsTab() {
  const { registry, pickFiles, loadFiles } = useViewer();
  const activeStage = useUIStore((s) => s.activeStage);
  const stageId = activeStage;

  // Subscribe to raw collections; derive the per-stage list in useMemo so the
  // selector doesn't return a fresh array on every render (which would trip
  // React's getSnapshot cache and infinite-loop).
  const allCollections = useCollectionsStore((s) => s.collections);
  const collections = useMemo(
    () =>
      allCollections
        .filter((c) => c.stageId === stageId)
        .slice()
        .sort((a, b) => a.order - b.order),
    [allCollections, stageId],
  );
  const createCollection = useCollectionsStore((s) => s.create);
  const renameCollection = useCollectionsStore((s) => s.rename);
  const setCollectionVisible = useCollectionsStore((s) => s.setVisible);
  const removeCollection = useCollectionsStore((s) => s.remove);

  const objects = useObjectsInStage(stageId);

  const grouped = useMemo(() => {
    const known = new Set(collections.map((c) => c.id));
    const fallback = collections.find(
      (c) => c.name === DEFAULT_COLLECTION_NAME,
    );
    const map = new Map<string, SceneObject[]>();
    for (const obj of objects) {
      const cid = known.has(obj.collectionId)
        ? obj.collectionId
        : fallback?.id ?? obj.collectionId;
      const list = map.get(cid) ?? [];
      list.push(obj);
      map.set(cid, list);
    }
    return map;
  }, [objects, collections]);

  const totalCount = objects.length;

  const toggleCollectionVisibility = (collectionId: string) => {
    const col = collections.find((c) => c.id === collectionId);
    if (!col) return;
    const next = !col.visible;
    setCollectionVisible(collectionId, next);
    const members = grouped.get(collectionId) ?? [];
    for (const obj of members) obj.setVisible(next);
  };

  const onDeleteCollection = (collectionId: string) => {
    const members = grouped.get(collectionId) ?? [];
    if (members.length > 0) {
      const default_ = collections.find(
        (c) => c.name === DEFAULT_COLLECTION_NAME,
      );
      if (default_) {
        for (const obj of members) obj.setCollection(default_.id);
      }
    }
    removeCollection(collectionId);
  };

  return (
    <div className={styles.root}>
      <div className={styles.parentHeader}>
        <ChevronDown size={12} strokeWidth={2} />
        <span className={styles.parentLabel}>3D Objects</span>
        <span className={styles.parentCount}>{totalCount}</span>
        <span className={styles.spacer} />
        <button
          type="button"
          className={styles.parentAction}
          onClick={() => createCollection(stageId)}
          title="New collection"
          aria-label="Create new collection"
        >
          <FolderPlus size={13} strokeWidth={1.75} />
        </button>
        <button
          type="button"
          className={styles.parentAction}
          onClick={pickFiles}
          title="Import files"
          aria-label="Import files"
        >
          <Plus size={13} strokeWidth={2} />
        </button>
      </div>

      <div className={styles.collections}>
        {collections.map((col) => (
          <CollectionGroup
            key={col.id}
            collection={col}
            objects={grouped.get(col.id) ?? []}
            onRename={(next) => renameCollection(col.id, next)}
            onToggleVisibility={() => toggleCollectionVisibility(col.id)}
            onRemove={() => onDeleteCollection(col.id)}
            canDelete={col.name !== DEFAULT_COLLECTION_NAME}
          />
        ))}
      </div>

      <button
        type="button"
        className={styles.newCollectionBtn}
        onClick={() => createCollection(stageId)}
      >
        <Plus size={14} strokeWidth={2} />
        <span>New Collection</span>
      </button>

      <DropZone onFiles={loadFiles} canAccept={!!registry} />
    </div>
  );
}

/**
 * Live list of objects that are CURRENT MEMBERS of a stage. Switching stages
 * re-runs membership lookup; mutations to either the registry or the stage's
 * member list re-sync.
 */
function useObjectsInStage(stageId: string): SceneObject[] {
  const { registry, manager } = useViewer();
  const [list, setList] = useState<SceneObject[]>(() =>
    registry ? registry.listMembersOfStage(stageId) : [],
  );
  useEffect(() => {
    if (!registry || !manager) {
      setList([]);
      return;
    }
    const sync = () => setList(registry.listMembersOfStage(stageId));
    sync();
    const offs = [
      registry.bus.on('added', sync),
      registry.bus.on('removed', sync),
      registry.bus.on('cleared', sync),
      manager.bus.on('stageMembersChanged', (e) => {
        if (e.stageId === stageId) sync();
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [registry, manager, stageId]);
  return list;
}

interface DropZoneProps {
  onFiles: (files: FileList) => void;
  canAccept: boolean;
}

function DropZone({ onFiles, canAccept }: DropZoneProps) {
  const [active, setActive] = useState(false);
  return (
    <div
      className={styles.dropZone}
      data-active={active || undefined}
      onDragOver={(e) => {
        if (!canAccept) return;
        if (!Array.from(e.dataTransfer.types).includes('Files')) return;
        e.preventDefault();
        setActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setActive(false);
      }}
      onDrop={(e) => {
        if (!canAccept) return;
        e.preventDefault();
        setActive(false);
        const files = e.dataTransfer.files;
        if (files && files.length > 0) onFiles(files);
      }}
    >
      <Upload size={20} strokeWidth={1.5} className={styles.dropIcon} />
      <p className={styles.dropTitle}>Drop STL, OBJ, or 3MF</p>
      <p className={styles.dropHint}>or use the toolbar to import</p>
    </div>
  );
}
