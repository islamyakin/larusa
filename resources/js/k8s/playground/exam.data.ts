/* Data murni ujian (tanpa import) supaya bisa dibaca juga oleh tes E2E. */

export const EXAM_MINUTES = 20;
export const EXAM_PASS_SCORE = 70;
export const EXAM_HINT_PENALTY = 5;

export const EXAM_TITLE = 'Rilis aplikasi web';
export const EXAM_INTRO =
    'Kamu mendapat cluster simulasi yang sudah berisi Pod database (app=db). Rilis aplikasi web dalam lima langkah berurutan: Deployment, Service, HPA, PodDisruptionBudget, dan NetworkPolicy. Setiap langkah dikunci sampai pemeriksaannya lulus.';

export const EXAM_PRELOAD = `apiVersion: v1
kind: Pod
metadata:
  name: db
  labels:
    app: db
spec:
  containers:
    - name: db
      image: postgres:17
`;

export interface ExamStepData {
    id: string;
    title: string;
    task: string;
    docs: { href: string; label: string };
    starter: string;
    solution: string;
    hints: string[];
}

const D = 'https://kubernetes.io/docs';

export const EXAM_STEPS: ExamStepData[] = [
    {
        id: 'deployment',
        title: 'Deployment web',
        task: 'Buat Deployment web: 3 replica, image nginx:1.27, label app=web, CPU request 200m dan limit 500m, serta readinessProbe HTTP ke /healthz port 8080.',
        docs: { href: `${D}/concepts/workloads/controllers/deployment/`, label: 'Deployments' },
        starter: `apiVersion: apps/v1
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
        app: web
    spec:
      containers:
        - name: web
          image: nginx
`,
        solution: `apiVersion: apps/v1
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
          resources:
            requests:
              cpu: 200m
            limits:
              cpu: 500m
          readinessProbe:
            httpGet:
              path: /healthz
              port: 8080
`,
        hints: [
            'resources dan readinessProbe berada di dalam container, sejajar dengan image.',
            'Jumlah Pod diatur spec.replicas. Image tanpa tag berarti latest.',
        ],
    },
    {
        id: 'service',
        title: 'Service web',
        task: 'Buat Service web di port 80 yang menjangkau semua Pod web.',
        docs: { href: `${D}/concepts/services-networking/service/`, label: 'Service' },
        starter: `apiVersion: v1
kind: Service
metadata:
  name: web
spec:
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
        hints: ['Service memilih Pod lewat spec.selector yang cocok dengan label Pod.'],
    },
    {
        id: 'hpa',
        title: 'Autoscaling dengan HPA',
        task: 'Skalakan Deployment web otomatis: minimal 2, maksimal 10 replica, target CPU rata-rata 50%.',
        docs: {
            href: `${D}/concepts/workloads/autoscaling/horizontal-pod-autoscale/`,
            label: 'Horizontal Pod Autoscaling',
        },
        starter: `apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: web
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: web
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
            'maxReplicas wajib diisi dan tidak boleh lebih kecil dari minReplicas.',
            'Target CPU ada di metrics[0].resource.target.averageUtilization.',
        ],
    },
    {
        id: 'pdb',
        title: 'PodDisruptionBudget',
        task: 'Buat PDB web supaya saat drain node paling banyak 1 Pod yang boleh mati sekaligus (ALLOWED DISRUPTIONS = 1).',
        docs: { href: `${D}/tasks/run-application/configure-pdb/`, label: 'Specifying a Disruption Budget' },
        starter: `apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: web
spec:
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
        hints: ['Isi minAvailable atau maxUnavailable, jangan keduanya.'],
    },
    {
        id: 'netpol',
        title: 'NetworkPolicy untuk database',
        task: 'Buat NetworkPolicy db-allow-web: hanya Pod app=web yang boleh menghubungi Pod database (app=db).',
        docs: { href: `${D}/concepts/services-networking/network-policies/`, label: 'Network Policies' },
        starter: `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: db-allow-web
spec:
  podSelector: {}
`,
        solution: `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: db-allow-web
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
        hints: [
            'spec.podSelector memilih Pod yang dilindungi.',
            'Pod yang diizinkan ditulis di ingress[].from[].podSelector.',
        ],
    },
];
