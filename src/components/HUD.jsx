import React, { useEffect, useRef } from 'react';
import {
  BOSS_POSITION,
  INTRO_SCRIPT,
  KAELEN_SCRIPT,
  SACRIFICE_SCRIPT,
  SMALL_SOULS,
  TREE_OF_LIFE_POSITION,
} from '../data/chapter1Story';
import { POWER_SLOTS } from '../powers/powerConfigs';
import { liveInputState, useGameStore } from '../store/useGameStore';
import { speakLine, stopSpeech } from '../utils/toonMaterial';

function getObjectiveSummary(phase, collectedCount) {
  if (phase === 'phase1') {
    if (collectedCount < 9) {
      return 'Follow the Gold Light Beams to gather the 9 lingering souls.';
    }
    return 'All 9 souls gathered! Cross the northern bridge to The Scorched Square.';
  }
  if (phase === 'boss_intro' || phase === 'phase2_boss') {
    return 'You CANNOT attack. Endure Kaelen’s fire waves and walk toward him!';
  }
  if (phase === 'boss_defeat' || phase === 'phase3_tree') {
    return 'Return to the Tree of Life at the center to release all 10 souls.';
  }
  return '';
}

function getWaypointHint(phase, collectedSoulIds, playerPos) {
  let target = TREE_OF_LIFE_POSITION;
  let label = 'Tree of Life';

  if (phase === 'phase1') {
    if (collectedSoulIds.length < 9) {
      let bestDist = Infinity;
      for (const s of SMALL_SOULS) {
        if (collectedSoulIds.includes(s.id)) continue;
        const d = Math.hypot(playerPos[0] - s.position[0], playerPos[2] - s.position[2]);
        if (d < bestDist) {
          bestDist = d;
          target = s.position;
          label = `${s.name} (${Math.round(bestDist)}m)`;
        }
      }
      return label;
    }
    target = BOSS_POSITION;
    const d = Math.hypot(playerPos[0] - target[0], playerPos[2] - target[2]);
    return `Scorched Square (${Math.round(d)}m)`;
  }

  if (phase === 'phase2_boss') {
    const d = Math.hypot(playerPos[0] - BOSS_POSITION[0], playerPos[2] - BOSS_POSITION[2]);
    return `Kaelen (${Math.round(d)}m)`;
  }

  if (phase === 'phase3_tree') {
    const d = Math.hypot(playerPos[0] - target[0], playerPos[2] - target[2]);
    return `Tree of Life (${Math.round(d)}m)`;
  }

  return '';
}

