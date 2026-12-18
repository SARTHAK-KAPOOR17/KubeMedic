#!/usr/bin/env bash
# Exercises payments chaos endpoints via port-forward. Leak test runs last (OOM kill drops the forward).
set -uo pipefail
NS=demo; URL=http://localhost:3000; FAIL=0
kubectl -n $NS port-forward svc/payments 3000:3000 >/dev/null 2>&1 & PF=$!
trap 'kill $PF 2>/dev/null' EXIT
for _ in $(seq 30); do curl -sf $URL/health >/dev/null && break; sleep 1; done

check() { if [ "$2" = "$3" ]; then echo "PASS $1"; else echo "FAIL $1 (got $2, want $3)"; FAIL=1; fi; }
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
post() { curl -s -X POST -H 'content-type: application/json' -d "${2:-{\}}" $URL/chaos/$1 >/dev/null; }

check "GET /" "$(code $URL/)" 200

post latency '{"ms":2000}'
t=$(curl -s -o /dev/null -w '%{time_total}' $URL/)
check "latency ~2s (${t}s)" "$(awk -v t="$t" 'BEGIN{print (t>=1.9 && t<4)?"ok":"bad"}')" ok
post reset

post errors '{"rate":1}'
check "errors rate=1 -> 500" "$(code $URL/)" 500
post reset
check "reset -> 200" "$(code $URL/)" 200

before=$(kubectl -n $NS get pod -l app=payments -o jsonpath='{.items[0].status.containerStatuses[0].restartCount}')
post leak
for _ in $(seq 60); do
  reason=$(kubectl -n $NS get pod -l app=payments -o jsonpath='{.items[0].status.containerStatuses[0].lastState.terminated.reason}')
  after=$(kubectl -n $NS get pod -l app=payments -o jsonpath='{.items[0].status.containerStatuses[0].restartCount}')
  [ "$reason" = OOMKilled ] && [ "$after" -gt "$before" ] && break; sleep 2
done
echo "lastState.terminated.reason=$reason restartCount=$before->$after"
check "OOMKilled" "$reason" OOMKilled
exit $FAIL
