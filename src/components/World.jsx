import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { TREE_OF_LIFE_POSITION } from '../data/chapter1Story';
import { ROCK_PROPS, TREE_PROPS } from '../data/worldProps';
import { AnimeFluffyTree } from '../graphics/AnimeFoliage';
import { getCrispToonGradientMap } from '../graphics/AnimeToonMaterial';
import { ImpactEffectsPool, StepDustPuffs } from '../graphics/AnimeVFX';
import { DioramaLighting } from '../graphics/DioramaLighting';
import { createInkOutlineMaterial } from '../graphics/InkOutline';
import { InfiniteWorldChunks } from '../graphics/InfiniteWorldChunks';
import { liveInputState, useGameStore } from '../store/useGameStore';
import { getIslandHeight } from '../utils/terrain';
import { AnimeModel } from './AnimeModel';
import { ProceduralRock, ProceduralTreeOfLife } from './ProceduralMeshes';

const CLOUDS = [
  { pos: [-55, 34, -30], scale: [10, 3.2, 5.5], speed: 1.1 },
  { pos: [45, 38, -55], scale: [12, 3.6, 6.2], speed: 0.8 },
  { pos: [12, 42, 48], scale: [11, 3.2, 5.8], speed: 0.95 },
  { pos: [-68, 36, 38], scale: [9, 3, 5], speed: 1.25 },
  { pos: [72, 35, 14], scale: [13, 3.4, 6.5], speed: 0.7 },
  { pos: [-10, 39, -85], scale: [11, 3.3, 5.6], speed: 0.88 },
];

const FIREFLY_COUNT = 160;
const CLOUD_WRAP_SPAN = 220;

/**
 * Custom GLSL anime sky dome that follows King Saran infinitely.
 */
function AnimeSkyDome({ isCrimsonSky }) {
  const skyRef = useRef();
  const matRef = useRef();

  const uniforms = useMemo(
    () => ({
      uCrimsonMix: { value: 0 },
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.48, -0.68).normalize() },
    }),
    [],
  );

  useFrame((state, delta) => {
    if (skyRef.current) {
      const [px, , pz] = liveInputState.playerPositionRef;
      skyRef.current.position.set(px, 0, pz);
    }
    if (!matRef.current) return;
    uniforms.uTime.value = state.clock.elapsedTime;
    const target = isCrimsonSky ? 1 : 0;
    uniforms.uCrimsonMix.value = THREE.MathUtils.lerp(
      uniforms.uCrimsonMix.value,
      target,
      1 - Math.exp(-2.2 * delta),
    );
  });

  return (
    <mesh ref={skyRef}>
      <sphereGeometry args={[240, 32, 20]} />
      <shaderMaterial
        ref={matRef}
        side={THREE.BackSide}
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={`
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `}
        fragmentShader={`
          uniform float uCrimsonMix;
          uniform float uTime;
          uniform vec3 uSunDir;
          varying vec3 vDir;

          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }

          void main() {
            float h = clamp(vDir.y, 0.0, 1.0);

            vec3 dayTop = vec3(0.09, 0.36, 0.80);
            vec3 dayMid = vec3(0.30, 0.70, 0.94);
            vec3 dayHoriz = vec3(0.86, 0.84, 0.70);
            vec3 daySky = mix(dayHoriz, dayMid, smoothstep(0.0, 0.25, h));
            daySky = mix(daySky, dayTop, smoothstep(0.22, 0.80, h));

            vec3 bossTop = vec3(0.07, 0.015, 0.05);
            vec3 bossMid = vec3(0.38, 0.05, 0.12);
            vec3 bossHoriz = vec3(0.76, 0.18, 0.20);
            vec3 bossSky = mix(bossHoriz, bossMid, smoothstep(0.0, 0.28, h));
            bossSky = mix(bossSky, bossTop, smoothstep(0.26, 0.82, h));

            vec3 col = mix(daySky, bossSky, uCrimsonMix);

            float sunDot = max(dot(normalize(vDir), uSunDir), 0.0);
            vec3 haloCol = mix(vec3(1.0, 0.90, 0.62), vec3(1.0, 0.28, 0.22), uCrimsonMix);
            col += haloCol * pow(sunDot, 16.0) * 0.34;
            col += haloCol * smoothstep(0.994, 0.998, sunDot) * 0.72;

            if (uCrimsonMix > 0.1 && h > 0.2) {
              vec2 starUv = floor(vDir.xz / max(0.2, vDir.y) * 48.0);
              float s = hash(starUv);
              if (s > 0.986) {
                float twinkle = 0.6 + 0.4 * sin(uTime * 3.0 + s * 60.0);
                col += vec3(1.0, 0.85, 0.85) * uCrimsonMix * twinkle * 0.65;
              }
            }

            gl_FragColor = vec4(col, 1.0);
          }
        `}
      />
    </mesh>
  );
}

