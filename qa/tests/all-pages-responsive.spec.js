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

  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const pageFile of pages) {
      const relative = path.relative(root, pageFile).split(path.sep).join('/');
      try {
        const response = await page.goto('./' + relative, {
          waitUntil: 'domcontentloaded',
          timeout: 15000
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
