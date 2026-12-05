import { byId } from '../components';
import { at, arr, NODES, type Applied, type ClusterView, type Inspect } from './engine';

export interface Check {
    label: string;
    ok: boolean;
    hint: string;
}

export interface Challenge {
    id: string;
    title: string;
    goal: string;
    docs: { href: string; label: string };
    starter: string;
    solution: string;
    hints: string[];
    preload?: string;
    inspect: Inspect[];
    check: (view: ClusterView, store: Applied[]) => Check[];
}

const doc = (id: string, label: string) => ({ href: byId(id)?.docs ?? 'https://kubernetes.io/docs/home/', label });
const find = (store: Applied[], kind: string, name: string) =>
    store.find((a) => a.kind === kind && a.name === name)?.doc;

const WEB = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 3
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: web
    spec:
      containers:
        - name: web
          image: nginx:1.27
`;

export const challenges: Challenge[] = [
    {
        id: 'pod',
        title: 'Pod pertama',
        goal: 'Buat Pod bernama web dengan image nginx:1.27 dan label app=web.',
        docs: doc('pod', 'Pods'),
        starter: `apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  containers:
    - name: web
      image: nginx
`,
        solution: `apiVersion: v1
kind: Pod
metadata:
  name: web
  labels:
    app: web
spec:
  containers:
    - name: web
      image: nginx:1.27
`,
        hints: [
            'Image tanpa tag sama dengan nginx:latest. Tulis tag yang diminta.',
            'Label ada di metadata.labels, bukan di spec.',
        ],
        inspect: ['pods'],
        check: (view) => {
            const pod = view.pods.find((p) => p.name === 'web');
            return [
                { label: 'Pod web dibuat', ok: Boolean(pod), hint: 'Terapkan manifest dengan metadata.name: web.' },
                { label: 'Image nginx:1.27', ok: pod?.image === 'nginx:1.27', hint: 'Ganti image menjadi nginx:1.27.' },
                { label: 'Label app=web', ok: pod?.labels.app === 'web', hint: 'Tambahkan metadata.labels.app: web.' },
                { label: 'Pod berstatus Running', ok: pod?.status === 'Running', hint: 'Lihat event Pod di terminal.' },
            ];
        },
    },
    {
        id: 'deployment',
        title: 'Deployment tiga replica',
        goal: 'Perbaiki manifest sampai Deployment web berjalan dengan 3 Pod nginx:1.27.',
        docs: doc('deployment', 'Deployments'),
        starter: `apiVersion: v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 1
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: webb
    spec:
      containers:
        - name: web
          image: nginx:1.27
`,
        solution: WEB,
        hints: [
            'Deployment ada di API group apps, jadi apiVersion-nya apps/v1.',
            'spec.selector.matchLabels harus sama dengan spec.template.metadata.labels.',
            'Jumlah Pod diatur oleh spec.replicas.',
        ],
        inspect: ['pods'],
        check: (view) => {
            const dep = view.deployments.find((d) => d.name === 'web');
            const mine = view.pods.filter((p) => p.owner === 'web');
            return [
                {
                    label: 'Deployment web diterima API server',
                    ok: Boolean(dep),
                    hint: 'Baca pesan error di terminal, lalu perbaiki satu per satu.',
                },
                { label: 'replicas: 3', ok: dep?.replicas === 3, hint: 'Ubah spec.replicas menjadi 3.' },
                { label: '3 Pod Running', ok: dep?.ready === 3, hint: 'Pod dibuat dari template Deployment.' },
                {
                    label: 'Image nginx:1.27',
                    ok: mine.length > 0 && mine.every((p) => p.image === 'nginx:1.27'),
                    hint: 'Periksa image di template.',
                },
            ];
        },
    },
    {
        id: 'service',
        title: 'Hubungkan dengan Service',
        goal: 'Deployment web sudah berjalan. Buat Service web di port 80 yang mengarah ke ketiga Pod-nya.',
        docs: doc('service', 'Service'),
        preload: WEB,
        starter: `apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector:
    app: webb
  ports:
    - port: 80
`,
        solution: `apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector:
    app: web
  ports:
    - port: 80
