import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { shiftCanopyNormals } from '../graphics/AnimeFoliage';
import { getCrispToonGradientMap } from '../graphics/AnimeToonMaterial';
import { createInkOutlineMaterial } from '../graphics/InkOutline';

/**
 * Procedural cel-shaded fallback for King Saran with glowing royal elemental aura.
 */
export function ProceduralSaran({ isMoving = false, hasFireAura = true, isDashing = false }) {
  const leftArmRef = useRef();
  const rightArmRef = useRef();
  const leftLegRef = useRef();
  const rightLegRef = useRef();
  const capeRef = useRef();
  const gradientMap = useMemo(() => getCrispToonGradientMap(), []);
  const outlineMat = useMemo(() => createInkOutlineMaterial({ width: 0.025 }), []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const freq = isDashing ? 15 : isMoving ? 9.5 : 2.2;
    const amp = isDashing ? 0.85 : isMoving ? 0.55 : 0.05;

    if (leftLegRef.current && rightLegRef.current) {
      leftLegRef.current.rotation.x = Math.sin(t * freq) * amp;
      rightLegRef.current.rotation.x = -Math.sin(t * freq) * amp;
    }
    if (leftArmRef.current && rightArmRef.current) {
      leftArmRef.current.rotation.x = -Math.sin(t * freq) * amp;
      rightArmRef.current.rotation.x = Math.sin(t * freq) * amp;
    }
    if (capeRef.current) {
      capeRef.current.rotation.x = (isDashing ? 0.65 : isMoving ? 0.35 : 0.08) + Math.sin(t * 5) * 0.06;
    }
  });

  return (
    <group>
      {/* Boots & Legs */}
      <group ref={leftLegRef} position={[-0.16, 0.72, 0]}>
        <mesh position={[0, -0.34, 0]} castShadow>
          <boxGeometry args={[0.2, 0.68, 0.22]} />
          <meshToonMaterial color="#1e293b" gradientMap={gradientMap} />
        </mesh>
      </group>
      <group ref={rightLegRef} position={[0.16, 0.72, 0]}>
        <mesh position={[0, -0.34, 0]} castShadow>
          <boxGeometry args={[0.2, 0.68, 0.22]} />
          <meshToonMaterial color="#1e293b" gradientMap={gradientMap} />
        </mesh>
      </group>

      {/* Royal Tunic Torso */}
      <mesh position={[0, 1.06, 0]} castShadow>
        <boxGeometry args={[0.56, 0.72, 0.34]} />
        <meshToonMaterial color={hasFireAura ? '#991b1b' : '#2563eb'} gradientMap={gradientMap} />
      </mesh>
      {/* Gold Armor Sash */}
      <mesh position={[0, 1.04, 0.02]} castShadow>
        <boxGeometry args={[0.6, 0.14, 0.36]} />
        <meshToonMaterial color="#fbbf24" gradientMap={gradientMap} />
      </mesh>

      {/* Flowing Cape */}
      <group ref={capeRef} position={[0, 1.38, -0.18]}>
        <mesh position={[0, -0.45, -0.05]} castShadow>
          <boxGeometry args={[0.58, 0.92, 0.06]} />
          <meshToonMaterial color={hasFireAura ? '#dc2626' : '#3b82f6'} gradientMap={gradientMap} />
        </mesh>
      </group>

      {/* Arms */}
      <group ref={leftArmRef} position={[-0.38, 1.32, 0]}>
        <mesh position={[0, -0.28, 0]} castShadow>
          <boxGeometry args={[0.17, 0.58, 0.18]} />
          <meshToonMaterial color="#f5cfa0" gradientMap={gradientMap} />
        </mesh>
      </group>
      <group ref={rightArmRef} position={[0.38, 1.32, 0]}>
        <mesh position={[0, -0.28, 0]} castShadow>
          <boxGeometry args={[0.17, 0.58, 0.18]} />
          <meshToonMaterial color="#f5cfa0" gradientMap={gradientMap} />
        </mesh>
      </group>

      {/* Head + Crown */}
      <mesh position={[0, 1.62, 0]} castShadow>
        <boxGeometry args={[0.42, 0.42, 0.42]} />
        <meshToonMaterial color="#f5cfa0" gradientMap={gradientMap} />
      </mesh>
      <mesh position={[0, 1.88, -0.02]} castShadow>
        <coneGeometry args={[0.28, 0.24, 5]} />
        <meshToonMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.35} gradientMap={gradientMap} />
      </mesh>
    </group>
  );
}

