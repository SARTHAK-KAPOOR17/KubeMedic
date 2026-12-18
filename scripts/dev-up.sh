#!/usr/bin/env bash
# Local cluster: create kind, build images, load into kind, apply manifests.
set -euo pipefail
cd "$(dirname "$0")/.."

CLUSTER=kubemedic

if ! kind get clusters | grep -qx "$CLUSTER"; then
  kind create cluster --config k8s/kind-config.yaml
fi

docker build -t kubemedic/demo-app:dev  ./demo-app
docker build -t kubemedic/collector:dev ./services/collector
docker build -t kubemedic/ai:dev        ./services/ai
docker build -t kubemedic/dashboard:dev ./apps/dashboard

for img in demo-app collector ai dashboard; do
  kind load docker-image "kubemedic/$img:dev" --name "$CLUSTER"
done

kubectl apply -f k8s/00-namespaces.yaml
kubectl apply -f k8s/01-rbac.yaml
kubectl apply -f k8s/10-demo-apps.yaml
kubectl apply -f k8s/20-kubemedic.yaml

kubectl -n kubemedic rollout restart deploy
kubectl -n demo rollout status deploy --timeout=120s

cat <<EOF

✅ KubeMedic is up.
Open in two terminals:
  kubectl -n kubemedic port-forward svc/collector 4000:4000
  kubectl -n kubemedic port-forward svc/dashboard 5173:80
Then visit http://localhost:5173
EOF
