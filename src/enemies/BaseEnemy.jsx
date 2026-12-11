import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createAnimeToonMaterial, getCrispToonGradientMap } from '../graphics/AnimeToonMaterial';
import { spawnAnimeDust, spawnDamageNumber, spawnImpactBurst } from '../graphics/AnimeVFX';
import { createInkOutlineMaterial } from '../graphics/InkOutline';
import { liveInputState, useGameStore } from '../store/useGameStore';
import { getIslandHeight } from '../utils/terrain';
import { playSfx } from '../utils/toonMaterial';
import { ENEMY_ARCHETYPES } from './enemyConfigs';

const MAX_ENEMY_PROJECTILES = 16;

export const enemyProjectileQueue = [];

export function EnemyProjectilePool() {
  const meshRefs = useRef([]);
  const statesRef = useRef(
    Array.from({ length: MAX_ENEMY_PROJECTILES }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      damage: 8,
      age: 0,
    })),
  );

  const damagePlayer = useGameStore((s) => s.damagePlayer);
  const soundEnabled = useGameStore((s) => s.soundEnabled);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);

    while (enemyProjectileQueue.length > 0) {
      const req = enemyProjectileQueue.shift();
      const slot = statesRef.current.find((p) => !p.active);
      if (!slot) break;
      slot.active = true;
      slot.x = req.x;
      slot.y = req.y;
      slot.z = req.z;
      slot.vx = req.vx;
      slot.vy = req.vy;
      slot.vz = req.vz;
      slot.damage = req.damage || 8;
      slot.age = 0;
    }

    const [px, py, pz] = liveInputState.playerPositionRef;
    const isInvuln = performance.now() < liveInputState.playerInvulnUntil;

    statesRef.current.forEach((p, idx) => {
      const mesh = meshRefs.current[idx];
      if (!mesh) return;
      if (!p.active) {
        mesh.visible = false;
        return;
      }

      p.age += dt;
      if (p.age > 2.4) {
        p.active = false;
        mesh.visible = false;
        return;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      mesh.visible = true;
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.y += dt * 8;

      // Hit player check (dodgeable with Dash i-frames or jumping over)
      const dist = Math.hypot(p.x - px, p.y - (py + 1.1), p.z - pz);
      if (dist < 1.15) {
        if (!isInvuln) {
          damagePlayer(p.damage);
          playSfx('hit', soundEnabled);
        }
        spawnImpactBurst(p.x, p.y, p.z, '#38bdf8', 0.75);
        p.active = false;
        mesh.visible = false;
      }
    });
  });

  return (
    <group>
      {Array.from({ length: MAX_ENEMY_PROJECTILES }).map((_, idx) => (
        <mesh
          key={`enemy-proj-${idx}`}
          ref={(el) => {
            meshRefs.current[idx] = el;
          }}
          visible={false}
        >
          <octahedronGeometry args={[0.32, 0]} />
          <meshBasicMaterial color="#38bdf8" toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Modular Enemy State Machine: Patrol -> Alert/Telegraph -> Chase -> Attack -> Stagger -> Death
 * Renders archetype-specific cel-shaded silhouettes with ink outlines, red ground warning cues,
 * billboard HP bars, and elemental Burn DoT flames.
 */
export function BaseEnemy({ spawn, regionAwake, runtimeState }) {
  const cfg = ENEMY_ARCHETYPES[spawn.archetype];
  const phase = useGameStore((s) => s.phase);
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const damagePlayer = useGameStore((s) => s.damagePlayer);
  const incrementEnemiesDefeated = useGameStore((s) => s.incrementEnemiesDefeated);
  const unlockPower = useGameStore((s) => s.unlockPower);
  const setSpirit = useGameStore((s) => s.setSpirit);

  const groupRef = useRef();
  const bodyMeshRef = useRef();
  const armRef = useRef();
  const flameRef = useRef();
  const telegraphRingRef = useRef();
  const telegraphFillRef = useRef();
  const eyeGlowRef = useRef();
  const eliteAuraRef = useRef();
  const hpGroupRef = useRef();
  const hpFillRef = useRef();

  const gradientMap = useMemo(() => getCrispToonGradientMap(), []);
  const outlineMat = useMemo(() => createInkOutlineMaterial({ width: 0.038 }), []);
  const bodyMat = useMemo(
    () =>
      createAnimeToonMaterial({
        color: cfg.bodyColor,
        emissive: cfg.accentColor,
        emissiveIntensity: 0.14,
        rimColor: cfg.accentColor,
        rimStrength: 0.55,
      }),
    [cfg.bodyColor, cfg.accentColor],
  );

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const e = runtimeState;
    const group = groupRef.current;

    const combatActive = (phase === 'phase1' || phase === 'phase3_tree') && regionAwake;

    if (!combatActive) {
      if (group) group.visible = false;
      // Reset dormant enemy gently when player leaves region
      if (!regionAwake && e.aiState !== 'Death') {
        e.hp = cfg.maxHp;
        e.x = e.homeX;
        e.z = e.homeZ;
        e.y = getIslandHeight(e.x, e.z);
        e.aiState = 'Patrol';
        e.burnTimer = 0;
        e.phase2 = false;
      }
      return;
    }

    // Handle Death & Respawn state
    if (e.aiState === 'Death') {
      e.deathTimer -= dt;
      if (e.deathTimer > 0.35 && group) {
        group.visible = true;
        group.scale.setScalar(Math.max(0.01, (e.deathTimer - 0.35) / 0.35) * cfg.scale);
        group.rotation.y += dt * 12;
      } else if (group) {
        group.visible = false;
      }

      e.respawnTimer -= dt;
      if (e.respawnTimer <= 0) {
        e.alive = true;
        e.hp = cfg.maxHp;
        e.x = e.homeX;
        e.z = e.homeZ;
        e.y = getIslandHeight(e.x, e.z);
        e.vx = 0;
        e.vz = 0;
        e.burnTimer = 0;
        e.phase2 = false;
        e.aiState = 'Patrol';
        if (group) group.scale.setScalar(cfg.scale);
      }
      return;
    }

    e.flashTimer = Math.max(0, e.flashTimer - dt);
    e.lastHitTimer = Math.max(0, e.lastHitTimer - dt);
    e.attackCooldown = Math.max(0, e.attackCooldown - dt);
    e.swingAnim = Math.max(0, e.swingAnim - dt * 4.5);

    // Elite Phase-2 Elemental Aura below 50% HP
    if (cfg.isElite && !e.phase2 && e.hp <= cfg.maxHp * 0.5) {
      e.phase2 = true;
      e.lastHitLabel = 'PHASE 2 AURA!';
      e.lastHitTimer = 1.4;
      spawnImpactBurst(e.x, e.y + 1.4, e.z, '#ef4444', 1.7);
    }

    // Slow Burn DoT (-3 HP every 0.55s)
    if (e.burnTimer > 0) {
      e.burnTimer = Math.max(0, e.burnTimer - dt);
      e.burnTickAccum += dt;
      if (e.burnTickAccum >= 0.55) {
        e.burnTickAccum = 0;
        e.hp = Math.max(0, e.hp - 3);
        e.lastHitLabel = '-3 BURN';
        e.lastHitTimer = 0.5;
        spawnDamageNumber(e.x, e.y + 2.35, e.z, '-3', '#fb923c');
        if (e.hp <= 0) {
          triggerDeath();
          return;
        }
      }
    }

    // Apply Gravity Vortex Pull (Power 3)
    for (const vx of liveInputState.activeVortexes) {
      const dxV = vx.x - e.x;
      const dzV = vx.z - e.z;
      const dV = Math.hypot(dxV, dzV);
      if (dV < 10.5 && dV > 0.6) {
        const pull = 12 * cfg.poise;
        e.x += (dxV / dV) * pull * dt;
        e.z += (dzV / dV) * pull * dt;
      }
    }

    // Knockback velocity decay
    e.x += e.vx * dt;
    e.z += e.vz * dt;
    e.vx *= Math.exp(-8 * dt);
    e.vz *= Math.exp(-8 * dt);

    function triggerDeath() {
      e.alive = false;
      e.aiState = 'Death';
      e.deathTimer = 0.7;
      e.respawnTimer = cfg.isElite ? 35 : 22;
      e.burnTimer = 0;
      spawnImpactBurst(e.x, e.y + 1.2, e.z, cfg.accentColor, 1.5);
      spawnAnimeDust(e.x, e.y, e.z, 5);
      incrementEnemiesDefeated();
      const st = useGameStore.getState();
      setSpirit(st.spirit + (cfg.isElite ? 35 : 15));
      if (cfg.isElite) {
        unlockPower('solar_beam', 'ELITE DEFEATED — Unlocked Solar Beam [4 / R]!');
      }
      playSfx('soul', soundEnabled);
    }

    if (e.hp <= 0) {
      triggerDeath();
      return;
    }

    const [px, py, pz] = liveInputState.playerPositionRef;
    const dxP = px - e.x;
    const dzP = pz - e.z;
    const distPlayer = Math.hypot(dxP, dzP);
    const isInvuln = performance.now() < liveInputState.playerInvulnUntil;

    // -------------------------------------------------------------------------
    // Shared Enemy AI State Machine: Stagger -> Telegraph -> Attack -> Chase -> Patrol
    // -------------------------------------------------------------------------
    if (e.aiState === 'Stagger') {
      e.stateTimer -= dt;
      if (e.stateTimer <= 0) {
        e.aiState = 'Chase';
      }
    } else if (e.aiState === 'Telegraph') {
      e.stateTimer -= dt;
      e.yaw = Math.atan2(dxP, dzP);

      if (e.stateTimer <= 0) {
        e.aiState = 'Attack';
        e.swingAnim = 1;
        e.attackCooldown = cfg.attackCooldown * (e.phase2 ? 0.75 : 1);

        if (cfg.type === 'ranged_caster') {
          const dirLen = Math.max(0.01, distPlayer);
          enemyProjectileQueue.push({
            x: e.x + (dxP / dirLen) * 0.9,
            y: e.y + 1.35,
            z: e.z + (dzP / dirLen) * 0.9,
            vx: (dxP / dirLen) * 14.5,
            vy: ((py + 1.0 - (e.y + 1.35)) / dirLen) * 14.5,
            vz: (dzP / dirLen) * 14.5,
            damage: cfg.damage,
          });
        } else if (cfg.type === 'heavy_bruiser' || (cfg.isElite && e.phase2)) {
          const hitRad = cfg.aoeRadius || 4.4;
          spawnImpactBurst(e.x, e.y + 0.4, e.z, '#ef4444', 1.6);
          spawnAnimeDust(e.x, e.y, e.z, 5);
          if (distPlayer < hitRad && py < e.y + 2.0 && !isInvuln) {
            damagePlayer(cfg.damage);
            playSfx('hit', soundEnabled);
          }
          // Heavy bruiser has brief vulnerable recovery after slam
          e.aiState = 'Stagger';
          e.stateTimer = 0.75;
        } else {
          // Swarm rusher / melee lunge
          const dirLen = Math.max(0.01, distPlayer);
          e.vx += (dxP / dirLen) * 11;
          e.vz += (dzP / dirLen) * 11;
          if (distPlayer < cfg.attackRange + 0.9 && py < e.y + 1.8 && !isInvuln) {
            damagePlayer(cfg.damage);
            playSfx('hit', soundEnabled);
          }
        }
        if (e.aiState === 'Attack') {
          e.aiState = 'Chase';
        }
      }
    } else if (distPlayer < cfg.aggroRange && pz > -42) {
      e.aiState = 'Chase';
      e.yaw = Math.atan2(dxP, dzP);

      if (cfg.type === 'ranged_caster') {
        if (distPlayer < 5.0) {
          // Blink/reposition away when player approaches closely
          e.x -= (dxP / Math.max(0.1, distPlayer)) * cfg.speed * 1.3 * dt;
          e.z -= (dzP / Math.max(0.1, distPlayer)) * cfg.speed * 1.3 * dt;
        } else if (distPlayer > cfg.keepDistance) {
          e.x += (dxP / distPlayer) * cfg.speed * dt;
          e.z += (dzP / distPlayer) * cfg.speed * dt;
        }
      } else if (cfg.type === 'swarm_rusher' && e.attackCooldown > 0.3 && distPlayer < 5.2) {
        // Pack circling strafe before lunging
        const perpX = -dzP / Math.max(0.1, distPlayer);
        const perpZ = dxP / Math.max(0.1, distPlayer);
        e.x += perpX * cfg.speed * 0.65 * dt;
        e.z += perpZ * cfg.speed * 0.65 * dt;
      } else if (distPlayer > cfg.attackRange * 0.8) {
        const spd = cfg.speed * (e.burnTimer > 0 ? 0.85 : 1) * (e.phase2 ? 1.25 : 1);
        e.x += (dxP / distPlayer) * spd * dt;
        e.z += (dzP / distPlayer) * spd * dt;
      }

      if (distPlayer <= cfg.attackRange && e.attackCooldown <= 0) {
        e.aiState = 'Telegraph';
        e.stateTimer = cfg.telegraphTime * (e.phase2 ? 0.8 : 1);
      }
    } else {
      e.aiState = 'Patrol';
      const pX = e.homeX + Math.sin(t * 0.6 + e.seedOffset) * 3.8;
      const pZ = e.homeZ + Math.cos(t * 0.5 + e.seedOffset) * 3.8;
      const dxH = pX - e.x;
      const dzH = pZ - e.z;
      const dH = Math.hypot(dxH, dzH);
      if (dH > 0.25) {
        e.x += (dxH / dH) * cfg.patrolSpeed * dt;
        e.z += (dzH / dH) * cfg.patrolSpeed * dt;
        e.yaw = Math.atan2(dxH, dzH);
      }
    }

    // Keep out of Tree of Life center and Scorched Square boss platform
    const rCenter = Math.hypot(e.x, e.z);
    if (rCenter < 6.4) {
      const push = 6.4 / Math.max(0.01, rCenter);
      e.x *= push;
      e.z *= push;
    }
    const dxB = e.x;
    const dzB = e.z + 76;
    const dBoss = Math.hypot(dxB, dzB);
    if (dBoss < 23.5) {
      const push = 23.5 / Math.max(0.01, dBoss);
      e.x = dxB * push;
      e.z = -76 + dzB * push;
    }

    // Dynamic Infinite Frontier enemy relocation when player travels far away
    if (e.isFrontier && distPlayer > 68) {
      const angle = e.seedOffset + t * 0.35;
      e.homeX = px + Math.cos(angle) * 26;
      e.homeZ = pz + Math.sin(angle) * 26;
      e.x = e.homeX;
      e.z = e.homeZ;
      e.aiState = 'Patrol';
    }

    e.y = getIslandHeight(e.x, e.z);

    // Sync Visuals
    if (group) {
      group.visible = true;
      group.scale.setScalar(cfg.scale);
      group.position.set(e.x, e.y, e.z);
      group.rotation.y = e.yaw;
    }

    // Telegraph warning ground cue + glowing eyes
    const isTelegraphing = e.aiState === 'Telegraph';
    if (telegraphRingRef.current && telegraphFillRef.current) {
      telegraphRingRef.current.visible = isTelegraphing;
      telegraphFillRef.current.visible = isTelegraphing;
      if (isTelegraphing) {
        const warnRadius = (cfg.aoeRadius || cfg.attackRange) / cfg.scale;
        const progress = 1 - Math.max(0, e.stateTimer / cfg.telegraphTime);
        telegraphRingRef.current.scale.setScalar(warnRadius);
        telegraphFillRef.current.scale.setScalar(warnRadius * progress);
      }
    }
    if (eyeGlowRef.current) {
      eyeGlowRef.current.scale.setScalar(isTelegraphing ? 1.55 : 1.0);
    }

    if (eliteAuraRef.current) {
      eliteAuraRef.current.visible = Boolean(e.phase2);
      if (e.phase2) eliteAuraRef.current.rotation.z = t * 3.5;
    }

    if (hpGroupRef.current) {
      hpGroupRef.current.lookAt(state.camera.position);
    }
    if (hpFillRef.current) {
      const ratio = Math.max(0.001, e.hp / cfg.maxHp);
      hpFillRef.current.scale.x = ratio;
      hpFillRef.current.position.x = -(1 - ratio) * 0.65;
    }

    if (flameRef.current) {
      const burning = e.burnTimer > 0;
      flameRef.current.visible = burning;
      if (burning) {
        flameRef.current.rotation.y = t * 6;
        const flick = 0.9 + Math.sin(t * 18 + e.seedOffset) * 0.22;
        flameRef.current.scale.set(flick, 0.9 + Math.cos(t * 14) * 0.25, flick);
      }
    }

    if (armRef.current) {
      const windup = isTelegraphing ? -0.9 : 0;
      armRef.current.rotation.x = windup - e.swingAnim * 1.45;
    }

    // Hit-flash & burn emissive shading
    if (e.flashTimer > 0) {
      bodyMat.emissive.set('#ffffff');
      bodyMat.emissiveIntensity = 1.6;
    } else if (e.burnTimer > 0) {
      bodyMat.emissive.set('#ea580c');
      bodyMat.emissiveIntensity = 0.95;
    } else if (e.phase2) {
      bodyMat.emissive.set('#dc2626');
      bodyMat.emissiveIntensity = 0.65;
    } else {
      bodyMat.emissive.set(cfg.accentColor);
      bodyMat.emissiveIntensity = 0.14;
    }
  });

  return (
    <group ref={groupRef} position={[spawn.pos[0], 0, spawn.pos[1]]}>
      {/* Archetype Body + Ink Outline */}
      {cfg.type === 'swarm_rusher' ? (
        <group ref={bodyMeshRef}>
          <mesh position={[0, 0.72, 0]} castShadow material={bodyMat}>
            <boxGeometry args={[0.62, 0.56, 1.05]} />
          </mesh>
          <mesh position={[0, 0.72, 0]} material={outlineMat}>
            <boxGeometry args={[0.62, 0.56, 1.05]} />
          </mesh>
          <mesh position={[0, 1.05, 0.52]} castShadow material={bodyMat}>
            <dodecahedronGeometry args={[0.3, 0]} />
          </mesh>
          <mesh position={[0, 1.05, 0.52]} material={outlineMat}>
            <dodecahedronGeometry args={[0.3, 0]} />
          </mesh>
        </group>
      ) : cfg.type === 'ranged_caster' ? (
        <group ref={bodyMeshRef}>
          <mesh position={[0, 1.05, 0]} castShadow material={bodyMat}>
            <coneGeometry args={[0.48, 1.65, 6]} />
          </mesh>
          <mesh position={[0, 1.05, 0]} material={outlineMat}>
            <coneGeometry args={[0.48, 1.65, 6]} />
          </mesh>
          <mesh position={[0, 1.98, 0]} castShadow material={bodyMat}>
            <octahedronGeometry args={[0.3, 0]} />
          </mesh>
          <mesh position={[0, 1.98, 0]} material={outlineMat}>
            <octahedronGeometry args={[0.3, 0]} />
          </mesh>
        </group>
      ) : (
        <group ref={bodyMeshRef}>
          <mesh position={[0, 0.98, 0]} castShadow material={bodyMat}>
            <cylinderGeometry args={[0.45, 0.58, 1.45, 6]} />
          </mesh>
          <mesh position={[0, 0.98, 0]} material={outlineMat}>
            <cylinderGeometry args={[0.45, 0.58, 1.45, 6]} />
          </mesh>
          <mesh position={[0, 1.9, 0]} castShadow material={bodyMat}>
            <dodecahedronGeometry args={[0.36, 0]} />
          </mesh>
          <mesh position={[0, 1.9, 0]} material={outlineMat}>
            <dodecahedronGeometry args={[0.36, 0]} />
          </mesh>
          {cfg.isElite && (
            <>
              <mesh position={[-0.22, 2.28, 0]} rotation={[0, 0, 0.35]}>
                <coneGeometry args={[0.09, 0.42, 4]} />
                <meshBasicMaterial color="#fde047" toneMapped={false} />
              </mesh>
              <mesh position={[0.22, 2.28, 0]} rotation={[0, 0, -0.35]}>
                <coneGeometry args={[0.09, 0.42, 4]} />
                <meshBasicMaterial color="#fde047" toneMapped={false} />
              </mesh>
            </>
          )}
        </group>
      )}

      {/* Glowing Telegraph Eyes */}
      <group
        ref={eyeGlowRef}
        position={[0, cfg.type === 'swarm_rusher' ? 1.08 : 1.92, cfg.type === 'swarm_rusher' ? 0.78 : 0.32]}
      >
        <mesh position={[-0.1, 0, 0]}>
          <boxGeometry args={[0.08, 0.06, 0.05]} />
          <meshBasicMaterial color="#fb7185" toneMapped={false} />
        </mesh>
        <mesh position={[0.1, 0, 0]}>
          <boxGeometry args={[0.08, 0.06, 0.05]} />
          <meshBasicMaterial color="#fb7185" toneMapped={false} />
        </mesh>
      </group>

      {/* Weapon / Staff Arm */}
      <group ref={armRef} position={[0.5, 1.25, 0]}>
        <mesh position={[0, -0.18, 0.38]} rotation={[Math.PI / 2.2, 0, 0]} castShadow>
          <boxGeometry args={[0.11, 0.95, 0.16]} />
          <meshToonMaterial
            color={cfg.accentColor}
            emissive={cfg.accentColor}
            emissiveIntensity={0.85}
            gradientMap={gradientMap}
          />
        </mesh>
      </group>

      {/* Anime Red Ground Warning Telegraph Ring & Fill */}
      <mesh
        ref={telegraphRingRef}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.07, 0]}
        visible={false}
      >
        <ringGeometry args={[0.88, 1.0, 28]} />
        <meshBasicMaterial color="#ef4444" transparent opacity={0.9} toneMapped={false} />
      </mesh>
      <mesh
        ref={telegraphFillRef}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.06, 0]}
        visible={false}
      >
        <circleGeometry args={[1.0, 28]} />
        <meshBasicMaterial color="#ef4444" transparent opacity={0.28} depthWrite={false} />
      </mesh>

      {/* Phase-2 Elite Crimson Aura */}
      <mesh
        ref={eliteAuraRef}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.09, 0]}
        visible={false}
      >
        <ringGeometry args={[0.95, 1.32, 24]} />
        <meshBasicMaterial color="#ef4444" toneMapped={false} />
      </mesh>

      {/* Burning Flames when hit by Fire Power */}
      <group ref={flameRef} position={[0, 1.15, 0]} visible={false}>
        <mesh position={[0, 0.2, 0]}>
          <coneGeometry args={[0.68, 1.7, 6]} />
          <meshBasicMaterial color="#f97316" transparent opacity={0.78} toneMapped={false} />
        </mesh>
        <mesh position={[0.22, 0.45, 0.15]}>
          <coneGeometry args={[0.42, 1.25, 5]} />
          <meshBasicMaterial color="#fde047" transparent opacity={0.85} toneMapped={false} />
        </mesh>
      </group>

      {/* Grounded Contact Shadow Decal */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
        <circleGeometry args={[0.88, 16]} />
        <meshBasicMaterial color="#111d18" transparent opacity={0.44} depthWrite={false} />
      </mesh>

      {/* Billboard Cel-Shaded Health Bar */}
      <group ref={hpGroupRef} position={[0, 2.75, 0]}>
        <mesh position={[0, 0, -0.01]}>
          <planeGeometry args={[1.4, 0.22]} />
          <meshBasicMaterial color="#090d16" transparent opacity={0.82} />
        </mesh>
        <mesh ref={hpFillRef} position={[0, 0, 0.01]}>
          <planeGeometry args={[1.3, 0.14]} />
          <meshBasicMaterial color={cfg.isElite ? '#fde047' : '#ef4444'} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}