export function HUD() {
  const assetsReady = useGameStore((s) => s.assetsReady);
  const loadProgress = useGameStore((s) => s.loadProgress);
  const phase = useGameStore((s) => s.phase);
  const health = useGameStore((s) => s.health);
  const maxHealth = useGameStore((s) => s.maxHealth);
  const spirit = useGameStore((s) => s.spirit);
  const maxSpirit = useGameStore((s) => s.maxSpirit);
  const powers = useGameStore((s) => s.powers);
  const unlockedPowers = useGameStore((s) => s.unlockedPowers);
  const powerCooldowns = useGameStore((s) => s.powerCooldowns);
  const activePowerSlot = useGameStore((s) => s.activePowerSlot);
  const unlockBanner = useGameStore((s) => s.unlockBanner);
  const clearUnlockBanner = useGameStore((s) => s.clearUnlockBanner);
  const isDashing = useGameStore((s) => s.isDashing);
  const isFlying = useGameStore((s) => s.isFlying);
  const collectedSoulIds = useGameStore((s) => s.collectedSoulIds);
  const bossSoulCollected = useGameStore((s) => s.bossSoulCollected);
  const activeDialogue = useGameStore((s) => s.activeDialogue);
  const nearbySoulId = useGameStore((s) => s.nearbySoulId);
  const nearTree = useGameStore((s) => s.nearTree);
  const bossWave = useGameStore((s) => s.bossWave);
  const bossTimer = useGameStore((s) => s.bossTimer);
  const bossHitFlash = useGameStore((s) => s.bossHitFlash);
  const fireNotice = useGameStore((s) => s.fireNotice);
  const setFireNotice = useGameStore((s) => s.setFireNotice);
  const enemiesDefeated = useGameStore((s) => s.enemiesDefeated);
  const isAiming = useGameStore((s) => s.isAiming);
  const aimTargetInfo = useGameStore((s) => s.aimTargetInfo);
  const playerPos = useGameStore((s) => s.playerPos);
  const voiceEnabled = useGameStore((s) => s.voiceEnabled);
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);

  const startGame = useGameStore((s) => s.startGame);
  const beginExploration = useGameStore((s) => s.beginExploration);
  const clearDialogue = useGameStore((s) => s.clearDialogue);
  const startBossFight = useGameStore((s) => s.startBossFight);
  const moveToPhase3Tree = useGameStore((s) => s.moveToPhase3Tree);
  const finishChapter = useGameStore((s) => s.finishChapter);
  const resetGame = useGameStore((s) => s.resetGame);
  const toggleVoice = useGameStore((s) => s.toggleVoice);
  const toggleSound = useGameStore((s) => s.toggleSound);
  const toggleGraphicsQuality = useGameStore((s) => s.toggleGraphicsQuality);

  const totalSoulsCollected = collectedSoulIds.length + (bossSoulCollected ? 1 : 0);
  const dialogueOpenedAtRef = useRef(0);
  const [hitVignette, setHitVignette] = React.useState(false);
  const engagedEnemy = liveInputState.engagedEnemy;

  useEffect(() => {
    if (bossHitFlash > 0) {
      setHitVignette(true);
      const id = setTimeout(() => setHitVignette(false), 260);
      return () => clearTimeout(id);
    }
  }, [bossHitFlash]);

  useEffect(() => {
    if (!fireNotice) return;
    const id = setTimeout(() => setFireNotice(null), 2200);
    return () => clearTimeout(id);
  }, [fireNotice, setFireNotice]);

  useEffect(() => {
    if (!unlockBanner) return;
    const id = setTimeout(() => clearUnlockBanner(), 4000);
    return () => clearTimeout(id);
  }, [unlockBanner, clearUnlockBanner]);

  useEffect(() => {
    if (activeDialogue) {
      dialogueOpenedAtRef.current = performance.now();
    }
  }, [activeDialogue]);

  useEffect(() => {
    if (phase === 'intro') {
      speakLine(INTRO_SCRIPT.line, voiceEnabled, 0.88, 0.96);
    }
  }, [phase, voiceEnabled]);

  const handleContinueDialogue = () => {
    stopSpeech();
    if (phase === 'boss_intro') {
      startBossFight();
    } else if (phase === 'boss_defeat') {
      moveToPhase3Tree();
    } else {
      clearDialogue();
    }
  };

  // Allow Enter to dismiss dialogue cleanly without Space-jump focus traps
  useEffect(() => {
    if (!activeDialogue) return;
    const onKey = (e) => {
      if (e.code === 'Enter' && performance.now() - dialogueOpenedAtRef.current > 250) {
        e.preventDefault();
        handleContinueDialogue();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="fixed inset-0 pointer-events-none z-20 flex flex-col justify-between p-3 sm:p-5">
      {/* Brief crimson flash when hit by Kaelen's fire wave */}
      {hitVignette && (
        <div className="fixed inset-0 pointer-events-none bg-rose-600/25 border-8 border-rose-500/60 transition-opacity" />
      )}

      {/* Center Anime Fire Aim Crosshair & Target Lock Tag */}
      {isAiming && !activeDialogue && (
        <div className="fixed inset-0 pointer-events-none flex items-center justify-center z-20">
          <div className="relative flex flex-col items-center">
            <div
              className={`w-10 h-10 rounded-full border-2 flex items-center justify-center transition-transform duration-100 ${
                aimTargetInfo?.kind === 'enemy'
                  ? 'border-rose-400 scale-110 shadow-[0_0_14px_rgba(244,63,94,0.85)]'
                  : aimTargetInfo?.kind === 'tree'
                    ? 'border-orange-400 scale-105 shadow-[0_0_12px_rgba(251,146,60,0.8)]'
                    : 'border-amber-300/85'
              }`}
            >
              <div
                className={`w-2 h-2 rounded-full ${
                  aimTargetInfo?.kind === 'enemy'
                    ? 'bg-rose-400'
                    : aimTargetInfo?.kind === 'tree'
                      ? 'bg-orange-400'
                      : 'bg-amber-200'
                }`}
              />
            </div>
            <div className="mt-2 px-2.5 py-0.5 rounded-full bg-slate-950/80 border border-white/15 text-[11px] font-bold tracking-wide text-amber-200 whitespace-nowrap">
              {aimTargetInfo?.kind === 'enemy'
                ? `LOCKED: ${aimTargetInfo.label}`
                : aimTargetInfo?.kind === 'tree'
                  ? `TARGET: ${aimTargetInfo.label}`
                  : 'FIRE AIM · Click / [F] Shoot · [Z] Exit'}
            </div>
          </div>
        </div>
      )}

      {/* TITLE / ANIME LOADING SCREEN */}
      {phase === 'title' && (
        <div className="fixed inset-0 pointer-events-auto bg-slate-950/70 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-gradient-to-b from-slate-900/95 to-slate-950/95 border border-amber-400/35 p-6 sm:p-8 shadow-2xl text-center">
            <div className="inline-block px-3 py-1 rounded-full bg-amber-400/15 border border-amber-300/35 text-amber-300 text-xs font-bold uppercase tracking-widest mb-3">
              Chapter 1: The Brutal Past
            </div>
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white mb-2">
              The Hundred Souls of King Saran
            </h1>
            <p className="text-sm text-slate-300 mb-6">
              Explore the cel-shaded Spirit Meadow, confront the memories of nine petty executions,
              and endure Kaelen’s wrath at The Scorched Square.
            </p>

            <div className="grid grid-cols-2 gap-2 text-left text-xs bg-black/35 border border-white/10 rounded-xl p-3.5 mb-6 text-slate-200">
              <div><span className="text-amber-300 font-bold">Move:</span> WASD / Arrows</div>
              <div><span className="text-amber-300 font-bold">Camera:</span> Drag / Q &amp; E</div>
              <div><span className="text-amber-300 font-bold">Jump / Fly:</span> Space (Hold)</div>
              <div><span className="text-amber-300 font-bold">Lightning Dash:</span> Shift</div>
              <div><span className="text-amber-300 font-bold">Powers (1–4):</span> Flame / Blink / Vortex / Beam</div>
              <div><span className="text-amber-300 font-bold">Fire Aim:</span> Z / Right-Click</div>
              <div><span className="text-amber-300 font-bold">Strike Combo:</span> Click / J</div>
              <div><span className="text-amber-300 font-bold">Collect Soul:</span> E / Walk Near</div>
            </div>

            {!assetsReady ? (
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-semibold text-amber-200">
                  <span>Preparing Cel-Shaded World &amp; Models...</span>
                  <span>{loadProgress}%</span>
                </div>
                <div className="w-full h-3 rounded-full bg-slate-800 overflow-hidden border border-amber-400/30">
                  <div
                    className="h-full bg-gradient-to-r from-amber-400 to-yellow-200 transition-all duration-300"
                    style={{ width: `${loadProgress}%` }}
                  />
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  startGame();
                }}
                className="anime-glow cursor-pointer w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 text-slate-950 font-black text-base tracking-wide hover:brightness-105 active:scale-[0.99] transition"
              >
                Begin Chapter 1
              </button>
            )}
          </div>
        </div>
      )}

      {/* INTRO CUTSCENE SUBTITLE OVERLAY */}
      {phase === 'intro' && (
        <div className="fixed inset-x-0 bottom-6 px-4 flex justify-center pointer-events-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-slate-950/88 border border-amber-400/45 backdrop-blur-md p-5 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
                {INTRO_SCRIPT.speaker} — {INTRO_SCRIPT.role}
              </span>
              <span className="text-[11px] text-slate-400">Intro Cutscene</span>
            </div>
            <p className="text-sm sm:text-base text-white leading-relaxed mb-3">
              “{INTRO_SCRIPT.line}”
            </p>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-amber-200/80">{INTRO_SCRIPT.subtext}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  stopSpeech();
                  beginExploration();
                }}
                className="cursor-pointer px-5 py-2 rounded-lg bg-amber-400 text-slate-950 font-extrabold text-sm hover:bg-amber-300 transition"
              >
                Enter Spirit World →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE GAMEPLAY TOP BAR */}
      {phase !== 'title' && phase !== 'intro' && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="bg-slate-950/70 backdrop-blur-md border border-white/15 rounded-xl p-3 min-w-[215px] shadow-lg">
            <div className="flex items-center justify-between text-xs font-bold mb-1.5">
              <span className="text-amber-300 tracking-wide">KING SARAN</span>
              <span className="text-white">
                {Math.round(health)}% / {maxHealth}%
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden mb-2">
              <div
                className={`h-full transition-all duration-300 ${
                  health > 50
                    ? 'bg-gradient-to-r from-emerald-400 to-lime-300'
                    : 'bg-gradient-to-r from-rose-500 to-amber-400'
                }`}
                style={{ width: `${(health / maxHealth) * 100}%` }}
              />
            </div>

            {/* Spirit / Mana Resource Bar */}
            <div className="flex items-center justify-between text-[10px] font-bold mb-1">
              <span className="text-sky-300 tracking-wide">SPIRIT</span>
              <span className="text-sky-100">
                {Math.floor(spirit)} / {maxSpirit}
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden mb-2.5">
              <div
                className="h-full bg-gradient-to-r from-sky-400 to-cyan-200 transition-all duration-150"
                style={{ width: `${(spirit / maxSpirit) * 100}%` }}
              />
            </div>

            <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
              <span
                className={`px-2 py-0.5 rounded-full border ${
                  isAiming
                    ? 'bg-amber-400/35 border-amber-300 text-amber-100'
                    : powers.fireBending
                      ? 'bg-orange-500/20 border-orange-400/50 text-orange-200'
                      : 'bg-slate-800/80 border-slate-600/50 text-slate-400 line-through'
                }`}
              >
                {powers.fireBending ? (isAiming ? 'AIMING [Z]' : 'Fire [F] · Aim [Z]') : 'Fire Lost'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full border ${
                  isFlying
                    ? 'bg-amber-400/30 border-amber-300 text-amber-100'
                    : 'bg-white/10 border-white/20 text-slate-200'
                }`}
              >
                Flight
              </span>
              <span
                className={`px-2 py-0.5 rounded-full border ${
                  isDashing
                    ? 'bg-sky-400/30 border-sky-300 text-sky-100'
                    : 'bg-white/10 border-white/20 text-slate-200'
                }`}
              >
                Dash
              </span>
              <span className="px-2 py-0.5 rounded-full border bg-purple-500/20 border-purple-400/40 text-purple-200">
                Strike [J] · Nova [R]
              </span>
            </div>
            {enemiesDefeated > 0 && (
              <div className="mt-1.5 text-[11px] text-rose-300 font-semibold">
                Enemies Defeated: {enemiesDefeated}
              </div>
            )}
          </div>

          <div className="bg-slate-950/70 backdrop-blur-md border border-amber-400/35 rounded-xl px-4 py-2.5 text-center shadow-lg max-w-md mx-auto">
            <div className="text-xs font-black uppercase tracking-widest text-amber-300">
              Souls Collected: {totalSoulsCollected} / 10
            </div>
            <div className="text-xs text-slate-100 mt-0.5">
              {getObjectiveSummary(phase, collectedSoulIds.length)}
            </div>
            {phase === 'phase2_boss' && (
              <div className="mt-2 pt-2 border-t border-rose-500/30 flex items-center justify-center gap-4 text-xs font-bold">
                <span className="text-rose-300">Wave {bossWave} / 5</span>
                <span className="text-amber-200">Endure: {bossTimer}s</span>
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex flex-col items-end gap-1.5">
            <div className="bg-slate-950/70 backdrop-blur-md border border-white/15 rounded-xl px-3 py-1.5 text-xs text-amber-200 font-semibold">
              <div>Nearest: {getWaypointHint(phase, collectedSoulIds, playerPos)}</div>
              <div className="text-[10px] text-slate-300 font-mono">
                World Pos: {Math.round(playerPos[0])}, {Math.round(playerPos[2])}
              </div>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  toggleVoice();
                }}
                className="cursor-pointer px-2.5 py-1 rounded-lg bg-slate-950/70 border border-white/15 text-[11px] font-semibold text-slate-200 hover:bg-slate-800"
              >
                Voice: {voiceEnabled ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  toggleSound();
                }}
                className="cursor-pointer px-2.5 py-1 rounded-lg bg-slate-950/70 border border-white/15 text-[11px] font-semibold text-slate-200 hover:bg-slate-800"
              >
                SFX: {soundEnabled ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  toggleGraphicsQuality();
                }}
                className={`cursor-pointer px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${
                  graphicsQuality === 'high'
                    ? 'bg-slate-950/85 border-amber-400/75 text-amber-300 hover:bg-slate-900'
                    : 'bg-slate-950/70 border-white/15 text-slate-300 hover:bg-slate-800'
                }`}
              >
                GFX: {graphicsQuality.toUpperCase()}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* UPPER-MIDDLE ALERTS & ENGAGED ENEMY TARGET BAR */}
      <div className="flex flex-col items-center gap-2 mt-2">
        {unlockBanner && (
          <div className="bg-gradient-to-r from-amber-500/90 via-yellow-400/90 to-amber-500/90 border-2 border-white rounded-2xl px-5 py-2 text-xs sm:text-sm font-black text-slate-950 shadow-2xl">
            {unlockBanner}
          </div>
        )}

        {fireNotice && (
          <div className="bg-orange-950/85 border border-orange-400/60 rounded-full px-4 py-1.5 text-xs font-bold text-orange-200 shadow-lg">
            {fireNotice}
          </div>
        )}

        {phase === 'phase2_boss' && (
          <div className="bg-rose-950/80 border border-rose-400/50 rounded-xl px-4 py-2 text-center max-w-lg shadow-xl">
            <div className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
              Kaelen, The Revolutionary
            </div>
            <div className="text-xs sm:text-sm text-white font-medium">
              “{KAELEN_SCRIPT.waveTaunts[Math.min(4, bossWave - 1)]}”
            </div>
          </div>
        )}
      </div>

      {/* BOTTOM-CENTER: PROXIMITY PROMPT + 4-SLOT ABILITY BAR */}
      <div className="mt-auto flex flex-col items-center gap-2.5">
        {!activeDialogue && (nearbySoulId || (phase === 'phase3_tree' && nearTree)) && (
          <div>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                liveInputState.interactQueued = true;
              }}
              className="pointer-events-auto cursor-pointer px-5 py-2.5 rounded-full bg-amber-400 text-slate-950 font-black text-xs sm:text-sm shadow-xl border-2 border-white animate-bounce"
            >
              {nearTree
                ? 'Press [E] or Tap to Release All 10 Souls'
                : `Press [E] or Tap to Collect Soul #${nearbySoulId}`}
            </button>
          </div>
        )}

        {!activeDialogue && (phase === 'phase1' || phase === 'phase2_boss' || phase === 'phase3_tree') && (
          <div className="hidden sm:flex pointer-events-auto items-center gap-2 bg-slate-950/75 backdrop-blur-md border border-white/15 rounded-2xl px-3 py-2 shadow-xl">
            {POWER_SLOTS.map((p) => {
              const unlocked = unlockedPowers.includes(p.id);
              const fireDisabled = p.requiresFire && !powers.fireBending;
              const cd = powerCooldowns[p.slot] || 0;
              const cdPct = p.cooldown > 0 ? Math.min(100, (cd / p.cooldown) * 100) : 0;
              const enoughSpirit = spirit >= p.cost;
              const isSelected = activePowerSlot === p.slot;

              return (
                <button
                  key={p.id}
                  type="button"
                  title={p.description}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    liveInputState.powerSlotQueued = p.slot;
                  }}
                  className={`relative cursor-pointer overflow-hidden w-24 rounded-xl border px-2 py-1.5 text-left transition ${
                    !unlocked || fireDisabled
                      ? 'bg-slate-900/70 border-slate-700/70 opacity-60'
                      : isSelected
                        ? 'bg-slate-900/90 border-amber-300 shadow-md'
                        : 'bg-slate-900/80 border-white/15 hover:border-white/40'
                  }`}
                >
                  {cd > 0 && (
                    <div
                      className="absolute inset-x-0 bottom-0 bg-slate-950/75 pointer-events-none"
                      style={{ height: `${cdPct}%` }}
                    />
                  )}
                  <div className="relative z-10 flex items-center justify-between text-[10px] font-black">
                    <span style={{ color: p.color }}>[{p.hotkey}]</span>
                    <span className={enoughSpirit ? 'text-sky-300' : 'text-rose-400'}>
                      {unlocked ? `${p.cost} SP` : 'LOCKED'}
                    </span>
                  </div>
                  <div className="relative z-10 text-[11px] font-bold text-white truncate mt-0.5">
                    {fireDisabled ? 'Sacrificed' : p.name}
                  </div>
                  {cd > 0 && (
                    <div className="relative z-10 text-[10px] font-extrabold text-amber-300">
                      {cd.toFixed(1)}s
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {activeDialogue && (
        <div className="fixed inset-x-0 bottom-5 px-4 flex justify-center pointer-events-auto z-40">
          <div
            className={`w-full max-w-2xl rounded-2xl bg-slate-950/92 backdrop-blur-md border p-5 shadow-2xl ${
              activeDialogue.accent === 'crimson' ? 'border-rose-500/60' : 'border-amber-400/55'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <span
                className={`text-xs font-extrabold uppercase tracking-wider ${
                  activeDialogue.accent === 'crimson' ? 'text-rose-300' : 'text-amber-300'
                }`}
              >
                {activeDialogue.speaker}
              </span>
              <span className="text-[11px] text-slate-400">{activeDialogue.role}</span>
            </div>
            <p className="text-sm sm:text-base text-white mb-2 leading-relaxed">
              {activeDialogue.text}
            </p>
            {activeDialogue.saranText && (
              <p className="text-xs sm:text-sm text-amber-200/90 italic mb-4">
                {activeDialogue.saranText}
              </p>
            )}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleContinueDialogue();
                }}
                className={`cursor-pointer px-5 py-2 rounded-lg font-extrabold text-sm transition ${
                  activeDialogue.accent === 'crimson'
                    ? 'bg-rose-500 text-white hover:bg-rose-400'
                    : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                }`}
              >
                {phase === 'boss_intro'
                  ? 'Face Kaelen →'
                  : phase === 'boss_defeat'
                    ? 'Return to Tree of Life →'
                    : 'Continue'}
              </button>
            </div>
          </div>
        </div>
      )}

      {phase === 'sacrifice' && (
        <div className="fixed inset-0 pointer-events-auto bg-slate-950/55 backdrop-blur-sm flex items-center justify-center p-4 z-40">
          <div className="w-full max-w-md rounded-2xl bg-slate-950/92 border border-amber-400/60 p-6 sm:p-7 text-center shadow-2xl">
            <div className="text-xs font-black uppercase tracking-widest text-amber-300 mb-2">
              The Tree of Life — Sacrifice Complete
            </div>
            <h2 className="text-2xl font-black text-white mb-3">
              Ten Souls Released
            </h2>
            <p className="text-sm text-slate-200 italic mb-5">
              “{SACRIFICE_SCRIPT.releaseLine}”
            </p>

            <div className="space-y-2.5 bg-black/45 border border-white/10 rounded-xl p-4 mb-5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-400 font-semibold">POWER LOST:</span>
                <span className="text-rose-400 font-bold">{SACRIFICE_SCRIPT.powerLost}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-semibold">MAX HEALTH:</span>
                <span className="text-amber-300 font-bold">{SACRIFICE_SCRIPT.healthChange}</span>
              </div>
            </div>

            <p className="text-lg font-black text-amber-300 mb-5">
              “{SACRIFICE_SCRIPT.finalVO}”
            </p>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                finishChapter();
              }}
              className="cursor-pointer w-full py-3 rounded-xl bg-amber-400 text-slate-950 font-black text-sm hover:bg-amber-300 transition"
            >
              Continue →
            </button>
          </div>
        </div>
      )}

      {phase === 'ended' && (
        <div className="fixed inset-0 pointer-events-auto bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 z-40">
          <div className="w-full max-w-md rounded-2xl bg-slate-900/95 border border-amber-400/45 p-7 text-center shadow-2xl">
            <div className="text-xs font-extrabold uppercase tracking-widest text-amber-300 mb-2">
              The Hundred Souls of King Saran
            </div>
            <h2 className="text-3xl font-black text-white mb-2">End of Chapter 1</h2>
            <p className="text-sm text-slate-300 mb-6">
              Ten souls freed. Fire Bending surrendered. Ninety more remain in the chapters ahead.
            </p>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                resetGame();
              }}
              className="anime-glow cursor-pointer w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-950 font-black text-base hover:brightness-105 transition"
            >
              Replay Chapter 1
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
