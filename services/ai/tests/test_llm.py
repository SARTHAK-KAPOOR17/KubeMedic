"""Offline tests: the LLM HTTP call is mocked (no network, no key)."""
import json

import httpx
import pytest

from app import llm
from app.schemas import EvidenceBundle, EvidenceLine

BUNDLE = EvidenceBundle(
    incident_id="i1", namespace="demo", workload="payments", pod="p", failure_type="OOMKilled",
    events=[EvidenceLine(id="evt-1", text="OOMKilled")],
)
GOOD = {
    "root_cause": "limit too low", "category": "resources", "confidence": "high",
    "evidence_refs": ["evt-1", "evt-999"],
    "recommended_action": {"type": "increase_memory", "memory_limit": "256Mi"}, "explanation": "x",
}


def patch(monkeypatch, provider, payload, status=200):
    monkeypatch.setattr(llm, "PROVIDER", provider)
    real = httpx.Client
    handler = lambda req: httpx.Response(status, json=payload)  # noqa: E731
    monkeypatch.setattr(llm.httpx, "Client", lambda **kw: real(transport=httpx.MockTransport(handler), **kw))


def groq(text):
    return {"choices": [{"message": {"content": text}}]}


def gemini(text):
    return {"candidates": [{"content": {"parts": [{"text": text}]}}]}


@pytest.mark.parametrize("provider,wrap", [("groq", groq), ("gemini", gemini)])
def test_valid_output_and_bad_ref_dropped(monkeypatch, provider, wrap):
    patch(monkeypatch, provider, wrap(json.dumps(GOOD)))
    r = llm.analyze(BUNDLE)
    assert r.recommended_action.type == "increase_memory"
    assert r.evidence_refs == ["evt-1"] and r.confidence == "low"  # F8 validate_refs still applies


@pytest.mark.parametrize("payload,status", [(groq("not json"), 200), (groq(json.dumps({**GOOD, "category": "bogus"})), 200), ({}, 500)])
def test_invalid_output_discarded(monkeypatch, payload, status):
    patch(monkeypatch, "groq", payload, status)
    r = llm.analyze(BUNDLE)
    assert r.confidence == "low" and r.recommended_action.type == "none"


def test_refs_from_all_evidence_lists_accepted(monkeypatch):
    # F8: collector IDs are prefixed per list (evt-, log-, prev-); all three are valid citations
    bundle = BUNDLE.model_copy(update={
        "logs_current": [EvidenceLine(id="log-1", text="heap 240Mi")],
        "logs_previous": [EvidenceLine(id="prev-1", text="exit 137")],
    })
    patch(monkeypatch, "groq", groq(json.dumps({**GOOD, "evidence_refs": ["evt-1", "log-1", "prev-1"]})))
    r = llm.analyze(bundle)
    assert r.evidence_refs == ["evt-1", "log-1", "prev-1"] and r.confidence == "high"