`,
        hints: [
            'Lihat kolom ENDPOINTS di terminal. <unset> berarti selector tidak cocok dengan label Pod mana pun.',
            'Label Pod ada di template Deployment: app: web.',
        ],
        inspect: ['service'],
        check: (view) => {
            const svc = view.services.find((s) => s.name === 'web');
            return [
                { label: 'Service web dibuat', ok: Boolean(svc), hint: 'Terapkan manifest dengan metadata.name: web.' },
                { label: 'Port 80', ok: svc?.port === 80, hint: 'Isi spec.ports[0].port: 80.' },
                {
                    label: 'Selector app=web',
                    ok: svc?.selector.app === 'web',
                    hint: 'Samakan selector dengan label Pod.',
                },
                {
                    label: '3 endpoint terhubung',
                    ok: (svc?.endpoints.length ?? 0) === 3,
                    hint: 'Endpoint hanya berisi Pod Running yang labelnya cocok.',
                },
            ];
        },
    },
    {
        id: 'resources',
        title: 'Request dan limit',
        goal: 'Atur CPU request 200m dan limit 500m, memori request 128Mi dan limit 256Mi.',
        docs: doc('requests-limits', 'Resource Management for Pods and Containers'),
        starter: `apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  containers:
    - name: web
      image: nginx:1.27
      resources:
        requests:
          cpu: 600m
          memory: 128Mi
        limits:
          cpu: 500m
          memory: 256Mi
`,
        solution: `apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  containers:
    - name: web
      image: nginx:1.27
      resources:
        requests:
          cpu: 200m
          memory: 128Mi
        limits:
          cpu: 500m
          memory: 256Mi
`,
        hints: ['Request tidak boleh lebih besar dari limit.', 'm adalah milicore: 200m berarti 0,2 core.'],
        inspect: ['pods'],
        check: (view, store) => {
            const spec = at(find(store, 'Pod', 'web'), 'spec.containers.0.resources');
            const pod = view.pods.find((p) => p.name === 'web');
            return [
                { label: 'Pod web diterima API server', ok: Boolean(pod), hint: 'Perbaiki error validasi lebih dulu.' },
                {
                    label: 'CPU request 200m',
                    ok: String(at(spec, 'requests.cpu')) === '200m',
                    hint: 'requests.cpu: 200m',
                },
                { label: 'CPU limit 500m', ok: String(at(spec, 'limits.cpu')) === '500m', hint: 'limits.cpu: 500m' },
                {
                    label: 'Memori request 128Mi, limit 256Mi',
                    ok:
                        String(at(spec, 'requests.memory')) === '128Mi' &&
                        String(at(spec, 'limits.memory')) === '256Mi',
                    hint: 'requests.memory: 128Mi dan limits.memory: 256Mi',
                },
            ];
        },
    },
    {
        id: 'nodeselector',
        title: 'Pilih node dengan nodeSelector',
        goal: 'Pod web harus berjalan di node berlabel disktype=ssd. Lihat label node di panel Cluster.',
        docs: doc('nodeselector', 'Assigning Pods to Nodes'),
        starter: `apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  nodeSelector:
    disktype: nvme
  containers:
    - name: web
      image: nginx:1.27
`,
        solution: `apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  nodeSelector:
    disktype: ssd
  containers:
    - name: web
      image: nginx:1.27
`,
        hints: [
            'Pod Pending berarti scheduler tidak menemukan node yang cocok. Baca bagian Events.',
            'Node punya label disktype=ssd atau disktype=hdd.',
        ],
        inspect: ['pods'],
        check: (view) => {
            const pod = view.pods.find((p) => p.name === 'web');
            const node = NODES.find((n) => n.name === pod?.node);
            return [
                { label: 'Pod web dibuat', ok: Boolean(pod), hint: 'Terapkan manifest.' },
                {
                    label: 'Pod dijadwalkan (Running)',
                    ok: pod?.status === 'Running',
                    hint: 'Ubah nodeSelector ke label yang ada di node.',
                },
                {
                    label: 'Berjalan di node disktype=ssd',
                    ok: node?.labels.disktype === 'ssd',
                    hint: 'Pilih disktype: ssd.',
                },
            ];
        },
    },
    {
        id: 'toleration',
        title: 'Toleration untuk node GPU',
        goal: 'Pod trainer harus berjalan di worker-3, node GPU yang punya taint dedicated=gpu:NoSchedule.',
        docs: doc('taint-toleration', 'Taints and Tolerations'),
        starter: `apiVersion: v1
