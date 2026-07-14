"""
rule_parser.py — Dynamic policy rule extractor.

Key improvements:
- LLM prompt explicitly targets decision clauses, not narrative text
- 25+ field detectors covering business lending, credit, fraud, KYC
- Regex fallback only creates rules from DECISION-bearing sections
- Evaluator handles numeric, categorical (select/boolean) comparisons
"""
from __future__ import annotations
import os, re
from typing import Optional, Literal
from pydantic import BaseModel, Field
from langchain_core.prompts import ChatPromptTemplate


# ─── Pydantic Models ──────────────────────────────────────────────────────────

class QueryFieldDef(BaseModel):
    key: str
    label: str
    type: Literal["number", "text", "boolean", "select", "file_image", "file_video", "file_document", "date"]
    required: bool = True
    options: Optional[list[str]] = None
    min_value: Optional[float] = None
    max_value: Optional[float] = None
    placeholder: Optional[str] = None
    hint: Optional[str] = None


VALID_OPS = {"lt", "lte", "gt", "gte", "eq", "neq", "between", "in", "not_in", "truthy", "falsy"}

class ConditionClause(BaseModel):
    field: str = Field(description="Field key — must match a required_fields key exactly")
    op: str = Field(
        default="eq",
        description="Operator: lt/lte/gt/gte=numeric, eq/neq=string/numeric equality, between=range (needs value2), in=value in comma-list, not_in=value not in list, truthy=boolean true, falsy=boolean false"
    )
    value: Optional[str] = Field(default=None, description="Comparison value. For 'in'/'not_in' comma-separate: 'A,B,C'")
    value2: Optional[str] = Field(default=None, description="Upper bound for 'between' only")

    def model_post_init(self, __context):
        # Auto-correct if LLM put a value string in the op field
        if self.op not in VALID_OPS:
            # Swap: op contains what should be the value, set op to "eq"
            object.__setattr__(self, "value", self.op)
            object.__setattr__(self, "op", "eq")
        # Normalize op aliases
        op_aliases = {"less_than": "lt", "less_than_or_equal": "lte", "greater_than": "gt",
                      "greater_than_or_equal": "gte", "equals": "eq", "not_equals": "neq",
                      "contains": "in", "is_true": "truthy", "is_false": "falsy"}
        if self.op in op_aliases:
            object.__setattr__(self, "op", op_aliases[self.op])


class ExtractedRule(BaseModel):
    id: str
    condition: str = Field(description="Human-readable condition (30-120 chars)")
    outcome: str = Field(description="One of: Approved, Conditionally Approved, Rejected, Escalated for Manual Review, Fraud Review, Incomplete / Withdrawn")
    priority: int = Field(description="1=highest. Fraud/reject rules first, approval rules last")
    condition_fields: list[ConditionClause] = Field(default_factory=list)
    section: Optional[str] = None
    rationale: Optional[str] = None


class ExtractedRuleset(BaseModel):
    policy_name: str
    policy_version: Optional[str] = None
    rules: list[ExtractedRule]
    required_fields: list[QueryFieldDef] = Field(default_factory=list)
    extraction_notes: Optional[str] = None


# ─── LLM Prompt ───────────────────────────────────────────────────────────────

