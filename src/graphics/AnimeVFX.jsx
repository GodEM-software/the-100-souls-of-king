import React, { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { createAnimeToonMaterial } from './AnimeToonMaterial';

const MAX_PUFFS = 32;
const MAX_IMPACTS = 14;
const MAX_SPARKS = 40;
const MAX_DAMAGE_NUMS = 18;
const TRAIL_SEGMENTS = 14;

// -----------------------------------------------------------------------------
// Global Hit-Stop & Camera Shake Controller (zero React overhead)
// -----------------------------------------------------------------------------
export const vfxController = {
  hitStopRemaining: 0,
  shakeIntensity: 0,
  dustQueue: [],
  impactQueue: [],
  damageNumQueue: [],
};

export function triggerHitStop(durationSeconds = 0.048, shake = 0.24) {
  vfxController.hitStopRemaining = Math.max(vfxController.hitStopRemaining, durationSeconds);
  vfxController.shakeIntensity = Math.max(vfxController.shakeIntensity, shake);
}

export function triggerCameraShake(shake = 0.22) {
  vfxController.shakeIntensity = Math.max(vfxController.shakeIntensity, shake);
}

export function spawnAnimeDust(x, y, z, count = 1, color = '#f6eedb', spread = 0.35) {
  for (let i = 0; i < count; i++) {
    vfxController.dustQueue.push({
      x: x + (Math.random() - 0.5) * spread,
      y: y + 0.12 + Math.random() * 0.15,
      z: z + (Math.random() - 0.5) * spread,
      vx: (Math.random() - 0.5) * 2.4,
      vy: 0.9 + Math.random() * 1.5,
      vz: (Math.random() - 0.5) * 2.4,
      color,
      baseScale: 0.22 + Math.random() * 0.18,
    });
  }
}

export function spawnImpactBurst(x, y, z, color = '#fde047', scale = 1.0) {
  vfxController.impactQueue.push({ x, y, z, color, scale });
}

export function spawnDamageNumber(x, y, z, text, color = '#fde047') {
  vfxController.damageNumQueue.push({ x, y, z, text: String(text), color });
}

const dmgTexCache = new Map();

function getDamageTexture(text, color) {
  const key = `${text}|${color}`;
  if (dmgTexCache.has(key)) return dmgTexCache.get(key);

  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 160, 64);
    ctx.font = '900 32px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#1b121e';
    ctx.strokeText(text, 80, 32);
    ctx.fillStyle = color;
    ctx.fillText(text, 80, 32);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  if (dmgTexCache.size > 48) {
    const firstKey = dmgTexCache.keys().next().value;
    dmgTexCache.get(firstKey)?.dispose();
    dmgTexCache.delete(firstKey);
  }
  dmgTexCache.set(key, tex);
  return tex;
}

