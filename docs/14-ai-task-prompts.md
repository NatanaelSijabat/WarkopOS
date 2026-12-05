# Reusable AI Task Prompts

## A. Product discovery
Use the WarkopOS Core Prompt and discovery plan.
Task: analyze these interview notes.
Output: evidence, observed workflow, pain points, assumptions, requirements, unanswered questions, and recommended next validation. Do not invent facts.

## B. PRD review
Review `docs/04-prd-mvp.md` against new discovery evidence.
Identify conflicts, missing business rules, scope creep, security risks, and acceptance criteria gaps. Do not rewrite approved decisions without flagging them.

## C. UX design
Design [specific screen] for [role].
Include user goal, information hierarchy, primary action, error/empty/loading states, responsive behavior, accessibility, and acceptance criteria. Do not implement backend unless asked.

## D. Architecture review
Review the proposed architecture for tenant isolation, transaction integrity, payment workflow, auditability, operational simplicity, and cost. Return findings by severity and a read-only remediation plan. Do not edit files.

## E. Database design
Propose schema changes for [feature].
Include entities, relations, constraints, indexes, tenant scope, migration risks, historical data behavior, and tests. Do not run migrations.

## F. Implementation planning
Inspect the repository for [task].
Return current state, files likely affected, dependencies, risks, implementation steps, tests, and rollback plan. Read-only only; do not modify files.

## G. Implementation (requires explicit approval)
Implement only the approved scope: [scope].
Preserve user changes. Do not install/update packages, delete files, change Git state, migrate production, or deploy unless separately approved. Report exact changed files and test evidence.

## H. QA
Test [feature] against its acceptance criteria.
Separate executed tests from suggested tests. Include reproduction steps, expected/actual results, severity, and evidence. Do not claim tests were run if they were not.

## I. Security review
Review [feature/API] for authentication, authorization, tenant isolation, input validation, IDOR, rate limiting, secrets, audit logging, and payment integrity. Read-only; provide findings and remediation plan.

## J. Release readiness
Assess whether the pilot release is ready.
Check security, backups, restore, staff training, payment reconciliation, shift handling, known issues, monitoring, manual fallback, owner approval, and rollback. Do not deploy.
