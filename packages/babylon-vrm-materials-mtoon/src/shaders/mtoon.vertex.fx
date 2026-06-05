// MToon vertex shader (Babylon port).
//
// Ported from three-vrm's mtoon.vert. Three's chunk include system
// (`<skinning_pars_vertex>`, `<morphtarget_pars_vertex>`,
// `<project_vertex>`) is replaced with Babylon's equivalents
// (`bonesDeclaration`, `bonesVertex`, `morphTargetsVertexGlobalDeclaration`,
// `morphTargetsVertexDeclaration`, `morphTargetsVertex`). Three's
// `objectNormal` ↔ `transformedNormal` distinction is collapsed: in
// Babylon, skinning runs on `finalWorld`, so we transform the
// already-skinned normal by the world matrix instead of by a
// separate `normalMatrix`.

precision highp float;

// ── attributes ────────────────────────────────────────────────────
attribute vec3 position;
attribute vec3 normal;
#ifdef MTOON_USE_UV
attribute vec2 uv;
#endif
#ifdef VERTEXCOLOR
attribute vec4 color;
#endif

#include<bonesDeclaration>
#include<morphTargetsVertexGlobalDeclaration>
#include<morphTargetsVertexDeclaration>[0..maxSimultaneousMorphTargets]

// ── uniforms ──────────────────────────────────────────────────────
uniform mat4 viewProjection;
uniform mat4 view;
uniform mat4 world;

#ifdef MTOON_USE_UV
uniform mat3 mapUvTransform;
#endif

#ifdef OUTLINE
uniform float outlineWidthFactor;
#ifdef USE_OUTLINEWIDTHMULTIPLYTEXTURE
uniform sampler2D outlineWidthMultiplyTexture;
uniform mat3 outlineWidthMultiplyTextureUvTransform;
#endif
#endif

// ── varyings ──────────────────────────────────────────────────────
varying vec3 vPositionW;
varying vec3 vNormalW;
varying vec3 vViewPosition;
#ifdef MTOON_USE_UV
varying vec2 vMainUv;
#endif
#ifdef VERTEXCOLOR
varying vec4 vColor;
#endif

void main() {
  // Per-vertex morph target updates (Babylon's chunk requires these
  // mutable copies of the attributes).
  vec3 positionUpdated = position;
  vec3 normalUpdated = normal;
#ifdef MTOON_USE_UV
  vec2 uvUpdated = uv;
#endif

#ifdef MORPHTARGETS_TEXTURE
  float vertexID;
#endif
#include<morphTargetsVertex>[0..maxSimultaneousMorphTargets]

  // Skinning needs `finalWorld` as the per-vertex world matrix.
  // Without skinning, the bone include is a no-op.
  mat4 finalWorld = world;
#include<bonesVertex>

  // Outline pass extrudes along the (object-space) normal *before*
  // the skin transform so the offset moves with the bone.
#ifdef OUTLINE
  vec3 outlineOffset = outlineWidthFactor * normalize(normalUpdated);

  #ifdef USE_OUTLINEWIDTHMULTIPLYTEXTURE
  vec2 outlineWidthUv = (outlineWidthMultiplyTextureUvTransform * vec3(uvUpdated, 1.0)).xy;
  outlineOffset *= texture2D(outlineWidthMultiplyTexture, outlineWidthUv).g;
  #endif

  vec4 worldPos = finalWorld * vec4(positionUpdated + outlineOffset, 1.0);
#else
  vec4 worldPos = finalWorld * vec4(positionUpdated, 1.0);
#endif

  vPositionW = worldPos.xyz;
  // Transform normal by world matrix (no non-uniform scale assumed).
  // VRM 1.0 sample data renders with Z-flipped normals vs three-side
  // under Babylon's `useRightHandedSystem=true` glTF import (probe-
  // confirmed: same raw NORMAL accessor bytes, identity world
  // matrix, det=+1 bones, yet rendered normals come out ×−1).
  // `NEGATE_NORMAL` flips them back; root cause is still TBD so we
  // expose this as a per-material toggle for A/B testing.
  vNormalW = normalize((finalWorld * vec4(normalUpdated, 0.0)).xyz);
#ifdef NEGATE_NORMAL
  vNormalW = -vNormalW;
#endif
#ifdef OUTLINE
  // Outline pass renders back faces; flip the normal so lighting
  // (used only for outlineLightingMixFactor) stays sensible.
  vNormalW = -vNormalW;
#endif

  vec4 viewPos = view * worldPos;
  vViewPosition = -viewPos.xyz;

  gl_Position = viewProjection * worldPos;

#ifdef OUTLINE
  // Anti-z-fighting nudge from three-vrm.
  gl_Position.z += 1e-6 * gl_Position.w;
#endif

#ifdef MTOON_USE_UV
  vMainUv = (mapUvTransform * vec3(uvUpdated, 1.0)).xy;
#endif

#ifdef VERTEXCOLOR
  vColor = color;
#endif
}
