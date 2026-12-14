'use strict';
const assert = require('node:assert/strict'),
  path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.LAFCA_PLAYWRIGHT_MODULE || 'playwright');
const { mockOwner, login } = require('./editor-auth.test-helper.cjs');
(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.LAFCA_CHROME_PATH ? { executablePath: process.env.LAFCA_CHROME_PATH } : {}),
  });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } }),
      page = await context.newPage(),
      errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(pathToFileURL(path.join(__dirname, 'ラフカ語辞書.html')).href);
    const heads = () => page.locator('.entry h2').allTextContents();
    const shown = () => page.locator('.entry-head .kana').first().textContent();

    // 見出し語の横に読みを表示し、読みでも検索できる。
    await page.check('input[name=mode][value=exact]');
    await page.fill('#query', 'aralun');
    assert.deepEqual(await heads(), ['aralun']);
    assert.equal(await shown(), 'アーラルン');
    await page.fill('#query', 'アーラルン');
    assert.deepEqual(await heads(), ['aralun']);

    // 編集画面は保存済みの読みを示し、編集しても保つ。
    await page.goto(pathToFileURL(path.join(__dirname, 'ラフカ語辞書.html')).href);
    await mockOwner(page);
    await login(page);
    await page.check('input[name=mode][value=exact]');
    await page.fill('#query', 'aralun');
    await page
      .locator('.entry-edit-controls')
      .first()
      .getByRole('button', { name: '編集', exact: true })
      .click();
    assert.equal(await page.inputValue('#edit-kana'), 'アーラルン');
    await page.click('#save-draft');
    assert.ok(await page.locator('#entry-editor').isHidden());
    assert.equal(await shown(), 'アーラルン');

    // 新しい語は、見出しと品詞から規則どおりの読みを補う。手で入れた読みは保つ。
    await page.click('#add-entry');
    await page.fill('#edit-head', 'banala');
    await page.fill('#edit-meaning', '読みの検証');
    assert.equal(await page.inputValue('#edit-kana'), 'バナーラ');
    await page.fill('#edit-head', 'banalat');
    assert.equal(await page.inputValue('#edit-kana'), 'バナーラット');
    await page.selectOption('#edit-pos', '前置詞');
    assert.equal(await page.inputValue('#edit-kana'), 'バナラット');
    await page.fill('#edit-kana', 'バーナラット');
    await page.fill('#edit-head', 'banalot');
    assert.equal(await page.inputValue('#edit-kana'), 'バーナラット');
    // 読みを消すと、また自動で補う。
    await page.fill('#edit-kana', '');
    await page.fill('#edit-head', 'banalo');
    assert.equal(await page.inputValue('#edit-kana'), 'バナロ');
    // ひらがなは受け付けない。
    await page.fill('#edit-kana', 'ばなろ');
    await page.click('#save-draft');
    assert.match(await page.locator('#editor-error').textContent(), /カタカナ/);
    await page.fill('#edit-kana', '');
    await page.click('#save-draft');
    assert.ok(await page.locator('#entry-editor').isHidden());
    await page.fill('#query', 'banalo');
    assert.deepEqual(await heads(), ['banalo']);
    assert.equal(await shown(), 'バナロ');
    // 下書きは再読み込み後も読みを保つ。
    await page.reload();
    await login(page);
    await page.check('input[name=mode][value=exact]');
    await page.fill('#query', 'バナロ');
    assert.deepEqual(await heads(), ['banalo']);
    assert.deepEqual(errors, []);
    console.log('kana UI tests passed');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
