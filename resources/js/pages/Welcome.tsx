import { useEffect } from 'react';

import { components, iconSrc, K8S_VERSION } from '../k8s/components';
import Explorer from '../k8s/Explorer';
import ClusterMap from '../k8s/ClusterMap';
import Flow from '../k8s/Flow';
import Playground from '../k8s/Playground';

const rollout = {
    layout: 'tree',
    alt: 'Sebuah Deployment membuat tiga Pod.',
    root: {
        label: 'Deployment',
        icon: 'ui:layers',
        children: [
            { label: 'Pod 1', icon: 'ui:box' },
            { label: 'Pod 2', icon: 'ui:box' },
            { label: 'Pod 3', icon: 'ui:box' },
        ],
    },
};

const wallIds = [
    'pod',
    'deployment',
    'service',
    'ingress',
    'hpa',
    'vpa',
    'statefulset',
    'daemonset',
    'secret',
    'persistentvolumeclaim',
    'networkpolicy',
    'taint-toleration',
];

const faq = [
    [
        'Apakah saya perlu punya cluster?',
        'Tidak. Semua penjelasan dan contoh YAML ada di dalam aplikasi, jadi Anda bisa belajar tanpa cluster.',
    ],
    [
        'Apa yang muncul saat saya mengklik komponen?',
        'Ringkasan fungsinya, komponen yang terhubung dengannya, contoh manifest YAML, dan satu perintah kubectl untuk dicoba.',
    ],
    [
        'Komponen apa saja yang dibahas?',
        `${components.length} komponen dalam sembilan kategori: workload, scheduling (nodeSelector, affinity, anti-affinity, taint, topology spread), autoscaling (HPA dan VPA), jaringan, konfigurasi dan storage, control plane, worker node, keandalan, dan keamanan.`,
    ],
] as const;

const arrow = (
    <svg className="m-arrow" viewBox="0 0 12 12" aria-hidden="true">
        <path className="m-arrow__stem" d="M1 6h8" />
        <path className="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5" />
    </svg>
);

