# Loop 1 Item 9 audit review

Authority: boss document §5, “Who changed what, old value, new value, time”, together with §2's backend role matrix and the Loop 1 privacy constraints.

All runtime `g.audit(...)` calls and the governance repository's local `audit(...)` call were reviewed. Changes consistently use `previous_value` and `new_value`; absent stored values are represented by null. Existing action-specific metadata remains compatible. No historical audit rows are rewritten.

| Call site/action | Before/after handling |
|---|---|
| adminControls: challenge.admin_close | Previous and new closure fields, including status/reason/time; existing reason retained. |
| adminControls: export.admin | Export event: filters, truncation and row count retained; no business state change to invent. |
| applicationStatus: application.status | Previous/new values for all fields set by the guarded transition; original from/to retained. |
| companyStage: company_stage.update | Previous/new values of the explicitly changed stage settings. |
| consent: privacy.request | Creation event; existing metadata retained. |
| consent: privacy.deny | Previous/new request status and pending flag. |
| consent: privacy.withdraw | Previous/new request status, pending flag and actual grant-active state; no released field values copied. |
| consent: privacy.access | Read/access event; existing metadata retained. Operational access telemetry is not a change to the released student data. |
| consent: privacy.awaiting_student / consented / declined / approved | Shared transition records previous/new status and pending flag. |
| crossQuestions: cross_questions.assign | New round creation; existing round/count/deadline metadata retained. Its application-status change has its own guarded old/new audit. |
| crossQuestions: cross_questions.answer | Previous/new answer revision and submission/update timestamps; answer content remains in the scoped question record. |
| governance: admin.create | Creation: existing new-user whitelist retained, never password/hash. |
| governance: admin.deactivate / admin.role | Previous/new values of only the changed account-status or role field. |
| governance: company.registration.update | Previous/new registration patch values and existing major-change flag; no password or private candidate/evaluation notes. |
| governance: challenge.resume | Previous/new challenge status and compensated deadlines. |
| governance: student.status | Previous/new account status; existing status/reason metadata retained. |
| osfEvaluation: application.assign_evaluator | Existing previous/new evaluator references retained. |
| osfEvaluation: osf_evaluation.save | Previous/new weighted total and outcome, plus revision reference; original total/outcome metadata retained. Notes and rationales stay in scoped score history. |
| osfRubric: osf_rubric.configure | Existing previous/new criteria and rubric revision retained. |
| shortlist: shortlist.decide | Previous/new status counts for affected applications, with existing decision ID lists. Each affected application independently records its full guarded old/new transition. |
| mongo/governance: company.approval | Previous/new approval status and reason; previous_status/new_status retained. |
| mongo/workflow: application.accept | New-application creation metadata retained; legacy existing-application acceptance adds old/new status and also uses the guarded transition audit. |

`INTERPRETATION:` §5's audit values do not override §2's assigned-submission access rule or the explicit privacy constraints. Protected answer/note content is not duplicated into the globally viewable audit stream; old/new revision metadata or totals/outcomes identify those changes. Bulk parent events summarize affected status counts to avoid duplicating arbitrarily large per-application state maps; individual status events retain each actual transition.

The append-only logger generates `_id`, actor fields, action, resource and timestamp after event details, preventing details from overriding the reserved fields. The API exposes audit reads only. No route edits or deletes an existing entry. Creation/read/export exemptions above are deliberate.

Compatibility was checked by reading the existing Audit screen: it reads the established action/actor/status/reason/time fields and does not dereference missing old/new fields. No UI changes or browser tests were made. Displaying old/new columns and audit export/filter UI remain later-loop presentation work.
