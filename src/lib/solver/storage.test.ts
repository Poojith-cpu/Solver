import assert from "node:assert/strict";
import { test } from "node:test";
import { loadViewPreference, saveViewPreference } from "./storage.ts";

const values = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  },
});

test("view preference is unset for a first-time user", () => {
  values.delete("solver-view-preference");
  assert.equal(loadViewPreference(), null);
});

test("phone view preference is saved and restored", () => {
  saveViewPreference("phone");
  assert.equal(loadViewPreference(), "phone");
});

test("desktop view preference is saved and restored", () => {
  saveViewPreference("desktop");
  assert.equal(loadViewPreference(), "desktop");
});

test("invalid saved view preference is ignored", () => {
  values.set("solver-view-preference", "tablet");
  assert.equal(loadViewPreference(), null);
});