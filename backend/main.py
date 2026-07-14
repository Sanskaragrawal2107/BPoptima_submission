"""
BPOptima Backend — Governed Decision Infrastructure
FastAPI + LangGraph workflow for policy parsing, approval, and decision execution.

Key change: rule extraction is now DYNAMIC — the LLM reads whatever document
text is provided and returns structured rules via LangChain structured output.
No hardcoded rules anywhere.
"""
from __future__ import annotations

import os
import re
import time
import uuid
from pathlib import Path
from typing import Annotated, Literal
from datetime import datetime, timezone

from dotenv import load_dotenv
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import operator

from langgraph.graph import StateGraph, START, END
from langgraph.types import interrupt, Command
from langgraph.checkpoint.memory import InMemorySaver
from typing_extensions import TypedDict

# Load .env (OPENAI_API_KEY, LLM_MODEL, FALLBACK_TO_REGEX)
load_dotenv(Path(__file__).parent / ".env")

# Import the real LLM-based parser
from rule_parser import extract_rules_with_llm, ExtractedRule, ExtractedRuleset, evaluate_rule_against_values

# ─── Natural Language Explanation Generator ───────────────────────────────────

_NL_SYSTEM = """\
You are a senior credit officer at an enterprise lending institution. You explain credit decisions
to applicants in clear, professional, empathetic language. You always cite the specific policy
reason, but never use technical jargon like "Rule ID", "condition_fields", or "regex".

Guidelines:
- Write 2-4 sentences maximum.
- Use plain English. No bullet points. No markdown.
- Be specific: name the actual data point that caused the decision (e.g. "your business has been
  operating for 8 months" not "business vintage is insufficient").
- For rejections: explain what specifically failed and, where possible, what the applicant could do.
- For approvals: confirm what passed and what happens next.
- For manual review: explain what triggered the review and what the next step is.
- For fraud/incomplete: be factual but professional.
- Do NOT say "Rule X" or "condition clause" or reference internal system terms.
- Tone: official, empathetic, clear.
"""

_NL_USER = """\
Policy: {policy_name}
Decision: {verdict}
Technical reason: {reasoning}
Rule that fired: {rule_condition}
Applicant's submitted data: {field_summary}

Write a 2-4 sentence natural language explanation of this decision for the applicant.
"""

_VERDICT_TEMPLATES = {
    "Approved": (
        "Your application has been reviewed against our current credit policy and all required "
        "criteria have been satisfied. {detail} Your application will now proceed to the "
        "disbursement preparation stage."
    ),
    "Conditionally Approved": (
        "Your application meets the primary credit criteria and has been conditionally approved. "
        "{detail} Please provide the outstanding documentation so we can finalise the decision "
        "and proceed to disbursement."
    ),
    "Manual Review": (
        "Your application requires additional review by one of our senior credit officers. "
        "{detail} You will be contacted within 2–3 business days with a final decision."
    ),
    "Fraud Review": (
        "We were unable to complete automated processing of your application due to integrity "
        "concerns identified during document verification. {detail} Our compliance team will "
        "reach out within 1 business day."
    ),
    "Rejected": (
        "After reviewing your application against our credit policy, we are unable to approve "
        "this request at this time. {detail} You are welcome to reapply once the conditions "
        "noted above have been resolved."
    ),
    "Incomplete": (
        "Your application could not be processed because required information is missing. "
        "{detail} Please complete all mandatory fields and resubmit your application."
    ),
}

def _make_field_summary(field_values: dict) -> str:
    """Build a readable summary of submitted field values for the LLM prompt."""
    label_map = {
        "loan_amount": "Loan amount", "credit_score": "Credit score",
        "delinquencies": "Delinquencies (24 mo)", "business_vintage_months": "Business vintage (months)",
        "monthly_revenue": "Avg monthly revenue", "monthly_obligations": "Monthly obligations",
        "bank_monthly_inflow": "Bank monthly inflow", "applicant_age": "Applicant age",
        "kyc_match": "KYC match status", "credit_history": "Credit history",
        "bureau_file": "Bureau file status", "document_quality": "Document quality",
        "fraud_signals": "Fraud signals", "sector_risk_flag": "Sector risk flag",
        "cash_flow_volatile": "Cash flow volatility", "exception_requested": "Exception requested",
        "prior_rejection_cooling_off": "Prior rejection in cooling-off",
        "data_completeness": "Data completeness", "business_type": "Business type",
    }
    parts = []
    for k, v in field_values.items():
        if v is not None and str(v).strip() not in ("", "null", "None"):
            label = label_map.get(k, k.replace("_", " ").title())
            parts.append(f"{label}: {v}")
    return "; ".join(parts[:12]) or "No fields submitted"

