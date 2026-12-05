import { useEffect, useState } from 'react';

import { byId, components, groups, iconSrc, K8S_VERSION, type K8sComponent } from './components';
import ComponentGraph from './ComponentGraph';
import { DeploymentSim, HpaSim, SchedulerSim, VpaSim } from './Simulators';
import { resetProgress, select, useSelection } from './store';
import { useFullscreen } from './useFullscreen';

const sims = { hpa: HpaSim, vpa: VpaSim, deployment: DeploymentSim, scheduler: SchedulerSim };

function YamlLine({ line }: { line: string }) {
    if (line.trimStart().startsWith('#')) return <em>{line}</em>;
    const match = line.match(/^(\s*(?:- )?)([\w./-]+)(:)(.*)$/);
    if (!match) return <>{line}</>;
    return (
        <>
            {match[1]}
            <b>{match[2]}</b>
            {match[3]}
            {match[4]}
        </>
    );
}

function Detail({ item }: { item: K8sComponent }) {
    const [tab, setTab] = useState<'info' | 'sim'>('info');
    const Sim = item.sim ? sims[item.sim] : null;
    const groupTitle = groups.find((g) => g.id === item.group)?.title;

    return (
        <article className="kx__detail" aria-live="polite">
            <header className="kx__head">
                <img src={iconSrc(item.id)} alt="" width="44" height="44" />
                <div>
                    <h3>{item.title ?? item.name}</h3>
                    <p className="t-label muted">
                        {groupTitle}
                        {item.note && ` · ${item.note}`}
                    </p>
                </div>
            </header>

            {Sim && (
                <div className="kx__tabs" role="tablist" aria-label="Tampilan">
                    <button type="button" role="tab" aria-selected={tab === 'info'} onClick={() => setTab('info')}>
                        Penjelasan
                    </button>
                    <button type="button" role="tab" aria-selected={tab === 'sim'} onClick={() => setTab('sim')}>
                        Coba sendiri
                    </button>
                </div>
            )}

            {tab === 'sim' && Sim ? (
                <Sim />
            ) : (
                <>
                    <p>{item.summary}</p>
                    <p className="t-label muted">Terhubung ke</p>
                    <div className="kx__links">
                        {item.connects.map((id) => (
                            <button key={id} type="button" className="kx__chip" onClick={() => select(id)}>
                                <img src={iconSrc(id)} alt="" width="20" height="20" />
                                {byId(id)?.name ?? id}
                            </button>
                        ))}
                    </div>
                    {item.yaml && (
                        <pre className="kx__code" aria-label="Contoh YAML" tabIndex={0}>
                            <code>
                                {item.yaml.map((line, i) => (
                                    <span key={i} data-n={i + 1}>
                                        <YamlLine line={line} />
                                    </span>
                                ))}
                            </code>
                        </pre>
                    )}
                    <a className="link kx__doc" href={item.docs} target="_blank" rel="noopener noreferrer">
                        Dokumentasi resmi Kubernetes
                    </a>
                    <p className="kx__cmd">
                        <span aria-hidden="true">$ </span>
                        {item.command}
                    </p>
                </>
            )}
        </article>
    );
}

