import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { BOSS_POSITION, SACRIFICE_SCRIPT, TREE_OF_LIFE_POSITION } from '../data/chapter1Story';
import { TREE_PROPS } from '../data/worldProps';
import {
  ActionRibbonTrail,
  spawnAnimeDust,
  spawnImpactBurst,
  triggerHitStop,
  vfxController,
} from '../graphics/AnimeVFX';
import { createInputBuffer } from '../hooks/useAnimationController';
import {
  liveInputState,
  useGameStore,
} from '../store/useGameStore';
import { getIslandHeight, WATER_LEVEL } from '../utils/terrain';
import { playSfx, speakLine } from '../utils/toonMaterial';
import { createInkOutlineMaterial } from '../graphics/InkOutline';
import { AnimeModel } from './AnimeModel';
import { ProceduralSaran } from './ProceduralMeshes';

const WALK_SPEED = 11.5;
const DASH_SPEED = 24.5;
const GRAVITY = 26;
const JUMP_IMPULSE = 11.2;
const AIM_BEAD_COUNT = 8;

/**
 * Infinite-world boundary handler:
 * - Allows unlimited roaming across the endless landscape in all directions.
 * - Keeps Boss Arena containment when fighting Kaelen (phase2_boss).
 * - Gently blocks premature entry onto Kaelen's Scorched Square before 9 souls are collected.
 */
function clampToPlayableArea(x, z, arenaUnlocked, phase) {
  if (phase === 'phase2_boss') {
    const dxB = x - BOSS_POSITION[0];
    const dzB = z - BOSS_POSITION[2];
    const distB = Math.hypot(dxB, dzB);
    if (distB > 18.5) {
      const s = 18.5 / distB;
      return [BOSS_POSITION[0] + dxB * s, BOSS_POSITION[2] + dzB * s];
    }
    return [x, z];
  }

  // Keep the Scorched Square sealed until all 9 small souls are gathered
  if (!arenaUnlocked) {
    const dxB = x - BOSS_POSITION[0];
    const dzB = z - BOSS_POSITION[2];
    const distB = Math.hypot(dxB, dzB);
    if (distB < 21.5) {
      const push = 21.5 / Math.max(0.01, distB);
      return [BOSS_POSITION[0] + dxB * push, BOSS_POSITION[2] + dzB * push];
    }
  }

  return [x, z];
}

