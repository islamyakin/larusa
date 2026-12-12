import { parseAllDocuments } from 'yaml';

export type Rec = Record<string, unknown>;
export const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
export const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const at = (value: unknown, path: string): unknown =>
    path
        .split('.')
        .reduce<unknown>(
            (cur, key) => (Array.isArray(cur) ? cur[Number(key)] : isRec(cur) ? cur[key] : undefined),
            value,
        );
const show = (v: unknown): string => (typeof v === 'string' ? v : (JSON.stringify(v) ?? 'null'));
export const text = (v: unknown): string | undefined =>
    typeof v === 'string' ? v : typeof v === 'number' ? String(v) : undefined;

export interface Line {
    text: string;
    kind: 'cmd' | 'ok' | 'err' | 'out' | 'dim';
}
export interface Applied {
    key: string;
    kind: string;
    name: string;
    doc: Rec;
}

interface KindInfo {
    apis: string[];
    group: string;
}
const KINDS: Record<string, KindInfo> = {
    Pod: { apis: ['v1'], group: '' },
    Service: { apis: ['v1'], group: '' },
    ConfigMap: { apis: ['v1'], group: '' },
    Secret: { apis: ['v1'], group: '' },
    Namespace: { apis: ['v1'], group: '' },
    ServiceAccount: { apis: ['v1'], group: '' },
    ResourceQuota: { apis: ['v1'], group: '' },
    PersistentVolumeClaim: { apis: ['v1'], group: '' },
    Deployment: { apis: ['apps/v1'], group: 'apps' },
    StatefulSet: { apis: ['apps/v1'], group: 'apps' },
    DaemonSet: { apis: ['apps/v1'], group: 'apps' },
    Job: { apis: ['batch/v1'], group: 'batch' },
    CronJob: { apis: ['batch/v1'], group: 'batch' },
    HorizontalPodAutoscaler: { apis: ['autoscaling/v2', 'autoscaling/v1'], group: 'autoscaling' },
    NetworkPolicy: { apis: ['networking.k8s.io/v1'], group: 'networking.k8s.io' },
    Ingress: { apis: ['networking.k8s.io/v1'], group: 'networking.k8s.io' },
    PodDisruptionBudget: { apis: ['policy/v1'], group: 'policy' },
};

const ref = (kind: string, name: string) => {
    const group = KINDS[kind]?.group;
    return `${kind.toLowerCase()}${group ? `.${group}` : ''}/${name}`;
};

/* Kuantitas: cpu dalam milicore, memori dalam byte. */
function quantity(resource: string, v: unknown): number {
    if (typeof v === 'number') return resource === 'cpu' ? v * 1000 : v;
    const match = /^(\d+(?:\.\d+)?)(m|Ki|Mi|Gi|Ti|k|M|G)?$/.exec(String(v));
    if (!match) return Number.NaN;
    const n = Number(match[1]);
    const unit = match[2];
    if (resource === 'cpu') return unit === 'm' ? n : n * 1000;
    const factor: Record<string, number> = {
        Ki: 1024,
        Mi: 1024 ** 2,
        Gi: 1024 ** 3,
        Ti: 1024 ** 4,
        k: 1e3,
        M: 1e6,
        G: 1e9,
    };
    return n * (unit ? (factor[unit] ?? 1) : 1);
}

const typeName = (v: unknown) =>
    typeof v === 'boolean'
        ? 'boolean'
        : typeof v === 'number'
          ? Number.isInteger(v)
              ? 'integer'
              : 'number'
          : 'string';

interface Err {
    /** Validasi sisi klien kubectl (skema OpenAPI). */
    client: (path: string, tail: string) => string;
    /** Validasi sisi server (API server menolak objek). */
    invalid: (detail: string) => string;
}

