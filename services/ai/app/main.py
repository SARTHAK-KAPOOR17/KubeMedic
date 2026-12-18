from fastapi import FastAPI

from . import llm
from .schemas import EvidenceBundle, PostmortemRequest, PostmortemResult, RCAResult

app = FastAPI(title="KubeMedic AI Service", version="0.1.0")


@app.get("/health")
def health():
    return {"ok": True, "provider": llm.PROVIDER}


@app.post("/analyze", response_model=RCAResult)
def analyze(bundle: EvidenceBundle):
    return llm.analyze(bundle)


@app.post("/postmortem", response_model=PostmortemResult)
def postmortem(req: PostmortemRequest):
    return PostmortemResult(markdown=llm.postmortem(req.incident))