function SpiritFireflies({ isCrimsonSky }) {
  const pointsRef = useRef();

  const positions = useMemo(() => {
    const arr = new Float32Array(FIREFLY_COUNT * 3);
    for (let i = 0; i < FIREFLY_COUNT; i++) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const r = 3 + ((i * 19.7) % 48);
      arr[i * 3] = Math.cos(a) * r;
      arr[i * 3 + 1] = 1.2 + ((i * 7.3) % 10);
      arr[i * 3 + 2] = Math.sin(a) * r;
    }
    return arr;
  }, []);

  useFrame((state) => {
    if (pointsRef.current) {
      const [px, , pz] = liveInputState.playerPositionRef;
      pointsRef.current.position.set(
        px,
        Math.sin(state.clock.elapsedTime * 0.9) * 0.45,
        pz,
      );
      pointsRef.current.rotation.y = state.clock.elapsedTime * 0.04;
    }
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          count={FIREFLY_COUNT}
          array={positions}
          itemSize={3}
        />
      </bufferGeometry>
      <pointsMaterial
        color={isCrimsonSky ? '#fb7185' : '#fef08a'}
        size={0.34}
        transparent
        opacity={0.85}
        depthWrite={false}
      />
    </points>
  );
}

function SacrificeFireBurst({ active }) {
  const orbRef = useRef();
  const particlesRef = useRef();

  const particlePositions = useMemo(() => {
    const arr = new Float32Array(120 * 3);
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2;
      const r = 1.5 + (i % 7) * 0.55;
      arr[i * 3] = Math.cos(a) * r;
      arr[i * 3 + 1] = (i % 11) * 0.6;
      arr[i * 3 + 2] = Math.sin(a) * r;
    }
    return arr;
  }, []);

  useFrame((state, delta) => {
    if (!active) return;
    if (orbRef.current) {
      orbRef.current.position.y = Math.min(12, orbRef.current.position.y + delta * 2.8);
      orbRef.current.rotation.y += delta * 3;
      const s = Math.max(0.2, 1.5 - orbRef.current.position.y * 0.08);
      orbRef.current.scale.setScalar(s);
    }
    if (particlesRef.current) {
      particlesRef.current.rotation.y += delta * 1.4;
      particlesRef.current.position.y = Math.sin(state.clock.elapsedTime * 2) * 0.4 + 2;
    }
  });

  if (!active) return null;

  return (
    <group position={[0, 1.5, 4]}>
      <mesh ref={orbRef}>
        <icosahedronGeometry args={[0.9, 1]} />
        <meshStandardMaterial
          color="#ef4444"
          emissive="#ef4444"
          emissiveIntensity={2.5}
          toneMapped={false}
        />
      </mesh>
      <points ref={particlesRef}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            count={120}
            array={particlePositions}
            itemSize={3}
          />
        </bufferGeometry>
        <pointsMaterial color="#fde047" size={0.48} transparent opacity={0.95} />
      </points>
    </group>
  );
}