function podSpecError(spec: unknown, base: string, e: Err): string | null {
    const containers = arr(at(spec, 'containers'));
    if (containers.length === 0) return e.invalid(`${base}.containers: Required value`);
    const volumes = new Set(arr(at(spec, 'volumes')).map((v) => text(at(v, 'name'))));
    for (const [i, c] of containers.entries()) {
        const where = `${base}.containers[${i}]`;
        if (!text(at(c, 'name'))) return e.invalid(`${where}.name: Required value`);
        if (!text(at(c, 'image'))) return e.invalid(`${where}.image: Required value`);
        for (const resource of ['cpu', 'memory']) {
            const request = at(c, `resources.requests.${resource}`);
            const limit = at(c, `resources.limits.${resource}`);
            if (
                request !== undefined &&
                limit !== undefined &&
                quantity(resource, request) > quantity(resource, limit)
            ) {
                return e.invalid(
                    `${where}.resources.requests: Invalid value: "${show(request)}": must be less than or equal to ${resource} limit of ${show(limit)}`,
                );
            }
        }
        for (const probe of ['readinessProbe', 'livenessProbe', 'startupProbe']) {
            const httpGet = at(c, `${probe}.httpGet`);
            if (httpGet === undefined) continue;
            const port = at(httpGet, 'port');
            if (port === undefined) return e.invalid(`${where}.${probe}.httpGet.port: Required value`);
            if (typeof port === 'number' && (port < 1 || port > 65535)) {
                return e.invalid(
                    `${where}.${probe}.httpGet.port: Invalid value: ${port}: must be between 1 and 65535, inclusive`,
                );
            }
        }
        for (const [j, m] of arr(at(c, 'volumeMounts')).entries()) {
            const name = text(at(m, 'name'));
            if (!name || !volumes.has(name))
                return e.invalid(`${where}.volumeMounts[${j}].name: Not found: "${name ?? ''}"`);
        }
    }
    for (const kind of ['podAffinity', 'podAntiAffinity']) {
        const path = `affinity.${kind}.requiredDuringSchedulingIgnoredDuringExecution`;
        for (const [i, term] of arr(at(spec, path)).entries()) {
            if (!text(at(term, 'topologyKey'))) {
                return e.client(
                    `${base}.${path}[${i}]`,
                    'missing required field "topologyKey" in io.k8s.api.core.v1.PodAffinityTerm',
                );
            }
        }
    }
    for (const [i, c] of arr(at(spec, 'topologySpreadConstraints')).entries()) {
        for (const field of ['maxSkew', 'topologyKey', 'whenUnsatisfiable']) {
            if (at(c, field) === undefined) {
                return e.client(
                    `${base}.topologySpreadConstraints[${i}]`,
                    `missing required field "${field}" in io.k8s.api.core.v1.TopologySpreadConstraint`,
                );
            }
        }
        const skew = at(c, 'maxSkew');
        if (typeof skew !== 'number' || skew < 1) {
            return e.invalid(
                `${base}.topologySpreadConstraints[${i}].maxSkew: Invalid value: ${show(skew)}: must be greater than zero`,
            );
        }
        const when = text(at(c, 'whenUnsatisfiable'));
        if (when !== 'DoNotSchedule' && when !== 'ScheduleAnyway') {
            return e.invalid(
                `${base}.topologySpreadConstraints[${i}].whenUnsatisfiable: Unsupported value: "${when ?? ''}": supported values: "DoNotSchedule", "ScheduleAnyway"`,
            );
        }
    }
    return null;
}

/* Kesalahan validasi sisi klien kubectl: tipe nilai yang salah. */
function typeError(kind: string, doc: Rec, e: Err): string | null {
    const wrong = (path: string, schema: string, got: string) =>
        e.client(path, `invalid type for ${schema}: got "${got}", expected "string"`);
    const maps: [string, string][] = [['metadata.labels', 'io.k8s.apimachinery.pkg.apis.meta.v1.ObjectMeta.labels']];
    const podPath = kind === 'Pod' ? 'spec' : kind === 'Deployment' ? 'spec.template.spec' : null;
    if (podPath) maps.push([`${podPath}.nodeSelector`, 'io.k8s.api.core.v1.PodSpec.nodeSelector']);
    if (kind === 'Deployment') {
        maps.push(['spec.template.metadata.labels', 'io.k8s.apimachinery.pkg.apis.meta.v1.ObjectMeta.labels']);
    }
    for (const [path, schema] of maps) {
        const value = at(doc, path);
        if (!isRec(value)) continue;
        for (const [key, v] of Object.entries(value)) {
            if (typeof v !== 'string') return wrong(`${path}.${key}`, schema, typeName(v));
        }
    }
    return null;
}

const goMap = (labels: unknown) => {
    if (!isRec(labels)) return 'map[string]string(nil)';
    const pairs = Object.entries(labels)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `"${k}":"${String(v)}"`);
    return `map[string]string{${pairs.join(', ')}}`;
};

