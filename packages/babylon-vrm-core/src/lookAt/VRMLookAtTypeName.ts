/* eslint-disable @typescript-eslint/naming-convention */

export const VRMLookAtTypeName = {
  Bone: 'bone',
  Expression: 'expression',
} as const;

export type VRMLookAtTypeName = (typeof VRMLookAtTypeName)[keyof typeof VRMLookAtTypeName];