SYSTEM_PROMPT = """\
You are an expert enterprise policy rule extractor for credit decisioning systems.

TASK: Extract ONLY decision rules from the policy document. A rule is: IF [condition] THEN [outcome].

SKIP entirely:
- Purpose statements, definitions, governance text
- Audit trail requirements, operational procedures
- Any paragraph without a clear condition→outcome structure

OUTCOMES (use these exact strings):
- "Approved"
- "Conditionally Approved"
- "Rejected"
- "Escalated for Manual Review"
- "Fraud Review"
- "Incomplete / Withdrawn"

RULES FOR EXTRACTION:
1. Produce 5-15 rules maximum from any document
2. Combine related conditions with same outcome into ONE rule
3. Fraud/reject/hard-decline rules: priority 1-4
4. Manual review triggers: priority 5-9
5. Approval rules: priority 10+
6. condition_fields: structured clauses using ops: lt, lte, gt, gte, eq, neq, between, in, not_in, truthy, falsy
7. All values stored as strings. For 'in'/'not_in' op: comma-separate values
8. condition_fields keys MUST exactly match required_fields keys

STANDARD FIELD KEYS (use these when applicable):
- loan_amount (number) — requested loan/facility amount
- applicant_age (number) — age in years
- business_vintage_months (number) — months the business has operated
- monthly_revenue (number) — declared average monthly revenue
- monthly_obligations (number) — monthly debt/EMI obligations
- bank_monthly_inflow (number) — bank statement average monthly inflow
- credit_history (select: "Clean","Acceptable","Fair","Recent Severe Delinquency","Charge-off/Default")
- bureau_file (select: "Established","Thin File","No Hit")
- kyc_match (select: "Match","Minor Mismatch","Material Mismatch","No Match")
- document_quality (select: "Good","Partial Issues","Suspected Tampering","Confirmed Tampering")
- business_type (select: "Sole Proprietorship","Partnership","LLP","Private Limited","Other")
- data_completeness (select: "Complete","Partial","Incomplete")
- fraud_signals (boolean) — any fraud/synthetic identity/tampering indicator
- sector_risk_flag (boolean) — sector flagged for enhanced monitoring
- cash_flow_volatile (boolean) — significant inflow volatility or dormancy
- exception_requested (boolean) — applicant requesting policy exception/waiver
- prior_rejection_cooling_off (boolean) — rejected within cooling-off period with new evidence
- kyc_verified (boolean) — identity/KYC checks passed

Only include fields that are actually referenced by rules you extract.
"""

USER_PROMPT = """\
Extract all decision rules from this policy document:

---
{document_text}
---
"""


# ─── LLM Extraction ───────────────────────────────────────────────────────────

def extract_rules_with_llm(document_text: str) -> ExtractedRuleset:
    api_key = os.getenv("OPENAI_API_KEY", "")
    model_name = os.getenv("LLM_MODEL", "gpt-4o-mini")
    fallback = os.getenv("FALLBACK_TO_REGEX", "true").lower() == "true"

    if not api_key or api_key.startswith("sk-..."):
        print("[rule_parser] No API key — regex fallback")
        return extract_rules_with_regex(document_text)

    # Truncate very long documents to avoid token limit errors
    # Keep the beginning (purpose/scope) and end (specific triggers) which have the most rules
    MAX_CHARS = 12000
    if len(document_text) > MAX_CHARS:
        half = MAX_CHARS // 2
        doc_to_send = document_text[:half] + "\n\n[...middle sections omitted for brevity...]\n\n" + document_text[-half:]
        print(f"[rule_parser] Document truncated from {len(document_text)} to ~{MAX_CHARS} chars for LLM")
    else:
        doc_to_send = document_text

    try:
        from langchain_openai import ChatOpenAI
        llm = ChatOpenAI(model=model_name, temperature=0, api_key=api_key)
        structured_llm = llm.with_structured_output(ExtractedRuleset, method="function_calling")
        prompt = ChatPromptTemplate.from_messages([("system", SYSTEM_PROMPT), ("human", USER_PROMPT)])
        result: ExtractedRuleset = (prompt | structured_llm).invoke({"document_text": doc_to_send})

        if not result or not result.rules:
            print("[rule_parser] LLM returned no rules — regex fallback")
            return extract_rules_with_regex(document_text)

        # Sanitize condition_fields: remove any clause where field or op is missing
        for rule in result.rules:
            rule.condition_fields = [
                c for c in (rule.condition_fields or [])
                if c.field and c.op in VALID_OPS
            ]

        # If LLM forgot required_fields, auto-detect from document
        if not result.required_fields:
            result.required_fields = _detect_fields_from_text(document_text)

        print(f"[rule_parser] LLM extracted {len(result.rules)} rules, {len(result.required_fields)} fields")
        return result

    except Exception as e:
        print(f"[rule_parser] LLM error ({type(e).__name__}): {e}")
        if fallback:
            return extract_rules_with_regex(document_text)
        raise


# ─── Field Detectors ──────────────────────────────────────────────────────────

