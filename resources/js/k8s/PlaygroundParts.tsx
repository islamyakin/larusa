import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { iconSrc } from './components';
import type { Check } from './playground/challenges';
import type { ClusterView, Line } from './playground/engine';

export const fmtTime = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

/** Penghitung detik yang berjalan selama `active` bernilai true. */
export function useTicker(active: boolean) {
    const [seconds, setSeconds] = useState(0);
    useEffect(() => {
        if (!active) return;
        const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
        return () => clearInterval(timer);
    }, [active]);
    return [seconds, setSeconds] as const;
}

export function YamlEditor({
    value,
    onChange,
    onRun,
}: {
    value: string;
    onChange: (value: string) => void;
    onRun: () => void;
}) {
    const escape = useRef(false);
    const rows = value.split('\n').length;

    const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
            event.preventDefault();
            onRun();
            return;
        }
        if (event.key === 'Escape') {
            escape.current = true;
            return;
        }
        if (event.key === 'Tab' && !event.shiftKey && !escape.current) {
            event.preventDefault();
            const el = event.currentTarget;
            const { selectionStart: from, selectionEnd: to } = el;
            onChange(`${value.slice(0, from)}  ${value.slice(to)}`);
            requestAnimationFrame(() => el.setSelectionRange(from + 2, from + 2));
            return;
        }
        escape.current = false;
    };

    return (
        <div className="kx__editor">
            <div className="kx__gutter" aria-hidden="true">
                {Array.from({ length: rows }, (_, i) => (
                    <span key={i}>{i + 1}</span>
                ))}
            </div>
            <textarea
                value={value}
                rows={rows}
                spellCheck={false}
                wrap="off"
                aria-label="Editor manifest YAML"
                aria-describedby="kx-editor-help"
                onChange={(event) => onChange(event.target.value)}
                onKeyDown={onKey}
            />
        </div>
    );
}

export function EditorHelp() {
    return (
        <span id="kx-editor-help" className="kx__hint">
            ⌘/Ctrl+Enter untuk menerapkan. Esc lalu Tab untuk keluar dari editor.
        </span>
    );
}

export function Terminal({ lines }: { lines: Line[] }) {
    return (
        <div className="kx__term" role="log" aria-label="Keluaran terminal" tabIndex={0}>
            {lines.length === 0 && <p data-kind="dim">Tekan Terapkan untuk menjalankan kubectl apply.</p>}
            {lines.map((line, i) => (
                <p key={i} data-kind={line.kind}>
                    {line.text}
                </p>
            ))}
        </div>
    );
}

/** Kartu skor bergaya lab: berapa pemeriksaan lolos dan status akhirnya. */
export function ScoreCard({ checks, attempts }: { checks: Check[]; attempts: number }) {
    const passed = checks.filter((c) => c.ok).length;
    const percent = Math.round((100 * passed) / checks.length);
    const state = attempts === 0 ? 'idle' : passed === checks.length ? 'pass' : 'fail';
    const label = state === 'idle' ? 'Belum diperiksa' : state === 'pass' ? 'Lulus' : 'Belum lulus';
    return (
        <div className="kx__score" data-state={state}>
            <p>
                <b>{label}</b>
                <span>
                    {passed} dari {checks.length} pemeriksaan
                </span>
            </p>
            <div
                className="kx__bar2"
                role="progressbar"
                aria-label="Pemeriksaan yang lolos"
                aria-valuemin={0}
                aria-valuemax={checks.length}
                aria-valuenow={passed}
            >
                <i style={{ width: `${attempts === 0 ? 0 : percent}%` }} />
            </div>
        </div>
    );
}

export function CheckList({ checks, attempts }: { checks: Check[]; attempts: number }) {
    return (
        <ul className="kx__checks">
            {checks.map((c) => (
                <li key={c.label} data-state={attempts === 0 ? 'idle' : c.ok ? 'ok' : 'fail'}>
                    <span aria-hidden="true">{attempts === 0 ? '○' : c.ok ? '✓' : '✗'}</span>
                    <div>
                        <b>{c.label}</b>
                        {attempts > 0 && !c.ok && <small>{c.hint}</small>}
                    </div>
                </li>
            ))}
        </ul>
    );
}

export function ClusterList({ view }: { view: ClusterView }) {
    const total =
        view.pods.length +
        view.services.length +
        view.hpas.length +
        view.policies.length +
        view.pvcs.length +
        view.pdbs.length +
        view.configmaps.length +
        view.others.length;
    return (
        <div className="kx__res">
            <p className="t-label">Node</p>
            <ul>
                {[
                    'worker-1  disktype=ssd, zone=a',
                    'worker-2  disktype=hdd, zone=b',
                    'worker-3  disktype=ssd, zone=b, gpu=true  (taint dedicated=gpu:NoSchedule)',
                ].map((n) => (
                    <li key={n}>{n}</li>
                ))}
            </ul>
            <p className="t-label">Objek</p>
            {total === 0 && <p className="kx__hint">Belum ada objek. Terapkan manifest.</p>}
            <ul>
                {view.pods.map((p) => (
                    <li key={p.name} data-status={p.status}>
                        <img src={iconSrc('pod')} alt="" width="20" height="20" />
                        {p.name} · {p.status}
                        {p.node ? ` · ${p.node}` : ''}
                    </li>
                ))}
                {view.services.map((s) => (
                    <li key={s.name}>
                        <img src={iconSrc('service')} alt="" width="20" height="20" />
                        service/{s.name} · {s.endpoints.length} endpoint
                    </li>
                ))}
                {view.hpas.map((h) => (
                    <li key={h.name}>
                        <img src={iconSrc('hpa')} alt="" width="20" height="20" />
                        hpa/{h.name} · {h.min}-{h.max}
                    </li>
                ))}
                {view.policies.map((p) => (
                    <li key={p.name}>
                        <img src={iconSrc('networkpolicy')} alt="" width="20" height="20" />
                        networkpolicy/{p.name}
                    </li>
                ))}
                {view.pvcs.map((c) => (
                    <li key={c.name} data-status={c.status}>
                        <img src={iconSrc('persistentvolumeclaim')} alt="" width="20" height="20" />
                        pvc/{c.name} · {c.status}
                    </li>
                ))}
                {view.pdbs.map((d) => (
                    <li key={d.name}>
                        <img src={iconSrc('poddisruptionbudget')} alt="" width="20" height="20" />
                        pdb/{d.name} · {d.allowed} boleh terganggu
                    </li>
                ))}
                {view.configmaps.map((c) => (
                    <li key={c}>
                        <img src={iconSrc('configmap')} alt="" width="20" height="20" />
                        configmap/{c}
                    </li>
                ))}
                {view.others.map((o) => (
                    <li key={o}>{o}</li>
                ))}
            </ul>
        </div>
    );
}
