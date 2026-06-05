import { Animation, AnimationGroup, Quaternion, Vector3 } from '@babylonjs/core';
import type { IAnimationKey, Scene } from '@babylonjs/core';
import type { BabylonVRM, VRMHumanBoneName } from '@h-yanagawa/babylon-vrm-core';
import type { VRMAnimation, VRMKeyframeTrack } from './VRMAnimation';
import { VrmLookAtQuaternionProxy } from './VrmLookAtQuaternionProxy';

const FPS = 60;

/**
 * The runtime glue object for a `.vrma` clip: the `AnimationGroup`
 * itself, plus the per-expression weight holders that the manager
 * needs to read each frame.
 */
export interface VRMAnimationGroupHandle {
  group: AnimationGroup;
  /**
   * Each entry is `{ value: number }` whose `value` is written by the
   * AnimationGroup. Wired into the expression manager via an
   * onBeforeRenderObservable so `vrm.expressionManager.setValue(name,
   * holder.value)` happens every frame.
   */
  expressionHolders: Map<string, { value: number }>;
  /** Optional lookAt proxy, present when the .vrma has a lookAt track. */
  lookAtProxy: VrmLookAtQuaternionProxy | null;
}

/**
 * Build a Babylon `AnimationGroup` from a parsed `VRMAnimation` and
 * bind its tracks to the given target VRM. Mirrors three-vrm's
 * `createVRMAnimationClip`.
 *
 * Tracks land on the target VRM's **normalized rig** so the same .vrma
 * can drive avatars with different proportions.
 */
