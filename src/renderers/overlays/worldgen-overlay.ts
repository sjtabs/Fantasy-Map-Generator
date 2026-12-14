/**
 * Analytical SVG overlay renderer for `pack.ecology` and `pack.carryingCapacity`.
 *
 * Renders land-only Voronoi cell polygons into `<g id="worldgenOverlay">` inside `#debug`,
 * provides hover tooltip formatting, and tracks the active overlay selection.
 */

import type { CarryingCapacityLayer } from "@/model/worldgen/carrying-capacity-generator";
import { SUBSISTENCE_MODE_LABELS } from "@/model/worldgen/demographics-generator";
import type { EcologyLayer } from "@/model/worldgen/ecology-generator";
import { HeightmapColorSchemes } from "@/renderers/heightmap/heightmap-color-schemes";
import { Layers } from "@/renderers/layers";
import { C_12 } from "@/utils/color-utils";
import { SEA_LEVEL } from "@/utils/height-utils";
import { t } from "@/utils/i18n";
import { findEl } from "@/utils/node-utils";
import { normalize, si } from "@/utils/number-utils";

type EcologyOverlayId = keyof EcologyLayer;
type CapacityOverlayId = keyof CarryingCapacityLayer;
type DemographicsOverlayId = "subsistenceMode" | "population" | "hearthId" | "adoptionTick";

/** Identifiers for the Worldgen inspector overlay (`"none"` disables rendering). */
export type WorldgenOverlayId = "none" | EcologyOverlayId | CapacityOverlayId | DemographicsOverlayId;

/** Metadata describing one selectable Worldgen overlay metric. */
export type WorldgenOverlayOption =
  | { readonly id: EcologyOverlayId; readonly label: string; readonly group: "ecology" }
  | { readonly id: CapacityOverlayId; readonly label: string; readonly group: "carryingCapacity" }
  | { readonly id: DemographicsOverlayId; readonly label: string; readonly group: "demographics" };

/** Single source of truth for the Layers tab `<select>` and hover tooltip labels. */
export const WORLDGEN_OVERLAY_OPTIONS: readonly WorldgenOverlayOption[] = [
  { id: "soil", label: "Soil Fertility", group: "ecology" },
  { id: "slope", label: "Slope", group: "ecology" },
  { id: "freshwater", label: "Freshwater", group: "ecology" },
  { id: "pasture", label: "Pasture", group: "ecology" },
  { id: "fisheries", label: "Fisheries", group: "ecology" },
  { id: "agriculture", label: "Agriculture", group: "carryingCapacity" },
  { id: "pastoral", label: "Pastoral", group: "carryingCapacity" },
  { id: "fishing", label: "Fishing", group: "carryingCapacity" },
  { id: "foraging", label: "Foraging", group: "carryingCapacity" },
  { id: "maxPotential", label: "Max Potential", group: "carryingCapacity" },
  { id: "subsistenceMode", label: "Subsistence Mode", group: "demographics" },
  { id: "population", label: "Realized Population", group: "demographics" },
  { id: "hearthId", label: "Hearth Lineage", group: "demographics" },
  { id: "adoptionTick", label: "Adoption Tick", group: "demographics" }
];

// Categorical palette indexed by SubsistenceMode (0 = Uninhabited is transparent/skipped).
const SUBSISTENCE_MODE_COLORS: readonly (string | null)[] = [null, "#5f9e6e", "#3b82c4", "#d9a441", "#c94a38"];

const OVERLAY_ID = "worldgenOverlay";
const SELECT_ID = "worldgenOverlaySelect";
const SVG_NS = "http://www.w3.org/2000/svg";

const OPTION_BY_ID = new Map<WorldgenOverlayId, WorldgenOverlayOption>(
  WORLDGEN_OVERLAY_OPTIONS.map(option => [option.id, option])
);

let activeOverlay: WorldgenOverlayId = "none";

function findOverlayGroup(): SVGGElement | null {
  // Scope strictly inside #debug so overlay teardown never collides with other DOM nodes.
  return Layers.get("debug").find()?.querySelector?.<SVGGElement>(`#${OVERLAY_ID}`) ?? null;
}

function removeWorldgenOverlay(): void {
  findOverlayGroup()?.remove();
}

function getMetricValues(option: WorldgenOverlayOption): ArrayLike<number> | undefined {
  if (typeof pack === "undefined") return undefined;
  if (option.group === "ecology") return pack?.ecology?.[option.id];
  if (option.group === "carryingCapacity") return pack?.carryingCapacity?.[option.id];
  const demographics = pack?.demographics;
  if (!demographics) return undefined;
  if (option.id === "subsistenceMode") return demographics.mode;
  return demographics[option.id];
}

function getCategoricalColor(optionId: WorldgenOverlayId, value: number): string | null {
  if (optionId === "subsistenceMode") return SUBSISTENCE_MODE_COLORS[value] ?? null;
  if (optionId === "hearthId") return value > 0 ? C_12[(value - 1) % C_12.length] : null;
  return null;
}

