import React, { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useAnimations, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { shiftCanopyNormals } from '../graphics/AnimeFoliage';
import { createAnimeToonMaterial } from '../graphics/AnimeToonMaterial';
import { attachInkOutlines } from '../graphics/InkOutline';
import { useAnimationController } from '../hooks/useAnimationController';

const availableModelSet = new Set();
let manifestPromise = null;
let manifestLoaded = false;

function loadManifestOnce() {
  if (manifestPromise) return manifestPromise;

  manifestPromise = fetch('/models/manifest.json')
    .then((res) => (res.ok ? res.json() : { available: [] }))
    .then((data) => {
      if (Array.isArray(data?.available)) {
        for (const item of data.available) {
          availableModelSet.add(item);
        }
      }
      manifestLoaded = true;
      return availableModelSet;
    })
    .catch(() => {
      manifestLoaded = true;
      return availableModelSet;
    });

  return manifestPromise;
}

class ModelErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidUpdate(prevProps) {
    if (prevProps.url !== this.props.url && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}

function findMatchingClipName(names, requested) {
  if (!names || names.length === 0) return null;
  if (!requested) return names[0];

  const target = requested.toLowerCase();
  const exact = names.find((n) => n.toLowerCase() === target);
  if (exact) return exact;

  const partial = names.find((n) => n.toLowerCase().includes(target));
  if (partial) return partial;

  if (target === 'walk' || target === 'run') {
    const fallbackMove = names.find(
      (n) => n.toLowerCase().includes('walk') || n.toLowerCase().includes('run'),
    );
    if (fallbackMove) return fallbackMove;
  }

  return names.find((n) => n.toLowerCase().includes('idle')) || names[0];
}

function LoadedAnimeModel({
  url,
  animationName = 'Idle',
  velocity = 0,
  tintColor,
  tintWeight = 0.22,
  rimColor = '#fff1c9',
  rimStrength = 0.5,
  specularStrength = 0.28,
  outlineWidth = 0.022,
  outlineColor = '#1b121e',
  fluffyCanopy = false,
  receiveCharacterShadow = true,
  onRightHandBone,
  scale = 1,
  targetHeight,
  rotation = [0, 0, 0],
  position = [0, 0, 0],
  emissiveColor,
  emissiveIntensity = 0,
}) {
  const groupRef = useRef();
  const gltf = useGLTF(url);

  const { clonedScene, normScale, groundOffsetY } = useMemo(() => {
    const clone = cloneSkinned(gltf.scene);
    clone.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = receiveCharacterShadow;

        if (fluffyCanopy && child.geometry) {
          child.geometry = child.geometry.clone();
          child.geometry.computeBoundingBox();
          const bb = child.geometry.boundingBox;
          const mid = new THREE.Vector3();
          bb.getCenter(mid);
          const height = bb.max.y - bb.min.y;
          mid.y = bb.min.y + height * 0.65;
          shiftCanopyNormals(child.geometry, mid, bb.min.y + height * 0.36, 0.85);
        }

        const sourceMats = Array.isArray(child.material) ? child.material : [child.material];
        const toonMats = sourceMats.map((src) => {
          const baseColor = src?.color ? src.color.clone() : new THREE.Color('#ffffff');

          if (tintColor && tintWeight > 0) {
            baseColor.lerp(new THREE.Color(tintColor), tintWeight);
          }

          return createAnimeToonMaterial({
            color: baseColor,
            map: src?.map || null,
            transparent: Boolean(src?.transparent),
            opacity: src?.opacity ?? 1,
            emissive: emissiveColor || '#000000',
            emissiveIntensity,
            rimColor,
            rimStrength,
            specularStrength,
            side: src?.side ?? THREE.FrontSide,
          });
        });

        child.material = Array.isArray(child.material) ? toonMats : toonMats[0];
      }
    });

    let computedScale = 1;
    let offsetY = 0;
    if (targetHeight && targetHeight > 0) {
      clone.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(clone);
      const size = new THREE.Vector3();
      box.getSize(size);
      if (size.y > 0.001) {
        computedScale = targetHeight / size.y;
        offsetY = -box.min.y * computedScale;
      }
    }

    // Attach crisp BackSide ink outlines (compensated by model normalization scale)
    if (outlineWidth > 0) {
      const worldFactor = typeof scale === 'number' ? scale * computedScale : computedScale;
      const compensatedWidth = outlineWidth / Math.max(0.05, worldFactor);
      attachInkOutlines(clone, { color: outlineColor, width: compensatedWidth });
    }

    return { clonedScene: clone, normScale: computedScale, groundOffsetY: offsetY };
  }, [
    gltf.scene,
    tintColor,
    tintWeight,
    rimColor,
    rimStrength,
    specularStrength,
    outlineWidth,
    outlineColor,
    fluffyCanopy,
    receiveCharacterShadow,
    emissiveColor,
    emissiveIntensity,
    targetHeight,
    scale,
  ]);

  const { actions, names } = useAnimations(gltf.animations, groupRef);
  useAnimationController({
    actions,
    names,
    stateName: animationName,
    velocity,
  });

  useEffect(() => {
    if (!onRightHandBone) return;
    const bone =
      clonedScene.getObjectByName('mixamorig:RightHand') ||
      clonedScene.getObjectByName('mixamorigRightHand') ||
      clonedScene.getObjectByName('RightHand');
    onRightHandBone(bone || null);
    return () => onRightHandBone(null);
  }, [clonedScene, onRightHandBone]);

  const finalScale = typeof scale === 'number' ? scale * normScale : scale;

  return (
    <group
      ref={groupRef}
      position={[position[0], position[1] + groundOffsetY, position[2]]}
      rotation={rotation}
      scale={finalScale}
    >
      <primitive object={clonedScene} />
    </group>
  );
}