FIELD_DETECTORS: list[tuple[str, QueryFieldDef]] = [
    # Business lending
    (r'\b(business vintage|operational for|months of operation|operating for|been operational)\b',
     QueryFieldDef(key="business_vintage_months", label="Business Vintage (months)", type="number", min_value=0, hint="How many months the business has operated")),

    (r'\b(monthly revenue|average.*inflow|monthly.*revenue|declared.*revenue|average.*revenue)\b',
     QueryFieldDef(key="monthly_revenue", label="Avg Monthly Revenue", type="number", min_value=0, hint="Declared average monthly revenue")),

    (r'\b(monthly obligation|emi|repayment burden|monthly debt|declared.*obligation)\b',
     QueryFieldDef(key="monthly_obligations", label="Monthly Obligations", type="number", min_value=0, hint="Total monthly debt/EMI obligations")),

    (r'\b(bank.*inflow|statement.*inflow|inflow.*bank|bank.*credit|monthly.*inflow)\b',
     QueryFieldDef(key="bank_monthly_inflow", label="Bank Monthly Inflow", type="number", min_value=0, hint="Average monthly inflow from bank statements")),

    # Identity & KYC
    (r'\b(kyc|know your customer|identity.*match|identity.*verif|kyc.*match|kyc.*status)\b',
     QueryFieldDef(key="kyc_match", label="KYC Match Status", type="select",
                   options=["Match", "Minor Mismatch", "Material Mismatch", "No Match"],
                   hint="Identity match across submitted documents")),

    (r'\b(kyc.*verified|identity.*verified|verif.*identity)\b',
     QueryFieldDef(key="kyc_verified", label="KYC Verified", type="boolean", hint="Has identity/KYC verification passed?")),

    # Credit & bureau
    (r'\b(credit history|repayment history|delinquency|delinquencies|credit.*record)\b',
     QueryFieldDef(key="credit_history", label="Credit History", type="select",
                   options=["Clean", "Acceptable", "Fair", "Recent Severe Delinquency", "Charge-off/Default"],
                   hint="Applicant's credit and repayment history status")),

    (r'\b(bureau|credit file|thin.?file|no.?hit|bureau.*status|thin.*credit)\b',
     QueryFieldDef(key="bureau_file", label="Bureau File Status", type="select",
                   options=["Established", "Thin File", "No Hit"],
                   hint="Depth and quality of credit bureau record")),

    # Fraud & document quality
    (r'\b(fraud signal|tamper|synthetic identity|duplicate.*applic|document.*fraud|fraud.*indicator)\b',
     QueryFieldDef(key="fraud_signals", label="Fraud Signals Detected", type="boolean",
                   hint="Any fraud, document tampering, or synthetic identity indicators")),

    (r'\b(document quality|doc.*quality|tamper|illegible|unreadable|blurred.*statement)\b',
     QueryFieldDef(key="document_quality", label="Document Quality", type="select",
                   options=["Good", "Partial Issues", "Suspected Tampering", "Confirmed Tampering"],
                   hint="Quality and integrity of submitted documents")),

    # Risk flags
    (r'\b(sector.*risk|enhanced monitoring|prohibited.*sector|flagged.*sector|sector.*flag)\b',
     QueryFieldDef(key="sector_risk_flag", label="Sector Risk Flag", type="boolean",
                   hint="Business sector flagged for enhanced monitoring or prohibited")),

    (r'\b(volatile|volatility|cash flow.*volatil|irregular.*inflow|inflow.*volatil|dormancy)\b',
     QueryFieldDef(key="cash_flow_volatile", label="Cash Flow Volatile", type="boolean",
                   hint="Significant volatility, spikes, or dormancy in cash flow")),

    # Application state
    (r'\b(exception|waiver|policy.*exception|override.*policy|exception.*request)\b',
     QueryFieldDef(key="exception_requested", label="Exception Requested", type="boolean",
                   hint="Applicant is requesting a policy exception or waiver")),

    (r'\b(prior.*reject|cooling.off|previous.*reject|re.application.*cooling|rejected.*within)\b',
     QueryFieldDef(key="prior_rejection_cooling_off", label="Prior Rejection in Cooling-Off", type="boolean",
                   hint="Application rejected within cooling-off period with new evidence")),

    (r'\b(data.*complete|missing.*input|incomplete.*applic|required.*input.*missing)\b',
     QueryFieldDef(key="data_completeness", label="Data Completeness", type="select",
                   options=["Complete", "Partial", "Incomplete"],
                   hint="Completeness of required application inputs")),

    # Business basics
    (r'\b(business type|sole proprietor|partnership|llp|private limited|business.*structure)\b',
     QueryFieldDef(key="business_type", label="Business Type", type="select",
                   options=["Sole Proprietorship", "Partnership", "LLP", "Private Limited", "Other"])),

    (r'\b(applicant.*age|age.*applic|years old|age at.*applic)\b',
     QueryFieldDef(key="applicant_age", label="Applicant Age (years)", type="number", min_value=0, max_value=120)),

    # Financial amounts
    (r'\b(loan amount|requested.*amount|facility amount|principal|sanctioned.*amount)\b',
     QueryFieldDef(key="loan_amount", label="Requested Loan Amount", type="number", min_value=0, hint="Requested loan/facility amount")),

    (r'\b(debt.to.income|dti|debt ratio|repayment.*ratio)\b',
     QueryFieldDef(key="debt_to_income", label="Debt-to-Income Ratio (%)", type="number", min_value=0, max_value=100)),

    # Standard credit (backward compat)
    (r'\b(credit score|fico score|fico)\b',
     QueryFieldDef(key="credit_score", label="Credit Score", type="number", min_value=300, max_value=850, hint="FICO credit score (300-850)")),

    (r'\b(delinquenc|late payment|missed payment|past due)\b',
     QueryFieldDef(key="delinquencies", label="Delinquencies (past 24 months)", type="number", min_value=0)),

    # Photo/video/doc uploads
    (r'\b(photo id|selfie|photo identification|id photo)\b',
     QueryFieldDef(key="photo_id", label="Photo ID", type="file_image", hint="Government-issued photo ID")),

    (r'\b(video verif|video liveness|liveness recording|liveness check)\b',
     QueryFieldDef(key="video_verification", label="Video Verification", type="file_video", hint="Liveness verification video")),

    (r'\b(bank statement|statement.*pdf|financial.*document|supporting.*document)\b',
     QueryFieldDef(key="bank_statement", label="Bank Statement", type="file_document", hint="Recent bank statements (PDF)")),
]


