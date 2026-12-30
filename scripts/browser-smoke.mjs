import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const port = 4173;
const server = spawn("python3", [
  "-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", "_site"
], { stdio: "ignore" });
let browser;

try {
  await new Promise((resolve, reject) => {
    const started = Date.now();
    const poll = async () => {
      try {
        const response = await fetch("http://127.0.0.1:" + port + "/");
        if (response.ok) return resolve();
      } catch {}
      if (Date.now() - started > 12000) return reject(new Error("Pages preview server did not start"));
      setTimeout(poll, 150);
    };
    poll();
    server.once("exit", (code) => reject(new Error("Pages preview server exited unexpectedly: " + code)));
  });

  browser = await chromium.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-webgl",
      "--enable-unsafe-swiftshader",
      "--ignore-gpu-blocklist"
    ]
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("http://127.0.0.1:" + port + "/", {
    waitUntil: "domcontentloaded",
    timeout: 60000
  });
  await page.waitForFunction(
    () => document.getElementById("loading")?.classList.contains("hidden"),
    null,
    { timeout: 180000 }
  );
  await page.waitForTimeout(1800);

  const status = await page.locator("#world-status").textContent();
  assert.match(status || "", /COUNTY LOD2/, "the real Miami LOD2 world must finish loading");

  const webgl = await page.evaluate(() => {
    const canvas = document.getElementById("view");
    const gl = canvas?.getContext("webgl2");
    return gl ? {
      version: gl.getParameter(gl.VERSION),
      renderer: gl.getParameter(gl.RENDERER),
      error: gl.getError()
    } : null;
  });
  assert.ok(webgl, "WebGL 2 context must be available");
  assert.equal(webgl.error, 0, "WebGL must have no pending error after scene startup");

  await page.locator("#start-btn").click();
  await page.evaluate(() => {
    document.exitPointerLock?.();
    const weatherButton = document.getElementById("weather-btn");
    const weatherStates = [];
    for (let index = 0; index < 4; index++) {
      weatherButton?.click();
      weatherStates.push(weatherButton?.dataset.weather);
    }
    document.getElementById("time-btn")?.click();
    document.getElementById("cinema-btn")?.click();
    const cinemaOff = document.getElementById("cinema-btn")?.getAttribute("aria-pressed");
    document.getElementById("cinema-btn")?.click();
    const cinemaOn = document.getElementById("cinema-btn")?.getAttribute("aria-pressed");
    if (weatherStates.join(",") !== "mist,rain,storm,clear" || cinemaOff !== "false" || cinemaOn !== "true") {
      throw new Error("HUD weather profile cycle / day-night / cinematic state did not update: " + weatherStates.join(","));
    }
  });
  await page.waitForTimeout(2200);

  const shaderFailures = [...consoleErrors, ...pageErrors].filter((message) =>
    /shader|glsl|webglprogram|failed to compile|startup failed|webglrenderer/i.test(message)
  );
  assert.deepEqual(shaderFailures, [], "the cinematic and Atlantic shaders must compile without browser errors");
  assert.deepEqual(pageErrors, [], "the game must not raise uncaught browser exceptions");

  console.log("[browser graphics smoke] world loaded: " + status);
  console.log("[browser graphics smoke] WebGL: " + webgl.version + " / " + webgl.renderer);
  console.log("[browser graphics smoke] rain, day/night and cinematic controls passed; no shader failures.");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