function drawWorldgenOverlay(option: WorldgenOverlayOption, values: ArrayLike<number>): void {
  const debugLayer = Layers.get("debug").find();
  if (!debugLayer || typeof pack === "undefined" || !pack?.cells?.v || !pack?.vertices?.p) return;

  const { cells, vertices } = pack;
  const isCategorical = option.id === "subsistenceMode" || option.id === "hearthId";
  const skipNegative = option.id === "adoptionTick";
  const coloredCells: { cellId: number; value: number; color?: string }[] = [];
  let minVal = Infinity;
  let maxVal = -Infinity;

  for (let i = 0; i < cells.i.length; i++) {
    if (cells.h[i] < SEA_LEVEL) continue;
    const value = values[i] ?? 0;
    if (isCategorical) {
      const color = getCategoricalColor(option.id, value);
      if (color) coloredCells.push({ cellId: i, value, color });
      continue;
    }
    if (skipNegative && value < 0) continue;
    coloredCells.push({ cellId: i, value });
    if (value < minVal) minVal = value;
    if (value > maxVal) maxVal = value;
  }

  if (!coloredCells.length) return;

  const schemeName = typeof styles !== "undefined" ? styles.heightmap.groups.landHeights.options.scheme : undefined;
  const scheme = HeightmapColorSchemes.get(schemeName);
  const flat = maxVal === minVal;

  const overlay = document.createElementNS(SVG_NS, "g");
  overlay.id = OVERLAY_ID;
  overlay.style.pointerEvents = "none";
  overlay.style.opacity = "0.75";

  const fragment = document.createDocumentFragment();
  for (const { cellId, value, color: categoricalColor } of coloredCells) {
    // Heightmap color schemes map 0 -> peak color and 1 -> lowland color, matching drawPackHeatmap.
    const color = categoricalColor ?? scheme(flat ? 0.5 : 1 - normalize(value, minVal, maxVal));
    const polygon = document.createElementNS(SVG_NS, "polygon");
    polygon.setAttribute("points", cells.v[cellId].map(vertexId => vertices.p[vertexId].join(",")).join(" "));
    polygon.setAttribute("fill", color);
    polygon.setAttribute("stroke", color);
    fragment.appendChild(polygon);
  }

  overlay.appendChild(fragment);
  debugLayer.appendChild(overlay);
}

/** Return the currently selected Worldgen overlay identifier. */
export function getWorldgenOverlay(): WorldgenOverlayId {
  return activeOverlay;
}

/** Select a Worldgen overlay, sync the Layers tab dropdown if mounted, and redraw. */
export function setWorldgenOverlay(id: WorldgenOverlayId): void {
  activeOverlay = id;
  const select = findEl<HTMLSelectElement>(SELECT_ID);
  if (select) select.value = id;
  refreshWorldgenOverlay();
}

/** Redraw the active Worldgen overlay for the current `pack`, or remove it if inactive or data is absent. */
export function refreshWorldgenOverlay(): void {
  removeWorldgenOverlay();
  if (activeOverlay === "none") return;

  const option = OPTION_BY_ID.get(activeOverlay);
  if (!option) return;

  const values = getMetricValues(option);
  if (!values) return;

  drawWorldgenOverlay(option, values);
}

/** Return true when a Worldgen overlay is active and its SVG group is mounted in `#debug`. */
export function isWorldgenOverlayShown(): boolean {
  return activeOverlay !== "none" && Boolean(findOverlayGroup());
}

/**
 * Format the hover tooltip string for `cellId` under the active Worldgen overlay.
 * Returns `null` when inactive, on water cells (`h < SEA_LEVEL`), or when the backing layer is missing.
 */
export function getWorldgenOverlayTip(cellId: number): string | null {
  if (activeOverlay === "none" || typeof pack === "undefined") return null;
  if (!pack?.cells?.h || pack.cells.h[cellId] === undefined || pack.cells.h[cellId] < SEA_LEVEL) return null;

  const option = OPTION_BY_ID.get(activeOverlay);
  if (!option) return null;

  const values = getMetricValues(option);
  if (!values) return null;

  const value = values[cellId] ?? 0;
  if (option.group === "ecology") return `${t(option.label)}: ${value} / 100`;
  if (option.group === "carryingCapacity") return `${t("Carrying Capacity")} (${t(option.label)}): ${si(value)}`;

  const demographics = pack.demographics;
  if (option.id === "subsistenceMode") {
    const modeLabel = SUBSISTENCE_MODE_LABELS[value] ?? "Uninhabited";
    const pop = demographics?.population[cellId] ?? 0;
    return `${t("Subsistence Mode")}: ${t(modeLabel)} (${t("Pop")} ${si(pop)})`;
  }
  if (option.id === "population") {
    return `${t("Realized Population")}: ${si(value)}`;
  }
  if (option.id === "hearthId") {
    if (value <= 0) return `${t("Hearth Lineage")}: ${t("None")}`;
    const tick = demographics?.adoptionTick[cellId] ?? -1;
    return tick >= 0
      ? `${t("Hearth Lineage")}: Hearth #${value} (tick ${tick})`
      : `${t("Hearth Lineage")}: Hearth #${value}`;
  }
  return value >= 0 ? `${t("Adoption Tick")}: ${value}` : `${t("Adoption Tick")}: ${t("Pre-agrarian")}`;
}
