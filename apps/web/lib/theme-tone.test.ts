import { describe, expect, it } from "vitest";

import { appearanceStyle, readAppearance, shadeRange, shiftLightness } from "./theme-tone";

describe("page and text colours", () => {
  it("leaves the theme's own colours alone when nothing is changed", () => {
    expect(appearanceStyle({ page: "beyaz", text: "auto", pageShade: 0, textShade: 0, paper: 0 })).toEqual({ night: false, paper: false, variables: {} });
    expect(appearanceStyle({ page: "kahve", text: "auto", pageShade: 0, textShade: 0, paper: 0 })).toEqual({ night: true, paper: false, variables: {} });
  });

  it("uses a chosen page colour for the page and the highlight cut-outs", () => {
    const { night, variables } = appearanceStyle({ page: "krem", text: "lacivert", pageShade: 0, textShade: 0, paper: 0 });
    expect(night).toBe(false);
    expect(variables["--surface"]).toBe("#efe6d7");
    expect(variables["--text"]).toBe("#1c2b4f");
    expect(variables["--ov-dalga"]).toContain("%23efe6d7");
  });

  it("makes colours darker or lighter by steps and turns on night mode for dark pages", () => {
    expect(shiftLightness("#808080", 10)).toBe("#9a9a9a");
    const darker = appearanceStyle({ page: "hasir", text: "auto", pageShade: -10, textShade: 0, paper: 0 });
    expect(darker.night).toBe(true);
    expect(darker.variables["--surface"]).not.toBe("#ad945d");
  });

  it("adds paper texture only when asked", () => {
    const style = appearanceStyle({ page: "krem", text: "auto", pageShade: 0, textShade: 0, paper: 4 });
    expect(style.paper).toBe(true);
    expect(style.variables["--paper-opacity"]).toBe("0.36");
  });

  it("keeps sliders inside what the colour allows", () => {
    expect(shadeRange("#ffffff")).toEqual([-10, 0]);
    expect(readAppearance({ page: "beyaz", text: "nope", pageShade: 5, textShade: -99 })).toEqual({ page: "beyaz", text: "auto", pageShade: 0, textShade: -6, paper: 0 });
  });
});