kind: Pod
metadata:
  name: trainer
spec:
  nodeSelector:
    gpu: true
  containers:
    - name: trainer
      image: nginx:1.27
`,
        solution: `apiVersion: v1
kind: Pod
metadata:
  name: trainer
spec:
  nodeSelector:
    gpu: "true"
  tolerations:
    - key: dedicated
      operator: Equal
      value: gpu
      effect: NoSchedule
  containers:
    - name: trainer
      image: nginx:1.27
`,
        hints: [
            'Nilai nodeSelector harus string. true tanpa tanda kutip dibaca sebagai boolean.',
            'Taint menolak Pod. Tambahkan toleration yang cocok dengan key, value, dan effect-nya.',
        ],
        inspect: ['pods'],
        check: (view) => {
            const pod = view.pods.find((p) => p.name === 'trainer');
            return [
                {
                    label: 'Pod trainer diterima API server',
                    ok: Boolean(pod),
                    hint: 'Perbaiki error validasi lebih dulu.',
                },
                {
                    label: 'Taint ditoleransi (tidak Pending)',
                    ok: pod?.status === 'Running',
                    hint: 'Tambahkan tolerations untuk dedicated=gpu:NoSchedule.',
                },
                {
                    label: 'Berjalan di worker-3',
                    ok: pod?.node === 'worker-3',
                    hint: 'Gunakan nodeSelector gpu: "true".',
                },
            ];
        },
    },
    {
        id: 'hpa',
        title: 'Autoscaling dengan HPA',
        goal: 'Skalakan Deployment web otomatis: minimal 2, maksimal 10 replica, target CPU rata-rata 50%.',
        docs: doc('hpa', 'Horizontal Pod Autoscaling'),
        preload: WEB.replace('replicas: 3', 'replicas: 2'),
        starter: `apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: web
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: web
  minReplicas: 2
  maxReplicas: 1
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 80
`,
        solution: `apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: web
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: web
  minReplicas: 2
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 50
`,
        hints: [
            'maxReplicas tidak boleh lebih kecil dari minReplicas.',
            'Target CPU ada di metrics[0].resource.target.averageUtilization.',
        ],
        inspect: ['hpa'],
        check: (view) => {
            const h = view.hpas.find((x) => x.name === 'web');
            return [
                { label: 'HPA web diterima API server', ok: Boolean(h), hint: 'Perbaiki error validasi lebih dulu.' },
                {
                    label: 'Target Deployment/web',
                    ok: h?.target === 'Deployment/web',
                    hint: 'Isi scaleTargetRef dengan kind Deployment dan name web.',
                },
                {
                    label: 'minReplicas 2, maxReplicas 10',
                    ok: h?.min === 2 && h?.max === 10,
                    hint: 'minReplicas: 2 dan maxReplicas: 10.',
                },
                { label: 'Target CPU 50%', ok: h?.cpu === 50, hint: 'averageUtilization: 50' },
            ];
        },
    },
    {
        id: 'netpol',
        title: 'NetworkPolicy untuk database',
        goal: 'Hanya Pod dengan label app=api yang boleh menghubungi Pod database (app=db).',
        docs: doc('networkpolicy', 'Network Policies'),
        starter: `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: db-allow-api
spec:
  podSelector:
    matchLabels:
      app: db
  ingress:
    - from:
        - podSelector:
            matchLabels:
              app: web
`,
        solution: `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: db-allow-api
spec:
  podSelector:
    matchLabels:
      app: db
  ingress:
    - from:
        - podSelector:
            matchLabels:
              app: api
