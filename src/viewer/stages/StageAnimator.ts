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
  /** Called when state/t/speed changes — drives any UI scrubber. */
  onProgress?: (p: AnimationProgress) => void;
  /** Called every animation tick so the renderer can repaint. */
  onTick?: () => void;
  /** Called when an animation finishes naturally and lands on `to`. */
  onLanded?: (toStageId: string) => void;
  /**
   * Optional render-on-demand pump. While the animator is actively playing
   * (or holding a dwell), it acquires this lease so the SceneManager renders
   * every frame instead of only on request — eliminates jitter caused by the
   * animator's RAF and the renderer's RAF being out of phase.
   */
  beginContinuousRender?: () => () => void;
}

interface StartPose {
  objectId: string;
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
 * State machine:
 *   idle → playing → (loop?) dwelling → playing → … → idle
 *   playing/dwelling → paused → playing/dwelling
 */
export class StageAnimator {
  private state: AnimationState = 'idle';
  private fromStageId: string | null = null;
  private toStageId: string | null = null;
  private startTime = 0;
  private elapsedAtPause = 0;
  private speed = 1;
  private loopMode = false;
  private dwellMs: number;
  private startPoses: Map<string, StartPose> = new Map();
  private rafId: number | null = null;
  private dwellTimer: number | null = null;
  private dwellStartedAt = 0;
  private dwellRemainingMs = 0;
  private baseDurationMs: number;
  private opts: StageAnimatorOptions;
  private releaseRender: (() => void) | null = null;

  constructor(
    private stages: StageRegistry,
    private sceneObjects: SceneObjectRegistry,
    opts: StageAnimatorOptions = {},
  ) {
    this.opts = opts;
    this.baseDurationMs = opts.baseDurationMs ?? 1200;
    // Default dwell tightened from 3000 → 1200ms so the looping animation
    // feels continuous rather than "jump and wait" — user can still bump it
    // up via the slider for slower presentations.
    this.dwellMs = opts.dwellMs ?? 1200;
  }

  /** Acquire a continuous-render hold for the duration of the call. */
  private acquireRenderHold(): void {
    if (this.releaseRender || !this.opts.beginContinuousRender) return;
    this.releaseRender = this.opts.beginContinuousRender();
  }

  private releaseRenderHold(): void {
    this.releaseRender?.();
    this.releaseRender = null;
  }

  getProgress(): AnimationProgress {
    const t = this.computeT();
    return {
      state: this.state,
      fromStageId: this.fromStageId,
      toStageId: this.toStageId,
      t,
      speed: this.speed,
      loop: this.loopMode,
      dwellMs: this.dwellMs,
    };
  }

  setSpeed(speed: number): void {
    const clamped = Math.max(0.1, Math.min(8, speed));
    if (clamped === this.speed) return;
    if (this.state === 'playing') {
      // Re-anchor so the eased curve stays continuous when speed changes.
      const t = this.computeT();
      this.elapsedAtPause = t * this.baseDurationMs;
      this.startTime = performance.now();
    }
    this.speed = clamped;
    this.emit();
  }

  setDwellMs(ms: number): void {
    this.dwellMs = Math.max(0, ms);
    this.emit();
  }

  /**
   * Begin a single morph from the registry's currently active stage to
   * `toStageId`. If a loop is in progress, the loop continues from there.
   */
  play(toStageId: string): void {
    const toStage = this.stages.getStage(toStageId);
    if (!toStage) return;
    const fromId = this.stages.getActiveId();
    if (fromId === toStageId) return;

    this.beginTransition(fromId, toStageId);
  }

  /**
   * Start a continuous loop through every stage in display order. Each
   * transition is followed by `dwellMs` of pause; on the last stage the
   * loop wraps to the first.
   */
  playLoop(): void {
    this.cancelDwellTimer();
    this.loopMode = true;
    const fromId = this.stages.getActiveId();
    const next = this.nextStageId(fromId);
    if (!next) {
      this.state = 'idle';
      this.emit();
      return;
    }
    this.beginTransition(fromId, next);
  }

