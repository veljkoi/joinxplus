const freeze = false;
const swipeThreshold = 0.3;
const firstBadgeSize = 7;

function centralCell(group) {
    const row = group.reduce((sum, cell) => sum + cell.row, 0) / group.length;
    const column = group.reduce((sum, cell) => sum + cell.column, 0) / group.length;
    const distance = cell => (cell.row - row) ** 2 + (cell.column - column) ** 2;
    return group.reduce((best, cell) => distance(cell) < distance(best) ? cell : best);
}

const gameRules = {
    rows: 7,
    columns: 5,
    colorCount: 3,
    minimumGroupSize: 12,
    scoreHitsPerLevel: 5,
    difficultySteps: 8
};

// Keep the original color indices for saved games and the recorded demo.
const tilePalette = [
    {color: '#7ce9c2', mark: '●'},
    {color: '#ffc66d', mark: '▲'},
    {color: '#b9a7ff', mark: '◆'},
    {color: '#9fdb6f', mark: '■'},
    {color: '#ff91a5', mark: '✦'},
    {color: '#7cd9ff', mark: '✚'},
    {color: '#f499d7', mark: '✕'},
    {color: '#ff9a76', mark: '○'}
];
// Clockwise order matches the eight sectors of atan2 in screen coordinates.
const directions = {
    r: [0, 1], dr: [1, 1], d: [1, 0], dl: [1, -1],
    l: [0, -1], ul: [-1, -1], u: [-1, 0], ur: [-1, 1]
};
const compass = Object.keys(directions);

function validateGameRules(rules) {
    const bounds = {
        rows: [4, 16],
        columns: [4, 8],
        colorCount: [1, tilePalette.length],
        minimumGroupSize: [1, rules.rows * rules.columns],
        scoreHitsPerLevel: [1, Number.MAX_SAFE_INTEGER],
        difficultySteps: [2, Number.MAX_SAFE_INTEGER]
    };

    for (const [name, [min, max]] of Object.entries(bounds)) {
        const value = rules[name];
        if (!Number.isInteger(value) || value < min || value > max) {
            throw new RangeError(`${name} must be an integer from ${min} through ${max} (received ${value}).`);
        }
    }
    if (rules.difficultySteps % 2 !== 0) {
        throw new RangeError('difficultySteps must be even so the middle level has equal odds.');
    }
}

class Game {
    constructor(rules) {
        this.rules = rules;
        const {rows, columns, colorCount, minimumGroupSize, scoreHitsPerLevel} = rules;
        this.storageKey = 'game:diagonal:' + [rows, columns, colorCount, minimumGroupSize, scoreHitsPerLevel].join(',');
        this.grid = document.getElementById('grid');
        this.tileBox = document.getElementById('tile-box');

        this.scoreBox = document.getElementById('score-box');
        this.scoreDisplay = document.getElementById('score');
        this.bestDisplay = document.getElementById('best');

        this.newGameButton = document.getElementById('new-game');
        this.demoButton = document.getElementById('demo-game');
        this.stopDemoButton = document.getElementById('stop-demo-game');

        this.gameOverBox = document.getElementById('game-over-box');

        this.demoBox = document.getElementById('demo-box');
        this.demo = null;
        this.landscapeMobile = window.matchMedia('(orientation: landscape) and (pointer: coarse)');

        // Mapping tiles to cells
        this.tiles;

        this.score;
        // Count each scoring swipe once.
        this.scoreHits;
        // The best score ever
        this.best = 0;
        // game-over flag
        this.gameOver;
        this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

        this.demo = new Demo(this);

        this.createGrid();
        document.getElementById('minimum-group-size').textContent = minimumGroupSize;
        this.reset();
        this.restoreState();
        this.bindEvents();
    }

    createGrid() {
        const {rows, columns} = this.rules;
        const playArea = document.getElementById('play-area');
        playArea.style.setProperty('--rows', rows);
        playArea.style.setProperty('--columns', columns);

        this.cells = {};
        this.board = Array.from({length: rows}, (_, row) =>
            Array.from({length: columns}, (_, column) => {
                // The old keys name the upper-left 4 × 4 cells in any ruleset.
                const key = row < 4 && column < 4
                    ? 'abcdefghijklmnop'[row * 4 + column]
                    : `cell-${row}-${column}`;
                const cell = {key, row, column};
                this.cells[key] = cell;
                const element = document.createElement('div');
                element.className = 'cell';
                element.dataset.cell = key;
                this.grid.appendChild(element);
                return cell;
            })
        );
    }