function validate(doc: Rec, file: string): string | null {
    const kind = text(doc.kind);
    const api = text(doc.apiVersion);
    const missing = [!api && 'apiVersion not set', !kind && 'kind not set'].filter(Boolean);
    if (missing.length > 0 || !kind || !api) {
        return `error: error validating "${file}": error validating data: [${missing.join(', ')}]; if you choose to ignore these errors, turn validation off with --validate=false`;
    }
    const name = text(at(doc, 'metadata.name')) ?? '';
    const info = KINDS[kind];
    if (!info || !info.apis.includes(api)) {
        return `error: resource mapping not found for name: "${name}" namespace: "" from "${file}": no matches for kind "${kind}" in version "${api}"\nensure CRDs are installed first`;
    }
    const e: Err = {
        client: (path, tail) =>
            `error: error validating "${file}": error validating data: ValidationError(${kind}.${path}): ${tail}; if you choose to ignore these errors, turn validation off with --validate=false`,
        invalid: (detail) =>
            `Error from server (Invalid): error when creating "${file}": ${kind}${info.group ? `.${info.group}` : ''} "${name}" is invalid: ${detail}`,
    };
    const clientError = typeError(kind, doc, e);
    if (clientError) return clientError;
    if (kind === 'NetworkPolicy' && !isRec(at(doc, 'spec.podSelector'))) {
        return e.client('spec', 'missing required field "podSelector" in io.k8s.api.networking.v1.NetworkPolicySpec');
    }
    if (!name) return e.invalid('metadata.name: Required value: name or generateName is required');

    if (kind === 'Pod') return podSpecError(doc.spec, 'spec', e);
    if (kind === 'Deployment') {
        const replicas = at(doc, 'spec.replicas');
        if (replicas !== undefined && (typeof replicas !== 'number' || !Number.isInteger(replicas) || replicas < 0)) {
            return e.invalid(`spec.replicas: Invalid value: ${show(replicas)}: must be greater than or equal to 0`);
        }
        const selector = at(doc, 'spec.selector.matchLabels');
        if (!isRec(at(doc, 'spec.selector'))) return e.invalid('spec.selector: Required value');
        const labels = at(doc, 'spec.template.metadata.labels');
        const matches =
            isRec(selector) &&
            isRec(labels) &&
            Object.entries(selector).every(([k, v]) => String(labels[k]) === String(v));
        if (!matches) {
            return e.invalid(
                `spec.template.metadata.labels: Invalid value: ${goMap(labels)}: \`selector\` does not match template \`labels\``,
            );
        }
        return podSpecError(at(doc, 'spec.template.spec'), 'spec.template.spec', e);
    }
    if (kind === 'Service') {
        const ports = arr(at(doc, 'spec.ports'));
        if (ports.length === 0 && at(doc, 'spec.type') !== 'ExternalName')
            return e.invalid('spec.ports: Required value');
        for (const [i, p] of ports.entries()) {
            const port = at(p, 'port');
            if (typeof port !== 'number' || port < 1 || port > 65535) {
                return e.invalid(
                    `spec.ports[${i}].port: Invalid value: ${show(port ?? 0)}: must be between 1 and 65535, inclusive`,
                );
            }
        }
        return null;
    }
    if (kind === 'HorizontalPodAutoscaler') {
        if (!text(at(doc, 'spec.scaleTargetRef.kind')))
            return e.invalid('spec.scaleTargetRef.kind: Required value: must specify a kind');
        if (!text(at(doc, 'spec.scaleTargetRef.name')))
            return e.invalid('spec.scaleTargetRef.name: Required value: must specify a name');
        const min = at(doc, 'spec.minReplicas');
        const max = at(doc, 'spec.maxReplicas');
        if (typeof min === 'number' && min < 1)
            return e.invalid(`spec.minReplicas: Invalid value: ${min}: must be greater than zero`);
        if (typeof max !== 'number' || max < 1)
            return e.invalid(`spec.maxReplicas: Invalid value: ${show(max ?? 0)}: must be greater than 0`);
        if (typeof min === 'number' && max < min) {
            return e.invalid(
                `spec.maxReplicas: Invalid value: ${max}: must be greater than or equal to \`minReplicas\``,
            );
        }
    }
    if (kind === 'PodDisruptionBudget') {
        if (at(doc, 'spec.minAvailable') !== undefined && at(doc, 'spec.maxUnavailable') !== undefined) {
            return e.invalid(
                'spec: Invalid value: policy.PodDisruptionBudgetSpec: minAvailable and maxUnavailable cannot be both set',
            );
        }
    }
    if (kind === 'PersistentVolumeClaim') {
        if (arr(at(doc, 'spec.accessModes')).length === 0)
            return e.invalid('spec.accessModes: Required value: at least 1 access mode is required');
        if (at(doc, 'spec.resources.requests.storage') === undefined)
            return e.invalid('spec.resources[storage]: Required value');
    }
    return null;
}

