import { useEffect, useState } from 'react';

import { iconSrc } from './components';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/* HPA: jumlah replica mengikuti beban. Perhitungan keadaan stabil: replica = ceil(beban / (request x target)). */
const HPA = { request: 200, target: 50, min: 2, max: 10 };

export function HpaSim() {
    const [load, setLoad] = useState(300);
    const needed = Math.ceil(load / ((HPA.request * HPA.target) / 100));
    const replicas = clamp(needed, HPA.min, HPA.max);
    const util = Math.round((load / (replicas * HPA.request)) * 100);

    return (
        <div className="kx__sim">
            <label className="kx__range">
                <span>
                    Beban total: <b>{load}m CPU</b>
                </span>
                <input
                    type="range"
                    min={0}
                    max={1400}
                    step={50}
                    value={load}
                    onChange={(event) => setLoad(Number(event.target.value))}
                />
            </label>
            <div className="kx__pods" aria-label={`${replicas} Pod berjalan`}>
                {Array.from({ length: replicas }, (_, i) => (
                    <img key={i} src={iconSrc('pod')} alt="" width="36" height="36" />
                ))}
            </div>
            <p className="kx__readout">
                <b>{replicas} Pod</b>, rata-rata CPU {util}% dari request (target {HPA.target}%)
                {needed > HPA.max && ' · sudah di maxReplicas'}
                {needed < HPA.min && ' · sudah di minReplicas'}
            </p>
            <p className="kx__hint">
                Request {HPA.request}m per Pod, min {HPA.min}, max {HPA.max}. Rumus HPA: desiredReplicas =
                ceil[currentReplicas x currentMetric / targetMetric].
            </p>
        </div>
    );
}

/* VPA: yang disesuaikan adalah besar request satu Pod, bukan jumlah Pod. */
export function VpaSim() {
    const [usage, setUsage] = useState(150);
    const [request, setRequest] = useState(500);
    const verdict =
        request > usage * 2
            ? 'Request terlalu besar: resource terbuang. VPA akan menurunkannya.'
            : usage > request * 0.9
              ? 'Request terlalu kecil: Pod bisa di-throttle. VPA akan menaikkannya.'
              : 'Request sudah pas.';

    return (
        <div className="kx__sim">
            <label className="kx__range">
                <span>
                    Pemakaian CPU nyata: <b>{usage}m</b>
                </span>
                <input
                    type="range"
                    min={50}
                    max={1000}
                    step={10}
                    value={usage}
                    onChange={(event) => setUsage(Number(event.target.value))}
                />
            </label>
            <div className="kx__bars" role="img" aria-label={`Pemakaian ${usage}m, request ${request}m`}>
                <div>
                    <span>Pemakaian</span>
                    <i style={{ width: `${usage / 10}%` }} />
                </div>
                <div>
                    <span>Request</span>
                    <i style={{ width: `${request / 10}%` }} data-kind="request" />
                </div>
            </div>
            <p className="kx__readout">
                <b>Request {request}m.</b> {verdict}
            </p>
            <div className="kx__row">
                <button
                    type="button"
                    className="kx__chip"
                    onClick={() => setRequest(Math.ceil((usage * 1.2) / 10) * 10)}
                >
                    Terapkan rekomendasi VPA
                </button>
                <button type="button" className="kx__chip" onClick={() => setRequest(500)}>
                    Kembalikan ke 500m
                </button>
            </div>
            <p className="kx__hint">
                Margin 20% di sini penyederhanaan. VPA asli menghitung rekomendasi dari riwayat pemakaian.
            </p>
        </div>
    );
}

/* Deployment: control loop yang menjaga jumlah Pod dan mengganti versi satu per satu. */
interface SimPod {
    id: number;
    version: string;
    status: 'ContainerCreating' | 'Running' | 'Terminating';
}

