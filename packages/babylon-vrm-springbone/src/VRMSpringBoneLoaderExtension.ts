import { Vector3 } from '@babylonjs/core';
import type { IDisposable, TransformNode } from '@babylonjs/core';
import type { IGLTFLoaderExtension } from '@babylonjs/loaders/glTF/glTFFileLoader';
import type { GLTFLoader } from '@babylonjs/loaders/glTF/2.0/glTFLoader';
import type { INode } from '@babylonjs/loaders/glTF/2.0/glTFLoaderInterfaces';
import type * as VRMCSBSchema from '@pixiv/types-vrmc-springbone-1.0';
import type * as VRMCSBExtSchema from '@pixiv/types-vrmc-springbone-extended-collider-1.0';
import { VRMSpringBoneCollider } from './colliders/VRMSpringBoneCollider';
import type { VRMSpringBoneColliderGroup } from './colliders/VRMSpringBoneColliderGroup';
import { VRMSpringBoneColliderShapeCapsule } from './colliders/VRMSpringBoneColliderShapeCapsule';
import { VRMSpringBoneColliderShapePlane } from './colliders/VRMSpringBoneColliderShapePlane';
import { VRMSpringBoneColliderShapeSphere } from './colliders/VRMSpringBoneColliderShapeSphere';
import type { VRMSpringBoneColliderShape } from './colliders/VRMSpringBoneColliderShape';
import { VRMSpringBoneJoint } from './VRMSpringBoneJoint';
import type { VRMSpringBoneJointSettings } from './VRMSpringBoneJointSettings';
import { VRMSpringBoneManager } from './VRMSpringBoneManager';

const NAME = 'VRMC_springBone';
const EXTENDED_COLLIDER = 'VRMC_springBone_extended_collider';
const POSSIBLE_SPEC_VERSIONS = new Set(['1.0', '1.0-beta']);

/**
 * Babylon `IGLTFLoaderExtension` for VRMC_springBone (and the
 * `VRMC_springBone_extended_collider` extension that adds plane
 * colliders + the `inside` flag for sphere/capsule).
 */
export class VRMSpringBoneLoaderExtension implements IGLTFLoaderExtension, IDisposable {
  public readonly name: string = NAME;
  public enabled: boolean = true;

  private _loader: GLTFLoader;

  /** Populated in `onReady`. `null` if no springs were declared. */
  public manager: VRMSpringBoneManager | null = null;

  public constructor(loader: GLTFLoader) {
    this._loader = loader;
  }

  public dispose(): void {
    this.manager = null;
  }

  public onReady(): void {
    const used = this._loader.gltf.extensionsUsed;
    if (used == null || used.indexOf(NAME) === -1) return;

    const ext = this._loader.gltf.extensions?.[NAME] as VRMCSBSchema.VRMCSpringBone | undefined;
    if (ext == null) return;

    if (ext.specVersion != null && !POSSIBLE_SPEC_VERSIONS.has(ext.specVersion)) {
      console.warn(`VRMSpringBoneLoaderExtension: unknown specVersion "${ext.specVersion}"`);
      return;
    }

    const colliders: (VRMSpringBoneCollider | null)[] = (ext.colliders ?? []).map((cdef) => this._buildCollider(cdef));

    const colliderGroups: (VRMSpringBoneColliderGroup | null)[] = (ext.colliderGroups ?? []).map((g) => {
      const items: VRMSpringBoneCollider[] = [];
      for (const idx of g.colliders ?? []) {
        const c = colliders[idx];
        if (c != null) items.push(c);
      }
      return { name: g.name, colliders: items };
    });

    const manager = new VRMSpringBoneManager();

    for (const spring of ext.springs ?? []) {
      const groupRefs: VRMSpringBoneColliderGroup[] = [];
      for (const idx of spring.colliderGroups ?? []) {
        const g = colliderGroups[idx];
        if (g != null) groupRefs.push(g);
      }
      const center = spring.center != null ? this._resolveNode(spring.center) : null;

      // Joints in the spec are an in-order chain. Each pair (i, i+1)
      // becomes one joint where the first is the bone and the second
      // is the tail (child).
      const joints = spring.joints;
      for (let i = 0; i < joints.length - 1; i++) {
        const head = joints[i];
        const tail = joints[i + 1];
        const headNode = this._resolveNode(head.node);
        const tailNode = this._resolveNode(tail.node);
        if (headNode == null) continue;

        // VRMC_springBone makes every joint setting optional. Pass
        // along only the keys that are actually present so the
        // `defaultVRMSpringBoneJointSettings()` baseline supplies the
        // rest. A bare `gravityPower: undefined` would otherwise
        // overwrite the default 0 and turn `gravityPower * delta`
        // into NaN, which the Verlet step's NaN guard then quietly
        // freezes the joint on.
        const settings: Partial<VRMSpringBoneJointSettings> = {};
        if (head.hitRadius != null) settings.hitRadius = head.hitRadius;
        if (head.stiffness != null) settings.stiffness = head.stiffness;
        if (head.gravityPower != null) settings.gravityPower = head.gravityPower;
        if (head.dragForce != null) settings.dragForce = head.dragForce;
        if (head.gravityDir != null) {
          settings.gravityDir = new Vector3(head.gravityDir[0], head.gravityDir[1], head.gravityDir[2]);
        }

        const joint = new VRMSpringBoneJoint(headNode, tailNode, settings, groupRefs);
        joint.center = center;
        manager.addJoint(joint);
      }
    }

    if (manager.joints.size === 0) return;

    manager.setInitState();
    this.manager = manager;
  }

