// MToon fragment shader (Babylon port).
//
// Ported from three-vrm's mtoon.frag. Three's reflection-equation
// pattern (`RE_Direct_MToon`/`RE_IndirectDiffuse_MToon` plumbed
// through `<lights_fragment_begin>`/`<lights_fragment_end>`) does
// not have a direct Babylon equivalent — Babylon's lighting
// includes wrap a different model. We replace it with an explicit
// per-light loop that consumes Babylon's standard light uniforms
// (`vLightData{X}`, `vLightDiffuse{X}`, `vLightDirection{X}`,
// `vLightFalloff{X}`) directly.
//
// MToon-specific parts (linearstep / getShading / getDiffuse,
// parametric rim, matcap, UV anim, debug modes, outline mix) are
// kept verbatim from three-vrm since they're engine-agnostic.

precision highp float;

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

// ── uniforms: surface ─────────────────────────────────────────────
uniform vec3 litFactor;
uniform float opacity;

uniform vec3 shadeColorFactor;
#ifdef USE_SHADEMULTIPLYTEXTURE
uniform sampler2D shadeMultiplyTexture;
uniform mat3 shadeMultiplyTextureUvTransform;
#endif

uniform float shadingShiftFactor;
uniform float shadingToonyFactor;
#ifdef USE_SHADINGSHIFTTEXTURE
uniform sampler2D shadingShiftTexture;
uniform mat3 shadingShiftTextureUvTransform;
uniform float shadingShiftTextureScale;
#endif

uniform float giEqualizationFactor;

// ── uniforms: rim & matcap ────────────────────────────────────────
uniform vec3 parametricRimColorFactor;
#ifdef USE_RIMMULTIPLYTEXTURE
uniform sampler2D rimMultiplyTexture;
uniform mat3 rimMultiplyTextureUvTransform;
#endif
uniform float rimLightingMixFactor;
uniform float parametricRimFresnelPowerFactor;
uniform float parametricRimLiftFactor;

#ifdef USE_MATCAPTEXTURE
uniform vec3 matcapFactor;
uniform sampler2D matcapTexture;
uniform mat3 matcapTextureUvTransform;
#endif

// ── uniforms: emissive ────────────────────────────────────────────
uniform vec3 emissive;
uniform float emissiveIntensity;
#ifdef USE_EMISSIVEMAP
uniform sampler2D emissiveMap;
uniform mat3 emissiveMapUvTransform;
#endif

// ── uniforms: outline ─────────────────────────────────────────────
uniform vec3 outlineColorFactor;
uniform float outlineLightingMixFactor;

// ── uniforms: UV animation ────────────────────────────────────────
#ifdef USE_UVANIMATIONMASKTEXTURE
uniform sampler2D uvAnimationMaskTexture;
uniform mat3 uvAnimationMaskTextureUvTransform;
#endif
uniform float uvAnimationScrollXOffset;
uniform float uvAnimationScrollYOffset;
uniform float uvAnimationRotationPhase;

// ── uniforms: base map ────────────────────────────────────────────
#ifdef USE_MAP
uniform sampler2D map;
#endif

// ── uniforms: alpha test ──────────────────────────────────────────
#ifdef ALPHATEST
uniform float alphaCutoff;
#endif

// ── ambient & camera ──────────────────────────────────────────────
uniform vec3 vAmbientColor;
uniform vec3 vEyePosition;

// ── lights ────────────────────────────────────────────────────────
// Babylon's `lightFragmentDeclaration` chunk is templated on `{X}`
// and only expands inside Standard/PBRMaterial's own preprocessor;
// ShaderMaterial does NOT auto-expand it. We therefore declare the
// per-light uniforms by hand, gated on the `LIGHT{X}` defines that
// `MToonMaterial._refreshDefines` emits when a light is bound.
#ifdef LIGHT0
uniform vec4 vLightData0;
uniform vec4 vLightDiffuse0;
uniform vec4 vLightDirection0;
#endif
#ifdef LIGHT1
uniform vec4 vLightData1;
uniform vec4 vLightDiffuse1;
uniform vec4 vLightDirection1;
#endif
#ifdef LIGHT2
uniform vec4 vLightData2;
uniform vec4 vLightDiffuse2;
uniform vec4 vLightDirection2;
#endif
#ifdef LIGHT3
uniform vec4 vLightData3;
uniform vec4 vLightDiffuse3;
uniform vec4 vLightDirection3;
#endif