/**
 * Procedural cel-shaded fallback for Kaelen, The Revolutionary.
 */
export function ProceduralKaelen({ collapsed = false }) {
  const coreRef = useRef();
  const gradientMap = useMemo(() => getCrispToonGradientMap(), []);
  const outlineMat = useMemo(() => createInkOutlineMaterial({ width: 0.03 }), []);

  useFrame((state) => {
    if (coreRef.current && !collapsed) {
      coreRef.current.rotation.y = state.clock.elapsedTime * 1.8;
      coreRef.current.scale.setScalar(1 + Math.sin(state.clock.elapsedTime * 5) * 0.12);
    }
  });

  return (
    <group position={[0, collapsed ? -0.45 : 0, 0]} rotation={[collapsed ? 0.55 : 0, 0, 0]}>
      <mesh position={[0, 1.05, 0]} castShadow>
        <cylinderGeometry args={[0.34, 0.52, 1.45, 7]} />
        <meshToonMaterial color="#27272a" gradientMap={gradientMap} />
      </mesh>
      <mesh position={[0, 1.98, 0]} castShadow>
        <dodecahedronGeometry args={[0.28, 0]} />
        <meshToonMaterial color="#e5e7eb" gradientMap={gradientMap} />
      </mesh>
      {/* Revolutionary Crimson Scarf */}
      <mesh position={[0, 1.65, 0]} castShadow>
        <torusGeometry args={[0.32, 0.09, 6, 12]} />
        <meshToonMaterial color="#dc2626" emissive="#991b1b" emissiveIntensity={0.45} gradientMap={gradientMap} />
      </mesh>
      {!collapsed && (
        <mesh ref={coreRef} position={[0, 1.35, 0.36]}>
          <octahedronGeometry args={[0.22, 0]} />
          <meshToonMaterial color="#f97316" emissive="#ef4444" emissiveIntensity={1.2} gradientMap={gradientMap} />
        </mesh>
      )}
    </group>
  );
}

/**
 * Massive glowing Tree of Life at the center of the Spirit World.
 */
export function ProceduralTreeOfLife({ pulseBoost = false }) {
  const crownRef = useRef();
  const haloRef = useRef();
  const gradientMap = useMemo(() => getCrispToonGradientMap(), []);

  const cloudClusters = useMemo(() => {
    const make = (r, pos) => {
      const g = new THREE.IcosahedronGeometry(r, 2);
      g.translate(pos[0], pos[1], pos[2]);
      shiftCanopyNormals(g, new THREE.Vector3(0, 0.5, 0), -Infinity, 0.9);
      return g;
    };
    return [
      { geo: make(4.8, [0, 0.8, 0]), color: '#fde047', emissive: '#f59e0b', intensity: 0.45 },
      { geo: make(3.1, [-3.2, -0.6, 1.8]), color: '#86efac', emissive: '#22c55e', intensity: 0.3 },
      { geo: make(3.2, [3.3, -0.4, -1.6]), color: '#bef264', emissive: '#84cc16', intensity: 0.3 },
      { geo: make(2.6, [0.4, 3.6, 0.2]), color: '#fef08a', emissive: '#fbbf24', intensity: 0.55 },
    ];
  }, []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (crownRef.current) {
      crownRef.current.rotation.y = t * 0.12;
      const pulse = 1 + Math.sin(t * 2) * (pulseBoost ? 0.09 : 0.03);
      crownRef.current.scale.setScalar(pulse);
    }
    if (haloRef.current) {
      haloRef.current.rotation.z = t * 0.4;
    }
  });

  return (
    <group>
      {/* Glowing Root Pedestal */}
      <mesh position={[0, 0.4, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[2.8, 4.4, 1.2, 10]} />
        <meshToonMaterial color="#6e4b38" gradientMap={gradientMap} />
      </mesh>

      {/* Main Sacred Trunk */}
      <mesh position={[0, 4.8, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.35, 2.5, 9.5, 10]} />
        <meshToonMaterial color="#7d563c" gradientMap={gradientMap} />
      </mesh>

      {/* Cloud-Shaded Glowing Canopy Clusters */}
      <group ref={crownRef} position={[0, 10.2, 0]}>
        {cloudClusters.map((c, i) => (
          <mesh key={i} geometry={c.geo} castShadow>
            <meshToonMaterial
              color={c.color}
              emissive={c.emissive}
              emissiveIntensity={pulseBoost && i === 0 ? 0.9 : c.intensity}
              gradientMap={gradientMap}
            />
          </mesh>
        ))}
      </group>

      {/* Sacred Orbiting Ring */}
      <mesh ref={haloRef} position={[0, 9.8, 0]} rotation={[Math.PI / 2.2, 0, 0]}>
        <torusGeometry args={[6.4, 0.14, 8, 32]} />
        <meshBasicMaterial color="#fde047" transparent opacity={0.65} />
      </mesh>
      <pointLight position={[0, 8, 0]} color="#fde047" intensity={pulseBoost ? 90 : 35} distance={36} />
    </group>
  );
}

