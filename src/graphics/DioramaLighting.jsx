import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { liveInputState, useGameStore } from '../store/useGameStore';

/**
 * Bruno Simon-inspired warm golden-hour diorama lighting:
 * - Directional sun light & shadow frustum follow King Saran across the infinite world
 * - HemisphereLight with soft sky top & warm terracotta/ochre ground bounce
 * - Horizon-blended FogExp2
 */
export function DioramaLighting({ isCrimsonSky }) {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const shadowMapSize = graphicsQuality === 'high' ? 2048 : 1024;
  const fogColor = isCrimsonSky ? '#4a1019' : '#f4ddb4';

  const sunLightRef = useRef();

  useFrame(() => {
    const light = sunLightRef.current;
    if (!light) return;
    const [px, py, pz] = liveInputState.playerPositionRef;
    const snapX = Math.round(px * 0.5) * 2;
    const snapZ = Math.round(pz * 0.5) * 2;

    light.position.set(snapX + 44, py + 58, snapZ + 36);
    light.target.position.set(snapX, py, snapZ);
    light.target.updateMatrixWorld();
  });

  return (
    <>
      <fogExp2 attach="fog" args={[fogColor, isCrimsonSky ? 0.0072 : 0.0042]} />

      <hemisphereLight
        args={[
          isCrimsonSky ? '#fda4af' : '#c6e9ff',
          isCrimsonSky ? '#6b2029' : '#df9c5a',
          isCrimsonSky ? 0.95 : 1.18,
        ]}
      />

      <directionalLight
        ref={sunLightRef}
        position={[44, 58, 36]}
        intensity={isCrimsonSky ? 1.95 : 2.55}
        color={isCrimsonSky ? '#fb7185' : '#ffe4b5'}
        castShadow
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-camera-left={-72}
        shadow-camera-right={72}
        shadow-camera-top={72}
        shadow-camera-bottom={-72}
        shadow-camera-near={5}
        shadow-camera-far={185}
        shadow-bias={-0.00035}
        shadow-normalBias={0.035}
      />

      <directionalLight
        position={[-36, 26, -30]}
        intensity={isCrimsonSky ? 0.5 : 0.45}
        color={isCrimsonSky ? '#f43f5e' : '#ffd59e'}
      />
    </>
  );
}
