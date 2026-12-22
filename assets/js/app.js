import { buildModel, parentsOf, partnersOf, siblingsOf, ancestorsOf } from './model.js';
import { TreeView } from './tree.js';
import { createForm } from './form.js';
import { createCombobox } from './combobox.js';
import { createCash } from './kas.js';
import { pair, renderHaul, renderMembers, renderRelations, starterActions, upcomingEvents } from './views.js';
import { ageOf, avatar, esc, formatDate, icon, lateTitle, paintIcons, toast } from './util.js';

const $ = (selector) => document.querySelector(selector);
const app = JSON.parse($('#app-data').textContent);
const VIEWS = ['pohon', 'anggota', 'hubungan', 'haul', 'kas'];

if (app.masked) document.body.classList.add('is-masked');

let model = buildModel(app);
let cash = app.cash || [];
let view = 'pohon';
let selected = null;
let focusId = null;
let needsFit = true;
const collapsed = new Set();

const drawer = $('#drawer');
const tree = new TreeView({
    viewport: $('#viewport'),
    world: $('#world'),
    rail: $('#gen-rail'),
    onSelect: (id) => (id ? openPerson(id) : closeDrawer()),
    onToggle: (head) => {
        const before = tree.world.querySelector(`.branch-toggle[data-head="${head}"]`).getBoundingClientRect();
        if (collapsed.has(head)) collapsed.delete(head);
        else collapsed.add(head);
        drawTree();
        // Pertahankan tombol yang diklik tetap di tempatnya.
        const after = tree.world.querySelector(`.branch-toggle[data-head="${head}"]`);
        if (after) {
            const box = after.getBoundingClientRect();
            tree.x += before.left - box.left;
            tree.y += before.top - box.top;
            tree.apply();
            after.focus({ preventScroll: true });
        }
    },
});

/* ---------- Dialog konfirmasi ---------- */

function confirm({ title, body, action }) {
    const dialog = $('#confirm-dialog');
    dialog.innerHTML = `<form method="dialog">
        <div class="modal-body"><h2 id="confirm-title">${esc(title)}</h2><p>${esc(body)}</p></div>
        <footer class="modal-foot"><button class="btn btn-text" value="no" autofocus>Batal</button><button class="btn btn-danger" value="yes">${esc(action)}</button></footer>
    </form>`;
    dialog.returnValue = '';
    dialog.showModal();
    return new Promise((resolve) => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true }));
}

/* ---------- Server ---------- */

async function request(payload) {
    if (app.demo) return { ok: false, error: 'Ini mode contoh, jadi data tidak diubah.' };
    try {
        const response = await fetch('api.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': app.csrf },
            body: JSON.stringify(payload),
        });
        const result = await response.json();
        if (result.ok && result.members) {
            model = buildModel(result);
            cash = result.cash || cash;
        }
        return result;
    } catch {
        return { ok: false, error: 'Server tidak bisa dihubungi. Pastikan Apache dan MySQL menyala.' };
    }
}

const kas = createCash({ getCash: () => cash, isAdmin: app.admin, request, refresh, confirm });

const openForm = createForm({
    dialog: $('#form-dialog'),
    getModel: () => model,
    confirm,
    isDemo: app.demo,
    async submit(payload) {
        const result = await request(payload);
        if (!result.ok) return result;
        refresh();
        return {
            ok: true,
            done() {
                toast(payload.id ? 'Perubahan tersimpan.' : 'Anggota baru ditambahkan.');
                reveal(result.id);
            },
        };
    },
});

/* ---------- Pohon ---------- */

