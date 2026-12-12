import { useEffect, useState, type CSSProperties } from 'react';

import { iconSrc, K8S_VERSION } from './components';
import { select } from './store';

const steps = [
    {
        label: 'kubectl',
        icon: '/assets/icons/ui-terminal.svg',
        component: 'kube-apiserver',
        text: 'Anda menjalankan kubectl apply. kubectl mengubah manifest Deployment menjadi request HTTP ke API server.',
        log: ['$ kubectl apply -f deployment.yaml', 'deployment.apps/web created'],
    },
    {
        label: 'kube-apiserver',
        icon: iconSrc('kube-apiserver'),
        component: 'kube-apiserver',
        text: 'API server memeriksa siapa Anda dan apakah manifest valid, lalu menyimpan objek Deployment.',
        log: ['kube-apiserver  request diautentikasi dan divalidasi'],
    },
    {
        label: 'etcd',
        icon: iconSrc('etcd'),
        component: 'etcd',
        text: 'Objek disimpan di etcd. Mulai sekarang cluster tahu state yang Anda inginkan.',
        log: ['etcd  Deployment web tersimpan'],
    },
    {
        label: 'Controller manager',
        icon: iconSrc('kube-controller-manager'),
        component: 'kube-controller-manager',
        text: 'Controller Deployment membuat ReplicaSet. ReplicaSet membuat objek Pod yang belum punya node.',
        log: [
            'ScalingReplicaSet  Scaled up replica set web-7d4b9c to 3',
            'SuccessfulCreate  Created pod: web-7d4b9c-x2k8p',
        ],
    },
    {
        label: 'Scheduler',
        icon: iconSrc('kube-scheduler'),
        component: 'kube-scheduler',
        text: 'Scheduler memilih node untuk tiap Pod: node yang tidak cocok disaring, sisanya diberi skor.',
        log: ['Scheduled  Successfully assigned default/web-7d4b9c-x2k8p to worker-2'],
    },
    {
        label: 'kubelet',
        icon: iconSrc('kubelet'),
        component: 'kubelet',
        text: 'kubelet di node terpilih melihat Pod barunya dan menyuruh container runtime menjalankannya.',
        log: ['Pulling  Pulling image "nginx:1.27"', 'Pulled  Successfully pulled image "nginx:1.27"'],
    },
    {
        label: 'Container runtime',
        icon: iconSrc('container-runtime'),
        component: 'container-runtime',
        text: 'Runtime menarik image dan menjalankan container. Pod berstatus Running.',
        log: ['Created  Created container web', 'Started  Started container web'],
    },
];

const last = steps.length - 1;

export default function Flow() {
    const [step, setStep] = useState(0);
    const [playing, setPlaying] = useState(false);

    useEffect(() => {
        if (!playing) return;
        if (step >= last) {
            setPlaying(false);
            return;
        }
        const timer = setTimeout(() => setStep((s) => s + 1), 1800);
        return () => clearTimeout(timer);
    }, [playing, step]);

    const current = steps[step];
    const lines = steps.slice(0, step + 1).flatMap((s, i) => s.log.map((text) => ({ text, step: i })));
    const play = () => {
        setStep(playing || step >= last ? 0 : step);
        setPlaying(!playing);
    };
    const open = () => {
        select(current.component);
        document.getElementById('explorer')?.scrollIntoView();
    };

    return (
        <div className="kx__stage">
            <div className="kx__app kx__dark">
                <div className="kx__titlebar">
                    <span className="d-win__dots" aria-hidden="true">
                        <i></i>
                        <i></i>
                        <i></i>
                    </span>
                    <b>kubectl apply</b>
                    <span className="kx__spacer"></span>
                    <span>Kubernetes v{K8S_VERSION}</span>
                </div>
                <div className="kx__flowbody">
                    <ol className="kx__steps" style={{ '--p': `${(step / last) * 100}%` } as CSSProperties}>
                        {steps.map((s, i) => (
                            <li key={s.label}>
                                <button
                                    type="button"
                                    aria-current={i === step ? 'step' : undefined}
                                    data-done={i < step || undefined}
                                    onClick={() => {
                                        setPlaying(false);
                                        setStep(i);
                                    }}
                                >
                                    <span className="kx__dot">
                                        <img src={s.icon} alt="" width="32" height="32" />
                                    </span>
                                    <span>{s.label}</span>
                                </button>
                            </li>
                        ))}
                    </ol>
                    <div className="kx__flowsplit">
                        <div className="kx__explain" aria-live="polite">
                            <p className="t-label">
                                Langkah {step + 1} dari {steps.length}
                            </p>
                            <p className="kx__lead">{current.text}</p>
                            <div className="kx__row">
                                <button type="button" className="kx__chip" onClick={play}>
                                    {playing ? 'Jeda alur' : 'Putar alur'}
                                </button>
                                <button
                                    type="button"
                                    className="kx__chip"
                                    disabled={step >= last}
                                    onClick={() => {
                                        setPlaying(false);
                                        setStep((s) => Math.min(last, s + 1));
                                    }}
                                >
                                    Langkah berikutnya
                                </button>
                                <button type="button" className="kx__chip" onClick={open}>
                                    Buka komponen
                                </button>
                            </div>
                            <p className="kx__hint">
                                Contoh keluaran yang disederhanakan. Dari baris di log ini, hanya ScalingReplicaSet yang
                                tertulis di dokumentasi Deployment; nama Pod dan node hanyalah contoh.
                            </p>
                        </div>
                        <div className="kx__log" role="log" aria-label="Event cluster" tabIndex={0}>
                            {lines.map((line, i) => (
                                <p key={`${line.step}-${i}`} data-new={line.step === step || undefined}>
                                    {line.text}
                                </p>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
