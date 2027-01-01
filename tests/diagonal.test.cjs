const test = require('node:test');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
const {chromium} = require('playwright');

test('Four-way Joined groups keep separate saves and support diagonal Swipe lines', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({viewport: {width: 375, height: 720}, reducedMotion: 'reduce'});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(pathToFileURL(resolve(__dirname, '../index.html')).href);
    const previous = 'game:diagonal:7,5,3,12,5';
    const current = 'game:four-way:7,5,3,12,5';
    await page.evaluate(key => localStorage.setItem(key, '{"best":99}'), previous);
    await page.reload();
    assert.equal(await page.textContent('#best'), '0');

    async function load(tiles) {
        await page.evaluate(([key, tiles]) => {
            localStorage.setItem(key, JSON.stringify({tiles: tiles.map(([cell, color]) => ({cell, color}))}));
        }, [current, tiles]);
        await page.reload();
    }
    const grid = await page.locator('#grid').boundingBox();
    const size = grid.width / 5;
    const move = (row, column) => page.mouse.move(grid.x + (column + 0.5) * size, grid.y + (row + 0.5) * size);
    async function swipe(row, column, dy, dx) {
        await move(row, column);
        await page.mouse.down();
        await move(row + dy, column + dx);
        await page.mouse.up();
    }
    const guides = page.locator('#grid line');
    const badges = page.locator('.group-badge');
    // 28 horizontal, 30 vertical and 24 guides on each diagonal axis.
    assert.equal(await guides.count(), 106);
    await load(['a', 'b', 'c', 'e', 'f', 'g', 'l', 'cell-2-4', 'p', 'cell-3-4',
        'cell-4-2', 'cell-4-3'].map(key => [key, 0]));
    // Two groups of six touch at a corner after the bottom pair slides right.
    await swipe(4, 2, 0, 1);
    assert.equal(await page.textContent('#score'), '0');
    assert.equal(await badges.count(), 0);
    assert.equal(await guides.count(), 106);
    assert.equal(await page.locator('#tile-box line').count(), 0);

    // From the center, the four diagonal Swipe lines enter at the side edges.
    for (const [dy, dx, entry] of [
        [0, 1, 'm'], [0, -1, 'cell-3-4'], [1, 0, 'c'], [-1, 0, 'cell-6-2'],
        [1, 1, 'e'], [1, -1, 'cell-1-4'], [-1, 1, 'cell-5-0'], [-1, -1, 'cell-5-4']
    ]) {
        await page.click('#new-game');
        await swipe(3, 2, dy, dx);
        assert.equal(await page.locator('.tile').getAttribute('data-cell'), entry);
    }

    await load([]);
    await swipe(0, 0, 1, -1);
    assert.equal(await page.locator('.tile').count(), 0);
    await swipe(0, 1, 1, -1);
    assert.equal(await page.locator('.tile[data-cell="b"]').count(), 1);
    await swipe(0, 1, 1, -1);
    await swipe(1, 0, -1, 1);
    assert.equal(await page.locator('.tile').count(), 2);

    // A diagonal swipe brings a next to g, completing a group of seven.
    await load(['a', 'g', 'h', 'l', 'cell-2-4', 'cell-1-4', 'cell-0-4'].map(key => [key, 0]));
    assert.equal(await badges.count(), 0);
    await move(1, 1);
    await page.mouse.down();
    await move(1.24, 1.24);
    assert.deepEqual(await badges.allTextContents(), ['7']);
    assert.equal(await guides.count(), 106);
    await move(1, 1);
    assert.equal(await badges.count(), 0);
    await page.mouse.up();
    await swipe(1, 1, 1, 1);
    await page.reload();
    assert.equal(await page.locator('.tile[data-cell="f"]').count(), 1);
    assert.deepEqual(await badges.allTextContents(), ['7']);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), previous), '{"best":99}');
    assert.deepEqual(errors, []);
});
