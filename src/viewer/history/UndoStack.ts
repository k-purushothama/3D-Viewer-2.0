import { EventBus } from '../core/EventBus';

export interface Command {
  do(): void;
  undo(): void;
  /** Human-readable label for tooling/debug. */
  label: string;
}

export interface UndoStackEvents {
  changed: { canUndo: boolean; canRedo: boolean };
  [key: string]: unknown;
}

/**
 * Linear undo/redo stack. push() executes do() then records on the stack;
 * subsequent push clears redo. Single stack across all tools per the brief —
 * Cmd+Z reverses the last action regardless of context.
 */
export class UndoStack {
  readonly bus = new EventBus<UndoStackEvents>();
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];

  push(cmd: Command): void {
    cmd.do();
    this.undoStack.push(cmd);
    this.redoStack.length = 0;
    this.emitChanged();
  }

  /** Push a command that is already applied — only record, don't re-do(). */
  recordApplied(cmd: Command): void {
    this.undoStack.push(cmd);
    this.redoStack.length = 0;
    this.emitChanged();
  }

  undo(): boolean {
    const cmd = this.undoStack.pop();
    if (!cmd) return false;
    cmd.undo();
    this.redoStack.push(cmd);
    this.emitChanged();
    return true;
  }

  redo(): boolean {
    const cmd = this.redoStack.pop();
    if (!cmd) return false;
    cmd.do();
    this.undoStack.push(cmd);
    this.emitChanged();
    return true;
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.emitChanged();
  }

  private emitChanged(): void {
    this.bus.emit('changed', {
      canUndo: this.canUndo(),
      canRedo: this.canRedo(),
    });
  }

  dispose(): void {
    this.clear();
    this.bus.clear();
  }
}