`,
        hints: [
            'spec.podSelector memilih Pod yang dilindungi (db).',
            'Isi ingress[].from[].podSelector dengan Pod yang diizinkan (api).',
        ],
        inspect: ['netpol'],
        check: (_view, store) => {
            const policy = find(store, 'NetworkPolicy', 'db-allow-api');
            const rules = arr(at(policy, 'spec.ingress'));
            const from = arr(at(rules[0], 'from'));
            return [
                { label: 'NetworkPolicy db-allow-api diterapkan', ok: Boolean(policy), hint: 'Terapkan manifest.' },
                {
                    label: 'Melindungi Pod app=db',
                    ok: at(policy, 'spec.podSelector.matchLabels.app') === 'db',
                    hint: 'podSelector harus memilih app: db.',
                },
                {
                    label: 'Hanya app=api yang diizinkan',
                    ok: rules.length === 1 && from.length === 1 && at(from[0], 'podSelector.matchLabels.app') === 'api',
                    hint: 'Satu aturan ingress dengan satu from: app: api.',
                },
            ];
        },
    },
    {
        id: 'probe',
        title: 'Readiness probe',
        goal: 'Tambahkan readinessProbe HTTP ke /healthz di port 8080 supaya Pod tidak menerima traffic sebelum siap.',
        docs: doc('probes', 'Configure Liveness, Readiness and Startup Probes'),
        starter: `apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  containers:
    - name: web
      image: nginx:1.27
      ports:
        - containerPort: 8080
`,
        solution: `apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  containers:
    - name: web
      image: nginx:1.27
      ports:
        - containerPort: 8080
      readinessProbe:
        httpGet:
          path: /healthz
          port: 8080
        periodSeconds: 5
`,
        hints: [
            'readinessProbe berada di dalam container, sejajar dengan image.',
            'Gunakan httpGet dengan path dan port.',
        ],
        inspect: ['pods'],
        check: (view, store) => {
            const probe = at(find(store, 'Pod', 'web'), 'spec.containers.0.readinessProbe');
            return [
                {
                    label: 'Pod web berjalan',
                    ok: view.pods.some((p) => p.name === 'web' && p.status === 'Running'),
                    hint: 'Terapkan manifest.',
                },
                {
                    label: 'readinessProbe.httpGet.path: /healthz',
                    ok: at(probe, 'httpGet.path') === '/healthz',
                    hint: 'Isi httpGet.path dengan /healthz.',
                },
                { label: 'Port 8080', ok: at(probe, 'httpGet.port') === 8080, hint: 'Isi httpGet.port dengan 8080.' },
            ];
        },
    },

    {
        id: 'podaffinity',
        title: 'Pod affinity: satu node dengan cache',
        goal: 'Pod cache sudah berjalan di worker-2. Buat Pod web yang harus dijadwalkan di node yang sama dengan Pod berlabel app=cache.',
        docs: doc('pod-affinity', 'Assigning Pods to Nodes: inter-pod affinity'),
        preload: `apiVersion: v1
kind: Pod
metadata:
  name: cache
  labels:
    app: cache
spec:
  nodeSelector:
    disktype: hdd
  containers:
    - name: cache
      image: redis:7
`,
        starter: `apiVersion: v1
kind: Pod
metadata:
  name: web
  labels:
    app: web
spec:
  containers:
    - name: web
      image: nginx:1.27
`,
        solution: `apiVersion: v1
kind: Pod
metadata:
  name: web
  labels:
    app: web
spec:
  affinity:
    podAffinity:
      requiredDuringSchedulingIgnoredDuringExecution:
        - labelSelector:
            matchLabels:
              app: cache
          topologyKey: kubernetes.io/hostname
  containers:
    - name: web
      image: nginx:1.27
