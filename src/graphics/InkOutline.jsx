import * as THREE from 'three';

const outlineMaterialCache = new Map();

/**
 * Creates a BackSide inverted-hull outline material extruded along vertex normals.
 * Supports both static Meshes and skeletal SkinnedMeshes seamlessly.
 */
export function createInkOutlineMaterial({
  color = '#1b121e',
  width = 0.028,
} = {}) {
  const key = `${color}-${width.toFixed(4)}`;
  if (outlineMaterialCache.has(key)) {
    return outlineMaterialCache.get(key);
  }

  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(color),
    side: THREE.BackSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutlineWidth = { value: width };
    shader.vertexShader =
      `uniform float uOutlineWidth;\n` +
      shader.vertexShader.replace(
        '#include <skinning_vertex>',
        `#include <skinning_vertex>
        #ifdef USE_SKINNING
          vec3 outlineDir = normalize(objectNormal);
        #else
          vec3 outlineDir = normalize(normal);
        #endif
        transformed += outlineDir * uOutlineWidth;
        `,
      );
  };

  mat.customProgramCacheKey = () => `ink-outline-${color}-${width.toFixed(4)}`;
  outlineMaterialCache.set(key, mat);
  return mat;
}

/**
 * Attaches inverted-hull ink outline siblings to every Mesh / SkinnedMesh inside
 * a loaded GLTF scene clone without disturbing skeletal animation bindings.
 */
export function attachInkOutlines(rootObject, { color = '#1b121e', width = 0.026 } = {}) {
  const outlineMat = createInkOutlineMaterial({ color, width });
  const targets = [];

  rootObject.traverse((child) => {
    if (child.isMesh && !child.userData.__isInkOutline) {
      targets.push(child);
    }
  });

  for (const mesh of targets) {
    if (!mesh.parent || !mesh.geometry) continue;
    // Ensure normals exist for smooth inverted-hull extrusion
    if (!mesh.geometry.attributes.normal) {
      mesh.geometry.computeVertexNormals();
    }

    let outlineMesh;
    if (mesh.isSkinnedMesh && mesh.skeleton) {
      outlineMesh = new THREE.SkinnedMesh(mesh.geometry, outlineMat);
      outlineMesh.bind(mesh.skeleton, mesh.bindMatrix);
    } else {
      outlineMesh = new THREE.Mesh(mesh.geometry, outlineMat);
    }

    outlineMesh.position.copy(mesh.position);
    outlineMesh.rotation.copy(mesh.rotation);
    outlineMesh.scale.copy(mesh.scale);
    outlineMesh.castShadow = false;
    outlineMesh.receiveShadow = false;
    outlineMesh.frustumCulled = mesh.frustumCulled;
    outlineMesh.userData.__isInkOutline = true;

    mesh.parent.add(outlineMesh);
  }
}