    /**
     * Reset all properties to its default values
     * @returns {undefined}
     */
    reset() {
        cancelAnimationFrame(this.slideFrame);
        this.slideFrame = null;
        this.drag = null;
        this.queuedMove = null;
        this.clearAnimation = null;
        this.gameOverBox.classList.remove('game-over');
        this.demoBox.classList.add('hidden');

        while (this.tileBox.firstChild) {
            this.tileBox.removeChild(this.tileBox.firstChild);
        }

        this.links = new LinkLayer(this.tileBox, this.board);
        this.tiles = Object.fromEntries(Object.keys(this.cells).map(key => [key, null]));

        this.score = 0;
        this.updateScoreDisplay();
        this.gameOver = false;
        this.scoreHits = 0;
    }

    readSave() {
        try {
            return JSON.parse(localStorage.getItem(this.storageKey)) || {};
        } catch {
            return {};
        }
    }

    restoreState() {
        const {tiles, gameOver, score, best, scoreHits} = this.readSave();
        if (Array.isArray(tiles)) {
            for (const tile of tiles) {
                if (tile && Object.hasOwn(this.cells, tile.cell) && this.tiles[tile.cell] === null &&
                    Number.isInteger(tile.color) && tile.color >= 0 && tile.color < this.rules.colorCount) {
                    this.tiles[tile.cell] = new Tile(this.cells[tile.cell], tile.color, this.tileBox);
                }
            }
        }
        this.best = Number.isSafeInteger(best) && best >= 0 ? best : 0;
        this.bestDisplay.textContent = this.best;
        this.score = Number.isSafeInteger(score) && score >= 0 ? score : 0;
        this.scoreHits = Number.isSafeInteger(scoreHits) && scoreHits >= 0 ? scoreHits : 0;
        this.gameOver = gameOver === true;
        this.renderGroups();
        this.gameOverBox.classList.toggle('game-over', this.gameOver);
        this.updateScoreDisplay();
    }

    restoreStateBest() {
        const {best} = this.readSave();
        this.best = Number.isSafeInteger(best) && best >= 0 ? best : 0;
        this.bestDisplay.textContent = this.best;
    }

    saveState() {
        if (this.demo.running) {
            return;
        }
        const tiles = [];
        for (const tile of Object.values(this.tiles)) {
            if (tile) {
                tiles.push({cell: tile.cell.key, color: tile.color});
            }
        }
        localStorage.setItem(this.storageKey, JSON.stringify({
            tiles,
            score: this.score,
            best: this.best,
            gameOver: this.gameOver,
            scoreHits: this.scoreHits
        }));
    }

    /**
     * Bind DOM events
     * @returns {undefined}
     */
    bindEvents() {
        this.landscapeMobile.addEventListener('change', () => {
            this.cancelDrag();
            this.queuedMove = null;
        });

        // NEW GAME button
        this.newGameButton.onclick = () => {
            this.newGame();
        };

        // DEMO button
        this.demoButton.onclick = () => {
            this.demo.start();
        };

        // STOP DEMO button
        this.stopDemoButton.onclick = () => {
            this.demo.stop();
            this.reset();
            this.restoreState();
        };

        this.grid.addEventListener('pointerdown', event => this.startDrag(event));
        this.grid.addEventListener('pointermove', event => this.updateDrag(event));
        this.grid.addEventListener('pointerup', event => this.endDrag(event));
        this.grid.addEventListener('lostpointercapture', event => {
            if (this.drag?.id === event.pointerId) this.cancelDrag();
        });
        window.addEventListener('blur', () => this.cancelDrag());
    }

    /**
     * Start new game
     * @returns {undefined}
     */
    newGame() {
        if (this.demo.running) {
            this.demo.stop();
            this.reset();
            this.restoreStateBest();
        } else {
            this.reset();
        }

        this.saveState();
    }

