// Halaman Anggota, Momen, dan Hubungan.
import { createCombobox } from './combobox.js';
import { relation } from './kinship.js';
import { compareSiblings, todayIso } from './model.js';
import { avatar, copyText, esc, formatDate, icon, lateTitle, lifeYears, toast } from './util.js';

const emptyState = (title, text, actions = '') => `
    <div class="empty"><span class="empty-mark">${icon('kawung')}</span><h2>${title}</h2><p>${text}</p>${actions}</div>`;

export const starterActions = `<div class="empty-actions">
    <button type="button" class="btn btn-primary" data-action="add">${icon('plus')} Tambah leluhur pertama</button>
    <a class="btn btn-soft" href="?contoh#pohon">Lihat data contoh</a></div>`;

const noData = () => (document.body.classList.contains('is-admin')
    ? emptyState('Mulai dari satu nama', 'Masukkan leluhur tertua yang diketahui, lalu tambahkan pasangan dan anak-anaknya langsung dari kartunya.', starterActions)
    : emptyState('Belum ada data', 'Anggota keluarga akan tampil di sini setelah diisi oleh admin.', starterActions));

/* ---------- Anggota ---------- */

const filters = { query: '', status: 'semua', generation: '', sort: 'generasi' };

function matches(model, p) {
    const text = `${p.name} ${p.nickname} ${p.city} ${p.occupation} ${p.birthPlace}`.toLowerCase();
    const status = { semua: true, hidup: !p.deceased, wafat: p.deceased, L: p.gender === 'L', P: p.gender === 'P' }[filters.status];
    return status && text.includes(filters.query.toLowerCase())
        && (!filters.generation || model.generation.get(p.id) === Number(filters.generation));
}

export function renderMembers(host, model) {
    const people = [...model.people.values()];
    if (!people.length) {
        host.innerHTML = noData();
        return;
    }
    const generations = Math.max(...model.generation.values());
    const alive = people.filter((p) => !p.deceased).length;
    const male = people.filter((p) => p.gender === 'L').length;
    const perGeneration = Array.from({ length: generations }, (_, i) => people.filter((p) => model.generation.get(p.id) === i + 1).length);
    const peak = Math.max(...perGeneration);
    if (Number(filters.generation) > generations) filters.generation = '';

    host.innerHTML = `
    <div class="page">
        <header class="page-head">
            <div><h1>Anggota keluarga</h1><p>Cari, saring, dan buka kisah setiap anggota.</p></div>
            <button type="button" class="btn btn-soft" data-export>${icon('download')} Unduh CSV</button>
        </header>
        <div class="stats">
            <div class="stat"><strong>${people.length}</strong><span>anggota tercatat</span></div>
            <div class="stat"><strong>${generations}</strong><span>generasi</span></div>
            <div class="stat"><strong>${alive}</strong><span>masih bersama kita</span></div>
            <div class="stat"><strong>${male}<i> / </i>${people.length - male}</strong><span>laki-laki / perempuan</span></div>
            <div class="stat stat-bars"><div class="bars">${perGeneration.map((n, i) => `<button type="button" data-gen="${i + 1}" title="Generasi ${i + 1}: ${n} orang" aria-label="Generasi ${i + 1}: ${n} orang" style="--h:${(n / peak) * 100}%"><i></i><small>${i + 1}</small></button>`).join('')}</div><span>per generasi</span></div>
        </div>
        <div class="filters">
            <input type="search" data-filter="query" placeholder="Cari nama, kota, atau pekerjaan…" aria-label="Cari anggota" value="${esc(filters.query)}">
            <div class="chips" role="group" aria-label="Saring">
                ${[['semua', 'Semua'], ['hidup', 'Masih hidup'], ['wafat', 'Sudah wafat'], ['L', 'Laki-laki'], ['P', 'Perempuan']].map(([key, label]) => `<button type="button" data-status="${key}" aria-pressed="${filters.status === key}">${label}</button>`).join('')}
            </div>
            <select data-filter="generation" aria-label="Generasi"><option value="">Semua generasi</option>${perGeneration.map((_, i) => `<option value="${i + 1}" ${String(i + 1) === filters.generation ? 'selected' : ''}>Generasi ${i + 1}</option>`).join('')}</select>
            <select data-filter="sort" aria-label="Urutkan">${[['generasi', 'Urut generasi'], ['nama', 'Urut nama'], ['tua', 'Paling tua dulu']].map(([key, label]) => `<option value="${key}" ${filters.sort === key ? 'selected' : ''}>${label}</option>`).join('')}</select>
        </div>
        <p class="result-count" aria-live="polite"></p>
        <div class="member-grid"></div>
    </div>`;

    const grid = host.querySelector('.member-grid');
    const paint = () => {
        const sorters = {
            generasi: (a, b) => model.generation.get(a.id) - model.generation.get(b.id) || compareSiblings(a, b),
            nama: (a, b) => a.name.localeCompare(b.name, 'id'),
            tua: (a, b) => (a.birth || '9999').localeCompare(b.birth || '9999'),
        };
        const list = people.filter((p) => matches(model, p)).sort(sorters[filters.sort]);
        host.querySelector('.result-count').textContent = `${list.length} orang ditampilkan`;
        grid.innerHTML = list.map((p) => `
            <button type="button" class="member gen-${(model.generation.get(p.id) - 1) % 6}" data-person="${p.id}">
                ${avatar(p)}
                <span class="member-copy"><strong>${p.deceased ? `<em>${lateTitle(p)}</em> ` : ''}${esc(p.name)}</strong>
                <small>${esc(lifeYears(p))}</small>
                <small>${esc([`Generasi ${model.generation.get(p.id)}`, p.city || p.birthPlace].filter(Boolean).join(' · '))}</small></span>
            </button>`).join('') || '<p class="muted">Tidak ada anggota yang cocok dengan saringan ini.</p>';
    };

    host.querySelector('.page').addEventListener('input', (event) => {
        const key = event.target.dataset.filter;
        if (key) {
            filters[key] = event.target.value;
            paint();
        }
    });
    host.querySelector('.page').addEventListener('click', (event) => {
        const status = event.target.closest('[data-status]');
        const bar = event.target.closest('[data-gen]');
        if (status) {
            filters.status = status.dataset.status;
            for (const chip of host.querySelectorAll('[data-status]')) chip.setAttribute('aria-pressed', String(chip === status));
            paint();
        }
        if (bar) {
            filters.generation = filters.generation === bar.dataset.gen ? '' : bar.dataset.gen;
            host.querySelector('[data-filter="generation"]').value = filters.generation;
            paint();
        }
        if (event.target.closest('[data-export]')) exportCsv(model);
    });
    paint();
}

