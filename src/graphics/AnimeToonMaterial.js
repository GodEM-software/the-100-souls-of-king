import * as THREE from 'three';

let cached3StepGradient = null;

/**
 * Generates a crisp 3-step NearestFilter DataTexture ramp for anime cel-shading:
 * shadow band (115) -> midtone band (192) -> sunlit highlight band (255).
 */
export function getCrispToonGradientMap() {
  if (cached3StepGradient) {
    return cached3StepGradient;
  }

  const steps = [115, 192, 255];
  const data = new Uint8Array(steps.length * 4);
  for (let i = 0; i < steps.length; i++) {
    const v = steps[i];
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }

  const texture = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  cached3StepGradient = texture;
  return texture;
}

/**
 * Custom Anime Cel-Shaded Material built on Three.js's MeshToonMaterial pipeline
 * supporting skeletal SkinnedMesh animations, diffuse textures, and vertex colors,
 * enhanced with:
 * - Warm rose/purple shadow tint (preventing muddy grey shadows)
 * - Crisp anime specular highlight band (hair/metal/cloth sheen)
 * - Directional Fresnel rim light biased toward key light
 */
export function createAnimeToonMaterial({
  color = '#ffffff',
  map = null,
  vertexColors = false,
  transparent = false,
  opacity = 1,
  emissive = '#000000',
  emissiveIntensity = 0,
  rimColor = '#fff1c9',
  rimStrength = 0.42,
  shadowTint = '#6b2956',
  shadowTintMix = 0.22,
  specularStrength = 0.25,
  side = THREE.FrontSide,
} = {}) {
  const mat = new THREE.MeshToonMaterial({
    color: color instanceof THREE.Color ? color : new THREE.Color(color),
    map,
    vertexColors,
    gradientMap: getCrispToonGradientMap(),
    transparent,
    opacity,
    emissive: emissive instanceof THREE.Color ? emissive : new THREE.Color(emissive),
    emissiveIntensity,
    side,
  });

  const rimCol = new THREE.Color(rimColor);
  const shCol = new THREE.Color(shadowTint);
  const keyDir = new THREE.Vector3(0.55, 0.72, 0.42).normalize();

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: rimCol };
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.uniforms.uShadowTint = { value: shCol };
    shader.uniforms.uShadowTintMix = { value: shadowTintMix };
    shader.uniforms.uSpecularStrength = { value: specularStrength };
    shader.uniforms.uKeyDir = { value: keyDir };

    shader.fragmentShader =
      `
      uniform vec3 uRimColor;
      uniform float uRimStrength;
      uniform vec3 uShadowTint;
      uniform float uShadowTintMix;
      uniform float uSpecularStrength;
      uniform vec3 uKeyDir;
      ` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        // Warm rose/purple shadow shift so shaded skin & cloth never look muddy grey
        float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
        float shadowFactor = 1.0 - smoothstep(0.16, 0.52, lum);
        gl_FragColor.rgb = mix(
          gl_FragColor.rgb,
          gl_FragColor.rgb * vec3(1.02, 0.92, 1.04) + uShadowTint * 0.36,
          shadowFactor * uShadowTintMix
        );

        vec3 rNorm = normalize(vNormal);
        vec3 rView = normalize(vViewPosition);

        // Crisp stepped anime specular highlight (hair/armor sheen)
        if (uSpecularStrength > 0.001) {
          vec3 halfVec = normalize(uKeyDir + rView);
          float specDot = max(dot(rNorm, halfVec), 0.0);
          float specStep = smoothstep(0.90, 0.94, specDot);
          gl_FragColor.rgb += vec3(1.0, 0.97, 0.88) * specStep * uSpecularStrength;
        }

        // Directional Fresnel rim lighting biased upward/sunward so silhouettes pop
        if (uRimStrength > 0.001) {
          float fresnel = 1.0 - max(dot(rNorm, rView), 0.0);
          float rimBand = smoothstep(0.56, 0.82, fresnel);
          float dirBias = 0.45 + 0.55 * max(dot(rNorm, uKeyDir), 0.0);
          gl_FragColor.rgb += uRimColor * rimBand * dirBias * uRimStrength;
        }
        #include <dithering_fragment>
        `,
      );
  };

  mat.customProgramCacheKey = () =>
    `anime-toon-v2-${rimCol.getHexString()}-${rimStrength.toFixed(2)}-${shCol.getHexString()}-${specularStrength.toFixed(2)}`;

  return mat;
}