    startDrag(event) {
        const key = event.target.dataset.cell;
        if (!key || event.button !== 0 || this.drag || this.queuedMove || this.clearAnimation ||
            this.gameOver || this.demo.running || this.landscapeMobile.matches) return;

        this.grid.setPointerCapture(event.pointerId);
        this.drag = {
            id: event.pointerId, key, x: event.clientX, y: event.clientY,
            start: event.timeStamp, size: this.cellSize()
        };
    }

    cellSize() {
        return this.grid.getBoundingClientRect().width / this.rules.columns;
    }

    updateDrag(event) {
        const drag = this.drag;
        if (!drag || event.pointerId !== drag.id) return;
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (drag.axis === undefined) {
            if (Math.hypot(dx, dy) < 10) return;
            drag.axis = (Math.round(Math.atan2(dy, dx) * 4 / Math.PI) + 8) % 8;
        }

        const [row, column] = directions[compass[drag.axis]];
        const length = Math.hypot(row, column);
        const delta = (dx * column + dy * row) / length;
        drag.distance = Math.abs(delta);
        drag.direction = compass[(drag.axis + (delta < 0 ? 4 : 0)) % 8];
        // A release can arrive without a corresponding move. Animate from the
        // last preview rather than jumping straight to the release coordinates.
        if (event.type === 'pointermove') this.previewDrag();
    }

    previewDrag() {
        const drag = this.drag;
        if (!drag?.direction || this.slideFrame !== null) return;
        if (drag.slide?.direction !== drag.direction) {
            this.discardPreview();
            drag.slide = this.planSlide(drag.key, drag.direction);
        }
        const fraction = Math.min(1, drag.distance / (drag.size * drag.slide.step));
        const progress = drag.slide.incoming ? fraction : (this.reducedMotion.matches ? 0 : fraction * 0.1);
        this.positionSlide(drag.slide, progress);
        if (drag.slide.incoming) this.previewBadges(drag.slide, drag.distance >= drag.size * swipeThreshold);
    }

    previewBadges(slide, active) {
        if (slide.previewing === active) return;
        slide.previewing = active;
        if (!active) {
            this.renderGroups();
            return;
        }

        // Moves are ordered from the gap back to the hidden incoming tile.
        const projected = {...this.tiles};
        for (const {tile, target} of slide.moves) {
            if (tile === slide.incoming) continue;
            projected[tile.cell.key] = null;
            projected[target.key] = tile;
        }
        this.renderGroups(projected);
    }

    discardPreview() {
        const slide = this.drag?.slide;
        if (slide) {
            this.positionSlide(slide, 0);
            this.previewBadges(slide, false);
            slide.incoming?.element.remove();
        }
    }

    cancelDrag() {
        this.discardPreview();
        this.drag = null;
    }

    endDrag(event) {
        if (event.pointerId !== this.drag?.id) return;
        this.updateDrag(event);
        const drag = this.drag;
        if (drag.slide && drag.slide.direction !== drag.direction) {
            this.discardPreview();
            drag.slide = null;
        }
        this.drag = null;
        if (!drag.direction) return;

        const elapsed = event.timeStamp - drag.start;
        const flick = drag.distance >= 10 && elapsed <= 180 && drag.distance >= elapsed * 0.5;
        const commit = drag.distance >= drag.size * swipeThreshold || flick;
        if (this.slideFrame !== null) {
            if (commit) this.queuedMove = {key: drag.key, direction: drag.direction};
        } else if (!drag.slide) {
            if (commit) this.moveTiles(drag.key, drag.direction);
        } else if (commit && drag.slide.incoming) {
            this.commitSlide(drag.slide);
        } else {
            this.previewBadges(drag.slide, false);
            this.settle(drag.slide, () => drag.slide.incoming?.element.remove());
        }
    }

