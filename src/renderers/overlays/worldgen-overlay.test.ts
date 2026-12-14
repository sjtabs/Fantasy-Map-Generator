import { afterEach, describe, expect, test, vi } from "vitest";
import { getWorldgenOverlay, getWorldgenOverlayTip, setWorldgenOverlay } from "./worldgen-overlay";

function stubPackWithWorldgen(): void {
  vi.stubGlobal("pack", {
    cells: {
      i: [0, 1],
      h: new Uint8Array([10, 35])
    },
    ecology: {
      soil: new Uint8Array([0, 78]),
      slope: new Uint8Array([0, 12]),
      freshwater: new Uint8Array([0, 64]),
      pasture: new Uint8Array([0, 55]),
      fisheries: new Uint8Array([0, 20])
    },
    carryingCapacity: {
      agriculture: new Float32Array([0, 1420]),
      pastoral: new Float32Array([0, 650]),
      fishing: new Float32Array([0, 320]),
      foraging: new Float32Array([0, 180]),
      maxPotential: new Float32Array([0, 1740])
    },
    demographics: {
      ticks: 60,
      mode: new Uint8Array([0, 4]),
      population: new Float32Array([0, 1420]),
      hearthId: new Uint16Array([0, 1]),
      adoptionTick: new Int16Array([-1, 14]),
      hearths: [{ id: 1, cellId: 1, startTick: 1 }]
    }
  });
}

afterEach(() => {
  setWorldgenOverlay("none");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("worldgen-overlay", () => {
  test("setWorldgenOverlay updates getWorldgenOverlay cleanly without a DOM", () => {
    expect(getWorldgenOverlay()).toBe("none");

    setWorldgenOverlay("soil");
    expect(getWorldgenOverlay()).toBe("soil");

    setWorldgenOverlay("agriculture");
    expect(getWorldgenOverlay()).toBe("agriculture");
  });

  test("getWorldgenOverlayTip returns null when overlay is none", () => {
    stubPackWithWorldgen();
    setWorldgenOverlay("none");

    expect(getWorldgenOverlayTip(1)).toBeNull();
  });

  test("getWorldgenOverlayTip returns null on water cells (h < 20)", () => {
    stubPackWithWorldgen();
    setWorldgenOverlay("soil");

    expect(getWorldgenOverlayTip(0)).toBeNull();
  });

  test("getWorldgenOverlayTip returns null when ecology, carryingCapacity, or demographics is absent", () => {
    vi.stubGlobal("pack", {
      cells: {
        i: [0],
        h: new Uint8Array([35])
      }
    });

    setWorldgenOverlay("soil");
    expect(getWorldgenOverlayTip(0)).toBeNull();

    setWorldgenOverlay("agriculture");
    expect(getWorldgenOverlayTip(0)).toBeNull();

    setWorldgenOverlay("subsistenceMode");
    expect(getWorldgenOverlayTip(0)).toBeNull();

    setWorldgenOverlay("population");
    expect(getWorldgenOverlayTip(0)).toBeNull();
  });

  test("getWorldgenOverlayTip formats ecology metrics as <Label>: <val> / 100 on land cells", () => {
    stubPackWithWorldgen();

    setWorldgenOverlay("soil");
    expect(getWorldgenOverlayTip(1)).toBe("Soil Fertility: 78 / 100");

    setWorldgenOverlay("freshwater");
    expect(getWorldgenOverlayTip(1)).toBe("Freshwater: 64 / 100");
  });

  test("getWorldgenOverlayTip formats carrying capacity metrics with si() on land cells", () => {
    stubPackWithWorldgen();

    setWorldgenOverlay("agriculture");
    expect(getWorldgenOverlayTip(1)).toBe("Carrying Capacity (Agriculture): 1.4K");

    setWorldgenOverlay("maxPotential");
    expect(getWorldgenOverlayTip(1)).toBe("Carrying Capacity (Max Potential): 1.7K");

    setWorldgenOverlay("foraging");
    expect(getWorldgenOverlayTip(1)).toBe("Carrying Capacity (Foraging): 180");
  });

  test("getWorldgenOverlayTip formats demographics metrics on land cells", () => {
    stubPackWithWorldgen();

    setWorldgenOverlay("subsistenceMode");
    expect(getWorldgenOverlayTip(1)).toBe("Subsistence Mode: Agriculture (Pop 1.4K)");

    setWorldgenOverlay("population");
    expect(getWorldgenOverlayTip(1)).toBe("Realized Population: 1.4K");

    setWorldgenOverlay("hearthId");
    expect(getWorldgenOverlayTip(1)).toBe("Hearth Lineage: Hearth #1 (tick 14)");

    setWorldgenOverlay("adoptionTick");
    expect(getWorldgenOverlayTip(1)).toBe("Adoption Tick: 14");
  });
});
