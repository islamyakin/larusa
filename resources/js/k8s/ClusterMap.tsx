import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { byId, iconSrc } from './components';
import { select } from './store';
import { useFullscreen } from './useFullscreen';

type NodeId = 'client' | 'ingress' | 'web' | 'api' | 'db' | 'dns';
type GroupId = 'web' | 'api' | 'db';
type PodStatus = 'ContainerCreating' | 'Running' | 'Terminating';
interface Pod {
    id: number;
    status: PodStatus;
}
type Pods = Record<GroupId, Pod[]>;
interface Flow {
    n: number;
    time: string;
    from: NodeId;
    to: NodeId;
    src: string;
    dst: string;
    port: string;
    ok: boolean;
    reason?: string;
}

const DESIRED: Record<GroupId, number> = { web: 3, api: 2, db: 1 };
const GROUPS: GroupId[] = ['web', 'api', 'db'];
const initialPods = (): Pods => ({
    web: [1, 2, 3].map((id) => ({ id, status: 'Running' })),
    api: [4, 5].map((id) => ({ id, status: 'Running' })),
    db: [6].map((id) => ({ id, status: 'Running' })),
});

const NODES: Record<NodeId, { x: number; y: number; w: number; h: number; name: string; sub: string; icon: string }> = {
    client: { x: 70, y: 165, w: 100, h: 76, name: 'Client', sub: 'luar cluster', icon: '/assets/icons/ui-globe.svg' },
    ingress: { x: 255, y: 165, w: 120, h: 76, name: 'Ingress', sub: 'web', icon: iconSrc('ingress') },
    web: { x: 460, y: 165, w: 150, h: 120, name: 'web', sub: 'Deployment', icon: iconSrc('deployment') },
    api: { x: 690, y: 165, w: 150, h: 120, name: 'api', sub: 'Deployment', icon: iconSrc('deployment') },
    db: { x: 920, y: 165, w: 150, h: 120, name: 'db', sub: 'StatefulSet', icon: iconSrc('statefulset') },
    dns: { x: 575, y: 315, w: 150, h: 56, name: 'kube-dns', sub: 'kube-system', icon: iconSrc('service') },
};

const EDGES = [
    {
        id: 'e1',
        from: 'client',
        to: 'ingress',
        port: '443',
        path: 'M120,165 L195,165',
        label: [157, 150],
        drop: [166, 165],
    },
    {
        id: 'e2',
        from: 'ingress',
        to: 'web',
        port: '80',
        path: 'M315,165 L385,165',
        label: [350, 150],
        drop: [362, 165],
    },
    { id: 'e3', from: 'web', to: 'api', port: '8080', path: 'M535,165 L615,165', label: [575, 150], drop: [592, 165] },
    { id: 'e4', from: 'api', to: 'db', port: '5432', path: 'M765,165 L845,165', label: [805, 150], drop: [822, 165] },
    {
        id: 'e5',
        from: 'web',
        to: 'db',
        port: '5432',
        path: 'M460,105 C460,20 920,20 920,105',
        label: [690, 28],
        drop: [812, 52],
    },
    {
        id: 'e6',
        from: 'web',
        to: 'dns',
        port: '53',
        path: 'M460,225 C460,300 470,315 500,315',
        label: [440, 290],
        drop: [470, 290],
    },
    {
        id: 'e7',
        from: 'api',
        to: 'dns',
        port: '53',
        path: 'M690,225 C690,300 680,315 650,315',
        label: [712, 290],
        drop: [680, 290],
    },
] as const;
const PICK = ['e1', 'e1', 'e1', 'e2', 'e2', 'e2', 'e3', 'e3', 'e3', 'e4', 'e4', 'e4', 'e5', 'e6', 'e7'];

const INFO: Record<NodeId, { title: string; text?: string; component?: string; also: string[] }> = {
    client: {
        title: 'Client',
        text: 'Pengguna di luar cluster. Traffic mereka masuk lewat Ingress.',
        also: ['ingress'],
    },
    ingress: { title: 'Ingress web', component: 'ingress', also: ['service'] },
    web: { title: 'Deployment web', component: 'deployment', also: ['service', 'replicaset'] },
    api: { title: 'Deployment api', component: 'deployment', also: ['service', 'hpa'] },
    db: { title: 'StatefulSet db', component: 'statefulset', also: ['persistentvolumeclaim', 'networkpolicy'] },
    dns: {
        title: 'kube-dns',
        text: 'CoreDNS menjawab nama DNS Service, misalnya web.production.svc.cluster.local.',
        also: ['service'],
    },
};

const POLICY = [
    'apiVersion: networking.k8s.io/v1',
    'kind: NetworkPolicy',
    'metadata:',
    '  name: db-allow-api',
    'spec:',
    '  podSelector: { matchLabels: { app: db } }',
    '  ingress:',
    '    - from:',
    '        - podSelector: { matchLabels: { app: api } }',
];

