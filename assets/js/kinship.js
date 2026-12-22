// Menentukan sebutan hubungan keluarga: "B itu apanya A?"
import { ancestorsOf, parentsOf, partnersOf, compareSiblings } from './model.js';

const ANCESTOR = [null, null, 'Kakek|Nenek', 'Buyut', 'Canggah', 'Wareng'];
const DESCENDANT = [null, 'Anak', 'Cucu', 'Cicit', 'Canggah', 'Wareng'];
const COUSIN = [null, 'Sepupu', 'Sepupu dua kali (mindoan)', 'Sepupu tiga kali (mentelu)'];

const bySex = (person, male, female) => (person.gender === 'L' ? male : female);
const pick = (person, pair) => bySex(person, ...(pair.includes('|') ? pair.split('|') : [pair, pair]));

function ancestorTerm(person, depth) {
    if (depth === 1) return bySex(person, 'Ayah', 'Ibu');
    return ANCESTOR[depth] ? pick(person, ANCESTOR[depth]) : `Leluhur ${depth} generasi di atas`;
}

const descendantTerm = (depth) => DESCENDANT[depth] || `Keturunan ke-${depth}`;

// Jalur darah terdekat lewat leluhur bersama.
export function bloodPath(model, a, b) {
    const upA = ancestorsOf(model, a);
    const upB = ancestorsOf(model, b);
    let best = null;
    for (const [id, { depth }] of upA) {
        const other = upB.get(id);
        if (other && (!best || depth + other.depth < best.d1 + best.d2)) {
            best = { lca: id, d1: depth, d2: other.depth };
        }
    }
    if (!best) return null;

    const walk = (map) => {
        const chain = [];
        for (let id = best.lca; id !== null; id = map.get(id).via) chain.push(id);
        return chain;
    };
    best.path = [...walk(upA).reverse(), ...walk(upB).slice(1)];
    return best;
}

function bloodTerm(model, a, b, { d1, d2, path }) {
    const A = model.people.get(a);
    const B = model.people.get(b);

    if (d1 === 0) return { term: descendantTerm(d2) };
    if (d2 === 0) return { term: ancestorTerm(B, d1) };

    if (d1 === 1 && d2 === 1) {
        const known = (x, y) => x && y;
        let suffix = '';
        if (A.fatherId && A.fatherId === B.fatherId && known(A.motherId, B.motherId) && A.motherId !== B.motherId) suffix = ' seayah';
        if (A.motherId && A.motherId === B.motherId && known(A.fatherId, B.fatherId) && A.fatherId !== B.fatherId) suffix = ' seibu';
        const ranked = (A.birth && B.birth) || (A.birthOrder && B.birthOrder);
        const rank = !ranked ? 'Saudara' : compareSiblings(B, A) < 0 ? 'Kakak' : 'Adik';
        return { term: `${rank}${suffix} ${bySex(B, 'laki-laki', 'perempuan')}` };
    }

    const gap = d1 - d2;
    if (d2 === 1) {
        if (gap === 1) {
            // Sebutan Jawa bergantung pada lebih tua atau muda dari orang tua A.
            const parent = model.people.get(path[1]);
            let note = '';
            if (parent.birth && B.birth) {
                const older = B.birth < parent.birth;
                note = `Dalam bahasa Jawa: ${older ? bySex(B, 'Pakde', 'Bude') : bySex(B, 'Paklik', 'Bulik')}.`;
            }
            return { term: bySex(B, 'Paman', 'Bibi'), note };
        }
        return { term: ancestorTerm(B, gap), note: `Saudara dari leluhur ${gap} generasi di atas.` };
    }
    if (d1 === 1) {
        return { term: d2 === 2 ? 'Keponakan' : `${descendantTerm(d2 - 1)} keponakan` };
    }

    const degree = Math.min(d1, d2) - 1;
    const cousin = COUSIN[degree] || `Sepupu ${degree} kali`;
    if (gap === 0) return { term: cousin };
    const far = degree > 1 ? ' jauh' : '';
    if (gap === 1) return { term: `${bySex(B, 'Paman', 'Bibi')} sepupu${far}`, note: 'Sepupu dari orang tua.' };
    if (gap === -1) return { term: `Keponakan sepupu${far}`, note: 'Anak dari sepupu.' };
    if (gap > 1) return { term: `${ancestorTerm(B, gap)} sepupu${far}` };
    return { term: `${descendantTerm(-gap)} dari sepupu` };
}

