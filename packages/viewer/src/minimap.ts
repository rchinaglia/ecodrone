import type { Photo, Polygon, Vec2, WorldMap } from "@ecodrone/core";
import { SPECIES_COLORS, TERRAIN_COLORS } from "./world.js";

/** Map from above, north up. Shows only what the pilot may know: never the animals. */
export class Minimap {
  readonly #ctx: CanvasRenderingContext2D;
  readonly #background: HTMLCanvasElement;
  readonly #scale: number;

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly map: WorldMap,
  ) {
    this.#ctx = context(canvas);
    this.#scale = canvas.width / (map.bounds.maxX - map.bounds.minX);
    this.#background = document.createElement("canvas");
    this.#background.width = canvas.width;
    this.#background.height = canvas.height;
    this.#drawBackground(context(this.#background));
  }

  draw(trail: readonly Vec2[], photos: readonly Photo[], home: Vec2, at: Vec2, heading: number) {
    const ctx = this.#ctx;
    ctx.drawImage(this.#background, 0, 0);

    ctx.strokeStyle = "#ffe066";
    ctx.lineWidth = 1;
    for (const photo of photos) {
      this.#path(ctx, photo.footprint, true);
      ctx.stroke();
      for (const { ground, species } of photo.detections) {
        const [x, y] = this.#toCanvas(ground);
        ctx.fillStyle = SPECIES_COLORS[species];
        ctx.fillRect(x - 1, y - 1, 2.5, 2.5);
      }
    }
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.2;
    this.#path(ctx, trail, false);
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 11px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("H", ...this.#toCanvas(home));

    ctx.save();
    ctx.translate(...this.#toCanvas(at));
    ctx.rotate((heading * Math.PI) / 180);
    ctx.fillStyle = "#ff5a3c";
    ctx.strokeStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5, 6);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  #drawBackground(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = TERRAIN_COLORS[this.map.defaultTerrain];
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    for (const { polygon, terrain } of this.map.terrainPatches) {
      ctx.fillStyle = TERRAIN_COLORS[terrain];
      this.#path(ctx, polygon, true);
      ctx.fill();
    }
    ctx.fillStyle = "rgb(224 69 47 / 55%)";
    for (const { polygon } of this.map.noFlyZones) {
      this.#path(ctx, polygon, true);
      ctx.fill();
    }
    ctx.strokeStyle = "rgb(255 255 255 / 45%)";
    ctx.fillStyle = "rgb(255 255 255 / 80%)";
    ctx.font = "11px system-ui";
    for (const { id, bounds: b } of this.map.sectors) {
      const [x, y] = this.#toCanvas({ x: b.minX, y: b.maxY });
      const [x2, y2] = this.#toCanvas({ x: b.maxX, y: b.minY });
      ctx.strokeRect(x, y, x2 - x, y2 - y);
      ctx.fillText(id, x + 5, y + 13);
    }
  }

  #toCanvas(p: Vec2): [number, number] {
    const { minX, maxY } = this.map.bounds;
    return [(p.x - minX) * this.#scale, (maxY - p.y) * this.#scale];
  }

  #path(ctx: CanvasRenderingContext2D, points: Polygon | readonly Vec2[], closed: boolean): void {
    ctx.beginPath();
    for (const p of points) ctx.lineTo(...this.#toCanvas(p));
    if (closed) ctx.closePath();
  }
}

export function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext("2d");
  if (ctx === null) throw new Error("2D canvas is not available");
  return ctx;
}