    // Scan from the leading edge. Only tiles behind the first gap can advance.
    planSlide(key, direction) {
        const [dy, dx] = directions[direction];
        let end = this.cells[key];
        while (this.board[end.row + dy]?.[end.column + dx]) {
            end = this.board[end.row + dy][end.column + dx];
        }
        const cells = [];
        for (let cell = end; cell; cell = this.board[cell.row - dy]?.[cell.column - dx]) {
            cells.push(cell);
        }
        const gap = cells.findIndex(cell => !this.tiles[cell.key]);
        const slide = {direction, dx, dy, step: Math.hypot(dx, dy), moves: [], previewing: false, progress: 0, size: this.cellSize()};
        if (cells.length < 2) return slide;
        if (gap === -1) {
            // A full line resists dragging and has no destination cells.
            slide.moves = cells.map(cell => ({tile: this.tiles[cell.key]}));
            return slide;
        }
        for (let i = gap + 1; i < cells.length; i++) {
            const tile = this.tiles[cells[i].key];
            if (tile) slide.moves.push({tile, target: cells[i - 1]});
        }
        const target = cells.at(-1);
        const origin = {row: target.row - dy, column: target.column - dx};
        slide.incoming = new Tile(origin, null, this.tileBox);
        slide.moves.push({tile: slide.incoming, target});
        return slide;
    }

    positionSlide(slide, progress) {
        slide.progress = progress;
        const distance = slide.size * progress;
        const offset = distance ? `${slide.dx * distance}px ${slide.dy * distance}px` : '';
        for (const {tile} of slide.moves) {
            tile.element.style.translate = offset;
            tile.x = tile.cell.column + slide.dx * progress;
            tile.y = tile.cell.row + slide.dy * progress;
        }
        this.links.position();
    }

    moveTiles(key, direction) {
        if (this.landscapeMobile.matches || this.gameOver || this.clearAnimation || this.slideFrame !== null) return;
        const slide = this.planSlide(key, direction);
        if (slide.incoming) this.commitSlide(slide);
    }

    commitSlide(slide, color = this.generateRandomColor()) {
        slide.incoming.reveal(color);
        for (const {tile, target} of slide.moves) {
            if (tile !== slide.incoming) this.tiles[tile.cell.key] = null;
            this.tiles[target.key] = tile;
            tile.move(target);
        }
        // Keep scoring Links attached until the numbered circles disappear.
        this.links.render(this.tiles);
        const hit = this.checkJoinedGroups(slide.moves.map(move => move.target));
        // Persist the complete turn immediately, even if the page closes mid-slide.
        this.gameOver = Object.values(this.tiles).every(Boolean);
        this.saveState();
        // Destinations are now the base positions. Offset back to the preview.
        slide.progress -= 1;
        this.settle(slide, () => {
            this.gameOverBox.classList.toggle('game-over', this.gameOver);
            this.renderBadges(this.tiles, true);
            if (hit) this.showHit(hit);
        });
    }

    settle(slide, finish) {
        const from = slide.progress;
        const duration = slide.incoming ? 200 * Math.abs(from) : 130;
        const start = performance.now();
        const frame = now => {
            const t = duration && !this.reducedMotion.matches
                ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
            if (t < 1) {
                const eased = t * t * (3 - 2 * t);
                this.positionSlide(slide, from * (1 - eased));
                this.slideFrame = requestAnimationFrame(frame);
                return;
            }
            this.positionSlide(slide, 0);
            this.slideFrame = null;
            finish();
            this.resumeInput();
        };
        frame(start);
    }

    resumeInput() {
        if (this.clearAnimation) {
            this.cancelDrag();
            return;
        }
        const queued = this.queuedMove;
        this.queuedMove = null;
        if (queued) this.moveTiles(queued.key, queued.direction);
        else this.previewDrag();
    }

    generateRandomColor() {
        const {colorCount, scoreHitsPerLevel, difficultySteps} = this.rules;
        const level = Math.min(difficultySteps, Math.floor(this.scoreHits / scoreHitsPerLevel));
        const midpoint = difficultySteps / 2;
        const bias = (level - midpoint) / midpoint;
        const counts = Array(colorCount).fill(0);
        for (const tile of Object.values(this.tiles)) {
            if (tile) {
                counts[tile.color]++;
            }
        }

        const maxCount = Math.max(...counts);
        // The base weight keeps every color eligible at the strongest bias.
        const weights = counts.map(count => 2 + (bias < 0 ? count : maxCount - count));
        const totalWeight = weights.reduce((total, weight) => total + weight, 0);
        const weightedShare = Math.abs(bias);
        const uniformContribution = (1 - weightedShare) / colorCount;
        const draw = Math.random();
        let boundary = 0;
        for (let color = 0; color < colorCount - 1; color++) {
            boundary += uniformContribution + weightedShare * (weights[color] / totalWeight);
            if (draw < boundary) {
                return color;
            }
        }
        return colorCount - 1;
    }