// -----------------------------------------------------------------------------
// 1. Pooled Flat-Shaded Anime Dust & Water Splash Puffs
// -----------------------------------------------------------------------------
export function StepDustPuffs() {
  const meshRefs = useRef([]);
  const puffStates = useRef(
    Array.from({ length: MAX_PUFFS }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      life: 0.44,
      baseScale: 0.26,
      isWater: false,
    })),
  );

  const dustMaterial = useMemo(
    () =>
      createAnimeToonMaterial({
        color: '#f7efd8',
        rimColor: '#ffffff',
        rimStrength: 0.25,
        transparent: true,
        opacity: 0.85,
      }),
    [],
  );

  const splashMaterial = useMemo(
    () =>
      createAnimeToonMaterial({
        color: '#b8f7ff',
        emissive: '#67e8f9',
        emissiveIntensity: 0.35,
        rimColor: '#ffffff',
        rimStrength: 0.45,
        transparent: true,
        opacity: 0.9,
      }),
    [],
  );

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);

    while (vfxController.dustQueue.length > 0) {
      const req = vfxController.dustQueue.shift();
      const slot = puffStates.current.find((p) => !p.active);
      if (!slot) break;
      slot.active = true;
      slot.x = req.x;
      slot.y = req.y;
      slot.z = req.z;
      slot.vx = req.vx;
      slot.vy = req.vy;
      slot.vz = req.vz;
      slot.age = 0;
      slot.life = 0.42;
      slot.baseScale = req.baseScale;
      slot.isWater = req.color === '#d8fbff';
    }

    puffStates.current.forEach((p, idx) => {
      const mesh = meshRefs.current[idx];
      if (!mesh) return;
      if (!p.active) {
        mesh.visible = false;
        return;
      }

      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        mesh.visible = false;
        return;
      }

      const t = p.age / p.life;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= 0.92;
      p.vz *= 0.92;

      const scaleCurve = t < 0.25 ? 0.6 + (t / 0.25) * 0.6 : 1.2 * (1 - (t - 0.25) / 0.75);
      mesh.visible = true;
      mesh.material = p.isWater ? splashMaterial : dustMaterial;
      mesh.position.set(p.x, p.y, p.z);
      mesh.scale.setScalar(Math.max(0.01, p.baseScale * scaleCurve));
      mesh.rotation.y += dt * 3;
      mesh.rotation.x += dt * 2;
    });
  });

  return (
    <group>
      {Array.from({ length: MAX_PUFFS }).map((_, idx) => (
        <mesh
          key={`dust-${idx}`}
          ref={(el) => {
            meshRefs.current[idx] = el;
          }}
          material={dustMaterial}
          visible={false}
        >
          <icosahedronGeometry args={[1, 0]} />
        </mesh>
      ))}
    </group>
  );
}

