import * as T from "three";
import markSvg from "../../../../docs/design/favicon-logo.svg?raw";

export function surface(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas texture unavailable");
  paint(ctx);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

export function studioTexture() {
  const texture = surface(256, 128, (ctx) => {
    const sky = ctx.createLinearGradient(0, 0, 0, 128);
    for (const [offset, color] of [
      [0, "#d6e4ff"],
      [0.38, "#e8efff"],
      [0.48, "#626e86"],
      [0.53, "#1b283c"],
      [0.65, "#afb9cb"],
      [1, "#4b5569"],
    ] as const)
      sky.addColorStop(offset, color);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(15, 19, 66, 27);
    ctx.fillRect(165, 14, 19, 48);
    ctx.fillStyle = "#333b48";
    ctx.fillRect(110, 35, 32, 22);
  });
  texture.mapping = T.EquirectangularReflectionMapping;
  return texture;
}

export function coreMark() {
  return surface(384, 344, (ctx) => {
    const lid = ctx.createLinearGradient(0, 0, 352, 344);
    lid.addColorStop(0, "#555e70");
    lid.addColorStop(0.32, "#273648");
    lid.addColorStop(0.57, "#131c29");
    lid.addColorStop(1, "#384b60");
    ctx.fillStyle = lid;
    ctx.beginPath();
    ctx.roundRect(3, 3, 378, 338, 26);
    ctx.fill();
    ctx.strokeStyle = "#7abde0";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(12, 12, 360, 320, 19);
    ctx.strokeStyle = "#748799";
    ctx.lineWidth = 1;
    ctx.stroke();
    // Original L and dot outlines and transform from the owner-supplied favicon.
    const svg = new DOMParser().parseFromString(markSvg, "image/svg+xml");
    ctx.shadowBlur = 12;
    ctx.shadowColor = "#49aeff";
    ctx.fillStyle = "white";
    ctx.setTransform(0.3, 0, 0, -0.3, -4, 366);
    ctx.scale(0.1, 0.1);
    for (const path of Array.from(svg.querySelectorAll("path")).slice(1))
      ctx.fill(new Path2D(path.getAttribute("d")!));
  });
}

export function equipmentFace(kind: "rack" | "switch" | "keys" | "screen") {
  return surface(
    512,
    kind === "rack" || kind === "switch" ? 96 : 288,
    (ctx) => {
      const screen = kind === "screen";
      const keys = kind === "keys";
      const height = keys || screen ? 288 : 96;
      const bg = ctx.createLinearGradient(0, 0, 512, height);
      bg.addColorStop(0, keys ? "#c5cfde" : "#243344");
      bg.addColorStop(1, keys ? "#8292ab" : "#070d15");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, height);
      if (screen) {
        ctx.strokeStyle = "#c7f5ff";
        ctx.lineWidth = 10;
        ctx.shadowBlur = 17;
        ctx.shadowColor = "#008eff";
        const glyph = new Path2D(
          "M215 98 L162 144 L215 185 M285 76 L236 210 M300 98 L351 144 L300 185",
        );
        ctx.stroke(glyph);
        return;
      }
      if (keys) {
        ctx.fillStyle = "#1b2533";
        for (let y = 0; y < 5; y++)
          for (let x = 0; x < 14; x++)
            ctx.fillRect(17 + x * 34, 12 + y * 32, 29, 26);
        ctx.strokeStyle = "#5f7086";
        ctx.lineWidth = 3;
        ctx.strokeRect(178, 188, 157, 82);
        return;
      }
      if (kind === "switch") {
        for (let x = 0; x < 8; x++) {
          const left = 14 + 61 * x;
          ctx.fillStyle = "#b1bfcc";
          ctx.fillRect(left, 18, 53, 57);
          ctx.fillStyle = "#070d12";
          ctx.fillRect(left + 4, 22, 45, 40);
          ctx.fillRect(left + 15, 60, 22, 10);
          ctx.fillStyle = "#b99e72";
          for (let pin = 0; pin < 8; pin++)
            ctx.fillRect(left + 6 + 5 * pin, 25, 2, 10);
          ctx.fillStyle = "#50d4e9";
          ctx.fillRect(left + 3, 82, 8, 4);
        }
      } else {
        ctx.fillStyle = "#060b11";
        for (let row = 0; row < 6; row++)
          for (let col = 0; col < 32; col++) {
            ctx.beginPath();
            ctx.arc(
              46 + col * 12 + (row % 2) * 4,
              15 + row * 13,
              4.5,
              0,
              2 * Math.PI,
            );
            ctx.fill();
          }
        ctx.fillStyle = "#59dfff";
        ctx.shadowBlur = 5;
        ctx.shadowColor = "#138fff";
        for (const x of [12, 456, 475, 491]) ctx.fillRect(x, 39, 6, 12);
      }
    },
  );
}