function drawTree() {
    if (focusId && !model.people.has(focusId)) focusId = null;
    tree.render(model, { collapsed, focusId });

    const generations = model.people.size ? Math.max(...model.generation.values()) : 0;
    const next = upcomingEvents(model).find((event) => event.days <= 14);
    const info = $('#tree-info');
    info.innerHTML = !model.people.size ? '' : focusId
        ? `<span class="pill">${icon('focus')} Cabang ${esc(model.people.get(focusId).name)} <button type="button" data-action="unfocus">Tampilkan semua</button></span>`
        : `<span class="pill"><strong>${model.people.size}</strong> anggota · <strong>${generations}</strong> generasi</span>
           ${next ? `<a class="pill pill-gold" href="#haul">${icon('leaf')} ${esc(next.title)} · ${next.days === 0 ? 'hari ini' : `${next.days} hari lagi`}</a>` : ''}`;

    const empty = $('#tree-empty');
    empty.hidden = model.people.size > 0;
    empty.innerHTML = empty.hidden ? '' : `<span class="empty-mark">${icon('kawung')}</span><h2>${app.admin ? 'Mulai pohon keluarga Anda' : 'Belum ada data'}</h2>
        <p>${app.admin ? 'Masukkan leluhur tertua yang diketahui. Pasangan dan anak bisa ditambahkan langsung dari kartunya.' : 'Anggota keluarga akan tampil di sini setelah diisi oleh admin.'}</p>${app.databaseError ? '' : starterActions}`;
    for (const selector of ['.tree-tools', '.tree-hint', '#gen-rail']) $(selector).hidden = !model.people.size;
}

// Buka cabang yang tertutup supaya orang ini terlihat.
function ensureVisible(id) {
    const card = () => tree.world.querySelector(`.card[data-id="${id}"]:not([data-ref])`);
    if (card()) return;
    collapsed.clear();
    if (focusId && !card()) focusId = null;
    drawTree();
}

const isPhone = () => window.innerWidth <= 760;
const PHONE_ZOOM = 0.9; // pencarian di ponsel memperbesar sedikit lebih dekat agar jelas siapa yang dituju

function showInTree(id) {
    go('pohon');
    ensureVisible(id);
    if (isPhone()) {
        // Di ponsel panel detail menutup sekitar 80% layar dan akan menyembunyikan kartu yang baru dicari.
        // Jadi pohon difokuskan dulu (kartu disorot dan diperbesar); detail terbuka saat kartunya diketuk.
        closeDrawer();
        selected = id;
        tree.highlight(id);
        tree.center(id, { minScale: PHONE_ZOOM });
        // Papan ketik yang menutup bisa mengubah tinggi layar; pusatkan sekali lagi setelah layar stabil.
        setTimeout(() => { if (selected === id && view === 'pohon') tree.center(id, { pulse: false, minScale: PHONE_ZOOM }); }, 350);
        return;
    }
    selected = id;
    openPerson(id);
    tree.center(id, { offsetX: drawerWidth() });
}

/* ---------- Panel detail ---------- */

const drawerWidth = () => (!drawer.hidden && window.innerWidth > 760 ? drawer.offsetWidth : 0);

function relatives(label, ids, note = () => '') {
    if (!ids.length) return '';
    return `<section><h3>${label} <span>${ids.length}</span></h3><ul class="chips-people">${ids.map((id) => {
        const p = model.people.get(id);
        return `<li><button type="button" data-person="${id}">${avatar(p, 'avatar-xs')}<span>${esc(p.name)}${note(id) ? `<small>${esc(note(id))}</small>` : ''}</span></button></li>`;
    }).join('')}</ul></section>`;
}

function fact(name, label, value) {
    return value ? `<div>${icon(name)}<dt>${label}</dt><dd>${esc(value)}</dd></div>` : '';
}

