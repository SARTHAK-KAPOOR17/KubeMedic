from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field


class EvidenceLine(BaseModel):
    id: str  # e.g. "log-12", "evt-3" — the LLM must cite these
    text: str


class EvidenceBundle(BaseModel):
    incident_id: str
    namespace: str
    workload: str
    pod: str
    failure_type: str  # pre-classified by the collector (rule engine)
    container_status: dict = {}
    spec_excerpt: dict = {}  # image, resources, env names (no secret values)
    events: list[EvidenceLine] = []
    logs_current: list[EvidenceLine] = []
    logs_previous: list[EvidenceLine] = []


class ActionType(str, Enum):
    rollback = "rollback"
    restart = "restart"
    increase_memory = "increase_memory"
    set_env = "set_env"
    scale = "scale"
    none = "none"


class RecommendedAction(BaseModel):
    type: ActionType
    # flat, typed params keep it compatible with strict JSON-schema modes
    memory_limit: str | None = None  # increase_memory, e.g. "256Mi"
    env_name: str | None = None  # set_env
    env_value: str | None = None  # set_env
    replicas: int | None = None  # scale


class RCAResult(BaseModel):
    root_cause: str
    category: Literal["resources", "config", "image", "code", "dependency", "unknown"]
    confidence: Literal["high", "medium", "low"]
    evidence_refs: list[str] = Field(description="IDs of evidence lines that support the root cause")
    recommended_action: RecommendedAction
    explanation: str


class PostmortemRequest(BaseModel):
    incident: dict


class PostmortemResult(BaseModel):
    markdown: str
