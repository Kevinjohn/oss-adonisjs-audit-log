# Shared reference

## Source baseline and scope

This refresh pins source at Audit Log commit `ddb8a259306d0c01ebec38b00a981055bdcbb3cf`. The prior catalogue pin was `796faf4b38edbae7d85d522d25a49c0664d81ac3`. Recording, integration, querying and operation implementations retain the documented paths; the changed test-runner contract now rejects runs with no executed tests, skipped tests or TODOs. [US-OPS-04](operations/US-OPS-04-verify-package-and-consumers.md) records package and consumer verification. The catalogue records availability independently of individual check results.

## Roles and access

| Role                       | Boundary                                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------------- |
| Host application developer | Chooses callers, transaction boundaries, actor attribution, filters and redaction policy. |
| Deployment operator        | Has host Ace access and the required filesystem and database privileges.                  |
| Test developer             | Controls an AuditLog instance and the lifetime of an in-memory capture.                   |

The package has no HTTP routes, screens, user sessions or role checks. A host that exposes audit information authorizes and scopes that access. Actor kinds are event data, including the operator marker on Ace prune receipts.

## Availability

| Status   | Meaning                                                    |
| -------- | ---------------------------------------------------------- |
| Current  | Exposed subject to the stated access and setup conditions. |
| Operator | Installation, deployment, CLI or recovery work.            |
| Hidden   | Code is retained but its ordinary trigger is unavailable.  |
| Removed  | A historical capability has no current entry.              |
| Demo     | Available in a specified demo context.                     |
| Planned  | Agreed target without an ordinary implemented journey.     |

Available status describes source, independently of runtime verification.

## Entry and source map

| Entry                            | Source and shared boundary                                                                                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Package configuration and schema | [Configure hook](../configure.ts), [configuration resolver](../src/define_config.ts), [table creation](../src/schema.ts).                                                |
| Booted service and DI            | [Provider](../providers/audit_log_provider.ts) registers the manager and class alias. [Service module](../services/main.ts) resolves the singleton after boot.           |
| Library operation                | [Public exports](../index.ts), [manager](../src/audit_log.ts), [types](../src/types.ts), [typed errors](../src/errors.ts).                                               |
| Suite hooks                      | [Structural adapters](../src/adapters/main.ts) return inputs. The host invokes the manager and controls callbacks and transaction ownership.                             |
| Ace commands                     | [Export](../commands/audit_log_export.ts) and [prune](../commands/audit_log_prune.ts) start the host application and resolve the manager.                                |
| Test capture                     | [Testing subpath](../src/testing/main.ts) installs and restores capture on a manager.                                                                                    |
| Package verification             | [Japa test runner](../bin/test.ts) enforces executed, non-skipped suite results; [consumer CLI](../bin/test_consumer.ts) tests floor/latest hosts and SQLite/PostgreSQL. |

See the [architecture decisions](../DECISIONS.md) for explicit recording, adapter coupling, schema identifiers and the idempotency contract.
