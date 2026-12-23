import type { Hex } from "viem";

/**
 * A locked value is drawn from its public reference on the chain, never from the value itself: each of the
 * reference's 256 bits turns one tile of stripes, so every value has its own pattern and the pattern says
 * nothing about the number.
 */

// Four equal bands per 10 x 10 tile, clipped to the tile so neighbors always meet.
const BANDS = [
  [[0, 0], [2.5, 0], [0, 2.5]],
  [[5, 0], [7.5, 0], [0, 7.5], [0, 5]],
  [[10, 0], [10, 2.5], [2.5, 10], [0, 10]],
  [[10, 5], [10, 7.5], [7.5, 10], [5, 10]],
] as const;

export function bitsOf(reference: Hex): number[] {
  const digits = reference.slice(2).padStart(64, "0").slice(-64);
  return [...digits].flatMap((digit) => {
    const value = parseInt(digit, 16);
    return [(value >> 3) & 1, (value >> 2) & 1, (value >> 1) & 1, value & 1];
  });
}

function pathOf(reference: Hex): string {
  return bitsOf(reference)
    .map((bit, tile) => {
      const x = (tile % 16) * 10;
      const y = Math.floor(tile / 16) * 10;
      return BANDS.map(
        (band) => `M${band.map(([px, py]) => `${bit ? x + 10 - px : x + px} ${y + py}`).join("L")}Z`,
      ).join("");
    })
    .join("");
}

const cache = new Map<string, string>();

/** The pattern as a CSS image. */
export function stripes(reference: Hex, color: string): string {
  const key = reference + color;
  let image = cache.get(key);
  if (!image) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><path fill="${color}" d="${pathOf(reference)}"/></svg>`;
    image = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    cache.set(key, image);
  }
  return image;
}