// Jalur terpendek lewat hubungan apa pun, termasuk pernikahan.
function anyPath(model, a, b) {
    const from = new Map([[a, null]]);
    const queue = [a];
    while (queue.length) {
        const id = queue.shift();
        if (id === b) {
            const path = [];
            for (let step = b; step !== null; step = from.get(step)) path.unshift(step);
            return path;
        }
        for (const next of [...parentsOf(model, id), ...model.children.get(id), ...partnersOf(model, id)]) {
            if (!from.has(next)) {
                from.set(next, id);
                queue.push(next);
            }
        }
    }
    return null;
}

function marriageTerm(model, a, b) {
    const B = model.people.get(b);
    const spouseWord = (person, status) => (status === 'cerai' ? 'mantan ' : '') + bySex(person, 'suami', 'istri');
    const cap = (text) => text[0].toUpperCase() + text.slice(1);

    const direct = model.partners.get(a).get(b);
    if (direct) return { term: cap(spouseWord(B, direct.status)), path: [a, b] };

    // B adalah pasangan dari kerabat A.
    for (const [s, info] of model.partners.get(b)) {
        const blood = s === a ? null : bloodPath(model, a, s);
        if (!blood) continue;
        const path = [...blood.path, b];
        if (blood.d1 === 1 && blood.d2 === 0) return { term: bySex(B, 'Ayah tiri', 'Ibu tiri'), path };
        if (blood.d1 === 0 && blood.d2 === 1) return { term: 'Menantu', path };
        if (blood.d1 === 1 && blood.d2 === 1) return { term: 'Ipar', path };
        // Pasangan paman disebut bibi, pasangan nenek (saudara) disebut kakek, dan seterusnya.
        if (blood.d2 === 1 && blood.d1 >= 2) {
            const term = blood.d1 === 2 ? bySex(B, 'Paman', 'Bibi') : ancestorTerm(B, blood.d1 - 1);
            return { term, note: `${cap(spouseWord(B, info.status))} dari ${model.people.get(s).name}.`, path };
        }
        const relative = bloodTerm(model, a, s, blood).term.toLowerCase();
        return { term: `${cap(spouseWord(B, info.status))} dari ${relative}`, path };
    }

    // B adalah kerabat dari pasangan A.
    for (const [s, info] of model.partners.get(a)) {
        const blood = bloodPath(model, s, b);
        if (!blood) continue;
        const path = [a, ...blood.path];
        if (blood.d1 === 1 && blood.d2 === 0) return { term: bySex(B, 'Ayah mertua', 'Ibu mertua'), path };
        if (blood.d1 === 0 && blood.d2 === 1) return { term: 'Anak tiri', path };
        if (blood.d1 === 1 && blood.d2 === 1) return { term: 'Ipar', path };
        const relative = bloodTerm(model, s, b, blood).term;
        return { term: `${relative} dari pihak ${spouseWord(model.people.get(s), info.status)}`, path };
    }

    // Pasangan dari dua bersaudara.
    for (const s of partnersOf(model, a)) {
        for (const t of partnersOf(model, b)) {
            const blood = bloodPath(model, s, t);
            if (blood && blood.d1 === 1 && blood.d2 === 1) return { term: 'Biras', note: 'Pasangan dari dua orang yang bersaudara.', path: [a, ...blood.path, b] };
        }
    }

    // Orang tua dari menantu.
    for (const child of model.children.get(a)) {
        for (const inLaw of partnersOf(model, child)) {
            if (parentsOf(model, inLaw).includes(b)) return { term: 'Besan', path: [a, child, inLaw, b] };
        }
    }
    return null;
}

export function relation(model, a, b) {
    if (a === b) return { term: 'Orang yang sama', path: [a] };

    // Suami/istri didahulukan: dua orang yang menikah tetap suami-istri walau masih sepupu.
    if (model.partners.get(a).has(b)) return marriageTerm(model, a, b);

    const blood = bloodPath(model, a, b);
    if (blood) return { ...bloodTerm(model, a, b, blood), path: blood.path, lca: blood.lca, blood: true };

    const married = marriageTerm(model, a, b);
    if (married) return married;

    const path = anyPath(model, a, b);
    return path ? { term: 'Kerabat lewat pernikahan', path } : null;
}