    *joinedGroups(tiles, cells) {
        const visited = new Set();

        for (const cell of cells) {
            if (!tiles[cell.key] || visited.has(cell)) {
                continue;
            }
            const color = tiles[cell.key].color;
            const group = [cell];
            visited.add(cell);
            for (const current of group) {
                for (const [rowStep, columnStep] of Object.values(directions)) {
                    const neighbor = this.board[current.row + rowStep]?.[current.column + columnStep];
                    if (neighbor && !visited.has(neighbor) && tiles[neighbor.key]?.color === color) {
                        group.push(neighbor);
                        visited.add(neighbor);
                    }
                }
            }

            yield group;
        }
    }

    renderGroups(tiles = this.tiles) {
        this.links.render(tiles);
        this.renderBadges(tiles);
    }

    renderBadges(tiles, animateGrowth = false) {
        const preview = tiles !== this.tiles;
        for (const badge of this.tileBox.querySelectorAll('.group-badge')) badge.remove();

        for (const group of this.joinedGroups(tiles, Object.values(this.cells))) {
            const size = group.length;
            const members = group.map(cell => tiles[cell.key]);
            // Compare with the largest contributing group, even if its center moved.
            const grew = animateGrowth && members.every(tile => (tile.groupSize ?? 0) < size);
            if (!preview) {
                for (const tile of members) tile.groupSize = size;
            }
            if (size < firstBadgeSize) continue;

            const badge = document.createElement('span');
            badge.className = 'group-badge';
            badge.textContent = size;
            if (preview) {
                if (size >= this.rules.minimumGroupSize) badge.classList.add('scoring');
            } else if (size === this.rules.minimumGroupSize - 1) {
                badge.classList.add('breathing');
            } else if (grew) {
                badge.classList.add('growing');
            }
            tiles[centralCell(group).key].element.appendChild(badge);
        }
    }

    checkJoinedGroups(movedCells) {
        const removedTiles = [];
        let points = 0;
        for (const group of this.joinedGroups(this.tiles, movedCells)) {
            if (group.length >= this.rules.minimumGroupSize) {
                points += group.length * (group.length + 1) / 2;
                // Order the point labels from left to right, top to bottom.
                group.sort((first, second) => first.row - second.row || first.column - second.column);
                group.forEach(({key}, index) => {
                    removedTiles.push({element: this.tiles[key].element, number: index + 1});
                    this.tiles[key] = null;
                });
            }
        }

        if (!removedTiles.length) return;
        this.score += points;
        this.scoreHits++;
        if (!this.demo.running) this.best = Math.max(this.best, this.score);
        return {points, removedTiles};
    }

    showHit({points, removedTiles}) {
        this.updateScoreDisplay(points);
        for (const {element, number} of removedTiles) {
            element.firstChild.textContent = number;
            element.classList.add(freeze ? 'tile-joinedf' : 'tile-joined');
        }
        // All group members pop together. Wait for CSS to finish, including
        // its numbering delay. Reduced motion still needs time to read numbers.
        const pop = removedTiles[0].element.firstChild.getAnimations()
            .find(animation => animation.animationName?.startsWith("pop"));
        const done = pop ? pop.finished : new Promise(resolve => setTimeout(resolve, 650));
        this.clearAnimation = done;
        const complete = () => {
            if (this.clearAnimation !== done) return;
            if (!freeze) removedTiles.forEach(({element}) => element.remove());
            this.links.render(this.tiles, false);
            this.clearAnimation = null;
            this.resumeInput();
        };
        done.then(complete, complete);
    }

    /**
     * Update Score and Best displays
     * @param {Number} addedScore New score to add
     * @returns {undefined}
     */
    updateScoreDisplay(addedScore) {
        this.scoreDisplay.textContent = this.score;

        if (addedScore) {
            const element = document.createElement('div');
            element.classList.add('new-score');
            element.addEventListener('animationend', () => element.remove(), {once: true});
            if (freeze) {
                element.classList.add('freeze');
            }
            element.textContent = '+' + addedScore;
            this.scoreDisplay.appendChild(element);
        }

        this.bestDisplay.textContent = this.best;
    }
}