export function apply(manifest: string, store: Applied[], file = 'manifest.yaml'): { lines: Line[]; store: Applied[] } {
    const lines: Line[] = [{ text: `$ kubectl apply -f ${file}`, kind: 'cmd' }];
    const documents = parseAllDocuments(manifest);
    const parseError = documents.flatMap((d) => d.errors)[0];
    if (parseError) {
        lines.push({
            text: `error: error parsing ${file}: error converting YAML to JSON: yaml: ${parseError.message.split('\n')[0]}`,
            kind: 'err',
        });
        return { lines, store };
    }
    let next = store;
    const docs = documents.map((d) => d.toJS() as unknown).filter((d) => d !== null && d !== undefined);
    if (docs.length === 0) {
        lines.push({ text: 'error: no objects passed to apply', kind: 'err' });
        return { lines, store };
    }
    for (const doc of docs) {
        if (!isRec(doc)) {
            lines.push({
                text: `error: error validating "${file}": error validating data: invalid object to validate`,
                kind: 'err',
            });
            continue;
        }
        const problem = validate(doc, file);
        if (problem) {
            for (const row of problem.split('\n')) lines.push({ text: row, kind: 'err' });
            continue;
        }
        const kind = text(doc.kind) ?? '';
        const name = text(at(doc, 'metadata.name')) ?? '';
        const key = `${kind}/${name}`;
        const existing = next.find((a) => a.key === key);
        const same = existing && JSON.stringify(existing.doc) === JSON.stringify(doc);
        next = existing ? next.map((a) => (a.key === key ? { ...a, doc } : a)) : [...next, { key, kind, name, doc }];
        lines.push({
            text: `${ref(kind, name)} ${existing ? (same ? 'unchanged' : 'configured') : 'created'}`,
            kind: 'ok',
        });
    }
    return { lines, store: next };
}

/* ---- Simulasi cluster: scheduler, endpoint, ringkasan objek ---- */

interface Taint {
    key: string;
    value: string;
    effect: string;
}
interface SimNode {
    name: string;
    labels: Record<string, string>;
    taints: Taint[];
}
const node = (
    name: string,
    disktype: string,
    zone: string,
    extra: Record<string, string>,
    taints: Taint[] = [],
): SimNode => ({
    name,
    labels: { disktype, zone, 'kubernetes.io/hostname': name, 'topology.kubernetes.io/zone': zone, ...extra },
    taints,
});
export const NODES: SimNode[] = [
    node('worker-1', 'ssd', 'a', {}),
    node('worker-2', 'hdd', 'b', {}),
    node('worker-3', 'ssd', 'b', { gpu: 'true' }, [{ key: 'dedicated', value: 'gpu', effect: 'NoSchedule' }]),
];

export type PodStatus = 'Running' | 'Pending' | 'CreateContainerConfigError';
export interface PodView {
    name: string;
    owner: string;
    labels: Record<string, string>;
    image: string;
    status: PodStatus;
    node?: string;
    ip?: string;
    message?: string;
    spec: unknown;
}
export interface PvcView {
    name: string;
    status: 'Bound' | 'Pending';
    storage: string;
    modes: string;
    storageClass: string;
    message?: string;
}
export interface ClusterView {
    pods: PodView[];
    services: { name: string; selector: Record<string, string>; port: number; endpoints: string[] }[];
    deployments: { name: string; replicas: number; ready: number }[];
    hpas: { name: string; target: string; min: number; max: number; cpu: number | undefined }[];
    policies: { name: string; selector: string }[];
    pdbs: { name: string; min?: string; maxUnavailable?: string; allowed: number; matched: number }[];
    pvcs: PvcView[];
    configmaps: string[];
    others: string[];
}

const strings = (v: unknown): Record<string, string> =>
    isRec(v) ? Object.fromEntries(Object.entries(v).map(([k, val]) => [k, String(val)])) : {};
const selects = (selector: Record<string, string>, labels: Record<string, string>) =>
    Object.keys(selector).length > 0 && Object.entries(selector).every(([k, v]) => labels[k] === v);

function tolerates(toleration: unknown, taint: Taint): boolean {
    const key = text(at(toleration, 'key'));
    const operator = text(at(toleration, 'operator')) ?? 'Equal';
    const effect = text(at(toleration, 'effect'));
    if (effect && effect !== taint.effect) return false;
    if (!key) return operator === 'Exists';
    if (key !== taint.key) return false;
    return operator === 'Exists' || show(at(toleration, 'value') ?? '') === taint.value;
}

function matchesExpression(labels: Record<string, string>, expression: unknown): boolean {
    const key = text(at(expression, 'key')) ?? '';
    const operator = text(at(expression, 'operator'));
    const values = arr(at(expression, 'values')).map(String);
    const value = labels[key];
    if (operator === 'In') return value !== undefined && values.includes(value);
    if (operator === 'NotIn') return value === undefined || !values.includes(value);
    if (operator === 'Exists') return value !== undefined;
    if (operator === 'DoesNotExist') return value === undefined;
    return false;
}