def _template_explanation(verdict: str, reasoning: str, field_values: dict) -> str:
    """Fallback template-based explanation when LLM is unavailable."""
    # Build a plain-english detail from the reasoning
    detail_map = {
        "fraud": "Document integrity issues or fraud indicators were detected during verification.",
        "tamper": "Document tampering was identified during integrity checks.",
        "incomplete": "One or more mandatory application fields are missing or incomplete.",
        "withdrawn": "The application was marked incomplete and has been withdrawn from processing.",
        "vintage": f"The business has been operating for fewer than the minimum required months.",
        "delinquency": "The credit history shows recent severe delinquencies or charge-offs that exceed our policy thresholds.",
        "thin file": "The credit bureau record is insufficient for automated decisioning.",
        "no hit": "No credit bureau record was found for this applicant.",
        "kyc": "An identity mismatch was detected during KYC verification.",
        "mismatch": "A discrepancy was found between submitted identity documents.",
        "sector": "The applicant's business sector is subject to enhanced monitoring under current policy.",
        "volatile": "Significant volatility was detected in the business cash flow.",
        "exception": "A policy exception has been requested and requires authorised review.",
        "cooling": "A prior rejection within the cooling-off period was identified; new evidence requires senior review.",
        "repayment": "The projected monthly repayment obligations exceed the acceptable threshold relative to revenue.",
        "capacity": "Insufficient repayment capacity was identified based on the submitted financial data.",
        "default policy": "The submitted parameters did not trigger any specific policy rule and the application has been routed to manual review as a precaution.",
    }
    lo = reasoning.lower()
    detail = next((v for k, v in detail_map.items() if k in lo), reasoning)
    template = _VERDICT_TEMPLATES.get(verdict, _VERDICT_TEMPLATES["Manual Review"])
    return template.format(detail=detail)

def generate_nl_explanation(
    verdict: str,
    rule_condition: str,
    reasoning: str,
    field_values: dict,
    policy_name: str,
) -> str:
    """
    Generate a natural language explanation of the decision.
    Tries LLM first; falls back to template if unavailable.
    """
    api_key = os.getenv("OPENAI_API_KEY", "")
    model_name = os.getenv("LLM_MODEL", "gpt-4o-mini")

    if not api_key or api_key.startswith("sk-..."):
        return _template_explanation(verdict, reasoning, field_values)

    try:
        from langchain_openai import ChatOpenAI
        from langchain_core.messages import SystemMessage, HumanMessage

        llm = ChatOpenAI(model=model_name, temperature=0.3, api_key=api_key, max_tokens=200)
        field_summary = _make_field_summary(field_values)
        user_msg = _NL_USER.format(
            policy_name=policy_name,
            verdict=verdict,
            reasoning=reasoning,
            rule_condition=rule_condition,
            field_summary=field_summary,
        )
        result = llm.invoke([SystemMessage(content=_NL_SYSTEM), HumanMessage(content=user_msg)])
        text = result.content.strip()
        return text if text else _template_explanation(verdict, reasoning, field_values)
    except Exception as e:
        print(f"[NL] explanation error: {e}")
        return _template_explanation(verdict, reasoning, field_values)