`,
        hints: [
            'Tanpa aturan, scheduler memilih node yang paling longgar. Cek kolom NODE di terminal.',
            'podAffinity memakai labelSelector untuk memilih Pod target dan topologyKey untuk menentukan "dekat" itu apa. Satu node berarti kubernetes.io/hostname.',
        ],
        inspect: ['pods'],
        check: (view) => {
            const web = view.pods.find((p) => p.name === 'web');
            const cache = view.pods.find((p) => p.name === 'cache');
            return [
                {
                    label: 'Pod web dibuat dan Running',
                    ok: web?.status === 'Running',
                    hint: 'Terapkan manifest dan baca error yang muncul.',
                },
                {
                    label: 'Memakai podAffinity ke app=cache',
                    ok: arr(at(web?.spec, 'affinity.podAffinity.requiredDuringSchedulingIgnoredDuringExecution')).some(
                        (t) => at(t, 'labelSelector.matchLabels.app') === 'cache',
                    ),
                    hint: 'Tambahkan affinity.podAffinity dengan labelSelector app: cache.',
                },
                {
                    label: 'Satu node dengan cache',
                    ok: Boolean(web?.node) && web?.node === cache?.node,
                    hint: 'topologyKey: kubernetes.io/hostname membuat "dekat" berarti node yang sama.',
                },
            ];
        },
    },
    {
        id: 'podantiaffinity',
        title: 'Pod anti-affinity: jauhi cache',
        goal: 'Pod cache berjalan di worker-1. Buat Pod web yang tidak boleh berbagi node dengan Pod berlabel app=cache.',
        docs: doc('pod-anti-affinity', 'Assigning Pods to Nodes: inter-pod anti-affinity'),
        preload: `apiVersion: v1
kind: Pod
metadata:
  name: cache
  labels:
    app: cache
spec:
  nodeSelector:
    disktype: ssd
  containers:
    - name: cache
      image: redis:7
---
apiVersion: v1
kind: Pod
metadata:
  name: filler-a
spec:
  nodeSelector:
    disktype: hdd
  containers:
    - name: app
      image: busybox:1.36
---
apiVersion: v1
kind: Pod
metadata:
  name: filler-b
spec:
  nodeSelector:
    disktype: hdd
  containers:
    - name: app
      image: busybox:1.36
`,
        starter: `apiVersion: v1
kind: Pod
metadata:
  name: web
  labels:
    app: web
spec:
  containers:
    - name: web
      image: nginx:1.27
`,
        solution: `apiVersion: v1
kind: Pod
metadata:
  name: web
  labels:
    app: web
spec:
  affinity:
    podAntiAffinity:
      requiredDuringSchedulingIgnoredDuringExecution:
        - labelSelector:
            matchLabels:
              app: cache
          topologyKey: kubernetes.io/hostname
  containers:
    - name: web
      image: nginx:1.27
`,
        hints: [
            'Node dengan Pod paling sedikit dipilih lebih dulu, dan itu node milik cache. Lihat kolom NODE.',
            'Gunakan podAntiAffinity dengan labelSelector app: cache dan topologyKey kubernetes.io/hostname.',
        ],
        inspect: ['pods'],
        check: (view) => {
            const web = view.pods.find((p) => p.name === 'web');
            const cache = view.pods.find((p) => p.name === 'cache');
            return [
                {
                    label: 'Pod web dibuat dan Running',
                    ok: web?.status === 'Running',
                    hint: 'Terapkan manifest dan baca error yang muncul.',
                },
                {
                    label: 'Memakai podAntiAffinity ke app=cache',
                    ok: arr(
                        at(web?.spec, 'affinity.podAntiAffinity.requiredDuringSchedulingIgnoredDuringExecution'),
                    ).some((t) => at(t, 'labelSelector.matchLabels.app') === 'cache'),
                    hint: 'Tambahkan affinity.podAntiAffinity dengan labelSelector app: cache.',
                },
                {
                    label: 'Tidak satu node dengan cache',
                    ok: Boolean(web?.node) && web?.node !== cache?.node,
                    hint: 'Anti-affinity menolak node yang sudah punya Pod app=cache.',
                },
            ];
        },
    },
    {
        id: 'spread',
        title: 'Topology spread antar zona',
        goal: 'Deployment web punya 4 replica. Sebarkan merata ke zona a dan b (selisih paling banyak 1) dengan topologySpreadConstraints. Worker-1 ada di zona a, worker-2 dan worker-3 di zona b.',
        docs: doc('topology-spread', 'Pod Topology Spread Constraints'),
        preload: `apiVersion: v1
kind: Pod
metadata:
  name: fill-1
spec:
  nodeSelector:
    disktype: ssd
  containers:
    - name: app
      image: busybox:1.36
---
apiVersion: v1
kind: Pod
metadata:
  name: fill-2
spec:
  nodeSelector:
    disktype: ssd
  containers:
    - name: app
      image: busybox:1.36
