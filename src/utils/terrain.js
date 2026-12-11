import * as THREE from 'three';

export const WATER_LEVEL = -0.22;
export const LAGOON_CENTER = [-22, 20];
export const LAGOON_RADIUS = 6.8;
export const SANCTUARY_RADIUS = 52;

const WORLD_SEED = 4219;

export function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function hash2D(ix, iz, seed = WORLD_SEED) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

export function chunkHash(cx, cz, salt = 0) {
  let h = Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663) ^ Math.imul(WORLD_SEED + salt, 83492791);
  return (h ^ (h >>> 16)) >>> 0;
}

export function createSeededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fade(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function gradDot(ix, iz, dx, dz, seed) {
  const angle = hash2D(ix, iz, seed) * Math.PI * 2;
  return Math.cos(angle) * dx + Math.sin(angle) * dz;
}

export function noise2D(x, z, seed = WORLD_SEED) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fade(fx);
  const v = fade(fz);

  const n00 = gradDot(ix, iz, fx, fz, seed);
  const n10 = gradDot(ix + 1, iz, fx - 1, fz, seed);
  const n01 = gradDot(ix, iz + 1, fx, fz - 1, seed);
  const n11 = gradDot(ix + 1, iz + 1, fx - 1, fz - 1, seed);

  return lerp(lerp(n00, n10, u), lerp(n01, n11, u), v) * 1.414;
}

export function fbm2D(x, z, seed = WORLD_SEED, octaves = 3) {
  let val = 0;
  let amp = 1;
  let freq = 1;
  let max = 0;
  for (let i = 0; i < octaves; i++) {
    val += noise2D(x * freq, z * freq, seed + i * 101) * amp;
    max += amp;
    amp *= 0.48;
    freq *= 2.02;
  }
  return max > 0 ? val / max : 0;
}

/**
 * Returns [0..1] weight indicating whether (x, z) lies on a painted diorama dirt path.
 */
export function getDirtPathWeight(x, z) {
  const distCenter = Math.hypot(x, z);
  if (distCenter < 13.5) return 0;

  // Sanctuary trails
  if (distCenter < 56) {
    const northDist = z < -11 && z > -46 ? Math.abs(x) : 99;
    const northW = 1 - smoothstep(1.8, 3.3, northDist);

    const eastCurveZ = Math.sin(x * 0.11) * 3.5;
    const eastDist = x > 11 && x < 48 ? Math.abs(z - eastCurveZ) : 99;
    const eastW = 1 - smoothstep(1.3, 2.6, eastDist);

    const southCurveX = Math.sin(z * 0.12) * 2.5;
    const southDist = z > 11 && z < 48 ? Math.abs(x - southCurveX) : 99;
    const southW = 1 - smoothstep(1.4, 2.7, southDist);

    const westTargetZ = (Math.max(-22, Math.min(-11, x)) + 11) * -0.95;
    const westDist = x < -11 && x > -20 ? Math.abs(z - westTargetZ) : 99;
    const westW = 1 - smoothstep(1.2, 2.4, westDist);

    const sancPath = Math.max(northW, eastW, southW, westW);
    if (sancPath > 0.05) return sancPath;
  }

  // Infinite meandering frontier trails across the endless world
  const trailVal = Math.abs(fbm2D(x * 0.014 + 7.2, z * 0.014 - 3.9, WORLD_SEED + 331, 2));
  const distBoss = Math.hypot(x, z + 76);
  if (distBoss < 24) return 0;
  return (1 - smoothstep(0.012, 0.036, trailVal)) * smoothstep(42, 62, distCenter);
}

/**
 * Returns [0..1] weight for stone plaza & cardinal walkways around Tree of Life.
 */
export function getStonePlazaWeight(x, z) {
  const r = Math.hypot(x, z);
  if (r < 6.4) return 1 - smoothstep(5.6, 6.4, r);
  if (r >= 5.5 && r <= 14.2) {
    const onNS = Math.abs(x) < 2.25;
    const onEW = Math.abs(z) < 2.25;
    const onOuterRing = r > 11.4 && r < 14.2 ? 1 - smoothstep(13.2, 14.2, r) : 0;
    if (onNS || onEW) return 1;
    return onOuterRing;
  }
  return 0;
}

/**
 * Deterministic infinite terrain heightfield:
 * - Preserves Origin Sanctuary (Tree of Life, Sacred Reflecting Pool, Lagoon, Scorched Square bridge)
 * - Blends seamlessly outward into infinite rolling anime hills, sunlit ridges & turquoise lagoons.
 */
