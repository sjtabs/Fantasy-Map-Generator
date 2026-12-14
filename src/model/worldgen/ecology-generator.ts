/**
 * Pre-human ecological substrate generator (`pack.ecology`).
 *
 * Consumes post-`ice` physical arrays (`pack.cells.{h, c, t, r, fl, conf, biome, harbor, f, g}`,
 * `pack.features`, `grid.cells.{temp, prec}`) and outputs five deterministic `Uint8Array`
 * layers scaled `0–100` (`0` on all water cells where `h < 20`).
 */

import { MIN_FLUX_TO_FORM_RIVER } from "@/model/physical/river-generator";
import { isWater, SEA_LEVEL } from "@/utils/height-utils";
import { lim } from "@/utils/number-utils";

/** Per-cell biophysical substrate indices on a `0–100` integer scale (`Uint8Array` of length `pack.cells.i.length`). */
export interface EcologyLayer {
  slope: Uint8Array;
  soil: Uint8Array;
  freshwater: Uint8Array;
  pasture: Uint8Array;
  fisheries: Uint8Array;
}

// Biome IDs match `BiomesGenerator` (`0` Marine .. `12` Wetland); baseline fertile soil quality [0–100].
const BASE_SOIL_BY_BIOME: readonly number[] = [
  0, // 0: Marine
  4, // 1: Hot desert
  8, // 2: Cold desert
  48, // 3: Savanna
  78, // 4: Grassland
  52, // 5: Tropical seasonal forest
  74, // 6: Temperate deciduous forest
  30, // 7: Tropical rainforest (leached)
  36, // 8: Temperate rainforest (leached)
  24, // 9: Taiga (leached podzol)
  8, // 10: Tundra
  0, // 11: Glacier
  62 // 12: Wetland (organic peat/alluvial)
];

// Baseline open-grazing suitability [0–100] by biome ID.
const BASE_PASTURE_BY_BIOME: readonly number[] = [
  0, // 0: Marine
  10, // 1: Hot desert
  48, // 2: Cold desert / steppe
  80, // 3: Savanna
  90, // 4: Grassland
  34, // 5: Tropical seasonal forest
  24, // 6: Temperate deciduous forest
  12, // 7: Tropical rainforest
  16, // 8: Temperate rainforest
  20, // 9: Taiga
  40, // 10: Tundra
  0, // 11: Glacier
  18 // 12: Wetland
];

const GLACIER_BIOME = 11;
const PERMAFROST_TEMP_C = -5;
const FLUX_HALF_SATURATION = 50; // heuristic midpoint near 1.67x MIN_FLUX_TO_FORM_RIVER so non-river runoff stays low
const NON_FISHABLE_LAKE_SUBTYPES = new Set(["dry", "frozen", "lava"]);

/** Smooth Hill saturation `[0, 1)` on river flux so sub-threshold runoff stays weak while true rivers score high. */
function fluxSignal(flux: number): number {
  if (flux <= 0) return 0;
  const f15 = flux ** 1.5;
  return f15 / (f15 + FLUX_HALF_SATURATION ** 1.5);
}