export function createVRMAnimationGroup(
  vrmAnim: VRMAnimation,
  vrm: BabylonVRM,
  scene: Scene,
  options: { name?: string } = {},
): VRMAnimationGroupHandle {
  const group = new AnimationGroup(options.name ?? 'VRMAnimation', scene);
  const durationInFrames = Math.max(vrmAnim.duration * FPS, 1);

  // ── humanoid rotations ────────────────────────────────────────
  for (const [boneName, track] of vrmAnim.humanoidTracks.rotation) {
    const target = vrm.humanoid?.getNormalizedBoneNode(boneName as VRMHumanBoneName);
    if (target == null) continue;

    const animation = new Animation(
      `vrma_${boneName}_q`,
      'rotationQuaternion',
      FPS,
      Animation.ANIMATIONTYPE_QUATERNION,
      Animation.ANIMATIONLOOPMODE_CYCLE,
    );
    animation.setKeys(buildQuaternionKeys(track));
    group.addTargetedAnimation(animation, target);
  }

  // ── humanoid hips translation ────────────────────────────────
  // Mirrors three-vrm's `createVRMAnimationClip`: scale the source
  // hips translation by `humanoidHipsY / animationHipsY` so an
  // animation authored for one model's hip height retargets to the
  // current avatar's hip height. Without this scale the babylon
  // side ran ~12 cm offset on every frame for the dance fixture.
  const hipsTrack = vrmAnim.humanoidTracks.translation.get('hips');
  if (hipsTrack != null) {
    const target = vrm.humanoid?.getNormalizedBoneNode('hips');
    if (target != null) {
      const animationHipsY = vrmAnim.restHipsPosition?.[1] ?? 1;
      const humanoidHipsY = vrm.humanoid?.normalizedRestPose?.hips?.position?.[1] ?? animationHipsY;
      const scale = animationHipsY !== 0 ? humanoidHipsY / animationHipsY : 1;

      const scaledTrack: VRMKeyframeTrack = {
        times: hipsTrack.times,
        values: hipsTrack.values.map((v) => v * scale),
        interpolation: hipsTrack.interpolation,
      };

      const animation = new Animation(
        'vrma_hips_p',
        'position',
        FPS,
        Animation.ANIMATIONTYPE_VECTOR3,
        Animation.ANIMATIONLOOPMODE_CYCLE,
      );
      animation.setKeys(buildVector3Keys(scaledTrack));
      group.addTargetedAnimation(animation, target);
    }
  }

  // ── expression weights ───────────────────────────────────────
  const expressionHolders = new Map<string, { value: number }>();

  const allExpr: Array<[string, VRMKeyframeTrack]> = [
    ...Array.from(vrmAnim.expressionTracks.preset.entries()),
    ...Array.from(vrmAnim.expressionTracks.custom.entries()),
  ];

  for (const [expressionName, track] of allExpr) {
    const expr = vrm.expressionManager?.getExpression(expressionName);
    if (expr == null) continue;
    const holder = { value: 0 };
    expressionHolders.set(expressionName, holder);

    const animation = new Animation(
      `vrma_expr_${expressionName}`,
      'value',
      FPS,
      Animation.ANIMATIONTYPE_FLOAT,
      Animation.ANIMATIONLOOPMODE_CYCLE,
    );
    animation.setKeys(buildFloatKeys(track));
    group.addTargetedAnimation(animation, holder);
  }

  // Pump expression holder values into the manager every frame. The
  // observer is wired to the group's `dispose()`. Babylon's
  // AnimationGroup doesn't expose an `onDisposeObservable`, so we
  // wrap the dispose() method to clean up the observer.
  if (expressionHolders.size > 0 && vrm.expressionManager != null) {
    const obs = scene.onBeforeRenderObservable.add(() => {
      const mgr = vrm.expressionManager;
      if (mgr == null) return;
      for (const [name, holder] of expressionHolders) mgr.setValue(name, holder.value);
    });
    const originalDispose = group.dispose.bind(group);
    group.dispose = () => {
      scene.onBeforeRenderObservable.remove(obs);
      originalDispose();
    };
  }

  // ── lookAt ───────────────────────────────────────────────────
  let lookAtProxy: VrmLookAtQuaternionProxy | null = null;
  if (vrmAnim.lookAtTrack != null && vrm.lookAt != null) {
    lookAtProxy = new VrmLookAtQuaternionProxy(vrm.lookAt);
    const animation = new Animation(
      'vrma_lookat',
      'rotationQuaternion',
      FPS,
      Animation.ANIMATIONTYPE_QUATERNION,
      Animation.ANIMATIONLOOPMODE_CYCLE,
    );
    animation.setKeys(buildQuaternionKeys(vrmAnim.lookAtTrack));
    group.addTargetedAnimation(animation, lookAtProxy);
    // Disable autoUpdate: the proxy is now the authoritative driver.
    vrm.lookAt.autoUpdate = false;
  }

  group.normalize(0, durationInFrames);

  return { group, expressionHolders, lookAtProxy };
}

function buildQuaternionKeys(track: VRMKeyframeTrack): IAnimationKey[] {
  const n = track.times.length;
  const keys: IAnimationKey[] = new Array(n);
  for (let i = 0; i < n; i++) {
    keys[i] = {
      frame: track.times[i] * FPS,
      value: new Quaternion(
        track.values[i * 4],
        track.values[i * 4 + 1],
        track.values[i * 4 + 2],
        track.values[i * 4 + 3],
      ),
    };
  }
  return keys;
}

function buildVector3Keys(track: VRMKeyframeTrack): IAnimationKey[] {
  const n = track.times.length;
  const keys: IAnimationKey[] = new Array(n);
  for (let i = 0; i < n; i++) {
    keys[i] = {
      frame: track.times[i] * FPS,
      value: new Vector3(track.values[i * 3], track.values[i * 3 + 1], track.values[i * 3 + 2]),
    };
  }
  return keys;
}

function buildFloatKeys(track: VRMKeyframeTrack): IAnimationKey[] {
  const n = track.times.length;
  const keys: IAnimationKey[] = new Array(n);
  for (let i = 0; i < n; i++) {
    keys[i] = { frame: track.times[i] * FPS, value: track.values[i] };
  }
  return keys;
}
