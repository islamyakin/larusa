import { useMemo, useState } from 'react';

import Exam from './Exam';
import {
    CheckList,
    ClusterList,
    EditorHelp,
    fmtTime,
    ScoreCard,
    Terminal,
    useTicker,
    YamlEditor,
} from './PlaygroundParts';
import { challenges, type Challenge, type Check } from './playground/challenges';
import { apply, inspect, simulate, type Applied, type Line } from './playground/engine';
import { useFullscreen } from './useFullscreen';

const KEY = 'larusa:lab-done';
const RESULTS = 'larusa:lab-results';
const drafts = new Map<string, string>();

interface Result {
    seconds: number;
    attempts: number;
    helped: boolean;
}

function read<T>(key: string, fallback: T): T {
    try {
        const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
        return (parsed ?? fallback) as T;
    } catch {
        return fallback;
    }
}
function save(key: string, value: unknown) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Penyimpanan diblokir: progres hanya berlaku selama halaman terbuka.
    }
}

function Lab({
    challenge,
    number,
    onSolved,
    next,
}: {
    challenge: Challenge;
    number: number;
    onSolved: (result: Result) => void;
    next?: () => void;
}) {
    const preloaded = useMemo<Applied[]>(
        () => (challenge.preload ? apply(challenge.preload, []).store : []),
        [challenge],
    );
    const [draft, setDraft] = useState(() => drafts.get(challenge.id) ?? challenge.starter);
    const [store, setStore] = useState<Applied[]>(preloaded);
    const [lines, setLines] = useState<Line[]>([]);
    const [attempts, setAttempts] = useState(0);
    const [tab, setTab] = useState<'check' | 'cluster'>('check');
    const [hints, setHints] = useState(0);
    const [helped, setHelped] = useState(false);
    const [stopped, setStopped] = useState<number | null>(null);
    const [seconds, setSeconds] = useTicker(stopped === null);

    const view = useMemo(() => simulate(store), [store]);
    const checks: Check[] = useMemo(() => challenge.check(view, store), [challenge, view, store]);
    const solved = attempts > 0 && checks.every((c) => c.ok);

    const change = (value: string) => {
        setDraft(value);
        drafts.set(challenge.id, value);
    };
    const run = () => {
        const result = apply(draft, store);
        const nextView = simulate(result.store);
        setStore(result.store);
        setLines([...result.lines, ...inspect(challenge.inspect, nextView)]);
        setAttempts((n) => n + 1);
        setTab('check');
        if (challenge.check(nextView, result.store).every((c) => c.ok)) {
            setStopped((current) => current ?? seconds);
            onSolved({ seconds, attempts: attempts + 1, helped });
        }
    };
    const reset = () => {
        change(challenge.starter);
        setStore(preloaded);
        setLines([]);
        setAttempts(0);
        setHints(0);
        setHelped(false);
        setStopped(null);
        setSeconds(0);
    };

    return (
        <>
            <section className="kx__labmain" aria-label={`Tantangan ${number}: ${challenge.title}`}>
                <header className="kx__goal">
                    <p className="t-label">Tantangan {number}</p>
                    <h3>{challenge.title}</h3>
                    <p>{challenge.goal}</p>
                    <p className="kx__meta" role="timer" aria-label="Waktu mengerjakan">
                        Waktu {fmtTime(stopped ?? seconds)} · Percobaan {attempts} · Petunjuk {hints}
                    </p>
                    <a className="link" href={challenge.docs.href} target="_blank" rel="noopener noreferrer">
                        Dokumentasi resmi: {challenge.docs.label}
                    </a>
                </header>

                <YamlEditor value={draft} onChange={change} onRun={run} />

                <div className="kx__actions">
                    <button type="button" className="kx__run" onClick={run}>
                        Terapkan (kubectl apply)
                    </button>
                    <button
                        type="button"
                        className="kx__chip"
                        onClick={() => setHints((n) => Math.min(challenge.hints.length, n + 1))}
                        disabled={hints >= challenge.hints.length}
                    >
                        Petunjuk
                    </button>
                    <button
                        type="button"
                        className="kx__chip"
                        onClick={() => {
                            setHelped(true);
                            change(challenge.solution);
                        }}
                    >
                        Lihat jawaban
                    </button>
                    <button type="button" className="kx__chip" onClick={reset}>
                        Reset
                    </button>
                    <EditorHelp />
                </div>

                <Terminal lines={lines} />
            </section>

            <aside className="kx__detail kx__labside" aria-live="polite">
                <div className="kx__tabs" role="tablist" aria-label="Hasil">
                    <button type="button" role="tab" aria-selected={tab === 'check'} onClick={() => setTab('check')}>
                        Pemeriksaan
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === 'cluster'}
                        onClick={() => setTab('cluster')}
                    >
                        Cluster
                    </button>
                </div>

                {tab === 'check' ? (
                    <>
                        <ScoreCard checks={checks} attempts={attempts} />
                        <CheckList checks={checks} attempts={attempts} />
                        {hints > 0 && (
                            <div className="kx__hints">
                                <p className="t-label">Petunjuk</p>
                                {challenge.hints.slice(0, hints).map((h) => (
                                    <p key={h}>{h}</p>
                                ))}
                            </div>
                        )}
                        {solved && (
                            <div className="kx__banner" role="status">
                                <b>Tantangan selesai.</b>
                                <span>
                                    Lulus dalam {fmtTime(stopped ?? seconds)} dengan {attempts} percobaan
                                    {helped
                                        ? ', dibantu jawaban'
                                        : hints > 0
                                          ? `, ${hints} petunjuk`
                                          : ', tanpa bantuan'}
                                    .
                                </span>
                                {next && (
                                    <button type="button" className="kx__chip" onClick={next}>
                                        Tantangan berikutnya
                                    </button>
                                )}
                            </div>
                        )}
                    </>
                ) : (
                    <ClusterList view={view} />
                )}
            </aside>
        </>
    );
}