export function Player() {
  const { camera, gl } = useThree();

  const phase = useGameStore((s) => s.phase);
  const powers = useGameStore((s) => s.powers);
  const activeDialogue = useGameStore((s) => s.activeDialogue);
  const collectedCount = useGameStore((s) => s.collectedSoulIds.length);
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const voiceEnabled = useGameStore((s) => s.voiceEnabled);

  const setPlayerPos = useGameStore((s) => s.setPlayerPos);
  const setMovementStates = useGameStore((s) => s.setMovementStates);
  const setProximity = useGameStore((s) => s.setProximity);
  const setAimState = useGameStore((s) => s.setAimState);
  const setSpirit = useGameStore((s) => s.setSpirit);
  const triggerSacrifice = useGameStore((s) => s.triggerSacrifice);

  const playerGroupRef = useRef();
  const modelTiltRef = useRef();
  const capeRef = useRef();
  const swordPivotRef = useRef();
  const swordTipRef = useRef();
  const rightHandBoneRef = useRef(null);
  const tmpHandPos = useMemo(() => new THREE.Vector3(), []);
  const tmpHandQuat = useMemo(() => new THREE.Quaternion(), []);
  const tmpParentQuat = useMemo(() => new THREE.Quaternion(), []);
  const gripOffsetQuat = useMemo(
    () => new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI * 0.34, 0.1, 0)),
    [],
  );
  const auraRingRef = useRef();
  const embersRef = useRef();
  const dashHaloRef = useRef();
  const contactShadowRef = useRef();
  const slashArcRef = useRef();
  const aimGroupRef = useRef();
  const aimReticleRef = useRef();
  const aimReticleMatRef = useRef();
  const aimBeadRefs = useRef([]);

  // 150ms Input Buffer for responsive combo canceling & chained powers
  const inputBuffer = useMemo(() => createInputBuffer(0.15), []);
  const propOutlineMat = useMemo(() => createInkOutlineMaterial({ width: 0.026 }), []);

  // Melee Combo state
  const comboStepRef = useRef(0);
  const comboResetTimerRef = useRef(0);
  const strikeCooldownRef = useRef(0);
  const slashAnimRef = useRef({ active: false, age: 0, step: 0 });

  // Fire Aim state
  const aimToggledRef = useRef(false);
  const rightMouseAimRef = useRef(false);
  const wasAimingRef = useRef(false);
  const aimPointRef = useRef(new THREE.Vector3(0, 1, 0));
  const aimTargetInfoRef = useRef(null);
  const camForwardRef = useRef(new THREE.Vector3());
  const shoulderOffsetRef = useRef(0);

  const keysRef = useRef(new Set());
  const draggingRef = useRef(false);
  const dragDistanceRef = useRef(0);
  const lastMouseRef = useRef({ x: 0, y: 0 });

  const posRef = useRef(new THREE.Vector3(0, 0, 14));
  const velRef = useRef(new THREE.Vector3(0, 0, 0));
  const camYawRef = useRef(0);
  const camPitchRef = useRef(0.38);
  const facingYawRef = useRef(Math.PI);

  const [animState, setAnimState] = useState('Idle');
  const [horizSpeedUi, setHorizSpeedUi] = useState(0);
  const [isDashingLocal, setIsDashingLocal] = useState(false);
  const [trailActive, setTrailActive] = useState(false);

  const smoothTargetRef = useRef(new THREE.Vector3(0, 1.8, 14));
  const desiredTargetRef = useRef(new THREE.Vector3());
  const lookAheadRef = useRef(new THREE.Vector2(0, 0));
  const squashYRef = useRef(1);
  const squashVelRef = useRef(0);
  const capeAngleRef = useRef(0.12);
  const wasGroundedRef = useRef(true);
  const prevVelYRef = useRef(0);
  const dustStepTimerRef = useRef(0);
  const bankRollRef = useRef(0);
  const lastHudTimeRef = useRef(0);
  const dashSfxCooldownRef = useRef(0);

  const prevPhaseRef = useRef(phase);
  useEffect(() => {
    if (prevPhaseRef.current !== phase && (phase === 'intro' || phase === 'title')) {
      posRef.current.set(0, 0, 14);
      velRef.current.set(0, 0, 0);
      camYawRef.current = 0;
      camPitchRef.current = 0.38;
      facingYawRef.current = Math.PI;
      aimToggledRef.current = false;
      rightMouseAimRef.current = false;
      liveInputState.aimMobileActive = false;
      liveInputState.playerPositionRef = [0, 0, 14];
      liveInputState.playerFacingYaw = Math.PI;
      inputBuffer.clear();
    }
    prevPhaseRef.current = phase;
  }, [phase, inputBuffer]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (
        e.code === 'Space' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        e.preventDefault();
      }
      if (e.code === 'KeyE' && !e.repeat) {
        liveInputState.interactQueued = true;
      }
      if (e.code === 'KeyF' && !e.repeat) {
        inputBuffer.push('power_1');
      }
      if (e.code === 'Digit1' && !e.repeat) {
        inputBuffer.push('power_1');
      }
      if (e.code === 'Digit2' && !e.repeat) {
        inputBuffer.push('power_2');
      }
      if (e.code === 'Digit3' && !e.repeat) {
        inputBuffer.push('power_3');
      }
      if ((e.code === 'Digit4' || e.code === 'KeyR') && !e.repeat) {
        inputBuffer.push('power_4');
      }
      if (e.code === 'KeyJ' && !e.repeat) {
        inputBuffer.push('strike');
      }
      if (e.code === 'KeyZ' && !e.repeat) {
        liveInputState.aimToggleQueued = true;
      }
      keysRef.current.add(e.code);
    };

    const onKeyUp = (e) => {
      keysRef.current.delete(e.code);
    };

    const onBlur = () => {
      keysRef.current.clear();
      draggingRef.current = false;
      rightMouseAimRef.current = false;
    };

    const dom = gl.domElement;
    const onContextMenu = (e) => e.preventDefault();
    const onPointerDown = (e) => {
      if (e.pointerType !== 'mouse') return;
      if (e.button === 0) {
        draggingRef.current = true;
        dragDistanceRef.current = 0;
        lastMouseRef.current = { x: e.clientX, y: e.clientY };
      } else if (e.button === 2) {
        rightMouseAimRef.current = true;
        lastMouseRef.current = { x: e.clientX, y: e.clientY };
      }
    };
    const onPointerMove = (e) => {
      if (e.pointerType !== 'mouse') return;
      if (draggingRef.current || rightMouseAimRef.current) {
        const dx = e.clientX - lastMouseRef.current.x;
        const dy = e.clientY - lastMouseRef.current.y;
        dragDistanceRef.current += Math.hypot(dx, dy);
        lastMouseRef.current = { x: e.clientX, y: e.clientY };
        const sens = rightMouseAimRef.current ? 0.0042 : 0.0055;
        camYawRef.current -= dx * sens;
        camPitchRef.current = THREE.MathUtils.clamp(
          camPitchRef.current + dy * 0.004,
          -0.25,
          1.05,
        );
      }
    };
    const onPointerUp = (e) => {
      if (e.pointerType !== 'mouse') return;
      if (e.button === 0 && draggingRef.current) {
        if (dragDistanceRef.current < 6) {
          if (aimToggledRef.current || rightMouseAimRef.current) {
            inputBuffer.push('power_1');
          } else {
            inputBuffer.push('strike');
          }
        }
        draggingRef.current = false;
      } else if (e.button === 2) {
        rightMouseAimRef.current = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    dom.addEventListener('contextmenu', onContextMenu);
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      dom.removeEventListener('contextmenu', onContextMenu);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [gl, inputBuffer]);

  useFrame((state, rawDelta) => {
    // Hit-stop frame freeze (40ms-60ms punchy pause on heavy impacts)
    let dt = Math.min(rawDelta, 0.05);
    if (vfxController.hitStopRemaining > 0) {
      vfxController.hitStopRemaining = Math.max(0, vfxController.hitStopRemaining - dt);
      dt *= 0.04;
    }

    const t = state.clock.elapsedTime;
    const pos = posRef.current;
    const vel = velRef.current;

    if (phase === 'title' || phase === 'intro') {
      const orbitSpeed = phase === 'intro' ? 0.24 : 0.14;
      const radius = phase === 'intro' ? 32 : 38;
      const angle = t * orbitSpeed;
      camera.position.set(
        Math.sin(angle) * radius,
        14 + Math.sin(t * 0.5) * 2.5,
        Math.cos(angle) * radius,
      );
      camera.lookAt(0, 4, 0);
      return;
    }

    const keys = keysRef.current;
    const stateSnap = useGameStore.getState();
    const canRotateWithE = !stateSnap.nearbySoulId && !stateSnap.nearTree;
    if (keys.has('KeyQ')) camYawRef.current += 1.9 * dt;
    if (keys.has('KeyE') && canRotateWithE) camYawRef.current -= 1.9 * dt;

    if (liveInputState.cameraYawDelta !== 0) {
      camYawRef.current -= liveInputState.cameraYawDelta;
      liveInputState.cameraYawDelta = 0;
    }

    const dialogueLocksMove = Boolean(activeDialogue);

    // Handle [Z] Aim toggle
    if (liveInputState.aimToggleQueued) {
      liveInputState.aimToggleQueued = false;
      if (!dialogueLocksMove && phase !== 'sacrifice' && phase !== 'ended') {
        if (!powers.fireBending) {
          stateSnap.setFireNotice('Fire Bending has been permanently sacrificed.');
          aimToggledRef.current = false;
        } else if (phase === 'phase2_boss') {
          stateSnap.setFireNotice('Fire Aim locked — you cannot attack Kaelen!');
          aimToggledRef.current = false;
        } else {
          aimToggledRef.current = !aimToggledRef.current;
        }
      }
    }

    const isAiming =
      !dialogueLocksMove &&
      powers.fireBending &&
      (phase === 'phase1' || phase === 'phase3_tree') &&
      (aimToggledRef.current || rightMouseAimRef.current || liveInputState.aimMobileActive);

    if (!powers.fireBending || phase === 'phase2_boss') {
      aimToggledRef.current = false;
      liveInputState.aimMobileActive = false;
    }

    // Forward 150ms buffered Power slots (1-4) to PowerSystem
    for (const slot of [1, 2, 3, 4]) {
      if (inputBuffer.consume(`power_${slot}`)) {
        liveInputState.powerSlotQueued = slot;
        break;
      }
    }
    if (liveInputState.strikeQueued) {
      liveInputState.strikeQueued = false;
      inputBuffer.push('strike');
    }

    let moveF = 0;
    let moveR = 0;
    if (!dialogueLocksMove && phase !== 'sacrifice' && phase !== 'ended') {
      if (keys.has('KeyW') || keys.has('ArrowUp')) moveF += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) moveF -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) moveR += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) moveR -= 1;

      moveR += liveInputState.joystickX;
      moveF += liveInputState.joystickY;
    }

    const moveLen = Math.hypot(moveF, moveR);
    const isMoving = moveLen > 0.12;
    if (moveLen > 1) {
      moveF /= moveLen;
      moveR /= moveLen;
    }

    const dashHeld =
      !dialogueLocksMove &&
      powers.lightningDash &&
      (keys.has('ShiftLeft') || keys.has('ShiftRight') || liveInputState.dashHeld);
    const isDashing = isMoving && dashHeld && !isAiming;

    dashSfxCooldownRef.current = Math.max(0, dashSfxCooldownRef.current - dt);
    if (isDashing && dashSfxCooldownRef.current <= 0) {
      playSfx('dash', soundEnabled);
      dashSfxCooldownRef.current = 0.42;
    }

    const sinY = Math.sin(camYawRef.current);
    const cosY = Math.cos(camYawRef.current);
    const wishX = -sinY * moveF + cosY * moveR;
    const wishZ = -cosY * moveF - sinY * moveR;

    const targetSpeed = isDashing ? DASH_SPEED : isAiming ? WALK_SPEED * 0.72 : WALK_SPEED;
    const accel = 1 - Math.exp(-14 * dt);
    vel.x = THREE.MathUtils.lerp(vel.x, wishX * targetSpeed, accel);
    vel.z = THREE.MathUtils.lerp(vel.z, wishZ * targetSpeed, accel);

    // Apply Astral Blink [2] Dash Impulse
    if (liveInputState.blinkImpulse) {
      vel.x = liveInputState.blinkImpulse.vx;
      vel.z = liveInputState.blinkImpulse.vz;
      liveInputState.blinkImpulse.duration -= dt;
      if (liveInputState.blinkImpulse.duration <= 0) {
        liveInputState.blinkImpulse = null;
      }
    }

    const groundAtCurrent = getIslandHeight(pos.x, pos.z);
    const jumpHeld = !dialogueLocksMove && (keys.has('Space') || liveInputState.jumpHeld);
    const isGrounded = pos.y <= groundAtCurrent + 0.04;

    if (jumpHeld && isGrounded) {
      vel.y = JUMP_IMPULSE;
      squashYRef.current = 1.24;
      squashVelRef.current = 1.6;
      spawnAnimeDust(pos.x, groundAtCurrent, pos.z, 3);
    } else if (jumpHeld && powers.flight && !isGrounded) {
      vel.y = THREE.MathUtils.lerp(vel.y, 5.2, 1 - Math.exp(-6 * dt));
    } else {
      vel.y -= GRAVITY * dt;
    }

    prevVelYRef.current = vel.y;
    pos.x += vel.x * dt;
    pos.z += vel.z * dt;
    pos.y += vel.y * dt;

    const [clampedX, clampedZ] = clampToPlayableArea(pos.x, pos.z, collectedCount >= 9, phase);
    pos.x = clampedX;
    pos.z = clampedZ;

    const groundY = getIslandHeight(pos.x, pos.z);
    let nowGrounded = false;
    if (pos.y < groundY) {
      pos.y = groundY;
      vel.y = 0;
      nowGrounded = true;
    } else if (isGrounded && vel.y <= 0 && pos.y - groundY < 0.32) {
      pos.y = groundY;
      vel.y = 0;
      nowGrounded = true;
    } else if (pos.y > groundY + 14) {
      pos.y = groundY + 14;
      vel.y = Math.min(0, vel.y);
    }

    if (nowGrounded && !wasGroundedRef.current && prevVelYRef.current < -3.5) {
      squashYRef.current = 0.78;
      squashVelRef.current = -2.2;
      spawnAnimeDust(pos.x, groundY, pos.z, 5);
    }
    wasGroundedRef.current = nowGrounded;

    const horizSpeed = Math.hypot(vel.x, vel.z);
    if (nowGrounded && horizSpeed > 2.0) {
      dustStepTimerRef.current -= dt;
      if (dustStepTimerRef.current <= 0) {
        const inWater = groundY < WATER_LEVEL - 0.05;
        spawnAnimeDust(
          pos.x,
          inWater ? WATER_LEVEL + 0.04 : groundY,
          pos.z,
          isDashing ? 2 : 1,
          inWater ? '#d8fbff' : '#f6eedb',
        );
        dustStepTimerRef.current = isDashing ? 0.08 : 0.25;
      }
    } else {
      dustStepTimerRef.current = 0.04;
    }

    liveInputState.playerPositionRef = [pos.x, pos.y, pos.z];

    let turnDiff = 0;
    if (isAiming) {
      const aimFacingYaw = Math.atan2(-sinY, -cosY);
      turnDiff = ((aimFacingYaw - facingYawRef.current + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (turnDiff < -Math.PI) turnDiff += Math.PI * 2;
      facingYawRef.current += turnDiff * (1 - Math.exp(-18 * dt));
    } else if (isMoving) {
      const targetYaw = Math.atan2(wishX, wishZ);
      turnDiff = ((targetYaw - facingYawRef.current + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (turnDiff < -Math.PI) turnDiff += Math.PI * 2;
      facingYawRef.current += turnDiff * (1 - Math.exp(-12 * dt));
    }
    liveInputState.playerFacingYaw = facingYawRef.current;

    const targetBank = THREE.MathUtils.clamp(-turnDiff * 0.24, -0.22, 0.22);
    bankRollRef.current = THREE.MathUtils.lerp(
      bankRollRef.current,
      targetBank,
      1 - Math.exp(-10 * dt),
    );

    if (playerGroupRef.current) {
      playerGroupRef.current.position.copy(pos);
      playerGroupRef.current.rotation.y = facingYawRef.current;
    }

    if (auraRingRef.current) {
      auraRingRef.current.rotation.z = t * (isDashing ? 6.0 : 1.6);
      auraRingRef.current.scale.setScalar(isDashing ? 1.38 : 1 + Math.sin(t * 4) * 0.08);
    }
    if (embersRef.current) {
      embersRef.current.rotation.y = t * 2.4;
      embersRef.current.position.y = 1.1 + Math.sin(t * 3.5) * 0.18;
    }
    if (dashHaloRef.current) {
      dashHaloRef.current.visible = isDashing || pos.y > groundY + 0.35;
      dashHaloRef.current.rotation.z = -t * 4.5;
    }
    if (contactShadowRef.current) {
      const airGap = Math.max(0, pos.y - groundY);
      contactShadowRef.current.position.y = groundY - pos.y + 0.04;
      const shScale = Math.max(0.45, 1.0 - airGap * 0.09);
      contactShadowRef.current.scale.setScalar(shScale);
      contactShadowRef.current.material.opacity = Math.max(0.12, 0.44 * (1 - airGap * 0.14));
    }

    if (phase === 'phase3_tree') {
      const distTree = Math.hypot(
        pos.x - TREE_OF_LIFE_POSITION[0],
        pos.z - TREE_OF_LIFE_POSITION[2],
      );
      const isNear = distTree < 7.2;
      if (isNear !== stateSnap.nearTree) {
        setProximity(stateSnap.nearbySoulId, stateSnap.nearBoss, isNear);
      }
      if (isNear && (liveInputState.interactQueued || distTree < 4.4)) {
        liveInputState.interactQueued = false;
        triggerSacrifice();
        playSfx('sacrifice', soundEnabled);
        speakLine(`${SACRIFICE_SCRIPT.releaseLine} ${SACRIFICE_SCRIPT.finalVO}`, voiceEnabled);
      }
    }
    liveInputState.interactQueued = false;

    // -------------------------------------------------------------------------
    // 3D FIRE AIM RAYCAST & SMART TARGET SNAP
    // -------------------------------------------------------------------------
    camera.getWorldDirection(camForwardRef.current);
    const rayOx = camera.position.x;
    const rayOy = camera.position.y;
    const rayOz = camera.position.z;
    const rayDx = camForwardRef.current.x;
    const rayDy = camForwardRef.current.y;
    const rayDz = camForwardRef.current.z;

    let lockedPoint = null;
    let bestAlong = Infinity;
    let targetInfo = null;

    if (isAiming) {
      for (const enemy of liveInputState.activeEnemies) {
        const ex = enemy.x - rayOx;
        const ey = enemy.y + 1.15 - rayOy;
        const ez = enemy.z - rayOz;
        const along = ex * rayDx + ey * rayDy + ez * rayDz;
        if (along < 2 || along > 48) continue;
        const cx = rayOx + rayDx * along - enemy.x;
        const cy = rayOy + rayDy * along - (enemy.y + 1.15);
        const cz = rayOz + rayDz * along - enemy.z;
        if (Math.hypot(cx, cy, cz) < 1.85 && along < bestAlong) {
          bestAlong = along;
          lockedPoint = { x: enemy.x, y: enemy.y + 1.15, z: enemy.z };
          targetInfo = { label: `${enemy.name} (${enemy.hp} HP)`, kind: 'enemy', hp: enemy.hp };
        }
      }

      if (!lockedPoint) {
        const treeTargets = liveInputState.burnableTrees || TREE_PROPS.map((t) => ({
          id: t.id,
          x: t.pos[0],
          z: t.pos[1],
          scale: t.scale,
        }));
        for (const tree of treeTargets) {
          const ty = getIslandHeight(tree.x, tree.z) + 2.2 * tree.scale;
          const tx = tree.x - rayOx;
          const tyDiff = ty - rayOy;
          const tz = tree.z - rayOz;
          const along = tx * rayDx + tyDiff * rayDy + tz * rayDz;
          if (along < 2 || along > 50) continue;
          const cx = rayOx + rayDx * along - tree.x;
          const cy = rayOy + rayDy * along - ty;
          const cz = rayOz + rayDz * along - tree.z;
          if (Math.hypot(cx, cy, cz) < 1.9 * tree.scale && along < bestAlong) {
            bestAlong = along;
            lockedPoint = { x: tree.x, y: ty, z: tree.z };
            targetInfo = { label: 'Spirit Tree (Ignite)', kind: 'tree' };
          }
        }
      }

      if (!lockedPoint) {
        for (let step = 4; step <= 46; step += 1.2) {
          const rx = rayOx + rayDx * step;
          const ry = rayOy + rayDy * step;
          const rz = rayOz + rayDz * step;
          const h = getIslandHeight(rx, rz);
          if (ry <= h + 0.15) {
            lockedPoint = { x: rx, y: h + 0.15, z: rz };
            targetInfo = { label: 'Ground Target', kind: 'ground' };
            break;
          }
        }
      }

      if (!lockedPoint) {
        lockedPoint = {
          x: rayOx + rayDx * 32,
          y: rayOy + rayDy * 32,
          z: rayOz + rayDz * 32,
        };
        targetInfo = { label: 'Sky Aim', kind: 'ground' };
      }

      aimPointRef.current.set(lockedPoint.x, lockedPoint.y, lockedPoint.z);
    }

    liveInputState.aimPoint = isAiming ? aimPointRef.current : null;
    aimTargetInfoRef.current = isAiming ? targetInfo : null;

    if (aimGroupRef.current) {
      aimGroupRef.current.visible = isAiming;
    }
    if (isAiming && aimReticleRef.current) {
      const startX = pos.x + Math.sin(facingYawRef.current) * 0.75;
      const startY = pos.y + 1.32;
      const startZ = pos.z + Math.cos(facingYawRef.current) * 0.75;
      const endP = aimPointRef.current;

      for (let i = 0; i < AIM_BEAD_COUNT; i++) {
        const bead = aimBeadRefs.current[i];
        if (!bead) continue;
        const frac = (i + 1) / (AIM_BEAD_COUNT + 1) + ((t * 1.4) % (1 / (AIM_BEAD_COUNT + 1)));
        const f = Math.min(0.96, frac);
        bead.position.set(
          THREE.MathUtils.lerp(startX, endP.x, f),
          THREE.MathUtils.lerp(startY, endP.y, f) + Math.sin(f * Math.PI) * 0.25,
          THREE.MathUtils.lerp(startZ, endP.z, f),
        );
      }

      aimReticleRef.current.position.copy(endP);
      aimReticleRef.current.lookAt(camera.position);
      aimReticleRef.current.rotation.z = t * 2.2;
      const isLockedTarget = targetInfo?.kind === 'enemy' || targetInfo?.kind === 'tree';
      aimReticleRef.current.scale.setScalar(
        isLockedTarget ? 1.25 + Math.sin(t * 10) * 0.14 : 0.95,
      );
      if (aimReticleMatRef.current) {
        aimReticleMatRef.current.color.set(
          targetInfo?.kind === 'enemy'
            ? '#ef4444'
            : targetInfo?.kind === 'tree'
              ? '#fb923c'
              : '#fde047',
        );
      }
    }

    // -------------------------------------------------------------------------
    // 3-HIT MARTIAL SLASH COMBO (with 150ms Input Buffer & Hit-Stop)
    // -------------------------------------------------------------------------
    strikeCooldownRef.current = Math.max(0, strikeCooldownRef.current - dt);
    comboResetTimerRef.current = Math.max(0, comboResetTimerRef.current - dt);
    if (comboResetTimerRef.current <= 0) {
      comboStepRef.current = 0;
    }

    if (strikeCooldownRef.current <= 0 && inputBuffer.consume('strike')) {
      if (!dialogueLocksMove && phase !== 'sacrifice' && phase !== 'ended') {
        if (phase === 'phase2_boss') {
          stateSnap.setFireNotice('You cannot attack Kaelen — endure his wrath!');
        } else {
          const step = comboStepRef.current;
          comboStepRef.current = (step + 1) % 3;
          comboResetTimerRef.current = 1.15;
          strikeCooldownRef.current = step === 2 ? 0.38 : 0.22;

          const dirX = Math.sin(facingYawRef.current);
          const dirZ = Math.cos(facingYawRef.current);
          vel.x += dirX * (step === 2 ? 10 : 6);
          vel.z += dirZ * (step === 2 ? 10 : 6);

          slashAnimRef.current = { active: true, age: 0, step };
          squashYRef.current = step === 2 ? 0.84 : 0.91;
          squashVelRef.current = 1.9;
          playSfx('slash', soundEnabled);

          const dmg = step === 2 ? 32 : step === 1 ? 22 : 18;
          const knockForce = step === 2 ? 12 : 6;
          let hitAny = false;

          for (const enemy of liveInputState.activeEnemies) {
            const dx = enemy.x - pos.x;
            const dz = enemy.z - pos.z;
            const dist = Math.hypot(dx, dz);
            if (dist < 4.2) {
              const dot = (dx * dirX + dz * dirZ) / Math.max(0.001, dist);
              if (dot > -0.2 || dist < 1.9) {
                hitAny = true;
                liveInputState.pendingEnemyHits.push({
                  id: enemy.id,
                  damage: dmg,
                  applyBurn: false,
                  stagger: step === 2 ? 0.6 : 0.2,
                  knockX: (dx / Math.max(0.01, dist)) * knockForce,
                  knockZ: (dz / Math.max(0.01, dist)) * knockForce,
                  label: step === 2 ? `-${dmg} CRIT!` : `-${dmg}`,
                  grantSpirit: 6,
                });
                spawnImpactBurst(
                  enemy.x,
                  enemy.y + 1.15,
                  enemy.z,
                  step === 2 ? '#fde047' : '#fb923c',
                  step === 2 ? 1.5 : 1.0,
                );
              }
            }
          }

          if (hitAny && step === 2) {
            triggerHitStop(0.048, 0.25);
          }
        }
      }
    }

    if (slashAnimRef.current.active) {
      slashAnimRef.current.age += dt;
      if (slashAnimRef.current.age > 0.24) {
        slashAnimRef.current.active = false;
      }
    }

    const sa = slashAnimRef.current;
    if (slashArcRef.current) {
      slashArcRef.current.visible = sa.active;
      if (sa.active) {
        const prog = sa.age / 0.24;
        slashArcRef.current.rotation.z =
          sa.step === 1 ? -0.45 + prog * 1.4 : sa.step === 2 ? 0 : 0.45 - prog * 1.4;
        slashArcRef.current.rotation.y = (sa.step === 1 ? -1 : 1) * (prog - 0.5) * 1.8;
        slashArcRef.current.scale.setScalar(1 + prog * (sa.step === 2 ? 1.15 : 0.6));
      }
    }

    // Secondary Sword Grip Tracking (locked directly to Saran's RightHand bone) + Follow-Through
    if (swordPivotRef.current && modelTiltRef.current) {
      if (rightHandBoneRef.current && !sa.active) {
        rightHandBoneRef.current.updateWorldMatrix(true, false);
        rightHandBoneRef.current.getWorldPosition(tmpHandPos);
        rightHandBoneRef.current.getWorldQuaternion(tmpHandQuat);
        modelTiltRef.current.worldToLocal(tmpHandPos);
        modelTiltRef.current.getWorldQuaternion(tmpParentQuat);

        swordPivotRef.current.position.copy(tmpHandPos);
        // Convert world hand quaternion to modelTiltRef local space + grip orientation
        swordPivotRef.current.quaternion
          .copy(tmpParentQuat)
          .invert()
          .multiply(tmpHandQuat)
          .multiply(gripOffsetQuat);
      } else if (sa.active) {
        swordPivotRef.current.position.set(0.32, 1.05, 0.25);
        const prog = sa.age / 0.24;
        swordPivotRef.current.rotation.set(
          0.65,
          (sa.step === 1 ? -1 : 1) * (-1.4 + prog * 2.8),
          0,
        );
      } else {
        swordPivotRef.current.position.set(0.32, 0.9, 0.08);
        swordPivotRef.current.rotation.set(
          THREE.MathUtils.lerp(swordPivotRef.current.rotation.x, isDashing ? -0.55 : 0.15, 1 - Math.exp(-12 * dt)),
          THREE.MathUtils.lerp(swordPivotRef.current.rotation.y, -0.25, 1 - Math.exp(-12 * dt)),
          0,
        );
      }
    }

    const shouldTrail = sa.active || isDashing || Boolean(liveInputState.blinkImpulse);
    if (shouldTrail !== trailActive) setTrailActive(shouldTrail);

    // Secondary Motion: Spring Squash-and-Stretch + Cape Follow-Through
    if (modelTiltRef.current) {
      const springForce = (1.0 - squashYRef.current) * 145;
      squashVelRef.current = (squashVelRef.current + springForce * dt) * Math.exp(-11 * dt);
      squashYRef.current += squashVelRef.current * dt;
      const sy = THREE.MathUtils.clamp(squashYRef.current, 0.72, 1.32);
      const sxz = 1 / Math.sqrt(sy);
      modelTiltRef.current.scale.set(sxz, sy, sxz);

      const moveLean = isDashing ? 0.2 : isMoving ? 0.09 : 0;
      const lungeTilt = sa.active ? 0.34 : moveLean;
      modelTiltRef.current.rotation.x = THREE.MathUtils.lerp(
        modelTiltRef.current.rotation.x,
        lungeTilt,
        1 - Math.exp(-18 * dt),
      );
      modelTiltRef.current.rotation.z = bankRollRef.current;
    }

    if (capeRef.current) {
      const desiredCape = isDashing ? 0.72 : isMoving ? 0.38 : 0.1;
      capeAngleRef.current = THREE.MathUtils.lerp(
        capeAngleRef.current,
        desiredCape + Math.sin(t * 6) * 0.05,
        1 - Math.exp(-8 * dt),
      );
      capeRef.current.rotation.x = capeAngleRef.current;
    }

    // Determine Logical Animation State
    let nextAnimState = 'Idle';
    if (sa.active) {
      nextAnimState = `AttackCombo_${sa.step + 1}`;
    } else if (performance.now() < (liveInputState.castAnimUntil || 0)) {
      nextAnimState = 'CastPower';
    } else if (!nowGrounded) {
      nextAnimState = vel.y >= 0 ? 'Jump' : 'Fall';
    } else if (isDashing) {
      nextAnimState = 'Dash';
    } else if (horizSpeed > 6.5) {
      nextAnimState = 'Run';
    } else if (horizSpeed > 0.6) {
      nextAnimState = 'Walk';
    }

    if (nextAnimState !== animState) setAnimState(nextAnimState);
    if (isDashing !== isDashingLocal) setIsDashingLocal(isDashing);

    // -------------------------------------------------------------------------
    // CAMERA FOLLOW, VELOCITY LOOK-AHEAD & CAMERA SHAKE
    // -------------------------------------------------------------------------
    const targetFov = isAiming ? 46 : isDashing ? 64 : 56;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-10 * dt));
      camera.updateProjectionMatrix();
    }

    const desiredShoulder = isAiming ? 1.1 : 0;
    shoulderOffsetRef.current = THREE.MathUtils.lerp(
      shoulderOffsetRef.current,
      desiredShoulder,
      1 - Math.exp(-12 * dt),
    );

    const followDist = phase === 'sacrifice' ? 12 : isAiming ? 5.1 : isDashing ? 9.8 : 8.2;
    const rightX = cosY;
    const rightZ = -sinY;

    const targetLeadX = isAiming ? 0 : THREE.MathUtils.clamp(vel.x * 0.14, -2.4, 2.4);
    const targetLeadZ = isAiming ? 0 : THREE.MathUtils.clamp(vel.z * 0.14, -2.4, 2.4);
    lookAheadRef.current.x = THREE.MathUtils.lerp(
      lookAheadRef.current.x,
      targetLeadX,
      1 - Math.exp(-5 * dt),
    );
    lookAheadRef.current.y = THREE.MathUtils.lerp(
      lookAheadRef.current.y,
      targetLeadZ,
      1 - Math.exp(-5 * dt),
    );

    desiredTargetRef.current.set(
      pos.x + lookAheadRef.current.x + rightX * shoulderOffsetRef.current,
      pos.y + (isAiming ? 1.65 : 1.8),
      pos.z + lookAheadRef.current.y + rightZ * shoulderOffsetRef.current,
    );
    smoothTargetRef.current.lerp(desiredTargetRef.current, 1 - Math.exp(-13 * dt));

    const horiz = Math.cos(camPitchRef.current) * followDist;
    const vert = Math.sin(camPitchRef.current) * followDist;

    let camX = smoothTargetRef.current.x + sinY * horiz;
    let camZ = smoothTargetRef.current.z + cosY * horiz;
    const minCamY = getIslandHeight(camX, camZ) + 0.9;
    let camY = Math.max(minCamY, smoothTargetRef.current.y + vert);

    if (vfxController.shakeIntensity > 0.005) {
      const sh = vfxController.shakeIntensity;
      camX += (Math.random() - 0.5) * sh;
      camY += (Math.random() - 0.5) * sh;
      camZ += (Math.random() - 0.5) * sh;
      vfxController.shakeIntensity *= Math.exp(-14 * dt);
    } else {
      vfxController.shakeIntensity = 0;
    }

    camera.position.set(camX, camY, camZ);
    camera.lookAt(smoothTargetRef.current);

    lastHudTimeRef.current += dt;
    if (lastHudTimeRef.current >= 0.1 || isAiming !== wasAimingRef.current) {
      lastHudTimeRef.current = 0;
      wasAimingRef.current = isAiming;
      setPlayerPos([pos.x, pos.y, pos.z]);
      setMovementStates(isDashing, pos.y > groundY + 0.35);
      setAimState(isAiming, aimTargetInfoRef.current);
      setHorizSpeedUi(horizSpeed);
    }
  });

  return (
    <>
      <group ref={playerGroupRef} position={[0, 0, 14]}>
        <group ref={modelTiltRef}>
          <AnimeModel
            url="/models/saran.glb"
            animationName={animState}
            velocity={horizSpeedUi}
            targetHeight={2.05}
            rotation={[0, Math.PI, 0]}
            tintColor={powers.fireBending ? '#fcd38d' : '#60a5fa'}
            tintWeight={0.34}
            rimColor={powers.fireBending ? '#fb923c' : '#38bdf8'}
            rimStrength={0.42}
            specularStrength={0.14}
            outlineWidth={0.032}
            receiveCharacterShadow={false}
            onRightHandBone={(bone) => {
              rightHandBoneRef.current = bone;
            }}
            emissiveColor={powers.fireBending ? '#d97706' : '#1d4ed8'}
            emissiveIntensity={powers.fireBending ? 0.04 : 0.04}
            fallback={
              <ProceduralSaran
                isMoving={animState === 'Run' || animState === 'Walk'}
                hasFireAura={powers.fireBending}
                isDashing={isDashingLocal}
              />
            }
          />

          {/* Secondary Motion Tapered Royal Spirit Cape */}
          <group ref={capeRef} position={[0, 1.48, -0.2]}>
            <mesh position={[0, -0.48, -0.04]} scale={[1, 1, 0.14]} castShadow>
              <cylinderGeometry args={[0.24, 0.42, 0.96, 5]} />
              <meshToonMaterial color={powers.fireBending ? '#b91c1c' : '#2563eb'} />
            </mesh>
            <mesh position={[0, -0.48, -0.04]} scale={[1, 1, 0.14]} material={propOutlineMat}>
              <cylinderGeometry args={[0.24, 0.42, 0.96, 5]} />
            </mesh>
          </group>

          {/* Spirit Blade (Hilt + Crossguard + Glowing Edge) anchored to RightHand bone */}
          <group ref={swordPivotRef} position={[0.32, 0.9, 0.08]}>
            {/* Hilt centered right in palm */}
            <mesh position={[0, -0.02, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.035, 0.035, 0.26, 6]} />
              <meshToonMaterial color="#1e293b" />
            </mesh>
            <mesh position={[0, 0, 0.12]} rotation={[Math.PI / 2, 0, 0]}>
              <boxGeometry args={[0.26, 0.055, 0.075]} />
              <meshToonMaterial color="#fbbf24" />
            </mesh>
            {/* Glowing Blade Edge + Outline */}
            <mesh position={[0, 0, 0.56]} rotation={[Math.PI / 2, 0, 0]}>
              <boxGeometry args={[0.06, 0.88, 0.11]} />
              <meshStandardMaterial
                color={powers.fireBending ? '#f59e0b' : '#38bdf8'}
                emissive={powers.fireBending ? '#f97316' : '#0284c7'}
                emissiveIntensity={1.25}
              />
            </mesh>
            <mesh
              position={[0, 0, 0.56]}
              rotation={[Math.PI / 2, 0, 0]}
              material={propOutlineMat}
            >
              <boxGeometry args={[0.06, 0.88, 0.11]} />
            </mesh>
            <object3D ref={swordTipRef} position={[0, 0, 0.98]} />
          </group>
        </group>

        <group ref={slashArcRef} position={[0, 1.15, 0.95]} visible={false}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[1.15, 0.08, 6, 18, Math.PI * 1.15]} />
            <meshBasicMaterial
              color={powers.fireBending ? '#fde047' : '#38bdf8'}
              toneMapped={false}
            />
          </mesh>
        </group>

        {/* Grounded Contact Shadow Decal directly beneath King Saran */}
        <mesh ref={contactShadowRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
          <circleGeometry args={[0.68, 18]} />
          <meshBasicMaterial color="#121c18" transparent opacity={0.44} depthWrite={false} />
        </mesh>

        {powers.fireBending && (
          <group>
            <mesh ref={auraRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
              <ringGeometry args={[0.92, 1.18, 24]} />
              <meshBasicMaterial
                color={isDashingLocal ? '#38bdf8' : '#f97316'}
                transparent
                opacity={0.78}
              />
            </mesh>

            <group ref={embersRef} position={[0, 1.05, 0]}>
              {[0, 1, 2].map((i) => {
                const angle = (i / 3) * Math.PI * 2;
                return (
                  <mesh
                    key={`ember-${i}`}
                    position={[Math.cos(angle) * 0.95, i * 0.18 - 0.15, Math.sin(angle) * 0.95]}
                  >
                    <octahedronGeometry args={[0.09, 0]} />
                    <meshStandardMaterial
                      color={isDashingLocal ? '#38bdf8' : '#fb923c'}
                      emissive={isDashingLocal ? '#38bdf8' : '#f59e0b'}
                      emissiveIntensity={1.35}
                    />
                  </mesh>
                );
              })}
            </group>

            <pointLight
              position={[0, 0.55, 0]}
              color={isDashingLocal ? '#38bdf8' : '#fb923c'}
              intensity={isDashingLocal ? 4.5 : 1.4}
              distance={7.5}
            />
          </group>
        )}

        <mesh ref={dashHaloRef} position={[0, 1.25, -0.35]} visible={false}>
          <torusGeometry args={[0.68, 0.04, 6, 20]} />
          <meshBasicMaterial color="#7dd3fc" transparent opacity={0.85} toneMapped={false} />
        </mesh>
      </group>

      {/* Smooth Alpha-Cutout Ribbon Sword/Dash Trail */}
      <ActionRibbonTrail
        targetRef={swordTipRef}
        active={trailActive}
        color={isDashingLocal ? '#38bdf8' : powers.fireBending ? '#fde047' : '#60a5fa'}
        width={0.44}
      />

      {/* 3D Fire Aim Trajectory Beads & Target Lock Reticle */}
      <group ref={aimGroupRef} visible={false}>
        {Array.from({ length: AIM_BEAD_COUNT }).map((_, idx) => (
          <mesh
            key={`aim-bead-${idx}`}
            ref={(el) => {
              aimBeadRefs.current[idx] = el;
            }}
          >
            <octahedronGeometry args={[0.11, 0]} />
            <meshBasicMaterial color="#fde047" transparent opacity={0.85} toneMapped={false} />
          </mesh>
        ))}

        <mesh ref={aimReticleRef}>
          <ringGeometry args={[0.42, 0.62, 24]} />
          <meshBasicMaterial
            ref={aimReticleMatRef}
            color="#fde047"
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      </group>
    </>
  );
}
