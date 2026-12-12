import { arr, at, type Applied, type ClusterView, type Inspect } from './engine';
import type { Check } from './challenges';
import { EXAM_HINT_PENALTY, EXAM_PRELOAD, EXAM_STEPS, type ExamStepData } from './exam.data';

export * from './exam.data';

export interface ExamStep extends ExamStepData {
    inspect: Inspect[];
    check: (view: ClusterView, store: Applied[]) => Check[];
}

const find = (store: Applied[], kind: string, name: string) =>
    store.find((a) => a.kind === kind && a.name === name)?.doc;

const checks: Record<string, { inspect: Inspect[]; check: ExamStep['check'] }> = {
    deployment: {
        inspect: ['pods'],
        check: (view, store) => {
            const dep = view.deployments.find((d) => d.name === 'web');
            const mine = view.pods.filter((p) => p.owner === 'web');
            const container = at(find(store, 'Deployment', 'web'), 'spec.template.spec.containers.0');
            return [
                {
                    label: 'Deployment web dengan 3 Pod Running',
                    ok: dep?.replicas === 3 && dep.ready === 3,
                    hint: 'Atur spec.replicas: 3 dan perbaiki error validasi.',
                },
                {
                    label: 'Image nginx:1.27 dan label app=web',
                    ok: mine.length > 0 && mine.every((p) => p.image === 'nginx:1.27' && p.labels.app === 'web'),
                    hint: 'Image harus nginx:1.27.',
                },
                {
                    label: 'CPU request 200m dan limit 500m',
                    ok:
                        String(at(container, 'resources.requests.cpu')) === '200m' &&
                        String(at(container, 'resources.limits.cpu')) === '500m',
                    hint: 'Tambahkan resources.requests.cpu dan resources.limits.cpu.',
                },
                {
                    label: 'readinessProbe HTTP /healthz port 8080',
                    ok:
                        at(container, 'readinessProbe.httpGet.path') === '/healthz' &&
                        at(container, 'readinessProbe.httpGet.port') === 8080,
                    hint: 'readinessProbe.httpGet dengan path /healthz dan port 8080.',
                },
            ];
        },
    },
    service: {
        inspect: ['service'],
        check: (view) => {
            const svc = view.services.find((s) => s.name === 'web');
            return [
                { label: 'Service web dibuat', ok: Boolean(svc), hint: 'Terapkan manifest Service.' },
                { label: 'Port 80', ok: svc?.port === 80, hint: 'spec.ports[0].port: 80' },
                {
                    label: 'Selector app=web',
                    ok: svc?.selector.app === 'web',
                    hint: 'Tambahkan spec.selector.app: web.',
                },
                {
                    label: '3 endpoint terhubung',
                    ok: (svc?.endpoints.length ?? 0) === 3,
                    hint: 'Endpoint hanya berisi Pod Running yang labelnya cocok.',
                },
            ];
        },
    },
    hpa: {
        inspect: ['hpa'],
        check: (view) => {
            const h = view.hpas.find((x) => x.name === 'web');
            return [
                {
                    label: 'HPA web menargetkan Deployment/web',
                    ok: h?.target === 'Deployment/web',
                    hint: 'scaleTargetRef harus Deployment web.',
                },
                {
                    label: 'minReplicas 2 dan maxReplicas 10',
                    ok: h?.min === 2 && h?.max === 10,
                    hint: 'Isi minReplicas: 2 dan maxReplicas: 10.',
                },
                { label: 'Target CPU 50%', ok: h?.cpu === 50, hint: 'averageUtilization: 50' },
            ];
        },
    },
    pdb: {
        inspect: ['pdb'],
        check: (view) => {
            const pdb = view.pdbs.find((p) => p.name === 'web');
            return [
                {
                    label: 'PDB web memilih 3 Pod',
                    ok: pdb?.matched === 3,
                    hint: 'selector.matchLabels harus app: web.',
                },
                {
                    label: 'ALLOWED DISRUPTIONS = 1',
                    ok: pdb?.allowed === 1,
                    hint: 'minAvailable: 2 atau maxUnavailable: 1.',
                },
            ];
        },
    },
    netpol: {
        inspect: ['netpol'],
        check: (_view, store) => {
            const policy = find(store, 'NetworkPolicy', 'db-allow-web');
            const rules = arr(at(policy, 'spec.ingress'));
            const from = arr(at(rules[0], 'from'));
            return [
                {
                    label: 'Melindungi Pod app=db',
                    ok: at(policy, 'spec.podSelector.matchLabels.app') === 'db',
                    hint: 'podSelector harus memilih app: db.',
                },
                {
                    label: 'Hanya app=web yang diizinkan',
                    ok: rules.length === 1 && from.length === 1 && at(from[0], 'podSelector.matchLabels.app') === 'web',
                    hint: 'Satu aturan ingress dengan satu from: app: web.',
                },
            ];
        },
    },
};

export const examSteps: ExamStep[] = EXAM_STEPS.map((step) => ({ ...step, ...checks[step.id] }));
export { EXAM_PRELOAD };

/** Semua pemeriksaan semua langkah terhadap keadaan cluster akhir. */
export const examChecks = (view: ClusterView, store: Applied[]): Check[] =>
    examSteps.flatMap((s) => s.check(view, store));

export function scoreExam(all: Check[], hintsUsed: number) {
    const passed = all.filter((c) => c.ok).length;
    const raw = all.length === 0 ? 0 : Math.round((100 * passed) / all.length);
    return { passed, total: all.length, score: Math.max(0, raw - hintsUsed * EXAM_HINT_PENALTY) };
}
