// Mengubah data mentah dari server menjadi graf keluarga.

/**
 * Saudara (satu orang tua, termasuk saudara tiri) diurutkan sekali per kelompok, sehingga hasilnya konsisten
 * walau data tidak lengkap. Aturannya: bila semua saudara punya "Anak ke-", itu yang dipakai; bila tidak,
 * tetapi semuanya punya tanggal lahir, tanggal lahir yang dipakai; selain itu yang berurutan lebih dulu.
 * Membandingkan satu per satu (urutan dulu, lalu tanggal) bisa saling bertentangan bila isiannya sebagian.
 */
const dateKey = (p) => p.birth || '9999';
const byDate = (a, b) => (dateKey(a) < dateKey(b) ? -1 : dateKey(a) > dateKey(b) ? 1 : 0);
const byOrder = (a, b) => (a.birthOrder || 99) - (b.birthOrder || 99);

function rankSiblings(people) {
    const root = new Map([...people.keys()].map((id) => [id, id]));
    const find = (id) => {
        while (root.get(id) !== id) {
            root.set(id, root.get(root.get(id)));
            id = root.get(id);
        }
        return id;
    };
    const kidsOf = new Map();
    for (const p of people.values()) {
        for (const parent of [p.fatherId, p.motherId]) {
            if (parent) kidsOf.set(parent, [...(kidsOf.get(parent) || []), p.id]);
        }
    }
    for (const kids of kidsOf.values()) for (const kid of kids) root.set(find(kid), find(kids[0]));

    const groups = new Map();
    for (const kids of kidsOf.values()) {
        for (const kid of kids) {
            const key = find(kid);
            if (!groups.has(key)) groups.set(key, new Set());
            groups.get(key).add(people.get(kid));
        }
    }
    for (const [key, set] of groups) {
        const members = [...set];
        const compare = members.every((m) => m.birthOrder) ? (a, b) => byOrder(a, b) || byDate(a, b)
            : members.every((m) => m.birth) ? (a, b) => byDate(a, b) || byOrder(a, b)
                : (a, b) => byOrder(a, b) || byDate(a, b);
        members.sort((a, b) => compare(a, b) || a.id - b.id);
        members.forEach((m, index) => { m.sibGroup = key; m.sibRank = index; });
    }
}

export function compareSiblings(a, b) {
    if (a.sibGroup !== undefined && a.sibGroup === b.sibGroup) return a.sibRank - b.sibRank;
    // Bukan saudara (mis. daftar semua anggota satu generasi): tanggal lahir, lalu urutan, lalu nomor.
    return byDate(a, b) || byOrder(a, b) || a.id - b.id;
}

export function ageBetween(from, to) {
    const [y1, m1, d1] = from.split('-').map(Number);
    const [y2, m2, d2] = to.split('-').map(Number);
    return y2 - y1 - (m2 < m1 || (m2 === m1 && d2 < d1) ? 1 : 0);
}

export function todayIso() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function buildModel(data) {
    const today = todayIso();
    const people = new Map();
    for (const row of data.members) {
        people.set(row.id, {
            id: row.id,
            name: row.full_name,
            nickname: row.nickname || '',
            gender: row.gender,
            birth: row.birth_date || '',
            // Untuk pengunjung, tanggal lahir lengkap disamarkan di server dan hanya tahunnya yang dikirim.
            birthYear: row.birth_year || (row.birth_date ? Number(row.birth_date.slice(0, 4)) : null),
            birthPlace: row.birth_place || '',
            // Lahir lebih dari 120 tahun lalu dianggap sudah wafat walau belum ditandai.
            deceased: Boolean(Number(row.is_deceased)) || Boolean(row.death_date)
                || Boolean(row.birth_date && ageBetween(row.birth_date, today) > 120),
            markedDeceased: Boolean(Number(row.is_deceased)),
            death: row.death_date || '',
            burial: row.burial_place || '',
            fatherId: row.father_id || null,
            motherId: row.mother_id || null,
            birthOrder: row.birth_order || null,
            occupation: row.occupation || '',
            city: row.city || '',
            notes: row.notes || '',
            photo: row.photo_version || null,
        });
    }

    const partners = new Map([...people.keys()].map((id) => [id, new Map()]));
    const link = (a, b, info) => {
        partners.get(a).set(b, info);
        partners.get(b).set(a, info);
    };
    for (const m of data.marriages) {
        if (people.has(m.person1_id) && people.has(m.person2_id)) {
            link(m.person1_id, m.person2_id, { status: m.status, date: m.marriage_date || '', recorded: true });
        }
    }

    const children = new Map([...people.keys()].map((id) => [id, []]));
    for (const person of people.values()) {
        if (!people.has(person.fatherId)) person.fatherId = null;
        if (!people.has(person.motherId)) person.motherId = null;
        if (person.fatherId) children.get(person.fatherId).push(person.id);
        if (person.motherId) children.get(person.motherId).push(person.id);
        // Ayah dan ibu seorang anak tetap digambar berdampingan walau pernikahannya belum dicatat.
        if (person.fatherId && person.motherId && !partners.get(person.fatherId).has(person.motherId)) {
            link(person.fatherId, person.motherId, { status: 'menikah', date: '', recorded: false });
        }
    }
    rankSiblings(people);
    for (const list of children.values()) list.sort((a, b) => compareSiblings(people.get(a), people.get(b)));

    const model = { people, partners, children };
    model.generation = computeGenerations(model);
    return model;
}

