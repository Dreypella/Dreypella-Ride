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

test('all website pages fit common desktop and mobile viewports without page-level horizontal overflow', async ({ page }, testInfo) => {
  // This test sets both viewports explicitly, so run it once rather than once per browser project.
  if (testInfo.project.name !== 'desktop') test.skip();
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
    if (requestUrl.origin !== 'http://127.0.0.1:4173') return route.abort();
    if (requestUrl.pathname.endsWith('.js')) {
      return route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
    }
    return route.continue();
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
        const dimensions = await page.evaluate(() => {
          const viewportWidth = document.documentElement.clientWidth;
          const overflowing = [...document.querySelectorAll('body *')]
            .map(element => {
              const rect = element.getBoundingClientRect();
              return {
                tag: element.tagName.toLowerCase(),
                id: element.id || '',
                className: typeof element.className === 'string' ? element.className : '',
                left: Math.round(rect.left),
                right: Math.round(rect.right),
                width: Math.round(rect.width)
              };
            })
            .filter(item => item.width > 0 && (item.right > viewportWidth + 2 || item.left < -2))
            .slice(0, 8);
          const body = document.body;
          const scrollContainers = [...document.querySelectorAll('body *')]
            .filter(element => element.scrollWidth > element.clientWidth + 2)
            .slice(0, 8)
            .map(element => ({
              tag: element.tagName.toLowerCase(),
              id: element.id || '',
              className: typeof element.className === 'string' ? element.className : '',
              clientWidth: element.clientWidth,
              scrollWidth: element.scrollWidth,
              overflowX: getComputedStyle(element).overflowX
            }));
          const pseudoOverflow = [...document.querySelectorAll('body *')].flatMap(element =>
            ['::before', '::after'].map(pseudo => {
              const style = getComputedStyle(element, pseudo);
              return {
                tag: element.tagName.toLowerCase(),
                id: element.id || '',
                className: typeof element.className === 'string' ? element.className : '',
                pseudo,
                content: style.content,
                width: style.width,
                position: style.position,
                left: style.left,
                right: style.right
              };
            })
          ).filter(item => item.content !== 'none' && item.content !== 'normal' &&
            (item.width.endsWith('px') && Number.parseFloat(item.width) > viewportWidth));
          return {
            viewport: viewportWidth,
            document: document.documentElement.scrollWidth,
            html: { clientWidth: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth },
            body: { clientWidth: body.clientWidth, scrollWidth: body.scrollWidth, rectWidth: Math.round(body.getBoundingClientRect().width) },
            overflowing,
            scrollContainers,
            pseudoOverflow: pseudoOverflow.slice(0, 8)
          };
        });
        if (dimensions.document > dimensions.viewport + 2) {
          failures.push(viewport.label + ': ' + relative + ' overflows (' +
            dimensions.document + 'px document / ' + dimensions.viewport +
            'px viewport); elements: ' + JSON.stringify(dimensions.overflowing));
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
