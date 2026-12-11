import React, { useEffect } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { preloadAvailableModels } from './components/AnimeModel';
import { BossArena } from './components/BossArena';
import { HUD } from './components/HUD';
import { MobileControls } from './components/MobileControls';
import { Player } from './components/Player';
import { Souls } from './components/Souls';
import { World } from './components/World';
import { EnemyManager } from './enemies/EnemyManager';
import { PostProcessing } from './graphics/PostProcessing';
import { PowerSystem } from './powers/PowerSystem';
import { useGameStore } from './store/useGameStore';

export function App() {
  const setLoadProgress = useGameStore((s) => s.setLoadProgress);
  const setAssetsReady = useGameStore((s) => s.setAssetsReady);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);

  useEffect(() => {
    let mounted = true;
    preloadAvailableModels((pct) => {
      if (!mounted) return;
      setLoadProgress(pct);
    }).finally(() => {
      if (mounted) {
        setAssetsReady(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, [setAssetsReady, setLoadProgress]);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-slate-950">
      <Canvas
        shadows
        dpr={graphicsQuality === 'high' ? [1, 1.5] : 1}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
        camera={{ fov: 56, near: 0.25, far: 320, position: [0, 14, 38] }}
      >
        <World />
        <Souls />
        <EnemyManager />
        <BossArena />
        <PowerSystem />
        <Player />
        <PostProcessing />
      </Canvas>
      <HUD />
      <MobileControls />
    </main>
  );
}

export default App;
