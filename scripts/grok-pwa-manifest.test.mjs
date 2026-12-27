import assert from "node:assert/strict";
import test from "node:test";
import { renderWebManifest } from "./grok-pwa-shared.mjs";

test("Android manifest exposes 192px, 512px, and maskable app icons", () => {
  const manifest = JSON.parse(renderWebManifest("solver.example.com"));
  assert.equal(manifest.name, "Solver");
  assert.equal(manifest.short_name, "Solver");
  assert.match(manifest.description, /step-by-step/);
  assert.ok(manifest.icons.some((icon) => icon.src === "/__grok/icon-192.png" && icon.sizes === "192x192" && icon.type === "image/png"));
  assert.ok(manifest.icons.some((icon) => icon.src === "/__grok/icon-512.png" && icon.sizes === "512x512" && icon.type === "image/png"));
  assert.ok(manifest.icons.some((icon) => icon.src === "/__grok/icon-512.png" && icon.sizes === "512x512" && icon.purpose === "maskable"));
  assert.match((await import("./grok-pwa-shared.mjs")).grokPwaHeadTags().join("\\n"), /navigator\\.serviceWorker\\.register\\("\/sw\\.js"\\)/);
});
