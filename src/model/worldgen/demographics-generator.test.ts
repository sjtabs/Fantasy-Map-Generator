import { afterEach, describe, expect, test, vi } from "vitest";
import {
  Demographics,
  getMaxHearths,
  getMaxSimulationTicks,
  getSimulationTicks,
  SubsistenceMode,
  setMaxHearths,
  setMaxSimulationTicks,
  setSimulationTicks
} from "./demographics-generator";

interface DemoCellSpec {
  h: number;
  c: number[];
  p?: [number, number];
  area?: number;
  slope?: number;
  foraging?: number;
  fishing?: number;
  pastoral?: number;
  agriculture?: number;
}

function stubDemographicsWorld(cellSpecs: DemoCellSpec[], seed = "test-seed"): void {
  const n = cellSpecs.length;
  const h = new Uint8Array(n);
  const c: number[][] = [];
  const p: [number, number][] = [];
  const area = new Uint16Array(n);
  const slope = new Uint8Array(n);
  const soil = new Uint8Array(n);
  const freshwater = new Uint8Array(n);
  const pasture = new Uint8Array(n);
  const fisheries = new Uint8Array(n);
  const foraging = new Float32Array(n);
  const fishing = new Float32Array(n);
  const pastoral = new Float32Array(n);
  const agriculture = new Float32Array(n);
  const maxPotential = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const spec = cellSpecs[i];
    h[i] = spec.h;
    c.push(spec.c);
    p.push(spec.p ?? [i * 100, 0]);
    area[i] = spec.area ?? 100;
    slope[i] = spec.slope ?? 0;
    foraging[i] = spec.foraging ?? 0;
    fishing[i] = spec.fishing ?? 0;
    pastoral[i] = spec.pastoral ?? 0;
    agriculture[i] = spec.agriculture ?? 0;
    maxPotential[i] = Math.max(foraging[i], pastoral[i], agriculture[i]) + fishing[i];
  }

  vi.stubGlobal("options", { map: { seed } });
  vi.stubGlobal("pack", {
    cells: {
      i: Array.from({ length: n }, (_, idx) => idx),
      h,
      c,
      p,
      area
    },
    ecology: { slope, soil, freshwater, pasture, fisheries },
    carryingCapacity: { foraging, fishing, pastoral, agriculture, maxPotential }
  });
}

