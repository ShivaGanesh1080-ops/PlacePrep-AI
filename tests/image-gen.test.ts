import { describe, expect, it } from "vitest";
import {
  applyStyleDirection,
  aspectToDimensions,
  base64ToDataUrl,
  detectImageGenerationIntent,
  sanitizeSvgMarkup,
} from "@/lib/image-gen";

describe("copilot image generation helpers", () => {
  it("detects explicit image generation requests accurately", () => {
    expect(detectImageGenerationIntent("generate an image of a binary tree")).toEqual({
      isImageRequest: true,
      cleanPrompt: "generate an image of a binary tree",
    });

    expect(
      detectImageGenerationIntent("create a diagram of microservices architecture")
    ).toEqual({
      isImageRequest: true,
      cleanPrompt: "create a diagram of microservices architecture",
    });

    expect(detectImageGenerationIntent("/imagine clean coding desk setup")).toEqual({
      isImageRequest: true,
      cleanPrompt: "clean coding desk setup",
    });
  });

  it("does not intercept coding or technical text requests as image generation", () => {
    expect(
      detectImageGenerationIntent("Write Python code to draw a pyramid pattern").isImageRequest
    ).toBe(false);
    expect(
      detectImageGenerationIntent("Generate a Java program for Bubble Sort").isImageRequest
    ).toBe(false);
    expect(
      detectImageGenerationIntent("Explain B+ Tree vs Hash index").isImageRequest
    ).toBe(false);
  });

  it("assigns the matching MIME type from base64 magic bytes", () => {
    expect(base64ToDataUrl("/9j/4AAQSkZJRgABAQ")).toBe(
      "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ"
    );
    expect(base64ToDataUrl("iVBORw0KGgoAAAANSUhEUg")).toBe(
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg"
    );
    expect(base64ToDataUrl("data:image/png;base64,iVBORw0KGgo")).toBe(
      "data:image/png;base64,iVBORw0KGgo"
    );
  });

  it("strips scripts and inline event handlers from generated SVG markup", () => {
    const dirty =
      'Here you go: <svg viewBox="0 0 100 100"><script>alert(1)</script><rect onload="x()" width="50" height="50"/></svg>';
    const clean = sanitizeSvgMarkup(dirty);

    expect(clean).toBeTruthy();
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("onload=");
    expect(clean).toContain('xmlns="http://www.w3.org/2000/svg"');
  });

  it("maps aspect ratios and style presets accurately", () => {
    expect(aspectToDimensions("16:9")).toEqual({ width: 1280, height: 720 });
    expect(aspectToDimensions("1:1")).toEqual({ width: 1024, height: 1024 });
    expect(aspectToDimensions("3:4")).toEqual({ width: 768, height: 1024 });

    expect(applyStyleDirection("developer desk", "isometric")).toContain("3D isometric");
    expect(applyStyleDirection("microservices flow", "diagram")).toContain("architecture diagram");
  });
});
