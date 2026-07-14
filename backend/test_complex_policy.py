"""Test the Retail Credit Policy document extraction and multi-verdict evaluation."""
import urllib.request, json

POLICY = """# Retail Credit Policy Manual
## Small Business Working Capital Loans
Version: 1.0 | Effective Date: 2026-07-01

## 4. Eligible Applicants
The applicant must be a registered business, between 21 and 65 years of age.
The business has been operational for at least 12 completed months.
Applications failing baseline eligibility must be rejected.

## 7. Credit Assessment Factors
Businesses operating for less than 12 months are ordinarily ineligible and should be rejected.
Businesses with thin-file or no-hit bureau outcomes must trigger enhanced verification or manual review.
Significant cash flow volatility must trigger manual review.
Recent severe delinquency or charge-offs must trigger rejection.
KYC mismatches or identity discrepancies must trigger manual review.

## 8. Approval Policy
An application may be automatically approved only where all mandatory checks pass,
no fraud signal is active, repayment capacity is acceptable, and all required evidence is present.

## 9. Mandatory Manual Review Triggers
The requested loan amount exceeds the automated approval authority limit - manual review.
Applicant has thin-file, no-hit, or recently re-established credit history - manual review.
Sector is flagged for enhanced monitoring - manual review.
Exception or waiver to standard policy terms is requested - manual review.
Prior rejection within cooling-off period with new evidence supplied - manual review.

## 10. Rejection Conditions
Applicant fails baseline age or business vintage requirements - rejected.
Evidence of document tampering or fraud is confirmed - rejected or fraud review.
Severe credit impairment breaches policy tolerance - rejected.
Repayment capacity is clearly insufficient for the requested facility - rejected.
Business use is unlawful or prohibited - rejected.

## 11. Conditional Approval Rules
Conditional approval where additional documents, bank statement confirmation,
or account verification is pending before disbursal.

## 16. Fraud and Integrity
Suspected document tampering must block straight-through approval and open a fraud review path.
Duplicate or linked fraudulent applications must trigger fraud controls.
"""


def post(url, data):
    body = json.dumps(data).encode()
    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
    resp = urllib.request.urlopen(req)
    return json.loads(resp.read())


