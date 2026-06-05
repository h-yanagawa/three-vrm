import { Matrix, Quaternion, Vector3 } from '@babylonjs/core';
import type { GLTFLoader } from '@babylonjs/loaders/glTF/2.0/glTFLoader';
import type { IAccessor, IAnimationChannel, IAnimationSampler } from '@babylonjs/loaders/glTF/2.0/glTFLoaderInterfaces';
import type { VRMHumanBoneName } from '@h-yanagawa/babylon-vrm-core';
import { VRMExpressionPresetName, VRMHumanBoneParentMap } from '@h-yanagawa/babylon-vrm-core';
import type * as VRMASchema from '@pixiv/types-vrmc-vrm-animation-1.0';
import { VRMAnimation, type VRMKeyframeTrack } from './VRMAnimation';

const POSSIBLE_SPEC_VERSIONS = new Set(['1.0', '1.0-draft']);
const VRM_PRESET_NAMES = new Set<string>(Object.values(VRMExpressionPresetName));

const _scaleScratch = new Vector3();
const _quatA = new Quaternion();
const _quatB = new Quaternion();
const _quatTmp = new Quaternion();

interface NodeMap {
  humanoidIndexToName: Map<number, VRMHumanBoneName>;
  expressionsIndexToName: Map<number, string>;
  lookAtIndex: number | null;
}

type WorldMatrixMap = Map<VRMHumanBoneName | 'hipsParent', Matrix>;

/**
 * Parses every glTF animation in `loader.gltf` into engine-agnostic
 * `VRMAnimation` objects. The math (world→local rotation conversion)
 * matches three-vrm's `VRMAnimationLoaderPlugin._parseAnimation`
 * verbatim — see file:226-256 of the upstream impl for the derivation.
 */
export async function parseVrmAnimation(loader: GLTFLoader): Promise<VRMAnimation[] | null> {
  const gltf = loader.gltf;
  const used = gltf.extensionsUsed;
  if (!used || used.indexOf('VRMC_vrm_animation') === -1) return null;

  const ext = gltf.extensions?.['VRMC_vrm_animation'] as VRMASchema.VRMCVRMAnimation | undefined;
  if (!ext) return null;

  if (ext.specVersion != null && !POSSIBLE_SPEC_VERSIONS.has(ext.specVersion)) {
    console.warn(`parseVrmAnimation: unknown specVersion "${ext.specVersion}"`);
    return null;
  }

  const animations = gltf.animations;
  if (!animations || animations.length === 0) return [];

  const nodeMap = buildNodeMap(ext);
  const worldMatrixMap = buildWorldMatrixMap(loader, ext);

  const restHipsPosition = (() => {
    const idx = ext.humanoid?.humanBones?.['hips']?.node;
    if (idx == null) return [0, 0, 0] as [number, number, number];
    const tn = gltf.nodes?.[idx]?._babylonTransformNode;
    if (tn == null) return [0, 0, 0] as [number, number, number];
    tn.computeWorldMatrix(true);
    const p = tn.getAbsolutePosition();
    return [p.x, p.y, p.z] as [number, number, number];
  })();

  const out: VRMAnimation[] = [];

  for (const anim of animations) {
    const va = await parseSingleAnimation(loader, anim, nodeMap, worldMatrixMap);
    va.restHipsPosition = restHipsPosition;
    out.push(va);
  }

  return out;
}

function buildNodeMap(ext: VRMASchema.VRMCVRMAnimation): NodeMap {
  const humanoidIndexToName = new Map<number, VRMHumanBoneName>();
  const expressionsIndexToName = new Map<number, string>();

  const humanBones = ext.humanoid?.humanBones;
  if (humanBones) {
    for (const [name, bone] of Object.entries(humanBones)) {
      const node = bone?.node;
      if (node != null) humanoidIndexToName.set(node, name as VRMHumanBoneName);
    }
  }

  for (const [name, e] of Object.entries(ext.expressions?.preset ?? {})) {
    if (e?.node != null) expressionsIndexToName.set(e.node, name);
  }
  for (const [name, e] of Object.entries(ext.expressions?.custom ?? {})) {
    if (e?.node != null) expressionsIndexToName.set(e.node, name);
  }

  const lookAtIndex = ext.lookAt?.node ?? null;

  return { humanoidIndexToName, expressionsIndexToName, lookAtIndex };
}

