import { useEffect, useMemo, useReducer, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

import { components, groups, iconSrc, type Group } from './components';
import { select, useSelection } from './store';

interface SimNode {
    id: string;
    name: string;
    group: Group;
    x: number;
    y: number;
    vx: number;
    vy: number;
    pinned: boolean;
}

const ids = new Set(components.map((c) => c.id));
const EDGES: [string, string][] = [];
const NEIGHBORS = new Map<string, Set<string>>(components.map((c) => [c.id, new Set<string>()]));
for (const c of components) {
    for (const target of c.connects) {
        if (!ids.has(target) || NEIGHBORS.get(c.id)?.has(target)) continue;
        EDGES.push([c.id, target]);
        NEIGHBORS.get(c.id)?.add(target);
        NEIGHBORS.get(target)?.add(c.id);
    }
}

const rand = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const anchorOf = (group: Group, w: number, h: number) => {
    const i = groups.findIndex((g) => g.id === group);
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / groups.length;
    return { x: w / 2 + Math.cos(angle) * w * 0.38, y: h / 2 + Math.sin(angle) * h * 0.34 };
};

function seedNodes(w: number, h: number): SimNode[] {
    const random = rand(7);
    return components.map((c) => {
        const a = anchorOf(c.group, w, h);
        return {
            id: c.id,
            name: c.name,
            group: c.group,
            x: a.x + (random() - 0.5) * 120,
            y: a.y + (random() - 0.5) * 120,
            vx: 0,
            vy: 0,
            pinned: false,
        };
    });
}

function tick(nodes: SimNode[], w: number, h: number, alpha: number) {
    const index = new Map(nodes.map((n) => [n.id, n]));
    for (const n of nodes) {
        const a = anchorOf(n.group, w, h);
        n.vx += (a.x - n.x) * 0.045 * alpha;
        n.vy += (a.y - n.y) * 0.045 * alpha;
    }
    for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
            const a = nodes[i];
            const b = nodes[j];
            const dx = b.x - a.x || 0.01;
            const dy = b.y - a.y || 0.01;
            const d = Math.hypot(dx, dy);
            if (d > 124) continue;
            const push = ((124 - d) / d) * 0.12 * alpha;
            a.vx -= dx * push;
            a.vy -= dy * push;
            b.vx += dx * push;
            b.vy += dy * push;
        }
    }
    for (const [from, to] of EDGES) {
        const a = index.get(from);
        const b = index.get(to);
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 1;
        const pull = ((d - 110) / d) * 0.005 * alpha;
        a.vx += dx * pull;
        a.vy += dy * pull;
        b.vx -= dx * pull;
        b.vy -= dy * pull;
    }
    for (const n of nodes) {
        if (n.pinned) {
            n.vx = 0;
            n.vy = 0;
            continue;
        }
        n.vx *= 0.8;
        n.vy *= 0.8;
        n.x = Math.min(w - 74, Math.max(74, n.x + n.vx));
        n.y = Math.min(h - 46, Math.max(32, n.y + n.vy));
    }
}

function settle(nodes: SimNode[], w: number, h: number) {
    let alpha = 1;
    for (let i = 0; i < 320; i++) {
        tick(nodes, w, h, alpha);
        alpha = Math.max(0.05, alpha * 0.985);
    }
}