function openPerson(id) {
    const p = model.people.get(id);
    if (!p) return closeDrawer();
    const wasClosed = drawer.hidden;
    selected = id;

    const partners = partnersOf(model, id);
    const age = ageOf(p);
    const born = [p.birthPlace, p.birth ? formatDate(p.birth) : p.birthYear].filter(Boolean).join(', ');
    const died = formatDate(p.death);
    const parents = parentsOf(model, id);

    const quick = [
        ['child', 'Anak', true],
        ['partner', p.gender === 'L' ? 'Istri' : 'Suami', true],
        ['sibling', 'Saudara', parents.length > 0],
        ['father', 'Ayah', !p.fatherId],
        ['mother', 'Ibu', !p.motherId],
    ].filter((item) => item[2]);

    drawer.innerHTML = `
        <header class="drawer-head">
            <button type="button" class="icon-btn" data-action="close" aria-label="Tutup detail">${icon('close')}</button>
            ${p.photo
        ? `<button type="button" class="avatar-zoom" data-zoom-photo aria-label="Lihat foto ${esc(p.name)} lebih besar">${avatar(p, 'avatar-xl')}<span class="zoom-badge">${icon('search')}</span></button>`
        : avatar(p, 'avatar-xl')}
            <h2>${p.deceased ? `<em>${lateTitle(p)}</em> ` : ''}${esc(p.name)}</h2>
            <p>${esc([p.nickname && `“${p.nickname}”`, `Generasi ${model.generation.get(id)}`, age !== null && (p.deceased ? `wafat usia ${age} tahun` : `${age} tahun`)].filter(Boolean).join(' · '))}</p>
        </header>
        <div class="drawer-body">
            <div class="quick">
                <span>Tambahkan</span>
                <div>${quick.map(([kind, label]) => `<button type="button" data-add="${kind}">${icon('plus')} ${label}</button>`).join('')}</div>
            </div>
            <dl class="facts">
                ${fact('cake', 'Lahir', born)}
                ${p.deceased ? fact('leaf', 'Wafat', died || 'Tanggal belum diketahui') : ''}
                ${fact('pin', 'Makam', p.deceased ? p.burial : '')}
                ${fact('work', 'Pekerjaan', p.occupation)}
                ${fact('pin', 'Domisili', p.city)}
            </dl>
            ${p.notes ? `<blockquote>${esc(p.notes)}</blockquote>` : ''}
            ${app.masked && !p.deceased ? '<p class="privacy-note">Tanggal dan bulan lahir, domisili, dan catatan orang yang masih hidup disamarkan untuk pengunjung. Usia dihitung dari tahun lahir.</p>' : ''}
            ${relatives('Orang tua', parents, (x) => (model.people.get(x).gender === 'L' ? 'Ayah' : 'Ibu'))}
            ${relatives('Pasangan', partners, (x) => {
        const info = model.partners.get(id).get(x);
        return info.status === 'cerai' ? 'Bercerai' : info.date ? `Menikah ${formatDate(info.date)}` : '';
    })}
            ${relatives('Anak', model.children.get(id))}
            ${relatives('Saudara', siblingsOf(model, id))}
        </div>
        <footer class="drawer-foot">
            <button type="button" class="btn btn-primary" data-action="edit">${icon('edit')} Ubah</button>
            <button type="button" class="btn btn-soft" data-action="${view === 'pohon' ? 'focus' : 'show'}">${icon(view === 'pohon' ? 'focus' : 'tree')} ${view === 'pohon' ? 'Cabang ini' : 'Lihat di pohon'}</button>
            <button type="button" class="btn btn-soft" data-action="relate">${icon('link')} Hubungan</button>
            <button type="button" class="icon-btn danger" data-action="delete" title="Hapus" aria-label="Hapus anggota">${icon('trash')}</button>
        </footer>`;

    drawer.hidden = false;
    document.body.classList.add('drawer-open');
    drawer.querySelector('.drawer-body').scrollTop = 0;
    if (wasClosed) drawer.querySelector('[data-action="close"]').focus({ preventScroll: true });
    tree.highlight(id);
}

function closeDrawer() {
    drawer.hidden = true;
    document.body.classList.remove('drawer-open');
    selected = null;
    tree.highlight(null);
}

function addRelative(kind) {
    const p = model.people.get(selected);
    const spouses = partnersOf(model, p.id);
    const name = p.nickname || p.name;
    if (kind === 'child') {
        const current = spouses.filter((id) => model.partners.get(p.id).get(id).status !== 'cerai');
        const other = current.length === 1 ? current[0] : null;
        openForm({ title: `Tambah anak ${name}`, preset: p.gender === 'L' ? { fatherId: p.id, motherId: other } : { motherId: p.id, fatherId: other } });
    } else if (kind === 'partner') {
        openForm({ title: `Tambah pasangan ${name}`, preset: { gender: p.gender === 'L' ? 'P' : 'L', partners: [p.id] } });
    } else if (kind === 'sibling') {
        openForm({ title: `Tambah saudara ${name}`, preset: { fatherId: p.fatherId, motherId: p.motherId } });
    } else {
        const other = kind === 'father' ? p.motherId : p.fatherId;
        openForm({
            title: `Tambah ${kind === 'father' ? 'ayah' : 'ibu'} ${name}`,
            preset: { gender: kind === 'father' ? 'L' : 'P', partners: other ? [other] : [] },
            linkChild: p.id,
        });
    }
}