// ── MToon helpers (engine-agnostic) ───────────────────────────────
// Babylon's auto-injected preamble (`helperFunctions` etc.) defines
// `RECIPROCAL_PI` already in PBR pipelines but NOT for plain
// ShaderMaterial — so a self-contained constant is the right move
// here, just guarded so we don't clash with future auto-injects.
#ifndef RECIPROCAL_PI
#define RECIPROCAL_PI 0.31830988618
#endif

vec3 BRDF_Lambert(vec3 diffuseColor) {
  return RECIPROCAL_PI * diffuseColor;
}

float linearstep(float a, float b, float t) {
  return clamp((t - a) / (b - a), 0.0, 1.0);
}

float getShading(float dotNL, float shadow, float shadingShift) {
  float shading = dotNL + shadingShift;
  shading = linearstep(-1.0 + shadingToonyFactor, 1.0 - shadingToonyFactor, shading);
  return shading * shadow;
}

vec3 getDiffuse(vec3 diffuseColor, vec3 shadeColor, float shading, vec3 lightColor) {
#ifdef DEBUG_LITSHADERATE
  return BRDF_Lambert(shading * lightColor);
#endif
  vec3 col = lightColor * BRDF_Lambert(mix(shadeColor, diffuseColor, shading));
  return col;
}

