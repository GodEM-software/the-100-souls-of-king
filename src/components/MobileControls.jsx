import React, { useEffect, useRef, useState } from 'react';
import { liveInputState, useGameStore } from '../store/useGameStore';

export function MobileControls() {
  const phase = useGameStore((s) => s.phase);
  const activeDialogue = useGameStore((s) => s.activeDialogue);
  const nearbySoulId = useGameStore((s) => s.nearbySoulId);
  const nearTree = useGameStore((s) => s.nearTree);
  const powers = useGameStore((s) => s.powers);
  const unlockedPowers = useGameStore((s) => s.unlockedPowers);
  const isAiming = useGameStore((s) => s.isAiming);

  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const padRef = useRef();
  const activePointerIdRef = useRef(null);
  const cameraTouchRef = useRef({ id: null, lastX: 0 });

  useEffect(() => {
    const checkTouch = () => {
      const hasTouch =
        'ontouchstart' in window ||
        navigator.maxTouchPoints > 0 ||
        window.matchMedia('(pointer: coarse)').matches;
      setIsTouchDevice(hasTouch);
    };
    checkTouch();
    window.addEventListener('resize', checkTouch);
    return () => window.removeEventListener('resize', checkTouch);
  }, []);

  // Touch camera swipe on the right half of the screen
  useEffect(() => {
    if (!isTouchDevice) return;

    const onTouchStart = (e) => {
      for (const touch of e.changedTouches) {
        if (touch.clientX > window.innerWidth * 0.45 && cameraTouchRef.current.id === null) {
          const target = touch.target;
          if (target?.closest?.('[data-mobile-btn="true"]')) continue;
          cameraTouchRef.current = { id: touch.identifier, lastX: touch.clientX };
        }
      }
    };

    const onTouchMove = (e) => {
      if (cameraTouchRef.current.id === null) return;
      for (const touch of e.changedTouches) {
        if (touch.identifier === cameraTouchRef.current.id) {
          const dx = touch.clientX - cameraTouchRef.current.lastX;
          cameraTouchRef.current.lastX = touch.clientX;
          liveInputState.cameraYawDelta += dx * 0.008;
        }
      }
    };

    const onTouchEnd = (e) => {
      for (const touch of e.changedTouches) {
        if (touch.identifier === cameraTouchRef.current.id) {
          cameraTouchRef.current.id = null;
        }
      }
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchEnd);

    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [isTouchDevice]);

  const isPlayable =
    isTouchDevice &&
    !activeDialogue &&
    (phase === 'phase1' || phase === 'phase2_boss' || phase === 'phase3_tree');

  if (!isPlayable) return null;

  const maxRadius = 42;

  const updateJoystick = (clientX, clientY) => {
    if (!padRef.current) return;
    const rect = padRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnobOffset({ x: dx, y: dy });
    liveInputState.joystickX = dx / maxRadius;
    liveInputState.joystickY = -dy / maxRadius;
  };

  const resetJoystick = () => {
    activePointerIdRef.current = null;
    setKnobOffset({ x: 0, y: 0 });
    liveInputState.joystickX = 0;
    liveInputState.joystickY = 0;
  };

  const canInteract = Boolean(nearbySoulId || nearTree);

  return (
    <div className="fixed inset-0 pointer-events-none z-30 flex items-end justify-between p-5">
      {/* Virtual Joystick (Bottom-Left) */}
      <div
        ref={padRef}
        data-mobile-btn="true"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          activePointerIdRef.current = e.pointerId;
          updateJoystick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (activePointerIdRef.current === e.pointerId) {
            updateJoystick(e.clientX, e.clientY);
          }
        }}
        onPointerUp={resetJoystick}
        onPointerCancel={resetJoystick}
        className="pointer-events-auto relative w-28 h-28 rounded-full bg-slate-950/45 border-2 border-amber-300/45 backdrop-blur-sm flex items-center justify-center touch-none"
      >
        <div
          style={{
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
          className="w-12 h-12 rounded-full bg-amber-400/80 border-2 border-white/80 shadow-lg"
        />
      </div>

      {/* Action Buttons (Bottom-Right) */}
      <div className="pointer-events-auto grid grid-cols-3 gap-2 items-end touch-none">
        {canInteract && (
          <button
            type="button"
            data-mobile-btn="true"
            onPointerDown={(e) => {
              e.stopPropagation();
              liveInputState.interactQueued = true;
            }}
            className="w-14 h-14 rounded-full bg-amber-400/90 text-slate-950 font-extrabold text-[11px] uppercase tracking-wide border-2 border-white shadow-xl active:scale-95"
          >
            {nearTree ? 'Release' : 'Collect'}
          </button>
        )}

        <button
          type="button"
          data-mobile-btn="true"
          onPointerDown={(e) => {
            e.stopPropagation();
            liveInputState.strikeQueued = true;
          }}
          className="w-14 h-14 rounded-full bg-rose-500/80 text-white font-bold text-xs border-2 border-rose-200/80 backdrop-blur-sm active:scale-95"
        >
          Strike
        </button>

        <button
          type="button"
          data-mobile-btn="true"
          onPointerDown={(e) => {
            e.stopPropagation();
            liveInputState.powerSlotQueued = 2;
          }}
          className="w-13 h-13 rounded-full bg-sky-600/80 text-white font-bold text-[11px] border-2 border-sky-200/80 backdrop-blur-sm active:scale-95"
        >
          Blink
        </button>

        <button
          type="button"
          data-mobile-btn="true"
          onPointerDown={(e) => {
            e.stopPropagation();
            liveInputState.powerSlotQueued = 3;
          }}
          className="w-13 h-13 rounded-full bg-purple-600/80 text-white font-bold text-[11px] border-2 border-purple-200/80 backdrop-blur-sm active:scale-95"
        >
          Vortex
        </button>

        {unlockedPowers.includes('solar_beam') && (
          <button
            type="button"
            data-mobile-btn="true"
            onPointerDown={(e) => {
              e.stopPropagation();
              liveInputState.powerSlotQueued = 4;
            }}
            className="w-13 h-13 rounded-full bg-amber-500/85 text-slate-950 font-extrabold text-[11px] border-2 border-yellow-100 backdrop-blur-sm active:scale-95"
          >
            Beam
          </button>
        )}

        {powers.fireBending && (
          <button
            type="button"
            data-mobile-btn="true"
            onPointerDown={(e) => {
              e.stopPropagation();
              liveInputState.aimMobileActive = !liveInputState.aimMobileActive;
            }}
            className={`w-14 h-14 rounded-full font-bold text-xs border-2 backdrop-blur-sm active:scale-95 ${
              isAiming
                ? 'bg-amber-400 text-slate-950 border-white shadow-lg'
                : 'bg-slate-900/75 text-amber-200 border-amber-300/60'
            }`}
          >
            {isAiming ? 'Aim ON' : 'Aim'}
          </button>
        )}

        {powers.fireBending && (
          <button
            type="button"
            data-mobile-btn="true"
            onPointerDown={(e) => {
              e.stopPropagation();
              liveInputState.fireQueued = true;
            }}
            className="w-14 h-14 rounded-full bg-orange-500/80 text-white font-bold text-xs border-2 border-amber-200/80 backdrop-blur-sm active:scale-95"
          >
            Fire
          </button>
        )}

        {powers.lightningDash && (
          <button
            type="button"
            data-mobile-btn="true"
            onPointerDown={(e) => {
              e.stopPropagation();
              liveInputState.dashHeld = true;
            }}
            onPointerUp={() => {
              liveInputState.dashHeld = false;
            }}
            onPointerCancel={() => {
              liveInputState.dashHeld = false;
            }}
            className="w-14 h-14 rounded-full bg-sky-500/75 text-white font-bold text-xs border-2 border-sky-200/80 backdrop-blur-sm active:scale-95"
          >
            Dash
          </button>
        )}

        <button
          type="button"
          data-mobile-btn="true"
          onPointerDown={(e) => {
            e.stopPropagation();
            liveInputState.jumpHeld = true;
          }}
          onPointerUp={() => {
            liveInputState.jumpHeld = false;
          }}
          onPointerCancel={() => {
            liveInputState.jumpHeld = false;
          }}
          className="w-16 h-16 rounded-full bg-emerald-500/75 text-white font-extrabold text-[11px] border-2 border-emerald-200/80 backdrop-blur-sm active:scale-95"
        >
          Jump/Fly
        </button>
      </div>
    </div>
  );
}
