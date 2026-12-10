# Contact & Investigation Panel — Backend Loop 1 progress

Specification: "OSF INSIDER — Contact & Investigation Panel, Feature Requirements & Development Brief"
(`osf latest kaam .docx`, supplied by the product owner; not stored in this repository).

Rules: items run in order, one commit each (`contact-loop1(item-N): …`), full server suite after each item.
Resume at the first item not marked `DONE`.

Test command: `npm test --workspace @osf/server` (local replica set; on this machine with
`MONGOMS_VERSION=7.0.14`, the cached binary).

| Item | Subject | Status |
| --- | --- | --- |
| 1 | Contact request records and submission routes | DONE |
| 2 | Support Investigator role, read-only lock | TODO |
| 3 | Internal evaluator notes hidden by default | TODO |
| 4 | Demo investigator accounts | TODO |
| 5 | Verification pass | TODO |

## Item 1 — Contact request records and submission routes (DONE)

Built: `contact_requests` collection and indexes; `POST`/`GET /student/contact-requests` and
`/company/contact-requests`; `PUT …/:id/attachment`. The submission upload code in `platform.js` is now one
shared helper (`uploadBody`, `storeUpload`, `removeUpload`) used by both.

- INTERPRETATION: the doc describes the panel reading stored requests with a request ID, submitted date and
  attachments, and §5.1 says students and companies submit them from their dashboards. No such feature existed,
  so the submission side is a required dependency and is built to the §3B field list.
- INTERPRETATION: no `status` field. §3B only forbids a control that changes it; nothing displays or sets one.
- INTERPRETATION: one supporting attachment per request, the same count a submission keeps, with the same types,
  content checks and 10 MB limit. It cannot be replaced, so the original request is never edited. The API returns
  a list (`attachments`) because §3B says "attachments"; the count is one constant.
- INTERPRETATION: any signed-in company may submit, whatever its approval state, since a held or rejected company
  is one that needs support.
- INTERPRETATION: `requester_id` is the account that submitted (student account ID, or company ID).
  `requester_name` is the student's profile name (empty if no profile yet) or the company name. The email is the
  account's registered email.
- INTERPRETATION: `submission_id` stores the Submission ID people are shown (`OSF-XXXXXXXX`).
- INTERPRETATION: "belongs to the requester" means, for a student: their own profile, the challenges they applied
  to, those challenges' companies, their own submitted work. For a company: itself, its own challenges, students
  who applied to them, and work submitted to them.
- INTERPRETATION: no admin notification. Existing `g.admins` notices are for events an admin acts on in the Admin
  Panel; admins have no contact-request screen, and the investigator sees new requests in the panel (§3A).

Test result: full server suite 237 passed, 0 failed, 0 skipped.
