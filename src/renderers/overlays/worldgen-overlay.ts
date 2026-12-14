/**
 * Analytical SVG overlay renderer for `pack.ecology` and `pack.carryingCapacity`.
 *
 * Renders land-only Voronoi cell polygons into `<g id="worldgenOverlay">` inside `#debug`,
 * provides hover tooltip formatting, and tracks the active overlay selection.
 */

import type { CarryingCapacityLayer } from "@/model/worldgen/carrying-capacity-generator";
import type { EcologyLayer } from "@/model/worldgen/ecology-generator";
import { HeightmapColorSchemes } from "@/renderers/heightmap/heightmap-color-schemes";
import { Layers } from "@/renderers/layers";
import { SEA_LEVEL } from "@/utils/height-utils";
import { t } from "@/utils/i18n";
import { findEl } from "@/utils/node-utils";
import { normalize, si } from "@/utils/number-utils";

type EcologyOverlayId = keyof EcologyLayer;
type CapacityOverlayId = keyof CarryingCapacityLayer;

/** Identifiers for the Worldgen inspector overlay (`"none"` disables rendering). */
export type WorldgenOverlayId = "none" | EcologyOverlayId | CapacityOverlayId;

/** Metadata describing one selectable Worldgen overlay metric. */
export type WorldgenOverlayOption =
  | { readonly id: EcologyOverlayId; readonly label: string; readonly group: "ecology" }
  | { readonly id: CapacityOverlayId; readonly label: string; readonly group: "carryingCapacity" };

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
  { id: "maxPotential", label: "Max Potential", group: "carryingCapacity" }
];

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
  return pack?.carryingCapacity?.[option.id];
}

function drawWorldgenOverlay(values: ArrayLike<number>): void {
  const debugLayer = Layers.get("debug").find();
  if (!debugLayer || typeof pack === "undefined" || !pack?.cells?.v || !pack?.vertices?.p) return;

  const { cells, vertices } = pack;
  const landCells: { cellId: number; value: number }[] = [];
  let minVal = Infinity;
  let maxVal = -Infinity;

  for (let i = 0; i < cells.i.length; i++) {
    if (cells.h[i] < SEA_LEVEL) continue;
    const value = values[i] ?? 0;
    landCells.push({ cellId: i, value });
    if (value < minVal) minVal = value;
    if (value > maxVal) maxVal = value;
  }

  if (!landCells.length) return;

  const schemeName = typeof styles !== "undefined" ? styles.heightmap.groups.landHeights.options.scheme : undefined;
  const scheme = HeightmapColorSchemes.get(schemeName);
  const flat = maxVal === minVal;

  const overlay = document.createElementNS(SVG_NS, "g");
  overlay.id = OVERLAY_ID;
  overlay.style.pointerEvents = "none";
  overlay.style.opacity = "0.75";

  const fragment = document.createDocumentFragment();
  for (const { cellId, value } of landCells) {
    // Heightmap color schemes map 0 -> peak color and 1 -> lowland color, matching drawPackHeatmap.
    const color = scheme(flat ? 0.5 : 1 - normalize(value, minVal, maxVal));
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

  drawWorldgenOverlay(values);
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
  return `${t("Carrying Capacity")} (${t(option.label)}): ${si(value)}`;
}
