# Capability coverage

“New” means newly documented in this initial catalogue. There were no prior story identifiers to reconcile. Access describes the host prerequisites for each action.

## Setup

| Story                                                         | Action                        | Access                                                                                 | Status   | Catalogue |
| ------------------------------------------------------------- | ----------------------------- | -------------------------------------------------------------------------------------- | -------- | --------- |
| [US-SET-01](setup/US-SET-01-install-the-audit-log.md)         | Install the audit log         | Operator with an AdonisJS 7 and Lucid host, filesystem access and migration privileges | Operator | New       |
| [US-SET-02](setup/US-SET-02-customize-audit-configuration.md) | Customize audit configuration | Host developer with write access to the application configuration and matching schema  | Operator | New       |

## Recording

| Story                                                        | Action                   | Access                                                                     | Status  | Catalogue |
| ------------------------------------------------------------ | ------------------------ | -------------------------------------------------------------------------- | ------- | --------- |
| [US-REC-01](recording/US-REC-01-record-an-explicit-event.md) | Record an explicit event | Host developer with a booted manager or an explicit supported Lucid client | Current | New       |
| [US-REC-02](recording/US-REC-02-record-an-event-batch.md)    | Record an event batch    | Host developer with a booted manager or an explicit supported Lucid client | Current | New       |

## Integration

| Story                                                                          | Action                                   | Access                                                                           | Status  | Catalogue |
| ------------------------------------------------------------------------------ | ---------------------------------------- | -------------------------------------------------------------------------------- | ------- | --------- |
| [US-INT-01](integration/US-INT-01-audit-transactional-suite-changes.md)        | Audit transactional suite changes        | Host developer with an opt-in hook or caller and the corresponding suite payload | Current | New       |
| [US-INT-02](integration/US-INT-02-audit-suite-notifications.md)                | Audit suite notifications                | Host developer with an opt-in hook or caller and the corresponding suite payload | Current | New       |
| [US-INT-03](integration/US-INT-03-record-both-identities-during-masquerade.md) | Record both identities during masquerade | Host developer with a base event and Masquerade audit fields                     | Current | New       |
| [US-INT-04](integration/US-INT-04-audit-password-confirmation-outcomes.md)     | Audit password confirmation outcomes     | Host developer with a password confirmation lifecycle payload                    | Current | New       |

## Querying

| Story                                                               | Action                           | Access                                                                     | Status  | Catalogue |
| ------------------------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------- | ------- | --------- |
| [US-QRY-01](querying/US-QRY-01-browse-a-filtered-audit-timeline.md) | Browse a filtered audit timeline | Host developer with a booted manager or an explicit supported Lucid client | Current | New       |
| [US-QRY-02](querying/US-QRY-02-stream-matching-audit-events.md)     | Stream matching audit events     | Host developer with a booted manager or an explicit supported Lucid client | Current | New       |

## Operations

| Story                                                                     | Action                               | Access                                                                     | Status   | Catalogue |
| ------------------------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------- | -------- | --------- |
| [US-OPS-01](operations/US-OPS-01-export-audit-events-from-ace.md)         | Export audit events from Ace         | Operator with Ace access and a bootable app with a migrated audit database | Operator | New       |
| [US-OPS-02](operations/US-OPS-02-prune-old-rows-from-application-code.md) | Prune old rows from application code | Host developer with a booted manager or an explicit supported Lucid client | Current  | New       |
| [US-OPS-03](operations/US-OPS-03-run-retention-from-ace.md)               | Run retention from Ace               | Operator with Ace access and a bootable app with a migrated audit database | Operator | New       |

## Testing

| Story                                                           | Action                        | Access                                   | Status  | Catalogue |
| --------------------------------------------------------------- | ----------------------------- | ---------------------------------------- | ------- | --------- |
| [US-TST-01](testing/US-TST-01-capture-audit-events-in-tests.md) | Capture audit events in tests | Test developer with an AuditLog instance | Current | New       |
