// Canonical generation sequence, as a declared pipeline instead of a hand-written call list. See docs/architecture/generation-pipeline.md.

import { AddedLabels } from "@/model/annotations/added-labels";
import { Legends } from "@/model/annotations/legends";
import { Measurers } from "@/model/annotations/measurers-generator";
import { Goods } from "@/model/economy/goods-generator";
import { Markets } from "@/model/economy/markets-generator";
import { Production } from "@/model/economy/production-generator";
import { Routes } from "@/model/economy/routes-generator";
import { Taxes } from "@/model/economy/taxes";
import { GraphOverride } from "@/model/graph/graph-override";
import { Grid } from "@/model/graph/grid-generator";
import { Pack } from "@/model/graph/pack-generator";
import { Biomes } from "@/model/physical/biomes-generator";
import { Features } from "@/model/physical/features-generator";
import { HeightmapGenerator } from "@/model/physical/heightmap-generator";
import { Ice } from "@/model/physical/ice-generator";
import { Precipitation } from "@/model/physical/precipitation-generator";
import { Rivers } from "@/model/physical/river-generator";
import { Temperature } from "@/model/physical/temperature-generator";
import { Pipeline, type PipelineStep } from "@/model/pipeline";
import { Burgs } from "@/model/political/burgs-generator";
import { Military } from "@/model/political/military-generator";
import { Provinces } from "@/model/political/provinces-generator";
import { noFinance, States } from "@/model/political/states-generator";
import { Zones } from "@/model/political/zones-generator";
import { Cultures } from "@/model/society/cultures-generator";
import { Development } from "@/model/society/development-generator";
import { NameBases } from "@/model/society/names/name-bases";
import { Population } from "@/model/society/population-generator";
import { Religions } from "@/model/society/religions-generator";
import { Journeys } from "@/model/story/journeys/journeys-generator";
import { Lore } from "@/model/story/lore";
import { Markers } from "@/model/story/markers-generator";
import type { GridGraph } from "@/types/grid-graph";
import type { PackedGraph } from "@/types/packed-graph";
import { Coordinates } from "./physical/coordinates";

const generationPipelineSteps = [
  { id: "grid", run: ({ graph }) => Grid.prepare(graph) },
  { id: "heightmap", run: () => HeightmapGenerator.generate() },
  { id: "markupGrid", run: () => Features.markupGrid() },
  { id: "depressionLakes", run: () => Grid.addDeepDepressionLakes() },
  { id: "nearSeaLakes", run: () => Grid.openNearSeaLakes() },
  { id: "mapSize", run: () => Coordinates.generate() },
  { id: "temperatures", run: () => Temperature.generate() },
  { id: "precipitation", run: () => Precipitation.generate() },
  { id: "clearPack", run: () => Pack.clear() },
  { id: "clearGraphOverride", run: () => GraphOverride.clear() },
  { id: "regraph", run: () => Pack.generate() },
  { id: "markupPack", run: () => Features.markupPack() },
  { id: "defaultRuler", run: () => Measurers.createDefaultRuler() },
  { id: "rivers", run: () => Rivers.generate() },
  { id: "biomes", run: () => Biomes.generate() },
  { id: "featureGroups", run: () => Features.defineGroups() },
  { id: "ice", run: () => Ice.generate() },
  { id: "goods", run: () => Goods.generate() },
  { id: "rankCells", run: () => Population.rankCells() },
  { id: "cultures", run: () => Cultures.generate() },
  { id: "culturesExpand", run: () => Cultures.expand() },
  { id: "nameBases", run: () => NameBases.loadUsed() },
  { id: "cultureNames", run: () => Cultures.defineNames() },
  { id: "lore", run: () => Lore.generate() },
  { id: "riversSpecify", run: () => Rivers.specify() },
  { id: "featureNames", run: () => Features.defineNames() },
  { id: "burgs", run: () => Burgs.generate() },
  { id: "states", run: () => States.generate() },
  { id: "routes", run: () => Routes.generate() },
  { id: "development", run: () => Development.generate() },
  { id: "religions", run: () => Religions.generate() },
  { id: "burgsSpecify", run: () => Burgs.specify() },
  { id: "routeNames", run: () => Routes.defineNames() },
  { id: "stateStatistics", run: () => States.collectStatistics() },
  { id: "stateForms", run: () => States.defineStateForms() },
  { id: "provinces", run: () => Provinces.generate() },
  { id: "provincePoles", run: () => Provinces.getPoles() },
  { id: "markets", run: () => Markets.generate() },
  { id: "production", run: () => Production.produce() },
  { id: "taxes", run: () => Taxes.collect() },
  { id: "military", run: () => Military.generate() },
  { id: "markers", run: () => Markers.generate() },
  { id: "zones", run: () => Zones.generate() },
  { id: "addedLabels", run: () => AddedLabels.initiate() },
  { id: "journeys", run: () => Journeys.generate() },
  { id: "legends", run: () => Legends.initiate() }
] as const satisfies PipelineStep<string, GenerationContext>[];

