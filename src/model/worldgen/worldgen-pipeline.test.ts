import { afterEach, expect, test, vi } from "vitest";
import { CarryingCapacity } from "./carrying-capacity-generator";
import { WorldgenPipeline } from "./worldgen-pipeline";

interface CellSpec {
  h: number;
  c: number[];
  t?: number;
  r?: number;
  fl?: number;
  conf?: number;
  biome?: number;
  harbor?: number;
  f?: number;
  area?: number;
  temp: number;
  prec: number;
}

interface FeatureSpec {
  i: number;
  type: "ocean" | "lake" | "island";
  subtype: string;
}

function stubWorld(cellSpecs: CellSpec[], features: FeatureSpec[] = []): void {
  const n = cellSpecs.length;
  const h = new Uint8Array(n);
  const c: number[][] = [];
  const t = new Int8Array(n);
  const r = new Uint16Array(n);
  const fl = new Uint16Array(n);
  const conf = new Uint16Array(n);
  const biome = new Uint8Array(n);
  const harbor = new Uint8Array(n);
  const f = new Uint16Array(n);
  const area = new Uint16Array(n);
  const g = new Array<number>(n);
  const temp = new Int8Array(n);
  const prec = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    const spec = cellSpecs[i];
    h[i] = spec.h;
    c.push(spec.c);
    t[i] = spec.t ?? (spec.h < 20 ? -1 : 2);
    r[i] = spec.r ?? 0;
    fl[i] = spec.fl ?? 0;
    conf[i] = spec.conf ?? 0;
    biome[i] = spec.biome ?? (spec.h < 20 ? 0 : 4);
    harbor[i] = spec.harbor ?? 0;
    f[i] = spec.f ?? (spec.h < 20 ? 1 : 2);
    area[i] = spec.area ?? 100;
    g[i] = i;
    temp[i] = spec.temp;
    prec[i] = spec.prec;
  }

  const featureList = [undefined, ...features];
  vi.stubGlobal("grid", { cells: { temp, prec } });
  vi.stubGlobal("pack", {
    cells: {
      i: Array.from({ length: n }, (_, idx) => idx),
      h,
      c,
      t,
      r,
      fl,
      conf,
      biome,
      harbor,
      f,
      area,
      g
    },
    features: featureList
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("water cells (h < 20) produce 0 across all ecology and carryingCapacity arrays", async () => {
  stubWorld(
    [
      { h: 5, c: [1], t: -1, biome: 0, f: 1, temp: 15, prec: 40 },
      { h: 19, c: [0, 2], t: -1, biome: 0, f: 1, temp: 15, prec: 40 },
      { h: 25, c: [1], t: 1, biome: 4, harbor: 1, f: 2, temp: 15, prec: 40 }
    ],
    [
      { i: 1, type: "ocean", subtype: "ocean" },
      { i: 2, type: "island", subtype: "continent" }
    ]
  );

  await WorldgenPipeline.run();

  const ecology = pack.ecology!;
  const cc = pack.carryingCapacity!;

  for (const waterIdx of [0, 1]) {
    expect(ecology.slope[waterIdx]).toBe(0);
    expect(ecology.soil[waterIdx]).toBe(0);
    expect(ecology.freshwater[waterIdx]).toBe(0);
    expect(ecology.pasture[waterIdx]).toBe(0);
    expect(ecology.fisheries[waterIdx]).toBe(0);

    expect(cc.foraging[waterIdx]).toBe(0);
    expect(cc.fishing[waterIdx]).toBe(0);
    expect(cc.pastoral[waterIdx]).toBe(0);
    expect(cc.agriculture[waterIdx]).toBe(0);
    expect(cc.maxPotential[waterIdx]).toBe(0);
  }
});

test("alluvial river cell in dry terrain gets significantly higher soil, freshwater, and agriculture than dry non-river cell", async () => {
  stubWorld([
    // 0: dry hot-desert non-river cell (prec=2, fl=0)
    { h: 25, c: [1], biome: 1, temp: 24, prec: 2, fl: 0, r: 0 },
    // 1: identical dry hot-desert cell with an alluvial river (prec=2, fl=150, r=1)
    { h: 25, c: [0], biome: 1, temp: 24, prec: 2, fl: 150, r: 1 }
  ]);

  await WorldgenPipeline.run();

  const { soil, freshwater } = pack.ecology!;
  const { agriculture } = pack.carryingCapacity!;

  expect(soil[1]).toBeGreaterThan(soil[0] + 15);
  expect(freshwater[1]).toBeGreaterThan(freshwater[0] + 25);
  expect(agriculture[1]).toBeGreaterThan(agriculture[0] * 5);
});

test("moderate hilly terrain has higher slope and lower agriculture than flat grassland while preserving marginal tail, whereas impossibilities drop to 0", async () => {
  stubWorld([
    // 0: flat grassland
    { h: 25, c: [1], biome: 4, temp: 16, prec: 35 },
    // 1: neighboring cell at same height for flat reference
    { h: 25, c: [0], biome: 4, temp: 16, prec: 35 },
    // 2: moderate hilly terrain (neighbors at 25 -> delta 12)
    { h: 37, c: [0, 1], biome: 4, temp: 14, prec: 35 },
    // 3: glacier (biome 11)
    { h: 45, c: [2], biome: 11, temp: -10, prec: 20 },
    // 4: extreme alpine peak (h >= 85)
    { h: 90, c: [2], biome: 10, temp: 2, prec: 25 },
    // 5: unwatered hyper-arid desert (prec = 0, fl = 0)
    { h: 25, c: [0], biome: 1, temp: 28, prec: 0, fl: 0 }
  ]);

  await WorldgenPipeline.run();

  const { slope } = pack.ecology!;
  const { agriculture } = pack.carryingCapacity!;

  expect(slope[2]).toBeGreaterThan(slope[0]);
  expect(agriculture[2]).toBeLessThan(agriculture[0]);
  expect(agriculture[2]).toBeGreaterThan(0);

  expect(agriculture[3]).toBe(0);
  expect(agriculture[4]).toBe(0);
  expect(agriculture[5]).toBe(0);
});

test("cold, rugged coastal cell with harbor > 0 yields fishing > 0 even when agriculture === 0", async () => {
  stubWorld(
    [
      // 0: cold ocean water cell
      { h: 10, c: [1], t: -1, biome: 0, f: 1, temp: -8, prec: 20 },
      // 1: cold permafrost rugged coastal cell bordering ocean (harbor=1, temp=-8 -> agriculture=0)
      { h: 55, c: [0, 2], t: 1, biome: 10, harbor: 1, f: 2, temp: -8, prec: 20 },
      // 2: rugged inland mountain neighbor
      { h: 75, c: [1], t: 2, biome: 10, f: 2, temp: -10, prec: 20 }
    ],
    [
      { i: 1, type: "ocean", subtype: "ocean" },
      { i: 2, type: "island", subtype: "continent" }
    ]
  );

  await WorldgenPipeline.run();

  const { fisheries } = pack.ecology!;
  const { agriculture, fishing, maxPotential } = pack.carryingCapacity!;

  expect(agriculture[1]).toBe(0);
  expect(fisheries[1]).toBeGreaterThan(0);
  expect(fishing[1]).toBeGreaterThan(0);
  expect(maxPotential[1]).toBeGreaterThanOrEqual(fishing[1]);
});

test("maxPotential[i] equals Math.max(foraging[i], pastoral[i], agriculture[i]) + fishing[i]", async () => {
  stubWorld(
    [
      { h: 5, c: [1], t: -1, biome: 0, f: 1, temp: 15, prec: 30 },
      { h: 24, c: [0, 2], t: 1, biome: 6, harbor: 2, f: 2, fl: 80, r: 1, temp: 15, prec: 40, area: 120 },
      { h: 30, c: [1, 3], t: 2, biome: 4, f: 2, fl: 10, temp: 12, prec: 20, area: 95 },
      { h: 40, c: [2], t: 2, biome: 10, f: 2, temp: -8, prec: 15, area: 110 }
    ],
    [
      { i: 1, type: "ocean", subtype: "ocean" },
      { i: 2, type: "island", subtype: "continent" }
    ]
  );

  await WorldgenPipeline.run();

  const { foraging, fishing, pastoral, agriculture, maxPotential } = pack.carryingCapacity!;
  for (let i = 0; i < pack.cells.i.length; i++) {
    const expected = Math.fround(Math.max(foraging[i], pastoral[i], agriculture[i]) + fishing[i]);
    expect(maxPotential[i]).toBe(expected);
  }
});

test("WorldgenPipeline.run with stopAt: 'ecology' populates pack.ecology without creating pack.carryingCapacity", async () => {
  stubWorld([{ h: 25, c: [], biome: 4, temp: 15, prec: 30 }]);

  await WorldgenPipeline.run(undefined, { stopAt: "ecology" });

  expect(pack.ecology).toBeDefined();
  expect(pack.ecology!.soil).toBeInstanceOf(Uint8Array);
  expect(pack.carryingCapacity).toBeUndefined();
});

test("CarryingCapacity.generate throws a clear error when pack.ecology is missing", () => {
  stubWorld([{ h: 25, c: [], biome: 4, temp: 15, prec: 30 }]);

  expect(() => CarryingCapacity.generate()).toThrow("pack.ecology");
});
