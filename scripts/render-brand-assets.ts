/**
 * Renders the raster brand assets from their sources:
 *
 *   scripts/brand/social-card.html  ->  src/app/opengraph-image.png  (1200x630 link preview)
 *   src/app/icon.svg                ->  src/app/apple-icon.png       (180x180 home-screen icon)
 *
 * Run it after changing either source:
 *
 *   pnpm exec tsx scripts/render-brand-assets.ts
 *
 * Needs network access (the card loads the same Google Fonts the app self-hosts) and a Chromium:
 * Playwright's own, or the Chrome on this machine with PW_CHANNEL=chrome.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { chromium } from "@playwright/test";

const root = path.resolve(import.meta.dirname, "..");
const channel = process.env.PW_CHANNEL;

const browser = await chromium.launch(channel ? { channel } : {});
try {
  const card = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await card.goto(pathToFileURL(path.join(root, "scripts/brand/social-card.html")).href);
  await card.evaluate(() => document.fonts.ready);
  await card.screenshot({ path: path.join(root, "src/app/opengraph-image.png") });

  const icon = await browser.newPage({ viewport: { width: 180, height: 180 } });
  const svg = await readFile(path.join(root, "src/app/icon.svg"), "utf8");
  // iOS rounds the corners itself, so the icon is drawn full-bleed on the brand green.
  await icon.setContent(
    `<body style="margin:0;background:#1b4d3e;display:grid;place-items:center;height:100vh">${svg.replace(
      "<svg ",
      '<svg width="180" height="180" ',
    )}</body>`,
  );
  await icon.screenshot({ path: path.join(root, "src/app/apple-icon.png") });
} finally {
  await browser.close();
}

console.log("Rendered src/app/opengraph-image.png and src/app/apple-icon.png");
