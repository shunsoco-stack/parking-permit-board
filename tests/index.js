import { registerHooks } from "node:module";
import { extname } from "node:path";

registerHooks({
  resolve(specifier, context, nextResolve) {
    const relative = specifier.startsWith("./") || specifier.startsWith("../");
    if (relative && context.parentURL?.includes("/src/lib/") && !extname(specifier)) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});

async function load(path) {
  await import(path);
}

await load("./dates-seed.test.js");
await load("./domain.test.js");
await load("./storage.test.js");
await load("./service-worker.test.js");