def upload_text(text, filename="retail_credit_policy.txt"):
    boundary = "----MultipartBoundary"
    body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="file"; filename="{filename}"\r\n'
        f"Content-Type: text/plain\r\n\r\n"
        + text
        + f"\r\n--{boundary}--\r\n"
    ).encode("utf-8")
    req = urllib.request.Request(
        "http://localhost:8000/api/upload",
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    return json.loads(urllib.request.urlopen(req).read())


# ── Step 1: Upload Policy ──
print("Uploading Retail Credit Policy...")
resp = upload_text(POLICY)
sid = resp["session_id"]
parser = resp.get("parser_mode", "?")
rules = resp["rules"]
fields = resp.get("required_fields", [])

print(f"Parser: {parser} | Rules: {len(rules)} | Fields: {[f['key'] for f in fields]}")
print("\nExtracted Rules:")
for r in rules:
    cfs = len(r.get("condition_fields") or [])
    print(f"  {r['id']} [{r['priority']}] {r['condition'][:70]!r} => {r['outcome']} [clauses:{cfs}]")

# ── Step 2: Approve ──
a = post("http://localhost:8000/api/approve", {"session_id": sid, "reviewer_name": "CRO", "rules": rules})
print(f"\nApproval: {a['stage']}")

# ── Step 3: Test Scenarios ──
SCENARIOS = [
    ("TC-001 Straight Approval", {
        "business_vintage_months": 28, "monthly_revenue": 180000, "monthly_obligations": 28000,
        "kyc_match": "Match", "credit_history": "Clean", "bureau_file": "Established",
        "document_quality": "Good", "fraud_signals": "false", "sector_risk_flag": "false",
        "cash_flow_volatile": "false", "loan_amount": 250000, "data_completeness": "Complete"
    }, "Approved"),
    ("TC-003 Manual - Thin File", {
        "business_vintage_months": 19, "monthly_revenue": 160000, "monthly_obligations": 22000,
        "kyc_match": "Match", "credit_history": "Clean", "bureau_file": "Thin File",
        "document_quality": "Good", "fraud_signals": "false", "sector_risk_flag": "false",
        "cash_flow_volatile": "false", "loan_amount": 300000, "data_completeness": "Complete"
    }, "Manual Review"),
    ("TC-005 Reject - Vintage < 12mo", {
        "business_vintage_months": 8, "monthly_revenue": 95000, "monthly_obligations": 12000,
        "kyc_match": "Match", "credit_history": "Acceptable", "bureau_file": "Established",
        "document_quality": "Good", "fraud_signals": "false", "sector_risk_flag": "false",
        "cash_flow_volatile": "false", "loan_amount": 120000, "data_completeness": "Complete"
    }, "Rejected"),
    ("TC-007 Reject - Severe Delinquency", {
        "business_vintage_months": 38, "monthly_revenue": 205000, "monthly_obligations": 25000,
        "kyc_match": "Match", "credit_history": "Recent Severe Delinquency", "bureau_file": "Established",
        "document_quality": "Good", "fraud_signals": "false", "sector_risk_flag": "false",
        "cash_flow_volatile": "false", "loan_amount": 280000, "data_completeness": "Complete"
    }, "Rejected"),
    ("TC-008 Fraud - Doc Tampering", {
        "business_vintage_months": 22, "monthly_revenue": 190000, "monthly_obligations": 20000,
        "kyc_match": "Match", "credit_history": "Clean", "bureau_file": "Established",
        "document_quality": "Suspected Tampering", "fraud_signals": "true", "sector_risk_flag": "false",
        "cash_flow_volatile": "false", "loan_amount": 300000, "data_completeness": "Complete"
    }, "Fraud Review"),
    ("TC-009 Manual - KYC Mismatch", {
        "business_vintage_months": 30, "monthly_revenue": 175000, "monthly_obligations": 26000,
        "kyc_match": "Material Mismatch", "credit_history": "Clean", "bureau_file": "Established",
        "document_quality": "Good", "fraud_signals": "false", "sector_risk_flag": "false",
        "cash_flow_volatile": "false", "loan_amount": 260000, "data_completeness": "Complete"
    }, "Manual Review"),
    ("TC-010 Manual - Volatile Cash Flow", {
        "business_vintage_months": 33, "monthly_revenue": 240000, "monthly_obligations": 31000,
        "kyc_match": "Match", "credit_history": "Acceptable", "bureau_file": "Established",
        "document_quality": "Good", "fraud_signals": "false", "sector_risk_flag": "false",
        "cash_flow_volatile": "true", "loan_amount": 400000, "data_completeness": "Complete"
    }, "Manual Review"),
    ("TC-015 Manual - Sector Risk", {
        "business_vintage_months": 31, "monthly_revenue": 330000, "monthly_obligations": 44000,
        "kyc_match": "Match", "credit_history": "Clean", "bureau_file": "Established",
        "document_quality": "Good", "fraud_signals": "false", "sector_risk_flag": "true",
        "cash_flow_volatile": "false", "loan_amount": 450000, "data_completeness": "Complete"
    }, "Manual Review"),
    ("TC-018 Manual - Prior Rejection Cooling-Off", {
        "business_vintage_months": 23, "monthly_revenue": 210000, "monthly_obligations": 29000,
        "kyc_match": "Match", "credit_history": "Fair", "bureau_file": "Established",
        "document_quality": "Good", "fraud_signals": "false", "sector_risk_flag": "false",
        "cash_flow_volatile": "false", "loan_amount": 320000, "data_completeness": "Complete",
        "prior_rejection_cooling_off": "true"
    }, "Manual Review"),
    ("TC-014 Manual - Exception Requested", {
        "business_vintage_months": 11, "monthly_revenue": 280000, "monthly_obligations": 22000,
        "kyc_match": "Match", "credit_history": "Clean", "bureau_file": "Established",
        "document_quality": "Good", "fraud_signals": "false", "sector_risk_flag": "false",
        "cash_flow_volatile": "false", "loan_amount": 300000, "data_completeness": "Complete",
        "exception_requested": "true"
    }, "Manual Review"),
]

print("\n" + "─" * 70)
print("DECISION ENGINE TESTS")
print("─" * 70)
passed = 0
for label, fv, expected in SCENARIOS:
    d = post("http://localhost:8000/api/query", {"session_id": sid, "field_values": fv})
    verdict = d["decision"]["verdict"]
    ok = verdict == expected
    if ok:
        passed += 1
    icon = "✓" if ok else f"✗ (expected {expected})"
    print(f"\n{icon}  {label}")
    print(f"   Verdict:   {verdict}")
    print(f"   Rule:      {d['decision']['triggeredRule']}")
    print(f"   Reasoning: {d['decision']['reasoning'][:100]}")

print(f"\n{'─'*70}")
print(f"RESULT: {passed}/{len(SCENARIOS)} scenarios correct")
print("─" * 70)
