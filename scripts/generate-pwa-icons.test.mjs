import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { generatePwaIcons } from "./generate-pwa-icons.mjs";

test("generates valid Android PWA PNG icons at 192px and 512px", () => {
  const dir = mkdtempSync(join(tmpdir(), "solver-pwa-icons-"));
  try {
    generatePwaIcons(dir);
    for (const size of [192, 512]) {
      const png = readFileSync(join(dir, `icon-${size}.png`));
      assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
      assert.equal(png.readUInt32BE(16), size);
      assert.equal(png.readUInt32BE(20), size);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
