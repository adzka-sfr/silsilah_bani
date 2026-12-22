// Halaman Kas: saldo dan riwayat untuk semua orang, pencatatan hanya untuk admin.
import { todayIso } from './model.js';
import { esc, formatDate, icon, toast } from './util.js';

const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const money = (amount) => rupiah.format(amount).replace(/\s/g, ' ');
const monthLong = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' });
const monthShort = new Intl.DateTimeFormat('id-ID', { month: 'short' });
const toDate = (iso) => new Date(...iso.split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n))));
const signed = (entry) => (entry.kind === 'masuk' ? entry.amount : -entry.amount);
const sum = (entries, kind) => entries.filter((e) => e.kind === kind).reduce((total, e) => total + e.amount, 0);

const CATEGORIES = ['Iuran', 'Donasi', 'Santunan', 'Konsumsi', 'Haul', 'Acara', 'Lainnya'];

export function createCash({ getCash, isAdmin, request, refresh, confirm }) {
    const filters = { year: '', kind: 'semua', query: '' };
    const dialog = document.querySelector('#cash-dialog');

    /* ---------- Formulir (admin) ---------- */

    function openForm(entry = null, preset = {}) {
        const data = entry || { kind: preset.kind || 'masuk', entry_date: preset.date || todayIso() };
        const categories = [...new Set([...CATEGORIES, ...getCash().map((e) => e.category).filter(Boolean)])];

        dialog.innerHTML = `
        <form method="dialog" novalidate>
            <header class="modal-head">
                <div><h2 id="cash-title">${entry ? 'Ubah catatan kas' : 'Catat kas'}</h2>
                <p>Catatan ini akan terlihat oleh semua pengunjung.</p></div>
                <button type="button" class="icon-btn" data-close aria-label="Tutup">${icon('close')}</button>
            </header>
            <div class="modal-body">
                <p class="form-error" role="alert" hidden></p>
                <div class="grid grid-one">
                    <div class="field" role="radiogroup" aria-label="Jenis catatan"><span>Jenis <b>*</b></span>
                        <div class="segmented">
                            <label><input type="radio" name="kind" value="masuk" ${data.kind === 'masuk' ? 'checked' : ''}><span>Uang masuk</span></label>
                            <label><input type="radio" name="kind" value="keluar" ${data.kind === 'keluar' ? 'checked' : ''}><span>Uang keluar</span></label>
                        </div>
                    </div>
                    <label class="field"><span>Jumlah (Rp) <b>*</b></span>
                        <input name="amount" inputmode="numeric" autocomplete="off" placeholder="0" value="${data.amount ? data.amount.toLocaleString('id-ID') : ''}"></label>
                    <label class="field"><span>Tanggal <b>*</b></span>
                        <input type="date" name="entry_date" max="${todayIso()}" value="${esc(data.entry_date)}"></label>
                    <label class="field"><span>Keterangan <b>*</b></span>
                        <input name="description" maxlength="200" placeholder="Contoh: Iuran bulanan Januari" value="${esc(data.description)}"></label>
                    <label class="field"><span>Kategori</span>
                        <input name="category" maxlength="60" list="cash-categories" autocomplete="off" value="${esc(data.category)}">
                        <datalist id="cash-categories">${categories.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
                    <label class="field"><span>Dari / untuk</span>
                        <input name="party" maxlength="120" placeholder="Nama penyumbang atau penerima" value="${esc(data.party)}"></label>
                </div>
            </div>
            <footer class="modal-foot">
                <button type="button" class="btn btn-text" data-close>Batal</button>
                ${entry ? '' : '<button type="button" class="btn btn-soft" data-again>Simpan & catat lagi</button>'}
                <button type="submit" class="btn btn-primary">Simpan</button>
            </footer>
        </form>`;

        const form = dialog.querySelector('form');
        const errorBox = form.querySelector('.form-error');
        const fail = (message, name) => {
            errorBox.textContent = message;
            errorBox.hidden = false;
            const target = form.elements[name];
            (target instanceof RadioNodeList ? target[0] : target)?.focus?.();
        };
        for (const button of form.querySelectorAll('[data-close]')) button.addEventListener('click', () => dialog.close());

        // Jumlah diberi titik ribuan saat diketik: 1500000 -> 1.500.000.
        form.elements.amount.addEventListener('input', (event) => {
            const digits = event.target.value.replace(/\D/g, '').slice(0, 10);
            event.target.value = digits ? Number(digits).toLocaleString('id-ID') : '';
        });

        // "Catat lagi" bukan tombol submit, supaya Enter di kolom isian memakai "Simpan".
        let again = false;
        form.querySelector('[data-again]')?.addEventListener('click', () => { again = true; form.requestSubmit(); });

        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            const addAnother = again;
            again = false;
            errorBox.hidden = true;

            const values = Object.fromEntries(new FormData(form));
            const amount = Number(String(values.amount).replace(/\D/g, ''));
            if (!amount) return fail('Jumlah wajib diisi dengan angka lebih dari 0.', 'amount');
            if (!values.entry_date) return fail('Tanggal wajib diisi.', 'entry_date');
            if (!values.description.trim()) return fail('Keterangan wajib diisi.', 'description');

            // Pengeluaran yang membuat saldo minus biasanya salah ketik atau saldo awal belum dicatat.
            const base = getCash().reduce((total, e) => total + (e.id === entry?.id ? 0 : signed(e)), 0);
            const after = base + (values.kind === 'masuk' ? amount : -amount);
            if (values.kind === 'keluar' && after < 0) {
                const agreed = await confirm({
                    title: 'Saldo akan menjadi minus',
                    body: `Pengeluaran ${money(amount)} lebih besar daripada saldo kas (${money(base)}). Jika saldo awal belum dicatat, catat dulu sebagai uang masuk. Tetap simpan?`,
                    action: 'Tetap simpan',
                });
                if (!agreed) return;
            }

            const buttons = form.querySelectorAll('.modal-foot button');
            buttons.forEach((button) => { button.disabled = true; });
            const result = await request({
                action: 'cash_save', id: entry?.id ?? null, kind: values.kind, amount, entry_date: values.entry_date,
                description: values.description, category: values.category, party: values.party,
            });
            buttons.forEach((button) => { button.disabled = false; });
            if (!result.ok) return fail(result.error, result.field);

            refresh();
            if (addAnother) {
                openForm(null, { kind: values.kind, date: values.entry_date });
                toast('Catatan tersimpan.');
            } else {
                dialog.close();
                toast(entry ? 'Catatan diperbarui.' : 'Catatan kas tersimpan.');
            }
        });

        if (!dialog.open) dialog.showModal();
        (entry ? form.elements.description : form.elements.amount).focus();
    }

    async function remove(entry) {
        const agreed = await confirm({
            title: 'Hapus catatan ini?',
            body: `${entry.kind === 'masuk' ? 'Uang masuk' : 'Uang keluar'} ${money(entry.amount)}: ${entry.description} (${formatDate(entry.entry_date)}). Saldo akan dihitung ulang.`,
            action: 'Hapus catatan',
        });
        if (!agreed) return;
        const result = await request({ action: 'cash_delete', id: entry.id });
        if (!result.ok) return toast(result.error, 'error');
        refresh();
        toast('Catatan dihapus.');
    }

    /* ---------- Unduhan ---------- */

    function exportCsv(entries) {
        const cell = (value) => `"${String(value ?? '').replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`;
        const rows = entries.map((e) => [e.entry_date, e.kind === 'masuk' ? 'Masuk' : 'Keluar', e.amount, e.description, e.category, e.party, e.balance]);
        const csv = [['Tanggal', 'Jenis', 'Jumlah (Rp)', 'Keterangan', 'Kategori', 'Dari/untuk', 'Saldo (Rp)'], ...rows].map((row) => row.map(cell).join(',')).join('\r\n');
        const anchor = document.createElement('a');
        anchor.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
        anchor.download = `kas-keluarga-${todayIso()}.csv`;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
    }

    /* ---------- Tampilan ---------- */

    function render(host) {
        // Saldo berjalan dihitung dari seluruh catatan (terlama dulu), terlepas dari saringan yang aktif.
        let running = 0;
        const all = getCash().map((e) => ({ ...e, balance: (running += signed(e)) }));
        const years = [...new Set(all.map((e) => e.entry_date.slice(0, 4)))].sort().reverse();
        if (!years.includes(filters.year)) filters.year = '';
        const latest = all.at(-1);

        host.innerHTML = `
        <div class="page page-narrow">
            <header class="page-head">
                <div><h1>Kas keluarga</h1><p>Saldo serta riwayat uang masuk dan keluar.${isAdmin ? '' : ' Pencatatan dilakukan oleh admin.'}</p></div>
                <div class="head-actions">
                    ${all.length ? `<button type="button" class="btn btn-soft" data-export>${icon('download')} Unduh CSV</button>` : ''}
                    ${isAdmin ? `<button type="button" class="btn btn-primary" data-new>${icon('plus')} Catat kas</button>` : ''}
                </div>
            </header>

            <div class="cash-summary">
                <div class="cash-balance"><span>Saldo kas</span><strong class="${running < 0 ? 'minus' : ''}">${money(running)}</strong>
                    <small>${latest ? `Catatan terakhir ${esc(formatDate(latest.entry_date))}` : 'Belum ada catatan'}</small></div>
                <div class="stat"><strong class="cash-in">${money(sum(all, 'masuk'))}</strong><span>Total uang masuk</span></div>
                <div class="stat"><strong class="cash-out">${money(sum(all, 'keluar'))}</strong><span>Total uang keluar</span></div>
            </div>

            ${all.length ? `
            <div class="cash-filters">
                <input type="search" data-filter="query" placeholder="Cari catatan…" aria-label="Cari keterangan, kategori, atau nama" value="${esc(filters.query)}">
                ${years.length > 1 ? `<div class="period" role="group" aria-label="Periode">
                    <button type="button" class="period-all" data-period-all>Semua tahun</button>
                    <div class="period-year">
                        <button type="button" class="period-step" data-step="1" aria-label="Tahun sebelumnya">${icon('chev-l')}</button>
                        <input class="period-input" data-year-input size="4" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="Tahun (ketik untuk melompat)">
                        <button type="button" class="period-step" data-step="-1" aria-label="Tahun berikutnya">${icon('chev-r')}</button>
                    </div>
                </div>` : ''}
                <div class="chips chips-fill" role="group" aria-label="Jenis catatan">
                    ${[['semua', 'Semua'], ['masuk', 'Uang masuk'], ['keluar', 'Uang keluar']].map(([key, label]) => `<button type="button" data-kind="${key}" aria-pressed="${filters.kind === key}">${label}</button>`).join('')}
                </div>
            </div>` : ''}
            <p class="result-count" aria-live="polite" data-summary></p>
            <div data-list></div>
        </div>`;

        // Penggeser tahun: panah berpindah antartahun yang punya catatan; tahun juga bisa diketik.
        const period = host.querySelector('.period');
        const yearInput = host.querySelector('[data-year-input]');
        const syncPeriod = () => {
            if (!period) return;
            const shown = filters.year || years[0];
            const index = years.indexOf(shown);
            period.querySelector('[data-period-all]').setAttribute('aria-pressed', String(!filters.year));
            period.querySelector('.period-year').classList.toggle('active', Boolean(filters.year));
            yearInput.value = shown;
            period.querySelector('[data-step="1"]').disabled = index >= years.length - 1;
            period.querySelector('[data-step="-1"]').disabled = index <= 0;
        };
        const setYear = (year) => { filters.year = year; syncPeriod(); paint(); };
        const nearestYear = (typed) => years.reduce((best, y) => (Math.abs(y - typed) < Math.abs(best - typed) ? y : best), years[0]);

        const list = host.querySelector('[data-list]');
        const summary = host.querySelector('[data-summary]');
        const paint = () => {
            const query = filters.query.trim().toLowerCase();
            const shown = all.filter((e) => (!filters.year || e.entry_date.startsWith(filters.year))
                && (filters.kind === 'semua' || e.kind === filters.kind)
                && (!query || [e.description, e.category, e.party].some((text) => text?.toLowerCase().includes(query))))
                .sort((a, b) => (a.entry_date === b.entry_date ? b.id - a.id : a.entry_date < b.entry_date ? 1 : -1));

            const filtered = Boolean(filters.year || query || filters.kind !== 'semua');
            summary.textContent = !all.length ? '' : filtered
                ? `${shown.length} catatan · masuk ${money(sum(shown, 'masuk'))} · keluar ${money(sum(shown, 'keluar'))}`
                : `${shown.length} catatan`;

            if (!all.length) {
                list.innerHTML = `<div class="empty"><span class="empty-mark">${icon('wallet')}</span><h2>Belum ada catatan kas</h2>
                    <p>${isAdmin ? 'Mulai dengan mencatat saldo awal sebagai uang masuk.' : 'Catatan kas akan tampil di sini setelah diisi oleh admin.'}</p></div>`;
                return;
            }
            if (!shown.length) {
                list.innerHTML = '<p class="muted">Tidak ada catatan yang cocok dengan saringan ini.</p>';
                return;
            }

            const months = new Map();
            for (const entry of shown) {
                const key = entry.entry_date.slice(0, 7);
                if (!months.has(key)) months.set(key, []);
                months.get(key).push(entry);
            }
            list.innerHTML = [...months].map(([key, entries]) => `
                <h3 class="month-head"><span class="month-name">${esc(monthLong.format(toDate(`${key}-01`)))}</span>
                    <span class="month-sum">${[['masuk', '+', 'cash-in'], ['keluar', '−', 'cash-out']].map(([kind, sign, tone]) => (sum(entries, kind) ? `<span class="${tone}"><span class="sr-only">${kind === 'masuk' ? 'Masuk' : 'Keluar'} </span>${sign} ${money(sum(entries, kind))}</span>` : '')).join('')}</span></h3>
                <ul class="cash-list">${entries.map((e) => {
        const date = toDate(e.entry_date);
        const detail = [e.category, e.party].filter(Boolean).join(' · ');
        return `<li class="cash-row">
                        <span class="cash-date ${e.kind}"><strong>${date.getDate()}</strong>${monthShort.format(date)}</span>
                        <div class="cash-main"><strong>${esc(e.description)}</strong>${detail ? `<small>${esc(detail)}</small>` : ''}</div>
                        <div class="cash-amount"><strong class="${e.kind === 'masuk' ? 'cash-in' : 'cash-out'}"><span class="sr-only">${e.kind === 'masuk' ? 'Uang masuk' : 'Uang keluar'} </span>${e.kind === 'masuk' ? '+' : '−'} ${money(e.amount)}</strong>
                            <small>Saldo ${money(e.balance)}</small></div>
                        ${isAdmin ? `<div class="cash-actions">
                            <button type="button" class="icon-btn" data-edit="${e.id}" title="Ubah" aria-label="Ubah catatan ${esc(e.description)}">${icon('edit')}</button>
                            <button type="button" class="icon-btn danger" data-del="${e.id}" title="Hapus" aria-label="Hapus catatan ${esc(e.description)}">${icon('trash')}</button></div>` : ''}
                    </li>`;
    }).join('')}</ul>`).join('');
        };
        paint();
        syncPeriod();

        host.onchange = (event) => {
            if (!event.target.matches('[data-year-input]')) return;
            const typed = event.target.value.replace(/\D/g, '');
            if (typed.length === 4) setYear(nearestYear(Number(typed)));
            else syncPeriod();
        };
        host.onfocusin = (event) => { if (event.target.matches('[data-year-input]')) event.target.select(); };
        host.oninput = (event) => {
            const key = event.target.dataset.filter;
            if (!key) return;
            filters[key] = event.target.value;
            paint();
        };
        host.onclick = (event) => {
            const kind = event.target.closest('[data-kind]');
            if (kind) {
                filters.kind = kind.dataset.kind;
                for (const chip of host.querySelectorAll('[data-kind]')) chip.setAttribute('aria-pressed', String(chip === kind));
                paint();
            }
            if (event.target.closest('[data-period-all]')) setYear('');
            const step = event.target.closest('[data-step]');
            if (step && !step.disabled) {
                // Dari "Semua tahun", ketukan pertama memilih tahun yang sedang tampil; berikutnya baru berpindah.
                setYear(filters.year ? years[years.indexOf(filters.year) + Number(step.dataset.step)] : years[0]);
            }
            const find = (attribute) => all.find((e) => e.id === Number(event.target.closest(`[${attribute}]`)?.getAttribute(attribute)));
            if (event.target.closest('[data-new]')) openForm();
            if (event.target.closest('[data-export]')) exportCsv(all);
            if (event.target.closest('[data-edit]')) openForm(find('data-edit'));
            if (event.target.closest('[data-del]')) remove(find('data-del'));
        };
    }

    return { render };
}