const running = (pods: Pods, group: GroupId) => pods[group].filter((p) => p.status === 'Running');
const isGroup = (id: NodeId): id is GroupId => id === 'web' || id === 'api' || id === 'db';
const clock = () => new Date().toLocaleTimeString('en-GB', { hour12: false });

function verdict(edge: (typeof EDGES)[number], pods: Pods, policy: boolean): { ok: boolean; reason?: string } {
    if (edge.id === 'e5' && policy) return { ok: false, reason: 'Policy denied' };
    if (isGroup(edge.to) && running(pods, edge.to).length === 0)
        return { ok: false, reason: 'Tidak ada Pod yang siap' };
    return { ok: true };
}

function reconcile(prev: Pods): Pods {
    const all = GROUPS.flatMap((g) => prev[g].map((p) => p.id));
    let id = Math.max(0, ...all);
    const next = { ...prev };
    for (const group of GROUPS) {
        const live = prev[group]
            .filter((p) => p.status !== 'Terminating')
            .map((p): Pod => (p.status === 'ContainerCreating' ? { ...p, status: 'Running' } : p));
        while (live.length < DESIRED[group]) live.push({ id: ++id, status: 'ContainerCreating' });
        next[group] = live;
    }
    return next;
}

export default function ClusterMap() {
    const fullscreen = useFullscreen();
    const svg = useRef<SVGSVGElement>(null);
    const [pods, setPods] = useState<Pods>(initialPods);
    const [policy, setPolicy] = useState(false);
    const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const [selected, setSelected] = useState<NodeId>('web');
    const [filter, setFilter] = useState<'all' | 'drop'>('all');
    const [flows, setFlows] = useState<Flow[]>([]);
    const [stats, setStats] = useState<Record<NodeId, { ok: number; drop: number }>>(
        () =>
            Object.fromEntries((Object.keys(NODES) as NodeId[]).map((n) => [n, { ok: 0, drop: 0 }])) as Record<
                NodeId,
                { ok: number; drop: number }
            >,
    );

    const live = useRef({ pods, policy });
    live.current = { pods, policy };
    const counter = useRef(0);

    useEffect(() => {
        const timer = setInterval(() => setPods(reconcile), 800);
        return () => clearInterval(timer);
    }, []);

    useEffect(() => {
        const el = svg.current;
        if (!el) return;
        if (paused) el.pauseAnimations();
        else el.unpauseAnimations();
    }, [paused]);

    useEffect(() => {
        if (paused) return;
        const timer = setInterval(() => {
            const edge = EDGES.find((e) => e.id === PICK[Math.floor(Math.random() * PICK.length)]) ?? EDGES[0];
            const { pods: now, policy: on } = live.current;
            const name = (node: NodeId) => {
                if (!isGroup(node)) return NODES[node].name;
                const ready = running(now, node);
                return ready.length ? `${node}-${ready[Math.floor(Math.random() * ready.length)].id}` : node;
            };
            const v = verdict(edge, now, on);
            const flow: Flow = {
                n: ++counter.current,
                time: clock(),
                from: edge.from,
                to: edge.to,
                src: name(edge.from),
                dst: name(edge.to),
                port: edge.port,
                ...v,
            };
            setFlows((prev) => [flow, ...prev].slice(0, 60));
            setStats((prev) => {
                const key = v.ok ? 'ok' : 'drop';
                return {
                    ...prev,
                    [edge.from]: { ...prev[edge.from], [key]: prev[edge.from][key] + 1 },
                    [edge.to]: { ...prev[edge.to], [key]: prev[edge.to][key] + 1 },
                };
            });
        }, 1100);
        return () => clearInterval(timer);
    }, [paused]);

    const kill = (group: GroupId, id: number) =>
        setPods((prev) => ({
            ...prev,
            [group]: prev[group].map((p) =>
                p.id === id && p.status === 'Running' ? { ...p, status: 'Terminating' } : p,
            ),
        }));
    const onKey = (action: () => void) => (event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            action();
        }
    };
    const open = (id: string) => {
        select(id);
        document.getElementById('explorer')?.scrollIntoView();
    };

    const info = INFO[selected];
    const component = info.component ? byId(info.component) : undefined;
    const shown = filter === 'drop' ? flows.filter((f) => !f.ok) : flows;
    const touches = (edge: (typeof EDGES)[number]) => edge.from === selected || edge.to === selected;

    return (
        <div className="kx__stage">
            <div className="kx__app kx__dark" ref={fullscreen.ref} data-max={fullscreen.full || undefined}>
                <div className="kx__titlebar">
                    <span className="d-win__dots" aria-hidden="true">
                        <i></i>
                        <i></i>
                        <i></i>
                    </span>
                    <b>Peta cluster</b>
                    <span className="kx__chipline">namespace: production</span>
                    <span className="kx__spacer"></span>
                    <button type="button" className="kx__fs" onClick={() => setPaused((p) => !p)} aria-pressed={paused}>
                        {paused ? 'Lanjutkan aliran' : 'Jeda aliran'}
                    </button>
                    <button type="button" className="kx__fs" onClick={fullscreen.toggle} aria-pressed={fullscreen.full}>
                        {fullscreen.full ? 'Keluar layar penuh' : 'Layar penuh'}
                    </button>
                </div>
                <div className="kx__mapbody">
                    <div className="kx__mapmain">
                        <div className="kx__svgwrap" tabIndex={0} role="group" aria-label="Diagram peta cluster">
                            <svg
                                ref={svg}
                                className="kx__svg"
                                viewBox="0 0 1040 360"
                                role="group"
                                aria-label="Peta aliran traffic antar layanan"
                            >
                                <defs>
                                    <marker
                                        id="kx-arrow"
                                        viewBox="0 0 8 8"
                                        refX="7"
                                        refY="4"
                                        markerWidth="7"
                                        markerHeight="7"
                                        orient="auto"
                                    >
                                        <path d="M0,0 L8,4 L0,8 z" fill="currentColor" />
                                    </marker>
                                </defs>

                                {EDGES.map((edge) => {
                                    const v = verdict(edge, pods, policy);
                                    return (
                                        <g
                                            key={edge.id}
                                            className="kx__edge"
                                            data-active={touches(edge) || undefined}
                                            data-dim={!touches(edge) || undefined}
                                            data-drop={!v.ok || undefined}
                                        >
                                            <path d={edge.path} fill="none" markerEnd="url(#kx-arrow)" />
                                            <text x={edge.label[0]} y={edge.label[1]} textAnchor="middle">
                                                :{edge.port}
                                            </text>
                                            {[0, 1, 2].slice(0, v.ok ? 3 : 2).map((i) => (
                                                <circle key={`${v.ok}-${i}`} r="4.5" className="kx__dot">
                                                    <animateMotion
                                                        dur="2.2s"
                                                        begin={`${-i * 0.73}s`}
                                                        repeatCount="indefinite"
                                                        path={edge.path}
                                                        {...(v.ok
                                                            ? {}
                                                            : {
                                                                  keyPoints: '0;0.62',
                                                                  keyTimes: '0;1',
                                                                  calcMode: 'linear',
                                                              })}
                                                    />
                                                    {!v.ok && (
                                                        <animate
                                                            attributeName="opacity"
                                                            values="1;1;0"
                                                            keyTimes="0;0.7;1"
                                                            dur="2.2s"
                                                            begin={`${-i * 0.73}s`}
                                                            repeatCount="indefinite"
                                                        />
                                                    )}
                                                </circle>
                                            ))}
                                            {!v.ok && (
                                                <g
                                                    className="kx__x"
                                                    transform={`translate(${edge.drop[0]} ${edge.drop[1]})`}
                                                >
                                                    <path d="M-6,-6 L6,6 M6,-6 L-6,6" />
                                                </g>
                                            )}
                                        </g>
                                    );
                                })}

                                {(Object.keys(NODES) as NodeId[]).map((id) => {
                                    const n = NODES[id];
                                    const group = isGroup(id) ? id : null;
                                    const list = group ? pods[group] : [];
                                    return (
                                        <g key={id}>
                                            <g
                                                className="kx__node"
                                                role="button"
                                                tabIndex={0}
                                                aria-pressed={selected === id}
                                                aria-label={`${n.name} ${n.sub}`}
                                                onClick={() => setSelected(id)}
                                                onKeyDown={onKey(() => setSelected(id))}
                                            >
                                                <rect
                                                    x={n.x - n.w / 2}
                                                    y={n.y - n.h / 2}
                                                    width={n.w}
                                                    height={n.h}
                                                    rx="12"
                                                />
                                                <image
                                                    href={n.icon}
                                                    className={id === 'client' ? 'kx__invert' : undefined}
                                                    x={n.x - n.w / 2 + 12}
                                                    y={n.y - n.h / 2 + 10}
                                                    width="30"
                                                    height="30"
                                                />
                                                <text
                                                    x={n.x - n.w / 2 + 50}
                                                    y={n.y - n.h / 2 + 26}
                                                    className="kx__nname"
                                                >
                                                    {n.name}{' '}
                                                    <tspan x={n.x - n.w / 2 + 50} dy="18" className="kx__nsub">
                                                        {n.sub}
                                                    </tspan>
                                                </text>
                                            </g>
                                            {group &&
                                                list.map((pod, i) => {
                                                    const px = n.x - (list.length * 38) / 2 + 6 + i * 38;
                                                    const py = n.y + n.h / 2 - 46;
                                                    return (
                                                        <g
                                                            key={pod.id}
                                                            className="kx__pod2"
                                                            data-status={pod.status}
                                                            role="button"
                                                            tabIndex={0}
                                                            aria-label={`Hapus Pod ${group}-${pod.id}, ${pod.status}`}
                                                            onClick={() => kill(group, pod.id)}
                                                            onKeyDown={onKey(() => kill(group, pod.id))}
                                                        >
                                                            <title>{`${group}-${pod.id}: ${pod.status}. Klik untuk menghapus.`}</title>
                                                            <rect x={px - 3} y={py - 3} width="32" height="32" rx="8" />
                                                            <image
                                                                href={iconSrc('pod')}
                                                                x={px}
                                                                y={py}
                                                                width="26"
                                                                height="26"
                                                            />
                                                        </g>
                                                    );
                                                })}
                                        </g>
                                    );
                                })}
                            </svg>
                        </div>

                        <div className="kx__flows">
                            <div className="kx__flowbar">
                                <p className="t-label">Flow terbaru</p>
                                <div className="kx__seg" role="tablist" aria-label="Filter flow">
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={filter === 'all'}
                                        onClick={() => setFilter('all')}
                                    >
                                        Semua
                                    </button>
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={filter === 'drop'}
                                        onClick={() => setFilter('drop')}
                                    >
                                        Dropped
                                    </button>
                                </div>
                            </div>
                            <div className="kx__flowlist" role="log" aria-label="Flow jaringan" tabIndex={0}>
                                {shown.length === 0 && (
                                    <p className="kx__empty">
                                        Belum ada flow{filter === 'drop' ? ' yang dijatuhkan' : ''}.
                                    </p>
                                )}
                                {shown.map((f) => (
                                    <button
                                        key={f.n}
                                        type="button"
                                        className="kx__flow"
                                        data-ok={f.ok}
                                        onClick={() => setSelected(f.from)}
                                    >
                                        <span>{f.time}</span>
                                        <span>
                                            {f.src} → {f.dst}
                                        </span>
                                        <span>:{f.port}</span>
                                        <b>{f.ok ? 'FORWARDED' : 'DROPPED'}</b>
                                        {f.reason && <small>{f.reason}</small>}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    <aside className="kx__detail" aria-live="polite">
                        <header className="kx__head">
                            {component ? (
                                <img src={iconSrc(component.id)} alt="" width="44" height="44" />
                            ) : (
                                <img
                                    src={NODES[selected].icon}
                                    alt=""
                                    width="44"
                                    height="44"
                                    className={selected === 'client' ? 'kx__invert' : undefined}
                                />
                            )}
                            <div>
                                <h3>{info.title}</h3>
                                <p className="t-label muted">
                                    {stats[selected].ok} diteruskan, {stats[selected].drop} dijatuhkan
                                </p>
                            </div>
                        </header>
                        <p>{info.text ?? component?.summary}</p>
                        <div className="kx__links">
                            {[info.component, ...info.also]
                                .filter((id): id is string => Boolean(id))
                                .map((id) => (
                                    <button key={id} type="button" className="kx__chip" onClick={() => open(id)}>
                                        <img src={iconSrc(id)} alt="" width="20" height="20" />
                                        {byId(id)?.name ?? id}
                                    </button>
                                ))}
                        </div>

                        <div className="kx__policy">
                            <button
                                type="button"
                                role="switch"
                                aria-checked={policy}
                                className="kx__switch"
                                onClick={() => setPolicy((p) => !p)}
                            >
                                <span aria-hidden="true"></span>
                                NetworkPolicy db-allow-api: {policy ? 'aktif' : 'mati'}
                            </button>
                            <p className="kx__hint">
                                {policy
                                    ? 'Hanya Pod app=api yang boleh ke db. Jalur web ke db sekarang DROPPED dengan alasan Policy denied.'
                                    : 'Tanpa NetworkPolicy semua Pod boleh saling terhubung, termasuk web langsung ke db.'}
                            </p>
                            {policy && (
                                <pre className="kx__code" aria-label="YAML NetworkPolicy" tabIndex={0}>
                                    <code>
                                        {POLICY.map((line, i) => (
                                            <span key={i} data-n={i + 1}>
                                                {line}
                                            </span>
                                        ))}
                                    </code>
                                </pre>
                            )}
                            <p className="kx__hint">
                                Klik sebuah Pod di peta untuk menghapusnya. Policy butuh CNI yang mendukungnya, seperti
                                Cilium.
                            </p>
                        </div>
                    </aside>
                </div>
            </div>
        </div>
    );
}
