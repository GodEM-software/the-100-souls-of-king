import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SMALL_SOULS } from '../data/chapter1Story';
import { liveInputState, useGameStore } from '../store/useGameStore';
import { getIslandHeight } from '../utils/terrain';
import { playSfx, speakLine } from '../utils/toonMaterial';
import { ProceduralSpirit } from './ProceduralMeshes';

function SoulOrb({ soul, isCollected }) {
  const orbRef = useRef();
  const ringRef = useRef();

  const groundY = useMemo(
    () => getIslandHeight(soul.position[0], soul.position[2]),
    [soul.position],
  );

  useFrame((state) => {
    if (isCollected) return;
    const t = state.clock.elapsedTime + soul.id;
    if (orbRef.current) {
      orbRef.current.position.y = 1.15 + Math.sin(t * 2.8) * 0.24;
      orbRef.current.rotation.y = t * 1.6;
      orbRef.current.rotation.x = t * 0.8;
    }
    if (ringRef.current) {
      ringRef.current.rotation.z = t * 0.9;
      const s = 1 + Math.sin(t * 3.2) * 0.08;
      ringRef.current.scale.set(s, s, 1);
    }
  });

  if (isCollected) return null;

  return (
    <group position={[soul.position[0], groundY, soul.position[2]]}>
      {/* Tall Vertical Gold Light Beam Shooting Into the Sky */}
      <mesh position={[0, 19, 0]}>
        <cylinderGeometry args={[0.24, 0.78, 38, 12, 1, true]} />
        <meshBasicMaterial
          color={soul.color}
          transparent
          opacity={0.26}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <mesh position={[0, 19, 0]}>
        <cylinderGeometry args={[0.07, 0.22, 38, 8, 1, true]} />
        <meshBasicMaterial
          color="#fffbeb"
          transparent
          opacity={0.65}
          side={THREE.DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Ground Halo Ring */}
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
        <ringGeometry args={[0.95, 1.45, 24]} />
        <meshBasicMaterial color={soul.color} transparent opacity={0.8} toneMapped={false} />
      </mesh>

      {/* Floating Glowing Gold Orb (blooms cleanly via UnrealBloomPass) */}
      <mesh ref={orbRef} position={[0, 1.15, 0]} castShadow>
        <octahedronGeometry args={[0.5, 1]} />
        <meshStandardMaterial
          color={soul.color}
          emissive="#fbbf24"
          emissiveIntensity={2.1}
          roughness={0.18}
          toneMapped={false}
        />
      </mesh>

      {/* Hovering Translucent Spirit */}
      <ProceduralSpirit color={soul.color} />
    </group>
  );
}

export function Souls() {
  const phase = useGameStore((s) => s.phase);
  const collectedSoulIds = useGameStore((s) => s.collectedSoulIds);
  const activeDialogue = useGameStore((s) => s.activeDialogue);
  const collectSmallSoul = useGameStore((s) => s.collectSmallSoul);
  const setProximity = useGameStore((s) => s.setProximity);
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const voiceEnabled = useGameStore((s) => s.voiceEnabled);

  const lastProximityIdRef = useRef(null);

  useFrame(() => {
    if (phase !== 'phase1') {
      if (lastProximityIdRef.current !== null) {
        lastProximityIdRef.current = null;
        setProximity(null, false, false);
      }
      return;
    }

    const [px, , pz] = liveInputState.playerPositionRef;
    let closestId = null;
    let closestDist = Infinity;

    for (const soul of SMALL_SOULS) {
      if (collectedSoulIds.includes(soul.id)) continue;
      const dx = px - soul.position[0];
      const dz = pz - soul.position[2];
      const dist = Math.hypot(dx, dz);
      if (dist < 4.5 && dist < closestDist) {
        closestDist = dist;
        closestId = soul.id;
      }
    }

    if (closestId !== lastProximityIdRef.current) {
      lastProximityIdRef.current = closestId;
      const state = useGameStore.getState();
      setProximity(closestId, state.nearBoss, state.nearTree);
    }

    if (!activeDialogue && closestId !== null && (liveInputState.interactQueued || closestDist < 2.1)) {
      liveInputState.interactQueued = false;
      const soul = SMALL_SOULS.find((s) => s.id === closestId);
      collectSmallSoul(closestId);
      playSfx('soul', soundEnabled);
      if (soul) {
        speakLine(`${soul.spiritLine} ${soul.saranLine}`, voiceEnabled);
      }
    }
  });

  return (
    <group>
      {SMALL_SOULS.map((soul) => (
        <SoulOrb
          key={soul.id}
          soul={soul}
          isCollected={collectedSoulIds.includes(soul.id)}
        />
      ))}
    </group>
  );
}