async function removePerson(id) {
    const p = model.people.get(id);
    const kids = model.children.get(id).length;
    const agreed = await confirm({
        title: `Hapus ${p.name}?`,
        body: `Data, foto, dan catatan pernikahannya akan dihapus permanen.${kids ? ` ${kids} anak akan kehilangan data ${p.gender === 'L' ? 'ayah' : 'ibu'}.` : ''}`,
        action: 'Hapus permanen',
    });
    if (!agreed) return;
    const result = await request({ action: 'delete', id });
    if (!result.ok) return toast(result.error, 'error');
    closeDrawer();
    refresh();
    toast(`${p.name} dihapus.`);
}

/* ---------- Navigasi ---------- */

function renderView() {
    if (view === 'pohon') drawTree();
    if (view === 'anggota') renderMembers($('#view-anggota'), model);
    if (view === 'haul') renderHaul($('#view-haul'), model);
    if (view === 'kas') kas.render($('#view-kas'));
    if (view === 'hubungan') renderRelations($('#view-hubungan'), model);
}

function refresh() {
    renderView();
    if (!drawer.hidden && model.people.has(selected)) openPerson(selected);
}

// push: klik menu menambah riwayat; membuka halaman atau tombol Kembali/Maju tidak boleh menambahnya.
function go(target, { push = true } = {}) {
    view = VIEWS.includes(target) ? target : 'pohon';
    if (location.hash !== `#${view}`) history[push ? 'pushState' : 'replaceState'](null, '', `#${view}`);
    for (const name of VIEWS) $(`#view-${name}`).hidden = name !== view;
    for (const tab of document.querySelectorAll('[data-view]')) {
        if (tab.dataset.view === view) tab.setAttribute('aria-current', 'page');
        else tab.removeAttribute('aria-current');
    }
    renderView();
    if (view === 'pohon' && needsFit) {
        needsFit = false;
        tree.fit({ readable: true });
    }
}

function reveal(id) {
    if (view === 'pohon') {
        ensureVisible(id);
        openPerson(id);
        tree.center(id, { offsetX: drawerWidth() });
    } else openPerson(id);
}

// "#main" adalah tautan lompat ke isi halaman, bukan pindah menu.
window.addEventListener('popstate', () => { if (location.hash === '#main') return; closeDrawer(); go(location.hash.slice(1), { push: false }); });
window.addEventListener('hashchange', () => {
    if (location.hash === '#main') return;
    if (location.hash.slice(1) !== view) { closeDrawer(); go(location.hash.slice(1), { push: false }); }
});

/* ---------- Foto besar ---------- */

const photoDialog = $('#photo-dialog');

function showPhoto(id) {
    const p = model.people.get(id);
    if (!p?.photo) return;
    const image = photoDialog.querySelector('img');
    image.src = `photo.php?id=${p.id}&v=${p.photo}`;
    image.alt = `Foto ${p.name}`;
    $('#photo-caption').textContent = [p.deceased && lateTitle(p), p.name].filter(Boolean).join(' ');
    photoDialog.showModal();
}
// Klik di mana saja (termasuk latar gelap) menutup foto.
photoDialog.addEventListener('click', () => photoDialog.close());

/* ---------- Admin ---------- */

const loginDialog = $('#login-dialog');
const loginForm = loginDialog.querySelector('form');
const loginError = loginDialog.querySelector('.form-error');

$('#login-button')?.addEventListener('click', () => {
    loginForm.reset();
    loginError.hidden = true;
    loginDialog.showModal();
});
loginDialog.querySelector('[data-cancel]').addEventListener('click', () => loginDialog.close());
loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    loginError.hidden = true;
    const result = await request({ action: 'login', password: loginForm.elements.password.value });
    if (result.ok) return location.reload();
    loginError.textContent = result.error;
    loginError.hidden = false;
    loginForm.elements.password.select();
});
const passwordDialog = $('#password-dialog');
const passwordForm = passwordDialog.querySelector('form');
const passwordError = passwordDialog.querySelector('.form-error');

