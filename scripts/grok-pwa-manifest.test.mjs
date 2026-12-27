import assert from "node:assert/strict";
import test from "node:test";
import { renderWebManifest } from "./grok-pwa-shared.mjs";

test("Android manifest exposes 192px, 512px, and maskable app icons", () => {
  const manifest = JSON.parse(renderWebManifest("solver.example.com"));
  assert.ok(manifest.icons.some((icon) => icon.sizes === "192x192"));
  assert.ok(manifest.icons.some((icon) => icon.sizes === "512x512"));
  assert.ok(manifest.icons.some((icon) => icon.sizes === "512x512" && icon.purpose === "maskable"));
});
