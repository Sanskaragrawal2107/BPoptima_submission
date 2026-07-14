"""Inspect the exact condition_fields of each extracted rule."""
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

def upload_text(text, filename="policy.txt"):
    boundary = "----TestBoundary"
    body = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\nContent-Type: text/plain\r\n\r\n" + text + f"\r\n--{boundary}--\r\n").encode("utf-8")
    req = urllib.request.Request("http://localhost:8000/api/upload", data=body, headers={"Content-Type": f"multipart/form-data; boundary={boundary}"}, method="POST")
    return json.loads(urllib.request.urlopen(req).read())

resp = upload_text(POLICY)
print("Rules with full condition_fields:")
for r in resp["rules"]:
    cfs = r.get("condition_fields") or []
    print(f"\n  {r['id']} priority={r['priority']}: {r['condition'][:70]}")
    print(f"  Outcome: {r['outcome']}")
    for c in cfs:
        print(f"    Clause: field={c['field']} op={c['op']} value={c.get('value')} value2={c.get('value2')}")
