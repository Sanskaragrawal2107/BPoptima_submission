import urllib.request, json

# 1. Load sample
req = urllib.request.Request('http://localhost:8000/api/sample', method='POST')
resp = json.loads(urllib.request.urlopen(req).read())
sid = resp['session_id']
rules = resp['rules']
fields = resp.get('required_fields', [])
field_keys = [f['key'] for f in fields]
print(f"Rules: {len(rules)}, Fields: {field_keys}, Parser: {resp['parser_mode']}")
for r in rules:
    cfs = r.get('condition_fields') or []
    print(f"  {r['id']}: {r['condition']} -> {r['outcome']} [clauses: {len(cfs)}]")

# 2. Approve
body = json.dumps({'session_id': sid, 'reviewer_name': 'CRO', 'rules': rules}).encode()
req2 = urllib.request.Request('http://localhost:8000/api/approve', data=body, headers={'Content-Type': 'application/json'}, method='POST')
appr = json.loads(urllib.request.urlopen(req2).read())
print(f"Approval stage: {appr['stage']}")

# 3. Test query scenarios
scenarios = [
    ('Approve scenario (8200, 724, 0)', {'loan_amount': 8200, 'credit_score': 724, 'delinquencies': 0}),
    ('Auto-Approve scenario (3000, 690, 0)', {'loan_amount': 3000, 'credit_score': 690, 'delinquencies': 0}),
    ('Manual Review scenario (8200, 680, 0)', {'loan_amount': 8200, 'credit_score': 680, 'delinquencies': 0}),
    ('Decline scenario (delinq=2)', {'loan_amount': 8200, 'credit_score': 720, 'delinquencies': 2}),
]
for label, fv in scenarios:
    body = json.dumps({'session_id': sid, 'field_values': fv}).encode()
    req3 = urllib.request.Request('http://localhost:8000/api/query', data=body, headers={'Content-Type': 'application/json'}, method='POST')
    d = json.loads(urllib.request.urlopen(req3).read())
    dec = d['decision']
    print(f"\n{label}")
    print(f"  Verdict: {dec['verdict']} (rule: {dec['triggeredRule']})")
    print(f"  Reason: {dec['reasoning']}")
