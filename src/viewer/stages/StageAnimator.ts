import * as THREE from 'three';
import type { StageRegistry } from './StageRegistry';
import type { Stage } from './Stage';
import type { SceneObjectRegistry } from '../scene/SceneObjectRegistry';
import { easeInOutCubic, lerpVec3, slerpQuat } from './stageMath';

export type AnimationState = 'idle' | 'playing' | 'paused' | 'dwelling';

export interface AnimationProgress {
  state: AnimationState;
  /** Stage we're animating from (drives the starting pose). */
  fromStageId: string | null;
  /** Stage we're animating toward. Once we land, this becomes active. */
  toStageId: string | null;
  /** 0..1 eased progress, useful for a progress bar. */
  t: number;
  /** Current speed multiplier. 1 = nominal, 0.25 = slow, 4 = fast. */
  speed: number;
  /** True when looping through all stages continuously. */
  loop: boolean;
  /** Dwell duration between transitions (ms). */
  dwellMs: number;
}

export interface StageAnimatorOptions {
  /** Nominal duration at speed=1, ms. */
  baseDurationMs?: number;
  /** Default dwell time between transitions in loop mode (ms). */
  dwellMs?: number;
  /** Called when state/speed changes — lets a host mirror progress. Optional;
   *  the React layer also samples {@link getProgress} each frame. */
  onProgress?: (p: AnimationProgress) => void;
  /** Called when an animation finishes naturally and lands on `to`. */
  onLanded?: (toStageId: string) => void;
}

interface StartPose {
  position: [number, number, number];
  quaternion: [number, number, number, number];
  scale: [number, number, number];
  visible: boolean;
}

const _vec = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();

/**
 * Smoothly morphs every shared mesh from one stage's pose into another, with
 * optional continuous looping through every stage with a configurable dwell.
 *
 * Timing is driven by the SceneManager render loop: each frame the manager
 * calls {@link update} with the frame timestamp BEFORE it renders, so the
 * interpolated pose and the rendered frame are always in phase — no separate
 * animator RAF, no phase jitter. The dwell between loop transitions is a
 * timestamp check inside {@link update} (no setTimeout), so it can never drift
 * out of sync with the render clock either.
 *
 * State machine:
 *   idle → playing → (loop?) dwelling → playing → … → idle
 *   playing/dwelling → paused → playing/dwelling
 */
export class StageAnimator {
  private state: AnimationState = 'idle';
  private fromStageId: string | null = null;
  private toStageId: string | null = null;
  private speed = 1;
  private loopMode = false;
  private dwellMs: number;
  private baseDurationMs: number;
  private startPoses: Map<string, StartPose> = new Map();
  private opts: StageAnimatorOptions;

  // Timing — all in the performance.now() (ms) domain.
  /** When the current `playing` run began. */
  private runStartTime = 0;
  /** Eased-duration ms already elapsed before this run (resume / speed change). */
  private elapsedBeforeRun = 0;
  /** Timestamp at which the current dwell completes. */
  private dwellEndsAt = 0;
  /** Remaining dwell captured at pause, to resume the hold. */
  private dwellRemainingMs = 0;

  constructor(
    private stages: StageRegistry,
    private sceneObjects: SceneObjectRegistry,
    opts: StageAnimatorOptions = {},
  ) {
    this.opts = opts;
    this.baseDurationMs = opts.baseDurationMs ?? 1200;
    this.dwellMs = opts.dwellMs ?? 1200;
  }

  /** True while the SceneManager should keep calling {@link update}. */
  isActive(): boolean {
    return this.state === 'playing' || this.state === 'dwelling';
  }

  getProgress(): AnimationProgress {
    return {
      state: this.state,
      fromStageId: this.fromStageId,
      toStageId: this.toStageId,
      t: this.computeT(performance.now()),
      speed: this.speed,
      loop: this.loopMode,
      dwellMs: this.dwellMs,
    };
  }

  // -- Public controls -----------------------------------------------------

  setSpeed(speed: number): void {
    const clamped = Math.max(0.1, Math.min(8, speed));
    if (clamped === this.speed) return;
    if (this.state === 'playing') {
      // Bank progress accrued at the old speed so the eased curve stays
      // continuous when the multiplier changes mid-transition.
      const now = performance.now();
      this.elapsedBeforeRun += (now - this.runStartTime) * this.speed;
      this.runStartTime = now;
    }
    this.speed = clamped;
    this.emit();
  }