export default function Explorer() {
    const fullscreen = useFullscreen();
    const { selectedId, visited } = useSelection();
    const selected = byId(selectedId) ?? components[0];
    const [group, setGroup] = useState(selected.group);
    const [query, setQuery] = useState('');
    const [view, setView] = useState<'graf' | 'daftar'>(() => (window.innerWidth < 640 ? 'daftar' : 'graf'));

    // Komponen yang dipilih dari luar (chip, alur) membawa tab-nya.
    useEffect(() => setGroup(selected.group), [selected.group]);

    const needle = query.trim().toLowerCase();
    const shown = needle
        ? components.filter((c) => `${c.name} ${c.title ?? ''} ${c.summary}`.toLowerCase().includes(needle))
        : components.filter((c) => c.group === group);
    const related = new Set(selected.connects);
    const learned = components.filter((c) => visited.includes(c.id)).length;

    return (
        <div className="kx__stage">
            <div className="kx__app kx__dark" ref={fullscreen.ref} data-max={fullscreen.full || undefined}>
                <div className="kx__titlebar">
                    <span className="d-win__dots" aria-hidden="true">
                        <i></i>
                        <i></i>
                        <i></i>
                    </span>
                    <b>Penjelajah cluster</b>
                    <span className="kx__spacer"></span>
                    <span>
                        {learned} dari {components.length} dibuka
                    </span>
                    <div className="kx__seg" role="tablist" aria-label="Tampilan penjelajah">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={view === 'graf'}
                            onClick={() => setView('graf')}
                        >
                            Graf
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={view === 'daftar'}
                            onClick={() => setView('daftar')}
                        >
                            Daftar
                        </button>
                    </div>
                    <span>Kubernetes v{K8S_VERSION}</span>
                    <button type="button" className="kx__fs" onClick={fullscreen.toggle} aria-pressed={fullscreen.full}>
                        <svg
                            width="14"
                            height="14"
                            viewBox="0 0 14 14"
                            aria-hidden="true"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        >
                            <path
                                d={
                                    fullscreen.full
                                        ? 'M5 1v4H1M9 13V9h4M13 5H9V1M1 9h4v4'
                                        : 'M1 5V1h4M13 5V1H9M1 9v4h4M13 9v4H9'
                                }
                            />
                        </svg>
                        {fullscreen.full ? 'Keluar layar penuh' : 'Layar penuh'}
                    </button>
                </div>
                <div className="kx__body" data-view={view}>
                    {view === 'graf' ? (
                        <ComponentGraph />
                    ) : (
                        <>
                            <aside className="kx__side">
                                <label className="kx__search">
                                    <span className="t-label">Cari komponen</span>
                                    <input
                                        type="search"
                                        value={query}
                                        placeholder="taint, HPA, Secret"
                                        onChange={(event) => setQuery(event.target.value)}
                                    />
                                </label>
                                <div
                                    className="kx__groups"
                                    role="tablist"
                                    aria-label="Kategori komponen"
                                    aria-orientation="vertical"
                                >
                                    {groups.map((g) => (
                                        <button
                                            key={g.id}
                                            type="button"
                                            role="tab"
                                            aria-selected={!needle && g.id === group}
                                            onClick={() => {
                                                setQuery('');
                                                setGroup(g.id);
                                            }}
                                        >
                                            {g.title}
                                            <small>{components.filter((c) => c.group === g.id).length}</small>
                                        </button>
                                    ))}
                                </div>
                                <p className="kx__progress">
                                    <b>
                                        {learned} dari {components.length}
                                    </b>{' '}
                                    sudah dibuka
                                    {learned > 0 && (
                                        <button type="button" className="kx__reset" onClick={resetProgress}>
                                            Reset
                                        </button>
                                    )}
                                </p>
                            </aside>

                            <section className="kx__main" aria-label="Daftar komponen">
                                <p className="t-label kx__title">
                                    <span>
                                        {needle ? `Hasil untuk “${query}”` : groups.find((g) => g.id === group)?.title}
                                    </span>
                                    <span className="kx__legend">
                                        <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true">
                                            <path d="M2 1l7 4-7 4z" fill="currentColor" />
                                        </svg>
                                        bisa dicoba
                                    </span>
                                </p>
                                <div className="kx__tiles">
                                    {shown.map((c) => (
                                        <button
                                            key={c.id}
                                            type="button"
                                            className="kx__tile"
                                            aria-pressed={c.id === selected.id}
                                            data-related={related.has(c.id) || undefined}
                                            data-visited={visited.includes(c.id) || undefined}
                                            onClick={() => select(c.id)}
                                        >
                                            <img src={iconSrc(c.id)} alt="" width="44" height="44" />
                                            <span>{c.name}</span>
                                            {c.sim && (
                                                <small title="Bisa dicoba" role="img" aria-label="Bisa dicoba">
                                                    <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true">
                                                        <path d="M2 1l7 4-7 4z" fill="currentColor" />
                                                    </svg>
                                                </small>
                                            )}
                                        </button>
                                    ))}
                                    {shown.length === 0 && <p className="kx__empty">Tidak ada komponen yang cocok.</p>}
                                </div>
                            </section>
                        </>
                    )}
                    <Detail key={selected.id} item={selected} />
                </div>
            </div>
        </div>
    );
}