  /** Pause the animation or dwell. */
  pause(): void {
    if (this.state === 'playing') {
      const t = this.computeT();
      this.elapsedAtPause = t * this.baseDurationMs;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this.state = 'paused';
      this.emit();
      return;
    }
    if (this.state === 'dwelling') {
      // Capture remaining time so resume picks up where we left off.
      const elapsed = performance.now() - this.dwellStartedAt;
      this.dwellRemainingMs = Math.max(0, this.dwellRemainingMs - elapsed);
      this.cancelDwellTimer();
      this.state = 'paused';
      this.emit();
    }
  }

  /** Resume from paused. */
  resume(): void {
    if (this.state !== 'paused') return;
    if (this.toStageId && this.elapsedAtPause < this.baseDurationMs) {
      // We were mid-transition.
      this.startTime = performance.now();
      this.state = 'playing';
      this.emit();
      this.tick();
      return;
    }
    // We were dwelling. Restart the dwell with whatever remained.
    if (this.loopMode && this.dwellRemainingMs > 0) {
      this.beginDwell(this.dwellRemainingMs);
      return;
    }
    // Nothing to resume — kick off the next transition if loop is on.
    if (this.loopMode) {
      const fromId = this.stages.getActiveId();
      const next = this.nextStageId(fromId);
      if (next) this.beginTransition(fromId, next);
      else this.stop();
    } else {
      this.stop();
    }
  }

  setLoop(loop: boolean): void {
    if (this.loopMode === loop) return;
    this.loopMode = loop;
    if (!loop && this.state === 'dwelling') {
      // Drop the queued continuation but stay on the current stage.
      this.cancelDwellTimer();
      this.state = 'idle';
      this.emit();
    }
    this.emit();
  }

  /** Cancel everything; leaves whatever is currently on the meshes. */
  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.cancelDwellTimer();
    this.state = 'idle';
    this.fromStageId = null;
    this.toStageId = null;
    this.startPoses.clear();
    this.elapsedAtPause = 0;
    this.dwellRemainingMs = 0;
    this.loopMode = false;
    this.releaseRenderHold();
    this.emit();
  }

  /** Force-finish the current animation immediately, snapping to target. */
  finishNow(): void {
    if (this.state !== 'playing' || !this.toStageId) return;
    const target = this.toStageId;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.state = 'idle';
    this.fromStageId = null;
    this.toStageId = null;
    this.startPoses.clear();
    this.elapsedAtPause = 0;
    this.stages.setActive(target);
    this.opts.onLanded?.(target);
    this.opts.onTick?.();
    if (this.loopMode) {
      this.beginDwell(this.dwellMs);
    } else {
      this.releaseRenderHold();
      this.emit();
    }
  }

  // -- Internals -----------------------------------------------------------

  private beginTransition(fromId: string | null, toStageId: string): void {
    this.acquireRenderHold();
    // Snapshot current live pose as the "from" — this makes interrupting an
    // in-flight animation seamless.
    this.startPoses.clear();
    for (const obj of this.sceneObjects.list()) {
      const fromMember =
        fromId !== null
          ? this.stages.getStage(fromId)?.getMember(obj.id) ?? null
          : null;
      this.startPoses.set(obj.id, {
        objectId: obj.id,
        position: [obj.mesh.position.x, obj.mesh.position.y, obj.mesh.position.z],
        quaternion: [
          obj.mesh.quaternion.x,
          obj.mesh.quaternion.y,
          obj.mesh.quaternion.z,
          obj.mesh.quaternion.w,
        ],
        scale: [obj.mesh.scale.x, obj.mesh.scale.y, obj.mesh.scale.z],
        visible: !!fromMember?.visible && obj.mesh.visible,
      });
    }

    this.fromStageId = fromId;
    this.toStageId = toStageId;
    this.elapsedAtPause = 0;
    this.startTime = performance.now();
    this.state = 'playing';
    this.emit();
    this.tick();
  }

