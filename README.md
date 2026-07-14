# BPOptima — Governed Decision Workflow Prototype

> **Structure policy. Govern execution. Trace every decision.**

## Overview

This project is my submission for the BPOptima Frontend Developer Trainee assignment.

Instead of approaching the task as a visual redesign, I focused on BPOptima's core product philosophy.

From my understanding, BPOptima is not another AI assistant. It is a governed decision platform where AI helps interpret business policies, but every operational decision is constrained by explicitly approved business rules.

The central idea behind this prototype is simple:

> **Don't tell visitors that the platform is trustworthy. Let them experience why it is trustworthy.**

Rather than relying only on marketing copy, the website itself demonstrates how a policy becomes an approved ruleset, how that ruleset governs future decisions, and how every outcome remains explainable and auditable.

---

# Assignment Goals

The assignment asked for three things:

- Research AI-era web experiences appropriate for BPOptima.
- Prototype the strongest idea.
- Defend the design decisions.

This submission combines all three through a trust-first interactive workflow.

---

# Research & Design Direction

While researching modern AI products, I noticed that many websites are becoming increasingly interactive.

Instead of simply describing their products, they allow visitors to experience them immediately.

However, I also realized that BPOptima serves a very different audience.

Its users include:

- Chief Risk Officers
- CTOs
- Engineers
- Investors

These stakeholders evaluate systems differently from consumer AI users.

They care about:

- Governance
- Explainability
- Deterministic execution
- Auditability

rather than conversational AI or visually impressive interfaces.

Because of that, I intentionally avoided trends such as:

- chatbot-first homepages
- flashy generative UI
- AI personalities
- black-box interactions

Instead, I designed the experience around governed workflows.

---

# Core Design Hypothesis

The main hypothesis behind this prototype is:

> **Regulated buyers trust demonstrated governance more than marketing claims.**

Instead of saying

"our decisions are explainable"

the prototype demonstrates explainability.

Instead of saying

"our AI follows business rules"

the prototype lets visitors upload a policy, approve extracted rules, and execute governed decisions themselves.

The product experience becomes the proof.

---

# Interactive Workflow

The interactive workflow is the centerpiece of this prototype.

Rather than starting with a chatbot, the experience begins with a policy document because policies define how business decisions should be made.

The workflow is intentionally divided into clear governance stages.

```
Policy Upload
        │
        ▼
AI extracts executable rules
        │
        ▼
Human review & approval
        │
        ▼
Approved rules become active
        │
        ▼
Dynamic application generated
        │
        ▼
Governed evaluation
        │
        ▼
Decision + Audit Trace
```

Each stage exists for a specific reason.

---

## 1. Policy Upload

A visitor can either

- upload their own policy document

or

- use a sample rules file included with the prototype.

This makes the workflow begin with governance instead of conversation.

---

## 2. AI Rule Extraction

The uploaded policy is analyzed by AI.

Its responsibility is **not** to make business decisions.

Instead, it converts unstructured natural language into structured executable business rules.

At this point, every extracted rule is considered a draft.

Nothing is active yet.

---

## 3. Human Approval

This is the most important stage of the workflow.

Every extracted rule is reviewed by a human.

The reviewer can

- approve
- modify
- reject

individual rules.

Only approved rules become active.

This keeps governance under human control while still benefiting from AI-assisted policy interpretation.

---

## 4. Dynamic Application Generation

Once the rules are approved, the application interface is generated dynamically.

The form is **not hardcoded**.

Instead, it reflects the information required by the active policy.

For example, if a policy requires

- KYC verification
- Credit history
- Fraud indicators
- Cash-flow analysis
- Bureau information

those fields automatically appear.

Uploading a different policy generates a different interface.

This demonstrates that the UI itself is policy-driven.

---

## 5. Governed Evaluation

After the required information is submitted, the evaluation begins.

At this stage AI is no longer deciding what should happen.

Every application is evaluated only against the active approved ruleset.

The decision engine simply determines which approved rules match the submitted evidence.

No additional policy is invented during execution.

---

## 6. Explainable Result

The final result includes:

- Decision outcome
- Triggered business rule
- Policy version
- Natural language explanation
- Audit history
- Trace ID

This keeps every decision explainable and reconstructable.

---

# Supported Decision States

Instead of reducing every application to approve or reject, the prototype supports multiple operational outcomes.

- Approved
- Conditionally Approved
- Manual Review
- Rejected
- Fraud Review
- Incomplete

This reflects more realistic enterprise workflows.

---

# Stakeholder Thinking

Rather than trying to convince everyone in the same way, the design speaks differently to each stakeholder.

| Stakeholder | Design Goal |
|-------------|-------------|
| Chief Risk Officer | Demonstrate governance, approval gates and auditability |
| CTO | Show a structured, inspectable workflow with clear execution stages |
| Investor | Position BPOptima as infrastructure for governed decision-making rather than another LLM application |
| Engineer | Make rules, versions, traces and execution paths visible |

---

# Technical Stack

Frontend

- React
- TypeScript
- Vite

Backend

- FastAPI

AI Workflow

- LangGraph
- OpenAI

Core Features

- AI-assisted policy interpretation
- Human approval workflow
- Dynamic form generation
- Governed decision engine
- Multiple verdict states
- Explainable decisions
- Audit trail
- Trace IDs

---

# Design Trade-offs

Several trade-offs were made intentionally.

### Less marketing, more product

Instead of adding long feature descriptions, I chose to demonstrate the workflow directly.

### Human approval over full automation

AI helps interpret policies, but activation always remains under human control.

### One deep experience instead of many shallow pages

Rather than building multiple feature pages, I invested in a single interactive workflow that communicates the product's value.

---

# Rejected Alternatives

### Chatbot-first homepage

Rejected because BPOptima is about governed execution rather than open-ended conversation.

### Flashy AI interactions

Rejected because regulated buyers generally value predictability more than novelty.

### Black-box AI decisions

Rejected because enterprise decision systems require visible governance and auditability.

### Static application forms

Rejected because application requirements should be generated from the active policy rather than manually designed.

---

# Project Structure

```text
assignment/
├── backend/
│   ├── main.py
│   ├── rule_parser.py
│   ├── sample_rules.txt
│   ├── test_complex_policy.py
│   ├── inspect_rules.py
│   └── requirements.txt
│
└── frontend/
    ├── src/
    │   ├── pages/
    │   ├── hooks/
    │   ├── components/
    │   └── ...
    └── ...
```

---

# Run Locally

## Backend

```bash
cd backend
pip install -r requirements.txt
python main.py
```

Optional environment variables

```env
OPENAI_API_KEY=your_key_here
LLM_MODEL=gpt-4o-mini
FALLBACK_TO_REGEX=true
```

Backend runs on

```
http://localhost:8000
```

---

## Frontend

```bash
cd frontend
npm install
npm run dev
```

Frontend runs on

```
http://localhost:5173
```

---

# Test Scenarios

```bash
cd backend
python test_complex_policy.py
```

The included test cases cover multiple governed outcomes including:

- Approval
- Conditional Approval
- Manual Review
- Rejection
- Fraud Review
- Incomplete Applications
- Policy Exceptions

---

# Closing Note

This prototype intentionally uses AI only where it adds value—interpreting complex policy documents and explaining outcomes.

The final authority always remains with approved business rules and human governance.

The goal is not to build another AI chatbot.

The goal is to demonstrate how AI can help organizations make deterministic, explainable, and auditable decisions at scale.