// -----------------------------------------------------------------------------
// 2. Pooled Star-Shaped Anime Impact Flashes, Shockwave Rings & Hit Sparks
// -----------------------------------------------------------------------------
export function ImpactEffectsPool() {
  const { camera } = useThree();
  const flashRefs = useRef([]);
  const ringRefs = useRef([]);
  const sparkRefs = useRef([]);
  const dmgRefs = useRef([]);

  const impactStates = useRef(
    Array.from({ length: MAX_IMPACTS }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      age: 0,
      life: 0.28,
      scale: 1,
      color: '#fde047',
    })),
  );

  const sparkStates = useRef(
    Array.from({ length: MAX_SPARKS }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      life: 0.34,
      color: '#fb923c',
    })),
  );

  const dmgStates = useRef(
    Array.from({ length: MAX_DAMAGE_NUMS }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vy: 1.8,
      age: 0,
      life: 0.72,
    })),
  );

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);

    while (vfxController.impactQueue.length > 0) {
      const req = vfxController.impactQueue.shift();
      const slot = impactStates.current.find((s) => !s.active);
      if (slot) {
        slot.active = true;
        slot.x = req.x;
        slot.y = req.y;
        slot.z = req.z;
        slot.age = 0;
        slot.life = 0.28;
        slot.scale = req.scale || 1;
        slot.color = req.color || '#fde047';
      }

      // Spawn 4 sharp radial sparks per impact
      for (let k = 0; k < 4; k++) {
        const sp = sparkStates.current.find((s) => !s.active);
        if (!sp) break;
        const a = Math.random() * Math.PI * 2;
        const spd = 6 + Math.random() * 6;
        sp.active = true;
        sp.x = req.x;
        sp.y = req.y;
        sp.z = req.z;
        sp.vx = Math.cos(a) * spd;
        sp.vy = 2.5 + Math.random() * 4.5;
        sp.vz = Math.sin(a) * spd;
        sp.age = 0;
        sp.life = 0.3;
        sp.color = req.color || '#fde047';
      }
    }

    impactStates.current.forEach((im, idx) => {
      const flash = flashRefs.current[idx];
      const ring = ringRefs.current[idx];
      if (!flash || !ring) return;

      if (!im.active) {
        flash.visible = false;
        ring.visible = false;
        return;
      }

      im.age += dt;
      if (im.age >= im.life) {
        im.active = false;
        flash.visible = false;
        ring.visible = false;
        return;
      }

      const p = im.age / im.life;
      flash.visible = true;
      flash.position.set(im.x, im.y, im.z);
      flash.lookAt(camera.position);
      flash.rotation.z = p * 1.4;
      const starScale = im.scale * (1.35 * (1 - p));
      flash.scale.setScalar(Math.max(0.01, starScale));
      flash.children.forEach((c) => {
        c.material.color.set(im.color);
      });

      ring.visible = true;
      ring.position.set(im.x, im.y, im.z);
      ring.lookAt(camera.position);
      ring.scale.setScalar(im.scale * (0.4 + p * 2.2));
      ring.material.color.set(im.color);
      ring.material.opacity = Math.max(0, 1 - p);
    });

    sparkStates.current.forEach((sp, idx) => {
      const mesh = sparkRefs.current[idx];
      if (!mesh) return;
      if (!sp.active) {
        mesh.visible = false;
        return;
      }
      sp.age += dt;
      if (sp.age >= sp.life) {
        sp.active = false;
        mesh.visible = false;
        return;
      }
      sp.vy -= 18 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.z += sp.vz * dt;

      const p = sp.age / sp.life;
      mesh.visible = true;
      mesh.position.set(sp.x, sp.y, sp.z);
      mesh.scale.setScalar(Math.max(0.01, (1 - p) * 0.18));
      mesh.material.color.set(sp.color);
    });

    while (vfxController.damageNumQueue.length > 0) {
      const req = vfxController.damageNumQueue.shift();
      const idx = dmgStates.current.findIndex((d) => !d.active);
      if (idx === -1) break;
      const d = dmgStates.current[idx];
      d.active = true;
      d.x = req.x + (Math.random() - 0.5) * 0.5;
      d.y = req.y;
      d.z = req.z + (Math.random() - 0.5) * 0.5;
      d.vy = 2.1;
      d.age = 0;
      d.life = 0.72;
      const spr = dmgRefs.current[idx];
      if (spr) {
        spr.material.map = getDamageTexture(req.text, req.color);
        spr.material.needsUpdate = true;
      }
    }

    dmgStates.current.forEach((d, idx) => {
      const spr = dmgRefs.current[idx];
      if (!spr) return;
      if (!d.active) {
        spr.visible = false;
        return;
      }
      d.age += dt;
      if (d.age >= d.life) {
        d.active = false;
        spr.visible = false;
        return;
      }
      d.y += d.vy * dt;
      d.vy *= 0.94;
      const p = d.age / d.life;
      spr.visible = true;
      spr.position.set(d.x, d.y, d.z);
      const pop = p < 0.2 ? 0.8 + (p / 0.2) * 0.6 : 1.4 - (p - 0.2) * 0.4;
      spr.scale.set(2.1 * pop, 0.84 * pop, 1);
      spr.material.opacity = Math.max(0, 1 - Math.max(0, p - 0.45) / 0.55);
    });
  });

  return (
    <group>
      {/* Star-Shaped Anime Impact Flashes & Expanding Shockwave Rings */}
      {Array.from({ length: MAX_IMPACTS }).map((_, idx) => (
        <React.Fragment key={`impact-${idx}`}>
          <group
            ref={(el) => {
              flashRefs.current[idx] = el;
            }}
            visible={false}
          >
            <mesh>
              <planeGeometry args={[1.6, 0.24]} />
              <meshBasicMaterial color="#fde047" side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <planeGeometry args={[1.6, 0.24]} />
              <meshBasicMaterial color="#fde047" side={THREE.DoubleSide} toneMapped={false} />
            </mesh>
          </group>
          <mesh
            ref={(el) => {
              ringRefs.current[idx] = el;
            }}
            visible={false}
          >
            <ringGeometry args={[0.72, 0.95, 20]} />
            <meshBasicMaterial
              color="#fde047"
              transparent
              opacity={0.9}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
        </React.Fragment>
      ))}

      {/* Pooled Radial Sparks */}
      {Array.from({ length: MAX_SPARKS }).map((_, idx) => (
        <mesh
          key={`spark-${idx}`}
          ref={(el) => {
            sparkRefs.current[idx] = el;
          }}
          visible={false}
        >
          <octahedronGeometry args={[1, 0]} />
          <meshBasicMaterial color="#fb923c" toneMapped={false} />
        </mesh>
      ))}

      {/* Pooled Floating 3D Anime Damage Numbers */}
      {Array.from({ length: MAX_DAMAGE_NUMS }).map((_, idx) => (
        <sprite
          key={`dmg-num-${idx}`}
          ref={(el) => {
            dmgRefs.current[idx] = el;
          }}
          visible={false}
        >
          <spriteMaterial transparent depthTest={false} toneMapped={false} />
        </sprite>
      ))}
    </group>
  );
}