/**
 * Reusable GLTF/GLB loader that converts materials to AnimeToonMaterial with
 * 3-band cel-shading, Fresnel rim lighting, inverted-hull ink outlines,
 * and seamless procedural fallbacks.
 */
export function AnimeModel({
  url,
  animationName = 'Idle',
  velocity = 0,
  tintColor,
  tintWeight = 0.22,
  rimColor = '#fff1c9',
  rimStrength = 0.5,
  specularStrength = 0.28,
  outlineWidth = 0.022,
  outlineColor = '#1b121e',
  fluffyCanopy = false,
  receiveCharacterShadow = true,
  onRightHandBone,
  fallback = null,
  scale = 1,
  targetHeight,
  rotation = [0, 0, 0],
  position = [0, 0, 0],
  emissiveColor,
  emissiveIntensity = 0,
}) {
  const [available, setAvailable] = useState(() =>
    manifestLoaded ? availableModelSet.has(url) : false,
  );

  useEffect(() => {
    let active = true;
    loadManifestOnce().then((set) => {
      if (active) setAvailable(set.has(url));
    });
    return () => {
      active = false;
    };
  }, [url]);

  if (!available) {
    return fallback;
  }

  return (
    <ModelErrorBoundary url={url} fallback={fallback}>
      <Suspense fallback={fallback}>
        <LoadedAnimeModel
          url={url}
          animationName={animationName}
          velocity={velocity}
          tintColor={tintColor}
          tintWeight={tintWeight}
          rimColor={rimColor}
          rimStrength={rimStrength}
          specularStrength={specularStrength}
          outlineWidth={outlineWidth}
          outlineColor={outlineColor}
          fluffyCanopy={fluffyCanopy}
          receiveCharacterShadow={receiveCharacterShadow}
          onRightHandBone={onRightHandBone}
          scale={scale}
          targetHeight={targetHeight}
          rotation={rotation}
          position={position}
          emissiveColor={emissiveColor}
          emissiveIntensity={emissiveIntensity}
        />
      </Suspense>
    </ModelErrorBoundary>
  );
}

export async function preloadAvailableModels(onProgress) {
  onProgress?.(20);
  const available = await loadManifestOnce();
  onProgress?.(55);

  const list = Array.from(available);
  for (let i = 0; i < list.length; i++) {
    useGLTF.preload(list[i]);
    onProgress?.(55 + Math.round(((i + 1) / Math.max(1, list.length)) * 45));
  }

  if (list.length === 0) {
    onProgress?.(100);
  }
}