  // ───────────────────────────── helpers ────────────────────────────

  private _resolveNode(index: number): TransformNode | null {
    const nodes = this._loader.gltf.nodes;
    if (!nodes) return null;
    const node = nodes[index] as INode | undefined;
    return node?._babylonTransformNode ?? null;
  }

  private _buildCollider(def: VRMCSBSchema.SpringBoneCollider): VRMSpringBoneCollider | null {
    if (def.node == null) return null;
    const node = this._resolveNode(def.node);
    if (node == null) return null;

    // Prefer VRMC_springBone_extended_collider if present (adds plane
    // + the `inside` flag).
    const extended = (def.extensions?.[EXTENDED_COLLIDER] ?? def.extensions?.[NAME + '_extended_collider']) as
      | VRMCSBExtSchema.VRMCSpringBoneExtendedCollider
      | undefined;
    let shape: VRMSpringBoneColliderShape | null = null;
    if (extended?.shape != null) {
      shape = this._buildExtendedShape(extended.shape);
    }
    if (shape == null && def.shape != null) {
      shape = this._buildBaseShape(def.shape);
    }
    if (shape == null) return null;

    return new VRMSpringBoneCollider(node, shape);
  }

  private _buildBaseShape(def: VRMCSBSchema.SpringBoneColliderShape): VRMSpringBoneColliderShape | null {
    if (def.sphere != null) {
      return new VRMSpringBoneColliderShapeSphere({
        offset: tupleToVector(def.sphere.offset),
        radius: def.sphere.radius ?? 0,
      });
    }
    if (def.capsule != null) {
      return new VRMSpringBoneColliderShapeCapsule({
        offset: tupleToVector(def.capsule.offset),
        tail: tupleToVector(def.capsule.tail) ?? new Vector3(),
        radius: def.capsule.radius ?? 0,
      });
    }
    return null;
  }

  private _buildExtendedShape(def: VRMCSBExtSchema.SpringBoneExtendedColliderShape): VRMSpringBoneColliderShape | null {
    if (def.sphere != null) {
      return new VRMSpringBoneColliderShapeSphere({
        offset: tupleToVector(def.sphere.offset),
        radius: def.sphere.radius ?? 0,
        inside: def.sphere.inside === true,
      });
    }
    if (def.capsule != null) {
      return new VRMSpringBoneColliderShapeCapsule({
        offset: tupleToVector(def.capsule.offset),
        tail: tupleToVector(def.capsule.tail) ?? new Vector3(),
        radius: def.capsule.radius ?? 0,
        inside: def.capsule.inside === true,
      });
    }
    if (def.plane != null) {
      return new VRMSpringBoneColliderShapePlane({
        offset: tupleToVector(def.plane.offset),
        normal: tupleToVector(def.plane.normal) ?? new Vector3(0, 0, 1),
      });
    }
    return null;
  }
}

function tupleToVector(t: [number, number, number] | undefined): Vector3 | undefined {
  if (t == null) return undefined;
  return new Vector3(t[0], t[1], t[2]);
}
