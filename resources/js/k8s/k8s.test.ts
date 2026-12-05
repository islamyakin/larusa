import { describe, expect, it } from 'vite-plus/test';
import { parseAllDocuments } from 'yaml';

import { byId, components, groups } from './components';
import { challenges } from './playground/challenges';
import { apply, inspect, simulate, type Applied } from './playground/engine';
import { EXAM_HINT_PENALTY, EXAM_PASS_SCORE, EXAM_PRELOAD, examChecks, examSteps, scoreExam } from './playground/exam';

/* apiVersion yang benar untuk tiap kind, menurut dokumentasi kubernetes.io. */
const API: Record<string, string[]> = {
    Pod: ['v1'],
    Service: ['v1'],
    ConfigMap: ['v1'],
    Secret: ['v1'],
    Namespace: ['v1'],
    ServiceAccount: ['v1'],
    ResourceQuota: ['v1'],
    PersistentVolumeClaim: ['v1'],
    Node: ['v1'],
    Deployment: ['apps/v1'],
    ReplicaSet: ['apps/v1'],
    StatefulSet: ['apps/v1'],
    DaemonSet: ['apps/v1'],
    Job: ['batch/v1'],
    CronJob: ['batch/v1'],
    HorizontalPodAutoscaler: ['autoscaling/v2'],
    VerticalPodAutoscaler: ['autoscaling.k8s.io/v1'],
    NetworkPolicy: ['networking.k8s.io/v1'],
    Ingress: ['networking.k8s.io/v1'],
    PodDisruptionBudget: ['policy/v1'],
    Role: ['rbac.authorization.k8s.io/v1'],
    RoleBinding: ['rbac.authorization.k8s.io/v1'],
};

/* Klaim yang pernah muncul tetapi tidak ada di dokumentasi resmi. Tidak boleh kembali. */
const UNSUPPORTED = [
    'firewall',
    'jarang dipakai langsung',
    'migrasi database',
    'Satu node mati',
    'jam dua pagi',
    'tidak menjatuhkan',
    'Hanya ada di cluster',
    'batas untuk RBAC',
    'Jangan dipakai bersama HPA',
    'Hanya kube-apiserver yang membaca',
    'melaporkan statusnya',
    'CNI plugin',
];

