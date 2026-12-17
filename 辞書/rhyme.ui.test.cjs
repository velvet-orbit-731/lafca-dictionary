'use strict';
const assert = require('node:assert/strict'),
  path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.LAFCA_PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.LAFCA_CHROME_PATH ? { executablePath: process.env.LAFCA_CHROME_PATH } : {}),
  });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 1000 } })).newPage(),
      errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(pathToFileURL(path.join(__dirname, 'ラフカ語辞書.html')).href);
    const heads = () => page.locator('.entry h2').allTextContents();
    const note = (head) =>
      page
        .locator('.entry', { has: page.locator('h2', { hasText: new RegExp('^' + head + '$') }) })
        .locator('.rhyme-forms')
        .textContent();
    const scopeDisabled = () =>
      page.locator('input[name=scope]').evaluateAll((list) => list.every((i) => i.disabled));

    // 完全韻：対象の選択は使わず、韻を踏む語形を示す。
    await page.check('input[name=scope][value=trans]');
    await page.check('input[name=mode][value=rhyme]');
    assert.ok(await scopeDisabled());
    assert.ok(!(await page.locator('#useinfl').isDisabled()));
    await page.fill('#query', 'tonn');
    assert.ok((await heads()).includes('conn'));
    assert.ok(!(await heads()).includes('tonn'), '同じ語形は出さない');
    assert.equal(await note('conn'), '韻を踏む語形：conn');
    // 語末の鼻音・流音の重子音は単子音と踏む。
    await page.fill('#query', 'firr');
    assert.ok((await heads()).includes('čir'));
    assert.equal(await note('čir'), '韻を踏む語形：čir');
    // 語形を含めると、変化形で韻を踏む項目も出る。
    await page.fill('#query', 'läger');
    assert.match(await note('fäq'), /fäger（単数与格）/);
    await page.uncheck('#useinfl');
    assert.ok(!(await heads()).includes('fäq'));
    await page.check('#useinfl');
    // 不完全韻は、交替する母音の組だけ。
    await page.check('input[name=mode][value=nearRhyme]');
    await page.fill('#query', 'herš');
    assert.ok((await heads()).includes('haršen'));
    assert.match(await note('haršen'), /harš/);
    await page.fill('#query', 'tonn');
    assert.ok(!(await heads()).includes('conn'));
    // ほかの方式に戻すと、対象の選択が使えるようになる。
    await page.check('input[name=mode][value=partial]');
    assert.ok(!(await scopeDisabled()));
    assert.equal(await page.locator('.rhyme-forms').count(), 0);
    assert.deepEqual(errors, []);
    console.log('rhyme UI tests passed');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