  private beginDwell(ms: number): void {
    this.dwellRemainingMs = ms;
    this.dwellStartedAt = performance.now();
    this.state = 'dwelling';
    this.emit();
    this.dwellTimer = window.setTimeout(() => {
      this.dwellTimer = null;
      const fromId = this.stages.getActiveId();
      const next = this.nextStageId(fromId);
      if (next && this.loopMode) {
        this.beginTransition(fromId, next);
      } else {
        this.state = 'idle';
        this.loopMode = false;
        this.releaseRenderHold();
        this.emit();
      }
    }, ms);
  }

  private cancelDwellTimer(): void {
    if (this.dwellTimer !== null) {
      window.clearTimeout(this.dwellTimer);
      this.dwellTimer = null;
    }
  }

  private nextStageId(fromId: string | null): string | null {
    const ids = this.stages.listIds();
    if (ids.length < 2) return null;
    if (!fromId) return ids[0] ?? null;
    const idx = ids.indexOf(fromId);
    if (idx < 0) return ids[0] ?? null;
    return ids[(idx + 1) % ids.length] ?? null;
  }

  private computeT(): number {
    if (this.state === 'paused') {
      return easeInOutCubic(
        Math.max(0, Math.min(1, this.elapsedAtPause / this.baseDurationMs)),
      );
    }
    if (this.state !== 'playing') return 0;
    const now = performance.now();
    const elapsed = (now - this.startTime) * this.speed + this.elapsedAtPause;
    const raw = Math.max(0, Math.min(1, elapsed / this.baseDurationMs));
    return easeInOutCubic(raw);
  }

  private tick = (): void => {
    if (this.state !== 'playing' || !this.toStageId) {
      this.rafId = null;
      return;
    }
    const toStage = this.stages.getStage(this.toStageId);
    if (!toStage) {
      this.stop();
      return;
    }
    const now = performance.now();
    const rawElapsed = (now - this.startTime) * this.speed + this.elapsedAtPause;
    const rawT = Math.max(0, Math.min(1, rawElapsed / this.baseDurationMs));
    const t = easeInOutCubic(rawT);

    this.applyInterpolated(toStage, t);
    this.opts.onTick?.();
    this.emit();

    if (rawT >= 1) {
      const target = this.toStageId;
      this.fromStageId = null;
      this.toStageId = null;
      this.startPoses.clear();
      this.elapsedAtPause = 0;
      this.stages.setActive(target);
      this.opts.onLanded?.(target);
      this.opts.onTick?.();
      this.rafId = null;
      if (this.loopMode) {
        this.beginDwell(this.dwellMs);
      } else {
        this.state = 'idle';
        this.releaseRenderHold();
        this.emit();
      }
      return;
    }

    this.rafId = requestAnimationFrame(this.tick);
  };

  private applyInterpolated(toStage: Stage, t: number): void {
    for (const obj of this.sceneObjects.list()) {
      const start = this.startPoses.get(obj.id);
      const target = toStage.getMember(obj.id);

      // Both stages must include the object for it to animate.
      if (!start || !target) {
        // Disappear if absent from target. Hold start visibility otherwise.
        if (!target) obj.mesh.visible = false;
        continue;
      }

      const bothVisible = start.visible && target.visible;
      if (bothVisible) {
        obj.mesh.visible = obj.visible;
      } else {
        obj.mesh.visible = obj.visible && (t < 0.5 ? start.visible : target.visible);
      }
      if (!obj.mesh.visible) continue;

      lerpVec3(start.position, target.position, t, _vec);
      obj.mesh.position.copy(_vec);

      slerpQuat(start.quaternion, target.quaternion, t, _quat);
      obj.mesh.quaternion.copy(_quat);

      lerpVec3(start.scale, target.scale, t, _scale);
      obj.mesh.scale.copy(_scale);

      obj.mesh.updateMatrixWorld(true);
    }
  }

  private emit(): void {
    this.opts.onProgress?.(this.getProgress());
  }

  dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.cancelDwellTimer();
    this.startPoses.clear();
  }
}