function TreeFlameCluster({ burnUntil, scale }) {
  const flamesRef = useRef();
  const [burning, setBurning] = React.useState(() => Boolean(burnUntil && burnUntil > Date.now()));

  useFrame((state) => {
    const isNowBurning = Boolean(burnUntil && burnUntil > Date.now());
    if (isNowBurning !== burning) {
      setBurning(isNowBurning);
    }
    if (!isNowBurning || !flamesRef.current) return;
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
      <mesh position={[0, 1.35, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.9, 1.65, 20]} />
        <meshBasicMaterial color="#fb923c" transparent opacity={0.75} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function World() {
  const phase = useGameStore((s) => s.phase);
  const collectedCount = useGameStore((s) => s.collectedSoulIds.length);
  const bossSoulCollected = useGameStore((s) => s.bossSoulCollected);
  const burningTrees = useGameStore((s) => s.burningTrees);

  const isCrimsonSky =
    (collectedCount >= 9 && !bossSoulCollected) ||
    phase === 'boss_intro' ||
    phase === 'phase2_boss' ||
    phase === 'boss_defeat';

  const gradientMap = useMemo(() => getCrispToonGradientMap(), []);
  const pillarOutlineMat = useMemo(() => createInkOutlineMaterial({ width: 0.036 }), []);

  const cloudRefs = useRef([]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const [px, , pz] = liveInputState.playerPositionRef;
    const halfWrap = CLOUD_WRAP_SPAN * 0.5;

    cloudRefs.current.forEach((mesh, idx) => {
      if (!mesh) return;
      const c = CLOUDS[idx];
      const relX = ((((c.pos[0] + t * c.speed - px + halfWrap) % CLOUD_WRAP_SPAN) + CLOUD_WRAP_SPAN) % CLOUD_WRAP_SPAN) - halfWrap;
      const relZ = ((((c.pos[2] - pz + halfWrap) % CLOUD_WRAP_SPAN) + CLOUD_WRAP_SPAN) % CLOUD_WRAP_SPAN) - halfWrap;
      mesh.position.set(px + relX, c.pos[1], pz + relZ);
    });
  });

  return (
    <>
      <AnimeSkyDome isCrimsonSky={isCrimsonSky} />
      <DioramaLighting isCrimsonSky={isCrimsonSky} />

      <InfiniteWorldChunks isCrimsonSky={isCrimsonSky} />
      <SpiritFireflies isCrimsonSky={isCrimsonSky} />
      <StepDustPuffs />
      <ImpactEffectsPool />

      {/* Ancient Ruined Stone Pillars Around the Origin Tree Plaza (with Ink Outlines & Contact Shadows) */}
      {[0, 1, 2, 3].map((i) => {
        const angle = (i * Math.PI) / 2 + Math.PI / 4;
        const r = 13.5;
        return (
          <group
            key={`ruin-${i}`}
            position={[Math.cos(angle) * r, 0, Math.sin(angle) * r]}
            rotation={[0, -angle, 0]}
          >
            <mesh position={[0, 1.9, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.15, 3.8, 1.15]} />
              <meshToonMaterial color="#cbd5e1" gradientMap={gradientMap} />
            </mesh>
            <mesh position={[0, 1.9, 0]} material={pillarOutlineMat}>
              <boxGeometry args={[1.15, 3.8, 1.15]} />
            </mesh>
            <mesh position={[0, 3.9, 0]} castShadow>
              <boxGeometry args={[1.55, 0.45, 1.55]} />
              <meshToonMaterial color="#94a3b8" gradientMap={gradientMap} />
            </mesh>
            <mesh position={[0, 3.9, 0]} material={pillarOutlineMat}>
              <boxGeometry args={[1.55, 0.45, 1.55]} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
              <circleGeometry args={[1.45, 16]} />
              <meshBasicMaterial color="#121e19" transparent opacity={0.46} depthWrite={false} />
            </mesh>
          </group>
        );
      })}

      {/* Central Tree of Life */}
      <group position={TREE_OF_LIFE_POSITION}>
        <AnimeModel
          url="/models/tree_of_life.glb"
          targetHeight={16}
          fluffyCanopy
          emissiveColor="#fbbf24"
          emissiveIntensity={0.3}
          fallback={
            <ProceduralTreeOfLife
              pulseBoost={phase === 'phase3_tree' || phase === 'sacrifice'}
            />
          }
        />
        {phase === 'phase3_tree' && (
          <group>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.1, 0]}>
              <ringGeometry args={[5.2, 6.2, 32]} />
              <meshStandardMaterial
                color="#fde047"
                emissive="#fbbf24"
                emissiveIntensity={2.2}
                toneMapped={false}
              />
            </mesh>
            <mesh position={[0, 16, 0]}>
              <cylinderGeometry args={[0.8, 1.5, 32, 12, 1, true]} />
              <meshBasicMaterial
                color="#fef08a"
                transparent
                opacity={0.28}
                side={THREE.DoubleSide}
                depthWrite={false}
              />
            </mesh>
          </group>
        )}
      </group>

      <SacrificeFireBurst active={phase === 'sacrifice'} />

      {/* Origin Sanctuary Fluffy Cloud-Shaded Trees */}
      {TREE_PROPS.map((t, i) => {
        const y = getIslandHeight(t.pos[0], t.pos[1]);
        const burnUntil = burningTrees[t.id];
        const isBurning = Boolean(burnUntil && burnUntil > Date.now());
        return (
          <group key={t.id} position={[t.pos[0], y, t.pos[1]]} rotation={[0, i * 1.1, 0]}>
            <AnimeFluffyTree scale={t.scale} isBurning={isBurning} />
            <TreeFlameCluster burnUntil={burnUntil} scale={t.scale} />
          </group>
        );
      })}

      {/* Origin Sanctuary Rocks */}
      {ROCK_PROPS.map((r, i) => {
        const y = getIslandHeight(r.pos[0], r.pos[1]);
        return (
          <group key={r.id} position={[r.pos[0], y, r.pos[1]]} rotation={[0, i * 0.8, 0]}>
            <AnimeModel
              url="/models/rock.glb"
              targetHeight={1.5 * r.scale}
              fallback={<ProceduralRock scale={r.scale} />}
            />
          </group>
        );
      })}

      {/* Stylized Anime Clouds */}
      {CLOUDS.map((c, i) => (
        <mesh
          key={`cloud-${i}`}
          ref={(el) => {
            cloudRefs.current[i] = el;
          }}
          position={c.pos}
          scale={c.scale}
        >
          <icosahedronGeometry args={[1, 1]} />
          <meshToonMaterial
            color={isCrimsonSky ? '#fda4af' : '#ffffff'}
            gradientMap={gradientMap}
            transparent
            opacity={0.9}
          />
        </mesh>
      ))}
    </>
  );
}
