import { useEffect, useRef } from 'react';
import * as THREE from 'three';

const LOGICAL_CLIP_ALIASES = {
  Idle: ['idle', 'stand', 'breath'],
  Walk: ['walk', 'trot'],
  Run: ['run', 'sprint', 'jog'],
  Jump: ['jump', 'run', 'idle'],
  Fall: ['fall', 'jump', 'idle'],
  Dash: ['run', 'sprint', 'walk'],
  AttackCombo_1: ['attack', 'slash', 'punch', 'run'],
  AttackCombo_2: ['attack', 'slash', 'punch', 'run'],
  AttackCombo_3: ['attack', 'slash', 'punch', 'run'],
  CastPower: ['cast', 'magic', 'idle'],
  HitReact: ['hit', 'hurt', 'idle'],
  Death: ['death', 'die', 'collapse', 'idle'],
};

function resolveClipName(availableNames, logicalState) {
  if (!availableNames || availableNames.length === 0) return null;
  const exact = availableNames.find((n) => n.toLowerCase() === logicalState.toLowerCase());
  if (exact) return exact;

  const aliases = LOGICAL_CLIP_ALIASES[logicalState] || [logicalState.toLowerCase()];
  for (const alias of aliases) {
    const found = availableNames.find((n) => n.toLowerCase().includes(alias));
    if (found) return found;
  }
  return availableNames[0];
}

/**
 * Clean AnimationMixer state controller with smooth crossFadeTo transitions (0.12s-0.2s)
 * and dynamic velocity timeScale scaling so feet never slide on the ground.
 */
export function useAnimationController({
  actions,
  names,
  stateName = 'Idle',
  velocity = 0,
  baseWalkSpeed = 5.5,
  baseRunSpeed = 11.5,
}) {
  const currentActionRef = useRef(null);
  const currentStateRef = useRef(null);

  useEffect(() => {
    const clipName = resolveClipName(names, stateName);
    if (!clipName || !actions?.[clipName]) return;

    const nextAction = actions[clipName];
    const prevAction = currentActionRef.current;

    if (prevAction === nextAction && nextAction.isRunning()) {
      currentStateRef.current = stateName;
      return;
    }

    const fadeDuration =
      stateName.startsWith('Attack') || stateName === 'Dash' || stateName === 'CastPower'
        ? 0.12
        : 0.18;

    nextAction.reset();
    nextAction.setEffectiveWeight(1);

    if (prevAction && prevAction !== nextAction) {
      nextAction.play();
      prevAction.crossFadeTo(nextAction, fadeDuration, true);
    } else {
      nextAction.play();
    }

    currentActionRef.current = nextAction;
    currentStateRef.current = stateName;
  }, [actions, names, stateName]);

  // Scale playback speed proportionally to actual horizontal velocity to prevent foot sliding
  useEffect(() => {
    const active = currentActionRef.current;
    if (!active) return;

    if (stateName === 'Walk') {
      active.setEffectiveTimeScale(THREE.MathUtils.clamp(velocity / baseWalkSpeed, 0.55, 1.65));
    } else if (stateName === 'Run' || stateName === 'Dash') {
      active.setEffectiveTimeScale(THREE.MathUtils.clamp(velocity / baseRunSpeed, 0.65, 1.95));
    } else if (stateName.startsWith('Attack') || stateName === 'CastPower') {
      active.setEffectiveTimeScale(1.35);
    } else {
      active.setEffectiveTimeScale(1.0);
    }
  }, [stateName, velocity, baseWalkSpeed, baseRunSpeed]);

  useEffect(() => {
    return () => {
      currentActionRef.current = null;
      currentStateRef.current = null;
      if (actions) {
        for (const key of Object.keys(actions)) {
          actions[key]?.stop();
        }
      }
    };
  }, [actions]);
}

/**
 * 150ms Input Buffer for responsive combo canceling and chained dashes/powers.
 */
export function createInputBuffer(windowSeconds = 0.15) {
  const buffered = new Map();

  return {
    push(actionName) {
      buffered.set(actionName, performance.now() + windowSeconds * 1000);
    },
    consume(actionName) {
      const expiresAt = buffered.get(actionName);
      if (!expiresAt) return false;
      buffered.delete(actionName);
      return performance.now() <= expiresAt;
    },
    has(actionName) {
      const expiresAt = buffered.get(actionName);
      if (!expiresAt) return false;
      if (performance.now() > expiresAt) {
        buffered.delete(actionName);
        return false;
      }
      return true;
    },
    clear() {
      buffered.clear();
    },
  };
}
