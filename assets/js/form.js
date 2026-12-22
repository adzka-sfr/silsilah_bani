// Formulir tambah/ubah anggota.
import { createCombobox } from './combobox.js';
import { cropPhoto } from './crop.js';
import { ancestorsOf, descendantsOf, partnersOf, siblingsOf, todayIso } from './model.js';
import { avatar, esc, icon, paintIcons, toast } from './util.js';

export function createForm({ dialog, getModel, submit, confirm, isDemo }) {
    let dirty = false;

    const askClose = async () => {
        if (!dirty || await confirm({ title: 'Tutup tanpa menyimpan?', body: 'Isian yang belum disimpan akan hilang.', action: 'Buang isian' })) {
            dirty = false;
            dialog.close();
        }
    };
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); askClose(); });

    /**
     * open({ id })                      ubah anggota
     * open({ preset, linkChild, title }) anggota baru dengan hubungan yang sudah terisi
     */
    return function open({ id = null, preset = {}, linkChild = null, title } = {}) {
        const model = getModel();
        const person = id ? model.people.get(id) : null;
        const data = person || { gender: '', ...preset };
        let photo;
        dirty = false;

        const marriages = person
            // Ayah-ibu seorang anak digambar berdampingan walau pernikahannya belum dicatat; itu tidak ikut disimpan.
            ? partnersOf(model, id).map((partnerId) => ({ partnerId, ...model.partners.get(id).get(partnerId) })).filter((m) => m.recorded)
            : (preset.partners || []).map((partnerId) => ({ partnerId, status: 'menikah', date: '' }));

        const field = (name, label, value, attrs = '', wide = false) => `
            <label class="field ${wide ? 'wide' : ''}"><span>${label}</span>
                <input name="${name}" value="${esc(value || '')}" ${attrs}></label>`;

        dialog.innerHTML = `
        <form method="dialog" novalidate>
            <header class="modal-head">
                <div><h2 id="form-title">${esc(title || (person ? 'Ubah data anggota' : 'Tambah anggota'))}</h2>
                <p>Hanya nama dan jenis kelamin yang wajib. Sisanya bisa dilengkapi nanti.</p></div>
                <button type="button" class="icon-btn" data-close aria-label="Tutup">${icon('close')}</button>
            </header>
            <div class="modal-body">
                <p class="form-error" role="alert" hidden></p>

                <fieldset>
                    <legend>Identitas</legend>
                    <div class="photo-row">
                        <div class="photo-preview" data-preview></div>
                        <div>
                            <label class="btn btn-soft">${icon('camera')} Pilih foto<input type="file" accept="image/*" data-photo class="sr-only"></label>
                            <button type="button" class="btn btn-text" data-remove-photo ${person?.photo ? '' : 'hidden'}>Hapus foto</button>
                        </div>
                    </div>
                    <div class="grid">
                        ${field('full_name', 'Nama lengkap <b>*</b>', data.name, 'maxlength="160" required', true)}
                        ${field('nickname', 'Nama panggilan', data.nickname, 'maxlength="60"')}
                        <div class="field" role="radiogroup" aria-label="Jenis kelamin"><span>Jenis kelamin <b>*</b></span>
                            <div class="segmented">
                                <label><input type="radio" name="gender" value="L" ${data.gender === 'L' ? 'checked' : ''}><span>Laki-laki</span></label>
                                <label><input type="radio" name="gender" value="P" ${data.gender === 'P' ? 'checked' : ''}><span>Perempuan</span></label>
                            </div>
                        </div>
                        ${field('birth_date', 'Tanggal lahir', data.birth, `type="date" max="${todayIso()}"`)}
                        ${field('birth_place', 'Tempat lahir', data.birthPlace, 'maxlength="120"')}
                    </div>
                </fieldset>

                <fieldset>
                    <legend>Keluarga</legend>
                    <div class="grid">
                        <div class="field"><span>Ayah</span><div data-combo="father"></div></div>
                        <div class="field"><span>Ibu</span><div data-combo="mother"></div></div>
                        ${field('birth_order', 'Anak ke-', data.birthOrder, 'type="number" min="1" max="40" inputmode="numeric" placeholder="Opsional"')}
                        <div class="field wide"><span>Pasangan</span>
                            <div data-marriages></div>
                            <button type="button" class="btn btn-soft btn-small" data-add-marriage>${icon('plus')} Tambah pasangan</button>
                        </div>
                    </div>
                </fieldset>

                <fieldset>
                    <legend>Kehidupan & catatan</legend>
                    <label class="switch"><input type="checkbox" name="is_deceased" ${person?.markedDeceased || person?.death ? 'checked' : ''}><span></span> Sudah wafat</label>
                    <div class="grid" data-late>
                        ${field('death_date', 'Tanggal wafat (bila tahu)', data.death, `type="date" max="${todayIso()}"`)}
                        ${field('burial_place', 'Lokasi makam', data.burial, 'maxlength="160"')}
                    </div>
                    <div class="grid">
                        ${field('occupation', 'Pekerjaan', data.occupation, 'maxlength="120"')}
                        ${field('city', 'Domisili', data.city, 'maxlength="120"')}
                        <label class="field wide"><span>Cerita / catatan</span>
                            <textarea name="notes" rows="3" maxlength="2000" placeholder="Kenangan, kiprah, atau pesan yang ingin diwariskan">${esc(data.notes || '')}</textarea></label>
                    </div>
                </fieldset>
            </div>
            <footer class="modal-foot">
                <button type="button" class="btn btn-text" data-close>Batal</button>
                ${person ? '' : '<button type="button" class="btn btn-soft" data-again>Simpan & tambah lagi</button>'}
                <button type="submit" class="btn btn-primary" value="save">Simpan</button>
            </footer>
        </form>`;

        const form = dialog.querySelector('form');
        const excluded = new Set(id ? [id, ...descendantsOf(model, id)] : []);
        if (linkChild) excluded.add(linkChild);
        const everyone = () => [...model.people.values()];
        // Orang tua, anak, dan saudara tidak bisa menjadi pasangan; server juga menolaknya.
        const kin = new Set(id ? [...ancestorsOf(model, id).keys(), ...descendantsOf(model, id), ...siblingsOf(model, id)] : []);

        const motherBox = createCombobox(form.querySelector('[data-combo="mother"]'), {
            label: 'Ibu', placeholder: 'Belum diketahui', value: data.motherId || null,
            getPeople: () => everyone().filter((p) => p.gender === 'P' && !excluded.has(p.id)),
            onChange: (value) => { dirty = true; suggestPartner(value, fatherBox); },
        });
        const fatherBox = createCombobox(form.querySelector('[data-combo="father"]'), {
            label: 'Ayah', placeholder: 'Belum diketahui', value: data.fatherId || null,
            getPeople: () => everyone().filter((p) => p.gender === 'L' && !excluded.has(p.id)),
            onChange: (value) => { dirty = true; suggestPartner(value, motherBox); },
        });
        // Memilih satu orang tua otomatis mengisi pasangannya bila hanya ada satu.
        function suggestPartner(chosen, other) {
            if (!chosen || other.value) return;
            const list = partnersOf(model, chosen).filter((p) => !excluded.has(p));
            if (list.length === 1) other.value = list[0];
        }

        const box = form.querySelector('[data-marriages]');
        const rows = [];
        const addMarriage = (marriage = { partnerId: null, status: 'menikah', date: '' }) => {
            const element = document.createElement('div');
            element.className = 'marriage-row';
            element.innerHTML = `<div data-partner></div>
                <select aria-label="Status pernikahan"><option value="menikah">Menikah</option><option value="cerai">Bercerai</option></select>
                <input type="date" aria-label="Tanggal menikah" title="Tanggal menikah" max="${todayIso()}" value="${esc(marriage.date)}">
                <button type="button" class="icon-btn" aria-label="Hapus pasangan ini">${icon('trash')}</button>`;
            box.append(element);
            element.querySelector('select').value = marriage.status;
            const combo = createCombobox(element.querySelector('[data-partner]'), {
                label: 'Nama pasangan', placeholder: 'Pilih pasangan', value: marriage.partnerId,
                getPeople: () => {
                    const gender = new FormData(form).get('gender');
                    return everyone().filter((p) => p.id !== id && p.gender !== gender && !kin.has(p.id)
                        && !rows.some((row) => row.combo !== combo && row.combo.value === p.id));
                },
                onChange: () => { dirty = true; },
            });
            const row = { element, combo };
            rows.push(row);
            element.querySelector('.icon-btn').addEventListener('click', () => {
                rows.splice(rows.indexOf(row), 1);
                element.remove();
                dirty = true;
            });
        };
        marriages.forEach(addMarriage);
        form.querySelector('[data-add-marriage]').addEventListener('click', () => { addMarriage(); rows.at(-1).combo.input.focus(); });

        const preview = form.querySelector('[data-preview]');
        const removeButton = form.querySelector('[data-remove-photo]');
        const paintPreview = () => {
            const name = form.elements.full_name.value || '?';
            const gender = new FormData(form).get('gender') || 'L';
            preview.innerHTML = photo
                ? `<span class="avatar avatar-xl"><img src="${photo}" alt="Pratinjau foto"></span>`
                : avatar({ id, name, gender, photo: photo === '' ? null : person?.photo }, 'avatar-xl');
        };
        form.querySelector('[data-photo]').addEventListener('change', async (event) => {
            const file = event.target.files[0];
            event.target.value = ''; // supaya berkas yang sama bisa dipilih lagi
            if (!file) return;
            try {
                const cropped = await cropPhoto(file);
                if (!cropped) return;
                photo = cropped;
                removeButton.hidden = false;
                dirty = true;
                paintPreview();
            } catch {
                toast('Foto tidak bisa dibaca. Gunakan JPG atau PNG.', 'error');
            }
        });
        removeButton.addEventListener('click', () => { photo = ''; removeButton.hidden = true; dirty = true; paintPreview(); });

        const late = form.querySelector('[data-late]');
        const syncLate = () => { late.hidden = !form.elements.is_deceased.checked; };
        form.addEventListener('change', (event) => {
            if (event.target.name === 'is_deceased') syncLate();
            if (event.target.name === 'gender') paintPreview();
        });
        form.addEventListener('input', (event) => {
            dirty = true;
            if (event.target.name === 'full_name') paintPreview();
        });
        for (const button of form.querySelectorAll('[data-close]')) button.addEventListener('click', askClose);

        const errorBox = form.querySelector('.form-error');
        const fail = (message, name) => {
            errorBox.textContent = message;
            errorBox.hidden = false;
            errorBox.scrollIntoView({ block: 'nearest' });
            const target = form.elements[name];
            (target instanceof RadioNodeList ? target[0] : target)?.focus?.();
        };

        // Tombol "tambah lagi" bukan tombol submit, supaya Enter di kolom isian memakai "Simpan".
        let again = false;
        form.querySelector('[data-again]')?.addEventListener('click', () => { again = true; form.requestSubmit(); });

        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            const addAnother = again;
            again = false;
            errorBox.hidden = true;
            const values = Object.fromEntries(new FormData(form));
            if (!values.full_name?.trim()) return fail('Nama wajib diisi.', 'full_name');
            if (!values.gender) return fail('Pilih jenis kelamin.', 'gender');
            if (isDemo) return fail('Ini mode contoh, jadi data tidak disimpan.');

            const late = Boolean(values.is_deceased);
            const payload = {
                ...values,
                action: 'save',
                id,
                is_deceased: late,
                death_date: late ? values.death_date : '',
                father_id: fatherBox.value,
                mother_id: motherBox.value,
                link_child: linkChild,
                marriages: rows.filter((row) => row.combo.value).map((row) => ({
                    partner_id: row.combo.value,
                    status: row.element.querySelector('select').value,
                    marriage_date: row.element.querySelector('input[type="date"]').value,
                })),
            };
            if (photo !== undefined) payload.photo = photo;

            const buttons = form.querySelectorAll('.modal-foot button');
            buttons.forEach((button) => { button.disabled = true; });
            const result = await submit(payload);
            buttons.forEach((button) => { button.disabled = false; });
            if (!result.ok) return fail(result.error, result.field);

            dirty = false;
            if (addAnother) {
                // Orang tua tetap terisi supaya mudah memasukkan saudara berikutnya.
                open({ preset: { fatherId: fatherBox.value, motherId: motherBox.value }, title: 'Tambah anggota berikutnya' });
                toast(`${values.full_name.trim()} tersimpan.`);
            } else {
                dialog.close();
                result.done();
            }
        });

        paintPreview();
        syncLate();
        paintIcons(dialog);
        if (!dialog.open) dialog.showModal();
        dialog.querySelector('.modal-body').scrollTop = 0;
        form.elements.full_name.focus();
    };
}