interface Placed {
    node: string;
    labels: Record<string, string>;
}
const nodeLabels = (name: string) => NODES.find((n) => n.name === name)?.labels ?? {};

function schedule(
    spec: unknown,
    labels: Record<string, string>,
    load: Record<string, number>,
    placed: Placed[],
    pvcs: Map<string, PvcView>,
): { node: SimNode } | { message: string } {
    const all = `0/${NODES.length} nodes are available:`;
    for (const volume of arr(at(spec, 'volumes'))) {
        const claim = text(at(volume, 'persistentVolumeClaim.claimName'));
        if (!claim) continue;
        const pvc = pvcs.get(claim);
        if (!pvc) return { message: `${all} persistentvolumeclaim "${claim}" not found.` };
        if (pvc.status !== 'Bound') return { message: `${all} pod has unbound immediate PersistentVolumeClaims.` };
    }

    const selector = strings(at(spec, 'nodeSelector'));
    const terms = arr(
        at(spec, 'affinity.nodeAffinity.requiredDuringSchedulingIgnoredDuringExecution.nodeSelectorTerms'),
    );
    const tolerations = arr(at(spec, 'tolerations'));
    const affinity = arr(at(spec, 'affinity.podAffinity.requiredDuringSchedulingIgnoredDuringExecution'));
    const anti = arr(at(spec, 'affinity.podAntiAffinity.requiredDuringSchedulingIgnoredDuringExecution'));
    const spreads = arr(at(spec, 'topologySpreadConstraints')).filter(
        (c) => (text(at(c, 'whenUnsatisfiable')) ?? 'DoNotSchedule') === 'DoNotSchedule',
    );
    const reasons: string[] = [];
    const feasible: SimNode[] = [];
    const eligible = NODES.filter(
        (n) =>
            Object.entries(selector).every(([k, v]) => n.labels[k] === v) &&
            (terms.length === 0 ||
                terms.some((t) => arr(at(t, 'matchExpressions')).every((x) => matchesExpression(n.labels, x)))),
    );

    for (const n of NODES) {
        if (!eligible.includes(n)) {
            reasons.push("didn't match Pod's node affinity/selector");
            continue;
        }
        const blocking = n.taints.find(
            (t) =>
                (t.effect === 'NoSchedule' || t.effect === 'NoExecute') &&
                !tolerations.some((tol) => tolerates(tol, t)),
        );
        if (blocking) {
            reasons.push(`had untolerated taint {${blocking.key}: ${blocking.value}}`);
            continue;
        }
        const sameDomain = (key: string, other: string) =>
            n.labels[key] !== undefined && nodeLabels(other)[key] === n.labels[key];
        const wanted = (term: unknown) => strings(at(term, 'labelSelector.matchLabels'));
        if (
            affinity.some(
                (t) =>
                    !placed.some(
                        (p) => selects(wanted(t), p.labels) && sameDomain(text(at(t, 'topologyKey')) ?? '', p.node),
                    ),
            )
        ) {
            reasons.push("didn't match pod affinity rules");
            continue;
        }
        if (
            anti.some((t) =>
                placed.some(
                    (p) => selects(wanted(t), p.labels) && sameDomain(text(at(t, 'topologyKey')) ?? '', p.node),
                ),
            )
        ) {
            reasons.push("didn't match pod anti-affinity rules");
            continue;
        }
        const violates = spreads.some((c) => {
            const key = text(at(c, 'topologyKey')) ?? '';
            const wantedLabels = strings(at(c, 'labelSelector.matchLabels'));
            const domains = [
                ...new Set(eligible.map((x) => x.labels[key]).filter((d): d is string => d !== undefined)),
            ];
            const inDomain = (domain: string) =>
                placed.filter((p) => selects(wantedLabels, p.labels) && nodeLabels(p.node)[key] === domain).length;
            const min = Math.min(...domains.map(inDomain));
            const self = selects(wantedLabels, labels) ? 1 : 0;
            const domain = n.labels[key];
            return domain === undefined || inDomain(domain) + self - min > Number(at(c, 'maxSkew'));
        });
        if (violates) {
            reasons.push("didn't match pod topology spread constraints");
            continue;
        }
        feasible.push(n);
    }
    if (feasible.length === 0) {
        const tally = [...new Set(reasons)].map((r) => `${reasons.filter((x) => x === r).length} node(s) ${r}`);
        return { message: `${all} ${tally.join(', ')}.` };
    }
    return { node: feasible.reduce((a, b) => ((load[b.name] ?? 0) < (load[a.name] ?? 0) ? b : a)) };
}

