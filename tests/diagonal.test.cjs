const test = require('node:test');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
const {chromium} = require('playwright');

test('Diagonal play keeps separate saves, previews Links and respects Swipe line boundaries', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({viewport: {width: 375, height: 720}, reducedMotion: 'reduce'});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(pathToFileURL(resolve(__dirname, '../index.html')).href);
    const previous = 'game:7,5,3,12,5';
    const current = 'game:diagonal:7,5,3,12,5';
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
    const links = page.locator('#tile-box line:not(.bridge)');
    await load([['a', 0], ['b', 1], ['e', 1], ['f', 0]]);
    assert.equal(await links.count(), 2);
    assert.equal(await page.locator('.bridge').count(), 1);
    await load([['a', 0], ['b', 0], ['e', 0], ['f', 0]]);
    assert.equal(await links.count(), 4);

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

    await load([['a', 0], ['k', 0]]);
    await move(1, 1);
    await page.mouse.down();
    // A diagonal drag of 0.34 cell widths crosses the physical commit threshold.
    await move(1.24, 1.24);
    // Both circles move together, so the gap stays open.
    assert.equal(await links.count(), 0);
    await move(1, 1);
    await page.mouse.up();
    assert.equal(await page.locator('.tile').count(), 2);

    await load([['a', 0], ['g', 0]]);
    await move(1, 1);
    await page.mouse.down();
    await move(1.24, 1.24);
    assert.equal(await links.count(), 1);
    await move(1, 1);
    assert.equal(await links.count(), 0);
    await page.mouse.up();
    await swipe(1, 1, 1, 1);
    await page.reload();
    assert.equal(await page.locator('.tile[data-cell="f"]').count(), 1);
    assert.equal(await page.locator('line[x1="1.5"][y1="1.5"][x2="2.5"][y2="1.5"]').count(), 1);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), previous), '{"best":99}');
    assert.deepEqual(errors, []);
});