export const parentsOf = (model, id) => {
    const person = model.people.get(id);
    return [person.fatherId, person.motherId].filter(Boolean);
};

export const partnersOf = (model, id) => [...model.partners.get(id).keys()];

export function siblingsOf(model, id) {
    const found = new Set();
    for (const parent of parentsOf(model, id)) {
        for (const child of model.children.get(parent)) if (child !== id) found.add(child);
    }
    return [...found].sort((a, b) => compareSiblings(model.people.get(a), model.people.get(b)));
}

export function descendantsOf(model, id) {
    const found = new Set();
    const queue = [id];
    while (queue.length) {
        for (const child of model.children.get(queue.pop())) {
            if (!found.has(child)) {
                found.add(child);
                queue.push(child);
            }
        }
    }
    return found;
}

// Map leluhur -> { depth, via }, termasuk diri sendiri (depth 0). "via" = anak pada jalur menuju titik awal.
export function ancestorsOf(model, id) {
    const found = new Map([[id, { depth: 0, via: null }]]);
    let frontier = [id];
    for (let depth = 1; frontier.length; depth++) {
        const next = [];
        for (const current of frontier) {
            for (const parent of parentsOf(model, current)) {
                if (!found.has(parent)) {
                    found.set(parent, { depth, via: current });
                    next.push(parent);
                }
            }
        }
        frontier = next;
    }
    return found;
}

function computeGenerations(model) {
    const ids = [...model.people.keys()];
    const gen = new Map(ids.map((id) => [id, 1]));
    const raise = (id, value) => {
        if (gen.get(id) >= value) return false;
        gen.set(id, value);
        return true;
    };

    // Batas iterasi menjaga agar data yang janggal (mis. menikah lintas generasi) tidak berputar terus.
    for (let pass = 0, changed = true; changed && pass < ids.length + 5; pass++) {
        changed = false;
        for (const id of ids) {
            const parents = parentsOf(model, id);
            for (const parent of parents) changed = raise(id, gen.get(parent) + 1) || changed;
            for (const partner of partnersOf(model, id)) changed = raise(partner, gen.get(id)) || changed;
            const kids = model.children.get(id);
            if (!parents.length && kids.length) {
                changed = raise(id, Math.min(...kids.map((kid) => gen.get(kid))) - 1) || changed;
            }
        }
    }

    // Setiap keluarga yang tidak saling terhubung dimulai dari generasi 1.
    const seen = new Set();
    for (const start of ids) {
        if (seen.has(start)) continue;
        const group = [start];
        seen.add(start);
        for (let i = 0; i < group.length; i++) {
            const id = group[i];
            for (const next of [...parentsOf(model, id), ...model.children.get(id), ...partnersOf(model, id)]) {
                if (!seen.has(next)) {
                    seen.add(next);
                    group.push(next);
                }
            }
        }
        const offset = Math.min(...group.map((id) => gen.get(id))) - 1;
        for (const id of group) gen.set(id, gen.get(id) - offset);
    }
    return gen;
}
