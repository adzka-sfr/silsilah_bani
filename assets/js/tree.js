// Menggambar pohon keluarga dan menangani geser serta zoom.
import { ancestorsOf, descendantsOf, partnersOf } from './model.js';
import { layoutTree, CARD_W, CARD_H } from './layout.js';
import { avatar, esc, icon, lateTitle, lifeYears } from './util.js';

const MIN_SCALE = 0.12;
const MAX_SCALE = 1.8;

function elbow(x1, y1, busY, x2, y2) {
    if (Math.abs(x2 - x1) < 1) return `M${x1} ${y1}V${y2}`;
    const r = Math.min(14, Math.abs(x2 - x1) / 2, Math.abs(busY - y1), Math.abs(y2 - busY));
    const dir = x2 > x1 ? 1 : -1;
    return `M${x1} ${y1}V${busY - r}Q${x1} ${busY} ${x1 + r * dir} ${busY}H${x2 - r * dir}Q${x2} ${busY} ${x2} ${busY + r}V${y2}`;
}

export class TreeView {
    constructor({ viewport, world, rail, onSelect, onToggle }) {
        Object.assign(this, { viewport, world, rail, onSelect, onToggle });
        this.x = 0;
        this.y = 0;
        this.scale = 1;
        this.layout = null;
        this.bindGestures();
    }

    render(model, options) {
        this.model = model;
        this.layout = layoutTree(model, options);
        const { nodes, couples, links, toggles, width, height } = this.layout;

        const lines = [
            ...links.map((l) => `<path class="link" data-child="${l.child}" data-parents="${l.parents.join(',')}" d="${elbow(l.x1, l.y1, l.busY, l.x2, l.y2)}"/>`),
            ...couples.map((c) => {
                const cls = `couple ${c.status === 'cerai' ? 'divorced' : ''}`;
                const d = c.adjacent ? `M${c.x1} ${c.y}H${c.x2}` : `M${c.ax} ${c.bottom}v18H${c.bx}v-18`;
                const ring = c.adjacent ? `<g class="ring" transform="translate(${(c.x1 + c.x2) / 2} ${c.y})"><circle r="6" cx="-3"/><circle r="6" cx="3"/></g>` : '';
                return `<path class="${cls}" data-ids="${c.ids.join(',')}" d="${d}"/>${ring}`;
            }),
        ].join('');

        const cards = nodes.map((node) => {
            const p = model.people.get(node.id);
            const generation = model.generation.get(node.id);
            const sub = node.ref ? 'Lihat di cabang lain ↗' : lifeYears(p);
            return `<button type="button" class="card gen-${(generation - 1) % 6} ${p.deceased ? 'is-late' : ''} ${node.ref ? 'is-ref' : ''}"
                style="left:${node.x}px;top:${node.y}px;width:${CARD_W}px;height:${CARD_H}px" data-id="${p.id}" ${node.ref ? 'data-ref="1"' : ''}>
                ${avatar(p)}
                <span class="card-name">${p.deceased ? `<em>${lateTitle(p)}</em> ` : ''}${esc(p.name)}</span>
                <span class="card-sub">${esc(sub)}</span>
            </button>`;
        }).join('');

        const buttons = toggles.map((t) => `<button type="button" class="branch-toggle ${t.hidden ? 'is-closed' : ''}" style="left:${t.x}px;top:${t.y}px" data-head="${t.head}"
                aria-expanded="${!t.hidden}" aria-label="${t.hidden ? `Buka ${t.hidden} keturunan` : 'Tutup cabang ini'}">${t.hidden ? `${icon('plus')} ${t.hidden}` : icon('minus')}</button>`).join('');

        this.world.style.width = `${width}px`;
        this.world.style.height = `${height}px`;
        this.world.innerHTML = `<svg class="lines" width="${width}" height="${height}" aria-hidden="true">${lines}</svg>${cards}${buttons}`;
        this.rail.innerHTML = this.layout.rows.map(([gen, y]) => `<span data-y="${y}">Generasi ${gen}</span>`).join('');
        this.highlight(this.selected);
        this.apply();
    }