function reconcile(prev: SimPod[], replicas: number, target: string, nextId: () => number): SimPod[] {
    const creating = prev.some((p) => p.status === 'ContainerCreating');
    const live = prev
        .filter((p) => p.status !== 'Terminating')
        .map((p): SimPod => (p.status === 'ContainerCreating' ? { ...p, status: 'Running' } : p));
    const old = live.filter((p) => p.version !== target);

    if (live.length < replicas || (old.length > 0 && !creating && live.length <= replicas)) {
        return [...live, { id: nextId(), version: target, status: 'ContainerCreating' }];
    }
    if (live.length > replicas && !creating) {
        const victim = old[0] ?? live[live.length - 1];
        return live.map((p): SimPod => (p.id === victim.id ? { ...p, status: 'Terminating' } : p));
    }
    return live;
}

export function DeploymentSim() {
    const [pods, setPods] = useState<SimPod[]>([1, 2, 3].map((id) => ({ id, version: 'v1', status: 'Running' })));
    const [replicas, setReplicas] = useState(3);
    const [target, setTarget] = useState('v1');
    const [counter, setCounter] = useState(3);

    useEffect(() => {
        const timer = setInterval(() => {
            setPods((prev) => {
                let id = counter;
                const next = reconcile(prev, replicas, target, () => ++id);
                if (id !== counter) setCounter(id);
                return next;
            });
        }, 800);
        return () => clearInterval(timer);
    }, [replicas, target, counter]);

    const remove = (id: number) =>
        setPods((prev) =>
            prev.map((p) => (p.id === id && p.status === 'Running' ? { ...p, status: 'Terminating' } : p)),
        );

    return (
        <div className="kx__sim">
            <div className="kx__pods kx__pods--named">
                {pods.map((p) => (
                    <button
                        key={p.id}
                        type="button"
                        className="kx__pod"
                        data-status={p.status}
                        onClick={() => remove(p.id)}
                        aria-label={`Hapus Pod web-${p.id}, ${p.version}, ${p.status}`}
                    >
                        <img src={iconSrc('pod')} alt="" width="32" height="32" />
                        <span>
                            web-{p.id} {p.version}
                        </span>
                        <small>{p.status}</small>
                    </button>
                ))}
            </div>
            <div className="kx__row">
                <button type="button" className="kx__chip" onClick={() => setReplicas((n) => clamp(n - 1, 1, 6))}>
                    Kurangi replica
                </button>
                <button type="button" className="kx__chip" onClick={() => setReplicas((n) => clamp(n + 1, 1, 6))}>
                    Tambah replica
                </button>
                <button type="button" className="kx__chip" onClick={() => setTarget((v) => (v === 'v1' ? 'v2' : 'v1'))}>
                    Rolling update ke {target === 'v1' ? 'v2' : 'v1'}
                </button>
            </div>
            <p className="kx__readout">
                <b>replicas: {replicas}</b>, image {target}
            </p>
            <p className="kx__hint">Klik sebuah Pod untuk menghapusnya, lalu lihat controller membuat penggantinya.</p>
        </div>
    );
}

/* Scheduler: filter node satu per satu, seperti pesan event FailedScheduling. */
const NODES = [
    { name: 'worker-1', disktype: 'ssd', zone: 'a', taint: false, base: 2 },
    { name: 'worker-2', disktype: 'hdd', zone: 'b', taint: false, base: 1 },
    { name: 'worker-3', disktype: 'ssd', zone: 'b', taint: true, base: 0 },
];

type Outcome = { node: string } | { pending: string } | null;

