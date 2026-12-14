// Layers tab: a projection of the Layers registry. Renders the layer buttons and wires them up.

import { Controllers } from "@/controllers";
import { LAYER_TOGGLES, underlineHotkey } from "@/data/layer-labels";
import {
  Demographics,
  ERA_PRESETS,
  getSimulationTicks,
  setSimulationTicks
} from "@/model/worldgen/demographics-generator";
import type { LayerId } from "@/renderers/layers";
import { Layers } from "@/renderers/layers";
import {
  refreshWorldgenOverlay,
  setWorldgenOverlay,
  WORLDGEN_OVERLAY_OPTIONS,
  type WorldgenOverlayId
} from "@/renderers/overlays/worldgen-overlay";
import { ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import { isCtrlClick } from "@/utils/common-utils";
import { sentences, t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";

// built-in layer presets, in the order the select shows them; the layer sets live in layers-presets
export const LAYER_PRESETS: Record<string, string> = {
  political: t("Political map"),
  cultural: t("Cultural map"),
  religions: t("Religions map"),
  provinces: t("Provinces map"),
  biomes: t("Biomes map"),
  heightmap: t("Heightmap"),
  physical: t("Physical map"),
  poi: t("Places of interest"),
  goods: t("Goods and production"),
  trade: t("Trade map"),
  military: t("Military map"),
  emblems: t("Emblems"),
  landmass: t("Pure landmass")
};

export const getLayerByShortcut = (code: string): LayerId | undefined =>
  [...LAYER_TOGGLES].find(([, button]) => button.shortcut === code)?.[0];

const renderWorldgenOptions = (group: "ecology" | "carryingCapacity" | "demographics"): string =>
  WORLDGEN_OVERLAY_OPTIONS.filter(option => option.group === group)
    .map(option => `<option value="${option.id}">${t(option.label)}</option>`)
    .join("");

const TEMPLATE = /* html */ `
  <div class="head">
    <p data-tip="${t("Select a map layers preset")}">${t("Layers preset")}:</p>
    <select data-tip="${t("Select a map layers preset")}" id="layersPreset">
      ${Object.entries(LAYER_PRESETS)
        .map(([id, label]) => `<option value="${id}">${label}</option>`)
        .join("")}
      <option hidden value="custom">${t("Custom (not saved)")}</option>
    </select>
    <button
      id="savePresetButton"
      data-tip="${t("Click to save displayed layers as a new preset")}"
      class="icon-plus sideButton"
      style="display: none"
    ></button>
    <button
      id="removePresetButton"
      data-tip="${t("Remove")}"
      class="icon-minus sideButton"
      style="display: none"
    ></button>
    <button id="layersOrderButton" data-tip="${t("Change the layer order")}" class="icon-sort-alt-down sideButton"></button>
  </div>
  <div class="head">
    <p data-tip="${t("Select a worldgen analytical overlay")}">${t("Worldgen overlay")}:</p>
    <select data-tip="${t("Select a worldgen analytical overlay")}" id="worldgenOverlaySelect">
      <option value="none">${t("None")}</option>
      <optgroup label="${t("Ecology")}">
        ${renderWorldgenOptions("ecology")}
      </optgroup>
      <optgroup label="${t("Carrying Capacity")}">
        ${renderWorldgenOptions("carryingCapacity")}
      </optgroup>
      <optgroup label="${t("Demographics")}">
        ${renderWorldgenOptions("demographics")}
      </optgroup>
    </select>
  </div>
  <div class="head">
    <p data-tip="${t("Select a historical era preset")}">${t("Historical era")}:</p>
    <select data-tip="${t("Select a historical era preset")}" id="worldgenEraPreset">
      ${ERA_PRESETS.map(preset => `<option value="${preset.id}">${t(preset.label)}</option>`).join("")}
      <option hidden value="custom">${t("Custom")}</option>
    </select>
  </div>
  <div class="head">
    <p data-tip="${t("Simulation ticks for demographic expansion")}">${t("Simulation ticks")}:</p>
    <input
      id="worldgenTicksSlider"
      data-tip="${t("Simulation ticks for demographic expansion")}"
      type="range"
      min="0"
      max="300"
      step="5"
      value="${getSimulationTicks()}"
      style="flex: 1 1 auto; min-width: 0"
    />
    <span id="worldgenTicksValue" style="flex: 0 0 2.2em; text-align: right">${getSimulationTicks()}</span>
  </div>
  <div data-tip="${sentences(t("Click to toggle the layer"), t("Ctrl + click to edit layer style"))}" id="mapLayers"></div>
  <div class="tip">${t("Click to toggle the layer")}. ${t("Ctrl + click to edit layer style")}</div>
  <div id="viewMode" data-tip="${t("Set view mode")}">
    <p>${t("View mode")}:</p>
    <button data-tip="${t("Standard view mode for editing the map")}" id="viewStandard" class="pressed">
      ${t("Standard")}
    </button>
    <button
      data-tip="${sentences(t("Map presentation in 3D scene"), t("Works best for heightmap"), t("Cannot be used for editing"))}"
      id="viewMesh"
    >
      ${t("3D scene")}
    </button>
    <button data-tip="${sentences(t("Project map on globe"), t("Cannot be used for editing"))}" id="viewGlobe">${t("Globe")}</button>
  </div>
`;

ensureEl("layersContent").innerHTML = TEMPLATE;

function render(): void {
  ensureEl("mapLayers").replaceChildren(
    ...Layers.all.flatMap(layer => {
      const button = LAYER_TOGGLES.get(layer.id);
      if (!button) return [];

      const item = document.createElement("button");
      item.dataset.layerId = layer.id; // not data-layer: the map's [data-layer] rules would hit the button
      item.dataset.tip = sentences(
        t("Toggle {{- layer}}", { layer: button.label }),
        t("Ctrl + click to edit layer style")
      );
      if (button.shortcut) item.dataset.shortcut = button.hint ?? button.shortcut.replace("Key", "");
      item.innerHTML = underlineHotkey(button);
      item.classList.toggle("buttonoff", !Layers.isOn(layer.id));
      return [item];
    })
  );
}

ensureEl("mapLayers").addEventListener("click", event => {
  const id = (event.target as HTMLElement).closest("button")?.dataset.layerId;
  if (!id || !Layers.has(id)) return;

  if (isCtrlClick(event) && !options.map.viewOnly) return void Controllers.StyleEditor.open(id);
  Layers.toggle(id);
});

ensureEl("layersOrderButton").addEventListener("click", () => void Controllers.LayersOrder.open());

ensureEl<HTMLSelectElement>("worldgenOverlaySelect").addEventListener("change", event => {
  const select = event.currentTarget as HTMLSelectElement;
  setWorldgenOverlay(select.value as WorldgenOverlayId);
});

function syncSimulationTickControls(ticks: number): void {
  const presetSelect = ensureEl<HTMLSelectElement>("worldgenEraPreset");
  const slider = ensureEl<HTMLInputElement>("worldgenTicksSlider");
  const label = ensureEl("worldgenTicksValue");

  slider.value = String(ticks);
  label.textContent = String(ticks);

  const matchingPreset = ERA_PRESETS.find(preset => preset.ticks === ticks);
  presetSelect.value = matchingPreset ? matchingPreset.id : "custom";
}

function applySimulationTicks(ticks: number): void {
  setSimulationTicks(ticks);
  syncSimulationTickControls(getSimulationTicks());
  if (typeof pack !== "undefined" && pack?.ecology && pack?.carryingCapacity) {
    Demographics.generate();
    refreshWorldgenOverlay();
  }
}

ensureEl<HTMLSelectElement>("worldgenEraPreset").addEventListener("change", event => {
  const select = event.currentTarget as HTMLSelectElement;
  const preset = ERA_PRESETS.find(item => item.id === select.value);
  if (preset) applySimulationTicks(preset.ticks);
});

ensureEl<HTMLInputElement>("worldgenTicksSlider").addEventListener("input", event => {
  const slider = event.currentTarget as HTMLInputElement;
  applySimulationTicks(Number(slider.value));
});

syncSimulationTickControls(getSimulationTicks());

Layers.subscribe(render);
Layers.subscribe(() => ViewportLayers.renderNow());

// the 3d view renders the map as a texture: refresh it on any layer change, once the batch has settled
let view3dRefresh: number | undefined;
Layers.subscribe(() => {
  if (!findEl("canvas3d")) return;
  clearTimeout(view3dRefresh);
  view3dRefresh = window.setTimeout(() => void Controllers.View3d.update(), 400);
});

render();