---
apiVersion: v1
kind: Pod
metadata:
  name: fill-3
spec:
  nodeSelector:
    disktype: ssd
  containers:
    - name: app
      image: busybox:1.36
`,
        starter: `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 4
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: web
    spec:
      tolerations:
        - key: dedicated
          operator: Equal
          value: gpu
          effect: NoSchedule
      containers:
        - name: web
          image: nginx:1.27
`,
        solution: `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 4
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: web
    spec:
      tolerations:
        - key: dedicated
          operator: Equal
          value: gpu
          effect: NoSchedule
      topologySpreadConstraints:
        - maxSkew: 1
          topologyKey: topology.kubernetes.io/zone
          whenUnsatisfiable: DoNotSchedule
          labelSelector:
            matchLabels:
              app: web
      containers:
        - name: web
          image: nginx:1.27
`,
        hints: [
            'Tanpa aturan semua replica menumpuk di zona b, karena worker-1 sudah berisi tiga Pod lain.',
            'topologySpreadConstraints butuh maxSkew, topologyKey (kunci label zona), whenUnsatisfiable, dan labelSelector yang memilih Pod web.',
        ],
        inspect: ['pods'],
        check: (view, store) => {
            const web = view.pods.filter((p) => p.owner === 'web' && p.status === 'Running');
            const zone = (z: string) =>
                web.filter((p) => NODES.find((n) => n.name === p.node)?.labels.zone === z).length;
            const spread = arr(at(find(store, 'Deployment', 'web'), 'spec.template.spec.topologySpreadConstraints'))[0];
            return [
                {
                    label: '4 replica web Running',
                    ok: web.length === 4,
                    hint: 'Perbaiki error validasi dulu, lalu terapkan.',
                },
                {
                    label: 'Memakai topologySpreadConstraints maxSkew 1',
                    ok: at(spread, 'maxSkew') === 1,
                    hint: 'Isi maxSkew: 1.',
                },
                {
                    label: 'Zona a dan b masing-masing 2 Pod',
                    ok: zone('a') === 2 && zone('b') === 2,
                    hint: 'Gunakan topologyKey topology.kubernetes.io/zone dan whenUnsatisfiable: DoNotSchedule.',
                },
            ];
        },
    },
    {
        id: 'pdb',
        title: 'PodDisruptionBudget',
        goal: 'Deployment web punya 3 replica. Buat PDB supaya paling banyak 1 Pod yang boleh mati sekaligus saat drain node (ALLOWED DISRUPTIONS = 1).',
        docs: doc('poddisruptionbudget', 'Disruptions'),
        preload: WEB,
        starter: `apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: web
spec:
  minAvailable: 2
  maxUnavailable: 1
  selector:
    matchLabels:
      app: web
`,
        solution: `apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: web
spec:
  minAvailable: 2
  selector:
    matchLabels:
      app: web
`,
        hints: [
            'Pilih salah satu: minAvailable atau maxUnavailable, tidak keduanya.',
            'Dengan 3 Pod, minAvailable: 2 sama artinya dengan maxUnavailable: 1.',
        ],
        inspect: ['pdb'],
        check: (view) => {
            const pdb = view.pdbs.find((p) => p.name === 'web');
            return [
                {
                    label: 'PDB web diterima API server',
                    ok: Boolean(pdb),
                    hint: 'Baca error di terminal: minAvailable dan maxUnavailable tidak boleh bersamaan.',
                },
                {
                    label: 'Selector memilih 3 Pod web',
                    ok: pdb?.matched === 3,
                    hint: 'selector.matchLabels harus app: web.',
                },
                {
                    label: 'ALLOWED DISRUPTIONS = 1',
                    ok: pdb?.allowed === 1,
                    hint: 'Gunakan minAvailable: 2 atau maxUnavailable: 1.',
                },
            ];
        },
    },
    {
        id: 'configmap',
        title: 'ConfigMap sebagai environment',
        goal: 'Pod web membaca LOG_LEVEL dari ConfigMap web-config. Perbaiki manifest sampai Pod berstatus Running dan ConfigMap berisi LOG_LEVEL=info.',
        docs: doc('configmap', 'ConfigMaps'),
        starter: `apiVersion: v1