export type GenerationPipelineStepId = (typeof generationPipelineSteps)[number]["id"];

export const PHYSICAL_CUTOFF_STEP: GenerationPipelineStepId = "ice";

type GenerationContext = {
  graph?: GridGraph; // pre-created grid to use instead of generating one
};
export const GenerationPipeline = new Pipeline<GenerationPipelineStepId, GenerationContext>(
  "Generation Pipeline",
  generationPipelineSteps
);

/** Populate missing post-physical `pack` and `pack.cells` defaults without overwriting existing physical data */
export function ensurePackDefaults(): void {
  const routesMissing = pack.routes === undefined;

  if (pack.cells) {
    const cells = pack.cells;
    const n = cells.i?.length ?? 0;
    cells.good ??= new Uint16Array(n);
    cells.s ??= new Int16Array(n);
    cells.pop ??= new Float32Array(n);
    cells.culture ??= new Uint16Array(n);
    cells.burg ??= new Uint16Array(n);
    cells.state ??= new Uint16Array(n);
    cells.province ??= new Uint16Array(n);
    cells.religion ??= new Uint16Array(n);
    cells.market ??= new Uint16Array(n);
    cells.prosperity ??= new Uint8Array(n);
    cells.development ??= new Uint8Array(n);
    cells.routes ??= {};
  }

  pack.cultures ??= [{ i: 0, name: "Wildlands" }] as unknown as PackedGraph["cultures"];
  pack.burgs ??= [0] as unknown as PackedGraph["burgs"];
  pack.states ??= [{ i: 0, name: "Neutrals", economy: noFinance() }] as unknown as PackedGraph["states"];
  pack.provinces ??= [0] as unknown as PackedGraph["provinces"];
  pack.religions ??= [{ i: 0, name: "No religion" }] as unknown as PackedGraph["religions"];

  pack.rivers ??= [];
  pack.relief ??= [];
  pack.ice ??= [];
  pack.measurers ??= [];
  pack.routes ??= [];
  pack.markets ??= [];
  pack.deals ??= [];
  pack.zones ??= [];
  pack.markers ??= [];
  pack.events ??= [];
  pack.addedLabels ??= [];
  pack.journeys ??= [];
  pack.legends ??= [];

  // Clear any stale route cache left over from a prior map when routes were not generated
  if (routesMissing) Routes.sync();
}

const erasePipelineSteps = [
  { id: "markupGrid", run: () => Features.markupGrid() },
  { id: "depressionLakes", run: ({ erosion }) => erosion && Grid.addDeepDepressionLakes() },
  { id: "nearSeaLakes", run: ({ erosion }) => erosion && Grid.openNearSeaLakes() },
  { id: "temperatures", run: () => Temperature.generate() },
  { id: "precipitation", run: () => Precipitation.generate() },
  { id: "regraph", run: () => Pack.generate() },
  { id: "markupPack", run: () => Features.markupPack() },
  { id: "rivers", run: ({ erosion }) => Rivers.generate(erosion) },
  { id: "biomes", run: () => Biomes.define() },
  { id: "featureGroups", run: () => Features.defineGroups() },
  { id: "ice", run: () => Ice.generate() },
  { id: "goods", run: () => Goods.generate() },
  { id: "rankCells", run: () => Population.rankCells() },
  { id: "cultures", run: () => Cultures.generate() },
  { id: "culturesExpand", run: () => Cultures.expand() },
  { id: "nameBases", run: () => NameBases.loadUsed() }, // before anything is named
  { id: "cultureNames", run: () => Cultures.defineNames() },
  { id: "riversSpecify", run: () => Rivers.specify() }, // rivers and lakes are named first: burgs are named after them
  { id: "featureNames", run: () => Features.defineNames() },
  { id: "burgs", run: () => Burgs.generate() },
  { id: "states", run: () => States.generate() },
  { id: "routes", run: () => Routes.generate() },
  { id: "development", run: () => Development.generate() },
  { id: "religions", run: () => Religions.generate() },
  { id: "burgsSpecify", run: () => Burgs.specify() },
  { id: "routeNames", run: () => Routes.defineNames() },
  { id: "stateStatistics", run: () => States.collectStatistics() },
  { id: "stateForms", run: () => States.defineStateForms() },
  { id: "provinces", run: () => Provinces.generate() },
  { id: "provincePoles", run: () => Provinces.getPoles() },
  { id: "markets", run: () => Markets.generate() },
  { id: "production", run: () => Production.produce() },
  { id: "taxes", run: () => Taxes.collect() },
  { id: "military", run: () => Military.generate() },
  { id: "markers", run: () => Markers.generate() },
  { id: "zones", run: () => Zones.generate() }
] as const satisfies PipelineStep<GenerationPipelineStepId, EraseContext>[];

type EraseContext = { erosion: boolean };
export const ErasePipeline = new Pipeline<GenerationPipelineStepId, EraseContext>(
  "Erase Heightmap",
  erasePipelineSteps
);