function configError(spec: unknown, configmaps: Map<string, Set<string>>): string | undefined {
    for (const c of arr(at(spec, 'containers'))) {
        for (const env of arr(at(c, 'env'))) {
            const source = at(env, 'valueFrom.configMapKeyRef');
            if (!source || at(source, 'optional') === true) continue;
            const name = text(at(source, 'name')) ?? '';
            const key = text(at(source, 'key')) ?? '';
            const keys = configmaps.get(name);
            if (!keys) return `Error: configmap "${name}" not found`;
            if (!keys.has(key)) return `Error: couldn't find key ${key} in ConfigMap default/${name}`;
        }
        for (const from of arr(at(c, 'envFrom'))) {
            const name = text(at(from, 'configMapRef.name'));
            if (name && !configmaps.has(name) && at(from, 'configMapRef.optional') !== true)
                return `Error: configmap "${name}" not found`;
        }
    }
    return undefined;
}

const hash = (input: string) => {
    let h = 5381;
    for (const ch of input) h = (h * 33) ^ ch.charCodeAt(0);
    return (h >>> 0).toString(36).padStart(9, '0').slice(0, 9);
};

const MODES: Record<string, string> = {
    ReadWriteOnce: 'RWO',
    ReadOnlyMany: 'ROX',
    ReadWriteMany: 'RWX',
    ReadWriteOncePod: 'RWOP',
};
const budget = (value: unknown, expected: number, roundUp: boolean): number | undefined => {
    if (typeof value === 'number') return value;
    const match = /^(\d+)%$/.exec(String(value));
    if (!match) return undefined;
    const exact = (Number(match[1]) / 100) * expected;
    return roundUp ? Math.ceil(exact) : Math.floor(exact);
};

