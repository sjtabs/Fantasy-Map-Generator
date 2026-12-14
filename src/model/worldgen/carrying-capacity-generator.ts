/**
 * 4-mode biophysical carrying-capacity generator (`pack.carryingCapacity`).
 *
 * Consumes `pack.ecology` alongside post-`ice` physical fields (`pack.cells.{h, biome, area, g}`,
 * `grid.cells.temp`) and outputs pure biophysical population ceilings in **people per cell**
 * (`Float32Array` of length `pack.cells.i.length`, `0` on water cells where `h < 20`).
 * Never reads realized population (`pack.pop`), cultures, or tech assumptions.
 */

import { isWater } from "@/utils/height-utils";
import { minmax } from "@/utils/number-utils";

/** Per-cell biophysical carrying capacity ceilings in people per cell (`Float32Array`). */
export interface CarryingCapacityLayer {
  foraging: Float32Array;
  fishing: Float32Array;
  pastoral: Float32Array;
  agriculture: Float32Array;
  maxPotential: Float32Array;
}

// Maximum biophysical densities in people per map px^2 (at FMG default 3 km/px, 1 px^2 = 9 km^2).
// Chosen so mode ceilings follow foraging (~0.5/km^2) < pastoral (~2.8/km^2) <= fishing (~3.3/km^2) << agriculture (~50/km^2).
const MAX_FORAGING_DENSITY = 4.5;
const MAX_FISHING_DENSITY = 30;
const MAX_PASTORAL_DENSITY = 25;
const MAX_AGRICULTURE_DENSITY = 450;

// Biome foraging richness [0–1]; wetlands and temperate/seasonal woodlands support highest pre-agrarian densities.
const FORAGING_BIOME_FACTOR: readonly number[] = [
  0, // 0: Marine
  0.06, // 1: Hot desert
  0.15, // 2: Cold desert
  0.75, // 3: Savanna
  0.55, // 4: Grassland
  0.85, // 5: Tropical seasonal forest
  0.85, // 6: Temperate deciduous forest
  0.75, // 7: Tropical rainforest
  0.8, // 8: Temperate rainforest
  0.4, // 9: Taiga
  0.25, // 10: Tundra
  0, // 11: Glacier
  0.9 // 12: Wetland
];

const GLACIER_BIOME = 11;
const PERMAFROST_TEMP_C = -5;
const ALPINE_HEIGHT_CUTOFF = 85;
const ALPINE_SLOPE_CUTOFF = 85;

/** Smooth growing-season suitability `[0, 1]` on mean annual temperature (`°C`), `0` below permafrost (`-5°C`). */
function agricultureTemperatureFactor(tempC: number): number {
  if (tempC < PERMAFROST_TEMP_C) return 0;
  if (tempC < 14) return Math.max(0.05, ((tempC + 5) / 19) ** 1.35);
  if (tempC <= 25) return 1;
  return Math.max(0.45, 1 - (tempC - 25) * 0.035);
}

/** Wide thermal envelope `[0, 1]` for herd animals, tapering only in severe arctic cold. */
function pastoralTemperatureFactor(tempC: number, biome: number): number {
  if (biome === GLACIER_BIOME) return 0;
  if (tempC >= -2) return 1;
  return minmax((tempC + 18) / 16, 0, 1);
}

class CarryingCapacityGenerator {
  /**
   * Compute and attach `pack.carryingCapacity` from `pack.ecology` and physical cell attributes.
   * Throws if `pack.ecology` has not been generated yet.
   */
  generate(): CarryingCapacityLayer {
    const ecology = pack.ecology;
    if (!ecology) {
      throw new Error("CarryingCapacity.generate requires pack.ecology; run Ecology.generate() first");
    }

    const { cells } = pack;
    const { h, biome, area, g } = cells;
    const { temp } = grid.cells;
    const { slope, soil, freshwater, pasture, fisheries } = ecology;
    const n = cells.i.length;

    const foraging = new Float32Array(n);
    const fishing = new Float32Array(n);
    const pastoral = new Float32Array(n);
    const agriculture = new Float32Array(n);
    const maxPotential = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      if (isWater(i, pack)) continue;

      const cellArea = area[i];
      if (cellArea <= 0) continue;

      const cellBiome = biome[i];
      const cellTemp = temp[g[i]];
      const cellHeight = h[i];
      const cellSlope = slope[i];
      const cellSoil = soil[i];
      const cellFreshwater = freshwater[i];
      const cellPasture = pasture[i];
      const cellFisheries = fisheries[i];

      // 1. Foraging: insensitive to slope and deep soil; driven by biome biomass and freshwater.
      const biomeForage = FORAGING_BIOME_FACTOR[cellBiome] ?? 0.3;
      const forageWater = 0.55 + 0.45 * (cellFreshwater / 100);
      foraging[i] = MAX_FORAGING_DENSITY * biomeForage * forageWater * cellArea;

      // 2. Fishing: localized aquatic capacity independent of terrestrial slope or warmth.
      fishing[i] = MAX_FISHING_DENSITY * (cellFisheries / 100) * cellArea;

      // 3. Pastoral: open grazing suitability + modest water + wide thermal tolerance.
      const herdWater = 0.5 + 0.5 * (cellFreshwater / 100);
      const herdTemp = pastoralTemperatureFactor(cellTemp, cellBiome);
      pastoral[i] = MAX_PASTORAL_DENSITY * (cellPasture / 100) * herdWater * herdTemp * cellArea;

      // 4. Agriculture: highest ceiling with smooth marginal tail; only true biophysical impossibilities hit 0.
      const isBiophysicallyImpossible =
        cellBiome === GLACIER_BIOME ||
        cellTemp < PERMAFROST_TEMP_C ||
        cellFreshwater === 0 ||
        cellHeight >= ALPINE_HEIGHT_CUTOFF ||
        cellSlope >= ALPINE_SLOPE_CUTOFF;

      if (!isBiophysicallyImpossible) {
        const soilFactor = 0.08 + 0.92 * (cellSoil / 100);
        const waterFactor = (cellFreshwater / 100) ** 0.75;
        const tempFactor = agricultureTemperatureFactor(cellTemp);
        const flatness = (1 - cellSlope / 100) ** 1.6;
        agriculture[i] = MAX_AGRICULTURE_DENSITY * soilFactor * waterFactor * tempFactor * flatness * cellArea;
      }

      // 5. Combined potential: terrestrial modes compete for land; aquatic food stacks additively.
      maxPotential[i] = Math.max(foraging[i], pastoral[i], agriculture[i]) + fishing[i];
    }

    const carryingCapacity: CarryingCapacityLayer = {
      foraging,
      fishing,
      pastoral,
      agriculture,
      maxPotential
    };
    pack.carryingCapacity = carryingCapacity;
    return carryingCapacity;
  }
}

export const CarryingCapacity = new CarryingCapacityGenerator();
