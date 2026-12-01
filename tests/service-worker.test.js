import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const origin = "https://parking.example";
const workerSource = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const routes = ["/", "/permits", "/permits/new", "/spaces", "/backup", "/about"];

function createHarness({ failRoute, failAsset } = {}) {
  const handlers = new Map();
  const namedCaches = new Map();
  const network = [];
  let offline = false;
  let skipped = false;
  let claimed = false;

  function toKey(input) {
    return new URL(typeof input === "string" ? input : input.url, origin).href;
  }

  async function open(name) {
    if (!namedCaches.has(name)) namedCaches.set(name, new Map());
    const entries = namedCaches.get(name);
    return {
      put: async (key, response) => entries.set(toKey(key), response.clone()),
      match: async (key) => entries.get(toKey(key))?.clone(),
    };
  }

  function html(path) {
    const route = path === "/" ? "home" : path.slice(1).replaceAll("/", "-");
    const tag = `<script async src="/_next/static/${route}.js"></script>`;
    const style = `<link HREF='/_next/static/${route}.css' rel='stylesheet'>`;
    const preload = '<link rel="modulepreload" href="/_next/static/common.js?x=1&amp;y=2">';
    const flight = `<script>self.__next_f.push([1, "data \\"/_next/static/${route}-flight.js\\\""])</script>`;
    return `<!doctype html><title>${path}</title>${tag}${style}${preload}${flight}<script src="https://elsewhere.example/x.js"></script>`;
  }

  runInNewContext(workerSource, {
    self: {
      location: { origin },
      addEventListener: (name, callback) => handlers.set(name, callback),
      skipWaiting: async () => {
        skipped = true;
      },
      clients: {
        claim: async () => {
          claimed = true;
        },
      },
    },
    caches: {
      open,
      keys: async () => [...namedCaches.keys()],
      delete: async (name) => namedCaches.delete(name),
    },
    URL,
    Response,
    fetch: async (input) => {
      const url = new URL(toKey(input));
      network.push(url.pathname + url.search);
      if (offline) throw new TypeError("Offline");
      if (url.pathname === failRoute || url.pathname === failAsset)
        return new Response("", { status: 404 });
      return new Response(routes.includes(url.pathname) ? html(url.pathname) : url.pathname);
    },
  });

  function dispatch(name, props = {}) {
    let pending;
    const event = {
      ...props,
      waitUntil: (promise) => {
        pending = promise;
      },
      respondWith: (promise) => {
        pending = promise;
      },
    };
    handlers.get(name)(event);
    return pending;
  }

  function request(path, overrides = {}) {
    return dispatch("fetch", {
      request: {
        url: new URL(path, origin).href,
        mode: "navigate",
        method: "GET",
        destination: "document",
        ...overrides,
      },
    });
  }

  return {
    network,
    install: () => dispatch("install"),
    activate: () => dispatch("activate"),
    offline: () => {
      offline = true;
    },
    request,
    addCache: open,
    cacheNames: () => [...namedCaches.keys()],
    skipped: () => skipped,
    claimed: () => claimed,
  };
}

for (const route of routes) {
  test(`precaches the HTML, entry chunk and route styles for ${route}`, async () => {
    const harness = createHarness();
    await harness.install();
    const asset = route === "/" ? "home" : route.slice(1).replaceAll("/", "-");
    for (const key of [
      route,
      `/_next/static/${asset}.js`,
      `/_next/static/${asset}.css`,
      `/_next/static/${asset}-flight.js`,
    ]) {
      assert.ok(harness.network.includes(key), key);
    }
  });

  test(`opens an unvisited page offline at ${route}`, async () => {
    const harness = createHarness();
    await harness.install();
    harness.offline();
    const response = await harness.request(route);
    assert.equal(response.status, 200);
    assert.ok((await response.text()).includes(`<title>${route}</title>`));
  });
}

test("install deduplicates shared resources and precaches the manifest and icons", async () => {
  const harness = createHarness();
  await harness.install();
  assert.equal(
    harness.network.filter((path) => path === "/_next/static/common.js?x=1&y=2").length,
    1,
  );
  for (const path of [
    "/manifest.webmanifest",
    "/parking-icon.svg",
    "/parking-icon-192.png",
    "/parking-icon-512.png",
  ]) {
    assert.ok(harness.network.includes(path), path);
  }
  assert.ok(!harness.network.includes("/x.js"));
  assert.equal(harness.skipped(), true);
});

for (const [path, expected] of [
  ["/permits/2026/car?edit=1", "/permits"],
  ["/permits/new/vehicle", "/permits/new"],
  ["/spaces/east/A-01", "/spaces"],
  ["/backup/restore/before", "/backup"],
  ["/about/privacy/", "/about"],
  ["/permits/?issued=1", "/permits"],
]) {
  test(`offline navigation to ${path} gets ${expected} shell`, async () => {
    const harness = createHarness();
    await harness.install();
    harness.offline();
    const response = await harness.request(path);
    assert.ok((await response.text()).includes(`<title>${expected}</title>`));
  });
}

test("unknown offline path does not silently show the dashboard", async () => {
  const harness = createHarness();
  await harness.install();
  harness.offline();
  const response = await harness.request("/unknown/deep");
  assert.equal(response.status, 503);
});

test("route JavaScript still responds from the worker cache while offline", async () => {
  const harness = createHarness();
  await harness.install();
  harness.offline();
  const response = await harness.request("/_next/static/permits-new.js", {
    mode: "cors",
    destination: "script",
  });
  assert.equal(await response.text(), "/_next/static/permits-new.js");
});

test("failed document or chunk prevents incomplete install", async () => {
  for (const options of [{ failRoute: "/spaces" }, { failAsset: "/_next/static/spaces.js" }]) {
    const harness = createHarness(options);
    await assert.rejects(harness.install(), /Precache failed/);
    assert.equal(harness.skipped(), false);
  }
});

test("activation cleans old app caches and leaves unrelated caches intact", async () => {
  const harness = createHarness();
  await harness.addCache("ppb-shell-old");
  await harness.addCache("different-app");
  await harness.install();
  await harness.activate();
  assert.equal(harness.claimed(), true);
  assert.ok(!harness.cacheNames().includes("ppb-shell-old"));
  assert.ok(harness.cacheNames().includes("different-app"));
});

test("cross-origin, mutations and RSC requests bypass the precache", () => {
  const harness = createHarness();
  assert.equal(harness.request("https://elsewhere.example/"), undefined);
  assert.equal(harness.request("/permits", { method: "POST" }), undefined);
  assert.equal(harness.request("/permits?_rsc=2", { mode: "cors", destination: "" }), undefined);
});
