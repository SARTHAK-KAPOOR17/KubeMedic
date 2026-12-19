// F11: the only fixes KubeMedic can apply, and the limits on their params.
// The AI's recommendation is untrusted: it is checked against the live Deployment before any patch exists.
import { apps } from "./k8s.js";

const MEMORY_MAX_MI = 512;
const REPLICAS_MAX = 5;
const ENV_VALUE_MAX = 256;

export class ActionError extends Error {}

const parseMi = (q) => {
  const m = /^(\d+)(Mi|Gi)$/.exec(String(q ?? ""));
  return m ? Number(m[1]) * (m[2] === "Gi" ? 1024 : 1) : null;
};

const patchContainer = (name, fields) => ({ spec: { template: { spec: { containers: [{ name, ...fields }] } } } });
const revision = (obj) => Number(obj.metadata?.annotations?.["deployment.kubernetes.io/revision"]);

/**
 * Validate an action against the Deployment and return the patch to apply.
 * Returns { strategy: "strategic" | "json", body }. Throws ActionError when the action is not allowed.
 */
export function buildPatch(action, dep, replicaSets = []) {
  const p = action?.params || {};
  const c = dep.spec.template.spec.containers[0];
  switch (action?.type) {
    case "restart":
      return {
        strategy: "strategic",
        body: { spec: { template: { metadata: { annotations: { "kubectl.kubernetes.io/restartedAt": new Date().toISOString() } } } } },
      };

    case "increase_memory": {
      const mi = parseMi(p.memory_limit);
      if (mi == null) throw new ActionError("memory_limit must look like 256Mi or 1Gi");
      if (mi > MEMORY_MAX_MI) throw new ActionError(`memory_limit ${p.memory_limit} is above the ${MEMORY_MAX_MI}Mi cap`);
      const current = parseMi(c.resources?.limits?.memory);
      if (current != null && mi <= current) throw new ActionError(`memory_limit ${p.memory_limit} is not higher than the current ${current}Mi`);
      return { strategy: "strategic", body: patchContainer(c.name, { resources: { limits: { memory: `${mi}Mi` } } }) };
    }

    case "set_env": {
      // Only change a plain env var that already exists: no new vars (e.g. NODE_OPTIONS), never secret refs
      const existing = (c.env || []).find((e) => e.name === p.env_name);
      if (!existing || existing.valueFrom) throw new ActionError(`set_env may only change an existing plain env var, not "${p.env_name}"`);
      const v = p.env_value;
      if (typeof v !== "string" || v.length > ENV_VALUE_MAX || /[\r\n\0]/.test(v))
        throw new ActionError(`env_value must be a single-line string of at most ${ENV_VALUE_MAX} chars`);
      return { strategy: "strategic", body: patchContainer(c.name, { env: [{ name: p.env_name, value: v }] }) };
    }

    case "scale": {
      const n = p.replicas;
      if (!Number.isInteger(n) || n < 1 || n > REPLICAS_MAX) throw new ActionError(`replicas must be an integer from 1 to ${REPLICAS_MAX}`);
      return { strategy: "strategic", body: { spec: { replicas: n } } };
    }

    case "rollback": {
      // Same as `kubectl rollout undo`: newest older ReplicaSet owned by this Deployment
      const cur = revision(dep);
      const prev = replicaSets
        .filter((rs) => rs.metadata.ownerReferences?.some((o) => o.uid === dep.metadata.uid) && revision(rs) < cur)
        .sort((a, b) => revision(b) - revision(a))[0];
      if (!prev) throw new ActionError("rollback needs a previous revision, and there is none");
      const template = structuredClone(prev.spec.template);
      delete template.metadata?.labels?.["pod-template-hash"];
      return { strategy: "json", body: [{ op: "replace", path: "/spec/template", value: template }] };
    }

    default:
      throw new ActionError(`action "${action?.type}" is not on the allowlist`);
  }
}

/** Read the live Deployment (and ReplicaSets for rollback) and build the patch. */
export async function planAction(action, namespace, name) {
  const dep = await apps.readNamespacedDeployment({ name, namespace });
  const rs =
    action?.type === "rollback"
      ? (await apps.listNamespacedReplicaSet({
          namespace,
          labelSelector: Object.entries(dep.spec.selector.matchLabels || {}).map(([k, v]) => `${k}=${v}`).join(","),
        })).items
      : [];
  return buildPatch(action, dep, rs);
}
