import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ISLAND_RADIUS, liveInputState } from '../store/useGameStore';
import {
  getDirtPathWeight,
  getIslandHeight,
  getStonePlazaWeight,
  sampleTerrainColor,
  WATER_LEVEL,
} from '../utils/terrain';
import { createAnimeToonMaterial, getCrispToonGradientMap } from './AnimeToonMaterial';
import { createInkOutlineMaterial } from './InkOutline';

const GRASS_COUNT = 4400;
const FLOWER_COUNT = 340;

/**
 * Shifts vertex normals outward from a canopy center so foliage shades like soft
 * hand-painted anime clouds instead of jagged low-poly triangles.
 */
export function shiftCanopyNormals(
  geometry,
  center = new THREE.Vector3(0, 0, 0),
  minYFilter = -Infinity,
  blend = 0.88,
) {
  const posAttr = geometry.attributes.position;
  if (!posAttr) return geometry;
  if (!geometry.attributes.normal) {
    geometry.computeVertexNormals();
  }
  const normAttr = geometry.attributes.normal;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const radial = new THREE.Vector3();

  for (let i = 0; i < posAttr.count; i++) {
    v.fromBufferAttribute(posAttr, i);
    if (v.y < minYFilter) continue;

    n.fromBufferAttribute(normAttr, i);
    radial.subVectors(v, center);
    if (radial.lengthSq() < 1e-6) continue;
    radial.normalize();

    n.lerp(radial, blend).normalize();
    normAttr.setXYZ(i, n.x, n.y, n.z);
  }
  normAttr.needsUpdate = true;
  return geometry;
}

/**
 * Instanced wind-swaying anime grass with root-to-ground color blending
 * and subtle player-push parting as King Saran runs through meadows.
 */