export function SchedulerSim() {
    const [selector, setSelector] = useState('');
    const [tolerate, setTolerate] = useState(false);
    const [antiAffinity, setAntiAffinity] = useState(false);
    const [spread, setSpread] = useState(false);
    const [added, setAdded] = useState([0, 0, 0]);
    const [outcome, setOutcome] = useState<Outcome>(null);

    const podsOn = (i: number) => NODES[i].base + added[i];
    const zoneCount = (zone: string) => NODES.reduce((sum, n, i) => (n.zone === zone ? sum + podsOn(i) : sum), 0);

    const schedule = () => {
        const reasons: string[] = [];
        const feasible: number[] = [];
        NODES.forEach((node, i) => {
            if (selector && node.disktype !== selector)
                return void reasons.push("didn't match Pod's node affinity/selector");
            if (node.taint && !tolerate) return void reasons.push('had untolerated taint {dedicated: gpu}');
            if (antiAffinity && podsOn(i) > 0) return void reasons.push("didn't match pod anti-affinity rules");
            if (spread) {
                const counts = ['a', 'b'].map((z) => zoneCount(z) + (z === node.zone ? 1 : 0));
                if (Math.max(...counts) - Math.min(...counts) > 1) {
                    return void reasons.push("didn't match pod topology spread constraints");
                }
            }
            feasible.push(i);
        });

        if (feasible.length === 0) {
            const tally = [...new Set(reasons)].map((r) => `${reasons.filter((x) => x === r).length} node(s) ${r}`);
            setOutcome({ pending: `0/${NODES.length} nodes are available: ${tally.join(', ')}.` });
            return;
        }
        const best = feasible.reduce((a, b) => (podsOn(b) < podsOn(a) ? b : a));
        setAdded((prev) => prev.map((n, i) => (i === best ? n + 1 : n)));
        setOutcome({ node: NODES[best].name });
    };

    const reset = () => {
        setAdded([0, 0, 0]);
        setOutcome(null);
    };

    return (
        <div className="kx__sim">
            <div className="kx__nodes">
                {NODES.map((node, i) => (
                    <div
                        key={node.name}
                        className="kx__node"
                        data-picked={outcome && 'node' in outcome && outcome.node === node.name}
                    >
                        <b>{node.name}</b>
                        <small>
                            disktype={node.disktype}, zone={node.zone}
                        </small>
                        {node.taint && <small className="kx__taint">taint dedicated=gpu:NoSchedule</small>}
                        <div className="kx__pods">
                            {Array.from({ length: podsOn(i) }, (_, k) => (
                                <img key={k} src={iconSrc('pod')} alt="" width="22" height="22" />
                            ))}
                        </div>
                    </div>
                ))}
            </div>
            <div className="kx__form">
                <label>
                    nodeSelector disktype
                    <select value={selector} onChange={(event) => setSelector(event.target.value)}>
                        <option value="">tanpa nodeSelector</option>
                        <option value="ssd">ssd</option>
                        <option value="hdd">hdd</option>
                    </select>
                </label>
                <label>
                    <input type="checkbox" checked={tolerate} onChange={(event) => setTolerate(event.target.checked)} />
                    Toleration untuk dedicated=gpu
                </label>
                <label>
                    <input
                        type="checkbox"
                        checked={antiAffinity}
                        onChange={(event) => setAntiAffinity(event.target.checked)}
                    />
                    Anti-affinity: tidak satu node dengan app=web
                </label>
                <label>
                    <input type="checkbox" checked={spread} onChange={(event) => setSpread(event.target.checked)} />
                    Topology spread antar zona, maxSkew 1
                </label>
            </div>
            <div className="kx__row">
                <button type="button" className="kx__chip" onClick={schedule}>
                    Jadwalkan Pod
                </button>
                <button type="button" className="kx__chip" onClick={reset}>
                    Reset node
                </button>
            </div>
            <p className="kx__readout" role="status">
                {outcome === null && 'Atur aturan Pod, lalu jadwalkan.'}
                {outcome && 'node' in outcome && (
                    <>
                        Scheduled: Pod web ditempatkan di <b>{outcome.node}</b>.
                    </>
                )}
                {outcome && 'pending' in outcome && (
                    <>
                        <b>Pending.</b> {outcome.pending}
                    </>
                )}
            </p>
        </div>
    );
}
