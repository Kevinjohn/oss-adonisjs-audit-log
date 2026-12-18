# Story format

A story records one meaningful user action and why it matters. Use actual host roles, public API
names, Ace flags and current inputs. Keep implementation contracts in the repository's authoritative
decision record, instructions in guides and runnable scenarios in the test suite.

Use the timeline example below as a starting point. Verify the new action against its own source.
Keep the writing and maintenance guidance in this TEMPLATE.md, outside individual stories. Include
a Coverage line when a relevant test exists. Record inputs with a concise list or field table and
adapt both diagrams to the action.

## Story example

This example uses links relative to a story under `user-stories/querying/`.

````markdown
# US-QRY-01 — Browse a filtered audit timeline

As a host application developer, I want to browse a filtered audit timeline so that the host can display one deterministic page of relevant activity.

- **Status:** Current
- **Access:** Host developer with a booted manager or an explicit supported Lucid client
- **Entry:** `auditLog.list(options?)`
- **Documentation:** [Guide](../../docs/guide/pruning-and-querying.md#keyset-cursor-pagination)
- **Source:** [audit_log.ts](../../src/audit_log.ts)
- **Coverage:** [audit_log_list.spec.ts](../../tests/audit_log_list.spec.ts)

## Acceptance criteria

- Use the [shared filters](../../docs/guide/pruning-and-querying.md#query-filters). `limit` defaults to 25 (integer 1–100); `order` is `asc` or `desc` (default). Omit `cursor` or pass null to start; pass `nextCursor` with the same order and filters to continue. Cursors encode order but do not enforce filter identity or authorization.
- Receive `{ items, nextCursor, hasMore }`. Empty queries return no items and no cursor. Ties use row ID in the same direction as timestamp. Invalid options, malformed or direction-mismatched cursor and storage failures reject. Use host-owned scoping and access policy on every page.

## User flow

```mermaid
flowchart TD
    A["Request the first page with filters and order"] --> B{"Page available?"}
    B -->|Error| C["Correct inputs or resolve the query failure"]
    B -->|Yes| D["Read items, or show an empty result"]
    D --> E{"Request next page?"}
    E -->|Yes, cursor exists| B
    E -->|No| F["Finish"]
```

## Code flow

```mermaid
flowchart TD
    A["AuditLog.list"] --> B{"Validate limit, order, cursor and dates"}
    B -->|Invalid| C["InvalidArgumentsException or E_AUDIT_INVALID_CURSOR"]
    B -->|Valid| D["#resolveClient, requireSupportedDialect, apply filters"]
    D --> E["Apply recordedAt and ID keyset boundary; fetch limit plus one"]
    E -->|Failure| F["Reject client or SQL error"]
    E --> G["mapDatabaseRowToRecord; encodeAuditCursor if more"]
    D -.-> F
    G --> H["Return items, nextCursor and hasMore"]
```

**Code references:** [audit_log.ts](../../src/audit_log.ts), [cursor.ts](../../src/cursor.ts), [timestamps.ts](../../src/timestamps.ts), [dialect.ts](../../src/dialect.ts).
````

## Actions without input fields

Use a short list of controls and their visible results. For example, a test capture reset can use:

```markdown
## Acceptance criteria

- `fake.clear()` empties captured events and deduplication keys while retaining the ID sequence.
```

Use the actual control and behavior in the product. Include confirmation controls and relevant
cancellation or failure results when they affect the action. Keep both diagrams in these stories.

## Writing and maintenance rules

- Use one story per meaningful outcome. An inseparable set of controls may share a story;
  independently useful actions deserve their own. Create and edit are distinct actions.
  Keep inputs, decisions and recovery focused on that one action; do not create stories for its
  internal guards, helpers or technical variants.
  When splitting, preserve the original ID/path for one outcome and give the other the next unused
  ID; update catalogue references and counts together.
- Include every relevant field, including conditional and read-only fields. Record exact labels,
  required/optional state, defaults, limits, available options and dependent choices. For dynamic
  choices, describe their source and filtering rules rather than listing transient data.
- Edit forms include current-value prefills. API/library/CLI actions document real argument names,
  required values, omission/null defaults, flag/prompt behavior and limits. Verify what callbacks
  receive before assigning host policy to them.
- Move repeated or lengthy field lists, technical schemas and protocol details to one cohesive
  repository guide/reference with a direct section link. Keep relevant controls, outcomes and
  action-specific differences clear locally; do not make readers chase several links for a form.
- Keep acceptance criteria concise and observable. Avoid detailed test scripts and exhaustive
  backend guarantees; keep those in tests and the authoritative decision record.
- Keep identifiers and filenames stable. Add the next unused identifier within the area. Retain
  intent and mark availability when a feature disappears, unless retirement is explicitly authorized.
- Use the availability definitions below. Explain unavailable entries and identify historical or
  intended controls clearly. Retention does not promise restoration or authorize new functionality.
  State opt-in capabilities and required hooks; trace account-state and permission requirements
  for this operation instead of copying them from a neighboring action.
- An optional **Coverage:** test link identifies supporting tests; it does not claim they were run.
  Keep runtime results separate from source-reviewed availability.
- Verify source rather than inheriting stale copy. Update the index (README.md), coverage matrix
  (COVERAGE.md), shared reference (REFERENCE.md) and decision gaps (GAPS.md) alongside affected stories.
  Adapt these names to the repository's established equivalents.
- Reconcile copied examples in TEMPLATE.md too. Close review findings with source evidence for
  each correction; green checks alone do not establish that an inaccurate claim is fixed.
- Record differences between agreed targets and current implementation in the gaps record without
  silently changing either. “New” in the coverage matrix means newly documented, not newly implemented.

## Availability definitions

| Status   | Meaning                                                                 |
| -------- | ----------------------------------------------------------------------- |
| Current  | Exposed, subject to stated roles, configuration and conditions          |
| Hidden   | Implementation remains but its ordinary entry or trigger is unavailable |
| Removed  | Historical capability has no current product entry                      |
| Demo     | Available only in the specified demo context                            |
| Operator | Installation, hosting or recovery outside the ordinary application UI   |
| Planned  | Agreed target without an ordinary implemented journey                   |

Read Status with Access and Entry. A configured feature switch is a condition, not proof of removal.
Current describes availability, not a browser test result. Preserve equivalent repository status
semantics and explain their mapping where an established scheme differs.

## Diagram conventions

- Every story has User flow and Code flow sections, each containing a Mermaid flowchart. The first
  uses screens, actions, decisions and outcomes a person understands; the second names the actual
  implementation. Link supporting files under Code references.
- Keep diagrams focused on the action. Include meaningful choices, cancellation, refusal, failure
  and recovery where they affect the journey; avoid repeating every validation or security rule.
  Use the owning handler/service/transaction as the default code-flow unit. Group routine field/proof
  validation into one boundary with one refusal path; field rules stay in criteria or a reference.
  Expand only for materially different access, persisted effects, commit/consumption or recovery.
  Preserve material ordering without making a node for each field, message or helper.
- Trace producers and consumers: entry, handler, state or service, persistence where applicable
  and resulting UI. A retained component or setter alone does not prove a reachable journey.
- Distinguish persisted writes, read-only queries and in-memory capture. Identify the owner of
  authorization and the transaction boundary for each action.
- Trace library calls, Ace dispatch and host callbacks separately. Show response fields, emitted
  audit events and required hook payloads. Keep real calls on the branches that execute them.
- Place validation before the operations it governs. Include empty batches, duplicate results and
  failure after a prior commit. Distinguish partial output from finished output and show any retry
  constraints. Bounded counts describe the current run.
- Code labels must name existing symbols or explicitly identify absent/intended controls. State
  the scope when a diagram stops at a shared boundary.
- For Hidden, Removed or Planned features, label the intended user flow as unavailable. Show the
  actual missing entry/trigger and retained support in the code flow without implying execution.
- Reconcile labels and branches against source. Parse changed Mermaid diagrams and inspect
  representative rendering; report any check that could not be completed. Syntax validation does
  not establish behavioral correctness or prove a runtime journey was exercised.

## Verification and sign-off

Agree whether the task covers a catalogue baseline, named stories or an agreed finding list.
Sign off that scope only after reconciling it with source and obtaining the applicable checks and
required review. In the existing handoff or final response, record the reviewed scope/source and
content revision, supporting source references and finding dispositions, actual checks/skips/limits,
review outcome when required, and delivery/PR state. CI evidence must match the final published
head. Keep source review, documentation checks and runtime journeys distinct.

For correction rounds, verify the agreed items and affected guarantees; record unrelated new
observations separately. Recheck introduced defects and invalidated review evidence while retaining
acceptance for unaffected content. Closing the latest finding list establishes that list's closure;
a catalogue-wide baseline claim needs reconciliation of the agreed catalogue scope. Preserve the
requested merge boundary; catalogue work grants no merge permission.
