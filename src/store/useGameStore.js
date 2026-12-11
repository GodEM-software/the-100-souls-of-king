import { create } from 'zustand';
import { BOSS_POSITION, KAELEN_SCRIPT, SMALL_SOULS, TREE_OF_LIFE_POSITION } from '../data/chapter1Story';

export const ISLAND_RADIUS = 54;
export const ARENA_BRIDGE_BOUNDS = {
  minX: -14,
  maxX: 14,
  minZ: -96,
  maxZ: -44,
};

export const useGameStore = create((set, get) => ({
  // Asset readiness
  assetsReady: false,
  loadProgress: 0,
  setAssetsReady: (ready) => set({ assetsReady: ready, loadProgress: ready ? 100 : get().loadProgress }),
  setLoadProgress: (loadProgress) => set({ loadProgress }),

  // Game flow phases:
  // 'title' | 'intro' | 'phase1' | 'boss_intro' | 'phase2_boss' | 'boss_defeat' | 'phase3_tree' | 'sacrifice' | 'ended'
  phase: 'title',
  setPhase: (phase) => set({ phase }),

  // Player stats & powers
  health: 100,
  maxHealth: 100,
  spirit: 100,
  maxSpirit: 100,
  powers: {
    fireBending: true,
    lightningDash: true,
    flight: true,
  },
  unlockedPowers: ['flame_slash', 'astral_blink', 'spirit_vortex'],
  powerCooldowns: { 1: 0, 2: 0, 3: 0, 4: 0 },
  activePowerSlot: 1,
  unlockBanner: null,
  isDashing: false,
  isFlying: false,
  setMovementStates: (isDashing, isFlying) => set({ isDashing, isFlying }),
  setSpirit: (spirit) => set({ spirit: Math.max(0, Math.min(get().maxSpirit, spirit)) }),
  setPowerCooldowns: (powerCooldowns) => set({ powerCooldowns }),
  setActivePowerSlot: (activePowerSlot) => set({ activePowerSlot }),
  clearUnlockBanner: () => set({ unlockBanner: null }),
  unlockPower: (powerId, label) => {
    const state = get();
    if (state.unlockedPowers.includes(powerId)) return;
    set({
      unlockedPowers: [...state.unlockedPowers, powerId],
      unlockBanner: label || `New Power Unlocked: ${powerId}!`,
    });
  },

  // Souls progress (9 small souls + Kaelen #10)
  collectedSoulIds: [],
  bossSoulCollected: false,
  nearbySoulId: null,
  nearBoss: false,
  nearTree: false,
  setProximity: (nearbySoulId, nearBoss, nearTree) => set({ nearbySoulId, nearBoss, nearTree }),

  // Dialogue & Voice-over
  activeDialogue: null,
  fireNotice: null,
  voiceEnabled: true,
  soundEnabled: true,
  graphicsQuality: 'high',
  toggleVoice: () => set((s) => ({ voiceEnabled: !s.voiceEnabled })),
  toggleSound: () => set((s) => ({ soundEnabled: !s.soundEnabled })),
  toggleGraphicsQuality: () =>
    set((s) => ({ graphicsQuality: s.graphicsQuality === 'high' ? 'low' : 'high' })),
  setDialogue: (activeDialogue) => set({ activeDialogue }),
  setFireNotice: (fireNotice) => set({ fireNotice }),
  clearDialogue: () => set({ activeDialogue: null }),

  // Boss encounter state
  bossWave: 1,
  bossTimer: 30,
  bossHitFlash: 0,
  bossApproachProgress: 0,
  setBossProgress: (bossWave, bossTimer, bossApproachProgress) =>
    set({ bossWave, bossTimer, bossApproachProgress }),

  // World & Combat state (burning trees + enemy defeat count)
  burningTrees: {},
  enemiesDefeated: 0,
  isAiming: false,
  aimTargetInfo: null, // { label, kind: 'enemy' | 'tree' | 'ground', hp? }
  setAimState: (isAiming, aimTargetInfo) => set({ isAiming, aimTargetInfo }),
  igniteTree: (treeId) =>
    set((s) => ({
      burningTrees: {
        ...s.burningTrees,
        [treeId]: Date.now() + 10000,
      },
    })),
  incrementEnemiesDefeated: () =>
    set((s) => ({
      enemiesDefeated: s.enemiesDefeated + 1,
      health: Math.min(s.maxHealth, s.health + 15),
    })),
  healPlayer: (amount) =>
    set((s) => ({
      health: Math.min(s.maxHealth, s.health + amount),
    })),

  // Live player coordinates for minimap/compass/HUD
  playerPos: [0, 0, 14],
  setPlayerPos: (playerPos) => set({ playerPos }),

  // Actions
  startGame: () =>
    set({
      phase: 'intro',
      health: 100,
      maxHealth: 100,
      spirit: 100,
      maxSpirit: 100,
      powers: { fireBending: true, lightningDash: true, flight: true },
      unlockedPowers: ['flame_slash', 'astral_blink', 'spirit_vortex'],
      powerCooldowns: { 1: 0, 2: 0, 3: 0, 4: 0 },
      activePowerSlot: 1,
      unlockBanner: null,
      collectedSoulIds: [],
      bossSoulCollected: false,
      bossWave: 1,
      bossTimer: 30,
      bossHitFlash: 0,
      bossApproachProgress: 0,
      burningTrees: {},
      enemiesDefeated: 0,
      isAiming: false,
      aimTargetInfo: null,
      playerPos: [0, 0, 14],
      activeDialogue: null,
    }),

  beginExploration: () =>
    set({
      phase: 'phase1',
      activeDialogue: null,
    }),

  collectSmallSoul: (soulId) => {
    const state = get();
    if (state.collectedSoulIds.includes(soulId)) return;
    const soul = SMALL_SOULS.find((s) => s.id === soulId);
    if (!soul) return;

    const updated = [...state.collectedSoulIds, soulId];
    const allNineCollected = updated.length >= SMALL_SOULS.length;
    const shouldUnlockBeam = updated.length >= 1 && !state.unlockedPowers.includes('solar_beam');

    set({
      collectedSoulIds: updated,
      nearbySoulId: null,
      unlockedPowers: shouldUnlockBeam
        ? [...state.unlockedPowers, 'solar_beam']
        : state.unlockedPowers,
      unlockBanner: shouldUnlockBeam ? 'NEW POWER UNLOCKED: Solar Beam [4 / R]!' : state.unlockBanner,
      activeDialogue: {
        speaker: `${soul.name} (Soul #${soul.id})`,
        role: 'Spirit of the Past',
        text: `"${soul.spiritLine}"`,
        saranText: `King Saran: "${soul.saranLine}"`,
        accent: allNineCollected ? 'crimson' : 'gold',
        onContinuePhase: allNineCollected ? 'boss_unlocked' : null,
      },
    });
  },

  triggerBossIntro: () =>
    set({
      phase: 'boss_intro',
      activeDialogue: {
        speaker: KAELEN_SCRIPT.name,
        role: 'Soul #10 — The Scorched Square',
        text: KAELEN_SCRIPT.introLines.join(' '),
        saranText: 'Endure his 5 fire waves for 30s and walk to him without attacking.',
        accent: 'crimson',
      },
    }),

  startBossFight: () =>
    set({
      phase: 'phase2_boss',
      bossWave: 1,
      bossTimer: 30,
      activeDialogue: null,
    }),

  damagePlayer: (amount) => {
    const state = get();
    if (state.phase !== 'phase2_boss' && state.phase !== 'phase1' && state.phase !== 'phase3_tree') return;
    const nextHealth = Math.max(15, state.health - amount);
    set({ health: nextHealth, bossHitFlash: Date.now() });
  },

  completeBossEncounter: () =>
    set({
      phase: 'boss_defeat',
      bossSoulCollected: true,
      activeDialogue: {
        speaker: KAELEN_SCRIPT.name,
        role: 'Soul #10 Surrendered',
        text: `"${KAELEN_SCRIPT.collapseLine}"`,
        saranText: `King Saran: "${KAELEN_SCRIPT.saranAnswer}"`,
        accent: 'crimson',
      },
    }),

  moveToPhase3Tree: () =>
    set({
      phase: 'phase3_tree',
      activeDialogue: null,
    }),

  triggerSacrifice: () =>
    set({
      phase: 'sacrifice',
      powers: {
        fireBending: false,
        lightningDash: true,
        flight: true,
      },
      health: 90,
      maxHealth: 90,
      activeDialogue: null,
    }),

  finishChapter: () =>
    set({
      phase: 'ended',
    }),

  resetGame: () => {
    get().startGame();
  },
}));

// Transient high-frequency mutable input state (avoids 60fps React re-renders)
export const liveInputState = {
  joystickX: 0,
  joystickY: 0,
  cameraYawDelta: 0,
  jumpHeld: false,
  dashHeld: false,
  interactQueued: false,
  fireQueued: false,
  strikeQueued: false,
  novaQueued: false,
  powerSlotQueued: null,
  aimToggleQueued: false,
  aimMobileActive: false,
  playerPositionRef: [0, 0, 14],
  playerFacingYaw: Math.PI,
  playerInvulnUntil: 0,
  bossPos: BOSS_POSITION,
  treePos: TREE_OF_LIFE_POSITION,
  activeEnemies: [],
  pendingEnemyHits: [],
  activeVortexes: [],
  engagedEnemy: null,
};
