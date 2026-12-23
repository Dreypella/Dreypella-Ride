const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

function collectHtmlFiles(directory, results = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'qa') continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) collectHtmlFiles(fullPath, results);
    else if (entry.isFile() && entry.name.endsWith('.html')) results.push(fullPath);
  }
  return results;
}

test('all local page links point to existing website pages', async () => {
  const root = path.resolve(__dirname, '../..');
  const pages = collectHtmlFiles(root);
  const missing = [];

  for (const pageFile of pages) {
    const html = fs.readFileSync(pageFile, 'utf8').replace(/<script\b(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/gi, '');
    const hrefs = [...html.matchAll(/<a[^>]*href="([^"]+)"/gi), ...html.matchAll(/<a[^>]*href='([^']+)'/gi)].map(match => match[1]);

    for (const href of hrefs) {
      if (!href || href.startsWith('#') || /^(https?:|mailto:|tel:|javascript:|data:)/i.test(href)) continue;
      const pathname = decodeURIComponent(href.split(/[?#]/)[0]);
      if (!pathname) continue;
      const target = pathname.startsWith('/')
        ? path.resolve(root, '.' + pathname)
        : path.resolve(path.dirname(pageFile), pathname);
      if (!target.startsWith(root) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
        missing.push(path.relative(root, pageFile) + ' -> ' + href);
      }
    }
  }

  expect(missing, 'Broken local page links:\\n' + missing.join('\\n')).toEqual([]);
});


test('all local page assets point to existing files', async () => {
  const root = path.resolve(__dirname, '../..');
  const pages = collectHtmlFiles(root);
  const missing = [];

  for (const pageFile of pages) {
    const html = fs.readFileSync(pageFile, 'utf8').replace(/<script\b(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/gi, '');
    const references = [
      ...html.matchAll(/\b(?:src|href)="([^"]+)"/gi),
      ...html.matchAll(/\b(?:src|href)='([^']+)'/gi)
    ].map(match => match[1]);

    for (const reference of references) {
      if (!reference || reference.startsWith('#') || /^(https?:|mailto:|tel:|javascript:|data:)/i.test(reference)) continue;
      const pathname = decodeURIComponent(reference.split(/[?#]/)[0]);
      if (!pathname) continue;
      const target = pathname.startsWith('/')
        ? path.resolve(root, '.' + pathname)
        : path.resolve(path.dirname(pageFile), pathname);
      if (!target.startsWith(root) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
        missing.push(path.relative(root, pageFile) + ' -> ' + reference);
      }
    }
  }

  expect(missing, 'Missing local assets:\n' + missing.join('\n')).toEqual([]);
});

test('literal JavaScript page redirects point to implemented pages', async () => {
  const root = path.resolve(__dirname, '../..');
  const files = [];

  function collectScripts(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (['node_modules', '.git', 'qa', 'functions'].includes(entry.name)) continue;
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) collectScripts(fullPath);
      else if (entry.isFile() && entry.name.endsWith('.js')) files.push(fullPath);
    }
  }

  collectScripts(root);
  const missing = [];
  const redirectPattern = /(?:window\.)?location\.(?:href|replace)\s*(?:=|\()\s*["'`]([^"'`]+\.html(?:[?#][^"'`]*)?)/g;

  for (const scriptFile of files) {
    const source = fs.readFileSync(scriptFile, 'utf8');
    let match;
    while ((match = redirectPattern.exec(source))) {
      const destination = match[1];
      if (/^(https?:|\/)/i.test(destination)) continue;
      const pathname = destination.split(/[?#]/)[0];
      if (!pathname) continue;
      const target = path.resolve(path.dirname(scriptFile), pathname);
      if (!target.startsWith(root) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
        missing.push(path.relative(root, scriptFile) + ' -> ' + destination);
      }
    }
  }

  expect(missing, 'Missing JavaScript redirect targets:\n' + missing.join('\n')).toEqual([]);
});

test('every published HTML page responds without a 4xx or 5xx status', async ({ request }) => {
  const root = path.resolve(__dirname, '../..');
  const pages = collectHtmlFiles(root);
  const failures = [];

  for (const pageFile of pages) {
    const relative = path.relative(root, pageFile).split(path.sep).join('/');
    const response = await request.get('./' + relative, { failOnStatusCode: false });
    if (response.status() >= 400) failures.push(response.status() + ' ' + relative);
  }

  expect(failures, 'Pages returning HTTP errors:\\n' + failures.join('\\n')).toEqual([]);
});

test('homepage local links do not return 404/4xx/5xx', async ({ page, request }) => {
  await page.goto('./', { waitUntil: 'domcontentloaded' });

  const links = await page.locator('a[href]').evaluateAll(anchors =>
    [...new Set(
      anchors
        .map(a => a.href)
        .filter(href =>
          href.startsWith(window.location.origin) &&
          !href.startsWith('mailto:') &&
          !href.startsWith('tel:')
        )
    )]
  );

  const failures = [];
  for (const url of links) {
    try {
      const response = await request.get(url, { failOnStatusCode: false });
      if (response.status() >= 400) failures.push(`${response.status()} ${url}`);
    } catch (error) {
      failures.push(`REQUEST_FAILED ${url}`);
    }
  }
  expect(failures, `Broken local links:\\n${failures.join('\\n')}`).toEqual([]);
});