  setDwellMs(ms: number): void {
    this.dwellMs = Math.max(0, ms);
    this.emit();
  }

  setLoop(loop: boolean): void {
    if (this.loopMode === loop) return;
    this.loopMode = loop;
    if (!loop && this.state === 'dwelling') {
      // Drop the queued continuation but stay on the current stage.
      this.state = 'idle';
    }
    this.emit();
  }

  /**
   * Begin a single morph from the registry's currently active stage to
   * `toStageId`. If a loop is in progress, the loop continues from there.
   */
  play(toStageId: string): void {
    if (!this.stages.getStage(toStageId)) return;
    const fromId = this.stages.getActiveId();
    if (fromId === toStageId) return;
    this.beginTransition(fromId, toStageId, performance.now());
  }

  /**
   * Start a continuous loop through every stage in display order. Each
   * transition is followed by `dwellMs` of hold; on the last stage the loop
   * wraps to the first.
   */
  playLoop(): void {
    this.loopMode = true;
    const fromId = this.stages.getActiveId();
    const next = this.nextStageId(fromId);
    if (!next) {
      this.state = 'idle';
      this.emit();
      return;
    }
    this.beginTransition(fromId, next, performance.now());
  }

  /** Pause the in-flight transition or dwell. */
  pause(): void {
    const now = performance.now();
    if (this.state === 'playing') {
      this.elapsedBeforeRun += (now - this.runStartTime) * this.speed;
      this.state = 'paused';
      this.emit();
    } else if (this.state === 'dwelling') {
      this.dwellRemainingMs = Math.max(0, this.dwellEndsAt - now);
      this.state = 'paused';
      this.emit();
    }
  }

  /** Resume from paused. */
  resume(): void {
    if (this.state !== 'paused') return;
    const now = performance.now();
    if (this.toStageId && this.elapsedBeforeRun < this.baseDurationMs) {
      // Mid-transition.
      this.runStartTime = now;
      this.state = 'playing';
      this.emit();
      return;
    }
    if (this.loopMode && this.dwellRemainingMs > 0) {
      this.beginDwell(this.dwellRemainingMs, now);
      return;
    }
    if (this.loopMode) {
      const fromId = this.stages.getActiveId();
      const next = this.nextStageId(fromId);
      if (next) this.beginTransition(fromId, next, now);
      else this.stop();
    } else {
      this.stop();
    }
  }

  /** Cancel everything; leaves whatever is currently on the meshes. */
  stop(): void {
    this.state = 'idle';
    this.fromStageId = null;
    this.toStageId = null;
    this.startPoses.clear();
    this.elapsedBeforeRun = 0;
    this.dwellRemainingMs = 0;
    this.loopMode = false;
    this.emit();
  }

  /** Force-finish the current transition immediately, snapping to the target. */
  finishNow(): void {
    if (this.state !== 'playing' || !this.toStageId) return;
    this.land(performance.now());
  }

  /**
   * Advance the animation to time `now`. Called once per frame by the
   * SceneManager while {@link isActive}. Returns true when it changed a pose
   * (so the manager should render this frame); false during an idle dwell.
   */
  update(now: number): boolean {
    if (this.state === 'playing') {
      if (!this.toStageId) return false;
      const toStage = this.stages.getStage(this.toStageId);
      if (!toStage) {
        this.stop();
        return false;
      }
      const elapsed = (now - this.runStartTime) * this.speed + this.elapsedBeforeRun;
      const rawT = Math.max(0, Math.min(1, elapsed / this.baseDurationMs));
      this.applyInterpolated(toStage, easeInOutCubic(rawT));
      if (rawT >= 1) this.land(now);
      return true;
    }
    if (this.state === 'dwelling') {
      if (now >= this.dwellEndsAt) {
        const fromId = this.stages.getActiveId();
        const next = this.nextStageId(fromId);
        if (next && this.loopMode) {
          this.beginTransition(fromId, next, now);
          return true;
        }
        this.state = 'idle';
        this.loopMode = false;
        this.emit();
        return false;
      }
      return false;
    }
    return false;
  }

  // -- Internals -----------------------------------------------------------