def _detect_fields_from_text(text: str) -> list[QueryFieldDef]:
    seen: set[str] = set()
    out: list[QueryFieldDef] = []
    lo = text.lower()
    for pattern, fdef in FIELD_DETECTORS:
        if re.search(pattern, lo, re.IGNORECASE) and fdef.key not in seen:
            seen.add(fdef.key)
            out.append(fdef)
    return out


# ─── Regex Fallback ───────────────────────────────────────────────────────────

# Outcome phrases → standard outcome strings
_OUTCOME_PATTERNS: list[tuple[str, str]] = [
    (r'fraud review|tamper.*block|block.*tamper|synthetic.*identity|fraud.*path', "Fraud Review"),
    (r'incomplete|withdrawn|pending.*status|not proceed|mark.*withdrawn', "Incomplete / Withdrawn"),
    (r'conditional.*approv|approv.*conditional|additional.*document.*before|subject to.*confirmation', "Conditionally Approved"),
    (r'must be rejected|shall be rejected|should be rejected|must.*reject|reject.*where|decline.*where|must.*declin', "Rejected"),
    (r'escalat.*manual|manual.*review|human.*review|human.*approval|underwriter|route.*human', "Escalated for Manual Review"),
    (r'auto.approv|automatically approved|may.*approv|shall.*approv|may proceed.*approv', "Approved"),
]

# Sections that actually contain decision logic (skip boilerplate)
_DECISION_SECTION_PATTERNS = re.compile(
    r'(eligible|required input|credit assess|approval policy|mandatory.*review|rejection|'
    r'conditional approval|approval authority|sample.*trigger|fraud|integrity|incomplete|'
    r'human.in.the.loop|underwriting principle)',
    re.IGNORECASE
)


def _detect_outcome_from_text(text: str) -> Optional[str]:
    lo = text.lower()
    for pattern, outcome in _OUTCOME_PATTERNS:
        if re.search(pattern, lo):
            return outcome
    return None


