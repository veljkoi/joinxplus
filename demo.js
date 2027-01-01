// A diagonal selects a [row, column] starting cell. A null color cancels the preview.
const demoMoves = [
    ['d', 0, 0, 'Swipe a column down.'],
    ['d', 1, 0], ['d', 2, 0], ['d', 3, 0], ['d', 4, 0],
    ['r', 1, 0, 'Swipe a row to the right.'],
    ['r', 1, 0], ['r', 1, 0], ['r', 1, 0], ['r', 1, 0],
    ['r', 2, 1, 'Matching tiles join only along shared edges.'],
    ['l', 2, 0], ['l', 2, 1], ['l', 4, 0],
    ['ul', [4, 4], null, 'Swipe up-left to preview 12. Drag back to cancel.', true],
    ['ul', [4, 4], 1, 'Swipe up-left to join 12 for 78 points.', true],

    // Leave one row between two groups until a new tile bridges them.
    ['r', 6, 2, 'Cleared tiles make room for more.'],
    ['r', 6, 2], ['r', 6, 2], ['r', 6, 2], ['r', 6, 2],
    ['r', 5, 2], ['r', 5, 2], ['r', 5, 2], ['r', 5, 2], ['r', 5, 2],
    ['l', 3, 2, 'Build two groups to join together.'],
    ['l', 3, 2], ['l', 3, 2], ['l', 3, 2], ['l', 3, 2],
    ['r', 4, 2, 'A new tile joins 16 for 136 points!', true],

    // Fill the remaining spaces in alternating bands of color.
    ...[0, 2, 1, 0, 2, 1, 0].flatMap((color, row) => {
        const spaces = [5, 5, 3, 5, 4, 5, 5][row];
        const hints = ['Each swipe adds one tile.', '', '', 'Keep clearing groups to make space.',
            '', '', 'A full grid ends the game.'];
        return Array.from({length: spaces}, (_, i) => ['r', row, color, i === 0 && hints[row]]);
    })
];

class Demo {
    constructor(game) {
        this.game = game;
        this.running = false;
        this.hand = document.getElementById('swipe');
        this.hint = document.getElementById('demo-hint');
        const {rows, columns, colorCount, minimumGroupSize, scoreHitsPerLevel, difficultySteps} = game.rules;
        game.demoButton.classList.toggle('hidden', !(rows === 7 && columns === 5 &&
            colorCount === 3 && minimumGroupSize === 12 && scoreHitsPerLevel === 5 && difficultySteps === 8));
        document.getElementById('replay').onclick = () => this.start();
    }

    setActive(active) {
        this.running = active;
        this.game.demoButton.classList.toggle('hidden', active);
        this.game.stopDemoButton.classList.toggle('hidden', !active);
        this.game.demoBox.classList.toggle('hidden', !active);
        this.game.scoreBox.classList.toggle('demo', active);
        this.hint.classList.toggle('hidden', !active);
        document.getElementById('rules').classList.toggle('hidden', active);
        document.getElementById('replay').classList.add('hidden');
        this.game.stopDemoButton.textContent = 'Stop demo';
    }

    start() {
        this.game.reset();
        this.setActive(true);
        this.index = 0;
        this.beginSwipe();
    }

    stop() {
        cancelAnimationFrame(this.frame);
        this.setActive(false);
    }

    beginSwipe() {
        const [direction, line, color, hint, lesson] = demoMoves[this.index];
        if (hint) this.hint.textContent = hint;
        const game = this.game;
        const [dy, dx] = directions[direction];
        const [row, column] = Array.isArray(line) ? line : dx ? [line, 2] : [3, line];
        const slide = game.planSlide(game.board[row][column].key, direction);
        const duration = lesson ? 1000 : this.index < 6 ? 1500 : 720;
        const hold = lesson ? 2000 : 0;
        const release = duration * 0.7 + hold + (color === null ? 650 : 0);
        let elapsed = 0;
        let previous = performance.now();
        let committed = false;

        const animate = now => {
            const delta = now - previous;
            previous = now;
            this.frame = requestAnimationFrame(animate);
            if (game.landscapeMobile.matches || document.hidden) return;
            elapsed += Math.min(100, delta);
            if (elapsed < release) {
                const forward = (elapsed / duration - 0.16) / 0.54;
                const backward = (release - elapsed) / 650;
                let progress = Math.max(0, Math.min(1, forward, color === null ? backward : 1));
                if (game.reducedMotion.matches) progress = progress >= 0.5 ? 1 : 0;
                game.positionSlide(slide, progress * 0.8);
                game.previewBadges(slide, slide.progress * slide.step >= swipeThreshold);
                this.hand.style.setProperty('--x', column + dx * slide.progress);
                this.hand.style.setProperty('--y', row + dy * slide.progress);
                this.hand.style.opacity = Math.min(0.88, elapsed / 100);
                this.hand.style.scale = game.reducedMotion.matches ? 1 : 1 - 0.1 * Math.min(1, elapsed / 120);
                return;
            }
            if (!committed) {
                committed = true;
                if (color === null) {
                    game.previewBadges(slide, false);
                    slide.incoming.element.remove();
                    game.positionSlide(slide, 0);
                } else {
                    game.commitSlide(slide, color);
                }
            }
            this.hand.style.opacity = Math.max(0, 0.88 - (elapsed - release) / 140);
            if (elapsed < release + (lesson ? 2000 : duration * 0.3) ||
                game.slideFrame !== null || game.clearAnimation) return;
            cancelAnimationFrame(this.frame);
            if (++this.index < demoMoves.length) {
                this.beginSwipe();
            } else {
                game.stopDemoButton.textContent = 'Back to game';
                document.getElementById('replay').classList.remove('hidden');
            }
        };
        this.frame = requestAnimationFrame(animate);
    }
}