  private beginTransition(fromId: string | null, toStageId: string, now: number): void {
    this.captureStartPoses(fromId);
    this.fromStageId = fromId;
    this.toStageId = toStageId;
    this.elapsedBeforeRun = 0;
    this.runStartTime = now;
    this.state = 'playing';
    this.emit();
  }

  /**
   * Snapshot the current live pose as the "from" — sampling the live mesh
   * (rather than the saved member) makes interrupting an in-flight animation
   * seamless: the new transition starts from exactly where things are now.
   */
  private captureStartPoses(fromId: string | null): void {
    this.startPoses.clear();
    const fromStage = fromId !== null ? this.stages.getStage(fromId) : null;
    for (const obj of this.sceneObjects.list()) {
      const m = obj.mesh;
      const fromMember = fromStage?.getMember(obj.id) ?? null;
      this.startPoses.set(obj.id, {
        position: [m.position.x, m.position.y, m.position.z],
        quaternion: [m.quaternion.x, m.quaternion.y, m.quaternion.z, m.quaternion.w],
        scale: [m.scale.x, m.scale.y, m.scale.z],
        visible: !!fromMember?.visible && m.visible,
      });
    }
  }

  private land(now: number): void {
    const target = this.toStageId;
    this.fromStageId = null;
    this.toStageId = null;
    this.startPoses.clear();
    this.elapsedBeforeRun = 0;
    if (target) {
      // Snap to the exact saved configuration (also restores per-stage
      // visibility + any session override). We're already at t≈1 so there's
      // no visible jump.
      this.stages.setActive(target);
      this.opts.onLanded?.(target);
    }
    if (this.loopMode) {
      this.beginDwell(this.dwellMs, now);
    } else {
      this.state = 'idle';
      this.emit();
    }
  }

  private beginDwell(ms: number, now: number): void {
    this.dwellRemainingMs = ms;
    this.dwellEndsAt = now + ms;
    this.state = 'dwelling';
    this.emit();
  }

  private nextStageId(fromId: string | null): string | null {
    const ids = this.stages.listIds();
    if (ids.length < 2) return null;
    if (!fromId) return ids[0] ?? null;
    const idx = ids.indexOf(fromId);
    if (idx < 0) return ids[0] ?? null;
    return ids[(idx + 1) % ids.length] ?? null;
  }

  private computeT(now: number): number {
    if (this.state === 'paused') {
      return easeInOutCubic(
        Math.max(0, Math.min(1, this.elapsedBeforeRun / this.baseDurationMs)),
      );
    }
    if (this.state !== 'playing') return 0;
    const elapsed = (now - this.runStartTime) * this.speed + this.elapsedBeforeRun;
    return easeInOutCubic(Math.max(0, Math.min(1, elapsed / this.baseDurationMs)));
  }

  private applyInterpolated(toStage: Stage, t: number): void {
    for (const obj of this.sceneObjects.list()) {
      const start = this.startPoses.get(obj.id);
      const target = toStage.getMember(obj.id);

      // Both stages must include the object for it to animate.
      if (!start || !target) {
        // Disappear if absent from the target; otherwise hold its start pose.
        if (!target) obj.mesh.visible = false;
        continue;
      }

      const bothVisible = start.visible && target.visible;
      obj.mesh.visible = bothVisible
        ? obj.visible
        : obj.visible && (t < 0.5 ? start.visible : target.visible);
      if (!obj.mesh.visible) continue;

      lerpVec3(start.position, target.position, t, _vec);
      obj.mesh.position.copy(_vec);

      slerpQuat(start.quaternion, target.quaternion, t, _quat);
      obj.mesh.quaternion.copy(_quat);

      lerpVec3(start.scale, target.scale, t, _scale);
      obj.mesh.scale.copy(_scale);

      // updateMatrix() is essential: most meshes run matrixAutoUpdate=false
      // (primitives, baked transforms), so without recomposing the local
      // matrix here the renderer would keep drawing the stale pose and the
      // object would only "jump" into place when the stage finally activates.
      obj.mesh.updateMatrix();
      obj.mesh.updateMatrixWorld(true);
    }
  }

  private emit(): void {
    this.opts.onProgress?.(this.getProgress());
  }

  dispose(): void {
    this.state = 'idle';
    this.startPoses.clear();
  }
}
