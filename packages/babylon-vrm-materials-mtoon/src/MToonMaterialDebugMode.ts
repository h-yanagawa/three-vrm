/**
 * Debug visualization modes from VRMC_materials_mtoon. The fully
 * featured MToon shader honours all three; the current PBR-fallback
 * `MToonMaterial` only stores the value for round-trip.
 */
export type MToonMaterialDebugMode = 'none' | 'normal' | 'litShadeRate' | 'uv' | 'unlit' | 'dotNL';
