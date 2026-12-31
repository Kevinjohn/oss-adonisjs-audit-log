# Audit Log user stories

This catalogue covers 15 workflows in 6 areas at reviewed source revision [`ddb8a259306d0c01ebec38b00a981055bdcbb3cf`](https://github.com/Kevinjohn/oss-adonisjs-audit-log/commit/ddb8a259306d0c01ebec38b00a981055bdcbb3cf). It carries forward the 14 stories first catalogued at `796faf4b38edbae7d85d522d25a49c0664d81ac3` and adds a package-maintainer verification action. The test runner now rejects empty, skipped and pending runs. The catalogue records availability independently of individual check results. Follow the [shared reference](REFERENCE.md), [decision gaps](GAPS.md), [coverage matrix](COVERAGE.md), and [story template](TEMPLATE.md).

## Setup

| Story                                                         | Action                        | Access                                                                                 | Status   |
| ------------------------------------------------------------- | ----------------------------- | -------------------------------------------------------------------------------------- | -------- |
| [US-SET-01](setup/US-SET-01-install-the-audit-log.md)         | Install the audit log         | Operator with an AdonisJS 7 and Lucid host, filesystem access and migration privileges | Operator |
| [US-SET-02](setup/US-SET-02-customize-audit-configuration.md) | Customize audit configuration | Host developer with write access to the application configuration and matching schema  | Operator |

## Recording

| Story                                                        | Action                   | Access                                                                     | Status  |
| ------------------------------------------------------------ | ------------------------ | -------------------------------------------------------------------------- | ------- |
| [US-REC-01](recording/US-REC-01-record-an-explicit-event.md) | Record an explicit event | Host developer with a booted manager or an explicit supported Lucid client | Current |
| [US-REC-02](recording/US-REC-02-record-an-event-batch.md)    | Record an event batch    | Host developer with a booted manager or an explicit supported Lucid client | Current |

## Integration

| Story                                                                          | Action                                   | Access                                                                           | Status  |
| ------------------------------------------------------------------------------ | ---------------------------------------- | -------------------------------------------------------------------------------- | ------- |
| [US-INT-01](integration/US-INT-01-audit-transactional-suite-changes.md)        | Audit transactional suite changes        | Host developer with an opt-in hook or caller and the corresponding suite payload | Current |
| [US-INT-02](integration/US-INT-02-audit-suite-notifications.md)                | Audit suite notifications                | Host developer with an opt-in hook or caller and the corresponding suite payload | Current |
| [US-INT-03](integration/US-INT-03-record-both-identities-during-masquerade.md) | Record both identities during masquerade | Host developer with a base event and Masquerade audit fields                     | Current |
| [US-INT-04](integration/US-INT-04-audit-password-confirmation-outcomes.md)     | Audit password confirmation outcomes     | Host developer with a password confirmation lifecycle payload                    | Current |

## Querying

| Story                                                               | Action                           | Access                                                                     | Status  |
| ------------------------------------------------------------------- | -------------------------------- | -------------------------------------------------------------------------- | ------- |
| [US-QRY-01](querying/US-QRY-01-browse-a-filtered-audit-timeline.md) | Browse a filtered audit timeline | Host developer with a booted manager or an explicit supported Lucid client | Current |
| [US-QRY-02](querying/US-QRY-02-stream-matching-audit-events.md)     | Stream matching audit events     | Host developer with a booted manager or an explicit supported Lucid client | Current |

## Operations

| Story                                                                     | Action                               | Access                                                                     | Status   |
| ------------------------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------- | -------- |
| [US-OPS-01](operations/US-OPS-01-export-audit-events-from-ace.md)         | Export audit events from Ace         | Operator with Ace access and a bootable app with a migrated audit database | Operator |
| [US-OPS-02](operations/US-OPS-02-prune-old-rows-from-application-code.md) | Prune old rows from application code | Host developer with a booted manager or an explicit supported Lucid client | Current  |
| [US-OPS-03](operations/US-OPS-03-run-retention-from-ace.md)               | Run retention from Ace               | Operator with Ace access and a bootable app with a migrated audit database | Operator |
| [US-OPS-04](operations/US-OPS-04-verify-package-and-consumers.md)         | Verify package and packed consumers  | Package maintainer with the supported toolchain and selected databases     | Operator |

## Testing

| Story                                                           | Action                        | Access                                   | Status  |
| --------------------------------------------------------------- | ----------------------------- | ---------------------------------------- | ------- |
| [US-TST-01](testing/US-TST-01-capture-audit-events-in-tests.md) | Capture audit events in tests | Test developer with an AuditLog instance | Current |
