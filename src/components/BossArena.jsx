import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BOSS_POSITION, KAELEN_SCRIPT } from '../data/chapter1Story';
import { getCrispToonGradientMap } from '../graphics/AnimeToonMaterial';
import { liveInputState, useGameStore } from '../store/useGameStore';
import { playSfx, speakLine } from '../utils/toonMaterial';
import { AnimeModel } from './AnimeModel';
import { ProceduralKaelen } from './ProceduralMeshes';

const MAX_RINGS = 6;
const BOSS_DURATION = 30;

export function BossArena() {
  const phase = useGameStore((s) => s.phase);
  const collectedCount = useGameStore((s) => s.collectedSoulIds.length);
  const bossSoulCollected = useGameStore((s) => s.bossSoulCollected);
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const voiceEnabled = useGameStore((s) => s.voiceEnabled);

  const triggerBossIntro = useGameStore((s) => s.triggerBossIntro);
  const setBossProgress = useGameStore((s) => s.setBossProgress);
  const damagePlayer = useGameStore((s) => s.damagePlayer);
  const completeBossEncounter = useGameStore((s) => s.completeBossEncounter);

  const arenaUnlocked = collectedCount >= 9;
  const collapsed =
    phase === 'boss_defeat' ||
    phase === 'phase3_tree' ||
    phase === 'sacrifice' ||
    phase === 'ended';

  const gradientMap = useMemo(() => getCrispToonGradientMap(), []);

  const ringMeshes = useRef([]);
  const ringStates = useRef(
    Array.from({ length: MAX_RINGS }, () => ({
      active: false,
      radius: 1,
      speed: 10,
      hitDealt: false,
    })),
  );

  const elapsedBossRef = useRef(0);
  const spawnTimerRef = useRef(0);
  const invulnTimerRef = useRef(0);
  const lastUiSyncRef = useRef(0);

  // Reset encounter timer cleanly inside useEffect (never during render)
  useEffect(() => {
    if (phase === 'phase2_boss') {
      elapsedBossRef.current = 0;
      spawnTimerRef.current = 0.5;
      invulnTimerRef.current = 0;
      ringStates.current.forEach((r) => {
        r.active = false;
      });
    }
  }, [phase]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const [px, py, pz] = liveInputState.playerPositionRef;
    const distToKaelen = Math.hypot(px - BOSS_POSITION[0], pz - BOSS_POSITION[2]);

    if (phase === 'phase1' && arenaUnlocked && pz < -61) {
      triggerBossIntro();
      speakLine(KAELEN_SCRIPT.introLines.join(' '), voiceEnabled, 0.85, 0.96);
      return;
    }

    if (phase !== 'phase2_boss') {
      ringMeshes.current.forEach((mesh) => {
        if (mesh) mesh.visible = false;
      });
      return;
    }

    elapsedBossRef.current += delta;
    invulnTimerRef.current = Math.max(0, invulnTimerRef.current - delta);

    const remaining = Math.max(0, BOSS_DURATION - elapsedBossRef.current);
    const currentWave = Math.min(5, Math.floor(elapsedBossRef.current / 6) + 1);

    spawnTimerRef.current -= delta;
    if (spawnTimerRef.current <= 0 && remaining > 1) {
      const slot = ringStates.current.find((r) => !r.active);
      if (slot) {
        slot.active = true;
        slot.radius = 1.4;
        slot.speed = 9.5 + currentWave * 1.4;
        slot.hitDealt = false;
        playSfx('dash', soundEnabled);
      }
      spawnTimerRef.current = Math.max(1.15, 2.3 - currentWave * 0.22);
    }

    ringStates.current.forEach((ring, idx) => {
      const mesh = ringMeshes.current[idx];
      if (!mesh) return;
      if (!ring.active) {
        mesh.visible = false;
        return;
      }

      ring.radius += ring.speed * delta;
      if (ring.radius > 24) {
        ring.active = false;
        mesh.visible = false;
        return;
      }

      mesh.visible = true;
      mesh.scale.set(ring.radius, ring.radius, 1);

      if (
        !ring.hitDealt &&
        invulnTimerRef.current <= 0 &&
        py < 1.85 &&
        Math.abs(distToKaelen - ring.radius) < 1.15
      ) {
        ring.hitDealt = true;
        invulnTimerRef.current = 0.85;
        damagePlayer(10);
        playSfx('hit', soundEnabled);
      }
    });

    lastUiSyncRef.current += delta;
    if (lastUiSyncRef.current >= 0.1) {
      lastUiSyncRef.current = 0;
      const approachPct = Math.min(
        100,
        Math.round(Math.max(0, 1 - (distToKaelen - 4) / 22) * 100),
      );
      setBossProgress(currentWave, Math.ceil(remaining), approachPct);
    }

    if (remaining <= 0 || (elapsedBossRef.current >= 24 && distToKaelen < 5.5)) {
      ringStates.current.forEach((r) => {
        r.active = false;
      });
      completeBossEncounter();
      playSfx('soul', soundEnabled);
      speakLine(`${KAELEN_SCRIPT.collapseLine} ${KAELEN_SCRIPT.saranAnswer}`, voiceEnabled);
    }
  });

  return (
    <group>
      {/* Stone Bridge Connecting Spirit Meadow to The Scorched Square */}
      <mesh position={[0, -0.44, -52]} receiveShadow>
        <boxGeometry args={[12, 0.9, 19]} />
        <meshToonMaterial color="#64748b" gradientMap={gradientMap} />
      </mesh>

      {/* Stylized Stone Gate & Floating Golden Rune Seal before 9 Souls are collected */}
      <group position={[0, 0, -48]}>
        <mesh position={[-5.6, 1.8, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.9, 3.6, 0.9]} />
          <meshToonMaterial color="#475569" gradientMap={gradientMap} />
        </mesh>
        <mesh position={[5.6, 1.8, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.9, 3.6, 0.9]} />
          <meshToonMaterial color="#475569" gradientMap={gradientMap} />
        </mesh>
        {!arenaUnlocked && (
          <group>
            {[0.9, 1.9, 2.9].map((barY, idx) => (
              <mesh key={idx} position={[0, barY, 0]}>
                <boxGeometry args={[10.4, 0.08, 0.08]} />
                <meshBasicMaterial color="#fbbf24" transparent opacity={0.8} toneMapped={false} />
              </mesh>
            ))}
            <mesh position={[0, 1.9, 0]}>
              <octahedronGeometry args={[0.55, 0]} />
              <meshBasicMaterial color="#fde047" toneMapped={false} />
            </mesh>
          </group>
        )}
      </group>

      {/* Blazing Crimson Pillar Guiding Player Once 9 Souls Are Collected */}
      {arenaUnlocked && !bossSoulCollected && phase !== 'phase2_boss' && (
        <mesh position={[BOSS_POSITION[0], 24, BOSS_POSITION[2]]}>
          <cylinderGeometry args={[0.8, 2.2, 48, 12, 1, true]} />
          <meshBasicMaterial
            color="#ef4444"
            transparent
            opacity={0.35}
            side={THREE.DoubleSide}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* The Scorched Square Boss Platform (raised slightly above sunken terrain to prevent Z-fighting) */}
      <group position={BOSS_POSITION}>
        <mesh position={[0, -0.49, 0]} receiveShadow>
          <cylinderGeometry args={[20, 18, 1, 24]} />
          <meshToonMaterial
            color={arenaUnlocked ? '#3b151e' : '#475569'}
            gradientMap={gradientMap}
          />
        </mesh>
        {/* Inner Scorched Rune Ring */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
          <ringGeometry args={[12, 12.6, 32]} />
          <meshBasicMaterial
            color={arenaUnlocked ? '#f97316' : '#94a3b8'}
            transparent
            opacity={0.82}
            toneMapped={false}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
          <ringGeometry args={[4.6, 5.0, 24]} />
          <meshBasicMaterial
            color={arenaUnlocked ? '#ef4444' : '#64748b'}
            transparent
            opacity={0.65}
            toneMapped={false}
          />
        </mesh>
        {/* Underside Volcanic Spire */}
        <mesh position={[0, -8.5, 0]}>
          <coneGeometry args={[18, 16, 12]} />
          <meshToonMaterial color="#1f242c" gradientMap={gradientMap} />
        </mesh>

        {/* Scorched Pillars around Arena Perimeter */}
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const a = (i / 6) * Math.PI * 2 + 0.52;
          return (
            <group
              key={`arena-pillar-${i}`}
              position={[Math.cos(a) * 16.5, 0, Math.sin(a) * 16.5]}
            >
              <mesh position={[0, 2.2, 0]} castShadow receiveShadow>
                <boxGeometry args={[1.4, 4.4, 1.4]} />
                <meshToonMaterial color="#1e293b" gradientMap={gradientMap} />
              </mesh>
              {arenaUnlocked && (
                <mesh position={[0, 4.75, 0]}>
                  <octahedronGeometry args={[0.45, 0]} />
                  <meshStandardMaterial
                    color="#fb923c"
                    emissive="#ef4444"
                    emissiveIntensity={2.0}
                    toneMapped={false}
                  />
                </mesh>
              )}
            </group>
          );
        })}

        {/* Kaelen, The Revolutionary (Soul #10) */}
        {!bossSoulCollected && (
          <group position={[0, 0, 0]} rotation={[collapsed ? 0.35 : 0, 0, 0]}>
            <AnimeModel
              url="/models/kaelen.glb"
              animationName={collapsed ? 'Idle' : phase === 'phase2_boss' ? 'Run' : 'Idle'}
              tintColor="#7f1d1d"
              tintWeight={0.32}
              rimColor="#f97316"
              rimStrength={0.75}
              outlineWidth={0.038}
              receiveCharacterShadow={false}
              targetHeight={2.4}
              emissiveColor="#991b1b"
              emissiveIntensity={0.22}
              fallback={<ProceduralKaelen collapsed={collapsed} />}
            />
          </group>
        )}

        {/* Expanding Rings of Fire & Shockwaves (glowing bloom core) */}
        {Array.from({ length: MAX_RINGS }).map((_, idx) => (
          <mesh
            key={`fire-ring-${idx}`}
            ref={(el) => {
              ringMeshes.current[idx] = el;
            }}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.36, 0]}
            visible={false}
          >
            <torusGeometry args={[1, 0.06, 8, 44]} />
            <meshBasicMaterial
              color={idx % 2 === 0 ? '#fb923c' : '#ef4444'}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}
