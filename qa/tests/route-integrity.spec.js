"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { test, expect } = require("@playwright/test");

const root = path.resolve(__dirname, "../..");

function existsTarget(target) {
    if (fs.existsSync(target)) {
        const stat = fs.statSync(target);
        return stat.isFile() || (stat.isDirectory() && fs.existsSync(path.join(target, "index.html")));
    }
    if (!path.extname(target) && fs.existsSync(target + ".html")) return true;
    return false;
}

test("all static local links and assets in root HTML pages resolve", async () => {
    const pages = fs.readdirSync(root).filter(name => name.toLowerCase().endsWith(".html"));
    const missing = [];

    for (const page of pages) {
        const source = fs.readFileSync(path.join(root, page), "utf8");
        const expression = /(?:href|src)\s*=\s*["']([^"'<>]+)["']/gi;
        let match;
        while ((match = expression.exec(source)) !== null) {
            const value = match[1].trim();
            if (!value || value.startsWith("#") || value.startsWith("?") ||
                /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value) ||
                value.includes("${") || value.includes("{{")) continue;

            let pathname = value.split(/[?#]/, 1)[0];
            if (!pathname) continue;
            try { pathname = decodeURIComponent(pathname); } catch (_) {}
            const target = pathname.startsWith("/")
                ? path.join(root, pathname.replace(/^\/+/, ""))
                : path.resolve(root, pathname);
            if (!existsTarget(target)) {
                missing.push(page + " -> " + value);
            }
        }
    }

    expect(missing, "Broken internal HTML, script, stylesheet, or image references").toEqual([]);
});