// -----------------------------------------------------------------------------
// 3. Smooth Ribbon Action Trail (Sword / Dash Ribbon BufferGeometry)
// -----------------------------------------------------------------------------
export function ActionRibbonTrail({ targetRef, active, color = '#fde047', width = 0.42 }) {
  const meshRef = useRef();
  const pointsRef = useRef(
    Array.from({ length: TRAIL_SEGMENTS }, () => new THREE.Vector3(0, 0, 14)),
  );
  const initializedRef = useRef(false);
  const tmpPos = useMemo(() => new THREE.Vector3(), []);

  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const verts = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
    const alphas = new Float32Array(TRAIL_SEGMENTS * 2);
    const indices = [];

    for (let i = 0; i < TRAIL_SEGMENTS - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setIndex(indices);
    return geo;
  }, []);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uColor: { value: new THREE.Color(color) },
          uOpacity: { value: 0 },
        },
        vertexShader: `
          attribute float aAlpha;
          varying float vAlpha;
          void main() {
            vAlpha = aAlpha;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying float vAlpha;
          void main() {
            float cut = smoothstep(0.08, 0.45, vAlpha) * uOpacity;
            if (cut < 0.02) discard;
            gl_FragColor = vec4(uColor * 1.4, cut);
          }
        `,
      }),
    [color],
  );

  useFrame((_, rawDelta) => {
    if (!targetRef?.current || !meshRef.current) return;
    targetRef.current.getWorldPosition(tmpPos);

    const pts = pointsRef.current;
    if (!initializedRef.current) {
      for (const p of pts) p.copy(tmpPos);
      initializedRef.current = true;
    }

    // Shift ribbon history
    for (let i = TRAIL_SEGMENTS - 1; i > 0; i--) {
      pts[i].copy(pts[i - 1]);
    }
    pts[0].copy(tmpPos);

    material.uniforms.uColor.value.set(color);
    const targetOp = active ? 0.88 : 0.0;
    material.uniforms.uOpacity.value = THREE.MathUtils.lerp(
      material.uniforms.uOpacity.value,
      targetOp,
      1 - Math.exp(-16 * Math.min(rawDelta, 0.05)),
    );

    meshRef.current.visible = material.uniforms.uOpacity.value > 0.03;
    if (!meshRef.current.visible) return;

    const posAttr = geometry.attributes.position;
    const alphaAttr = geometry.attributes.aAlpha;
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const p = pts[i];
      const t = 1 - i / (TRAIL_SEGMENTS - 1);
      const halfW = width * 0.5 * t;
      posAttr.setXYZ(i * 2, p.x, p.y + halfW, p.z);
      posAttr.setXYZ(i * 2 + 1, p.x, p.y - halfW, p.z);
      alphaAttr.setX(i * 2, t);
      alphaAttr.setX(i * 2 + 1, t);
    }
    posAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    geometry.computeBoundingSphere();
  });

  return <mesh ref={meshRef} geometry={geometry} material={material} frustumCulled={false} />;
}
