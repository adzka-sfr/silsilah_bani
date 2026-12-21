// Menghitung posisi kartu dan garis pohon keluarga (tanpa menyentuh DOM).
import { compareSiblings, descendantsOf, parentsOf, partnersOf } from './model.js';

export const CARD_W = 172;
export const CARD_H = 204;
const COUPLE_GAP = 34;
const SIBLING_GAP = 30;
const TREE_GAP = 96;
export const ROW_H = CARD_H + 92;
const COUPLE_Y = 62;

export function layoutTree(model, { collapsed = new Set(), focusId = null } = {}) {
    const placed = new Set();
    const gender = (id) => model.people.get(id).gender;

    const refUnit = (id) => ({ head: id, members: [{ id, ref: true }], kids: [] });

    const hide = (cluster) => {
        const hidden = new Set();
        for (const member of cluster) for (const id of descendantsOf(model, member)) hidden.add(id);
        for (const id of [...hidden]) {
            placed.add(id);
            for (const partner of partnersOf(model, id)) placed.add(partner);
        }
        return hidden.size;
    };

    const build = (head) => {
        const cluster = [head];
        placed.add(head);
        for (let i = 0; i < cluster.length; i++) {
            for (const partner of partnersOf(model, cluster[i])) {
                if (!placed.has(partner)) {
                    placed.add(partner);
                    cluster.push(partner);
                }
            }
        }

        let order = [...cluster];
        if (order.length === 2 && gender(order[0]) === 'P') order.reverse();
        if (order.length > 2) order = [cluster[1], head, ...cluster.slice(2)];

        const unit = { head, members: order.map((id) => ({ id, ref: false })), kids: [], hidden: 0 };
        const childIds = [...new Set(cluster.flatMap((id) => model.children.get(id)))]
            .sort((a, b) => compareSiblings(model.people.get(a), model.people.get(b)));
        unit.hasChildren = childIds.length > 0;

        if (unit.hasChildren && collapsed.has(head)) {
            unit.hidden = hide(cluster);
            return unit;
        }
        for (const childId of childIds) {
            const parents = parentsOf(model, childId).filter((id) => cluster.includes(id));
            unit.kids.push({ childId, parents, unit: placed.has(childId) ? refUnit(childId) : build(childId) });
        }
        return unit;
    };

    const roots = [];
    if (focusId && model.people.has(focusId)) {
        roots.push(build(focusId));
    } else {
        const weight = new Map([...model.people.keys()].map((id) => [id, descendantsOf(model, id).size]));
        const ordered = [...model.people.keys()].sort((a, b) =>
            weight.get(b) - weight.get(a)
            || (gender(a) === 'L' ? 0 : 1) - (gender(b) === 'L' ? 0 : 1)
            || compareSiblings(model.people.get(a), model.people.get(b)));
        const passes = [
            (id) => !parentsOf(model, id).length && partnersOf(model, id).every((p) => !parentsOf(model, p).length),
            (id) => !parentsOf(model, id).length,
            () => true,
        ];
        for (const accept of passes) {
            for (const id of ordered) if (!placed.has(id) && accept(id)) roots.push(build(id));
        }
    }

    const ownWidth = (unit) => unit.members.length * CARD_W + (unit.members.length - 1) * COUPLE_GAP;
    const measure = (unit) => {
        const kidsWidth = unit.kids.reduce((sum, kid) => sum + measure(kid.unit), 0)
            + Math.max(0, unit.kids.length - 1) * SIBLING_GAP;
        unit.kidsWidth = kidsWidth;
        unit.width = Math.max(ownWidth(unit), kidsWidth);
        return unit.width;
    };

    const nodes = [];
    const couples = [];
    const links = [];
    const toggles = [];
    const rows = new Map();
    const baseGen = focusId && model.people.has(focusId) ? model.generation.get(focusId) - 1 : 0;

    const place = (unit, left) => {
        const gen = model.generation.get(unit.head);
        const y = (gen - baseGen - 1) * ROW_H;
        rows.set(gen, y);

        let cursor = left + (unit.width - unit.kidsWidth) / 2;
        const anchors = [];
        for (const kid of unit.kids) {
            place(kid.unit, cursor);
            anchors.push(kid.unit.positions.get(kid.childId));
            cursor += kid.unit.width + SIBLING_GAP;
        }

        // Orang tua diletakkan di tengah anak-anaknya, tanpa keluar dari lebar cabangnya.
        const own = ownWidth(unit);
        let center = left + unit.width / 2;
        if (anchors.length) {
            center = (anchors[0].x + anchors[anchors.length - 1].x) / 2 + CARD_W / 2;
            center = Math.min(Math.max(center, left + own / 2), left + unit.width - own / 2);
        }

        unit.positions = new Map();
        unit.members.forEach((member, i) => {
            const node = { id: member.id, ref: member.ref, x: center - own / 2 + i * (CARD_W + COUPLE_GAP), y };
            unit.positions.set(member.id, node);
            nodes.push(node);
        });

        const real = unit.members.filter((m) => !m.ref);
        for (let i = 0; i < real.length; i++) {
            for (let j = i + 1; j < real.length; j++) {
                const info = model.partners.get(real[i].id).get(real[j].id);
                if (!info) continue;
                const a = unit.positions.get(real[i].id);
                const b = unit.positions.get(real[j].id);
                couples.push({ ids: [a.id, b.id], x1: a.x + CARD_W, x2: b.x, y: y + COUPLE_Y, adjacent: j === i + 1, ax: a.x + CARD_W / 2, bx: b.x + CARD_W / 2, bottom: y + CARD_H, status: info.status });
            }
        }

        const groups = [...new Set(unit.kids.map((kid) => kid.parents.join('-')))];
        for (const kid of unit.kids) {
            const parents = kid.parents.map((id) => unit.positions.get(id)).sort((a, b) => a.x - b.x);
            const child = kid.unit.positions.get(kid.childId);
            const adjacent = parents.length === 2 && Math.abs(parents[1].x - parents[0].x - CARD_W - COUPLE_GAP) < 1;
            const from = adjacent
                ? { x: (parents[0].x + CARD_W + parents[1].x) / 2, y: y + COUPLE_Y }
                : { x: parents[parents.length - 1].x + CARD_W / 2, y: y + CARD_H };
            const offset = (groups.indexOf(kid.parents.join('-')) - (groups.length - 1) / 2) * 12;
            links.push({ child: kid.childId, parents: kid.parents, x1: from.x, y1: from.y, x2: child.x + CARD_W / 2, y2: child.y, busY: child.y - (ROW_H - CARD_H) / 2 + offset });
        }

        if (unit.hasChildren) {
            const first = unit.positions.get(unit.members[0].id);
            toggles.push({ head: unit.head, x: first.x + own / 2, y: y + CARD_H + 8, hidden: unit.hidden });
        }
    };

    let offset = 0;
    for (const root of roots) {
        measure(root);
        place(root, offset);
        offset += root.width + TREE_GAP;
    }

    const bounds = nodes.reduce((acc, n) => ({
        width: Math.max(acc.width, n.x + CARD_W),
        height: Math.max(acc.height, n.y + CARD_H + 30),
    }), { width: 0, height: 0 });

    return { nodes, couples, links, toggles, rows: [...rows].sort((a, b) => a[0] - b[0]), ...bounds };
}