afterEach(() => {
  setMaxSimulationTicks(400);
  setMaxHearths(5);
  setSimulationTicks(60);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("demographics-generator", () => {
  test("getSimulationTicks and setSimulationTicks clamp integers to 0..400 with default 60", () => {
    expect(getSimulationTicks()).toBe(60);

    setSimulationTicks(-25);
    expect(getSimulationTicks()).toBe(0);

    setSimulationTicks(999);
    expect(getSimulationTicks()).toBe(400);

    setSimulationTicks(42.6);
    expect(getSimulationTicks()).toBe(43);
  });

  test("setMaxSimulationTicks clamps to 50..5000 and clamps simulationTicks downward when lowered", () => {
    expect(getMaxSimulationTicks()).toBe(400);

    setMaxSimulationTicks(10);
    expect(getMaxSimulationTicks()).toBe(50);

    setMaxSimulationTicks(9999);
    expect(getMaxSimulationTicks()).toBe(5000);

    setSimulationTicks(1200);
    expect(getSimulationTicks()).toBe(1200);

    setMaxSimulationTicks(150.4);
    expect(getMaxSimulationTicks()).toBe(150);
    expect(getSimulationTicks()).toBe(150);
  });

  test("setMaxHearths(0) produces 0 hearths and zero agricultural cells even at ticks = 60", () => {
    stubDemographicsWorld([
      { h: 25, c: [1], p: [0, 0], foraging: 120, agriculture: 10000 },
      { h: 25, c: [0], p: [100, 0], foraging: 100, agriculture: 8000 }
    ]);

    setMaxHearths(0);
    expect(getMaxHearths()).toBe(0);

    const demo = Demographics.generate(60);
    expect(demo.hearths).toHaveLength(0);
    expect(Array.from(demo.mode).filter(m => m === SubsistenceMode.Agriculture)).toHaveLength(0);
    expect(demo.mode[0]).toBe(SubsistenceMode.Foraging);
    expect(demo.mode[1]).toBe(SubsistenceMode.Foraging);
  });

  test("raising setMaxHearths allows >5 spatially separated hearths with bounded early startTicks", () => {
    const cols = 6;
    const rows = 4;
    const gridCells: DemoCellSpec[] = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const idx = y * cols + x;
        const neighbors: number[] = [];
        if (x > 0) neighbors.push(idx - 1);
        if (x < cols - 1) neighbors.push(idx + 1);
        if (y > 0) neighbors.push(idx - cols);
        if (y < rows - 1) neighbors.push(idx + cols);
        gridCells.push({
          h: 25,
          c: neighbors,
          p: [x * 100, y * 100],
          foraging: 120,
          agriculture: 10000 - idx * 50
        });
      }
    }

    setMaxHearths(12);
    expect(getMaxHearths()).toBe(12);

    stubDemographicsWorld(gridCells, "multi-hearth-seed");
    const demo = Demographics.generate(60);

    expect(demo.hearths.length).toBeGreaterThan(5);
    expect(demo.hearths.length).toBeLessThanOrEqual(12);
    expect(demo.hearths[0].startTick).toBe(1);
    for (const hearth of demo.hearths) {
      expect(hearth.startTick).toBeGreaterThanOrEqual(1);
      expect(hearth.startTick).toBeLessThanOrEqual(46);
    }
  });

  test("ticks = 0 yields only Uninhabited, Foraging, or Fishing on land and 0 on water", () => {
    stubDemographicsWorld([
      { h: 5, c: [1], foraging: 200, fishing: 500, agriculture: 5000 }, // water
      { h: 25, c: [0, 2], foraging: 0, fishing: 0, agriculture: 0 }, // barren land
      { h: 25, c: [1, 3], foraging: 300, fishing: 50, agriculture: 6000 }, // foraging-dominant land
      { h: 25, c: [2], foraging: 100, fishing: 400, agriculture: 2000 } // fishing-dominant land
    ]);

    const demo = Demographics.generate(0);

    expect(demo.ticks).toBe(0);
    expect(demo.hearths).toHaveLength(0);

    // Water cell remains zeroed.
    expect(demo.mode[0]).toBe(SubsistenceMode.Uninhabited);
    expect(demo.population[0]).toBe(0);
    expect(demo.hearthId[0]).toBe(0);
    expect(demo.adoptionTick[0]).toBe(-1);

    // Barren land cell is Uninhabited.
    expect(demo.mode[1]).toBe(SubsistenceMode.Uninhabited);
    expect(demo.population[1]).toBe(0);

    // Foraging & Fishing baselines at 0.85 * (foraging + fishing).
    expect(demo.mode[2]).toBe(SubsistenceMode.Foraging);
    expect(demo.population[2]).toBeCloseTo((300 + 50) * 0.85, 2);
    expect(demo.mode[3]).toBe(SubsistenceMode.Fishing);
    expect(demo.population[3]).toBeCloseTo((100 + 400) * 0.85, 2);

    for (let i = 0; i < demo.mode.length; i++) {
      expect(demo.mode[i]).not.toBe(SubsistenceMode.Pastoral);
      expect(demo.mode[i]).not.toBe(SubsistenceMode.Agriculture);
      expect(demo.adoptionTick[i]).toBe(-1);
    }
  });

  test("agricultural hearths spark and expand monotonically and deterministically across tick counts", () => {
    // Chain of 8 farmable cells with a strong prime cradle at cell 0.
    const chain: DemoCellSpec[] = Array.from({ length: 8 }, (_, idx) => ({
      h: 25,
      c: [idx - 1, idx + 1].filter(nb => nb >= 0 && nb < 8),
      p: [idx * 120, 0],
      foraging: 120,
      agriculture: idx === 0 ? 12000 : 8000 - idx * 400
    }));

    stubDemographicsWorld(chain, "deterministic-seed");
    const early = Demographics.generate(10);
    const earlyAgriCount = Array.from(early.mode).filter(m => m === SubsistenceMode.Agriculture).length;
    const earlyPop = Array.from(early.population).reduce((sum, val) => sum + val, 0);

    stubDemographicsWorld(chain, "deterministic-seed");
    const lateA = Demographics.generate(120);
    const lateAgriCount = Array.from(lateA.mode).filter(m => m === SubsistenceMode.Agriculture).length;
    const latePop = Array.from(lateA.population).reduce((sum, val) => sum + val, 0);

    stubDemographicsWorld(chain, "deterministic-seed");
    const lateB = Demographics.generate(120);

    expect(earlyAgriCount).toBeGreaterThanOrEqual(1);
    expect(lateAgriCount).toBeGreaterThan(earlyAgriCount);
    expect(latePop).toBeGreaterThan(earlyPop);

    expect(Array.from(lateA.mode)).toEqual(Array.from(lateB.mode));
    expect(Array.from(lateA.population)).toEqual(Array.from(lateB.population));
    expect(Array.from(lateA.hearthId)).toEqual(Array.from(lateB.hearthId));
    expect(Array.from(lateA.adoptionTick)).toEqual(Array.from(lateB.adoptionTick));
    expect(lateA.hearths).toEqual(lateB.hearths);
  });

  test("converts neighboring subpar farmland while leaving unfarmable (agriculture === 0) cells non-agricultural", () => {
    stubDemographicsWorld([
      // 0: prime agricultural hearth
      { h: 25, c: [1, 2], p: [0, 0], foraging: 150, agriculture: 10000, slope: 0 },
      // 1: subpar farmland (agriculture < foraging, but >= 0.5 * foraging) with moderate slope
      { h: 30, c: [0], p: [100, 0], foraging: 200, agriculture: 120, slope: 25 },
      // 2: unfarmable glacier/desert cell (agriculture === 0)
      { h: 45, c: [0], p: [200, 0], foraging: 80, agriculture: 0, pastoral: 0, slope: 10 }
    ]);

    const demo = Demographics.generate(120);

    expect(demo.mode[0]).toBe(SubsistenceMode.Agriculture);
    expect(demo.mode[1]).toBe(SubsistenceMode.Agriculture);
    expect(demo.hearthId[1]).toBe(demo.hearthId[0]);
    expect(demo.adoptionTick[1]).toBeGreaterThan(1);

    expect(demo.mode[2]).toBe(SubsistenceMode.Foraging);
    expect(demo.hearthId[2]).toBe(0);
    expect(demo.adoptionTick[2]).toBe(-1);
  });

  test("steppe cell bordering agricultural frontier with pastoral > agriculture and pastoral > foraging converts to Pastoral", () => {
    stubDemographicsWorld([
      // 0: prime agricultural hearth
      { h: 25, c: [1], p: [0, 0], foraging: 120, pastoral: 200, agriculture: 9000 },
      // 1: open steppe frontier (pastoral dominates both agriculture and foraging)
      { h: 28, c: [0, 2], p: [100, 0], foraging: 80, pastoral: 1200, agriculture: 100 },
      // 2: second steppe cell reachable only through cell 1
      { h: 30, c: [1], p: [200, 0], foraging: 60, pastoral: 1000, agriculture: 0 }
    ]);

    const demo = Demographics.generate(120);

    expect(demo.mode[0]).toBe(SubsistenceMode.Agriculture);
    expect(demo.mode[1]).toBe(SubsistenceMode.Pastoral);
    expect(demo.mode[2]).toBe(SubsistenceMode.Pastoral);
    expect(demo.adoptionTick[1]).toBeGreaterThan(0);
    expect(demo.adoptionTick[2]).toBeGreaterThan(demo.adoptionTick[1]);
    expect(demo.hearthId[1]).toBe(0);
  });

  test("throws clear errors when pack.ecology or pack.carryingCapacity is missing", () => {
    vi.stubGlobal("pack", {
      cells: { i: [0], h: new Uint8Array([25]), c: [[]], area: new Uint16Array([100]) }
    });
    expect(() => Demographics.generate()).toThrow("pack.ecology");

    vi.stubGlobal("pack", {
      cells: { i: [0], h: new Uint8Array([25]), c: [[]], area: new Uint16Array([100]) },
      ecology: {
        slope: new Uint8Array([0]),
        soil: new Uint8Array([50]),
        freshwater: new Uint8Array([50]),
        pasture: new Uint8Array([50]),
        fisheries: new Uint8Array([0])
      }
    });
    expect(() => Demographics.generate()).toThrow("pack.carryingCapacity");
  });
});