    apply() {
        this.world.style.transform = `translate(${this.x}px, ${this.y}px) scale(${this.scale})`;
        this.viewport.style.backgroundPosition = `${this.x}px ${this.y}px`;
        for (const label of this.rail.children) {
            label.style.transform = `translateY(${this.y + (Number(label.dataset.y) + CARD_H / 2) * this.scale}px)`;
        }
    }

    animate() {
        this.world.classList.add('animating');
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.world.classList.remove('animating'), 450);
    }

    // Tampilkan seluruh pohon; pada pohon besar, batasi agar tulisan masih terbaca.
    fit({ readable = false } = {}) {
        if (!this.layout?.nodes.length) return;
        const { width, height } = this.layout;
        const vw = this.viewport.clientWidth;
        const vh = this.viewport.clientHeight;
        if (!vw || !vh) return;
        const left = vw > 700 ? 110 : 16;
        const fitted = Math.min((vw - left - 70) / width, (vh - 90) / height, 1);
        this.scale = Math.max(fitted, readable ? (vw > 700 ? 0.55 : 0.45) : MIN_SCALE);
        const spare = vw - left - 60 - width * this.scale;
        if (spare >= 0) this.x = left + spare / 2;
        else {
            // Tidak muat: mulai dari leluhur tertua di tengah layar.
            const top = this.layout.nodes.reduce((a, b) => (b.y < a.y ? b : a));
            this.x = vw / 2 - (top.x + CARD_W / 2) * this.scale;
        }
        this.y = Math.max(28, (vh - height * this.scale) / 2);
        this.animate();
        this.apply();
    }

    zoom(factor, cx = this.viewport.clientWidth / 2, cy = this.viewport.clientHeight / 2) {
        const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, this.scale * factor));
        this.x = cx - ((cx - this.x) / this.scale) * next;
        this.y = cy - ((cy - this.y) / this.scale) * next;
        this.scale = next;
        this.apply();
    }

    center(id, { pulse = true, offsetX = 0, minScale = 0.75 } = {}) {
        const card = this.world.querySelector(`.card[data-id="${id}"]:not([data-ref])`);
        if (!card) return false;
        this.scale = Math.max(this.scale, minScale);
        this.x = (this.viewport.clientWidth - offsetX) / 2 - (card.offsetLeft + CARD_W / 2) * this.scale;
        this.y = this.viewport.clientHeight / 2 - (card.offsetTop + CARD_H / 2) * this.scale;
        this.animate();
        this.apply();
        if (pulse) {
            card.classList.remove('pulse');
            void card.offsetWidth;
            card.classList.add('pulse');
        }
        return true;
    }

    // Sorot garis keturunan orang terpilih, redupkan yang lain.
    highlight(id) {
        this.selected = id;
        const active = id && this.model?.people.has(id) && this.world.querySelector(`.card[data-id="${id}"]`);
        this.world.classList.toggle('has-selection', Boolean(active));
        if (!this.model) return;

        const up = active ? new Set(ancestorsOf(this.model, id).keys()) : new Set();
        const down = active ? descendantsOf(this.model, id) : new Set();
        const lit = new Set([...up, ...down, ...(active ? partnersOf(this.model, id) : [])]);

        for (const card of this.world.querySelectorAll('.card')) {
            const cardId = Number(card.dataset.id);
            card.classList.toggle('lit', lit.has(cardId));
            card.classList.toggle('selected', cardId === id);
        }
        for (const path of this.world.querySelectorAll('.link')) {
            const child = Number(path.dataset.child);
            const parents = path.dataset.parents.split(',').map(Number);
            path.classList.toggle('lit', (up.has(child) && parents.some((p) => up.has(p)))
                || (down.has(child) && parents.some((p) => p === id || down.has(p))));
        }
        for (const path of this.world.querySelectorAll('.couple')) {
            path.classList.toggle('lit', path.dataset.ids.split(',').map(Number).includes(id));
        }
        // Garis yang disorot digambar paling atas.
        const svg = this.world.querySelector('svg');
        for (const path of this.world.querySelectorAll('.link.lit')) svg?.append(path);
    }

    bindGestures() {
        const pointers = new Map();
        let moved = false;
        let last = null;
        const view = this.viewport;

        const state = () => {
            const [a, b] = [...pointers.values()];
            return b
                ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) }
                : { x: a.x, y: a.y, distance: 0 };
        };
        const local = (event) => {
            const box = view.getBoundingClientRect();
            return { x: event.clientX - box.left, y: event.clientY - box.top };
        };

        view.addEventListener('pointerdown', (event) => {
            if (event.button > 0) return;
            if (!pointers.size) moved = false;
            pointers.set(event.pointerId, local(event));
            last = state();
            this.world.classList.remove('animating');
        });
        view.addEventListener('pointermove', (event) => {
            if (!pointers.has(event.pointerId)) return;
            pointers.set(event.pointerId, local(event));
            const now = state();
            if (!moved && pointers.size === 1 && Math.hypot(now.x - last.x, now.y - last.y) < 5) return;
            if (!moved) {
                moved = true;
                view.classList.add('dragging');
            }
            if (!view.hasPointerCapture(event.pointerId)) view.setPointerCapture(event.pointerId);
            this.x += now.x - last.x;
            this.y += now.y - last.y;
            if (now.distance && last.distance) this.zoom(now.distance / last.distance, now.x, now.y);
            else this.apply();
            last = now;
        });
        const release = (event) => {
            pointers.delete(event.pointerId);
            if (pointers.size) last = state();
            else view.classList.remove('dragging');
        };
        view.addEventListener('pointerup', release);
        view.addEventListener('pointercancel', release);

        view.addEventListener('click', (event) => {
            if (moved) {
                moved = false;
                return;
            }
            const toggle = event.target.closest('.branch-toggle');
            const card = event.target.closest('.card');
            if (toggle) this.onToggle(Number(toggle.dataset.head));
            else if (card) {
                const id = Number(card.dataset.id);
                if (card.dataset.ref) this.center(id);
                this.onSelect(id);
            } else this.onSelect(null);
        });

        view.addEventListener('wheel', (event) => {
            event.preventDefault();
            this.world.classList.remove('animating');
            if (event.ctrlKey || event.metaKey) {
                const point = local(event);
                const delta = Math.max(-50, Math.min(50, event.deltaY));
                this.zoom(Math.exp(-delta * 0.008), point.x, point.y);
            } else {
                this.x -= event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
                this.y -= event.shiftKey && !event.deltaX ? 0 : event.deltaY;
                this.apply();
            }
        }, { passive: false });

        // Fokus keyboard pada kartu di luar layar: geser pohon, bukan men-scroll wadahnya.
        view.addEventListener('scroll', () => { view.scrollTop = 0; view.scrollLeft = 0; });
        view.addEventListener('focusin', (event) => {
            const card = event.target.closest('.card');
            if (!card || !card.matches(':focus-visible')) return;
            view.scrollTop = 0;
            view.scrollLeft = 0;
            const box = card.getBoundingClientRect();
            const frame = view.getBoundingClientRect();
            if (box.left < frame.left || box.right > frame.right || box.top < frame.top || box.bottom > frame.bottom) {
                this.x += frame.left + frame.width / 2 - (box.left + box.width / 2);
                this.y += frame.top + frame.height / 2 - (box.top + box.height / 2);
                this.apply();
            }
        });
        view.addEventListener('keydown', (event) => {
            const step = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] }[event.key];
            if (step) {
                event.preventDefault();
                this.x += step[0];
                this.y += step[1];
                this.apply();
            } else if (event.key === '+' || event.key === '=') this.zoom(1.2);
            else if (event.key === '-') this.zoom(1 / 1.2);
            else if (event.key === '0') this.fit();
        });
    }

    printMode(on) {
        if (!this.layout) return;
        if (on) {
            this.saved = { x: this.x, y: this.y, scale: this.scale };
            this.scale = Math.min(1040 / (this.layout.width + 20), 680 / (this.layout.height + 20), 1);
            this.x = Math.max(0, (1040 - this.layout.width * this.scale) / 2);
            this.y = 10;
            this.world.classList.remove('animating');
        } else if (this.saved) {
            Object.assign(this, this.saved);
            this.saved = null;
        }
        this.apply();
    }
}