export function simulate(store: Applied[]): ClusterView {
    const view: ClusterView = {
        pods: [],
        services: [],
        deployments: [],
        hpas: [],
        policies: [],
        pdbs: [],
        pvcs: [],
        configmaps: [],
        others: [],
    };
    const configmaps = new Map<string, Set<string>>();
    const pvcs = new Map<string, PvcView>();
    for (const { kind, name, doc } of store) {
        if (kind === 'ConfigMap') {
            const data = at(doc, 'data');
            configmaps.set(name, new Set(isRec(data) ? Object.keys(data) : []));
            view.configmaps.push(name);
        }
        if (kind === 'PersistentVolumeClaim') {
            const cls = at(doc, 'spec.storageClassName');
            const bound = cls === undefined || cls === 'standard';
            const claim: PvcView = {
                name,
                status: bound ? 'Bound' : 'Pending',
                storage: text(at(doc, 'spec.resources.requests.storage')) ?? '',
                modes: arr(at(doc, 'spec.accessModes'))
                    .map((m) => MODES[String(m)] ?? String(m))
                    .join(','),
                storageClass: cls === undefined ? 'standard' : show(cls),
                message: bound ? undefined : `storageclass.storage.k8s.io "${show(cls)}" not found`,
            };
            pvcs.set(name, claim);
            view.pvcs.push(claim);
        }
    }

    const load: Record<string, number> = {};
    const placed: Placed[] = [];
    let ip = 10;
    const place = (name: string, owner: string, labels: Record<string, string>, spec: unknown) => {
        const result = schedule(spec, labels, load, placed, pvcs);
        const image = text(at(spec, 'containers.0.image')) ?? '';
        if ('node' in result) {
            load[result.node.name] = (load[result.node.name] ?? 0) + 1;
            placed.push({ node: result.node.name, labels });
            const index = NODES.findIndex((n) => n.name === result.node.name);
            const problem = configError(spec, configmaps);
            view.pods.push({
                name,
                owner,
                labels,
                image,
                spec,
                status: problem ? 'CreateContainerConfigError' : 'Running',
                node: result.node.name,
                ip: `10.244.${index}.${ip++}`,
                message: problem,
            });
        } else {
            view.pods.push({ name, owner, labels, image, spec, status: 'Pending', message: result.message });
        }
    };

    for (const { kind, name, doc } of store) {
        if (kind === 'Pod') place(name, '', strings(at(doc, 'metadata.labels')), at(doc, 'spec'));
        else if (kind === 'Deployment') {
            const replicas = typeof at(doc, 'spec.replicas') === 'number' ? Number(at(doc, 'spec.replicas')) : 1;
            const template = at(doc, 'spec.template');
            const stamp = hash(JSON.stringify(template));
            for (let i = 0; i < replicas; i++) {
                const suffix = hash(`${stamp}-${i}`).slice(0, 5);
                place(
                    `${name}-${stamp}-${suffix}`,
                    name,
                    strings(at(template, 'metadata.labels')),
                    at(template, 'spec'),
                );
            }
        } else if (kind === 'HorizontalPodAutoscaler') {
            const cpu = arr(at(doc, 'spec.metrics')).find((m) => at(m, 'resource.name') === 'cpu');
            const value = at(cpu, 'resource.target.averageUtilization');
            view.hpas.push({
                name,
                target: `${text(at(doc, 'spec.scaleTargetRef.kind')) ?? ''}/${text(at(doc, 'spec.scaleTargetRef.name')) ?? ''}`,
                min: typeof at(doc, 'spec.minReplicas') === 'number' ? Number(at(doc, 'spec.minReplicas')) : 1,
                max: Number(at(doc, 'spec.maxReplicas')),
                cpu: typeof value === 'number' ? value : undefined,
            });
        } else if (kind === 'NetworkPolicy') {
            const selector = strings(at(doc, 'spec.podSelector.matchLabels'));
            view.policies.push({
                name,
                selector:
                    Object.entries(selector)
                        .map(([k, v]) => `${k}=${v}`)
                        .join(',') || '<none>',
            });
        } else if (!['Service', 'ConfigMap', 'PersistentVolumeClaim', 'PodDisruptionBudget'].includes(kind)) {
            view.others.push(ref(kind, name));
        }
    }

    for (const { kind, name, doc } of store) {
        if (kind === 'Deployment') {
            const mine = view.pods.filter((p) => p.owner === name);
            view.deployments.push({
                name,
                replicas: mine.length,
                ready: mine.filter((p) => p.status === 'Running').length,
            });
        }
        if (kind === 'Service') {
            const selector = strings(at(doc, 'spec.selector'));
            const port = Number(at(arr(at(doc, 'spec.ports'))[0], 'port'));
            const targetPort = Number(at(arr(at(doc, 'spec.ports'))[0], 'targetPort') ?? port);
            const matched = view.pods.filter((p) => p.status === 'Running' && selects(selector, p.labels));
            view.services.push({
                name,
                selector,
                port,
                endpoints: matched.map((p) => `${p.ip ?? ''}:${Number.isNaN(targetPort) ? port : targetPort}`),
            });
        }
        if (kind === 'PodDisruptionBudget') {
            const selector = strings(at(doc, 'spec.selector.matchLabels'));
            const mine = view.pods.filter((p) => selects(selector, p.labels));
            const healthy = mine.filter((p) => p.status === 'Running').length;
            const min = budget(at(doc, 'spec.minAvailable'), mine.length, true);
            const maxUnavailable = budget(at(doc, 'spec.maxUnavailable'), mine.length, false);
            const desired = min ?? (maxUnavailable === undefined ? 0 : mine.length - maxUnavailable);
            view.pdbs.push({
                name,
                min: at(doc, 'spec.minAvailable') === undefined ? undefined : show(at(doc, 'spec.minAvailable')),
                maxUnavailable:
                    at(doc, 'spec.maxUnavailable') === undefined ? undefined : show(at(doc, 'spec.maxUnavailable')),
                allowed: Math.max(0, healthy - desired),
                matched: mine.length,
            });
        }
    }
    return view;
}

/* ---- Keluaran `kubectl get` / `describe` ---- */

export type Inspect = 'pods' | 'service' | 'hpa' | 'netpol' | 'pdb' | 'pvc';

const table = (rows: string[][]): Line[] => {
    const widths = rows[0].map((_, c) => Math.max(...rows.map((r) => r[c].length)) + 3);
    return rows.map((r, i) => ({
        text: r
            .map((cell, c) => cell.padEnd(widths[c]))
            .join('')
            .trimEnd(),
        kind: i === 0 ? 'dim' : 'out',
    }));
};

