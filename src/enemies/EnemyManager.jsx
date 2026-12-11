import React, { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { spawnDamageNumber } from '../graphics/AnimeVFX';
import { liveInputState, useGameStore } from '../store/useGameStore';
import { getIslandHeight } from '../utils/terrain';
import { playSfx } from '../utils/toonMaterial';
import { BaseEnemy, EnemyProjectilePool } from './BaseEnemy';
import { ENEMY_ARCHETYPES, REGIONAL_ZONES } from './enemyConfigs';

const FRONTIER_ARCHETYPES = ['swarm_rusher', 'ranged_caster', 'heavy_bruiser', 'swarm_rusher'];

function createInitialRegistry() {
  const map = new Map();
  let idx = 0;
  for (const zone of REGIONAL_ZONES) {
    for (const sp of zone.spawns) {
      const cfg = ENEMY_ARCHETYPES[sp.archetype];
      map.set(sp.id, {
        id: sp.id,
        zoneId: zone.id,
        archetype: sp.archetype,
        label: cfg.label,
        homeX: sp.pos[0],
        homeZ: sp.pos[1],
        x: sp.pos[0],
        y: getIslandHeight(sp.pos[0], sp.pos[1]),
        z: sp.pos[1],
        vx: 0,
        vz: 0,
        yaw: idx * 1.1,
        hp: cfg.maxHp,
        maxHp: cfg.maxHp,
        alive: true,
        aiState: 'Patrol',
        stateTimer: 0,
        burnTimer: 0,
        burnTickAccum: 0,
        flashTimer: 0,
        attackCooldown: 1.0,
        swingAnim: 0,
        deathTimer: 0,
        respawnTimer: 0,
        phase2: false,
        lastHitLabel: '',
        lastHitTimer: 0,
        seedOffset: idx * 1.7,
        isFrontier: false,
      });
      idx += 1;
    }
  }

  // 4 Infinite Frontier enemy packs that roam wherever King Saran explores beyond the Sanctuary
  FRONTIER_ARCHETYPES.forEach((arch, fIdx) => {
    const cfg = ENEMY_ARCHETYPES[arch];
    const angle = (fIdx / FRONTIER_ARCHETYPES.length) * Math.PI * 2;
    const fx = Math.cos(angle) * 76;
    const fz = Math.sin(angle) * 76;
    map.set(`frontier-${fIdx}`, {
      id: `frontier-${fIdx}`,
      zoneId: 'frontier_infinite',
      archetype: arch,
      label: cfg.label,
      homeX: fx,
      homeZ: fz,
      x: fx,
      y: getIslandHeight(fx, fz),
      z: fz,
      vx: 0,
      vz: 0,
      yaw: angle,
      hp: cfg.maxHp,
      maxHp: cfg.maxHp,
      alive: true,
      aiState: 'Patrol',
      stateTimer: 0,
      burnTimer: 0,
      burnTickAccum: 0,
      flashTimer: 0,
      attackCooldown: 1.0,
      swingAnim: 0,
      deathTimer: 0,
      respawnTimer: 0,
      phase2: false,
      lastHitLabel: '',
      lastHitTimer: 0,
      seedOffset: fIdx * 1.57,
      isFrontier: true,
    });
  });
  return map;
}

/**
 * Regional Spawner & Combat Coordinator for all 4 enemy archetypes.
 * Automatically sleeps distant regions and routes player hits / vortex pulls / HUD telemetry.
 */
export function EnemyManager() {
  const phase = useGameStore((s) => s.phase);
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const setSpirit = useGameStore((s) => s.setSpirit);

  const registryRef = useRef(null);
  if (!registryRef.current) {
    registryRef.current = createInitialRegistry();
  }

  const prevPhaseRef = useRef(phase);
  if (prevPhaseRef.current !== phase && (phase === 'title' || phase === 'intro')) {
    registryRef.current = createInitialRegistry();
    prevPhaseRef.current = phase;
  } else {
    prevPhaseRef.current = phase;
  }

  const [awakeZones, setAwakeZones] = useState({
    meadow_east: true,
    lagoon_west: true,
    northern_ruins: true,
    frontier_infinite: false,
  });
  const zoneCheckAccumRef = useRef(0);

  const flattenedSpawns = useMemo(() => {
    const arr = [];
    for (const zone of REGIONAL_ZONES) {
      for (const sp of zone.spawns) {
        arr.push({ ...sp, zoneId: zone.id });
      }
    }
    FRONTIER_ARCHETYPES.forEach((arch, fIdx) => {
      const angle = (fIdx / FRONTIER_ARCHETYPES.length) * Math.PI * 2;
      arr.push({
        id: `frontier-${fIdx}`,
        archetype: arch,
        pos: [Math.cos(angle) * 76, Math.sin(angle) * 76],
        zoneId: 'frontier_infinite',
      });
    });
    return arr;
  }, []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const combatActive = phase === 'phase1' || phase === 'phase3_tree';
    const registry = registryRef.current;

    if (!combatActive) {
      liveInputState.activeEnemies = [];
      liveInputState.engagedEnemy = null;
      return;
    }

    const [px, , pz] = liveInputState.playerPositionRef;

    // Regional wake/sleep check every 0.35s
    zoneCheckAccumRef.current += dt;
    if (zoneCheckAccumRef.current >= 0.35) {
      zoneCheckAccumRef.current = 0;
      const nextAwake = {
        frontier_infinite: Math.hypot(px, pz) > 48,
      };
      let changed = nextAwake.frontier_infinite !== awakeZones.frontier_infinite;
      for (const zone of REGIONAL_ZONES) {
        const d = Math.hypot(px - zone.center[0], pz - zone.center[1]);
        const awake = d <= zone.wakeRadius;
        nextAwake[zone.id] = awake;
        if (awake !== awakeZones[zone.id]) changed = true;
      }
      if (changed) setAwakeZones(nextAwake);
    }

    // Drain incoming player hits (Fireball, Slash Combo, Astral Blink, Vortex, Solar Beam)
    if (liveInputState.pendingEnemyHits.length > 0) {
      const hits = liveInputState.pendingEnemyHits.splice(0, liveInputState.pendingEnemyHits.length);
      for (const hit of hits) {
        const target = registry.get(hit.id);
        if (!target || !target.alive) continue;

        const cfg = ENEMY_ARCHETYPES[target.archetype];
        target.hp = Math.max(0, target.hp - hit.damage);
        target.flashTimer = 0.18;
        target.vx += (hit.knockX || 0) * cfg.poise;
        target.vz += (hit.knockZ || 0) * cfg.poise;
        target.lastHitLabel = hit.label || `-${hit.damage}`;
        target.lastHitTimer = 1.1;

        const popupColor = hit.applyBurn ? '#fb923c' : hit.stagger ? '#fde047' : '#ffffff';
        spawnDamageNumber(
          target.x,
          target.y + 2.45,
          target.z,
          hit.label || `-${hit.damage}`,
          popupColor,
        );

        if (hit.stagger && target.aiState !== 'Death') {
          target.aiState = 'Stagger';
          target.stateTimer = hit.stagger;
        }
        if (hit.applyBurn) {
          target.burnTimer = 4.6;
        }

        // Grant +6 Spirit energy on melee/ability hits
        if (hit.grantSpirit) {
          const st = useGameStore.getState();
          setSpirit(st.spirit + hit.grantSpirit);
        }

        if (target.hp <= 0) {
          playSfx('soul', soundEnabled);
        }
      }
    }

    // Publish active enemies & nearest engaged enemy for HUD
    const activeList = [];
    let nearest = null;
    let nearestDist = Infinity;

    for (const e of registry.values()) {
      if (!e.alive || !awakeZones[e.zoneId]) continue;
      activeList.push({
        id: e.id,
        name: e.label,
        hp: e.hp,
        maxHp: e.maxHp,
        x: e.x,
        y: e.y,
        z: e.z,
      });

      const d = Math.hypot(px - e.x, pz - e.z);
      if (d < 16 && d < nearestDist) {
        nearestDist = d;
        nearest = {
          name: e.label,
          hp: e.hp,
          maxHp: e.maxHp,
          burning: e.burnTimer > 0,
          staggered: e.aiState === 'Stagger',
          lastHit: e.lastHitTimer > 0 ? e.lastHitLabel : null,
        };
      }
    }

    liveInputState.activeEnemies = activeList;
    liveInputState.engagedEnemy = nearest;
  });

  return (
    <group>
      {flattenedSpawns.map((sp) => (
        <BaseEnemy
          key={sp.id}
          spawn={sp}
          regionAwake={Boolean(awakeZones[sp.zoneId])}
          runtimeState={registryRef.current.get(sp.id)}
        />
      ))}
      <EnemyProjectilePool />
    </group>
  );
}
