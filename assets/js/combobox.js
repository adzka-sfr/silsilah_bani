// Kotak pilih dengan pencarian, bisa dipakai dengan mouse, sentuh, maupun keyboard.
import { avatar, esc, icon, lifeYears } from './util.js';

let counter = 0;

export function createCombobox(host, { getPeople, value = null, placeholder, label, onChange, keepValue = true }) {
    const id = `combo-${++counter}`;
    let selected = value;
    let options = [];
    let active = 0;

    host.classList.add('combo');
    host.innerHTML = `
        <span class="combo-icon">${icon('search')}</span>
        <input type="text" role="combobox" autocomplete="off" aria-expanded="false" aria-controls="${id}" aria-label="${esc(label)}" placeholder="${esc(placeholder)}">
        <button type="button" class="combo-clear" aria-label="Kosongkan pilihan" hidden>${icon('close')}</button>
        <ul class="combo-list" id="${id}" role="listbox" hidden></ul>`;
    const input = host.querySelector('input');
    const list = host.querySelector('ul');
    const clear = host.querySelector('.combo-clear');

    const show = () => {
        const person = getPeople().find((p) => p.id === selected);
        input.value = person && keepValue ? person.name : '';
        clear.hidden = !input.value;
    };

    const close = () => {
        list.hidden = true;
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
    };

    const paint = () => {
        list.innerHTML = options.length
            ? options.map((p, i) => `<li id="${id}-${i}" role="option" data-i="${i}" aria-selected="${i === active}">${avatar(p, 'avatar-xs')}<span><strong>${esc(p.name)}</strong><small>${esc([p.nickname, lifeYears(p)].filter(Boolean).join(' · '))}</small></span></li>`).join('')
            : '<li class="combo-none">Tidak ada yang cocok</li>';
        if (options.length) {
            input.setAttribute('aria-activedescendant', `${id}-${active}`);
            list.children[active]?.scrollIntoView({ block: 'nearest' });
        }
    };

    const open = (query = '') => {
        const needle = query.trim().toLowerCase();
        options = getPeople()
            .filter((p) => !needle || `${p.name} ${p.nickname}`.toLowerCase().includes(needle))
            .sort((a, b) => a.name.localeCompare(b.name, 'id'))
            .slice(0, 50);
        active = 0;
        list.hidden = false;
        input.setAttribute('aria-expanded', 'true');
        paint();
    };

    const choose = (person) => {
        selected = person ? person.id : null;
        show();
        close();
        onChange?.(selected);
    };

    input.addEventListener('focus', () => { input.select(); open(); });
    input.addEventListener('click', () => { if (list.hidden) open(); });
    input.addEventListener('input', () => { clear.hidden = !input.value; open(input.value); });
    input.addEventListener('blur', () => {
        close();
        if (!input.value && selected !== null && keepValue) choose(null);
        else show();
    });
    input.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (list.hidden) return open(input.value);
            active = (active + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % (options.length || 1);
            paint();
        } else if (event.key === 'Enter' && !list.hidden) {
            event.preventDefault();
            if (options[active]) choose(options[active]);
        } else if (event.key === 'Escape' && !list.hidden) {
            event.preventDefault();
            event.stopPropagation();
            close();
        }
    });
    list.addEventListener('pointerdown', (event) => event.preventDefault());
    list.addEventListener('click', (event) => {
        event.preventDefault();
        const item = event.target.closest('[data-i]');
        if (item) choose(options[Number(item.dataset.i)]);
    });
    clear.addEventListener('click', () => { choose(null); input.focus(); });

    show();
    return {
        get value() { return selected; },
        set value(next) { selected = next; show(); },
        input,
    };
}