export default function ComponentGraph() {
    const { selectedId, visited } = useSelection();
    const box = useRef<HTMLDivElement>(null);
    const nodes = useRef<SimNode[]>([]);
    const size = useRef({ w: 0, h: 0 });
    const alpha = useRef(0);
    const frame = useRef(0);
    const drag = useRef<{ id: string; moved: boolean; sx: number; sy: number } | null>(null);
    const [, redraw] = useReducer((n: number) => n + 1, 0);
    const [hover, setHover] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const [focusGroup, setFocusGroup] = useState<Group | null>(null);
    const [touched, setTouched] = useState(false);

    const run = () => {
        if (frame.current) return;
        const step = () => {
            frame.current = 0;
            const { w, h } = size.current;
            tick(nodes.current, w, h, alpha.current);
            tick(nodes.current, w, h, alpha.current);
            alpha.current = drag.current ? Math.max(0.25, alpha.current * 0.98) : alpha.current * 0.965;
            redraw();
            if (alpha.current > 0.02 || drag.current) frame.current = requestAnimationFrame(step);
        };
        frame.current = requestAnimationFrame(step);
    };
    const heat = (value: number) => {
        alpha.current = Math.max(alpha.current, value);
        run();
    };

    useEffect(() => {
        const el = box.current;
        if (!el) return;
        const measure = () => {
            const { width, height } = el.getBoundingClientRect();
            if (!width || !height) return;
            const previous = size.current;
            if (nodes.current.length === 0) {
                size.current = { w: width, h: height };
                nodes.current = seedNodes(width, height);
                settle(nodes.current, width, height);
            } else {
                for (const n of nodes.current) {
                    n.x *= width / previous.w;
                    n.y *= height / previous.h;
                }
                size.current = { w: width, h: height };
                settle(nodes.current, width, height);
            }
            redraw();
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => {
            observer.disconnect();
            cancelAnimationFrame(frame.current);
            frame.current = 0;
        };
    }, []);

    const needle = query.trim().toLowerCase();
    const matches = useMemo(() => {
        const set = new Set<string>();
        for (const c of components) {
            const byQuery = needle && `${c.name} ${c.title ?? ''}`.toLowerCase().includes(needle);
            const byGroup = focusGroup && c.group === focusGroup;
            if ((needle && byQuery) || (!needle && byGroup)) set.add(c.id);
        }
        return set;
    }, [needle, focusGroup]);
    const filtering = Boolean(needle || focusGroup);

    const active = hover ?? selectedId;
    const near = NEIGHBORS.get(active) ?? new Set<string>();
    const lit = (id: string) => id === active || near.has(id);
    const byId = new Map(nodes.current.map((n) => [n.id, n]));
    const { w, h } = size.current;

    const point = (event: PointerEvent) => {
        const rect = box.current?.getBoundingClientRect();
        return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
    };
    const down = (id: string) => (event: PointerEvent) => {
        setTouched(true);
        event.currentTarget.setPointerCapture(event.pointerId);
        const p = point(event);
        drag.current = { id, moved: false, sx: p.x, sy: p.y };
        const node = byId.get(id);
        if (node) node.pinned = true;
        heat(0.4);
    };
    const move = (event: PointerEvent) => {
        const d = drag.current;
        const node = d && byId.get(d.id);
        if (!d || !node) return;
        const p = point(event);
        if (Math.hypot(p.x - d.sx, p.y - d.sy) > 4) d.moved = true;
        node.x = Math.min(w - 74, Math.max(64, p.x));
        node.y = Math.min(h - 46, Math.max(30, p.y));
        redraw();
    };
    const up = (event: PointerEvent) => {
        const d = drag.current;
        const node = d && byId.get(d.id);
        if (!d || !node) return;
        node.pinned = d.moved; // node yang diseret tetap di tempatnya sampai "Acak susunan"
        if (event.currentTarget.hasPointerCapture(event.pointerId))
            event.currentTarget.releasePointerCapture(event.pointerId);
        drag.current = null;
        if (!d.moved) select(d.id);
        heat(0.3);
    };
    const onKey = (id: string) => (event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            select(id);
        }
    };
    const shuffle = () => {
        const random = rand(Math.floor(Math.random() * 1e6));
        for (const n of nodes.current) {
            n.pinned = false;
            n.x = 64 + random() * (w - 128);
            n.y = 40 + random() * (h - 90);
        }
        alpha.current = 1;
        run();
    };

    return (
        <section className="kx__graph" aria-label="Graf komponen Kubernetes">
            <div className="kx__gbar">
                <label className="kx__search kx__search--inline">
                    <input
                        type="search"
                        aria-label="Cari komponen"
                        value={query}
                        placeholder="taint, HPA, Secret"
                        onChange={(event) => setQuery(event.target.value)}
                    />
                </label>
                <div className="kx__gchips" role="group" aria-label="Sorot kategori">
                    {groups.map((g) => (
                        <button
                            key={g.id}
                            type="button"
                            aria-pressed={focusGroup === g.id}
                            onClick={() => setFocusGroup((current) => (current === g.id ? null : g.id))}
                        >
                            {g.title}
                        </button>
                    ))}
                </div>
                <button type="button" className="kx__fs" onClick={shuffle}>
                    Acak susunan
                </button>
            </div>

            <div className="kx__canvas" ref={box}>
                <svg className="kx__gsvg" width={w} height={h} role="group" aria-label="Relasi antar komponen">
                    {groups.map((g) => {
                        const a = anchorOf(g.id, w, h);
                        return (
                            <text
                                key={g.id}
                                x={a.x}
                                y={a.y - 58}
                                textAnchor="middle"
                                className="kx__glabel"
                                data-dim={(filtering && focusGroup !== g.id) || undefined}
                            >
                                {g.title}
                            </text>
                        );
                    })}
                    {EDGES.map(([from, to]) => {
                        const a = byId.get(from);
                        const b = byId.get(to);
                        if (!a || !b) return null;
                        const on = from === active || to === active;
                        return (
                            <line
                                key={`${from}-${to}`}
                                x1={a.x}
                                y1={a.y}
                                x2={b.x}
                                y2={b.y}
                                className="kx__gedge"
                                data-on={on || undefined}
                                data-dim={(filtering && !(matches.has(from) || matches.has(to))) || undefined}
                            />
                        );
                    })}
                    {nodes.current.map((n) => {
                        const isSelected = n.id === selectedId;
                        const dim = filtering ? !matches.has(n.id) : !lit(n.id);
                        const showLabel = lit(n.id) || (filtering && matches.has(n.id)) || isSelected;
                        return (
                            <g
                                key={n.id}
                                className="kx__gnode"
                                transform={`translate(${n.x} ${n.y})`}
                                role="button"
                                tabIndex={0}
                                aria-pressed={isSelected}
                                aria-label={`${n.name}, ${groups.find((g) => g.id === n.group)?.title}`}
                                data-dim={dim || undefined}
                                data-lit={lit(n.id) || undefined}
                                data-match={(filtering && matches.has(n.id)) || undefined}
                                onPointerDown={down(n.id)}
                                onPointerMove={move}
                                onPointerUp={up}
                                onPointerCancel={up}
                                onPointerEnter={() => setHover(n.id)}
                                onPointerLeave={() => setHover(null)}
                                onFocus={() => setHover(n.id)}
                                onBlur={() => setHover(null)}
                                onKeyDown={onKey(n.id)}
                            >
                                {isSelected && <circle r="27" className="kx__gring" />}
                                <circle r="21" className="kx__gdisc" />
                                <image href={iconSrc(n.id)} x="-14" y="-14" width="28" height="28" />
                                {visited.includes(n.id) && <circle cx="15" cy="-15" r="4" className="kx__gseen" />}
                                <text
                                    y="38"
                                    textAnchor="middle"
                                    className="kx__gname"
                                    data-show={showLabel || undefined}
                                >
                                    {n.name}
                                </text>
                            </g>
                        );
                    })}
                </svg>
                {!touched && (
                    <p className="kx__ghint">
                        Seret node, arahkan kursor untuk melihat hubungannya, klik untuk detail.
                    </p>
                )}
            </div>
        </section>
    );
}