export default function Welcome() {
    useEffect(() => {
        // Skrip kit membaca DOM saat dimuat, jadi dimuat setelah React selesai render.
        const base = '/assets/';
        for (const file of ['system.js', 'motion/motion.js', 'layout/layout.js', 'diagrams/mount.js']) {
            void import(/* @vite-ignore */ base + file);
        }
    }, []);

    return (
        <>
            <header className="nav">
                <div className="wrap nav__bar">
                    <a className="skip-link" href="#top">
                        Lewati ke konten
                    </a>
                    <a className="nav__logo" href="#top">
                        <span className="mark" data-mark="arc" aria-hidden="true"></span>Larusa
                    </a>
                    <nav className="nav__links" aria-label="Utama">
                        <div className="nav__item">
                            <a className="nav__link" href="#explorer">
                                Komponen{' '}
                                <svg className="chev" viewBox="0 0 12 12" aria-hidden="true">
                                    <path
                                        d="M3 4.5l3 3 3-3"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="1.5"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </svg>
                            </a>
                            <div className="nav__menu">
                                <div className="wrap grid">
                                    <div className="menu-col span-3">
                                        <p className="t-label">Control plane</p>
                                        <a href="#explorer">
                                            kube-apiserver<span>Pintu masuk cluster</span>
                                        </a>
                                        <a href="#explorer">
                                            etcd<span>Penyimpan state</span>
                                        </a>
                                        <a href="#explorer">
                                            kube-scheduler<span>Pemilih node</span>
                                        </a>
                                    </div>
                                    <div className="menu-col span-3">
                                        <p className="t-label">Workload</p>
                                        <a href="#explorer">
                                            Pod<span>Unit terkecil</span>
                                        </a>
                                        <a href="#explorer">
                                            Deployment<span>Menjaga jumlah Pod</span>
                                        </a>
                                        <a href="#explorer">
                                            Service<span>Alamat tetap untuk Pod</span>
                                        </a>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div className="nav__item">
                            <a className="nav__link" href="#peta">
                                Peta
                            </a>
                        </div>
                        <div className="nav__item">
                            <a className="nav__link" href="#playground">
                                Playground
                            </a>
                        </div>
                        <div className="nav__item">
                            <a className="nav__link" href="#alur">
                                Alur
                            </a>
                        </div>
                        <div className="nav__item">
                            <a className="nav__link" href="#pertanyaan">
                                Pertanyaan
                            </a>
                        </div>
                    </nav>
                    <div className="nav__actions">
                        <a className="btn btn--primary" href="#explorer">
                            Mulai menjelajah
                        </a>
                    </div>
                    <button className="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
                        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                            <path d="M2 5h14M2 13h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                        </svg>
                    </button>
                </div>
            </header>

            <main id="top">
                <section className="hero hero--centred" data-enter aria-labelledby="hero-h">
                    <div className="wrap">
                        <div className="hero-text">
                            <div className="hero__c">
                                <a className="pill" href="#explorer">
                                    <span>Kubernetes v{K8S_VERSION}</span>
                                    <span className="muted">{components.length} komponen, klik untuk detail</span>
                                </a>
                                <h1 id="hero-h" aria-label="Belajar Kubernetes secara interaktif">
                                    {' '}
                                    Belajar Kubernetes secara interaktif
                                </h1>
                                <p className="hero__lead">
                                    Klik komponen mana pun, dari Pod sampai taint dan HPA, untuk melihat fungsi, YAML,
                                    dan simulasinya. Sesuai Kubernetes v{K8S_VERSION}, langsung di browser.
                                </p>
                                <div className="btn-row">
                                    <a className="btn btn--primary" href="#explorer">
                                        Mulai menjelajah
                                    </a>
                                    <a className="btn btn--secondary" href="#alur">
                                        Lihat alur deploy
                                    </a>
                                </div>
                            </div>
                            <div className="hero__window" data-fx="painterly-landscape" data-fx-seed="7">
                                <div className="ly-piece d-win d-win--dark">
                                    <div className="d-win__bar">
                                        <span className="d-win__dots">
                                            <i></i>
                                            <i></i>
                                            <i></i>
                                        </span>
                                        <span>
                                            <b>Penjelajah cluster</b> · Pod
                                        </span>
                                        <span className="sp"></span>
                                        <span>{components.length} komponen</span>
                                    </div>
                                    <div className="d-win__body">
                                        <div className="inbox">
                                            <div className="q">Cari komponen</div>
                                            <div className="t is-on">
                                                <i style={{ background: '#a9c4f0' }}>Po</i>
                                                <b>Pod</b>
                                                <time>Workload</time>
                                                <span>Unit terkecil di Kubernetes</span>
                                            </div>
                                            <div className="t">
                                                <i style={{ background: '#9fd3b5' }}>De</i>
                                                <b>Deployment</b>
                                                <time>Workload</time>
                                                <span>Menjaga jumlah replica</span>
                                            </div>
                                            <div className="t">
                                                <i style={{ background: '#f3c98b' }}>Se</i>
                                                <b>Service</b>
                                                <time>Jaringan</time>
                                                <span>Alamat tetap untuk Pod</span>
                                            </div>
                                        </div>
                                        <div className="convo">
                                            <div className="d-chat" data-ly-steps="900">
                                                <div className="d-msg d-msg--me">Apa itu Pod?</div>
                                                <div className="d-msg d-msg--bot" data-step>
                                                    Satu atau lebih container yang berbagi network dan storage. Pod
                                                    dijalankan oleh kubelet dan bersifat sementara.
                                                </div>
                                                <div className="acts" data-step>
                                                    <span>Lihat YAML</span>
                                                    <span>Buka Service</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                <section className="section" id="explorer" aria-labelledby="explorer-h">
                    <div className="wrap">
                        <div className="section-head">
                            <h2 id="explorer-h">Penjelajah komponen</h2>
                        </div>
                        <Explorer />
                    </div>
                </section>

                <section className="section" id="peta" aria-labelledby="peta-h">
                    <div className="wrap">
                        <div className="section-head">
                            <h2 id="peta-h">Peta cluster</h2>
                        </div>
                        <ClusterMap />
                    </div>
                </section>

                <section
                    className="section"
                    id="playground"
                    aria-labelledby="playground-h"
                    style={{ height: 'auto', minHeight: '100svh' }}
                >
                    <div className="wrap">
                        <div className="section-head">
                            <h2 id="playground-h">Playground Kubernetes</h2>
                            <p>
                                Tulis manifest YAML, terapkan ke cluster simulasi, dan lihat apakah hasilnya benar.
                                Keluaran terminal adalah simulasi: formatnya mengikuti kubectl dan dokumentasi, tetapi
                                tidak setiap kalimat pesan error tertulis di kubernetes.io. Tiap tantangan menautkan
                                halaman dokumentasi resminya.
                            </p>
                        </div>
                        <Playground />
                    </div>
                </section>

                <section className="section" id="alur" aria-labelledby="alur-h">
                    <div className="wrap">
                        <div className="section-head">
                            <h2 id="alur-h">Apa yang terjadi saat kubectl apply</h2>
                            <p>
                                Ikuti satu manifest Deployment dari terminal Anda sampai container berjalan. Klik tiap
                                langkah, atau tekan Putar alur, untuk melihat komponen mana yang bekerja dan event apa
                                yang muncul.
                            </p>
                        </div>
                        <Flow />
                    </div>
                </section>

                <section className="section" id="belajar" aria-labelledby="belajar-h">
                    <div className="wrap">
                        <div data-moment="liquid-type" className="section-head">
                            <h2 id="belajar-h" className="mo-lt__type">
                                Pelajari cluster lewat klik
                            </h2>
                            <p>
                                Setiap komponen punya ringkasan, daftar koneksi, contoh YAML, dan perintah kubectl.
                                Semuanya satu klik dari diagram.
                            </p>
                            <a className="link" href="#explorer">
                                Buka penjelajah
                            </a>
                        </div>
                        <div className="kx__wall" aria-hidden="true">
                            {wallIds.map((id) => (
                                <img key={id} src={iconSrc(id)} alt="" width="64" height="64" loading="lazy" />
                            ))}
                        </div>
                    </div>
                </section>

                <section className="section" id="pertanyaan" aria-labelledby="pertanyaan-h">
                    <div className="wrap">
                        <div className="section-head">
                            <h2 id="pertanyaan-h">Pertanyaan tentang Larusa.</h2>
                        </div>
                        <div className="grid grid--top">
                            <div className="faq span-7">
                                {faq.map(([question, answer]) => (
                                    <div key={question} className="faq__item">
                                        <h3>{question}</h3>
                                        <p>{answer}</p>
                                    </div>
                                ))}
                                <div className="faq__item">
                                    <h3>Di mana saya bisa membaca lebih lanjut?</h3>
                                    <p>
                                        Di dokumentasi resmi Kubernetes.{' '}
                                        <a className="link" href="https://kubernetes.io/docs/home/" rel="noopener">
                                            Baca konsep Kubernetes
                                        </a>
                                    </p>
                                </div>
                            </div>
                            <div className="span-5 start-8">
                                <div className="panel">
                                    <div className="dg" data-diagram={JSON.stringify(rollout)}></div>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>
            </main>

            <footer className="footer closing footer--dark ground-inverse" id="contact" aria-labelledby="close-h">
                <div className="wrap">
                    <div className="closing__cta close--type">
                        <div className="section-head">
                            <h2 id="close-h">Mulai menjelajah Kubernetes</h2>
                            <p>Gratis dibuka di browser, tanpa cluster.</p>
                        </div>
                        <a className="btn btn--primary btn--xl btn--wide" href="#explorer">
                            Mulai menjelajah{arrow}
                        </a>
                    </div>
                    <div className="closing__links">
                        <div className="grid">
                            <div className="span-6 stack-5">
                                <a className="footer__mark" href="#top">
                                    <span className="mark" data-mark="arc" aria-hidden="true"></span>Larusa
                                </a>
                                <p className="footer__lede">Aplikasi interaktif untuk belajar komponen Kubernetes.</p>
                            </div>
                            <div className="span-3 start-7 footer__col">
                                <h3>Jelajahi</h3>
                                <ul>
                                    <li>
                                        <a href="#explorer">Komponen</a>
                                    </li>
                                    <li>
                                        <a href="#alur">Alur deploy</a>
                                    </li>
                                </ul>
                            </div>
                            <div className="span-3 footer__col">
                                <h3>Bantuan</h3>
                                <ul>
                                    <li>
                                        <a href="#pertanyaan">Pertanyaan</a>
                                    </li>
                                    <li>
                                        <a href="https://kubernetes.io/docs/home/" rel="noopener">
                                            Dokumentasi Kubernetes
                                        </a>
                                    </li>
                                </ul>
                            </div>
                        </div>
                        <div className="footer__legal">
                            <span>&copy; 2026 Larusa</span>
                            <span>
                                Ikon komponen dari proyek Kubernetes. Kubernetes adalah merek dagang The Linux
                                Foundation.
                            </span>
                        </div>
                    </div>
                </div>
            </footer>
        </>
    );
}
