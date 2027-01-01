# JOIN12+

Swipe rows, columns or diagonals to join matching tiles. Join at least 12 tiles to score. Play in portrait on a phone or tablet, or play on desktop.

https://veljkoi.github.io/game5plus/

## Browser tests

With Node.js installed, run these commands from the project root. The tests cover diagonal swipes, Links, saved games and the full Demo in Chromium. The suite takes about a minute.

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node --test tests/*.test.cjs
```
