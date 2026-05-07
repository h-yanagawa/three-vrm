/**
 * Discriminator for which color slot of a material an expression bind
 * targets. The valid set depends on the material type — see
 * `VRMExpressionMaterialColorBind` for the mapping.
 */
export type VRMExpressionMaterialColorType =
  | 'color'
  | 'emissionColor'
  | 'shadeColor'
  | 'matcapColor'
  | 'rimColor'
  | 'outlineColor';
