import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ProceduralRock } from '../components/ProceduralMeshes';
import { ROCK_PROPS, TREE_PROPS } from '../data/worldProps';
import { liveInputState, useGameStore } from '../store/useGameStore';
import {
  chunkHash,
  createSeededRng,
  getDirtPathWeight,
  getIslandHeight,
  getStonePlazaWeight,
  LAGOON_CENTER,
  sampleTerrainColor,
  WATER_LEVEL,
} from '../utils/terrain';
import { AnimeFluffyTree } from './AnimeFoliage';
import { createAnimeToonMaterial, getCrispToonGradientMap } from './AnimeToonMaterial';

export const CHUNK_SIZE = 36;
const CHUNK_SEGMENTS = 18;
const VIEW_RADIUS = 4; // 9x9 = 81 chunks (324m x 324m continuously streamed around player)
const GRASS_RADIUS = 3; // 7x7 chunks around player render instanced grass + wildflowers
const GRASS_PER_CHUNK = 220;
const FLOWERS_PER_CHUNK = 16;

function buildChunkTerrainGeometry(cx, cz) {
  const step = CHUNK_SIZE / CHUNK_SEGMENTS;
  const startX = cx * CHUNK_SIZE;
  const startZ = cz * CHUNK_SIZE;

  const verts = [];
  const colors = [];
  const tmpColor = new THREE.Color();

  let minH = Infinity;

  const pushVertex = (lx, lz) => {
    const wx = startX + lx;
    const wz = startZ + lz;
    let vy = getIslandHeight(wx, wz);
    // Sink chunk terrain cleanly beneath Scorched Square & stone bridge to eliminate Z-fighting
    if (Math.hypot(wx, wz + 76) < 20.6 || (wz <= -41.5 && wz >= -62 && Math.abs(wx) < 6.4)) {
      vy -= 0.35;
    }
    if (vy < minH) minH = vy;
    verts.push(lx, vy, lz);
    sampleTerrainColor(wx, wz, getIslandHeight(wx, wz), tmpColor);
    colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
  };

  for (let gz = 0; gz < CHUNK_SEGMENTS; gz++) {
    for (let gx = 0; gx < CHUNK_SEGMENTS; gx++) {
      const x0 = gx * step;
      const x1 = x0 + step;
      const z0 = gz * step;
      const z1 = z0 + step;

      if ((gx + gz) % 2 === 0) {
        pushVertex(x0, z0);
        pushVertex(x0, z1);
        pushVertex(x1, z0);

        pushVertex(x1, z0);
        pushVertex(x0, z1);
        pushVertex(x1, z1);
      } else {
        pushVertex(x0, z0);
        pushVertex(x0, z1);
        pushVertex(x1, z1);

        pushVertex(x0, z0);
        pushVertex(x1, z1);
        pushVertex(x1, z0);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  return { geometry: geo, hasWater: minH < WATER_LEVEL - 0.04 };
}

function buildChunkWaterGeometry(cx, cz) {
  const segs = 18;
  const geo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, segs, segs);
  geo.rotateX(-Math.PI / 2);
  geo.translate(CHUNK_SIZE * 0.5, 0, CHUNK_SIZE * 0.5);

  const posAttr = geo.attributes.position;
  const depthArray = new Float32Array(posAttr.count);
  const startX = cx * CHUNK_SIZE;
  const startZ = cz * CHUNK_SIZE;

  for (let i = 0; i < posAttr.count; i++) {
    const wx = startX + posAttr.getX(i);
    const wz = startZ + posAttr.getZ(i);
    depthArray[i] = WATER_LEVEL - getIslandHeight(wx, wz);
  }

  geo.setAttribute('aDepth', new THREE.BufferAttribute(depthArray, 1));
  return geo;
}

function buildChunkFoliageData(cx, cz) {
  const rng = createSeededRng(chunkHash(cx, cz, 709));
  const startX = cx * CHUNK_SIZE;
  const startZ = cz * CHUNK_SIZE;

  const dummy = new THREE.Object3D();
  const tmpCol = new THREE.Color();

  const grassMatrices = [];
  const grassColors = [];

  for (let i = 0; i < GRASS_PER_CHUNK * 2 && grassMatrices.length < GRASS_PER_CHUNK; i++) {
    const lx = rng() * CHUNK_SIZE;
    const lz = rng() * CHUNK_SIZE;
    const wx = startX + lx;
    const wz = startZ + lz;

    // Keep Boss Scorched Square, bridge, dirt paths, stone plaza & water clear of grass
    if (Math.hypot(wx, wz + 76) < 22) continue;
    if (wz <= -42 && wz >= -62 && Math.abs(wx) < 7.2) continue;
    if (getDirtPathWeight(wx, wz) > 0.25 || getStonePlazaWeight(wx, wz) > 0.2) continue;
    const wy = getIslandHeight(wx, wz);
    if (wy < WATER_LEVEL + 0.18) continue;

    dummy.position.set(lx, wy - 0.04, lz);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    const s = 0.72 + rng() * 0.82;
    dummy.scale.set(s, 0.48 + rng() * 1.35, s);
    dummy.updateMatrix();
    grassMatrices.push(dummy.matrix.clone());

    sampleTerrainColor(wx, wz, wy, tmpCol);
    tmpCol.offsetHSL((rng() - 0.5) * 0.02, 0.02, (rng() - 0.5) * 0.04);
    grassColors.push(tmpCol.clone());
  }

  // Extra dense grass tuft clusters ringing the outer courtyard stone border & 4 pillar bases
  if (Math.abs(cx) <= 1 && Math.abs(cz) <= 1) {
    const pushExtraTuft = (wx, wz, scaleYMin, scaleYMax) => {
      if (wx < startX || wx >= startX + CHUNK_SIZE || wz < startZ || wz >= startZ + CHUNK_SIZE) return;
      const wy = getIslandHeight(wx, wz);
      if (wy < WATER_LEVEL + 0.16) return;
      dummy.position.set(wx - startX, wy - 0.04, wz - startZ);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      const sx = 0.8 + rng() * 0.7;
      dummy.scale.set(sx, scaleYMin + rng() * (scaleYMax - scaleYMin), sx);
      dummy.updateMatrix();
      grassMatrices.push(dummy.matrix.clone());
      sampleTerrainColor(wx, wz, wy, tmpCol);
      tmpCol.offsetHSL(0, 0.03, (rng() - 0.5) * 0.04);
      grassColors.push(tmpCol.clone());
    };

    // Ring along outer stone courtyard border (r = 14.1..16.2)
    for (let k = 0; k < 140; k++) {
      const a = (k / 140) * Math.PI * 2 + rng() * 0.04;
      const r = 14.15 + rng() * 2.1;
      const wx = Math.cos(a) * r;
      const wz = Math.sin(a) * r;
      if (getDirtPathWeight(wx, wz) > 0.25) continue;
      pushExtraTuft(wx, wz, 0.65, 1.65);
    }

    // Lush tufts hugging the 4 courtyard pillar bases (r = 13.5, diagonal corners)
    for (let p = 0; p < 4; p++) {
      const pa = (p * Math.PI) / 2 + Math.PI / 4;
      const px = Math.cos(pa) * 13.5;
      const pz = Math.sin(pa) * 13.5;
      for (let t = 0; t < 18; t++) {
        const ta = rng() * Math.PI * 2;
        const tr = 0.95 + rng() * 1.15;
        pushExtraTuft(px + Math.cos(ta) * tr, pz + Math.sin(ta) * tr, 0.75, 1.75);
      }
    }
  }

  const flowerPalette = [
    new THREE.Color('#fde047'),
    new THREE.Color('#fb7185'),
    new THREE.Color('#c084fc'),
    new THREE.Color('#fffbeb'),
  ];
  const flowerMatrices = [];
  const flowerColors = [];

  for (let i = 0; i < FLOWERS_PER_CHUNK * 3 && flowerMatrices.length < FLOWERS_PER_CHUNK; i++) {
    const lx = rng() * CHUNK_SIZE;
    const lz = rng() * CHUNK_SIZE;
    const wx = startX + lx;
    const wz = startZ + lz;

    if (Math.hypot(wx, wz + 76) < 22) continue;
    if (wz <= -42 && wz >= -62 && Math.abs(wx) < 7.2) continue;
    if (getDirtPathWeight(wx, wz) > 0.2 || getStonePlazaWeight(wx, wz) > 0.2) continue;
    const wy = getIslandHeight(wx, wz);
    if (wy < WATER_LEVEL + 0.2) continue;

    dummy.position.set(lx, wy, lz);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.setScalar(0.8 + rng() * 0.65);
    dummy.updateMatrix();
    flowerMatrices.push(dummy.matrix.clone());
    flowerColors.push(flowerPalette[Math.floor(rng() * flowerPalette.length)]);
  }

  // Deterministic trees & rocks beyond the Origin Sanctuary
  const trees = [];
  const rocks = [];
  const treeCount = 1 + Math.floor(rng() * 2.5);

  for (let i = 0; i < treeCount; i++) {
    const lx = 3 + rng() * (CHUNK_SIZE - 6);
    const lz = 3 + rng() * (CHUNK_SIZE - 6);
    const wx = startX + lx;
    const wz = startZ + lz;
    if (Math.hypot(wx, wz) < 50) continue; // Origin Sanctuary uses TREE_PROPS
    if (Math.hypot(wx, wz + 76) < 24) continue;
    if (wz <= -40 && wz >= -64 && Math.abs(wx) < 9.5) continue;
    if (getDirtPathWeight(wx, wz) > 0.25) continue;
    const wy = getIslandHeight(wx, wz);
    if (wy < WATER_LEVEL + 0.25) continue;

    trees.push({
      id: `chunk-tree-${cx}-${cz}-${i}`,
      wx,
      wz,
      lx,
      lz,
      y: wy,
      scale: 0.95 + rng() * 0.5,
      rotY: rng() * Math.PI * 2,
    });
  }

  const rockCount = Math.floor(rng() * 2.2);
  for (let i = 0; i < rockCount; i++) {
    const lx = 2.5 + rng() * (CHUNK_SIZE - 5);
    const lz = 2.5 + rng() * (CHUNK_SIZE - 5);
    const wx = startX + lx;
    const wz = startZ + lz;
    if (Math.hypot(wx, wz) < 50) continue;
    if (Math.hypot(wx, wz + 76) < 23) continue;
    if (wz <= -40 && wz >= -64 && Math.abs(wx) < 9) continue;
    const wy = getIslandHeight(wx, wz);
    if (wy < WATER_LEVEL + 0.1) continue;

    rocks.push({
      id: `chunk-rock-${cx}-${cz}-${i}`,
      lx,
      lz,
      y: wy,
      scale: 0.9 + rng() * 0.75,
      rotY: rng() * Math.PI * 2,
    });
  }

  return { grassMatrices, grassColors, flowerMatrices, flowerColors, trees, rocks };
}

function TreeFlameOverlay({ burnUntil, scale }) {
  const flamesRef = useRef();
  const [burning, setBurning] = useState(() => Boolean(burnUntil && burnUntil > Date.now()));

  useFrame((state) => {
    const isNow = Boolean(burnUntil && burnUntil > Date.now());
    if (isNow !== burning) setBurning(isNow);
    if (!isNow || !flamesRef.current) return;
    const t = state.clock.elapsedTime;
    flamesRef.current.children.forEach((child, idx) => {
      const flicker = 0.85 + Math.sin(t * 14 + idx * 1.9) * 0.25;
      child.scale.set(flicker, 0.9 + Math.cos(t * 11 + idx) * 0.3, flicker);
      child.rotation.y = t * (idx % 2 === 0 ? 2.5 : -2.5);
    });
  });

  if (!burning) return null;

  return (
    <group ref={flamesRef} scale={scale}>
      <mesh position={[0, 2.5, 0]}>
        <coneGeometry args={[1.45, 3.6, 7]} />
        <meshBasicMaterial color="#f97316" transparent opacity={0.78} toneMapped={false} />
      </mesh>
      <mesh position={[0.45, 3.2, 0.35]}>
        <coneGeometry args={[0.95, 2.7, 6]} />
        <meshBasicMaterial color="#fde047" transparent opacity={0.85} toneMapped={false} />
      </mesh>
      <mesh position={[-0.45, 3.0, -0.35]}>
        <coneGeometry args={[1.05, 2.9, 6]} />
        <meshBasicMaterial color="#ef4444" transparent opacity={0.75} toneMapped={false} />
      </mesh>
    </group>
  );
}

function ChunkFoliageInstances({
  grassGeometry,
  grassMaterial,
  stemGeometry,
  stemMaterial,
  flowerGeometry,
  flowerMaterial,
  foliage,
}) {
  const grassRef = useRef();
  const stemRef = useRef();
  const flowerRef = useRef();

  useLayoutEffect(() => {
    if (grassRef.current && foliage.grassMatrices.length > 0) {
      foliage.grassMatrices.forEach((m, i) => {
        grassRef.current.setMatrixAt(i, m);
        grassRef.current.setColorAt(i, foliage.grassColors[i]);
      });
      grassRef.current.instanceMatrix.needsUpdate = true;
      if (grassRef.current.instanceColor) grassRef.current.instanceColor.needsUpdate = true;
    }
    if (foliage.flowerMatrices.length > 0) {
      if (stemRef.current) {
        foliage.flowerMatrices.forEach((m, i) => {
          stemRef.current.setMatrixAt(i, m);
        });
        stemRef.current.instanceMatrix.needsUpdate = true;
      }
      if (flowerRef.current) {
        foliage.flowerMatrices.forEach((m, i) => {
          flowerRef.current.setMatrixAt(i, m);
          flowerRef.current.setColorAt(i, foliage.flowerColors[i]);
        });
        flowerRef.current.instanceMatrix.needsUpdate = true;
        if (flowerRef.current.instanceColor) flowerRef.current.instanceColor.needsUpdate = true;
      }
    }
  }, [foliage]);

  return (
    <>
      {foliage.grassMatrices.length > 0 && (
        <instancedMesh
          ref={grassRef}
          args={[grassGeometry, grassMaterial, foliage.grassMatrices.length]}
          receiveShadow
        />
      )}
      {foliage.flowerMatrices.length > 0 && (
        <>
          <instancedMesh
            ref={stemRef}
            args={[stemGeometry, stemMaterial, foliage.flowerMatrices.length]}
          />
          <instancedMesh
            ref={flowerRef}
            args={[flowerGeometry, flowerMaterial, foliage.flowerMatrices.length]}
          />
        </>
      )}
    </>
  );
}

/**
 * Streams endless 36m x 36m cel-shaded terrain chunks, toon water lagoons,
 * wind-swaying grass & wildflowers, fluffy trees, and rocks infinitely around King Saran.
 */
export function InfiniteWorldChunks({ isCrimsonSky = false }) {
  const burningTrees = useGameStore((s) => s.burningTrees);

  const timeUniform = useMemo(() => ({ value: 0 }), []);
  const playerUniform = useMemo(() => ({ value: new THREE.Vector3(0, 0, 14) }), []);
  const crimsonUniform = useMemo(() => ({ value: 0 }), []);

  const {
    terrainMaterial,
    waterMaterial,
    grassGeometry,
    grassMaterial,
    stemGeometry,
    stemMaterial,
    flowerGeometry,
    flowerMaterial,
    gradientMap,
  } = useMemo(() => {
    const grad = getCrispToonGradientMap();
    const tMat = createAnimeToonMaterial({
      vertexColors: true,
      rimStrength: 0.06,
      shadowTint: '#7a453b',
      shadowTintMix: 0.16,
    });

    const wMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: timeUniform,
        uCrimsonMix: crimsonUniform,
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `
        attribute float aDepth;
        uniform float uTime;
        varying float vDepth;
        varying vec3 vWorldPos;

        void main() {
          vDepth = aDepth;
          vec3 pos = position;
          float ripple = sin(pos.x * 1.4 + uTime * 2.0) * cos(pos.z * 1.4 - uTime * 1.6);
          pos.y += ripple * 0.025 * smoothstep(0.0, 0.35, max(0.0, aDepth));
          vec4 wp = modelMatrix * vec4(pos, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uCrimsonMix;
        varying float vDepth;
        varying vec3 vWorldPos;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        void main() {
          if (vDepth <= 0.004) discard;

          vec3 shallowDay = vec3(0.42, 0.96, 0.93);
          vec3 deepDay = vec3(0.03, 0.58, 0.72);
          vec3 shallowBoss = vec3(0.95, 0.45, 0.42);
          vec3 deepBoss = vec3(0.36, 0.07, 0.14);

          vec3 shallowCol = mix(shallowDay, shallowBoss, uCrimsonMix);
          vec3 deepCol = mix(deepDay, deepBoss, uCrimsonMix);

          float dNorm = clamp(vDepth / 0.92, 0.0, 1.0);
          float celDepth = floor(dNorm * 3.0 + 0.35) / 3.0;
          vec3 waterCol = mix(shallowCol, deepCol, celDepth);

          // Animated cel-shaded white shoreline foam rings tracing pools, walkways & riverbanks
          float shoreBand = 1.0 - smoothstep(0.015, 0.42, vDepth);
          float foamWave = sin(vDepth * 28.0 - uTime * 3.0 + sin(vWorldPos.x * 0.85 + vWorldPos.z * 0.85));
          float foamLine = step(0.14, shoreBand) * step(0.12, foamWave + shoreBand * 0.72);
          float outerRimFoam = step(0.004, vDepth) * (1.0 - step(0.11, vDepth));
          float foam = max(foamLine, outerRimFoam);

          // Crisp tiny circular/star water sparkles instead of square grid blocks
          vec2 scaledUv = vWorldPos.xz * 3.4 + vec2(uTime * 0.3, -uTime * 0.22);
          vec2 cell = floor(scaledUv);
          vec2 localUv = fract(scaledUv) - 0.5;
          float rnd = hash21(cell);
          float sparklePhase = max(0.0, sin(uTime * 4.5 + rnd * 40.0));
          float glintShape = smoothstep(0.24, 0.04, length(localUv));
          float sparkle = step(0.955, rnd) * pow(sparklePhase, 2.0) * glintShape * step(0.12, vDepth);

          vec3 finalCol = mix(waterCol, vec3(0.98, 0.99, 1.0), clamp(foam * 0.92 + sparkle, 0.0, 1.0));
          float alpha = mix(0.78, 0.93, dNorm);
          alpha = max(alpha, foam * 0.96);

          gl_FragColor = vec4(finalCol, alpha);
        }
      `,
    });

    const gPos = new Float32Array([
      -0.085, 0, 0,
      0.085, 0, 0,
      -0.045, 0.46, 0.02,

      0.085, 0, 0,
      0.045, 0.46, 0.02,
      -0.045, 0.46, 0.02,

      -0.045, 0.46, 0.02,
      0.045, 0.46, 0.02,
      0, 0.94, 0.09,
    ]);
    const gGeo = new THREE.BufferGeometry();
    gGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
    // Tilt vertex normals upward so grass blades receive the same sunlit illumination as the terrain floor
    const upNorm = new THREE.Vector3(0, 0.94, 0.34).normalize();
    const gNorms = new Float32Array(gPos.length);
    for (let i = 0; i < gPos.length; i += 3) {
      gNorms[i] = upNorm.x;
      gNorms[i + 1] = upNorm.y;
      gNorms[i + 2] = upNorm.z;
    }
    gGeo.setAttribute('normal', new THREE.BufferAttribute(gNorms, 3));

    const gMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: grad,
      side: THREE.DoubleSide,
    });
    gMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = timeUniform;
      shader.uniforms.uPlayerPos = playerUniform;
      shader.vertexShader =
        `
        uniform float uTime;
        uniform vec3 uPlayerPos;
        varying float vBladeHeight;
        ` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vBladeHeight = clamp(position.y / 0.94, 0.0, 1.0);
          #ifdef USE_INSTANCING
            vec4 grassOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            float tip = vBladeHeight * vBladeHeight;
            float gustA = sin(uTime * 2.2 + grassOrigin.x * 0.24 + grassOrigin.z * 0.19);
            float gustB = sin(uTime * 3.8 - grassOrigin.x * 0.48 + grassOrigin.z * 0.36);
            float sway = (gustA * 0.24 + gustB * 0.08) * tip;
            transformed.x += sway;
            transformed.z += sway * 0.45;

            vec2 toGrass = grassOrigin.xz - uPlayerPos.xz;
            float pDist = length(toGrass);
            if (pDist < 2.2 && pDist > 0.01) {
              float push = (1.0 - pDist / 2.2) * 0.55 * tip;
              vec2 pushDir = normalize(toGrass);
              transformed.x += pushDir.x * push;
              transformed.z += pushDir.y * push;
            }
          #endif`,
        );

      shader.fragmentShader =
        `varying float vBladeHeight;\n` +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          // Match ground color seamlessly at roots, warming tips into sunlit chartreuse
          vec3 rootCol = diffuseColor.rgb;
          vec3 tipCol = mix(diffuseColor.rgb, vec3(0.62, 0.96, 0.36), 0.38);
          diffuseColor.rgb = mix(rootCol, tipCol, smoothstep(0.05, 0.95, vBladeHeight));
          `,
        );
    };
    gMat.customProgramCacheKey = () => 'inf-wind-grass-v2';

    // Grounded flower stem (y = -0.02..0.34) + wide low-poly blossom resting on top (y = 0.34)
    const sGeo = new THREE.CylinderGeometry(0.022, 0.032, 0.36, 5);
    sGeo.translate(0, 0.16, 0);
    const sMat = new THREE.MeshToonMaterial({ color: '#2da854', gradientMap: grad });
    sMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = timeUniform;
      shader.vertexShader =
        `uniform float uTime;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec4 fOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            float tip = clamp(position.y / 0.36, 0.0, 1.0);
            float sway = sin(uTime * 2.4 + fOrigin.x * 0.3 + fOrigin.z * 0.25) * 0.12 * tip;
            transformed.x += sway;
            transformed.z += sway * 0.5;
          #endif`,
        );
    };
    sMat.customProgramCacheKey = () => 'inf-flower-stems';

    const fGeo = new THREE.CylinderGeometry(0.16, 0.05, 0.1, 6);
    fGeo.translate(0, 0.35, 0);
    const fMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad });
    fMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = timeUniform;
      shader.vertexShader =
        `uniform float uTime;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec4 fOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            float sway = sin(uTime * 2.4 + fOrigin.x * 0.3 + fOrigin.z * 0.25) * 0.12;
            transformed.x += sway;
            transformed.z += sway * 0.5;
          #endif`,
        );
    };
    fMat.customProgramCacheKey = () => 'inf-flowers-v2';

    return {
      terrainMaterial: tMat,
      waterMaterial: wMat,
      grassGeometry: gGeo,
      grassMaterial: gMat,
      stemGeometry: sGeo,
      stemMaterial: sMat,
      flowerGeometry: fGeo,
      flowerMaterial: fMat,
      gradientMap: grad,
    };
  }, [timeUniform, playerUniform, crimsonUniform]);

  const chunksMapRef = useRef(new Map());
  const centerChunkRef = useRef({ cx: 999999, cz: 999999 });
  const [activeChunks, setActiveChunks] = useState([]);

  const syncChunksAround = (centerCx, centerCz) => {
    const map = chunksMapRef.current;
    const needed = new Set();

    for (let dz = -VIEW_RADIUS; dz <= VIEW_RADIUS; dz++) {
      for (let dx = -VIEW_RADIUS; dx <= VIEW_RADIUS; dx++) {
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        const key = `${cx},${cz}`;
        needed.add(key);

        const wantsFoliage = Math.abs(dx) <= GRASS_RADIUS && Math.abs(dz) <= GRASS_RADIUS;
        let entry = map.get(key);

        if (!entry) {
          const { geometry: terrainGeo, hasWater } = buildChunkTerrainGeometry(cx, cz);
          const waterGeo = hasWater ? buildChunkWaterGeometry(cx, cz) : null;
          const foliage = buildChunkFoliageData(cx, cz);
          entry = {
            key,
            cx,
            cz,
            terrainGeo,
            waterGeo,
            foliage,
            showFoliage: wantsFoliage,
          };
          map.set(key, entry);
        } else {
          entry.showFoliage = wantsFoliage;
        }
      }
    }

    for (const [key, entry] of map.entries()) {
      if (!needed.has(key)) {
        entry.terrainGeo.dispose();
        entry.waterGeo?.dispose();
        map.delete(key);
      }
    }

    // Register dynamic chunk trees + sanctuary trees for Fire Power ignition anywhere
    const allDynamicTrees = [...TREE_PROPS.map((t) => ({ id: t.id, x: t.pos[0], z: t.pos[1], scale: t.scale }))];
    for (const entry of map.values()) {
      for (const tr of entry.foliage.trees) {
        allDynamicTrees.push({ id: tr.id, x: tr.wx, z: tr.wz, scale: tr.scale });
      }
    }
    liveInputState.burnableTrees = allDynamicTrees;

    setActiveChunks(Array.from(map.values()));
  };

  useEffect(() => {
    syncChunksAround(0, 0);
    centerChunkRef.current = { cx: 0, cz: 0 };

    return () => {
      for (const entry of chunksMapRef.current.values()) {
        entry.terrainGeo.dispose();
        entry.waterGeo?.dispose();
      }
      chunksMapRef.current.clear();
      grassGeometry.dispose();
      stemGeometry.dispose();
      flowerGeometry.dispose();
    };
  }, [grassGeometry, stemGeometry, flowerGeometry]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    timeUniform.value = state.clock.elapsedTime;
    crimsonUniform.value = THREE.MathUtils.lerp(
      crimsonUniform.value,
      isCrimsonSky ? 1 : 0,
      1 - Math.exp(-2.2 * dt),
    );

    const [px, py, pz] = liveInputState.playerPositionRef;
    playerUniform.value.set(px, py, pz);

    const cx = Math.floor(px / CHUNK_SIZE);
    const cz = Math.floor(pz / CHUNK_SIZE);
    if (cx !== centerChunkRef.current.cx || cz !== centerChunkRef.current.cz) {
      centerChunkRef.current = { cx, cz };
      syncChunksAround(cx, cz);
    }
  });

  return (
    <group>
      {/* Streamed Infinite Chunks */}
      {activeChunks.map((chunk) => (
        <group key={chunk.key} position={[chunk.cx * CHUNK_SIZE, 0, chunk.cz * CHUNK_SIZE]}>
          <mesh geometry={chunk.terrainGeo} material={terrainMaterial} receiveShadow />
          {chunk.waterGeo && (
            <mesh geometry={chunk.waterGeo} material={waterMaterial} position={[0, WATER_LEVEL, 0]} />
          )}
          {chunk.showFoliage && (
            <ChunkFoliageInstances
              grassGeometry={grassGeometry}
              grassMaterial={grassMaterial}
              stemGeometry={stemGeometry}
              stemMaterial={stemMaterial}
              flowerGeometry={flowerGeometry}
              flowerMaterial={flowerMaterial}
              foliage={chunk.foliage}
            />
          )}

          {/* Dynamic Procedural Fluffy Trees & Rocks beyond Origin Sanctuary */}
          {chunk.foliage.trees.map((tr) => {
            const burnUntil = burningTrees[tr.id];
            const isBurning = Boolean(burnUntil && burnUntil > Date.now());
            return (
              <group key={tr.id} position={[tr.lx, tr.y, tr.lz]} rotation={[0, tr.rotY, 0]}>
                <AnimeFluffyTree scale={tr.scale} isBurning={isBurning} />
                <TreeFlameOverlay burnUntil={burnUntil} scale={tr.scale} />
                <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
                  <circleGeometry args={[1.6 * tr.scale, 14]} />
                  <meshBasicMaterial color="#1f4d2e" transparent opacity={0.3} depthWrite={false} />
                </mesh>
              </group>
            );
          })}

          {chunk.foliage.rocks.map((rk) => (
            <group key={rk.id} position={[rk.lx, rk.y, rk.lz]} rotation={[0, rk.rotY, 0]}>
              <ProceduralRock scale={rk.scale} />
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
                <circleGeometry args={[1.0 * rk.scale, 12]} />
                <meshBasicMaterial color="#1b3d28" transparent opacity={0.28} depthWrite={false} />
              </mesh>
            </group>
          ))}
        </group>
      ))}

      {/* Curated Origin Sanctuary Stone Plaza Rings & Shadow Blobs */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.09, 0]} receiveShadow>
        <ringGeometry args={[5.5, 6.25, 36]} />
        <meshToonMaterial color="#c2baa6" gradientMap={gradientMap} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]} receiveShadow>
        <ringGeometry args={[11.4, 12.35, 48]} />
        <meshToonMaterial color="#ccc4b0" gradientMap={gradientMap} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} receiveShadow>
        <ringGeometry args={[13.6, 14.15, 48]} />
        <meshToonMaterial color="#b5ad98" gradientMap={gradientMap} />
      </mesh>

      {TREE_PROPS.map((t) => {
        const y = getIslandHeight(t.pos[0], t.pos[1]);
        return (
          <group key={`sanc-decal-${t.id}`} position={[t.pos[0], y + 0.03, t.pos[1]]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[1.65 * t.scale, 16]} />
              <meshBasicMaterial color="#1f4d2e" transparent opacity={0.32} depthWrite={false} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
              <ringGeometry args={[0.45 * t.scale, 0.92 * t.scale, 12]} />
              <meshBasicMaterial color="#a67246" transparent opacity={0.45} depthWrite={false} />
            </mesh>
          </group>
        );
      })}

      {ROCK_PROPS.map((r) => {
        const y = getIslandHeight(r.pos[0], r.pos[1]);
        return (
          <mesh
            key={`sanc-rock-decal-${r.id}`}
            position={[r.pos[0], y + 0.03, r.pos[1]]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <circleGeometry args={[1.05 * r.scale, 14]} />
            <meshBasicMaterial color="#1b3d28" transparent opacity={0.3} depthWrite={false} />
          </mesh>
        );
      })}

      {/* Sanctuary Lagoon Pond Stepping Stones at [-22, 20] */}
      {[
        [-24.2, 21.5],
        [-22.2, 19.8],
        [-20.1, 18.2],
      ].map(([sx, sz], i) => (
        <mesh key={`step-stone-${i}`} position={[sx, WATER_LEVEL + 0.05, sz]} receiveShadow>
          <cylinderGeometry args={[0.75, 0.85, 0.25, 7]} />
          <meshToonMaterial color="#cbd5e1" gradientMap={gradientMap} />
        </mesh>
      ))}
    </group>
  );
}