// Connectivity is computed on cells. Link endpoints follow the actual circles
// while the preview shows the connections of their projected destinations.
class LinkLayer {
    constructor(container, board) {
        this.board = board;
        this.cells = board.flat();
        this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        this.svg.setAttribute('viewBox', `0 0 ${board[0].length} ${board.length}`);
        this.svg.setAttribute('aria-hidden', 'true');
        this.upper = document.createElementNS(this.svg.namespaceURI, 'g');
        this.svg.append(this.upper);
        container.append(this.svg);
        this.lines = new Map();
    }

    render(tiles, animateRemoval = true) {
        const next = new Map();
        const at = (r, c) => tiles[this.board[r]?.[c]?.key];
        const connect = (a, b, bridge) => {
            const key = a.id + '-' + b.id;
            let link = this.lines.get(key);
            if (!link) {
                const line = document.createElementNS(this.svg.namespaceURI, 'line');
                line.setAttribute('stroke', tilePalette[a.color].color);
                link = {a, b, line};
                if (!bridge) this.svg.insertBefore(line, this.upper);
            }
            if (bridge && !link.gap) {
                link.gap = document.createElementNS(this.svg.namespaceURI, 'line');
                link.gap.setAttribute('class', 'bridge');
                this.upper.append(link.gap, link.line);
            } else if (!bridge && link.gap) {
                this.svg.insertBefore(link.line, this.upper);
                link.gap.remove();
                link.gap = null;
            }
            next.set(key, link);
        };
        // Draw each pair once. The down-right diagonal passes over the other.
        for (const [dy, dx] of [directions.r, directions.d, directions.dl, directions.dr]) {
            for (const {row, column, key} of this.cells) {
                const a = tiles[key];
                const b = at(row + dy, column + dx);
                if (!a || a.color !== b?.color) continue;
                if (!dx || !dy) {
                    connect(a, b, false);
                    continue;
                }
                const side = at(row, column + dx);
                const below = at(row + dy, column);
                if (side?.color === a.color || below?.color === a.color) continue;
                connect(a, b, dx > 0 && side && side.color === below?.color);
            }
        }
        for (const [key, {line, gap}] of this.lines) {
            if (next.has(key)) continue;
            gap?.remove();
            if (animateRemoval && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
                const fade = line.animate({opacity: [1, 0]}, 120);
                fade.onfinish = () => line.remove();
            } else {
                line.remove();
            }
        }
        this.lines = next;
        this.position();
    }

    position() {
        for (const {a, b, line, gap} of this.lines.values()) {
            for (const node of gap ? [gap, line] : [line]) {
                node.setAttribute('x1', a.x + 0.5);
                node.setAttribute('y1', a.y + 0.5);
                node.setAttribute('x2', b.x + 0.5);
                node.setAttribute('y2', b.y + 0.5);
            }
        }
    }
}

class Tile {
    static nextId = 0;
    id = Tile.nextId++;

    constructor(cell, color, tileBox) {
        this.element = document.createElement('div');
        this.element.className = 'tile';
        this.inner = document.createElement('div');
        this.inner.className = 'tile-inner';
        this.element.appendChild(this.inner);
        this.move(cell);
        if (color !== null) this.reveal(color);
        tileBox.appendChild(this.element);
    }

    reveal(color) {
        this.color = color;
        this.element.style.setProperty('--tile-color', tilePalette[color].color);
        this.inner.dataset.mark = tilePalette[color].mark;
    }

    move(cell) {
        this.cell = cell;
        this.x = cell.column;
        this.y = cell.row;
        if (cell.key) this.element.dataset.cell = cell.key;
        this.element.style.setProperty('--row', cell.row);
        this.element.style.setProperty('--column', cell.column);
    }
}

try {
    validateGameRules(gameRules);
} catch (error) {
    const message = document.getElementById('configuration-error');
    message.textContent = error.message;
    message.classList.remove('hidden');
    throw error;
}
new Game(gameRules);
