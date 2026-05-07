/**
 * Outline width interpretation per VRMC_materials_mtoon.
 *  - `none`: no outline pass at all.
 *  - `worldCoordinates`: extrude vertices in world space by
 *    `outlineWidthFactor`.
 *  - `screenCoordinates`: extrude in screen space (constant pixel
 *    width regardless of camera distance).
 */
export type MToonMaterialOutlineWidthMode = 'none' | 'worldCoordinates' | 'screenCoordinates';
