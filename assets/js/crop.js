// Editor foto profil: geser dan zoom, lalu hasilnya dipotong persegi dan dikecilkan.
import { icon } from './util.js';

const OUTPUT = 400;      // sisi maksimum hasil (px)
const MAX_ZOOM = 5;      // kelipatan dari ukuran "pas menutupi bingkai"
const FRAME = 0.86;      // diameter bingkai lingkaran terhadap lebar area

/** Mengembalikan data URL JPEG, atau null bila dibatalkan. Melempar galat bila berkas bukan gambar. */
export async function cropPhoto(file) {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const { width: w, height: h } = bitmap;

    const dialog = document.createElement('dialog');
    dialog.className = 'modal modal-small modal-crop';
    dialog.setAttribute('aria-labelledby', 'crop-title');
    dialog.innerHTML = `<form method="dialog">
        <div class="modal-body">
            <h2 id="crop-title">Atur foto</h2>
            <p class="crop-hint">Geser foto untuk memilih bagian yang dipakai, lalu atur zoom.</p>
            <div class="crop-stage" tabindex="0" aria-label="Area foto. Panah untuk menggeser, plus dan minus untuk zoom.">
                <canvas></canvas><div class="crop-mask"></div>
            </div>
            <div class="crop-zoom">
                <button type="button" class="icon-btn" data-zoom="-1" aria-label="Perkecil">${icon('minus')}</button>
                <input type="range" min="0" max="100" step="0.5" value="0" aria-label="Zoom">
                <button type="button" class="icon-btn" data-zoom="1" aria-label="Perbesar">${icon('plus')}</button>
            </div>
        </div>
        <footer class="modal-foot">
            <button type="button" class="btn btn-text" data-cancel>Batal</button>
            <button class="btn btn-primary" value="ok" autofocus>Pakai foto</button>
        </footer>
    </form>`;
    document.body.append(dialog);

    const stage = dialog.querySelector('.crop-stage');
    const canvas = dialog.querySelector('canvas');
    const slider = dialog.querySelector('input[type="range"]');
    const context = canvas.getContext('2d');

    // zoom >= 1 (1 = foto pas menutupi bingkai); (nx, ny) = pergeseran pusat foto, dalam satuan diameter bingkai.
    let zoom = 1;
    let nx = 0;
    let ny = 0;

    let lastSize = 0; // dialog yang sudah tertutup terbaca berlebar 0, jadi ukuran terakhir disimpan
    const metrics = () => {
        const size = stage.clientWidth || lastSize;
        lastSize = size;
        const frame = size * FRAME;
        return { size, frame, scale: (frame / Math.min(w, h)) * zoom };
    };
    const clamp = () => {
        const { frame, scale } = metrics();
        if (!frame) return;
        const limitX = Math.max(0, (w * scale - frame) / 2) / frame;
        const limitY = Math.max(0, (h * scale - frame) / 2) / frame;
        nx = Math.min(limitX, Math.max(-limitX, nx));
        ny = Math.min(limitY, Math.max(-limitY, ny));
    };
    const render = () => {
        const { size, frame, scale } = metrics();
        if (!size) return;
        const ratio = window.devicePixelRatio || 1;
        if (canvas.width !== Math.round(size * ratio)) canvas.width = canvas.height = Math.round(size * ratio);
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.fillStyle = '#16211e';
        context.fillRect(0, 0, size, size);
        context.drawImage(bitmap, size / 2 + nx * frame - (w * scale) / 2, size / 2 + ny * frame - (h * scale) / 2, w * scale, h * scale);
    };
    const setZoom = (next) => {
        next = Math.min(MAX_ZOOM, Math.max(1, next));
        nx *= next / zoom;
        ny *= next / zoom;
        zoom = next;
        slider.value = (100 * Math.log(zoom)) / Math.log(MAX_ZOOM);
        clamp();
        render();
    };
    const pan = (dx, dy) => {
        const { frame } = metrics();
        nx += dx / frame;
        ny += dy / frame;
        clamp();
        render();
    };

    slider.addEventListener('input', () => setZoom(MAX_ZOOM ** (Number(slider.value) / 100)));
    for (const button of dialog.querySelectorAll('[data-zoom]')) {
        button.addEventListener('click', () => setZoom(zoom * 1.25 ** Number(button.dataset.zoom)));
    }
    stage.addEventListener('wheel', (event) => {
        event.preventDefault();
        setZoom(zoom * Math.exp(-Math.max(-60, Math.min(60, event.deltaY)) * 0.004));
    }, { passive: false });
    stage.addEventListener('keydown', (event) => {
        const move = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[event.key];
        if (move) pan(...move);
        else if (event.key === '+' || event.key === '=') setZoom(zoom * 1.1);
        else if (event.key === '-') setZoom(zoom / 1.1);
        else return;
        event.preventDefault();
    });

    // Satu jari menggeser, dua jari mencubit.
    const pointers = new Map();
    let last = null;
    const snapshot = () => {
        const [a, b] = [...pointers.values()];
        if (!a) return null;
        return b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) } : { x: a.x, y: a.y, distance: 0 };
    };
    stage.addEventListener('pointerdown', (event) => {
        if (event.button > 0) return;
        stage.setPointerCapture(event.pointerId);
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        last = snapshot();
        stage.classList.add('dragging');
    });
    stage.addEventListener('pointermove', (event) => {
        if (!pointers.has(event.pointerId)) return;
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const now = snapshot();
        pan(now.x - last.x, now.y - last.y);
        if (now.distance && last.distance) setZoom(zoom * (now.distance / last.distance));
        last = now;
    });
    const release = (event) => {
        pointers.delete(event.pointerId);
        last = snapshot();
        if (!pointers.size) stage.classList.remove('dragging');
    };
    stage.addEventListener('pointerup', release);
    stage.addEventListener('pointercancel', release);

    dialog.querySelector('[data-cancel]').addEventListener('click', () => dialog.close('cancel'));
    const observer = new ResizeObserver(() => { clamp(); render(); });
    observer.observe(stage);

    const result = new Promise((resolve) => {
        dialog.addEventListener('close', () => {
            observer.disconnect();
            resolve(dialog.returnValue === 'ok' ? exportImage() : null);
            dialog.remove();
            bitmap.close();
        }, { once: true });
    });

    const exportImage = () => {
        const { frame, scale } = metrics();
        const side = frame / scale; // sisi bagian foto yang terpilih, dalam piksel asli
        const sx = Math.min(w - side, Math.max(0, w / 2 - (frame / 2 + nx * frame) / scale));
        const sy = Math.min(h - side, Math.max(0, h / 2 - (frame / 2 + ny * frame) / scale));
        const out = document.createElement('canvas');
        out.width = out.height = Math.max(1, Math.min(OUTPUT, Math.round(side)));
        const ctx = out.getContext('2d');
        ctx.fillStyle = '#fff'; // JPEG tidak mengenal transparan
        ctx.fillRect(0, 0, out.width, out.height);
        ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, out.width, out.height);
        return out.toDataURL('image/jpeg', 0.88);
    };

    dialog.showModal();
    render();
    return result;
}