export function ProceduralTree({ scale = 1 }) {
  const gradientMap = useMemo(() => getCrispToonGradientMap(), []);
  const outlineMat = useMemo(() => createInkOutlineMaterial({ width: 0.03 }), []);
  return (
    <group scale={scale}>
      <mesh position={[0, 1.3, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.24, 0.38, 2.6, 6]} />
        <meshToonMaterial color="#6d4c3d" gradientMap={gradientMap} />
      </mesh>
      <mesh position={[0, 1.3, 0]} material={outlineMat}>
        <cylinderGeometry args={[0.24, 0.38, 2.6, 6]} />
      </mesh>
      <mesh position={[0, 3.2, 0]} castShadow>
        <coneGeometry args={[1.6, 2.8, 6]} />
        <meshToonMaterial color="#22c55e" gradientMap={gradientMap} />
      </mesh>
      <mesh position={[0, 3.2, 0]} material={outlineMat}>
        <coneGeometry args={[1.6, 2.8, 6]} />
      </mesh>
      <mesh position={[0, 4.5, 0]} castShadow>
        <coneGeometry args={[1.15, 2.2, 6]} />
        <meshToonMaterial color="#4ade80" gradientMap={gradientMap} />
      </mesh>
      <mesh position={[0, 4.5, 0]} material={outlineMat}>
        <coneGeometry args={[1.15, 2.2, 6]} />
      </mesh>
    </group>
  );
}

export function ProceduralRock({ scale = 1 }) {
  const gradientMap = useMemo(() => getCrispToonGradientMap(), []);
  const outlineMat = useMemo(() => createInkOutlineMaterial({ width: 0.025 }), []);
  return (
    <group scale={scale}>
      <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
        <dodecahedronGeometry args={[0.85, 0]} />
        <meshToonMaterial color="#94a3b8" gradientMap={gradientMap} />
      </mesh>
      <mesh position={[0, 0.45, 0]} material={outlineMat}>
        <dodecahedronGeometry args={[0.85, 0]} />
      </mesh>
    </group>
  );
}

export function ProceduralSpirit({ color = '#fde047' }) {
  const spiritRef = useRef();
  useFrame((state) => {
    if (spiritRef.current) {
      spiritRef.current.position.y = 1.9 + Math.sin(state.clock.elapsedTime * 2.4) * 0.25;
      spiritRef.current.rotation.y = state.clock.elapsedTime * 0.9;
    }
  });

  return (
    <group ref={spiritRef} position={[0, 1.9, 0]}>
      <mesh>
        <coneGeometry args={[0.38, 1.05, 6]} />
        <meshBasicMaterial color={color} transparent opacity={0.5} />
      </mesh>
      <mesh position={[0, 0.72, 0]}>
        <dodecahedronGeometry args={[0.24, 0]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.78} />
      </mesh>
    </group>
  );
}
