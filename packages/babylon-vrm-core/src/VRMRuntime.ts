import type { VRMExpressionManager } from './expressions/VRMExpressionManager';
import type { VRMFirstPerson } from './firstPerson/VRMFirstPerson';
import type { VRMHumanoid } from './humanoid/VRMHumanoid';
import type { VRMLookAt } from './lookAt/VRMLookAt';
import type { VRMMeta } from './meta/VRMMeta';

/**
 * Side-channel payload that the VRM glTF loader extension assembles
 * during a load and that {@link loadVrmAsync} retrieves to construct a
 * `BabylonVRM`. Mirrors three-vrm's `gltf.userData.vrm*` slots.
 */
export interface VRMRuntime {
  meta: VRMMeta | null;
  humanoid: VRMHumanoid | null;
  expressionManager: VRMExpressionManager | null;
  firstPerson: VRMFirstPerson | null;
  lookAt: VRMLookAt | null;
}