export function getIslandHeight(x, z) {
  const distFromCenter = Math.hypot(x, z);

  // Preserve Scorched Square boss platform & northern bridge cleanly
  const distBoss = Math.hypot(x, z + 76);
  if (distBoss < 23.5 || (z <= -43 && z >= -62 && Math.abs(x) < 9.5)) {
    return 0;
  }

  // Central Tree of Life sanctuary + Sacred Reflecting Pool moat
  if (distFromCenter < 14.2) {
    const onWalkway = Math.abs(x) < 2.25 || Math.abs(z) < 2.25;
    if (distFromCenter < 6.1 || onWalkway) {
      return 0.06;
    }
    if (distFromCenter < 11.6) {
      const innerEdge = smoothstep(6.1, 7.2, distFromCenter);
      const outerEdge = 1 - smoothstep(10.5, 11.6, distFromCenter);
      return -1.18 * innerEdge * outerEdge;
    }
    return 0.02;
  }

  // Carved Lagoon Pond at [-22, 20]
  const distLagoon = Math.hypot(x - LAGOON_CENTER[0], z - LAGOON_CENTER[1]);
  if (distLagoon < LAGOON_RADIUS + 1.4) {
    const basin = 1 - smoothstep(LAGOON_RADIUS - 2.2, LAGOON_RADIUS + 1.2, distLagoon);
    return -1.25 * basin;
  }

  // Sanctuary rolling hills (inner 0..52m)
  const pathFlatten = Math.max(getDirtPathWeight(x, z), getStonePlazaWeight(x, z));
  const innerHill =
    (Math.sin(x * 0.085) * Math.cos(z * 0.085) * 1.85 + Math.sin((x + z) * 0.055) * 0.95) *
    smoothstep(14, 24, distFromCenter);

  // Infinite procedural rolling anime terrain beyond 44m
  const infMix = smoothstep(42, 68, distFromCenter);
  const bossFlatten = smoothstep(23.5, 34, distBoss);
  const bridgeFlatten = z <= -40 && z >= -66 ? smoothstep(9, 18, Math.abs(x)) : 1;

  const broadHills = fbm2D(x * 0.0085, z * 0.0085, WORLD_SEED, 3) * 9.5;
  const mediumRolls = fbm2D(x * 0.024 + 19.3, z * 0.024 - 11.7, WORLD_SEED + 73, 2) * 2.4;
  const microWave = noise2D(x * 0.065, z * 0.065, WORLD_SEED + 151) * 0.45;

  // Occasional infinite natural turquoise lagoon basins in low valleys
  const lakeNoise = fbm2D(x * 0.013 - 42.1, z * 0.013 + 28.4, WORLD_SEED + 509, 2);
  let lakeCarve = 0;
  if (lakeNoise < -0.26) {
    lakeCarve = -smoothstep(-0.26, -0.45, lakeNoise) * 2.4;
  }

  const infiniteHeight = (broadHills + mediumRolls + microWave + lakeCarve) * bossFlatten * bridgeFlatten;

  const blended = lerp(innerHill, infiniteHeight, infMix) * (1 - pathFlatten * 0.78);
  return Math.max(-1.45, blended);
}

const COL_EMERALD = new THREE.Color('#2bbd5e');
const COL_SUNLIT = new THREE.Color('#86eb56');
const COL_MEADOW_WARM = new THREE.Color('#4cd467');
const COL_HIGH_CREST = new THREE.Color('#a3ef65');
const COL_DIRT_PATH = new THREE.Color('#d79e63');
const COL_STONE_PLAZA = new THREE.Color('#ded9ca');
const COL_SAND_BED = new THREE.Color('#e3cc98');

/**
 * Computes exact painted-diorama terrain color at any infinite world (x, z)
 * so instanced grass roots blend seamlessly into the ground underneath.
 */
export function sampleTerrainColor(x, z, y = getIslandHeight(x, z), target = new THREE.Color()) {
  const stoneW = getStonePlazaWeight(x, z);
  const dirtW = getDirtPathWeight(x, z);

  if (y < WATER_LEVEL + 0.16) {
    const sandBlend = smoothstep(WATER_LEVEL + 0.16, WATER_LEVEL - 0.35, y);
    target.copy(COL_EMERALD).lerp(COL_SAND_BED, sandBlend);
    if (stoneW > 0.1) target.lerp(COL_STONE_PLAZA, stoneW);
    return target;
  }

  const sunPatch = Math.sin(x * 0.09 + 0.5) * Math.cos(z * 0.09 - 0.3) * 0.5 + 0.5;
  target.copy(COL_EMERALD).lerp(COL_MEADOW_WARM, sunPatch);

  if (y > 0.55) {
    target.lerp(COL_SUNLIT, smoothstep(0.55, 3.2, y) * 0.72);
  }
  if (y > 3.5) {
    target.lerp(COL_HIGH_CREST, smoothstep(3.5, 7.5, y) * 0.55);
  }

  if (dirtW > 0.01) {
    target.lerp(COL_DIRT_PATH, dirtW * 0.9);
  }

  if (stoneW > 0.01) {
    target.lerp(COL_STONE_PLAZA, stoneW * 0.96);
  }

  return target;
}
