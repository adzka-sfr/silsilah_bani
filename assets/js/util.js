import { ageBetween, todayIso } from './model.js';

const ICONS = {
    tree: '<rect x="9" y="3" width="6" height="5" rx="1.5"/><rect x="3" y="16" width="6" height="5" rx="1.5"/><rect x="15" y="16" width="6" height="5" rx="1.5"/><path d="M12 8v4M6 16v-4h12v4"/>',
    people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 5a3.5 3.5 0 0 1 0 6.5M17.5 14.8c2.2.6 3.6 2.4 4 5.2"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/><circle cx="12" cy="15.5" r="1.4" fill="currentColor"/>',
    link: '<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1.6 1.6M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1.6-1.6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    wallet: '<path d="M4 7a2 2 0 0 1 2-2h11v4M4 7v11a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1V10a1 1 0 0 0-1-1H6a2 2 0 0 1-2-2Z"/><circle cx="16" cy="14.5" r="1.2" fill="currentColor"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3M14 9l2 2"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    logout: '<path d="M14 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8M10 12h11M17 8l4 4-4 4"/>',
    'chev-l': '<path d="m15 5-7 7 7 7"/>',
    'chev-r': '<path d="m9 5 7 7-7 7"/>',
    minus: '<path d="M5 12h14"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/>',
    fit: '<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4"/>',
    expand: '<path d="m7 6 5 5 5-5M7 13l5 5 5-5"/>',
    print: '<path d="M7 9V3h10v6M7 17H4a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-3"/><rect x="7" y="14" width="10" height="7"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4ZM13.5 6.5l4 4"/>',
    trash: '<path d="M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
    focus: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/><path d="M12 1.5V4M12 20v2.5M1.5 12H4M20 12h2.5"/>',
    download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    swap: '<path d="M7 7h13l-3-3M17 17H4l3 3"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.5"/>',
    pin: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
    work: '<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M8 8V5h8v3M3 13h18"/>',
    cake: '<path d="M4 21h16M5 21v-8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v8M12 11V8M5 16c2.5 2 4.5-2 7 0s4.500 2 7 0"/><circle cx="12" cy="5" r="1.3"/>',
    leaf: '<path d="M5 19C4 10 10 4 20 4c0 10-6 16-15 15Zm0 0 8-8"/>',
};

export function icon(name) {
    if (name === 'kawung') {
        return '<svg viewBox="0 0 32 32" aria-hidden="true" fill="currentColor"><ellipse cx="16" cy="8.5" rx="4.2" ry="6.5"/><ellipse cx="16" cy="23.5" rx="4.2" ry="6.5"/><ellipse cx="8.500" cy="16" rx="6.5" ry="4.2"/><ellipse cx="23.5" cy="16" rx="6.5" ry="4.2"/><circle cx="16" cy="16" r="2.2"/></svg>';
    }
    return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
}

export const paintIcons = (root) => {
    for (const el of root.querySelectorAll('[data-icon]')) el.innerHTML = icon(el.dataset.icon);
};

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const toDate = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
};
const longDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
export const formatDate = (iso) => (iso ? longDate.format(toDate(iso)) : '');

/** Usia dalam tahun. Bila hanya tahun lahir yang diketahui (tampilan pengunjung), usia dihitung dari selisih tahun. */
export function ageOf(person) {
    if (person.birth) return !person.deceased || person.death ? ageBetween(person.birth, person.death || todayIso()) : null;
    return person.birthYear && !person.deceased ? new Date().getFullYear() - person.birthYear : null;
}

export function lifeYears(person) {
    const born = person.birth ? person.birth.slice(0, 4) : String(person.birthYear || '');
    if (person.deceased) {
        const died = person.death.slice(0, 4);
        return born || died ? `${born || '?'} – ${died || '?'}` : 'Telah wafat';
    }
    return born ? `${born} · ${ageOf(person)} th` : (person.gender === 'L' ? 'Laki-laki' : 'Perempuan');
}

export const lateTitle = (person) => (person.gender === 'L' ? 'Alm.' : 'Almh.');

export function initials(name) {
    // Gelar seperti "H.", "Hj.", "Drs." tidak ikut dijadikan inisial.
    const words = name.trim().split(/\s+/);
    const meaningful = words.filter((word) => !/\.$/.test(word));
    return (meaningful.length ? meaningful : words).slice(0, 2).map((word) => [...word][0]).join('').toUpperCase() || '?';
}

export function avatar(person, extra = '') {
    const inner = person.photo
        ? `<img src="photo.php?id=${person.id}&v=${person.photo}" alt="" loading="lazy" draggable="false">`
        : `<span>${esc(initials(person.name))}</span>`;
    return `<span class="avatar ${person.gender === 'P' ? 'avatar-p' : 'avatar-l'} ${extra}">${inner}</span>`;
}

export function toast(message, type = 'ok') {
    const box = document.createElement('div');
    box.className = `toast toast-${type}`;
    box.textContent = message;
    // Di dalam dialog modal, notifikasi harus ikut berada di dalamnya agar terlihat.
    const host = document.querySelector('dialog[open]') || document.getElementById('toasts').parentElement;
    let stack = host.querySelector(':scope > .toasts');
    if (!stack) {
        stack = document.createElement('div');
        stack.className = 'toasts';
        stack.setAttribute('aria-live', 'polite');
        host.append(stack);
    }
    stack.append(box);
    setTimeout(() => box.remove(), 3800);
}

export async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
    } catch {
        // Clipboard API hanya tersedia di https/localhost.
        const area = document.createElement('textarea');
        area.value = text;
        document.body.append(area);
        area.select();
        document.execCommand('copy');
        area.remove();
    }
}