function buildWorldMatrixMap(loader: GLTFLoader, ext: VRMASchema.VRMCVRMAnimation): WorldMatrixMap {
  const map: WorldMatrixMap = new Map();
  const nodes = loader.gltf.nodes;
  if (!nodes || ext.humanoid == null) return map;

  for (const [boneName, humanBone] of Object.entries(ext.humanoid.humanBones)) {
    const idx = humanBone?.node;
    if (idx == null) continue;
    const tn = nodes[idx]?._babylonTransformNode;
    if (tn == null) continue;

    tn.computeWorldMatrix(true);
    map.set(boneName as VRMHumanBoneName, tn.getWorldMatrix().clone());

    if (boneName === 'hips') {
      const parent = tn.parent;
      if (parent && (parent as { getWorldMatrix?: () => Matrix }).getWorldMatrix) {
        (parent as { computeWorldMatrix: (force: boolean) => Matrix }).computeWorldMatrix(true);
        map.set('hipsParent', (parent as { getWorldMatrix: () => Matrix }).getWorldMatrix().clone());
      } else {
        map.set('hipsParent', Matrix.Identity());
      }
    }
  }

  return map;
}

async function parseSingleAnimation(
  loader: GLTFLoader,
  animation: { channels: IAnimationChannel[]; samplers: IAnimationSampler[] },
  nodeMap: NodeMap,
  worldMatrixMap: WorldMatrixMap,
): Promise<VRMAnimation> {
  const result = new VRMAnimation();
  let duration = 0;

  for (let iChannel = 0; iChannel < animation.channels.length; iChannel++) {
    const channel = animation.channels[iChannel];
    const sampler = animation.samplers[channel.sampler];
    if (sampler == null) continue;

    const inputAccessor = loader.gltf.accessors?.[sampler.input];
    const outputAccessor = loader.gltf.accessors?.[sampler.output];
    if (inputAccessor == null || outputAccessor == null) continue;

    const [times, values] = await Promise.all([
      readFloatAccessor(loader, `/animations/.../samplers/${channel.sampler}/input`, inputAccessor),
      readFloatAccessor(loader, `/animations/.../samplers/${channel.sampler}/output`, outputAccessor),
    ]);

    if (times.length > 0) duration = Math.max(duration, times[times.length - 1]);

    const interpolation = (sampler.interpolation ?? 'LINEAR') as VRMKeyframeTrack['interpolation'];
    const node = channel.target.node;
    const path = channel.target.path;
    if (node == null) continue;

    // ── humanoid ────────────────────────────────────────────────
    const boneName = nodeMap.humanoidIndexToName.get(node);
    if (boneName != null) {
      const parentBoneName = resolveParentInMap(boneName, worldMatrixMap);

      if (path === 'translation') {
        if (boneName !== 'hips') {
          console.warn(
            `parseVrmAnimation: translation track on ${boneName} ignored (only 'hips' permitted by VRMC_vrm_animation)`,
          );
          continue;
        }
        const hipsParentWorld = worldMatrixMap.get('hipsParent') ?? Matrix.Identity();
        const transformed = new Float32Array(values.length);
        const scratch = new Vector3();
        for (let i = 0; i < values.length; i += 3) {
          scratch.set(values[i], values[i + 1], values[i + 2]);
          Vector3.TransformCoordinatesToRef(scratch, hipsParentWorld, scratch);
          transformed[i] = scratch.x;
          transformed[i + 1] = scratch.y;
          transformed[i + 2] = scratch.z;
        }
        result.humanoidTracks.translation.set('hips', { times, values: transformed, interpolation });
      } else if (path === 'rotation') {
        const worldMatrix = worldMatrixMap.get(boneName);
        const parentWorldMatrix = worldMatrixMap.get(parentBoneName);
        if (worldMatrix == null || parentWorldMatrix == null) continue;

        // a' = p * a * c^-1 * p^-1   (three-vrm's inverse derivation)
        // ⇒  a  = p^-1 * a' * c   (rearranged for our forward direction)
        // three-vrm directly stores the parent-local result of:
        //   a_local = parentWorld * a_world * boneWorldInverse
        // so we follow that convention. See VRMAnimationLoaderPlugin.ts:230.
        worldMatrix.decompose(_scaleScratch, _quatA, _scaleScratch);
        _quatA.invertInPlace(); // c^-1
        parentWorldMatrix.decompose(_scaleScratch, _quatB, _scaleScratch); // p

        const out = new Float32Array(values.length);
        for (let i = 0; i < values.length; i += 4) {
          _quatTmp.copyFromFloats(values[i], values[i + 1], values[i + 2], values[i + 3]);
          // three-vrm: q.premultiply(p).multiply(c^-1)  ⇒  p * q * c^-1
          // Babylon: a.multiplyToRef(b, dst) => dst = a * b
          //   step 1: tmp = p * q          (premultiply)
          _quatB.multiplyToRef(_quatTmp, _quatTmp);
          //   step 2: tmp = tmp * c^-1
          _quatTmp.multiplyInPlace(_quatA);
          out[i] = _quatTmp.x;
          out[i + 1] = _quatTmp.y;
          out[i + 2] = _quatTmp.z;
          out[i + 3] = _quatTmp.w;
        }
        result.humanoidTracks.rotation.set(boneName, { times, values: out, interpolation });
      }
      continue;
    }

    // ── expression ──────────────────────────────────────────────
    const expressionName = nodeMap.expressionsIndexToName.get(node);
    if (expressionName != null) {
      if (path !== 'translation') continue;
      // Expression "translation" stores weight in the first component.
      const weights = new Float32Array(values.length / 3);
      for (let i = 0; i < weights.length; i++) weights[i] = values[3 * i];
      const track: VRMKeyframeTrack = { times, values: weights, interpolation };
      if (VRM_PRESET_NAMES.has(expressionName)) {
        result.expressionTracks.preset.set(
          expressionName as (typeof VRMExpressionPresetName)[keyof typeof VRMExpressionPresetName],
          track,
        );
      } else {
        result.expressionTracks.custom.set(expressionName, track);
      }
      continue;
    }

    // ── lookAt ──────────────────────────────────────────────────
    if (node === nodeMap.lookAtIndex && path === 'rotation') {
      result.lookAtTrack = { times, values, interpolation };
    }
  }

  result.duration = duration;
  return result;
}

function resolveParentInMap(
  boneName: VRMHumanBoneName,
  worldMatrixMap: WorldMatrixMap,
): VRMHumanBoneName | 'hipsParent' {
  let parent: VRMHumanBoneName | null = VRMHumanBoneParentMap[boneName];
  while (parent != null && worldMatrixMap.get(parent) == null) {
    parent = VRMHumanBoneParentMap[parent];
  }
  return parent ?? 'hipsParent';
}

/**
 * Reads a glTF accessor as a Float32Array. Uses Babylon's internal
 * `_loadFloatAccessorAsync` (it's not in the public d.ts but exists on
 * `GLTFLoader.prototype`).
 */
async function readFloatAccessor(loader: GLTFLoader, context: string, accessor: IAccessor): Promise<Float32Array> {
  // The loader keeps `_loadFloatAccessorAsync` on the prototype but
  // doesn't surface it on the public d.ts. We bind through an
  // `unknown` cast to read the right property name.
  const internal = loader as unknown as Record<string, (c: string, a: IAccessor) => Promise<Float32Array>>;
  const fn = internal['_loadFloatAccessorAsync'];
  return fn.call(loader, context, accessor);
}