kind: ConfigMap
metadata:
  name: web-config
data:
  LOGLEVEL: info
---
apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  containers:
    - name: web
      image: nginx:1.27
      env:
        - name: LOG_LEVEL
          valueFrom:
            configMapKeyRef:
              name: web-config
              key: LOG_LEVEL
`,
        solution: `apiVersion: v1
kind: ConfigMap
metadata:
  name: web-config
data:
  LOG_LEVEL: info
---
apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  containers:
    - name: web
      image: nginx:1.27
      env:
        - name: LOG_LEVEL
          valueFrom:
            configMapKeyRef:
              name: web-config
              key: LOG_LEVEL
`,
        hints: [
            'Status CreateContainerConfigError berarti kubelet tidak bisa menyusun konfigurasi container. Baca Events.',
            'Nama key di ConfigMap harus persis sama dengan key di configMapKeyRef.',
        ],
        inspect: ['pods'],
        check: (view, store) => {
            const pod = view.pods.find((p) => p.name === 'web');
            return [
                {
                    label: 'ConfigMap web-config berisi LOG_LEVEL=info',
                    ok: at(find(store, 'ConfigMap', 'web-config'), 'data.LOG_LEVEL') === 'info',
                    hint: 'Ubah key LOGLEVEL menjadi LOG_LEVEL.',
                },
                {
                    label: 'Pod web memakai configMapKeyRef',
                    ok: at(pod?.spec, 'containers.0.env.0.valueFrom.configMapKeyRef.name') === 'web-config',
                    hint: 'Pertahankan env dengan configMapKeyRef ke web-config.',
                },
                {
                    label: 'Pod web berstatus Running',
                    ok: pod?.status === 'Running',
                    hint: 'Terapkan ulang setelah memperbaiki ConfigMap.',
                },
            ];
        },
    },
    {
        id: 'pvc',
        title: 'Pod dengan PVC',
        goal: 'Pod web harus memakai volume dari PVC data (1Gi, ReadWriteOnce) di /data. Cluster ini punya StorageClass default bernama standard.',
        docs: doc('persistentvolumeclaim', 'Persistent Volumes'),
        starter: `apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: data
spec:
  storageClassName: fast
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 1Gi
---
apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  volumes:
    - name: data
      persistentVolumeClaim:
        claimName: data
  containers:
    - name: web
      image: nginx:1.27
      volumeMounts:
        - name: data
          mountPath: /data
`,
        solution: `apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: data
spec:
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 1Gi
---
apiVersion: v1
kind: Pod
metadata:
  name: web
spec:
  volumes:
    - name: data
      persistentVolumeClaim:
        claimName: data
  containers:
    - name: web
      image: nginx:1.27
      volumeMounts:
        - name: data
          mountPath: /data
`,
        hints: [
            'PVC Pending dan Pod Pending sering berasal dari satu sebab. Baca event PVC.',
            'Jika storageClassName tidak ditulis, StorageClass default dipakai. Kalau ditulis, kelas itu harus ada.',
        ],
        inspect: ['pvc', 'pods'],
        check: (view) => {
            const pvc = view.pvcs.find((p) => p.name === 'data');
            const pod = view.pods.find((p) => p.name === 'web');
            return [
                {
                    label: 'PVC data berstatus Bound',
                    ok: pvc?.status === 'Bound',
                    hint: 'Baca event ProvisioningFailed: StorageClass yang diminta tidak ada.',
                },
                {
                    label: 'PVC 1Gi ReadWriteOnce',
                    ok: pvc?.storage === '1Gi' && pvc?.modes === 'RWO',
                    hint: 'requests.storage: 1Gi dan accessModes: [ReadWriteOnce].',
                },
                { label: 'Pod web Running', ok: pod?.status === 'Running', hint: 'Pod menunggu PVC Bound.' },
                {
                    label: 'Volume dipasang di /data',
                    ok: at(pod?.spec, 'containers.0.volumeMounts.0.mountPath') === '/data',
                    hint: 'volumeMounts[0].mountPath: /data',
                },
            ];
        },
    },
];