export function inspect(kinds: Inspect[], view: ClusterView): Line[] {
    const out: Line[] = [];
    for (const kind of kinds) {
        if (kind === 'pods') {
            out.push({ text: '$ kubectl get pods -o wide', kind: 'cmd' });
            if (view.pods.length === 0) out.push({ text: 'No resources found in default namespace.', kind: 'out' });
            else {
                out.push(
                    ...table([
                        [
                            'NAME',
                            'READY',
                            'STATUS',
                            'RESTARTS',
                            'AGE',
                            'IP',
                            'NODE',
                            'NOMINATED NODE',
                            'READINESS GATES',
                        ],
                        ...view.pods.map((p) => [
                            p.name,
                            p.status === 'Running' ? '1/1' : '0/1',
                            p.status,
                            '0',
                            '5s',
                            p.ip ?? '<none>',
                            p.node ?? '<none>',
                            '<none>',
                            '<none>',
                        ]),
                    ]),
                );
            }
            for (const pod of view.pods.filter((p) => p.status !== 'Running').slice(0, 1)) {
                out.push({ text: `$ kubectl describe pod ${pod.name}`, kind: 'cmd' });
                out.push({ text: '...', kind: 'dim' });
                out.push({ text: 'Events:', kind: 'out' });
                const pending = pod.status === 'Pending';
                out.push(
                    ...table([
                        ['  Type', 'Reason', 'Age', 'From', 'Message'],
                        pending
                            ? ['  Warning', 'FailedScheduling', '5s', 'default-scheduler', pod.message ?? '']
                            : ['  Warning', 'Failed', '5s', 'kubelet', pod.message ?? ''],
                    ]),
                );
            }
        }
        if (kind === 'service') {
            for (const s of view.services) {
                out.push({ text: `$ kubectl get endpointslices -l kubernetes.io/service-name=${s.name}`, kind: 'cmd' });
                const shown = s.endpoints.slice(0, 3).join(',');
                const more = s.endpoints.length > 3 ? ` + ${s.endpoints.length - 3} more...` : '';
                out.push(
                    ...table([
                        ['NAME', 'ADDRESSTYPE', 'PORTS', 'ENDPOINTS', 'AGE'],
                        [
                            `${s.name}-x7k2p`,
                            'IPv4',
                            String(s.port),
                            s.endpoints.length ? shown + more : '<unset>',
                            '5s',
                        ],
                    ]),
                );
            }
        }
        if (kind === 'hpa') {
            for (const h of view.hpas) {
                out.push({ text: '$ kubectl get hpa', kind: 'cmd' });
                out.push(
                    ...table([
                        ['NAME', 'REFERENCE', 'TARGET', 'MINPODS', 'MAXPODS', 'REPLICAS', 'AGE'],
                        [
                            h.name,
                            `${h.target}/scale`,
                            `<unknown> / ${h.cpu ?? '?'}%`,
                            String(h.min),
                            String(h.max),
                            String(h.min),
                            '5s',
                        ],
                    ]),
                );
            }
        }
        if (kind === 'netpol' && view.policies.length > 0) {
            out.push({ text: '$ kubectl get networkpolicy', kind: 'cmd' });
            out.push(
                ...table([['NAME', 'POD-SELECTOR', 'AGE'], ...view.policies.map((p) => [p.name, p.selector, '5s'])]),
            );
        }
        if (kind === 'pdb' && view.pdbs.length > 0) {
            out.push({ text: '$ kubectl get pdb', kind: 'cmd' });
            out.push(
                ...table([
                    ['NAME', 'MIN AVAILABLE', 'MAX UNAVAILABLE', 'ALLOWED DISRUPTIONS', 'AGE'],
                    ...view.pdbs.map((p) => [
                        p.name,
                        p.min ?? 'N/A',
                        p.maxUnavailable ?? 'N/A',
                        String(p.allowed),
                        '5s',
                    ]),
                ]),
            );
        }
        if (kind === 'pvc' && view.pvcs.length > 0) {
            out.push({ text: '$ kubectl get pvc', kind: 'cmd' });
            out.push(
                ...table([
                    [
                        'NAME',
                        'STATUS',
                        'VOLUME',
                        'CAPACITY',
                        'ACCESS MODES',
                        'STORAGECLASS',
                        'VOLUMEATTRIBUTESCLASS',
                        'AGE',
                    ],
                    ...view.pvcs.map((p) => [
                        p.name,
                        p.status,
                        p.status === 'Bound' ? `pvc-${hash(p.name)}` : '',
                        p.status === 'Bound' ? p.storage : '',
                        p.status === 'Bound' ? p.modes : '',
                        p.storageClass,
                        '<unset>',
                        '5s',
                    ]),
                ]),
            );
            for (const p of view.pvcs.filter((x) => x.status === 'Pending').slice(0, 1)) {
                out.push({ text: `$ kubectl describe pvc ${p.name}`, kind: 'cmd' });
                out.push({ text: '...', kind: 'dim' });
                out.push({ text: 'Events:', kind: 'out' });
                out.push(
                    ...table([
                        ['  Type', 'Reason', 'Age', 'From', 'Message'],
                        ['  Warning', 'ProvisioningFailed', '5s', 'persistentvolume-controller', p.message ?? ''],
                    ]),
                );
            }
        }
    }
    return out;
}