function exportCsv(model) {
    const name = (id) => (id ? model.people.get(id).name : '');
    // Sel yang diawali = + - @ diberi petik agar tidak dijalankan sebagai rumus di Excel.
    const cell = (value) => `"${String(value ?? '').replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`;
    const header = ['Nama', 'Panggilan', 'L/P', 'Generasi', 'Tempat lahir', 'Tanggal lahir', 'Wafat', 'Tanggal wafat', 'Makam', 'Ayah', 'Ibu', 'Pasangan', 'Pekerjaan', 'Domisili', 'Catatan'];
    const rows = [...model.people.values()]
        .sort((a, b) => model.generation.get(a.id) - model.generation.get(b.id) || compareSiblings(a, b))
        .map((p) => [p.name, p.nickname, p.gender, model.generation.get(p.id), p.birthPlace, p.birth, p.deceased ? 'Ya' : '', p.death, p.burial,
            name(p.fatherId), name(p.motherId), [...model.partners.get(p.id).keys()].map(name).join('; '), p.occupation, p.city, p.notes]);
    const csv = [header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n');
    const anchor = document.createElement('a');
    anchor.href = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
    anchor.download = `silsilah-bani-${todayIso()}.csv`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
}

/* ---------- Momen ---------- */

const DAY = 86400000;
const monthShort = new Intl.DateTimeFormat('id-ID', { month: 'short' });
const monthLong = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' });

function nextOccurrence(iso) {
    const [year, month, day] = iso.split('-').map(Number);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let date = new Date(today.getFullYear(), month - 1, day);
    if (date < today) date = new Date(today.getFullYear() + 1, month - 1, day);
    return { date, days: Math.round((date - today) / DAY), count: date.getFullYear() - year };
}

export function upcomingEvents(model) {
    const events = [];
    for (const p of model.people.values()) {
        const call = p.nickname || p.name;
        if (!p.deceased && p.birth) {
            const next = nextOccurrence(p.birth);
            events.push({ ...next, type: 'ultah', ids: [p.id], title: p.name, detail: next.count ? `Ulang tahun ke-${next.count}` : 'Hari lahir', message: `Selamat ulang tahun ke-${next.count}, ${call}! Semoga sehat, panjang umur, dan penuh berkah. 🎉` });
        }
        if (p.death) {
            const next = nextOccurrence(p.death);
            if (next.count > 0) events.push({ ...next, type: 'haul', ids: [p.id], title: `${lateTitle(p)} ${p.name}`, detail: `Mengenang ${next.count} tahun wafat`, message: `Mengingatkan keluarga: ${formatDate(todayIsoOf(next.date))} genap ${next.count} tahun wafatnya ${lateTitle(p)} ${p.name}. Mari kirimkan doa terbaik. 🤲` });
        }
        for (const [partnerId, info] of model.partners.get(p.id)) {
            const partner = model.people.get(partnerId);
            if (p.id < partnerId && info.date && info.status === 'menikah' && !p.deceased && !partner.deceased) {
                const next = nextOccurrence(info.date);
                const names = `${p.nickname || p.name} & ${partner.nickname || partner.name}`;
                events.push({ ...next, type: 'nikah', ids: [p.id, partnerId], title: names, detail: `Ulang tahun pernikahan ke-${next.count}`, message: `Selamat ulang tahun pernikahan ke-${next.count} untuk ${names}. Semoga selalu rukun dan bahagia. 💐` });
            }
        }
    }
    return events.sort((a, b) => a.days - b.days);
}

const todayIsoOf = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const countdown = (days) => (days === 0 ? 'Hari ini' : days === 1 ? 'Besok' : `${days} hari lagi`);
let eventType = 'semua';

export function renderMoments(host, model) {
    if (!model.people.size) {
        host.innerHTML = noData();
        return;
    }
    const all = upcomingEvents(model);
    const list = all.filter((event) => eventType === 'semua' || event.type === eventType);
    const months = new Map();
    for (const event of list) {
        const key = monthLong.format(event.date);
        if (!months.has(key)) months.set(key, []);
        months.get(key).push(event);
    }
    const kinds = { ultah: 'cake', haul: 'leaf', nikah: 'link' };

    host.innerHTML = `
    <div class="page page-narrow">
        <header class="page-head"><div><h1>Momen keluarga</h1><p>Ulang tahun, peringatan wafat, dan hari pernikahan setahun ke depan (kalender Masehi).</p></div></header>
        <div class="chips" role="group" aria-label="Jenis momen">
            ${[['semua', 'Semua'], ['ultah', 'Ulang tahun'], ['haul', 'Peringatan wafat'], ['nikah', 'Pernikahan']].map(([key, label]) => `<button type="button" data-type="${key}" aria-pressed="${eventType === key}">${label}</button>`).join('')}
        </div>
        ${[...months].map(([month, events]) => `
            <h2 class="month">${month}</h2>
            <ul class="events">${events.map((event) => `
                <li class="event event-${event.type} ${event.days <= 7 ? 'soon' : ''}">
                    <span class="event-date"><strong>${event.date.getDate()}</strong>${monthShort.format(event.date)}</span>
                    <button type="button" class="event-main" data-person="${event.ids[0]}">
                        ${avatar(model.people.get(event.ids[0]), 'avatar-sm')}
                        <span><strong>${esc(event.title)}</strong><small>${icon(kinds[event.type])} ${event.detail}</small></span>
                    </button>
                    <span class="event-when">${countdown(event.days)}</span>
                    <button type="button" class="icon-btn" data-copy="${all.indexOf(event)}" title="Salin ucapan" aria-label="Salin ucapan untuk ${esc(event.title)}">${icon('copy')}</button>
                </li>`).join('')}
            </ul>`).join('') || '<p class="muted">Belum ada momen. Lengkapi tanggal lahir, wafat, atau menikah pada data anggota.</p>'}
    </div>`;

    host.querySelector('.page').addEventListener('click', async (event) => {
        const chip = event.target.closest('[data-type]');
        const copy = event.target.closest('[data-copy]');
        if (chip) {
            eventType = chip.dataset.type;
            renderMoments(host, model);
        }
        if (copy) {
            await copyText(all[Number(copy.dataset.copy)].message);
            toast('Ucapan disalin. Tinggal tempel di grup keluarga.');
        }
    });
}

/* ---------- Hubungan ---------- */

export const pair = { a: null, b: null };

export function renderRelations(host, model) {
    if (model.people.size < 2) {
        host.innerHTML = emptyState('Butuh minimal dua anggota', 'Sebutan hubungan bisa dicek di sini setelah ada minimal dua anggota.', model.people.size ? '' : starterActions);
        return;
    }
    if (!model.people.has(pair.a)) pair.a = null;
    if (!model.people.has(pair.b)) pair.b = null;

    host.innerHTML = `
    <div class="page page-narrow">
        <header class="page-head"><div><h1>Siapanya siapa?</h1><p>Pilih dua anggota untuk mengetahui sebutan kekerabatannya. Cocok untuk acara kumpul keluarga.</p></div></header>
        <div class="relation-pick">
            <div class="field"><span>Saya adalah</span><div data-pick="a"></div></div>
            <button type="button" class="icon-btn" data-swap title="Tukar" aria-label="Tukar posisi">${icon('swap')}</button>
            <div class="field"><span>Ingin tahu tentang</span><div data-pick="b"></div></div>
        </div>
        <div class="relation-result" aria-live="polite"></div>
    </div>`;

    const result = host.querySelector('.relation-result');
    const paint = () => {
        if (!pair.a || !pair.b) {
            result.innerHTML = '<p class="muted center">Hasilnya muncul di sini setelah kedua nama dipilih.</p>';
            return;
        }
        const A = model.people.get(pair.a);
        const B = model.people.get(pair.b);
        const found = relation(model, pair.a, pair.b);
        if (!found) {
            result.innerHTML = '<div class="result-card"><h2>Belum terhubung</h2><p>Belum ada jalur keluarga di antara keduanya pada data saat ini.</p></div>';
            return;
        }
        const reverse = relation(model, pair.b, pair.a);
        const step = (id, i) => {
            if (!i) return '';
            const prev = model.people.get(found.path[i - 1]);
            const next = model.people.get(id);
            let word = next.gender === 'L' ? 'suami' : 'istri';
            if (next.fatherId === prev.id || next.motherId === prev.id) word = 'anak';
            else if (prev.fatherId === next.id) word = 'ayah';
            else if (prev.motherId === next.id) word = 'ibu';
            return `<li class="path-step" aria-hidden="true">${word}</li>`;
        };
        result.innerHTML = `
            <div class="result-card">
                <p>${esc(B.name)} adalah</p>
                <h2>${esc(found.term)}</h2>
                <p>dari ${esc(A.name)}</p>
                ${found.note ? `<p class="note">${esc(found.note)}</p>` : ''}
                ${pair.a !== pair.b && reverse ? `<p class="muted">Sebaliknya, ${esc(A.nickname || A.name)} adalah <strong>${esc(reverse.term.toLowerCase())}</strong> dari ${esc(B.nickname || B.name)}.</p>` : ''}
            </div>
            <h3>Jalur keluarga</h3>
            <ol class="path">${found.path.map((id, i) => {
        const p = model.people.get(id);
        return `${step(id, i)}<li><button type="button" data-person="${id}" class="${id === found.lca && found.path.length > 2 ? 'is-lca' : ''}">${avatar(p, 'avatar-sm')}<span>${esc(p.nickname || p.name)}</span>${id === found.lca && found.path.length > 2 ? '<small>titik temu</small>' : ''}</button></li>`;
    }).join('')}</ol>`;
    };

    const boxes = {};
    for (const key of ['a', 'b']) {
        boxes[key] = createCombobox(host.querySelector(`[data-pick="${key}"]`), {
            label: key === 'a' ? 'Saya adalah' : 'Ingin tahu tentang',
            placeholder: 'Ketik nama…',
            value: pair[key],
            getPeople: () => [...model.people.values()],
            onChange: (value) => { pair[key] = value; paint(); },
        });
    }
    host.querySelector('[data-swap]').addEventListener('click', () => {
        [pair.a, pair.b] = [pair.b, pair.a];
        boxes.a.value = pair.a;
        boxes.b.value = pair.b;
        paint();
    });
    paint();
}

