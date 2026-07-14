// Shared types for the governed workflow state machine
export type WorkflowStage =
  | 'empty'
  | 'uploading'
  | 'parsing'
  | 'pending_review'
  | 'approved'
  | 'rejected'
  | 'activating'
  | 'active'
  | 'querying'
  | 'decision_ready'

export interface ParsedRule {
  id: string
  condition: string
  outcome: string
  priority: number
  section?: string | null
  rationale?: string | null
  edited?: boolean
}

export interface AuditEvent {
  id: string
  timestamp: string
  type: 'upload' | 'system' | 'review' | 'edit' | 'approve' | 'reject' | 'activate' | 'query' | 'match' | 'decision'
  event: string
  actor: string
  detail: string
}

export interface DecisionResult {
  verdict: 'Approved' | 'Declined' | 'Manual Review'
  triggeredRule: string
  ruleCondition: string
  policyVersion: string
  confidence: number
  reasoning: string
  traceId: string
}

export interface QueryFieldDef {
  key: string
  label: string
  type: 'number' | 'text' | 'boolean' | 'select' | 'file_image' | 'file_video' | 'file_document' | 'date'
  required?: boolean
  options?: string[] | null
  min_value?: number | null
  max_value?: number | null
  placeholder?: string | null
  hint?: string | null
}

export interface WorkflowState {
  stage: WorkflowStage
  uploadedFileName: string
  parsedRules: ParsedRule[]
  requiredFields: QueryFieldDef[]
  approvedBy: string
  activatedVersion: string
  auditLog: AuditEvent[]
  decision: DecisionResult | null
  error: string | null
  // Parser metadata
  parserMode: 'llm' | 'regex_fallback' | 'client_fallback' | null
  policyName: string
  extractionNotes: string | null
  sessionId: string | null
}