void main() {
#ifdef OUTLINE
  // Outline pass: cull front faces in the fragment stage. We can't
  // rely on Babylon's `sideOrientation = ClockWiseSideOrientation`
  // for the cloned outline mesh — under `useRightHandedSystem=true`
  // the property reads back as `null` after assignment, leaving GL
  // with the scene-default winding and rendering both faces. Using
  // `gl_FrontFacing` here side-steps that entirely: the cloned mesh
  // shares geometry with the host, so its front faces are the ones
  // we want to drop, leaving only the back-face silhouette ring.
  if (gl_FrontFacing) discard;
#endif

  // ─── UV / UV-animation ─────────────────────────────────────────
  vec2 uv = vec2(0.5);
#ifdef MTOON_USE_UV
  uv = vMainUv;

  float uvAnimMask = 1.0;
  #ifdef USE_UVANIMATIONMASKTEXTURE
  vec2 maskUv = (uvAnimationMaskTextureUvTransform * vec3(uv, 1.0)).xy;
  uvAnimMask = texture2D(uvAnimationMaskTexture, maskUv).b;
  #endif

  float c = cos(uvAnimationRotationPhase * uvAnimMask);
  float s = sin(uvAnimationRotationPhase * uvAnimMask);
  uv = mat2(c, -s, s, c) * (uv - 0.5) + 0.5;
  uv += vec2(uvAnimationScrollXOffset, uvAnimationScrollYOffset) * uvAnimMask;
#endif

#ifdef DEBUG_UV
  gl_FragColor = vec4(uv, 0.0, 1.0);
  return;
#endif

  // ─── Diffuse base color ────────────────────────────────────────
  vec4 diffuseColor = vec4(litFactor, opacity);
#ifdef USE_MAP
  diffuseColor *= texture2D(map, uv);
#endif
#ifdef VERTEXCOLOR
  diffuseColor.rgb *= vColor.rgb;
#endif

#ifdef ALPHATEST
  if (diffuseColor.a < alphaCutoff) discard;
#endif

  // ─── Normal ────────────────────────────────────────────────────
  vec3 normal = normalize(vNormalW);

  // (Normal map omitted in Phase A.1; falls under TODO. Babylon's
  // `bumpFragment` chunk would slot in here once we wire tangents.)

#ifdef DEBUG_NORMAL
  gl_FragColor = vec4(0.5 + 0.5 * normal, 1.0);
  return;
#endif

#ifdef DEBUG_UNLIT
  // Bypass the toon-shading + per-light loop and dump the base
  // diffuse (litFactor * baseColorTexture). Useful for isolating
  // texture / litFactor differences from lighting differences.
  vec3 unlitCol = litFactor;
  #ifdef USE_MAP
  unlitCol *= texture2D(map, vMainUv).rgb;
  #endif
  // Apply the same gamma the lit path applies, so unlit pixel
  // values can be compared directly against three's sRGB output.
  unlitCol = pow(unlitCol, vec3(1.0 / 2.2));
  gl_FragColor = vec4(unlitCol, 1.0);
  return;
#endif

#ifdef DEBUG_DOTNL
  // Show dotNL of the FIRST direct light only, encoded as
  // R = max(dotNL, 0), G = max(-dotNL, 0), B = 0. So lit (front of
  // light) → red, away from light → green, perpendicular → black.
  #ifdef LIGHT0
  {
    vec3 lightDir;
    if (vLightData0.w == 0.0) {
      lightDir = normalize(vLightData0.xyz - vPositionW);
    } else {
      lightDir = normalize(-vLightData0.xyz);
    }
    vec3 N = normalize(vNormalW);
    float d = dot(N, lightDir);
    gl_FragColor = vec4(max(d, 0.0), max(-d, 0.0), 0.0, 1.0);
  }
  #else
    gl_FragColor = vec4(0.0, 0.0, 1.0, 1.0);
  #endif
  return;
#endif

  // ─── MToon material data ──────────────────────────────────────
  vec3 mtoonShadeColor = shadeColorFactor;
#ifdef USE_SHADEMULTIPLYTEXTURE
  vec2 shadeUv = (shadeMultiplyTextureUvTransform * vec3(uv, 1.0)).xy;
  mtoonShadeColor *= texture2D(shadeMultiplyTexture, shadeUv).rgb;
#endif
#ifdef VERTEXCOLOR
  mtoonShadeColor *= vColor.rgb;
#endif

  float mtoonShadingShift = shadingShiftFactor;
#ifdef USE_SHADINGSHIFTTEXTURE
  vec2 shiftUv = (shadingShiftTextureUvTransform * vec3(uv, 1.0)).xy;
  mtoonShadingShift += texture2D(shadingShiftTexture, shiftUv).r * shadingShiftTextureScale;
#endif

  // ─── Per-light loop ────────────────────────────────────────────
  // Babylon injects `vLightData{X}`, `vLightDiffuse{X}`, etc. for
  // each LIGHT{X} define. We unroll up to 4 lights here; matches
  // Babylon's `maxSimultaneousLights` default.
  vec3 directDiffuse = vec3(0.0);
  vec3 directRimAccumulator = vec3(0.0);

#ifdef LIGHT0
  {
    vec3 lightDir;
    vec3 lightCol = vLightDiffuse0.rgb;
    if (vLightData0.w == 0.0) {
      // Positional light — direction is from surface to light.
      vec3 toLight = vLightData0.xyz - vPositionW;
      lightDir = normalize(toLight);
    } else {
      // Directional — vLightData.xyz already points toward light.
      lightDir = normalize(-vLightData0.xyz);
    }
    float dotNL = clamp(dot(normal, lightDir), -1.0, 1.0);
    directRimAccumulator += lightCol;
    float shading = getShading(dotNL, 1.0, mtoonShadingShift);
    directDiffuse += getDiffuse(diffuseColor.rgb, mtoonShadeColor, shading, lightCol);
  }
#endif

#ifdef LIGHT1
  {
    vec3 lightDir;
    vec3 lightCol = vLightDiffuse1.rgb;
    if (vLightData1.w == 0.0) {
      lightDir = normalize(vLightData1.xyz - vPositionW);
    } else {
      lightDir = normalize(-vLightData1.xyz);
    }
    float dotNL = clamp(dot(normal, lightDir), -1.0, 1.0);
    directRimAccumulator += lightCol;
    float shading = getShading(dotNL, 1.0, mtoonShadingShift);
    directDiffuse += getDiffuse(diffuseColor.rgb, mtoonShadeColor, shading, lightCol);
  }
#endif

#ifdef LIGHT2
  {
    vec3 lightDir;
    vec3 lightCol = vLightDiffuse2.rgb;
    if (vLightData2.w == 0.0) {
      lightDir = normalize(vLightData2.xyz - vPositionW);
    } else {
      lightDir = normalize(-vLightData2.xyz);
    }
    float dotNL = clamp(dot(normal, lightDir), -1.0, 1.0);
    directRimAccumulator += lightCol;
    float shading = getShading(dotNL, 1.0, mtoonShadingShift);
    directDiffuse += getDiffuse(diffuseColor.rgb, mtoonShadeColor, shading, lightCol);
  }
#endif

#ifdef LIGHT3
  {
    vec3 lightDir;
    vec3 lightCol = vLightDiffuse3.rgb;
    if (vLightData3.w == 0.0) {
      lightDir = normalize(vLightData3.xyz - vPositionW);
    } else {
      lightDir = normalize(-vLightData3.xyz);
    }
    float dotNL = clamp(dot(normal, lightDir), -1.0, 1.0);
    directRimAccumulator += lightCol;
    float shading = getShading(dotNL, 1.0, mtoonShadingShift);
    directDiffuse += getDiffuse(diffuseColor.rgb, mtoonShadeColor, shading, lightCol);
  }
#endif

  // ─── Indirect / ambient diffuse ────────────────────────────────
  // Mirrors three-vrm's `RE_IndirectDiffuse_MToon`:
  //   reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert(diffuseColor)
  // where `irradiance = ambientLightColor + Σ hemi`. The CPU folds
  // hemi + scene.ambientColor into `vAmbientColor`, so this matches
  // three's irradiance scale; `BRDF_Lambert` then divides by π just
  // like three's pipeline.
  vec3 indirectDiffuse = vAmbientColor * BRDF_Lambert(diffuseColor.rgb);

  vec3 col = directDiffuse + indirectDiffuse;

#ifdef DEBUG_LITSHADERATE
  gl_FragColor = vec4(col, diffuseColor.a);
  return;
#endif

  // ─── Rim lighting ──────────────────────────────────────────────
  vec3 viewDir = normalize(vViewPosition);
  vec3 rimMix = mix(vec3(1.0), directRimAccumulator / 3.14159265, rimLightingMixFactor);

  vec3 rim = parametricRimColorFactor *
             pow(clamp(1.0 - dot(viewDir, normal) + parametricRimLiftFactor, 0.0, 1.0),
                 parametricRimFresnelPowerFactor);

#ifdef USE_MATCAPTEXTURE
  {
    vec3 x = normalize(vec3(viewDir.z, 0.0, -viewDir.x));
    vec3 y = cross(viewDir, x);
    vec2 sphereUv = 0.5 + 0.5 * vec2(dot(x, normal), -dot(y, normal));
    sphereUv = (matcapTextureUvTransform * vec3(sphereUv, 1.0)).xy;
    rim += matcapFactor * texture2D(matcapTexture, sphereUv).rgb;
  }
#endif

#ifdef USE_RIMMULTIPLYTEXTURE
  {
    vec2 rimUv = (rimMultiplyTextureUvTransform * vec3(uv, 1.0)).xy;
    rim *= texture2D(rimMultiplyTexture, rimUv).rgb;
  }
#endif

  col += rimMix * rim;

  // ─── Emissive ──────────────────────────────────────────────────
  vec3 emissiveCol = emissive * emissiveIntensity;
#ifdef USE_EMISSIVEMAP
  vec2 emissiveUv = (emissiveMapUvTransform * vec3(uv, 1.0)).xy;
  emissiveCol *= texture2D(emissiveMap, emissiveUv).rgb;
#endif
  col += emissiveCol;

  // ─── Outline pass override ─────────────────────────────────────
#ifdef OUTLINE
  col = outlineColorFactor * mix(vec3(1.0), col, outlineLightingMixFactor);
#endif

#ifdef OPAQUE
  diffuseColor.a = 1.0;
#endif

  // Linear → sRGB. Babylon's ShaderMaterial doesn't go through the
  // image-processing post stack, so we encode here. Mirrors three's
  // `renderer.outputColorSpace = SRGBColorSpace` default.
  col = pow(col, vec3(1.0 / 2.2));

  gl_FragColor = vec4(col, diffuseColor.a);
}