class EcologyGenerator {
  /**
   * Compute and attach `pack.ecology` from the post-`ice` physical graph.
   * Deterministic; writes `Uint8Array` fields of length `pack.cells.i.length` scaled `0–100`.
   */
  generate(): EcologyLayer {
    const { cells, features } = pack;
    const { h, c, t, r, fl, conf, biome, harbor, f, g } = cells;
    const { temp, prec } = grid.cells;
    const n = cells.i.length;

    const slope = new Uint8Array(n);
    const soil = new Uint8Array(n);
    const freshwater = new Uint8Array(n);
    const pasture = new Uint8Array(n);
    const fisheries = new Uint8Array(n);

    for (let i = 0; i < n; i++) {
      if (isWater(i, pack)) continue;

      const height = h[i];
      const neighbors = c[i];
      const gridCell = g[i];
      const cellTemp = temp[gridCell];
      const cellPrec = prec[gridCell];
      const cellBiome = biome[i];
      const cellFlux = fl[i];
      const cellConf = conf[i];

      // --- 1. Local relief / slope [0–100] ---
      // Clamp water neighbors to SEA_LEVEL so deep bathymetry does not create artificial cliffs on flat coasts.
      let maxDelta = 0;
      let sumDelta = 0;
      for (let k = 0; k < neighbors.length; k++) {
        const nb = neighbors[k];
        const nh = Math.max(h[nb], SEA_LEVEL);
        const delta = Math.abs(height - nh);
        if (delta > maxDelta) maxDelta = delta;
        sumDelta += delta;
      }
      const meanDelta = neighbors.length > 0 ? sumDelta / neighbors.length : 0;
      const relief = 0.7 * maxDelta + 0.3 * meanDelta;
      const cellSlope = Math.round(lim(relief * 2.8));
      slope[i] = cellSlope;
      const slopeNorm = cellSlope / 100;

      // --- 2. Adjacent water-body classification ---
      let bordersOcean = false;
      let bordersFreshwaterLake = false;
      let bordersFishableLake = false;
      let hasExplicitWaterFeature = false;

      for (let k = 0; k < neighbors.length; k++) {
        const nb = neighbors[k];
        if (h[nb] >= SEA_LEVEL) continue;
        const feature = features?.[f[nb]];
        if (!feature) continue;
        hasExplicitWaterFeature = true;
        if (feature.type === "ocean") {
          bordersOcean = true;
        } else if (feature.type === "lake") {
          if (feature.subtype === "freshwater") {
            bordersFreshwaterLake = true;
            bordersFishableLake = true;
          } else if (!NON_FISHABLE_LAKE_SUBTYPES.has(feature.subtype)) {
            bordersFishableLake = true;
          }
        }
      }

      const riverFactor = fluxSignal(cellFlux);

      // --- 3. Freshwater availability [0–100] ---
      const precScore = cellPrec > 0 ? 65 * (cellPrec / (cellPrec + 28)) : 0;
      const riverWaterBonus = 45 * riverFactor;
      const lakeWaterBonus = bordersFreshwaterLake ? 25 : 0;
      const cellFreshwater = Math.round(lim(precScore + riverWaterBonus + lakeWaterBonus));
      freshwater[i] = cellFreshwater;

      // --- 4. Soil fertility [0–100] ---
      if (cellBiome === GLACIER_BIOME) {
        soil[i] = 0;
      } else {
        const baseSoil = BASE_SOIL_BY_BIOME[cellBiome] ?? 20;
        const alluvialBonus = 36 * riverFactor * (1 - slopeNorm) ** 2;
        const erosionPenalty = 55 * slopeNorm ** 1.4;
        soil[i] = Math.round(lim(baseSoil + alluvialBonus - erosionPenalty));
      }

      // --- 5. Open grazing suitability [0–100] ---
      if (cellBiome === GLACIER_BIOME) {
        pasture[i] = 0;
      } else {
        const basePasture = BASE_PASTURE_BY_BIOME[cellBiome] ?? 20;
        // Grazing tolerates moderate hills much better than tillage crops; penalty steepens only above slope 35.
        const pastureSlopePenalty = slopeNorm <= 0.35 ? slopeNorm * 10 : 3.5 + ((slopeNorm - 0.35) / 0.65) ** 1.6 * 45;
        const moistureBonus = 0.15 * cellFreshwater;
        pasture[i] = Math.round(lim(basePasture + moistureBonus - pastureSlopePenalty));
      }

      // --- 6. Fisheries potential [0–100] ---
      let rawFisheries = 0;
      const isCoastal = t[i] === 1;
      if (isCoastal) {
        const harborCount = harbor[i];
        const coastalBase = harborCount > 0 ? 28 + Math.min(harborCount, 4) * 7 : 20;

        if (bordersOcean || !hasExplicitWaterFeature) {
          rawFisheries += coastalBase;
        }
        if (bordersFishableLake) {
          rawFisheries += bordersFreshwaterLake ? (bordersOcean ? 22 : coastalBase + 10) : coastalBase * 0.6;
        }

        // Estuary / river-mouth richness from coastal flux and confluences.
        const mouthFlux = cellFlux + cellConf;
        if (mouthFlux > 0 && (r[i] > 0 || cellFlux >= MIN_FLUX_TO_FORM_RIVER || cellConf > 0)) {
          rawFisheries += 22 * (mouthFlux / (mouthFlux + 60));
        }
      }

      // Inland (and coastal) river fisheries scale smoothly with river flux.
      rawFisheries += 24 * riverFactor;

      if (rawFisheries > 0) {
        // Frozen coasts suffer a strong productivity penalty but remain nonzero so cold coasts can support fishing.
        const thermalFactor =
          cellBiome === GLACIER_BIOME || cellTemp < PERMAFROST_TEMP_C ? 0.35 : cellTemp < 0 ? 0.7 : 1;
        fisheries[i] = Math.round(lim(rawFisheries * thermalFactor));
      }
    }

    const ecology: EcologyLayer = { slope, soil, freshwater, pasture, fisheries };
    pack.ecology = ecology;
    return ecology;
  }
}

export const Ecology = new EcologyGenerator();