describe('data komponen', () => {
    it('punya 42 komponen dengan id unik', () => {
        expect(components).toHaveLength(42);
        expect(new Set(components.map((c) => c.id)).size).toBe(components.length);
    });

    it('setiap kategori berisi komponen dan judulnya unik', () => {
        expect(new Set(groups.map((g) => g.title)).size).toBe(groups.length);
        for (const g of groups)
            expect(
                components.some((c) => c.group === g.id),
                g.id,
            ).toBe(true);
    });

    it('semua relasi menunjuk komponen yang ada', () => {
        for (const c of components) for (const id of c.connects) expect(byId(id), `${c.id} -> ${id}`).toBeDefined();
    });

    it('setiap komponen menautkan dokumentasi resmi kubernetes.io', () => {
        for (const c of components) expect(c.docs, c.id).toMatch(/^https:\/\/kubernetes\.io\/docs\/[a-z0-9/#_-]+$/);
    });

    it('perintah selalu kubectl', () => {
        for (const c of components) expect(c.command, c.id).toMatch(/^kubectl /);
    });

    it('contoh YAML valid dan memakai apiVersion yang benar', () => {
        for (const c of components) {
            if (!c.yaml) continue;
            const docs = parseAllDocuments(c.yaml.join('\n'));
            expect(
                docs.flatMap((d) => d.errors),
                c.id,
            ).toHaveLength(0);
            const object = docs[0]?.toJS() as { apiVersion?: string; kind?: string } | null;
            if (object?.apiVersion && object.kind) {
                expect(API[object.kind], `${c.id}: kind ${object.kind} tidak dikenal`).toContain(object.apiVersion);
            }
        }
    });

    it('tidak memuat klaim yang tidak didukung dokumentasi', () => {
        for (const c of components) {
            for (const phrase of UNSUPPORTED) expect(c.summary, `${c.id}: "${phrase}"`).not.toContain(phrase);
        }
    });

    it('VPA memakai updateMode yang tidak deprecated', () => {
        expect(byId('vpa')?.yaml?.join('\n')).toContain('updateMode: "Recreate"');
        expect(byId('vpa')?.yaml?.join('\n')).not.toContain('"Auto"');
    });

    it('roleRef RoleBinding memuat apiGroup', () => {
        expect(byId('rolebinding')?.yaml?.join('\n')).toContain('apiGroup: rbac.authorization.k8s.io');
    });
});

const solve = (id: string, manifest: 'starter' | 'solution') => {
    const challenge = challenges.find((c) => c.id === id);
    if (!challenge) throw new Error(`tantangan ${id} tidak ada`);
    const preloaded: Applied[] = challenge.preload ? apply(challenge.preload, []).store : [];
    const result = apply(challenge[manifest], preloaded);
    const view = simulate(result.store);
    return { challenge, result, view, checks: challenge.check(view, result.store) };
};

describe('tantangan playground', () => {
    it('ada 15 tantangan dengan id unik', () => {
        expect(challenges).toHaveLength(15);
        expect(new Set(challenges.map((c) => c.id)).size).toBe(15);
    });

    for (const challenge of challenges) {
        it(`${challenge.id}: manifest awal belum lolos, jawaban lolos`, () => {
            const start = solve(challenge.id, 'starter');
            expect(
                start.checks.every((c) => c.ok),
                'starter tidak boleh langsung lolos',
            ).toBe(false);
            const done = solve(challenge.id, 'solution');
            expect(done.checks.filter((c) => !c.ok).map((c) => c.label)).toEqual([]);
            expect(done.result.lines.filter((l) => l.kind === 'err')).toEqual([]);
        });

        it(`${challenge.id}: preload berhasil diterapkan dan tautan docs resmi`, () => {
            if (challenge.preload) {
                expect(apply(challenge.preload, []).lines.filter((l) => l.kind === 'err')).toEqual([]);
            }
            expect(challenge.docs.href).toMatch(/^https:\/\/kubernetes\.io\/docs\//);
            expect(challenge.hints.length).toBeGreaterThan(0);
        });
    }
});

const first = (manifest: string) => apply(manifest, []).lines.find((l) => l.kind === 'err')?.text ?? '';

describe('validasi bergaya kubectl', () => {
    it('menolak apiVersion yang salah', () => {
        expect(first('apiVersion: v1\nkind: Deployment\nmetadata:\n  name: web\n')).toContain(
            'no matches for kind "Deployment" in version "v1"',
        );
    });

    it('menolak selector yang tidak cocok dengan label template', () => {
        const error = first(
            challenges.find((c) => c.id === 'deployment')?.starter.replace('v1\nkind', 'apps/v1\nkind') ?? '',
        );
        expect(error).toContain('`selector` does not match template `labels`');
        expect(error).toContain('Deployment.apps "web" is invalid');
    });

    it('menolak request di atas limit', () => {
        expect(first(challenges.find((c) => c.id === 'resources')?.starter ?? '')).toContain(
            'must be less than or equal to cpu limit of 500m',
        );
    });

    it('menolak nilai nodeSelector yang bukan string', () => {
        expect(first(challenges.find((c) => c.id === 'toleration')?.starter ?? '')).toContain(
            'invalid type for io.k8s.api.core.v1.PodSpec.nodeSelector: got "boolean", expected "string"',
        );
    });

    it('menolak maxReplicas di bawah minReplicas', () => {
        expect(first(challenges.find((c) => c.id === 'hpa')?.starter ?? '')).toContain(
            'must be greater than or equal to `minReplicas`',
        );
    });

    it('menolak PDB dengan minAvailable dan maxUnavailable bersamaan', () => {
        expect(first(challenges.find((c) => c.id === 'pdb')?.starter ?? '')).toContain(
            'minAvailable and maxUnavailable cannot be both set',
        );
    });

    it('melaporkan YAML yang rusak', () => {
        expect(first('apiVersion: v1\nkind: Pod\n  bad: [\n')).toContain('error: error parsing manifest.yaml');
    });

    it('melaporkan field wajib topologySpreadConstraints', () => {
        const manifest = `apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  topologySpreadConstraints:
    - maxSkew: 1
  containers:
    - name: web
      image: nginx
`;
        expect(first(manifest)).toContain('missing required field "topologyKey"');
    });

    it('melaporkan volumeMount tanpa volume', () => {
        const manifest =
            'apiVersion: v1\nkind: Pod\nmetadata:\n  name: web\nspec:\n  containers:\n    - name: web\n      image: nginx\n      volumeMounts:\n        - name: data\n          mountPath: /data\n';
        expect(first(manifest)).toContain('volumeMounts[0].name: Not found: "data"');
    });
});

describe('simulasi cluster', () => {
    it('Pod menunggu karena taint yang tidak ditoleransi', () => {
        const { view } = solve('toleration', 'starter');
        expect(view.pods).toHaveLength(0);
        const pod = simulate(
            apply(
                'apiVersion: v1\nkind: Pod\nmetadata:\n  name: t\nspec:\n  nodeSelector:\n    gpu: "true"\n  containers:\n    - name: t\n      image: nginx\n',
                [],
            ).store,
        ).pods[0];
        expect(pod.status).toBe('Pending');
        expect(pod.message).toContain("2 node(s) didn't match Pod's node affinity/selector");
        expect(pod.message).toContain('1 node(s) had untolerated taint {dedicated: gpu}');
    });

    it('Service tanpa Pod yang cocok punya ENDPOINTS <unset>', () => {
        const start = solve('service', 'starter');
        expect(start.view.services[0].endpoints).toHaveLength(0);
        expect(
            inspect(['service'], start.view)
                .map((l) => l.text)
                .join('\n'),
        ).toContain('<unset>');
        expect(solve('service', 'solution').view.services[0].endpoints).toHaveLength(3);
    });

    it('PVC dengan StorageClass yang tidak ada tetap Pending dan menahan Pod', () => {
        const { view } = solve('pvc', 'starter');
        expect(view.pvcs[0].status).toBe('Pending');
        expect(view.pods[0].message).toContain('pod has unbound immediate PersistentVolumeClaims');
        expect(
            inspect(['pvc'], view)
                .map((l) => l.text)
                .join('\n'),
        ).toContain('storageclass.storage.k8s.io "fast" not found');
    });

    it('key ConfigMap yang salah menghasilkan CreateContainerConfigError', () => {
        const { view } = solve('configmap', 'starter');
        expect(view.pods[0].status).toBe('CreateContainerConfigError');
        expect(view.pods[0].message).toBe("Error: couldn't find key LOG_LEVEL in ConfigMap default/web-config");
    });

    it('PDB menghitung ALLOWED DISRUPTIONS dari Pod yang sehat', () => {
        const { view } = solve('pdb', 'solution');
        expect(view.pdbs[0]).toMatchObject({ matched: 3, allowed: 1 });
        expect(
            inspect(['pdb'], view)
                .map((l) => l.text)
                .join('\n'),
        ).toContain('ALLOWED DISRUPTIONS');
    });

    it('keluaran HPA mengikuti format dokumentasi', () => {
        const { view } = solve('hpa', 'solution');
        const header = inspect(['hpa'], view)[1].text;
        expect(header).toContain('NAME');
        expect(header).toContain('TARGET');
        expect(header).not.toContain('TARGETS');
    });

    it('scheduler menyebar replica ke dua zona dengan topologySpreadConstraints', () => {
        const { view } = solve('spread', 'solution');
        const zones = view.pods.filter((p) => p.owner === 'web').map((p) => p.node);
        expect(zones.filter((n) => n === 'worker-1')).toHaveLength(2);
    });
});

describe('mode ujian', () => {
    const start = () => apply(EXAM_PRELOAD, []).store;
    const solveThrough = (count: number) => {
        let store = start();
        for (const step of examSteps.slice(0, count)) store = apply(step.solution, store).store;
        return store;
    };
    const grade = (store: Applied[], hints = 0) => scoreExam(examChecks(simulate(store), store), hints);

    it('punya lima langkah berurutan dengan tautan dokumentasi resmi', () => {
        expect(examSteps.map((s) => s.id)).toEqual(['deployment', 'service', 'hpa', 'pdb', 'netpol']);
        for (const step of examSteps) {
            expect(step.docs.href).toMatch(/^https:\/\/kubernetes\.io\/docs\//);
            expect(step.hints.length).toBeGreaterThan(0);
        }
    });

    it('preload berhasil dan tanpa jawaban nilainya rendah', () => {
        expect(apply(EXAM_PRELOAD, []).lines.filter((l) => l.kind === 'err')).toEqual([]);
        expect(grade(start()).score).toBeLessThan(EXAM_PASS_SCORE);
    });

    it('tiap langkah: starter belum lolos, solusi lolos pada keadaan kumulatif', () => {
        examSteps.forEach((step, i) => {
            const before = solveThrough(i);
            const afterStarter = apply(step.starter, before).store;
            const starterChecks = step.check(simulate(afterStarter), afterStarter);
            expect(
                starterChecks.every((c) => c.ok),
                `${step.id}: starter tidak boleh langsung lolos`,
            ).toBe(false);
            const afterSolution = apply(step.solution, before).store;
            expect(
                step
                    .check(simulate(afterSolution), afterSolution)
                    .filter((c) => !c.ok)
                    .map((c) => c.label),
            ).toEqual([]);
        });
    });

    it('semua jawaban menghasilkan nilai 100 dan lulus', () => {
        const result = grade(solveThrough(examSteps.length));
        expect(result.score).toBe(100);
        expect(result.passed).toBe(result.total);
        expect(result.score).toBeGreaterThanOrEqual(EXAM_PASS_SCORE);
    });

    it('setiap petunjuk memotong poin dan nilai tidak negatif', () => {
        const store = solveThrough(examSteps.length);
        expect(grade(store, 2).score).toBe(100 - 2 * EXAM_HINT_PENALTY);
        expect(grade(store, 99).score).toBe(0);
    });

    it('merusak langkah awal menurunkan nilai akhir', () => {
        const store = solveThrough(examSteps.length);
        const broken = apply(examSteps[0].solution.replace('replicas: 3', 'replicas: 1'), store).store;
        expect(grade(broken).score).toBeLessThan(100);
    });
});