export default function Playground() {
    const fullscreen = useFullscreen();
    const [mode, setMode] = useState<'latihan' | 'ujian'>('latihan');
    const [active, setActive] = useState(0);
    const [done, setDone] = useState<string[]>(() => read<string[]>(KEY, []));
    const [results, setResults] = useState<Record<string, Result>>(() => read<Record<string, Result>>(RESULTS, {}));

    const challenge = challenges[active];
    const markDone = (id: string, result: Result) => {
        setDone((prev) => {
            if (prev.includes(id)) return prev;
            const next = [...prev, id];
            save(KEY, next);
            return next;
        });
        setResults((prev) => {
            const old = prev[id];
            if (old && old.seconds <= result.seconds) return prev;
            const next = { ...prev, [id]: result };
            save(RESULTS, next);
            return next;
        });
    };

    return (
        <div className="kx__stage">
            <div className="kx__app kx__dark" ref={fullscreen.ref} data-max={fullscreen.full || undefined}>
                <div className="kx__titlebar">
                    <span className="d-win__dots" aria-hidden="true">
                        <i></i>
                        <i></i>
                        <i></i>
                    </span>
                    <b>Playground</b>
                    <span className="kx__chipline">cluster simulasi: 3 node</span>
                    <span className="kx__spacer"></span>
                    {mode === 'latihan' && (
                        <span>
                            {done.length} dari {challenges.length} selesai
                        </span>
                    )}
                    <div className="kx__seg" role="tablist" aria-label="Mode playground">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={mode === 'latihan'}
                            onClick={() => setMode('latihan')}
                        >
                            Latihan
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={mode === 'ujian'}
                            onClick={() => setMode('ujian')}
                        >
                            Ujian
                        </button>
                    </div>
                    <button type="button" className="kx__fs" onClick={fullscreen.toggle} aria-pressed={fullscreen.full}>
                        {fullscreen.full ? 'Keluar layar penuh' : 'Layar penuh'}
                    </button>
                </div>

                {mode === 'ujian' ? (
                    <Exam onExit={() => setMode('latihan')} />
                ) : (
                    <div className="kx__lab">
                        <nav className="kx__chlist" aria-label="Daftar tantangan">
                            {challenges.map((c, i) => (
                                <button
                                    key={c.id}
                                    type="button"
                                    aria-current={i === active ? 'true' : undefined}
                                    data-done={done.includes(c.id) || undefined}
                                    title={
                                        results[c.id]
                                            ? `Lulus dalam ${fmtTime(results[c.id].seconds)}, ${results[c.id].attempts} percobaan${results[c.id].helped ? ', dibantu jawaban' : ''}`
                                            : undefined
                                    }
                                    onClick={() => setActive(i)}
                                >
                                    <span aria-hidden="true">{done.includes(c.id) ? '✓' : i + 1}</span>
                                    {c.title}
                                </button>
                            ))}
                        </nav>
                        <Lab
                            key={challenge.id}
                            challenge={challenge}
                            number={active + 1}
                            onSolved={(result) => markDone(challenge.id, result)}
                            next={active < challenges.length - 1 ? () => setActive(active + 1) : undefined}
                        />
                    </div>
                )}
            </div>
        </div>
    );
}
