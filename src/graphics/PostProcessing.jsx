import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { useGameStore } from '../store/useGameStore';

const AnimeColorGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uSaturation: { value: 1.12 },
    uWarmth: { value: 0.045 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uSaturation;
    uniform float uWarmth;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      // Boost anime vibrancy slightly
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(luma), col, uSaturation);

      // Subtle Bruno Simon warm golden highlights
      float hi = smoothstep(0.45, 1.0, luma);
      col += vec3(1.0, 0.78, 0.45) * hi * uWarmth;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), tex.a);
    }
  `,
};

function HighQualityComposer() {
  const { gl, scene, camera, size } = useThree();

  const { composer, bloomPass } = useMemo(() => {
    const comp = new EffectComposer(gl);
    const renderPass = new RenderPass(scene, camera);
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(size.width, size.height),
      0.36, // strength: crisp glow on true emissives
      0.48, // radius
      1.28, // high threshold prevents sunlit shoulders/armor from blowing out to white
    );
    const outputPass = new OutputPass();
    const colorGradePass = new ShaderPass(AnimeColorGradeShader);
    const smaaPass = new SMAAPass(
      Math.max(1, size.width * Math.min(window.devicePixelRatio, 1.5)),
      Math.max(1, size.height * Math.min(window.devicePixelRatio, 1.5)),
    );

    comp.addPass(renderPass);
    comp.addPass(bloom);
    comp.addPass(outputPass);
    comp.addPass(colorGradePass);
    comp.addPass(smaaPass);

    return { composer: comp, bloomPass: bloom };
  }, [gl, scene, camera]);

  useEffect(() => {
    const pr = Math.min(window.devicePixelRatio, 1.5);
    composer.setPixelRatio(pr);
    composer.setSize(size.width, size.height);
    bloomPass.resolution.set(size.width, size.height);
  }, [composer, bloomPass, size]);

  useEffect(() => {
    return () => {
      composer.dispose();
    };
  }, [composer]);

  useFrame(() => {
    composer.render();
  }, 1);

  return null;
}

/**
 * Switches cleanly between High (Bloom + ACES Output + Warm Vibrancy Grade + SMAA)
 * and Low (direct hardware render for 60 FPS on low-end mobile devices).
 */
export function PostProcessing() {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  if (graphicsQuality !== 'high') return null;
  return <HighQualityComposer />;
}