export function WindGrassField() {
  const timeUniform = useMemo(() => ({ value: 0 }), []);
  const playerUniform = useMemo(() => ({ value: new THREE.Vector3(0, 0, 14) }), []);

  const { geometry, material, transforms, colors } = useMemo(() => {
    const positions = new Float32Array([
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
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    });

    mat.onBeforeCompile = (shader) => {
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

            // Gentle rolling sine-wave wind gusts
            float gustA = sin(uTime * 2.2 + grassOrigin.x * 0.24 + grassOrigin.z * 0.19);
            float gustB = sin(uTime * 3.8 - grassOrigin.x * 0.48 + grassOrigin.z * 0.36);
            float sway = (gustA * 0.24 + gustB * 0.08) * tip;
            transformed.x += sway;
            transformed.z += sway * 0.45;

            // Subtle tactile grass parting near King Saran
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
          // Blend root seamlessly into exact terrain ground color, warming sunlit tips
          vec3 rootCol = diffuseColor.rgb * 0.95;
          vec3 tipCol = mix(diffuseColor.rgb, vec3(0.62, 0.95, 0.35), 0.42);
          diffuseColor.rgb = mix(rootCol, tipCol, smoothstep(0.0, 0.95, vBladeHeight));
          `,
        );
    };
    mat.customProgramCacheKey = () => 'wind-grass-root-blend';

    const matList = [];
    const colList = [];
    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();

    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    let placed = 0;
    let attempts = 0;
    while (placed < GRASS_COUNT && attempts < GRASS_COUNT * 5) {
      attempts += 1;
      const angle = rand() * Math.PI * 2;
      const radius = 14.1 + Math.sqrt(rand()) * (ISLAND_RADIUS - 16.5);
      const wx = Math.cos(angle) * radius;
      const wz = Math.sin(angle) * radius;

      // Skip paths, stone plaza, and water basins
      if (getDirtPathWeight(wx, wz) > 0.25 || getStonePlazaWeight(wx, wz) > 0.2) continue;
      const wy = getIslandHeight(wx, wz);
      if (wy < WATER_LEVEL + 0.18) continue;

      dummy.position.set(wx, wy - 0.04, wz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      const s = 0.78 + rand() * 0.72;
      dummy.scale.set(s, 0.68 + rand() * 0.85, s);
      dummy.updateMatrix();

      matList.push(dummy.matrix.clone());
      sampleTerrainColor(wx, wz, wy, tmpCol);
      // Slight subtle blade-to-blade tint while preserving ground root match
      tmpCol.offsetHSL((rand() - 0.5) * 0.02, 0.02, (rand() - 0.5) * 0.04);
      colList.push(tmpCol.clone());
      placed += 1;
    }

    return { geometry: geo, material: mat, transforms: matList, colors: colList };
  }, [timeUniform, playerUniform]);

  const meshRef = useRef();

  useLayoutEffect(() => {
    if (!meshRef.current) return;
    transforms.forEach((m, i) => {
      meshRef.current.setMatrixAt(i, m);
      meshRef.current.setColorAt(i, colors[i]);
    });
    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) {
      meshRef.current.instanceColor.needsUpdate = true;
    }
  }, [transforms, colors]);

  useFrame((state) => {
    timeUniform.value = state.clock.elapsedTime;
    const [px, py, pz] = liveInputState.playerPositionRef;
    playerUniform.value.set(px, py, pz);
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, transforms.length]}
      receiveShadow
    />
  );
}

/**
 * Fluffy cloud-shaded anime tree with outward-shifted canopy vertex normals,
 * crisp dark ink outlines, and burning flame transformation on Fire Power contact.
 */
export function AnimeFluffyTree({ scale = 1, isBurning = false }) {
  const { trunkGeo, puffGeos, trunkMat, puffMatNormal, puffMatBurn, outlineMat } = useMemo(() => {
    const tGeo = new THREE.CylinderGeometry(0.24, 0.4, 2.5, 7);
    tGeo.translate(0, 1.25, 0);

    const makeCloudPuff = (radius, pos) => {
      const g = new THREE.IcosahedronGeometry(radius, 2);
      g.translate(pos[0], pos[1], pos[2]);
      // Shift normals radially outward from canopy center (0, 3.6, 0) for soft cloud shading!
      shiftCanopyNormals(g, new THREE.Vector3(0, 3.65, 0), -Infinity, 0.92);
      return g;
    };

    const puffs = [
      makeCloudPuff(1.42, [0, 3.55, 0]),
      makeCloudPuff(1.02, [-0.95, 3.1, 0.55]),
      makeCloudPuff(1.06, [0.95, 3.15, -0.45]),
      makeCloudPuff(0.95, [0.15, 3.25, 0.95]),
      makeCloudPuff(0.98, [0, 4.45, 0]),
    ];

    const grad = getCrispToonGradientMap();
    const trMat = new THREE.MeshToonMaterial({ color: '#7a5139', gradientMap: grad });
    const pMatNorm = createAnimeToonMaterial({
      color: '#34d36a',
      rimColor: '#e9ff9c',
      rimStrength: 0.35,
      shadowTint: '#1f4f42',
      shadowTintMix: 0.25,
    });
    const pMatBurn = createAnimeToonMaterial({
      color: '#ea580c',
      emissive: '#dc2626',
      emissiveIntensity: 0.55,
      rimColor: '#fde047',
      rimStrength: 0.9,
    });
    const outMat = createInkOutlineMaterial({ color: '#1b121e', width: 0.028 });

    return {
      trunkGeo: tGeo,
      puffGeos: puffs,
      trunkMat: trMat,
      puffMatNormal: pMatNorm,
      puffMatBurn: pMatBurn,
      outlineMat: outMat,
    };
  }, []);

  const canopyMat = isBurning ? puffMatBurn : puffMatNormal;

  return (
    <group scale={scale}>
      <mesh geometry={trunkGeo} material={trunkMat} castShadow receiveShadow />
      <mesh geometry={trunkGeo} material={outlineMat} />
      {puffGeos.map((geo, idx) => (
        <React.Fragment key={idx}>
          <mesh geometry={geo} material={canopyMat} castShadow receiveShadow />
          <mesh geometry={geo} material={outlineMat} />
        </React.Fragment>
      ))}
    </group>
  );
}

/**
 * 340 instanced low-poly anime wildflowers (gold, coral, lavender, white) swaying in the meadow.
 */
export function MeadowWildflowers() {
  const timeUniform = useMemo(() => ({ value: 0 }), []);

  const { geometry, material, transforms, colors } = useMemo(() => {
    const geo = new THREE.OctahedronGeometry(0.16, 0);
    geo.translate(0, 0.38, 0);

    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = timeUniform;
      shader.vertexShader =
        `uniform float uTime;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec4 fOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            float sway = sin(uTime * 2.4 + fOrigin.x * 0.3 + fOrigin.z * 0.25) * 0.14;
            transformed.x += sway;
            transformed.z += sway * 0.5;
          #endif`,
        );
    };

    const matList = [];
    const colList = [];
    const dummy = new THREE.Object3D();
    const palette = [
      new THREE.Color('#fde047'),
      new THREE.Color('#fb7185'),
      new THREE.Color('#c084fc'),
      new THREE.Color('#fffbeb'),
    ];

    let seed = 9001;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    let placed = 0;
    let attempts = 0;
    while (placed < FLOWER_COUNT && attempts < FLOWER_COUNT * 5) {
      attempts += 1;
      const angle = rand() * Math.PI * 2;
      const radius = 14.5 + Math.sqrt(rand()) * (ISLAND_RADIUS - 17);
      const wx = Math.cos(angle) * radius;
      const wz = Math.sin(angle) * radius;

      if (getDirtPathWeight(wx, wz) > 0.2 || getStonePlazaWeight(wx, wz) > 0.2) continue;
      const wy = getIslandHeight(wx, wz);
      if (wy < WATER_LEVEL + 0.2) continue;

      dummy.position.set(wx, wy, wz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.8 + rand() * 0.65);
      dummy.updateMatrix();

      matList.push(dummy.matrix.clone());
      colList.push(palette[Math.floor(rand() * palette.length)]);
      placed += 1;
    }

    return { geometry: geo, material: mat, transforms: matList, colors: colList };
  }, [timeUniform]);

  const meshRef = useRef();

  useLayoutEffect(() => {
    if (!meshRef.current) return;
    transforms.forEach((m, i) => {
      meshRef.current.setMatrixAt(i, m);
      meshRef.current.setColorAt(i, colors[i]);
    });
    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) {
      meshRef.current.instanceColor.needsUpdate = true;
    }
  }, [transforms, colors]);

  useFrame((state) => {
    timeUniform.value = state.clock.elapsedTime;
  });

  return <instancedMesh ref={meshRef} args={[geometry, material, transforms.length]} />;
}
