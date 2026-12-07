import { readFile, mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { test, expect } from "@playwright/test";
import workbox from "workbox-build";
import { pwaOptions } from "../../next.config.mjs";

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return `http://127.0.0.1:${server.address().port}`;
}

test("finance requests never fall back to another branch from service worker storage", async ({ page }, testInfo) => {
  const output = testInfo.outputPath("worker");
  await mkdir(output, { recursive: true });
  const swDest = testInfo.outputPath("worker", "sw.js");
  await workbox.generateSW({
    swDest,
    globDirectory: output,
    globPatterns: [],
    inlineWorkboxRuntime: true,
    clientsClaim: true,
    skipWaiting: pwaOptions.skipWaiting,
    importScripts: pwaOptions.importScripts,
    runtimeCaching: pwaOptions.runtimeCaching,
  });
  const worker = await readFile(swDest);
  const cleanup = await readFile(new URL("../../public/clear-legacy-api-cache.js", import.meta.url));
  const endpoints = ["/api/v1/payments", "/api/v1/bank-reconciliation", "/api/v1/reports/vendor-outstanding"];
  const stalled = [];
  let network = "online";
  const serve = (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname === "/sw.js" || url.pathname === "/clear-legacy-api-cache.js") {
      response.setHeader("Content-Type", "application/javascript");
      return response.end(url.pathname === "/sw.js" ? worker : cleanup);
    }
    if (url.pathname.startsWith("/api/provider-translation-assets/")) {
      return network === "offline" ? response.destroy() : response.end("public model asset");
    }
    if (!endpoints.includes(url.pathname)) {
      response.setHeader("Content-Type", "text/html");
      return response.end("<!doctype html><title>Service worker test</title>");
    }
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Headers", "authorization, x-workspace, x-branch");
    if (request.method === "OPTIONS") return response.end();
    const reply = () => {
      response.setHeader("Cache-Control", "public, max-age=600");
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify({ branch: request.headers["x-branch"] }));
    };
    if (network === "offline") return response.destroy();
    if (network === "slow") stalled.push(reply);
    else reply();
  };
  const web = createServer(serve);
  const api = createServer(serve);

  try {
    const origin = await listen(web);
    const apiOrigin = await listen(api);
    const urls = [origin, apiOrigin].flatMap(host => endpoints.map(path => host + path));
    await page.goto(origin);
    await page.evaluate(async urls => {
      const legacy = await caches.open("api-cache");
      await Promise.all(urls.map(url => legacy.put(url, Response.json({ branch: "North" }))));
      await navigator.serviceWorker.register("/sw.js");
      if (!navigator.serviceWorker.controller) {
        await new Promise(resolve => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }));
      }
    }, urls);
    await expect.poll(() => page.evaluate(() => caches.has("api-cache"))).toBe(false);

    const read = branch => page.evaluate(async ({ urls, branch }) => {
      return Promise.all(urls.map(async url => {
        try {
          const response = await fetch(url, {
            headers: { Authorization: "Bearer test-token", "X-Workspace": "test-workspace", "X-Branch": branch },
          });
          return (await response.json()).branch;
        } catch (error) {
          if (error instanceof TypeError) return "network unavailable";
          throw error;
        }
      }));
    }, { urls, branch });

    expect(await read("North")).toEqual(urls.map(() => "North"));
    const translation = "/api/provider-translation-assets/test/model";
    expect(await page.evaluate(async path => (await fetch(path)).text(), translation)).toBe("public model asset");

    network = "slow";
    let finished = false;
    const south = read("South").finally(() => { finished = true; });
    await expect.poll(() => stalled.length).toBe(urls.length);
    // Hold the live response past the previous worker's ten-second fallback deadline.
    await new Promise(resolve => setTimeout(resolve, 10_500));
    expect(finished).toBe(false);
    stalled.forEach(reply => reply());
    expect(await south).toEqual(urls.map(() => "South"));

    network = "offline";
    await page.context().setOffline(true);
    expect(await read("North")).toEqual(urls.map(() => "network unavailable"));
    expect(await page.evaluate(async path => (await fetch(path)).text(), translation)).toBe("public model asset");
    expect(await page.evaluate(async urls => {
      const stored = await Promise.all(urls.map(url => caches.match(url)));
      return stored.some(Boolean);
    }, urls)).toBe(false);
  } finally {
    for (const server of [web, api]) {
      server.close();
      server.closeAllConnections();
    }
  }
});
