const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

function collectHtmlFiles(directory, results = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (['node_modules', '.git', 'qa'].includes(entry.name)) continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) collectHtmlFiles(fullPath, results);
    else if (entry.isFile() && entry.name.endsWith('.html')) results.push(fullPath);
  }
  return results;
}

test('all website pages fit common desktop and mobile viewports without page-level horizontal overflow', async ({ page }) => {
  test.setTimeout(240000);
  const root = path.resolve(__dirname, '../..');
  const pages = collectHtmlFiles(root).sort();
  const viewports = [
    { width: 390, height: 844, label: 'mobile' },
    { width: 1365, height: 900, label: 'desktop' }
  ];
  const failures = [];

  // This is a local layout audit, not a Firebase/network integration test.
  // Keep external SDKs, fonts and third-party services from slowing navigation.
  await page.route('**/*', route => {
    const requestUrl = new URL(route.request().url());
    return requestUrl.origin === 'http://127.0.0.1:4173'
      ? route.continue()
      : route.abort();
  });

  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const pageFile of pages) {
      const relative = path.relative(root, pageFile).split(path.sep).join('/');
      try {
        const response = await page.goto('./' + relative, {
          waitUntil: 'domcontentloaded',
          timeout: 8000
        });
        if (!response || response.status() >= 400) {
          failures.push(viewport.label + ': ' + relative + ' returned ' + (response ? response.status() : 'no response'));
          continue;
        }
        const dimensions = await page.evaluate(() => ({
          viewport: document.documentElement.clientWidth,
          document: document.documentElement.scrollWidth,
          body: document.body ? document.body.scrollWidth : 0
        }));
        if (dimensions.document > dimensions.viewport + 2 || dimensions.body > dimensions.viewport + 2) {
          failures.push(viewport.label + ': ' + relative + ' overflows (' +
            dimensions.document + 'px document / ' + dimensions.viewport + 'px viewport)');
        }
      } catch (error) {
        failures.push(viewport.label + ': ' + relative + ' failed: ' + error.message);
      }
    }
  }

  expect(failures, 'Responsive page audit findings:\\n' + failures.join('\\n')).toEqual([]);
});

test('all static local links and assets resolve to existing website files', () => {
  const root = path.resolve(__dirname, '../..');
  const pages = collectHtmlFiles(root);
  const missing = [];
  const ignoredSchemes = /^(?:https?:|mailto:|tel:|sms:|javascript:|data:|blob:|\/\/)/i;

  for (const pageFile of pages) {
    const html = fs.readFileSync(pageFile, 'utf8');
    const attributes = html.matchAll(/(?:href|src)\\s*=\\s*["']([^"']+)["']/gi);
    for (const match of attributes) {
      const raw = match[1].trim();
      if (!raw || raw.startsWith('#') || ignoredSchemes.test(raw)) continue;
      const pathname = raw.split(/[?#]/, 1)[0];
      if (!pathname || !/\\.[a-z0-9]{1,8}$/i.test(pathname)) continue;
      const target = pathname.startsWith('/')
        ? path.resolve(root, pathname.slice(1))
        : path.resolve(path.dirname(pageFile), pathname);
      if (!target.startsWith(root + path.sep) && target !== root) continue;
      if (!fs.existsSync(target)) {
        missing.push(path.relative(root, pageFile).split(path.sep).join('/') + ' -> ' + raw);
      }
    }
  }

  expect(missing, 'Missing local links or assets:\\n' + missing.join('\\n')).toEqual([]);
});