$('#password-button')?.addEventListener('click', () => {
    passwordForm.reset();
    passwordError.hidden = true;
    passwordDialog.showModal();
});
passwordDialog.querySelector('[data-cancel]').addEventListener('click', () => passwordDialog.close());
passwordForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { current_password, new_password, repeat_password } = passwordForm.elements;
    const fail = (message, field) => {
        passwordError.textContent = message;
        passwordError.hidden = false;
        passwordForm.elements[field]?.focus();
    };
    passwordError.hidden = true;
    if (new_password.value.length < 8) return fail('Kata sandi baru minimal 8 karakter.', 'new_password');
    if (new_password.value !== repeat_password.value) return fail('Pengulangan kata sandi tidak sama.', 'repeat_password');

    const buttons = passwordForm.querySelectorAll('.modal-foot button');
    buttons.forEach((button) => { button.disabled = true; });
    const result = await request({ action: 'change_password', current_password: current_password.value, new_password: new_password.value });
    buttons.forEach((button) => { button.disabled = false; });
    if (!result.ok) return fail(result.error, result.field);
    passwordDialog.close();
    toast('Kata sandi diganti. Perangkat lain perlu masuk lagi.');
});
$('#logout-button')?.addEventListener('click', async () => {
    const result = await request({ action: 'logout' });
    if (result.ok) location.reload();
    else toast(result.error, 'error');
});

/* ---------- Kontrol ---------- */

$('#add-button').addEventListener('click', () => openForm());

document.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-view]');
    if (tab) {
        event.preventDefault();
        closeDrawer();
        go(tab.dataset.view);
        return;
    }
    if (event.target.closest('dialog')) return;

    const tool = event.target.closest('[data-tool]')?.dataset.tool;
    if (tool === 'zoom-in') { tree.animate(); tree.zoom(1.3); }
    if (tool === 'zoom-out') { tree.animate(); tree.zoom(1 / 1.3); }
    if (tool === 'fit') tree.fit();
    if (tool === 'expand') { collapsed.clear(); focusId = null; drawTree(); tree.fit(); }
    if (tool === 'print') window.print();

    const person = event.target.closest('[data-person]');
    if (person) {
        openPerson(Number(person.dataset.person));
        if (view === 'pohon') {
            ensureVisible(selected);
            tree.center(selected, { offsetX: drawerWidth() });
        }
    }

    if (event.target.closest('[data-zoom-photo]')) showPhoto(selected);

    const add = event.target.closest('[data-add]');
    if (add) addRelative(add.dataset.add);

    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'add') openForm({ title: 'Tambah leluhur pertama' });
    if (action === 'close') closeDrawer();
    if (action === 'edit') openForm({ id: selected });
    if (action === 'delete') removePerson(selected);
    if (action === 'show') showInTree(selected);
    if (action === 'focus') {
        // Mulai dari orang ini; bila ia menantu, mulai dari pasangannya yang punya garis keturunan.
        const id = selected;
        focusId = !parentsOf(model, id).length
            ? partnersOf(model, id).find((x) => ancestorsOf(model, x).size > 1) || id
            : id;
        collapsed.clear();
        closeDrawer();
        drawTree();
        tree.fit({ readable: true });
    }
    if (action === 'unfocus') { focusId = null; drawTree(); tree.fit({ readable: true }); }
    if (action === 'relate') {
        pair.b = selected;
        closeDrawer();
        go('hubungan');
    }
});

document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape' && !drawer.hidden) closeDrawer();
    if (event.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
        event.preventDefault();
        search.input.focus();
    }
});

const search = createCombobox($('#global-search'), {
    label: 'Cari anggota keluarga',
    placeholder: 'Cari nama…  ( / )',
    keepValue: false,
    getPeople: () => [...model.people.values()],
    onChange: (id) => {
        if (!id) return;
        search.value = null;
        search.input.blur();
        if (view === 'pohon') showInTree(id);
        else openPerson(id);
    },
});

const themeButton = $('#theme-toggle');
const paintTheme = () => {
    themeButton.innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon');
};
themeButton.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('sb-theme', next); } catch { /* penyimpanan diblokir */ }
    paintTheme();
});

window.addEventListener('beforeprint', () => { if (view === 'pohon') tree.printMode(true); });
window.addEventListener('afterprint', () => tree.printMode(false));

paintIcons(document);
paintTheme();
go(location.hash.slice(1), { push: false }); // halaman pertama tidak menambah riwayat