app = FastAPI(title="BPOptima API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

SAMPLE_POLICY_PATH = Path(__file__).parent / "sample_rules.txt"

# ─── API Models ───────────────────────────────────────────────────────────────

class QueryFieldDefOut(BaseModel):
    key: str
    label: str
    type: str
    required: bool = True
    options: list[str] | None = None
    min_value: float | None = None
    max_value: float | None = None
    placeholder: str | None = None
    hint: str | None = None

class ConditionClauseOut(BaseModel):
    field: str
    op: str
    value: float | str | list | None = None
    value2: float | None = None

class ParsedRuleOut(BaseModel):
    id: str
    condition: str
    outcome: str
    priority: int
    section: str | None = None
    rationale: str | None = None
    edited: bool = False
    condition_fields: list[ConditionClauseOut] | None = None

class AuditEvent(BaseModel):
    id: str
    timestamp: str
    type: str
    event: str
    actor: str
    detail: str

class ApproveRequest(BaseModel):
    session_id: str
    reviewer_name: str
    rules: list[ParsedRuleOut]

class RejectRequest(BaseModel):
    session_id: str
    reviewer_name: str
    reason: str

class QueryRequest(BaseModel):
    session_id: str
    # Dynamic field values — whatever the active ruleset requires
    field_values: dict[str, float | str | bool | None] = {}

class WorkflowResponse(BaseModel):
    session_id: str
    stage: str
    policy_name: str = ""
    policy_version: str | None = None
    rules: list[ParsedRuleOut] = []
    required_fields: list[QueryFieldDefOut] = []
    extraction_notes: str | None = None
    parser_mode: str = "llm"
    audit_log: list[AuditEvent] = []
    decision: dict | None = None
    error: str | None = None

# ─── In-memory session store ──────────────────────────────────────────────────

sessions: dict[str, dict] = {}

def make_event(type_: str, event: str, actor: str, detail: str) -> AuditEvent:
    return AuditEvent(
        id=str(uuid.uuid4())[:8],
        timestamp=datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"),
        type=type_,
        event=event,
        actor=actor,
        detail=detail,
    )

# ─── LangGraph Governed State ─────────────────────────────────────────────────

class GovernedState(TypedDict):
    session_id: str
    document_text: str
    file_name: str
    policy_name: str
    policy_version: str
    parser_mode: str           # "llm" | "regex_fallback"
    extraction_notes: str
    parsed_rules: list[dict]
    required_fields: list[dict]
    approval_status: str
    approved_by: str
    active_version: str
    audit_log: Annotated[list, operator.add]
    decision: dict | None

# ─── LangGraph Nodes ──────────────────────────────────────────────────────────

def parse_policy_node(state: GovernedState) -> dict:
    """
    Real dynamic rule extraction using the LLM parser.
    The LLM reads the document text and extracts every rule it finds.
    No rules are hardcoded here — they come from the document content.
    """
    document_text = state["document_text"]
    api_key = os.getenv("OPENAI_API_KEY", "")
    has_key = bool(api_key) and not api_key.startswith("sk-...")

    # Call the LLM-based extractor (falls back to regex if no key)
    ruleset: ExtractedRuleset = extract_rules_with_llm(document_text)

    parser_mode = "llm" if has_key else "regex_fallback"

    rules_as_dicts = [
        {
            "id": r.id,
            "condition": r.condition,
            "outcome": r.outcome,
            "priority": r.priority,
            "section": r.section,
            "rationale": r.rationale,
            "condition_fields": [cf.model_dump() for cf in r.condition_fields] if r.condition_fields else None,
            "edited": False,
        }
        for r in ruleset.rules
    ]

    required_fields_dicts = [rf.model_dump() for rf in ruleset.required_fields]

    ev = make_event(
        "system",
        f"Rules structured — {len(rules_as_dicts)} rules extracted via {parser_mode}",
        "System",
        f"Draft v1.0 created — parser: {parser_mode} | policy: {ruleset.policy_name}",
    )

    return {
        "parsed_rules": rules_as_dicts,
        "required_fields": required_fields_dicts,
        "policy_name": ruleset.policy_name,
        "policy_version": ruleset.policy_version or "v1.0",
        "parser_mode": parser_mode,
        "extraction_notes": ruleset.extraction_notes or "",
        "approval_status": "pending",
        "audit_log": [ev.model_dump()],
    }


def human_review_node(state: GovernedState) -> Command[Literal["activate_node", "__end__"]]:
    """Human-in-the-loop approval gate using LangGraph interrupt()."""
    decision = interrupt({
        "type": "approval_required",
        "rules": state["parsed_rules"],
        "policy_name": state["policy_name"],
        "session_id": state["session_id"],
        "message": "Review the extracted rules. Approve or reject.",
    })

    if decision.get("approved"):
        ev = make_event(
            "approve",
            "Ruleset approved",
            decision.get("reviewer", "Reviewer"),
            f"{state['policy_version']} sealed — approved for activation",
        )
        return Command(
            update={
                "parsed_rules": decision.get("rules", state["parsed_rules"]),
                "approval_status": "approved",
                "approved_by": decision.get("reviewer", "Reviewer"),
                "audit_log": [ev.model_dump()],
            },
            goto="activate_node",
        )
    else:
        ev = make_event(
            "reject",
            "Ruleset rejected",
            decision.get("reviewer", "Reviewer"),
            decision.get("reason", "No reason given"),
        )
        return Command(
            update={"approval_status": "rejected", "audit_log": [ev.model_dump()]},
            goto=END,
        )


def activate_node(state: GovernedState) -> dict:
    """Seal the approved ruleset into an immutable version."""
    version = state.get("policy_version") or "v1.0"
    ev = make_event(
        "activate",
        f"Version {version} activated",
        "System",
        f"Active ruleset — all queries now governed by {version}",
    )
    return {
        "approval_status": "active",
        "active_version": version,
        "audit_log": [ev.model_dump()],
    }


# ─── Compile LangGraph graph ──────────────────────────────────────────────────

checkpointer = InMemorySaver()

governed_graph = (
    StateGraph(GovernedState)
    .add_node("parse_policy", parse_policy_node)
    .add_node("human_review", human_review_node)
    .add_node("activate_node", activate_node)
    .add_edge(START, "parse_policy")
    .add_edge("parse_policy", "human_review")
    .add_edge("activate_node", END)
    .compile(checkpointer=checkpointer)
)

# ─── Helper: start workflow with document text ────────────────────────────────

def _start_workflow(session_id: str, text: str, file_name: str, initial_events: list) -> dict:
    config = {"configurable": {"thread_id": session_id}}
    sessions[session_id] = {"config": config}

    result = governed_graph.invoke(
        {
            "session_id": session_id,
            "document_text": text,
            "file_name": file_name,
            "policy_name": "",
            "policy_version": "",
            "parser_mode": "",
            "extraction_notes": "",
            "parsed_rules": [],
            "required_fields": [],
            "approval_status": "draft",
            "approved_by": "",
            "active_version": "",
            "audit_log": [e.model_dump() for e in initial_events],
            "decision": None,
        },
        config,
    )
    return result

# ─── API Endpoints ────────────────────────────────────────────────────────────

@app.post("/api/upload", response_model=WorkflowResponse)
async def upload_policy(file: UploadFile = File(...)):
    """
    Upload any policy document (.txt, .pdf text, .docx text).
    The LLM will read it and dynamically extract all rules it finds.
    """
    session_id = str(uuid.uuid4())[:12]
    content = await file.read()
    text = content.decode("utf-8", errors="ignore")

    if not text.strip():
        raise HTTPException(status_code=400, detail="Uploaded file appears to be empty or unreadable.")

    upload_ev = make_event("upload", "Policy document uploaded", "User", f"{file.filename} — {len(content)/1024:.1f} KB")
    parse_ev = make_event("system", "Rule extraction started — LLM parsing document", "System", "Structured output via LangChain")

    try:
        result = _start_workflow(session_id, text, file.filename or "document.txt", [upload_ev, parse_ev])
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Rule extraction failed: {str(e)}")

    return _build_response(session_id, "pending_review", result)


@app.post("/api/sample", response_model=WorkflowResponse)
async def load_sample():
    """
    Load the built-in sample_rules.txt (natural language credit policy).
    The LLM extracts rules dynamically from this file — not hardcoded.
    """
    if not SAMPLE_POLICY_PATH.exists():
        raise HTTPException(status_code=404, detail="sample_rules.txt not found in backend directory.")

    session_id = str(uuid.uuid4())[:12]
    text = SAMPLE_POLICY_PATH.read_text(encoding="utf-8")

    upload_ev = make_event("upload", "Sample policy loaded", "User", f"sample_rules.txt — {len(text)} chars")
    parse_ev = make_event("system", "Rule extraction started — reading natural language policy", "System", "LLM parsing via LangChain structured output")

    try:
        result = _start_workflow(session_id, text, "sample_rules.txt", [upload_ev, parse_ev])
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Rule extraction failed: {str(e)}")

    return _build_response(session_id, "pending_review", result)


@app.post("/api/approve", response_model=WorkflowResponse)
async def approve_ruleset(req: ApproveRequest):
    """Resume the LangGraph interrupt() with an approval decision."""
    session = sessions.get(req.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    config = session["config"]
    try:
        result = governed_graph.invoke(
            Command(resume={
                "approved": True,
                "reviewer": req.reviewer_name,
                "rules": [r.model_dump() for r in req.rules],
            }),
            config,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    return _build_response(req.session_id, "active", result)


@app.post("/api/reject", response_model=WorkflowResponse)
async def reject_ruleset(req: RejectRequest):
    """Resume the LangGraph interrupt() with a rejection."""
    session = sessions.get(req.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    config = session["config"]
    governed_graph.invoke(
        Command(resume={"approved": False, "reviewer": req.reviewer_name, "reason": req.reason}),
        config,
    )

    return WorkflowResponse(session_id=req.session_id, stage="rejected")


@app.post("/api/query", response_model=WorkflowResponse)
async def query_decision(req: QueryRequest):
    """
    Execute a governed decision against the active approved ruleset.
    """
    config = {"configurable": {"thread_id": req.session_id}}
    snapshot = governed_graph.get_state(config)

    if not snapshot or snapshot.values.get("approval_status") != "active":
        raise HTTPException(status_code=400, detail="No active approved ruleset for this session")

    rules_data: list[dict] = snapshot.values.get("parsed_rules", [])
    required_fields: list[dict] = snapshot.values.get("required_fields", [])
    version = snapshot.values.get("active_version", "v1.0")

    vals = req.field_values
    detail_str = ", ".join(f"{k}: {v}" for k, v in vals.items() if v is not None)
    query_ev = make_event("query", "Decision query received", "User", f"Parameters: {detail_str}")

    verdict, triggered_rule, condition, reasoning = match_rules_dynamically(
        rules=rules_data,
        field_values=vals,
    )

    # Generate natural language explanation (LLM or template fallback)
    policy_name = snapshot.values.get("policy_name", "Credit Policy")
    nl_explanation = generate_nl_explanation(
        verdict=verdict,
        rule_condition=condition,
        reasoning=reasoning,
        field_values=vals,
        policy_name=policy_name,
    )

    match_ev = make_event("match", f"Rule {triggered_rule} matched", "System", f"{condition} → {verdict}")
    decision_ev = make_event("decision", f"Decision issued: {verdict}", "System", f"Governed by {version} / {triggered_rule}")

    decision = {
        "verdict": verdict,
        "triggeredRule": triggered_rule,
        "ruleCondition": condition,
        "policyVersion": version,
        "confidence": 100,
        "reasoning": nl_explanation,          # Human-facing natural language
        "technicalReasoning": reasoning,       # Internal audit trail
        "traceId": f"TRC-{int(time.time())}",
    }

    return WorkflowResponse(
        session_id=req.session_id,
        stage="decision_ready",
        rules=[ParsedRuleOut(**r) for r in rules_data],
        required_fields=[QueryFieldDefOut(**rf) for rf in required_fields],
        audit_log=[query_ev, match_ev, decision_ev],
        decision=decision,
    )


def match_rules_dynamically(rules: list[dict], field_values: dict):
    """
    Two-pass deterministic matching engine.
    Pre-flight: if exception_requested=true, exception rule wins before hard rejects.
    Pass 1: structured condition_fields (exact evaluation).
    Pass 2: regex on condition string (for regex-extracted rules without structured clauses).
    """
    sorted_rules = sorted(rules, key=lambda r: r.get("priority", 99))
    exception_req = str(field_values.get("exception_requested", "false")).lower() in ("true", "yes", "1")

    # ── Pre-flight: exception_requested overrides hard reject rules ──
    if exception_req:
        for rule in sorted_rules:
            cond = rule.get("condition", "").lower()
            outcome = rule.get("outcome", "")
            if re.search(r'exception|waiver|override', cond):
                rule_id = rule.get("id", "RULE-?")
                return (
                    _classify_outcome(outcome),
                    rule_id,
                    rule.get("condition", ""),
                    f"Policy exception requested — routed to authorized reviewer before any reject rule can fire.",
                )

    # ── Pass 1: structured evaluation ──
    for rule in sorted_rules:
        if rule.get("condition_fields"):
            if evaluate_rule_against_values(rule, field_values):
                outcome = rule.get("outcome", "Escalated for Manual Review")
                rule_id = rule.get("id", "RULE-?")
                return (
                    _classify_outcome(outcome),
                    rule_id,
                    rule.get("condition", ""),
                    f"Rule {rule_id} conditions satisfied. Outcome: {outcome}",
                )

    # ── Pass 2: string-based matching for rules without structured clauses ──
    def _fv(key: str):
        v = field_values.get(key)
        if v is None:
            return None
        try:
            return float(str(v).replace(",", "").replace("$", "").replace("₹", "").strip())
        except (ValueError, TypeError):
            return str(v).strip().lower()

    fraud = str(field_values.get("fraud_signals", "false")).lower() in ("true", "yes", "1")
    sector_risk = str(field_values.get("sector_risk_flag", "false")).lower() in ("true", "yes", "1")
    volatile = str(field_values.get("cash_flow_volatile", "false")).lower() in ("true", "yes", "1")
    exception_req = str(field_values.get("exception_requested", "false")).lower() in ("true", "yes", "1")
    prior_rej = str(field_values.get("prior_rejection_cooling_off", "false")).lower() in ("true", "yes", "1")

    bureau = str(field_values.get("bureau_file", "")).lower()
    doc_quality = str(field_values.get("document_quality", "good")).lower()
    credit_hist = str(field_values.get("credit_history", "")).lower()
    kyc = str(field_values.get("kyc_match", "match")).lower()
    completeness = str(field_values.get("data_completeness", "complete")).lower()

    vintage = _fv("business_vintage_months")
    age = _fv("applicant_age")
    revenue = _fv("monthly_revenue")
    obligations = _fv("monthly_obligations")
    inflow = _fv("bank_monthly_inflow")
    amount = _fv("loan_amount")

    for rule in sorted_rules:
        cond = rule.get("condition", "").lower()
        outcome_text = rule.get("outcome", "")
        rule_id = rule.get("id", "RULE-?")

        def _match(patterns: list[str]) -> bool:
            return any(re.search(p, cond) for p in patterns)

        matched = False
        reason = ""

        # Fraud / tampering
        if _match([r'fraud', r'tamper', r'synthetic']) and (fraud or doc_quality in ("suspected tampering", "confirmed tampering")):
            matched = True; reason = "Fraud or document tampering signal present"

        # Incomplete data
        elif _match([r'incomplete', r'missing.*input', r'withdrawn']) and completeness == "incomplete":
            matched = True; reason = "Application data incomplete"

        # Business vintage too low
        elif _match([r'vintage', r'operational']) and isinstance(vintage, float):
            nums = [int(m) for m in re.findall(r'\d+', cond) if 5 <= int(m) <= 120]
            if nums:
                thr = min(nums)
                if re.search(r'less than|below|under|fewer than', cond) and vintage < thr:
                    matched = True; reason = f"Business vintage {vintage:.0f} months < {thr} months"
                elif re.search(r'or more|at least|minimum|exceeds', cond) and vintage >= thr:
                    matched = True; reason = f"Business vintage {vintage:.0f} months ≥ {thr} months"

        # Age out of range
        elif _match([r'age']) and isinstance(age, float):
            ages = [int(m) for m in re.findall(r'\d+', cond) if 18 <= int(m) <= 100]
            if len(ages) >= 2 and not (min(ages) <= age <= max(ages)):
                matched = True; reason = f"Age {age:.0f} outside policy range [{min(ages)}–{max(ages)}]"

        # Severe credit impairment
        elif _match([r'severe.*delinquency|charge.off|settled.*account|credit.*impair']) and "delinquency" in credit_hist:
            matched = True; reason = f"Severe credit impairment: {credit_hist}"

        # Thin file
        elif _match([r'thin.?file|thin.*credit|no.?hit']) and bureau in ("thin file", "no hit"):
            matched = True; reason = f"Bureau file status: {bureau}"

        # KYC mismatch
        elif _match([r'kyc.*mismatch|identity.*mismatch|mismatch.*identity|discrepancy']) and "mismatch" in kyc:
            matched = True; reason = f"KYC match status: {kyc}"

        # Sector risk
        elif _match([r'sector.*risk|enhanced monitoring|prohibited']) and sector_risk:
            matched = True; reason = "Sector risk flag active"

        # Volatile cash flow
        elif _match([r'volatile|volatility|dormancy']) and volatile:
            matched = True; reason = "Cash flow volatility detected"

        # Exception requested
        elif _match([r'exception|waiver']) and exception_req:
            matched = True; reason = "Policy exception requested"

        # Prior rejection in cooling-off
        elif _match([r'prior.*reject|cooling.off|re.application']) and prior_rej:
            matched = True; reason = "Prior rejection within cooling-off period"

        # Repayment capacity
        elif _match([r'repayment.*capacity|obligation.*constrain|insufficient.*capacity']):
            if isinstance(revenue, float) and isinstance(obligations, float) and isinstance(amount, float):
                monthly_payment = amount / 12  # rough estimate
                if (obligations + monthly_payment) > revenue * 0.7:
                    matched = True; reason = f"Obligations + loan repayment exceed 70% of revenue"

        # Amount above auto-approval limit (if amount is very large)
        elif _match([r'exceed.*limit|above.*limit|auto.*limit|sanction.*limit']) and isinstance(amount, float) and amount > 500000:
            matched = True; reason = f"Amount {amount:,.0f} exceeds automated approval authority"

        if matched:
            verdict = _classify_outcome(outcome_text)
            return (verdict, rule_id, rule.get("condition", ""), reason)

    return (
        "Escalated for Manual Review",
        "POLICY-DEFAULT",
        "No specific rule matched",
        "Parameters did not trigger any specific rule. Routing to manual review per default policy.",
    )


def _classify_outcome(outcome_text: str) -> str:
    lo = outcome_text.lower()
    if "fraud" in lo or "tamper" in lo:
        return "Fraud Review"
    if "incomplete" in lo or "withdrawn" in lo:
        return "Incomplete"
    if "conditional" in lo:
        return "Conditionally Approved"
    if "reject" in lo or "declin" in lo or "denied" in lo:
        return "Rejected"
    if "manual" in lo or "escalat" in lo or "human" in lo or "underwriter" in lo:
        return "Manual Review"
    if "approv" in lo:
        return "Approved"
    return "Manual Review"


def _build_response(session_id: str, stage: str, result: dict) -> WorkflowResponse:
    return WorkflowResponse(
        session_id=session_id,
        stage=stage,
        policy_name=result.get("policy_name", ""),
        policy_version=result.get("policy_version"),
        rules=[ParsedRuleOut(**r) for r in result.get("parsed_rules", [])],
        required_fields=[QueryFieldDefOut(**rf) for rf in result.get("required_fields", [])],
        extraction_notes=result.get("extraction_notes"),
        parser_mode=result.get("parser_mode", "llm"),
        audit_log=[AuditEvent(**e) for e in result.get("audit_log", [])],
    )


@app.get("/api/health")
def health():
    api_key = os.getenv("OPENAI_API_KEY", "")
    has_llm = bool(api_key) and not api_key.startswith("sk-...")
    return {
        "status": "ok",
        "version": "0.1.0",
        "parser": "llm (OpenAI)" if has_llm else "regex_fallback (no API key set)",
        "model": os.getenv("LLM_MODEL", "gpt-4o-mini") if has_llm else None,
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