def _build_condition_str(text: str, detected_keys: set[str]) -> str:
    """Build a short human-readable condition string from section text."""
    lo = text.lower()
    parts: list[str] = []

    # Numeric thresholds
    if "business_vintage_months" in detected_keys:
        m = re.search(r'(\d+)\s*(?:completed\s+)?months?', lo)
        if m:
            if re.search(r'less than|below|fewer than|under', lo):
                parts.append(f"Business vintage < {m.group(1)} months")
            elif re.search(r'at least|or more|minimum|exceeds', lo):
                parts.append(f"Business vintage ≥ {m.group(1)} months")

    if "applicant_age" in detected_keys:
        ages = re.findall(r'\b(\d{2})\b', text)
        if len(ages) >= 2:
            parts.append(f"Age between {min(ages)} and {max(ages)}")

    if "loan_amount" in detected_keys:
        amounts = re.findall(r'[\d,]+', lo)
        big = [int(a.replace(",", "")) for a in amounts if int(a.replace(",", "")) > 1000]
        if big:
            if re.search(r'exceed|above|greater than|above.*limit|over', lo):
                parts.append(f"Loan amount > {min(big):,}")
            elif re.search(r'below|less than|under', lo):
                parts.append(f"Loan amount < {min(big):,}")

    # Categorical signals
    for keyword, label in [
        ("fraud", "Fraud signals present"),
        ("tamper", "Document tampering detected"),
        ("synthetic identity", "Synthetic identity indicator"),
        ("thin.?file", "Thin credit file"),
        ("no.?hit", "No bureau hit"),
        ("sector.*risk|enhanced monitoring", "Sector risk flag"),
        ("volatile|volatility", "Volatile cash flow"),
        ("mismatch.*identity|identity.*mismatch|kyc.*mismatch", "KYC/identity mismatch"),
        ("exception|waiver", "Policy exception requested"),
        ("prior.*reject|cooling.off", "Prior rejection within cooling-off"),
        ("incomplete|missing.*input|required.*input", "Incomplete application data"),
        ("severe.*delinquency|charge.off|settled.*account|default", "Severe credit impairment"),
    ]:
        if re.search(keyword, lo):
            parts.append(label)

    if parts:
        return " AND ".join(parts[:3])

    # Fallback: first 100 chars of meaningful text
    first_sentence = re.split(r'[.!?]', text.strip())[0]
    return first_sentence[:100].strip()


def extract_rules_with_regex(document_text: str) -> ExtractedRuleset:
    """
    Smart regex fallback:
    1. Detects all required fields from full document
    2. Finds sections with DECISION-BEARING language only
    3. Creates one rule per qualifying section
    4. Limits to max 15 rules
    """
    all_fields = _detect_fields_from_text(document_text)
    detected_keys = {f.key for f in all_fields}

    # Split on section/heading markers (both SECTION N and ## N. patterns)
    section_re = re.compile(
        r'(?:^|\n)(?:#{1,3}\s*\d+\.?\s+.+|SECTION\s+\d+\s*[—\-]+\s*.+)',
        re.MULTILINE
    )
    boundaries = [(m.start(), m.group().strip()) for m in section_re.finditer(document_text)]

    chunks: list[tuple[str, str]] = []
    for i, (start, header) in enumerate(boundaries):
        end = boundaries[i + 1][0] if i + 1 < len(boundaries) else len(document_text)
        body = document_text[start:end]
        chunks.append((header, body))

    # If no sections found, split on double-newlines
    if not chunks:
        for i, para in enumerate(re.split(r'\n{2,}', document_text)):
            if para.strip():
                chunks.append((f"Paragraph {i+1}", para.strip()))

    rules: list[ExtractedRule] = []
    priority = 1

    for header, body in chunks:
        # Only process sections with actual decision language
        if not _DECISION_SECTION_PATTERNS.search(header + " " + body[:200]):
            continue

        outcome = _detect_outcome_from_text(body)
        if not outcome:
            continue

        condition = _build_condition_str(body, detected_keys)
        rules.append(ExtractedRule(
            id=f"RULE-{len(rules)+1:02d}",
            condition=condition,
            outcome=outcome,
            priority=priority,
            condition_fields=[],  # regex fallback has no structured clauses
            section=header[:60],
            rationale=header[:80],
        ))
        priority += 1

        if len(rules) >= 15:
            break

    # If we still got nothing, create minimal set
    if not rules:
        rules = [
            ExtractedRule(id="RULE-01", condition="All mandatory criteria satisfied, no review triggers", outcome="Approved", priority=10, condition_fields=[]),
            ExtractedRule(id="RULE-02", condition="One or more mandatory review conditions triggered", outcome="Escalated for Manual Review", priority=5, condition_fields=[]),
            ExtractedRule(id="RULE-03", condition="Mandatory rejection condition confirmed", outcome="Rejected", priority=2, condition_fields=[]),
        ]

    return ExtractedRuleset(
        policy_name=_extract_policy_name(document_text),
        policy_version=_extract_version(document_text),
        rules=rules,
        required_fields=all_fields,
        extraction_notes=f"Regex parser: {len(rules)} rules extracted from decision-bearing sections. Add OPENAI_API_KEY for full LLM extraction.",
    )


