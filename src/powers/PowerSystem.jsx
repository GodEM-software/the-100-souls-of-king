import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { TREE_PROPS } from '../data/worldProps';
import {
  spawnAnimeDust,
  spawnImpactBurst,
  triggerCameraShake,
  triggerHitStop,
} from '../graphics/AnimeVFX';
import { liveInputState, useGameStore } from '../store/useGameStore';
import { getIslandHeight } from '../utils/terrain';
import { playSfx } from '../utils/toonMaterial';
import { POWER_SLOTS } from './powerConfigs';

const MAX_FIREBALLS = 5;
const MAX_AFTERIMAGES = 6;
const MAX_VORTEXES = 2;
const MAX_BEAMS = 2;

export function PowerSystem() {
  const phase = useGameStore((s) => s.phase);
  const soundEnabled = useGameStore((s) => s.soundEnabled);

  const fireballMeshes = useRef([]);
  const fireballStates = useRef(
    Array.from({ length: MAX_FIREBALLS }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      ignitedSet: new Set(),
    })),
  );

  const afterimageMeshes = useRef([]);
  const afterimageStates = useRef(
    Array.from({ length: MAX_AFTERIMAGES }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      age: 0,
      life: 0.45,
    })),
  );

  const vortexMeshes = useRef([]);
  const vortexStates = useRef(
    Array.from({ length: MAX_VORTEXES }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      age: 0,
      duration: 1.2,
      detonated: false,
    })),
  );

  const beamMeshes = useRef([]);
  const beamStates = useRef(
    Array.from({ length: MAX_BEAMS }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      age: 0,
      life: 0.85,
    })),
  );

  const cooldownsRef = useRef({ 1: 0, 2: 0, 3: 0, 4: 0 });
  const spiritRegenSyncRef = useRef(0);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const store = useGameStore.getState();

    // Passive Spirit regeneration (+10 / sec)
    if (phase === 'phase1' || phase === 'phase2_boss' || phase === 'phase3_tree') {
      spiritRegenSyncRef.current += dt;
      for (const s of [1, 2, 3, 4]) {
        if (cooldownsRef.current[s] > 0) {
          cooldownsRef.current[s] = Math.max(0, cooldownsRef.current[s] - dt);
        }
      }
      if (spiritRegenSyncRef.current >= 0.1) {
        const gain = spiritRegenSyncRef.current * 10;
        spiritRegenSyncRef.current = 0;
        if (store.spirit < store.maxSpirit) {
          store.setSpirit(store.spirit + gain);
        }
        // Gentle out-of-combat HP recovery in Phase 1 / Phase 3
        if (
          (phase === 'phase1' || phase === 'phase3_tree') &&
          store.health < store.maxHealth &&
          Date.now() - store.bossHitFlash > 5000
        ) {
          store.healPlayer(0.25);
        }
        store.setPowerCooldowns({ ...cooldownsRef.current });
      }
    }

    // Consume queued Power cast (1-4, F, R)
    let requestedSlot = liveInputState.powerSlotQueued;
    liveInputState.powerSlotQueued = null;
    if (liveInputState.fireQueued) {
      liveInputState.fireQueued = false;
      requestedSlot = 1;
    }
    if (liveInputState.novaQueued) {
      liveInputState.novaQueued = false;
      requestedSlot = 4;
    }

    if (
      requestedSlot &&
      !store.activeDialogue &&
      phase !== 'title' &&
      phase !== 'intro' &&
      phase !== 'sacrifice' &&
      phase !== 'ended'
    ) {
      const cfg = POWER_SLOTS.find((p) => p.slot === requestedSlot);
      if (cfg) {
        const isBoss = phase === 'phase2_boss';
        const isUnlocked = store.unlockedPowers.includes(cfg.id);

        if (!isUnlocked) {
          store.setFireNotice('Locked: Gather 1 Soul or defeat Ashen Herald (Elite)!');
        } else if (cfg.requiresFire && !store.powers.fireBending) {
          store.setFireNotice('Fire Bending has been permanently sacrificed.');
        } else if (isBoss && cfg.slot !== 2) {
          store.setFireNotice('You cannot attack Kaelen — use Astral Blink [2] or Dash to dodge!');
        } else if (cooldownsRef.current[cfg.slot] > 0) {
          store.setFireNotice(`${cfg.name} cooling down (${cooldownsRef.current[cfg.slot].toFixed(1)}s)`);
        } else if (store.spirit < cfg.cost) {
          store.setFireNotice(`Not enough Spirit (${Math.floor(store.spirit)}/${cfg.cost})`);
        } else {
          // Cast Power!
          store.setActivePowerSlot(cfg.slot);
          store.setSpirit(store.spirit - cfg.cost);
          cooldownsRef.current[cfg.slot] = cfg.cooldown;
          liveInputState.castAnimUntil = performance.now() + 260;

          const [px, py, pz] = liveInputState.playerPositionRef;
          const yaw = liveInputState.playerFacingYaw;
          const dirX = Math.sin(yaw);
          const dirZ = Math.cos(yaw);

          if (cfg.slot === 1) {
            // POWER 1: Crimson Flame Slash / Fire Burst
            const slot = fireballStates.current.find((b) => !b.active);
            if (slot) {
              const spawnX = px + dirX * 1.0;
              const spawnY = py + 1.25;
              const spawnZ = pz + dirZ * 1.0;

              let vx = dirX * 28;
              let vy = 0;
              let vz = dirZ * 28;
              if (store.isAiming && liveInputState.aimPoint) {
                const ax = liveInputState.aimPoint.x - spawnX;
                const ay = liveInputState.aimPoint.y - spawnY;
                const az = liveInputState.aimPoint.z - spawnZ;
                const len = Math.hypot(ax, ay, az) || 1;
                vx = (ax / len) * 31;
                vy = (ay / len) * 31;
                vz = (az / len) * 31;
              }
              slot.active = true;
              slot.x = spawnX;
              slot.y = spawnY;
              slot.z = spawnZ;
              slot.vx = vx;
              slot.vy = vy;
              slot.vz = vz;
              slot.age = 0;
              slot.ignitedSet.clear();
              playSfx('fire', soundEnabled);
            }
          } else if (cfg.slot === 2) {
            // POWER 2: Astral Blink / Wind Step (Afterimages + i-frames + Path Slash)
            liveInputState.playerInvulnUntil = performance.now() + 500;
            liveInputState.blinkImpulse = { vx: dirX * 34, vz: dirZ * 34, duration: 0.2 };
            triggerCameraShake(0.18);
            playSfx('dash', soundEnabled);

            for (let i = 0; i < 4; i++) {
              const cloneSlot = afterimageStates.current.find((a) => !a.active);
              if (!cloneSlot) break;
              const stepDist = i * 1.5;
              const cx = px + dirX * stepDist;
              const cz = pz + dirZ * stepDist;
              cloneSlot.active = true;
              cloneSlot.x = cx;
              cloneSlot.y = getIslandHeight(cx, cz);
              cloneSlot.z = cz;
              cloneSlot.yaw = yaw;
              cloneSlot.age = -i * 0.04;
              cloneSlot.life = 0.48;
            }
            spawnAnimeDust(px, py, pz, 5, '#d8fbff');

            if (!isBoss) {
              for (const enemy of liveInputState.activeEnemies) {
                const d = Math.hypot(enemy.x - (px + dirX * 3), enemy.z - (pz + dirZ * 3));
                if (d < 4.5) {
                  liveInputState.pendingEnemyHits.push({
                    id: enemy.id,
                    damage: 24,
                    applyBurn: false,
                    knockX: dirX * 9,
                    knockZ: dirZ * 9,
                    label: '-24 BLINK!',
                  });
                }
              }
            }
          } else if (cfg.slot === 3) {
            // POWER 3: Spirit Vortex (Gravity Pull + Shockwave Detonation)
            const slot = vortexStates.current.find((v) => !v.active);
            if (slot) {
              let vx = px + dirX * 6.5;
              let vz = pz + dirZ * 6.5;
              if (store.isAiming && liveInputState.aimPoint) {
                vx = liveInputState.aimPoint.x;
                vz = liveInputState.aimPoint.z;
              }
              slot.active = true;
              slot.x = vx;
              slot.y = getIslandHeight(vx, vz) + 1.25;
              slot.z = vz;
              slot.age = 0;
              slot.duration = 1.15;
              slot.detonated = false;
              triggerCameraShake(0.16);
              playSfx('nova', soundEnabled);
            }
          } else if (cfg.slot === 4) {
            // POWER 4: Solar / Lightning Beam Pillar (Sky Pillar + Ground Cracks + Heavy Stagger)
            const slot = beamStates.current.find((b) => !b.active);
            if (slot) {
              let bx = px + dirX * 5.8;
              let bz = pz + dirZ * 5.8;
              if (store.isAiming && liveInputState.aimPoint) {
                bx = liveInputState.aimPoint.x;
                bz = liveInputState.aimPoint.z;
              } else if (liveInputState.activeEnemies.length > 0) {
                // Snap beam onto nearest enemy in front within 14m
                let bestD = 14;
                for (const enemy of liveInputState.activeEnemies) {
                  const d = Math.hypot(enemy.x - px, enemy.z - pz);
                  if (d < bestD) {
                    bestD = d;
                    bx = enemy.x;
                    bz = enemy.z;
                  }
                }
              }

              const by = getIslandHeight(bx, bz);
              slot.active = true;
              slot.x = bx;
              slot.y = by;
              slot.z = bz;
              slot.age = 0;
              slot.life = 0.9;

              triggerHitStop(0.055, 0.36);
              spawnImpactBurst(bx, by + 0.6, bz, '#fde047', 2.2);
              spawnAnimeDust(bx, by, bz, 7);
              playSfx('nova', soundEnabled);

              if (store.powers.fireBending) {
                const trees = liveInputState.burnableTrees || TREE_PROPS.map((tr) => ({
                  id: tr.id,
                  x: tr.pos[0],
                  z: tr.pos[1],
                  scale: tr.scale,
                }));
                for (const tree of trees) {
                  if (Math.hypot(bx - tree.x, bz - tree.z) < 6.5) {
                    store.igniteTree(tree.id);
                  }
                }
              }

              for (const enemy of liveInputState.activeEnemies) {
                const dx = enemy.x - bx;
                const dz = enemy.z - bz;
                const dist = Math.hypot(dx, dz);
                if (dist < 5.2) {
                  liveInputState.pendingEnemyHits.push({
                    id: enemy.id,
                    damage: 55,
                    applyBurn: store.powers.fireBending,
                    stagger: 1.2,
                    knockX: (dx / Math.max(0.1, dist)) * 11,
                    knockZ: (dz / Math.max(0.1, dist)) * 11,
                    label: '-55 BEAM!',
                    grantSpirit: 8,
                  });
                }
              }
            }
          }
        }
      }
    }

    // -------------------------------------------------------------------------
    // Update Power 1: Fireball Projectiles
    // -------------------------------------------------------------------------
    fireballStates.current.forEach((b, idx) => {
      const mesh = fireballMeshes.current[idx];
      if (!mesh) return;
      if (!b.active) {
        mesh.visible = false;
        return;
      }
      b.age += dt;
      if (b.age > 1.25) {
        b.active = false;
        mesh.visible = false;
        return;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      const minH = getIslandHeight(b.x, b.z) + 0.45;
      if (b.y < minH) {
        b.y = minH;
        b.vy = Math.max(0, b.vy);
      }
      mesh.visible = true;
      mesh.position.set(b.x, b.y, b.z);
      mesh.rotation.y += dt * 10;
      mesh.scale.setScalar(1 + b.age * 1.3);

      const burnTrees = liveInputState.burnableTrees || TREE_PROPS.map((tr) => ({
        id: tr.id,
        x: tr.pos[0],
        z: tr.pos[1],
        scale: tr.scale,
      }));
      for (const tree of burnTrees) {
        if (b.ignitedSet.has(tree.id)) continue;
        const treeMidY = getIslandHeight(tree.x, tree.z) + 2.2 * tree.scale;
        if (
          Math.hypot(b.x - tree.x, b.z - tree.z) < 2.6 * tree.scale &&
          Math.abs(b.y - treeMidY) < 4.5 * tree.scale
        ) {
          b.ignitedSet.add(tree.id);
          store.igniteTree(tree.id);
          spawnImpactBurst(b.x, b.y, b.z, '#fb923c', 1.1);
          playSfx('fire', soundEnabled);
        }
      }

      for (const enemy of liveInputState.activeEnemies) {
        if (Math.hypot(b.x - enemy.x, b.y - (enemy.y + 1.15), b.z - enemy.z) < 2.15) {
          const speedLen = Math.hypot(b.vx, b.vz) || 1;
          liveInputState.pendingEnemyHits.push({
            id: enemy.id,
            damage: 20,
            applyBurn: true,
            knockX: (b.vx / speedLen) * 5.5,
            knockZ: (b.vz / speedLen) * 5.5,
            label: '-20 FIRE!',
          });
          spawnImpactBurst(b.x, b.y, b.z, '#f97316', 1.25);
          triggerHitStop(0.036, 0.14);
          playSfx('hit', soundEnabled);
          b.active = false;
          mesh.visible = false;
          break;
        }
      }
    });

    // -------------------------------------------------------------------------
    // Update Power 2: Astral Blink Afterimage Clones
    // -------------------------------------------------------------------------
    afterimageStates.current.forEach((a, idx) => {
      const mesh = afterimageMeshes.current[idx];
      if (!mesh) return;
      if (!a.active) {
        mesh.visible = false;
        return;
      }
      a.age += dt;
      if (a.age < 0) {
        mesh.visible = false;
        return;
      }
      if (a.age >= a.life) {
        a.active = false;
        mesh.visible = false;
        return;
      }
      const fade = 1 - a.age / a.life;
      mesh.visible = true;
      mesh.position.set(a.x, a.y, a.z);
      mesh.rotation.y = a.yaw;
      mesh.scale.setScalar(0.95 + (1 - fade) * 0.25);
      mesh.children.forEach((c) => {
        if (c.material) c.material.opacity = fade * 0.65;
      });
    });

    // -------------------------------------------------------------------------
    // Update Power 3: Spirit Vortex Gravity Pull & Shockwave Detonation
    // -------------------------------------------------------------------------
    const activeVortexCoords = [];
    vortexStates.current.forEach((v, idx) => {
      const mesh = vortexMeshes.current[idx];
      if (!mesh) return;
      if (!v.active) {
        mesh.visible = false;
        return;
      }
      v.age += dt;
      if (v.age < v.duration) {
        activeVortexCoords.push({ x: v.x, z: v.z });
        mesh.visible = true;
        mesh.position.set(v.x, v.y, v.z);
        mesh.rotation.y = t * 5.5;
        const pulse = 1 + Math.sin(t * 14) * 0.12;
        mesh.scale.setScalar(pulse);
      } else if (!v.detonated) {
        v.detonated = true;
        v.active = false;
        mesh.visible = false;

        spawnImpactBurst(v.x, v.y, v.z, '#c084fc', 2.0);
        triggerHitStop(0.05, 0.28);
        playSfx('nova', soundEnabled);

        for (const enemy of liveInputState.activeEnemies) {
          const dx = enemy.x - v.x;
          const dz = enemy.z - v.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 6.8) {
            liveInputState.pendingEnemyHits.push({
              id: enemy.id,
              damage: 38,
              applyBurn: false,
              stagger: 0.85,
              knockX: (dx / Math.max(0.1, dist)) * 12,
              knockZ: (dz / Math.max(0.1, dist)) * 12,
              label: '-38 VORTEX!',
            });
          }
        }
      }
    });
    liveInputState.activeVortexes = activeVortexCoords;

    // -------------------------------------------------------------------------
    // Update Power 4: Solar / Lightning Beam Pillar & Ground Cracks
    // -------------------------------------------------------------------------
    beamStates.current.forEach((b, idx) => {
      const mesh = beamMeshes.current[idx];
      if (!mesh) return;
      if (!b.active) {
        mesh.visible = false;
        return;
      }
      b.age += dt;
      if (b.age >= b.life) {
        b.active = false;
        mesh.visible = false;
        return;
      }
      const p = b.age / b.life;
      const beamScaleXZ = Math.max(0.05, 1 - p * 0.75);
      mesh.visible = true;
      mesh.position.set(b.x, b.y, b.z);
      mesh.children[0].scale.set(beamScaleXZ, 1, beamScaleXZ); // Vertical pillar
      mesh.children[1].scale.set(beamScaleXZ * 1.4, 1, beamScaleXZ * 1.4); // Outer aura
      mesh.children[2].scale.setScalar(1 + p * 0.35); // Ground crack decal
    });
  });

  return (
    <group>
      {/* Power 1: Fireball Projectiles */}
      {Array.from({ length: MAX_FIREBALLS }).map((_, idx) => (
        <group
          key={`ps-fire-${idx}`}
          ref={(el) => {
            fireballMeshes.current[idx] = el;
          }}
          visible={false}
        >
          <mesh>
            <icosahedronGeometry args={[0.45, 0]} />
            <meshStandardMaterial
              color="#fb923c"
              emissive="#f97316"
              emissiveIntensity={2.5}
              toneMapped={false}
            />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.72, 0.08, 6, 18]} />
            <meshBasicMaterial color="#fde047" toneMapped={false} />
          </mesh>
        </group>
      ))}

      {/* Power 2: Translucent Astral Blink Afterimage Clones */}
      {Array.from({ length: MAX_AFTERIMAGES }).map((_, idx) => (
        <group
          key={`ps-afterimage-${idx}`}
          ref={(el) => {
            afterimageMeshes.current[idx] = el;
          }}
          visible={false}
        >
          <mesh position={[0, 1.0, 0]}>
            <cylinderGeometry args={[0.26, 0.34, 1.25, 6]} />
            <meshBasicMaterial color="#38bdf8" transparent opacity={0.55} toneMapped={false} />
          </mesh>
          <mesh position={[0, 1.78, 0]}>
            <dodecahedronGeometry args={[0.24, 0]} />
            <meshBasicMaterial color="#bae6fd" transparent opacity={0.65} toneMapped={false} />
          </mesh>
        </group>
      ))}

      {/* Power 3: Swirling Spirit Vortex Orbs */}
      {Array.from({ length: MAX_VORTEXES }).map((_, idx) => (
        <group
          key={`ps-vortex-${idx}`}
          ref={(el) => {
            vortexMeshes.current[idx] = el;
          }}
          visible={false}
        >
          <mesh>
            <icosahedronGeometry args={[0.68, 1]} />
            <meshBasicMaterial color="#c084fc" toneMapped={false} />
          </mesh>
          <mesh rotation={[Math.PI / 2.4, 0, 0]}>
            <torusGeometry args={[1.9, 0.09, 6, 28]} />
            <meshBasicMaterial color="#e9d5ff" toneMapped={false} />
          </mesh>
          <mesh rotation={[-Math.PI / 3, 0.5, 0]}>
            <torusGeometry args={[2.6, 0.07, 6, 28]} />
            <meshBasicMaterial color="#a855f7" toneMapped={false} />
          </mesh>
        </group>
      ))}

      {/* Power 4: Solar / Lightning Beam Pillar + Ground-Crack Decal */}
      {Array.from({ length: MAX_BEAMS }).map((_, idx) => (
        <group
          key={`ps-beam-${idx}`}
          ref={(el) => {
            beamMeshes.current[idx] = el;
          }}
          visible={false}
        >
          <mesh position={[0, 14, 0]}>
            <cylinderGeometry args={[1.1, 1.35, 28, 12]} />
            <meshBasicMaterial color="#fef08a" transparent opacity={0.9} toneMapped={false} />
          </mesh>
          <mesh position={[0, 14, 0]}>
            <cylinderGeometry args={[1.7, 2.2, 28, 12, 1, true]} />
            <meshBasicMaterial
              color="#38bdf8"
              transparent
              opacity={0.42}
              side={THREE.DoubleSide}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          {/* Glowing Ground-Crack Impact Ring & Fissures */}
          <group position={[0, 0.07, 0]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[2.4, 3.6, 24]} />
              <meshBasicMaterial color="#fde047" transparent opacity={0.9} toneMapped={false} />
            </mesh>
            {[0, 1, 2, 3].map((k) => (
              <mesh
                key={k}
                rotation={[-Math.PI / 2, 0, (k * Math.PI) / 4]}
                position={[0, 0.01, 0]}
              >
                <planeGeometry args={[6.4, 0.24]} />
                <meshBasicMaterial color="#fb923c" transparent opacity={0.88} toneMapped={false} />
              </mesh>
            ))}
          </group>
        </group>
      ))}
    </group>
  );
}
