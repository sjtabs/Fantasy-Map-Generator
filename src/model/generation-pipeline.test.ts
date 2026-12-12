import { afterEach, expect, test, vi } from "vitest";
import "./graph/pack-generator";
import { Routes } from "@/model/economy/routes-generator";
import { Grid } from "@/model/graph/grid-generator";
import { Pack } from "@/model/graph/pack-generator";
import { Features } from "@/model/physical/features-generator";
import { HeightmapGenerator } from "@/model/physical/heightmap-generator";
import { Precipitation } from "@/model/physical/precipitation-generator";
import { Temperature } from "@/model/physical/temperature-generator";
import { Pipeline } from "@/model/pipeline";
import { ensurePackDefaults, GenerationPipeline } from "./generation-pipeline";
import { Coordinates } from "./physical/coordinates";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("a new world clears the previous map's collections before rebuilding its graph", async () => {
  const noop = () => {};
  Object.assign(Grid, { prepare: noop, addDeepDepressionLakes: noop, openNearSeaLakes: noop });
  Object.assign(HeightmapGenerator, { generate: noop });
  Object.assign(Features, { markupGrid: noop });
  Object.assign(Temperature, { generate: noop });
  Object.assign(Precipitation, { generate: noop });
  vi.spyOn(Coordinates, "generate").mockImplementation(noop);
  const previous = {
    relief: [{ type: "mount", x: 10, y: 10, s: 5 }],
    journeys: [{ i: 0, name: "Previous quest", segments: [] }],
    markers: [{ i: 1, lock: true }]
  };
  vi.stubGlobal("pack", previous);
  let next: typeof pack | undefined;
  vi.spyOn(Pack, "generate").mockImplementation(() => {
    next = pack;
    throw new Error("Stop at the new graph");
  });

  await expect(GenerationPipeline.run({})).rejects.toThrow("Stop at the new graph");

  expect(next).not.toBe(previous);
  expect(next).toEqual({});
  expect(previous.journeys[0].name).toBe("Previous quest");
});

test("Pipeline.run halts immediately after the stopAt step", async () => {
  const executed: string[] = [];
  const pipeline = new Pipeline("Test Pipeline", [
    { id: "first", run: () => executed.push("first") },
    { id: "second", run: () => executed.push("second") },
    { id: "third", run: () => executed.push("third") }
  ]);

  expect(pipeline.stepIds).toEqual(["first", "second", "third"]);
  await pipeline.run(undefined, { stopAt: "second" });

  expect(executed).toEqual(["first", "second"]);
});

test("Pipeline.run throws on an unknown stopAt step", async () => {
  const executed: string[] = [];
  const pipeline = new Pipeline<"first" | "second">("Test Pipeline", [
    { id: "first", run: () => executed.push("first") },
    { id: "second", run: () => executed.push("second") }
  ]);

  await expect(pipeline.run(undefined, { stopAt: "missing" as "first" })).rejects.toThrow(
    'Test Pipeline: unknown stopAt step "missing"'
  );
  expect(executed).toEqual([]);
});

test("ensurePackDefaults populates missing society collections without clobbering physical arrays", () => {
  const heights = new Uint8Array([20, 35, 10]);
  const biomes = new Uint8Array([1, 4, 0]);
  const rivers = [{ i: 1 }];
  const routesSync = vi.spyOn(Routes, "sync").mockImplementation(() => {});

  vi.stubGlobal("pack", {
    cells: {
      i: [0, 1, 2],
      h: heights,
      biome: biomes
    },
    rivers
  });

  ensurePackDefaults();

  expect(pack.cells.h).toBe(heights);
  expect(pack.cells.biome).toBe(biomes);
  expect(pack.rivers).toBe(rivers);

  expect(pack.cells.good).toBeInstanceOf(Uint16Array);
  expect(pack.cells.good).toHaveLength(3);
  expect(pack.cells.s).toBeInstanceOf(Int16Array);
  expect(pack.cells.pop).toBeInstanceOf(Float32Array);
  expect(pack.cells.culture).toBeInstanceOf(Uint16Array);
  expect(pack.cells.burg).toBeInstanceOf(Uint16Array);
  expect(pack.cells.state).toBeInstanceOf(Uint16Array);
  expect(pack.cells.province).toBeInstanceOf(Uint16Array);
  expect(pack.cells.religion).toBeInstanceOf(Uint16Array);
  expect(pack.cells.market).toBeInstanceOf(Uint16Array);
  expect(pack.cells.prosperity).toBeInstanceOf(Uint8Array);
  expect(pack.cells.development).toBeInstanceOf(Uint8Array);
  expect(pack.cells.routes).toEqual({});

  expect(pack.cultures).toEqual([{ i: 0, name: "Wildlands" }]);
  expect(pack.burgs).toEqual([0]);
  expect(pack.states).toMatchObject([{ i: 0, name: "Neutrals" }]);
  expect(pack.states[0].economy).toBeDefined();
  expect(pack.provinces).toEqual([0]);
  expect(pack.religions).toEqual([{ i: 0, name: "No religion" }]);
  expect(pack.routes).toEqual([]);
  expect(pack.markers).toEqual([]);
  expect(pack.journeys).toEqual([]);
  expect(routesSync).toHaveBeenCalledTimes(1);

  ensurePackDefaults();
  expect(routesSync).toHaveBeenCalledTimes(1);
});
