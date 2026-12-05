import { useEffect, useMemo, useRef, useState } from 'react';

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
import { apply, inspect, simulate, type Applied, type Line } from './playground/engine';
import {
    EXAM_HINT_PENALTY,
    EXAM_INTRO,
    EXAM_MINUTES,
    EXAM_PASS_SCORE,
    EXAM_PRELOAD,
    EXAM_TITLE,
    examChecks,
    examSteps,
    scoreExam,
} from './playground/exam';

const BEST = 'larusa:exam-best';
const LIMIT = EXAM_MINUTES * 60;
const zeros = () => examSteps.map(() => 0);

interface Best {
    score: number;
    seconds: number;
}
const readBest = (): Best | null => {
    try {
        const parsed: unknown = JSON.parse(localStorage.getItem(BEST) ?? 'null');
        return parsed && typeof parsed === 'object' && 'score' in parsed ? (parsed as Best) : null;
    } catch {
        return null;
    }
};

interface Report {
    score: number;
    passed: number;
    total: number;
    seconds: number;
    hints: number;
    timedOut: boolean;
    rows: { title: string; passed: number; total: number; attempts: number; hints: number; skipped: boolean }[];
}

export default function Exam({ onExit }: { onExit: () => void }) {
    const preloaded = useMemo<Applied[]>(() => apply(EXAM_PRELOAD, []).store, []);
    const [phase, setPhase] = useState<'intro' | 'running' | 'done'>('intro');
    const [store, setStore] = useState<Applied[]>(preloaded);
    const [active, setActive] = useState(0);
    const [drafts, setDrafts] = useState<string[]>(() => examSteps.map((s) => s.starter));
    const [passed, setPassed] = useState<boolean[]>(() => examSteps.map(() => false));
    const [skipped, setSkipped] = useState<boolean[]>(() => examSteps.map(() => false));
    const [attempts, setAttempts] = useState<number[]>(zeros);
    const [hints, setHints] = useState<number[]>(zeros);
    const [lines, setLines] = useState<Line[]>([]);
    const [tab, setTab] = useState<'check' | 'cluster'>('check');
    const [report, setReport] = useState<Report | null>(null);
    const [best, setBest] = useState<Best | null>(readBest);
    const [elapsed, setElapsed] = useTicker(phase === 'running');

    const step = examSteps[active];
    const view = useMemo(() => simulate(store), [store]);
    const checks = useMemo(() => step.check(view, store), [step, view, store]);
    const firstOpen = examSteps.findIndex((_, i) => !passed[i] && !skipped[i]);
    const open = firstOpen === -1 ? examSteps.length - 1 : firstOpen;
    const allDone = examSteps.every((_, i) => passed[i] || skipped[i]);

    const finish = (timedOut = false) => {
        const finalView = simulate(store);
        const all = examChecks(finalView, store);
        const used = hints.reduce((a, b) => a + b, 0);
        const result = scoreExam(all, used);
        const rows = examSteps.map((s, i) => {
            const c = s.check(finalView, store);
            return {
                title: s.title,
                passed: c.filter((x) => x.ok).length,
                total: c.length,
                attempts: attempts[i],
                hints: hints[i],
                skipped: skipped[i],
            };
        });
        setReport({ ...result, seconds: Math.min(elapsed, LIMIT), hints: used, timedOut, rows });
        setPhase('done');
        if (!best || result.score > best.score) {
            const next = { score: result.score, seconds: Math.min(elapsed, LIMIT) };
            setBest(next);
            try {
                localStorage.setItem(BEST, JSON.stringify(next));
            } catch {
                // Penyimpanan diblokir.
            }
        }
    };
    const finishRef = useRef(finish);
    finishRef.current = finish;
    useEffect(() => {
        if (phase === 'running' && elapsed >= LIMIT) finishRef.current(true);
    }, [phase, elapsed]);

    const setDraft = (value: string) => setDrafts((d) => d.map((x, i) => (i === active ? value : x)));
    const run = () => {
        const result = apply(drafts[active], store);
        const nextView = simulate(result.store);
        setStore(result.store);
        setLines([...result.lines, ...inspect(step.inspect, nextView)]);
        setAttempts((a) => a.map((n, i) => (i === active ? n + 1 : n)));
        setTab('check');
        if (step.check(nextView, result.store).every((c) => c.ok))
            setPassed((p) => p.map((v, i) => (i === active ? true : v)));
    };
    const restart = () => {
        setStore(preloaded);
        setActive(0);
        setDrafts(examSteps.map((s) => s.starter));
        setPassed(examSteps.map(() => false));
        setSkipped(examSteps.map(() => false));
        setAttempts(zeros());
        setHints(zeros());
        setLines([]);
        setReport(null);
        setElapsed(0);
        setPhase('running');
    };

    if (phase === 'intro') {
        return (
            <section className="kx__examscreen" aria-label="Ujian">
                <p className="t-label">Mode ujian</p>
                <h3>{EXAM_TITLE}</h3>
                <p>{EXAM_INTRO}</p>
                <ul>
                    <li>{examSteps.length} langkah berurutan; langkah berikutnya terbuka setelah pemeriksaan lulus.</li>
                    <li>Waktu {EXAM_MINUTES} menit. Saat habis, ujian dinilai otomatis.</li>
                    <li>
                        Tidak ada tombol jawaban. Petunjuk boleh dipakai, tetapi tiap petunjuk mengurangi{' '}
                        {EXAM_HINT_PENALTY} poin.
                    </li>
                    <li>
                        Nilai dihitung dari pemeriksaan yang lolos pada keadaan cluster di akhir. Lulus jika nilai
                        minimal {EXAM_PASS_SCORE}.
                    </li>
                </ul>
                {best && (
                    <p className="kx__hint">
                        Nilai terbaikmu: {best.score} dalam {fmtTime(best.seconds)}.
                    </p>
                )}
                <div className="kx__row">
                    <button type="button" className="kx__run" onClick={() => setPhase('running')}>
                        Mulai ujian
                    </button>
                    <button type="button" className="kx__chip" onClick={onExit}>
                        Kembali ke latihan
                    </button>
                </div>
            </section>
        );
    }

    if (phase === 'done' && report) {
        const pass = report.score >= EXAM_PASS_SCORE;
        return (
            <section className="kx__examscreen" aria-label="Hasil ujian" data-pass={pass}>
                <p className="t-label">Hasil ujian</p>
                <p className="kx__bignum" aria-label={`Nilai ${report.score}`}>
                    {report.score}
                </p>
                <h3>{pass ? 'Lulus' : 'Belum lulus'}</h3>
                <p>
                    {report.passed} dari {report.total} pemeriksaan lolos. Waktu {fmtTime(report.seconds)}
                    {report.timedOut ? ' (waktu habis)' : ''}. Petunjuk dipakai {report.hints} kali (potongan{' '}
                    {report.hints * EXAM_HINT_PENALTY} poin). Batas lulus {EXAM_PASS_SCORE}.
                </p>
                <table className="kx__table">
                    <thead>
                        <tr>
                            <th scope="col">Langkah</th>
                            <th scope="col">Pemeriksaan</th>
                            <th scope="col">Percobaan</th>
                            <th scope="col">Petunjuk</th>
                        </tr>
                    </thead>
                    <tbody>
                        {report.rows.map((row) => (
                            <tr key={row.title} data-ok={row.passed === row.total}>
                                <th scope="row">{row.title}</th>
                                <td>
                                    {row.passed}/{row.total}
                                    {row.skipped ? ' (dilewati)' : ''}
                                </td>
                                <td>{row.attempts}</td>
                                <td>{row.hints}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <div className="kx__row">
                    <button type="button" className="kx__run" onClick={restart}>
                        Ulangi ujian
                    </button>
                    <button type="button" className="kx__chip" onClick={onExit}>
                        Kembali ke latihan
                    </button>
                </div>
            </section>
        );
    }

    const left = LIMIT - elapsed;
    return (
        <div className="kx__lab">
            <nav className="kx__chlist" aria-label="Langkah ujian">
                {examSteps.map((s, i) => (
                    <button
                        key={s.id}
                        type="button"
                        aria-current={i === active ? 'true' : undefined}
                        data-done={passed[i] || undefined}
                        disabled={i > open}
                        onClick={() => setActive(i)}
                    >
                        <span aria-hidden="true">{passed[i] ? '✓' : i > open ? '–' : i + 1}</span>
                        {s.title}
                        {skipped[i] && <small> (dilewati)</small>}
                    </button>
                ))}
            </nav>

            <section className="kx__labmain" aria-label={`Langkah ${active + 1}: ${step.title}`}>
                <header className="kx__goal">
                    <p className="t-label">
                        Langkah {active + 1} dari {examSteps.length}
                    </p>
                    <h3>{step.title}</h3>
                    <p>{step.task}</p>
                    <p className="kx__meta" role="timer" aria-label="Sisa waktu ujian">
                        Sisa waktu {fmtTime(Math.max(0, left))} · Percobaan {attempts[active]} · Petunjuk{' '}
                        {hints[active]}
                    </p>
                    <a className="link" href={step.docs.href} target="_blank" rel="noopener noreferrer">
                        Dokumentasi resmi: {step.docs.label}
                    </a>
                </header>

                <YamlEditor value={drafts[active]} onChange={setDraft} onRun={run} />

                <div className="kx__actions">
                    <button type="button" className="kx__run" onClick={run}>
                        Periksa jawaban
                    </button>
                    <button
                        type="button"
                        className="kx__chip"
                        disabled={hints[active] >= step.hints.length}
                        onClick={() =>
                            setHints((h) => h.map((n, i) => (i === active ? Math.min(step.hints.length, n + 1) : n)))
                        }
                    >
                        Petunjuk (-{EXAM_HINT_PENALTY})
                    </button>
                    <button
                        type="button"
                        className="kx__chip"
                        disabled={passed[active] || skipped[active]}
                        onClick={() => {
                            setSkipped((s) => s.map((v, i) => (i === active ? true : v)));
                            if (active < examSteps.length - 1) setActive(active + 1);
                        }}
                    >
                        Lewati langkah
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
                        <ScoreCard checks={checks} attempts={attempts[active]} />
                        <CheckList checks={checks} attempts={attempts[active]} />
                        {hints[active] > 0 && (
                            <div className="kx__hints">
                                <p className="t-label">Petunjuk</p>
                                {step.hints.slice(0, hints[active]).map((h) => (
                                    <p key={h}>{h}</p>
                                ))}
                            </div>
                        )}
                        {passed[active] && (
                            <div className="kx__banner" role="status">
                                <b>Langkah lulus.</b>
                                <span>
                                    {attempts[active]} percobaan, {hints[active]} petunjuk.
                                </span>
                                {active < examSteps.length - 1 ? (
                                    <button type="button" className="kx__chip" onClick={() => setActive(active + 1)}>
                                        Langkah berikutnya
                                    </button>
                                ) : null}
                            </div>
                        )}
                    </>
                ) : (
                    <ClusterList view={view} />
                )}
                <button type="button" className="kx__chip kx__finish" onClick={() => finish()}>
                    {allDone ? 'Selesai ujian dan lihat nilai' : 'Selesai ujian sekarang'}
                </button>
            </aside>
        </div>
    );
}
