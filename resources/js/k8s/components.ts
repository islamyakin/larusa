export const K8S_VERSION = '1.37';

export type Group =
    | 'control-plane'
    | 'node'
    | 'workload'
    | 'networking'
    | 'config'
    | 'scheduling'
    | 'autoscaling'
    | 'reliability'
    | 'security';
export type Simulation = 'hpa' | 'vpa' | 'deployment' | 'scheduler';

export interface K8sComponent {
    id: string;
    name: string;
    title?: string;
    note?: string;
    docs: string;
    group: Group;
    sim?: Simulation;
    summary: string;
    connects: string[];
    yaml?: string[];
    command: string;
}

export const groups: { id: Group; title: string }[] = [
    { id: 'workload', title: 'Workload' },
    { id: 'scheduling', title: 'Scheduling' },
    { id: 'autoscaling', title: 'Autoscaling' },
    { id: 'networking', title: 'Jaringan' },
    { id: 'config', title: 'Konfigurasi' },
    { id: 'control-plane', title: 'Control plane' },
    { id: 'node', title: 'Worker node' },
    { id: 'reliability', title: 'Keandalan' },
    { id: 'security', title: 'Keamanan' },
];

export const components: K8sComponent[] = [
    // Control plane
    {
        id: 'kube-apiserver',
        docs: 'https://kubernetes.io/docs/concepts/architecture/#kube-apiserver',
        name: 'kube-apiserver',
        group: 'control-plane',
        summary:
            'Komponen control plane yang mengekspos Kubernetes API, dan menjadi front end untuk control plane. Dirancang untuk diskalakan secara horizontal: Anda bisa menjalankan beberapa instance dan menyeimbangkan traffic di antaranya.',
        connects: ['etcd', 'kube-scheduler', 'kube-controller-manager', 'kubelet'],
        command: "kubectl get --raw='/readyz?verbose'",
    },
    {
        id: 'etcd',
        docs: 'https://kubernetes.io/docs/concepts/architecture/#etcd',
        name: 'etcd',
        group: 'control-plane',
        summary:
            'Key-value store yang konsisten dan highly-available, dipakai Kubernetes sebagai backing store untuk seluruh data cluster. Siapkan rencana backup untuk datanya.',
        connects: ['kube-apiserver'],
        command: 'kubectl -n kube-system get pods -l component=etcd  # cluster kubeadm',
    },
    {
        id: 'kube-scheduler',
        docs: 'https://kubernetes.io/docs/concepts/scheduling-eviction/kube-scheduler/',
        name: 'kube-scheduler',
        group: 'control-plane',
        sim: 'scheduler',
        summary:
            'Komponen control plane yang memantau Pod baru yang belum punya node, lalu memilih node untuk menjalankannya. Faktor yang dipertimbangkan antara lain kebutuhan resource, batasan hardware, software, dan kebijakan, affinity dan anti-affinity, data locality, interferensi antar workload, dan deadline. Prosesnya: filtering lalu scoring.',
        connects: ['kube-apiserver', 'pod', 'nodeselector', 'taint-toleration', 'requests-limits'],
        command: 'kubectl get pods -o wide',
    },
    {
        id: 'kube-controller-manager',
        docs: 'https://kubernetes.io/docs/concepts/architecture/#kube-controller-manager',
        name: 'kube-controller-manager',
        group: 'control-plane',
        summary:
            'Komponen control plane yang menjalankan proses controller. Secara logis tiap controller adalah proses terpisah, tetapi untuk mengurangi kompleksitas semuanya dikompilasi menjadi satu binary dan dijalankan dalam satu proses. Contohnya Node controller, Job controller, EndpointSlice controller, dan ServiceAccount controller.',
        connects: ['kube-apiserver', 'deployment', 'replicaset', 'hpa'],
        command: 'kubectl -n kube-system get pods -l component=kube-controller-manager  # cluster kubeadm',
    },
    {
        id: 'cloud-controller-manager',
        docs: 'https://kubernetes.io/docs/concepts/architecture/cloud-controller/',
        name: 'cloud-controller-manager',
        group: 'control-plane',
        summary:
            'Komponen control plane yang menghubungkan cluster dengan API cloud provider. Misalnya Service controller-nya membuat, memperbarui, dan menghapus load balancer cloud provider.',
        connects: ['kube-apiserver', 'service', 'node'],
        command: 'kubectl get service -o wide',
    },

    // Worker node
    {
        id: 'node',
        docs: 'https://kubernetes.io/docs/concepts/architecture/nodes/',
        name: 'Node',
        group: 'node',
        summary:
            'Node bisa berupa mesin virtual atau fisik, tergantung cluster. Objek Node mencatat informasi kapasitas resource, misalnya jumlah memori dan CPU, dan Node punya label serta taint.',
        connects: ['kubelet', 'kube-proxy', 'container-runtime', 'nodeselector', 'taint-toleration'],
        yaml: ['apiVersion: v1', 'kind: Node', 'metadata:', '  name: worker-1', '  labels:', '    disktype: ssd'],
        command: 'kubectl describe node worker-1',
    },
    {
        id: 'kubelet',
        docs: 'https://kubernetes.io/docs/concepts/architecture/#kubelet',
        name: 'kubelet',
        group: 'node',
        summary:
            'Agen yang berjalan di setiap node dalam cluster. Kubelet menerima sekumpulan PodSpec dari berbagai mekanisme, terutama API server, dan memastikan container yang dijelaskan di PodSpec itu berjalan dan sehat.',
        connects: ['kube-apiserver', 'container-runtime', 'pod', 'probes'],
        command: 'kubectl get nodes',
    },
    {
        id: 'kube-proxy',
        docs: 'https://kubernetes.io/docs/concepts/architecture/#kube-proxy',
        name: 'kube-proxy',
        group: 'node',
        summary:
            'Network proxy yang berjalan di setiap node, mengimplementasikan sebagian konsep Service. kube-proxy memelihara aturan jaringan (network rules) di node yang memungkinkan komunikasi jaringan ke Pod dari sesi di dalam maupun di luar cluster. Komponen ini opsional.',
        connects: ['service', 'endpointslice', 'pod'],
        command: 'kubectl -n kube-system get pods -l k8s-app=kube-proxy  # cluster kubeadm',
    },
    {
        id: 'container-runtime',
        docs: 'https://kubernetes.io/docs/setup/production-environment/container-runtimes/',
        name: 'Container runtime',
        group: 'node',
        summary:
            'Menjalankan container sungguhan, misalnya containerd atau CRI-O, atas perintah kubelet lewat Container Runtime Interface.',
        connects: ['kubelet', 'pod'],
        command: 'kubectl get nodes -o wide',
    },

    // Workload
    {
        id: 'pod',
        docs: 'https://kubernetes.io/docs/concepts/workloads/pods/',
        name: 'Pod',
        group: 'workload',
        summary:
            'Unit terkecil yang dijalankan Kubernetes: satu atau lebih container yang berbagi network dan storage. Pod bersifat sementara.',
        connects: ['kubelet', 'replicaset', 'service', 'requests-limits', 'probes'],
        yaml: [
            'apiVersion: v1',
            'kind: Pod',
            'metadata:',
            '  name: web',
            'spec:',
            '  containers:',
            '    - name: web',
            '      image: nginx:1.27',
        ],
        command: 'kubectl apply -f pod.yaml',
    },
    {
        id: 'replicaset',
        docs: 'https://kubernetes.io/docs/concepts/workloads/controllers/replicaset/',
        name: 'ReplicaSet',
        group: 'workload',
        summary:
            'Menjaga sekumpulan Pod replika yang stabil berjalan setiap saat. Dokumentasi merekomendasikan memakai Deployment daripada ReplicaSet langsung, kecuali Anda butuh orkestrasi update khusus atau tidak butuh update sama sekali.',
        connects: ['pod', 'deployment', 'kube-controller-manager'],
        yaml: [
            'apiVersion: apps/v1',
            'kind: ReplicaSet',
            'metadata:',
            '  name: web-7d4b9c',
            'spec:',
            '  replicas: 3',
            '  # selector dan template seperti Deployment',
        ],
        command: 'kubectl get rs',
    },
    {
        id: 'deployment',
        docs: 'https://kubernetes.io/docs/concepts/workloads/controllers/deployment/',
        name: 'Deployment',
        group: 'workload',
        sim: 'deployment',
        summary:
            'Menjaga jumlah Pod tetap sesuai replicas dan mengganti versi secara bertahap lewat rolling update. Membuat dan mengelola ReplicaSet.',
        connects: ['replicaset', 'pod', 'hpa', 'vpa'],
        yaml: [
            'apiVersion: apps/v1',
            'kind: Deployment',
            'metadata:',
            '  name: web',
            'spec:',
            '  replicas: 3',
            '  selector:',
            '    matchLabels:',
            '      app: web',
            '  # template: spec Pod seperti di atas',
        ],
        command: 'kubectl rollout status deployment/web',
    },
    {
        id: 'statefulset',
        docs: 'https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/',
        name: 'StatefulSet',
        group: 'workload',
        summary:
            'Seperti Deployment, tetapi StatefulSet menjaga identitas yang melekat (sticky) untuk tiap Pod, misalnya web-0 dan web-1, dan tiap Pod mendapat PersistentVolumeClaim sendiri lewat volumeClaimTemplates. Cocok untuk aplikasi yang butuh identitas jaringan stabil, storage persisten yang stabil, atau deployment dan scaling berurutan. StatefulSet membutuhkan Headless Service yang disebut di serviceName.',
        connects: ['pod', 'persistentvolumeclaim', 'service'],
        yaml: [
            'apiVersion: apps/v1',
            'kind: StatefulSet',
            'metadata:',
            '  name: db',
            'spec:',
            '  serviceName: db',
            '  replicas: 3',
            '  # volumeClaimTemplates: satu PVC per Pod',
        ],
        command: 'kubectl get statefulset',
    },
    {
        id: 'daemonset',
        docs: 'https://kubernetes.io/docs/concepts/workloads/controllers/daemonset/',
        name: 'DaemonSet',
        group: 'workload',
        summary:
            'Menjalankan satu Pod di setiap node, atau di node terpilih. Cocok untuk agen log, monitoring, dan plugin jaringan.',
        connects: ['pod', 'node', 'taint-toleration'],
        yaml: [
            'apiVersion: apps/v1',
            'kind: DaemonSet',
            'metadata:',
            '  name: log-agent',
            'spec:',
            '  # selector dan template: satu Pod per node',
        ],
        command: 'kubectl -n kube-system get daemonset',
    },
    {
        id: 'job',
        docs: 'https://kubernetes.io/docs/concepts/workloads/controllers/job/',
        name: 'Job',
        group: 'workload',
        summary:
            'Job menjalankan tugas satu kali sampai selesai, lalu berhenti. Exit code 0 berarti container sukses. Template Pod hanya boleh memakai restartPolicy Never atau OnFailure.',
        connects: ['pod', 'cronjob'],
        yaml: [
            'apiVersion: batch/v1',
            'kind: Job',
            'metadata:',
            '  name: migrate',
            'spec:',
            '  backoffLimit: 3',
            '  # template: restartPolicy Never atau OnFailure',
        ],
        command: 'kubectl get jobs',
    },
    {
        id: 'cronjob',
        docs: 'https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/',
        name: 'CronJob',
        group: 'workload',
        summary:
            'CronJob membuat Job secara berulang menurut jadwal berformat cron, untuk tugas rutin seperti backup dan pembuatan laporan.',
        connects: ['job'],
        yaml: [
            'apiVersion: batch/v1',
            'kind: CronJob',
            'metadata:',
            '  name: backup',
            'spec:',
            '  schedule: "0 3 * * 1"',
            '  # jobTemplate: Job yang dibuat tiap jadwal',
        ],
        command: 'kubectl get cronjob',
    },

    // Jaringan
    {
        id: 'service',
        docs: 'https://kubernetes.io/docs/concepts/services-networking/service/',
        name: 'Service',
        group: 'networking',
        summary:
            'Service mengekspos aplikasi yang berjalan di satu atau lebih Pod. Service mendapat alamat IP cluster (cluster IP) dan nama DNS yang tetap, untuk sekumpulan endpoint yang dipilih oleh selector-nya.',
        connects: ['pod', 'kube-proxy', 'endpointslice', 'ingress'],
        yaml: [
            'apiVersion: v1',
            'kind: Service',
            'metadata:',
            '  name: web',
            'spec:',
            '  selector:',
            '    app: web',
            '  ports:',
            '    - port: 80',
        ],
        command: 'kubectl get service web',
    },
    {
        id: 'ingress',
        docs: 'https://kubernetes.io/docs/concepts/services-networking/ingress/',
        name: 'Ingress',
        group: 'networking',
        summary:
            'Ingress mengekspos rute HTTP dan HTTPS dari luar cluster ke Service di dalam cluster, berdasarkan host dan path. Ingress hanya berfungsi jika ada ingress controller. Catatan dokumentasi: proyek Kubernetes merekomendasikan Gateway daripada Ingress, dan Ingress API sudah frozen.',
        connects: ['service'],
        yaml: [
            'apiVersion: networking.k8s.io/v1',
            'kind: Ingress',
            'metadata:',
            '  name: web',
            'spec:',
            '  rules:',
            '    - host: app.example.com',
            '  # http.paths: arahkan ke Service web',
        ],
        command: 'kubectl get ingress',
    },
    {
        id: 'endpointslice',
        docs: 'https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/',
        name: 'EndpointSlice',
        group: 'networking',
        summary:
            'Mewakili sekumpulan alamat backend (biasanya Pod) dan port untuk sebuah Service. Control plane membuatnya otomatis untuk Service yang punya selector, dan EndpointSlice menjadi sumber kebenaran bagi kube-proxy untuk merutekan traffic internal. API Endpoints yang lama sudah deprecated.',
        connects: ['service', 'kube-proxy', 'pod'],
        command: 'kubectl get endpointslices',
    },
    {
        id: 'networkpolicy',
        docs: 'https://kubernetes.io/docs/concepts/services-networking/network-policies/',
        name: 'NetworkPolicy',
        group: 'networking',
        summary:
            'NetworkPolicy mengatur alur traffic di dalam cluster, termasuk antara Pod dan dunia luar: siapa boleh terhubung ke siapa. Cluster harus memakai network plugin yang mendukung NetworkPolicy; tanpa controller yang mengimplementasikannya, NetworkPolicy tidak berpengaruh.',
        connects: ['pod', 'namespace'],
        yaml: [
            'apiVersion: networking.k8s.io/v1',
            'kind: NetworkPolicy',
            'metadata:',
            '  name: db-allow-web',
            'spec:',
            '  podSelector: { matchLabels: { app: db } }',
            '  ingress:',
            '    - from:',
            '        - podSelector: { matchLabels: { app: web } }',
        ],
        command: 'kubectl get networkpolicy',
    },

    // Config dan storage
    {
        id: 'configmap',
        docs: 'https://kubernetes.io/docs/concepts/configuration/configmap/',
        name: 'ConfigMap',
        group: 'config',
        summary:
            'Menyimpan konfigurasi non-rahasia sebagai pasangan key-value. Pod dapat memakainya sebagai environment variable, command-line argument, atau file konfigurasi di dalam volume.',
        connects: ['pod'],
        yaml: ['apiVersion: v1', 'kind: ConfigMap', 'metadata:', '  name: web-config', 'data:', '  LOG_LEVEL: info'],
        command: 'kubectl get configmap web-config -o yaml',
    },
    {
        id: 'secret',
        docs: 'https://kubernetes.io/docs/concepts/configuration/secret/',
        name: 'Secret',
        group: 'config',
        summary:
            'Secret berisi data sensitif dalam jumlah kecil, seperti password, token, atau key. Secara default Secret disimpan tanpa enkripsi di data store API server (etcd). Aktifkan encryption at rest dan aturan RBAC dengan akses minimal.',
        connects: ['pod', 'role', 'etcd'],
        yaml: [
            'apiVersion: v1',
            'kind: Secret',
            'metadata:',
            '  name: db-pass',
            'type: Opaque',
            'stringData:',
            '  password: ganti-saya',
        ],
        command: 'kubectl get secret db-pass -o yaml',
    },
    {
        id: 'namespace',
        docs: 'https://kubernetes.io/docs/concepts/overview/working-with-objects/namespaces/',
        name: 'Namespace',
        group: 'config',
        summary:
            'Namespace membagi resource cluster di antara banyak pengguna, misalnya lewat resource quota. Nama resource harus unik di dalam satu namespace, dan pembatasan namespace tidak berlaku untuk objek cluster-wide seperti StorageClass, Node, dan PersistentVolume.',
        connects: ['resourcequota', 'role', 'networkpolicy'],
        yaml: ['apiVersion: v1', 'kind: Namespace', 'metadata:', '  name: staging'],
        command: 'kubectl get namespaces',
    },
    {
        id: 'persistentvolume',
        docs: 'https://kubernetes.io/docs/concepts/storage/persistent-volumes/',
        name: 'PersistentVolume',
        group: 'config',
        summary:
            'Potongan storage di cluster, dibuat admin atau otomatis lewat StorageClass. Hidupnya terpisah dari Pod.',
        connects: ['persistentvolumeclaim', 'storageclass'],
        command: 'kubectl get pv',
    },
    {
        id: 'persistentvolumeclaim',
        docs: 'https://kubernetes.io/docs/concepts/storage/persistent-volumes/',
        name: 'PersistentVolumeClaim',
        group: 'config',
        summary:
            'Permintaan storage oleh pengguna. Klaim dapat meminta ukuran dan access mode tertentu. Control plane mencari PersistentVolume yang cocok, lalu mengikat keduanya.',
        connects: ['pod', 'persistentvolume', 'storageclass', 'statefulset'],
        yaml: [
            'apiVersion: v1',
            'kind: PersistentVolumeClaim',
            'metadata:',
            '  name: data',
            'spec:',
            '  accessModes: [ReadWriteOnce]',
            '  resources:',
            '    requests: { storage: 1Gi }',
        ],
        command: 'kubectl get pvc',
    },
    {
        id: 'storageclass',
        docs: 'https://kubernetes.io/docs/concepts/storage/storage-classes/',
        name: 'StorageClass',
        group: 'config',
        summary:
            'Cara bagi administrator untuk mendeskripsikan kelas storage yang ditawarkan. Tiap StorageClass punya provisioner yang menentukan plugin volume untuk membuat PV. Jika tidak ada PV statis yang cocok, PV dapat dibuat otomatis untuk PVC yang meminta kelas itu.',
        connects: ['persistentvolumeclaim', 'persistentvolume'],
        command: 'kubectl get storageclass',
    },

    // Scheduling dan resource
    {
        id: 'nodeselector',
        docs: 'https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/#nodeselector',
        name: 'nodeSelector',
        group: 'scheduling',
        sim: 'scheduler',
        summary: 'Cara paling sederhana memilih node: Pod hanya berjalan di node yang punya semua label yang disebut.',
        connects: ['node', 'node-affinity', 'kube-scheduler'],
        yaml: [
            'spec:',
            '  nodeSelector:',
            '    disktype: ssd',
            '  containers:',
            '    - name: web',
            '      image: nginx:1.27',
        ],
        command: 'kubectl label node worker-1 disktype=ssd',
    },
    {
        id: 'node-affinity',
        docs: 'https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/#node-affinity',
        name: 'Node affinity',
        group: 'scheduling',
        sim: 'scheduler',
        summary:
            'Berfungsi seperti nodeSelector tetapi dengan sintaks yang lebih ekspresif. Operator yang tersedia: In, NotIn, Exists, DoesNotExist, Gt, dan Lt. Aturannya bisa wajib (required) atau sekadar diutamakan (preferred).',
        connects: ['nodeselector', 'node', 'kube-scheduler'],
        yaml: [
            'affinity:',
            '  nodeAffinity:',
            '    requiredDuringSchedulingIgnoredDuringExecution:',
            '      nodeSelectorTerms:',
            '        - matchExpressions:',
            '            - key: disktype',
            '              operator: In',
            '              values: [ssd]',
        ],
        command: 'kubectl get nodes --show-labels',
    },
    {
        id: 'pod-affinity',
        docs: 'https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/#inter-pod-affinity-and-anti-affinity',
        name: 'Pod affinity',
        group: 'scheduling',
        sim: 'scheduler',
        summary:
            'Membatasi node tempat Pod boleh dijadwalkan berdasarkan label Pod yang sudah berjalan di node itu. podAffinity menempatkan Pod berdekatan dengan Pod lain sesuai topologyKey, misalnya di node atau zona yang sama.',
        connects: ['pod-anti-affinity', 'topology-spread', 'kube-scheduler'],
        yaml: [
            'affinity:',
            '  podAffinity:',
            '    requiredDuringSchedulingIgnoredDuringExecution:',
            '      - labelSelector:',
            '          matchLabels: { app: cache }',
            '        topologyKey: kubernetes.io/hostname',
        ],
        command: 'kubectl get pods -o wide',
    },
    {
        id: 'pod-anti-affinity',
        docs: 'https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/#inter-pod-affinity-and-anti-affinity',
        name: 'Pod anti-affinity',
        group: 'scheduling',
        sim: 'scheduler',
        summary:
            'podAntiAffinity menjauhkan Pod dari Pod lain, misalnya agar beberapa replica tidak ditempatkan di node yang sama (topologyKey kubernetes.io/hostname). Dokumentasi memperingatkan anti-affinity dapat memperlambat scheduling di cluster besar.',
        connects: ['pod-affinity', 'topology-spread', 'kube-scheduler'],
        yaml: [
            'affinity:',
            '  podAntiAffinity:',
            '    requiredDuringSchedulingIgnoredDuringExecution:',
            '      - labelSelector:',
            '          matchLabels: { app: web }',
            '        topologyKey: kubernetes.io/hostname',
        ],
        command: 'kubectl get pods -l app=web -o wide',
    },
    {
        id: 'taint-toleration',
        docs: 'https://kubernetes.io/docs/concepts/scheduling-eviction/taint-and-toleration/',
        name: 'Taint dan toleration',
        group: 'scheduling',
        sim: 'scheduler',
        summary:
            'Taint pada node menolak Pod; toleration pada Pod mengizinkannya masuk. Efeknya NoSchedule, PreferNoSchedule, atau NoExecute (mengusir Pod yang sudah berjalan).',
        connects: ['node', 'daemonset', 'kube-scheduler'],
        yaml: ['tolerations:', '  - key: dedicated', '    operator: Equal', '    value: gpu', '    effect: NoSchedule'],
        command: 'kubectl taint nodes worker-3 dedicated=gpu:NoSchedule',
    },
    {
        id: 'topology-spread',
        docs: 'https://kubernetes.io/docs/concepts/scheduling-eviction/topology-spread-constraints/',
        name: 'Topology spread',
        group: 'scheduling',
        sim: 'scheduler',
        summary:
            'Mengatur bagaimana Pod disebar di antara domain topologi seperti zona dan node, dengan batas selisih maksimum (maxSkew). Dokumentasi menyebut ini membantu high availability dan pemakaian resource yang efisien.',
        connects: ['pod-anti-affinity', 'node', 'kube-scheduler'],
        yaml: [
            'topologySpreadConstraints:',
            '  - maxSkew: 1',
            '    topologyKey: topology.kubernetes.io/zone',
            '    whenUnsatisfiable: DoNotSchedule',
            '    labelSelector:',
            '      matchLabels: { app: web }',
        ],
        command: 'kubectl get pods -o wide',
    },
    {
        id: 'requests-limits',
        docs: 'https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/',
        name: 'Request dan limit',
        group: 'scheduling',
        summary:
            'kube-scheduler memakai request untuk memilih node. Limit ditegakkan oleh kernel: limit CPU ditegakkan dengan CPU throttling, sedangkan container yang memakai memori melebihi limit dapat dihentikan kernel (OOM kill).',
        connects: ['pod', 'kube-scheduler', 'hpa', 'vpa', 'resourcequota'],
        yaml: ['resources:', '  requests: { cpu: 200m, memory: 128Mi }', '  limits: { cpu: 500m, memory: 256Mi }'],
        command: 'kubectl top pod',
    },
    {
        id: 'resourcequota',
        docs: 'https://kubernetes.io/docs/concepts/policy/resource-quotas/',
        name: 'ResourceQuota',
        group: 'scheduling',
        summary: 'Membatasi total resource dan jumlah objek yang boleh dipakai satu namespace.',
        connects: ['namespace', 'requests-limits'],
        yaml: [
            'apiVersion: v1',
            'kind: ResourceQuota',
            'metadata:',
            '  name: staging-quota',
            'spec:',
            '  hard:',
            '    pods: "10"',
            '    requests.cpu: "4"',
        ],
        command: 'kubectl describe quota',
    },

    // Autoscaling
    {
        id: 'hpa',
        docs: 'https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/',
        name: 'HPA',
        title: 'Horizontal Pod Autoscaler',
        note: 'Bawaan Kubernetes, autoscaling/v2',
        group: 'autoscaling',
        sim: 'hpa',
        summary:
            'Menambah atau mengurangi jumlah replica sebuah workload, misalnya Deployment, berdasarkan metrik seperti rata-rata pemakaian CPU. Penskalaan horizontal: lebih banyak Pod, bukan Pod yang lebih besar. Metrik resource (CPU dan memori) umumnya disediakan API metrics.k8s.io oleh add-on Metrics Server, yang diluncurkan terpisah.',
        connects: ['deployment', 'pod', 'kube-controller-manager', 'vpa'],
        yaml: [
            'apiVersion: autoscaling/v2',
            'kind: HorizontalPodAutoscaler',
            'metadata:',
            '  name: web',
            'spec:',
            '  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: web }',
            '  minReplicas: 2',
            '  maxReplicas: 10',
            '  # metrics: CPU rata-rata 50% dari request',
        ],
        command: 'kubectl get hpa',
    },
    {
        id: 'vpa',
        docs: 'https://kubernetes.io/docs/concepts/workloads/autoscaling/vertical-pod-autoscale/',
        name: 'VPA',
        title: 'Vertical Pod Autoscaler',
        note: 'CRD, dipasang terpisah, autoscaling.k8s.io/v1',
        group: 'autoscaling',
        sim: 'vpa',
        summary:
            'Menyesuaikan resource request dan limit CPU serta memori Pod menurut pemakaian nyata. Penskalaan vertikal: Pod yang lebih besar atau lebih kecil, bukan lebih banyak Pod. VPA didefinisikan sebagai CRD dan harus dipasang terpisah; HPA adalah bagian dari API inti. Butuh sumber metrik seperti Metrics Server.',
        connects: ['pod', 'deployment', 'hpa', 'requests-limits'],
        yaml: [
            'apiVersion: autoscaling.k8s.io/v1',
            'kind: VerticalPodAutoscaler',
            'metadata:',
            '  name: web',
            'spec:',
            '  targetRef: { apiVersion: apps/v1, kind: Deployment, name: web }',
            '  updatePolicy:',
            '    updateMode: "Recreate"',
        ],
        command: 'kubectl describe vpa web',
    },

    // Keandalan
    {
        id: 'probes',
        docs: 'https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/',
        name: 'Probe',
        title: 'Liveness, readiness, dan startup probe',
        group: 'reliability',
        summary:
            'Liveness me-restart container yang macet. Readiness menahan traffic sampai Pod siap. Startup memberi waktu untuk aplikasi yang lambat menyala.',
        connects: ['pod', 'kubelet', 'service'],
        yaml: [
            'readinessProbe:',
            '  httpGet: { path: /healthz, port: 8080 }',
            '  periodSeconds: 5',
            'livenessProbe:',
            '  httpGet: { path: /healthz, port: 8080 }',
        ],
        command: 'kubectl describe pod web',
    },
    {
        id: 'poddisruptionbudget',
        docs: 'https://kubernetes.io/docs/tasks/run-application/configure-pdb/',
        name: 'PodDisruptionBudget',
        group: 'reliability',
        summary:
            'PDB membatasi jumlah Pod aplikasi replicated yang mati bersamaan karena gangguan sukarela (voluntary), seperti drain node untuk perbaikan atau upgrade. PDB tidak mencegah gangguan tak sukarela, walau tetap dihitung terhadap budget, dan menghapus Deployment atau Pod langsung melewati PDB.',
        connects: ['pod', 'deployment', 'node'],
        yaml: [
            'apiVersion: policy/v1',
            'kind: PodDisruptionBudget',
            'metadata:',
            '  name: web',
            'spec:',
            '  minAvailable: 2',
            '  selector: { matchLabels: { app: web } }',
        ],
        command: 'kubectl get poddisruptionbudgets',
    },

    // Keamanan
    {
        id: 'serviceaccount',
        docs: 'https://kubernetes.io/docs/concepts/security/service-accounts/',
        name: 'ServiceAccount',
        group: 'security',
        summary:
            'Identitas yang dipakai proses di dalam Pod saat berbicara dengan API server. Izin diberikan lewat mekanisme otorisasi seperti RBAC: buat Role, lalu ikat ke ServiceAccount, misalnya dengan RoleBinding. ServiceAccount default tidak punya izin selain izin API discovery.',
        connects: ['pod', 'rolebinding', 'kube-apiserver'],
        yaml: ['apiVersion: v1', 'kind: ServiceAccount', 'metadata:', '  name: web'],
        command: 'kubectl get serviceaccount',
    },
    {
        id: 'role',
        docs: 'https://kubernetes.io/docs/reference/access-authn-authz/rbac/',
        name: 'Role',
        group: 'security',
        summary:
            'Role berisi aturan (rules) yang mewakili sekumpulan izin. Role selalu menetapkan izin di dalam satu namespace tertentu.',
        connects: ['rolebinding', 'namespace', 'clusterrole'],
        yaml: [
            'apiVersion: rbac.authorization.k8s.io/v1',
            'kind: Role',
            'metadata:',
            '  namespace: default',
            '  name: pod-reader',
            'rules:',
            '  - apiGroups: [""]',
            '    resources: [pods]',
            '    verbs: [get, list]',
        ],
        command: 'kubectl auth can-i list pods',
    },
    {
        id: 'rolebinding',
        docs: 'https://kubernetes.io/docs/reference/access-authn-authz/rbac/',
        name: 'RoleBinding',
        group: 'security',
        summary:
            'RoleBinding memberikan izin yang didefinisikan sebuah Role atau ClusterRole kepada subjek (user, group, atau ServiceAccount) di dalam namespace RoleBinding itu.',
        connects: ['role', 'serviceaccount', 'clusterrole'],
        yaml: [
            'apiVersion: rbac.authorization.k8s.io/v1',
            'kind: RoleBinding',
            'metadata:',
            '  name: read-pods',
            '  namespace: default',
            'subjects:',
            '  - kind: ServiceAccount',
            '    name: web',
            '    namespace: default',
            'roleRef:',
            '  kind: Role',
            '  name: pod-reader',
            '  apiGroup: rbac.authorization.k8s.io',
        ],
        command: 'kubectl get rolebinding',
    },
    {
        id: 'clusterrole',
        docs: 'https://kubernetes.io/docs/reference/access-authn-authz/rbac/',
        name: 'ClusterRole',
        group: 'security',
        summary:
            'Seperti Role, tetapi berlaku di seluruh cluster dan untuk resource tanpa namespace seperti Node. ClusterRoleBinding mengikatnya ke subjek di seluruh cluster.',
        connects: ['role', 'rolebinding', 'node'],
        command: 'kubectl get clusterrole',
    },
];

export const byId = (id: string): K8sComponent | undefined => components.find((c) => c.id === id);

export const iconSrc = (id: string) => `/k8s-icons/${id}.svg`;
