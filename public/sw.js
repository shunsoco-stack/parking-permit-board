const CACHE_PREFIX = "ppb-shell-";
const CACHE_NAME = CACHE_PREFIX + "1";
const ROUTES = ["/", "/permits", "/permits/new", "/spaces", "/backup", "/about"];
const SHELL_ASSETS = [
  "/manifest.webmanifest",
  "/parking-icon.svg",
  "/parking-icon-192.png",
  "/parking-icon-512.png",
];
const ASSET_DESTINATIONS = new Set(["script", "style", "font", "image", "manifest"]);

function readAttributes(tag) {
  const attributes = new Map();
  const pattern = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;

  for (const [, name, quoted, singleQuoted, bare] of tag.matchAll(pattern)) {
    attributes.set(name.toLowerCase(), (quoted ?? singleQuoted ?? bare).replaceAll("&amp;", "&"));
  }
  return attributes;
}

function routeAssets(html, route) {
  const assets = new Set();
  const base = new URL(route, self.location.origin);

  function add(value) {
    if (!value) return;
    const url = new URL(value, base);
    if (url.origin === self.location.origin) assets.add(url.pathname + url.search);
  }

  for (const [tag, type] of html.matchAll(/<(script|link)\b[^>]*>/gi)) {
    const attributes = readAttributes(tag);
    if (type.toLowerCase() === "script") {
      add(attributes.get("src"));
      continue;
    }

    const relations = (attributes.get("rel") ?? "").toLowerCase().split(/\s+/);
    if (relations.some((rel) => ["stylesheet", "preload", "modulepreload"].includes(rel))) {
      add(attributes.get("href"));
    }
  }

  // App Router can name route-specific chunks inside its inline Flight payload.
  for (const [path] of html.matchAll(/\/_next\/static\/[\w./%~+@-]+\.(?:js|css)(?=["'\\\s<]|$)/g)) {
    add(path);
  }
  return assets;
}

async function requireNetwork(path) {
  const response = await fetch(path, { cache: "reload" });
  if (!response.ok) throw new Error(`Precache failed: ${path} (${response.status})`);
  return response;
}

async function precache() {
  const cache = await caches.open(CACHE_NAME);
  const assets = new Set(SHELL_ASSETS);

  await Promise.all(
    ROUTES.map(async (route) => {
      const response = await requireNetwork(route);
      const html = await response.clone().text();
      for (const asset of routeAssets(html, route)) assets.add(asset);
      await cache.put(route, response);
    }),
  );

  await Promise.all(
    [...assets].map(async (asset) => {
      const response = await requireNetwork(asset);
      await cache.put(asset, response);
    }),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

function routeShell(pathname) {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (ROUTES.includes(path)) return path;
  return ROUTES.slice(1)
    .filter((route) => path.startsWith(route + "/"))
    .sort((a, b) => b.length - a.length)[0];
}

async function navigate(request, pathname) {
  try {
    return await fetch(request);
  } catch {
    const shell = routeShell(pathname);
    const cache = await caches.open(CACHE_NAME);
    const cached = shell && (await cache.match(shell));
    return (
      cached ||
      new Response("オフラインのため、この画面を開けません。", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      })
    );
  }
}

async function staticAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok) {
    try {
      await cache.put(request, response.clone());
    } catch {
      // A full cache should not prevent the network asset from loading.
    }
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(navigate(request, url.pathname));
  } else if (
    url.pathname.startsWith("/_next/static/") ||
    ASSET_DESTINATIONS.has(request.destination)
  ) {
    event.respondWith(staticAsset(request));
  }
});