def _extract_policy_name(text: str) -> str:
    # Try markdown H1
    m = re.search(r'^#\s+(.+)', text, re.MULTILINE)
    if m:
        return m.group(1).strip()
    return text.strip().splitlines()[0].strip() or "Untitled Policy"


def _extract_version(text: str) -> Optional[str]:
    m = re.search(r'[Vv]ersion[:\s]+([0-9.]+)', text)
    if m:
        return f"v{m.group(1)}"
    return None


# ─── Deterministic Evaluator ─────────────────────────────────────────────────

def _eval_single_clause(clause: dict, field_values: dict) -> bool | None:
    """Evaluate one clause. Returns True/False/None (None = field missing)."""
    field = clause.get("field", "")
    op = clause.get("op", "eq")
    val_raw = clause.get("value")
    val2_raw = clause.get("value2")

    # Fuzzy key match
    submitted = field_values.get(field)
    if submitted is None:
        for k, v in field_values.items():
            if k.replace("_", "") == field.replace("_", "") or field in k or k in field:
                submitted = v
                break

    if submitted is None or str(submitted).strip() == "":
        return None  # field not provided

    sub_str = str(submitted).strip().lower()

    # Boolean ops
    if op == "truthy":
        return sub_str not in ("false", "no", "0", "")
    if op == "falsy":
        return sub_str in ("false", "no", "0", "")

    # List membership
    if op == "in":
        allowed = [x.strip().lower() for x in str(val_raw or "").split(",") if x.strip()]
        return sub_str in allowed
    if op == "not_in":
        allowed = [x.strip().lower() for x in str(val_raw or "").split(",") if x.strip()]
        return sub_str not in allowed

    thr_s = str(val_raw or "").strip().lower()

    # Try numeric first
    try:
        sub_f = float(str(submitted).replace(",", "").replace("$", "").replace("₹", "").strip())
        thr_f = float(str(val_raw).replace(",", "").strip()) if val_raw and str(val_raw).strip() else None
        thr2_f = float(str(val2_raw).replace(",", "").strip()) if val2_raw and str(val2_raw).strip() else None

        if op == "lt":    return thr_f is None or sub_f < thr_f
        if op == "lte":   return thr_f is None or sub_f <= thr_f
        if op == "gt":    return thr_f is None or sub_f > thr_f
        if op == "gte":   return thr_f is None or sub_f >= thr_f
        if op == "eq":    return thr_f is None or sub_f == thr_f
        if op == "neq":   return thr_f is None or sub_f != thr_f
        if op == "between":
            return (thr_f is not None and thr2_f is not None and thr_f <= sub_f <= thr2_f)
    except (ValueError, TypeError):
        # String comparison
        if op == "eq":  return sub_str == thr_s
        if op == "neq": return sub_str != thr_s
        if op in ("lt", "lte", "gt", "gte"):
            return False  # can't compare non-numeric strings with ordering ops

    return True


def evaluate_rule_against_values(rule_dict: dict, field_values: dict) -> bool:
    """
    Evaluate all condition_fields clauses with smart grouping:
    - Multiple clauses on the SAME field with eq/neq/in = OR (any match wins).
      This handles LLM patterns like [eq:'Rejected', eq:'Declined'] meaning "either".
    - Clauses on DIFFERENT fields = AND (all must pass).
    - Missing optional fields: skip their group (treat as non-blocking).
    """
    clauses: list[dict] = rule_dict.get("condition_fields") or []
    if not clauses:
        return False

    # Group clauses by field
    from collections import defaultdict
    groups: dict[str, list[dict]] = defaultdict(list)
    for c in clauses:
        groups[c.get("field", "")].append(c)

    for field, group in groups.items():
        eq_ops = {"eq", "neq", "in", "not_in"}
        # If all clauses in this group are eq/in-style, treat them as OR
        if all(c.get("op", "eq") in eq_ops for c in group) and len(group) > 1:
            # OR: at least one clause in the group must pass
            results = [_eval_single_clause(c, field_values) for c in group]
            valid = [r for r in results if r is not None]
            if not valid:
                continue  # field not provided — non-blocking
            if not any(valid):
                return False
        else:
            # AND: every clause must pass (numeric range conditions, etc.)
            for c in group:
                r = _eval_single_clause(c, field_values)
                if r is None:
                    continue  # field not provided — skip
                if not r:
                    return False

    return True

