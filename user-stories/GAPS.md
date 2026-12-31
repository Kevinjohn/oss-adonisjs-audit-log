# Decision gaps

## Deferred capabilities

[Decision 6](../DECISIONS.md#6-deferred-to-future-releases-v030) defers hash chaining and verification, the MySQL test matrix, multiple external sinks and built-in admin components. The current [package exports](../index.ts) and [commands](../commands/) provide an explicit Lucid-backed API, plus export and prune. These are deferred areas with no present journey. No story assumes a release commitment for them.

## Decisions to resolve

| Gap    | Agreed target                                                                                                               | Current implementation                                                                                                                                                                                         | Catalogue treatment                                                                                                                         | Resolution needed                                                                                                                                 |
| ------ | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| GAP-01 | [Decision 5](../DECISIONS.md#5-pre-sql-validation-and-on-conflict-do-nothing-idempotency) puts event validation before SQL. | [Pruning](../src/audit_log.ts) validates the receipt actor before deleting but prepares, redacts and writes the generated receipt after deletion. The package does not wrap the entire prune in a transaction. | The [prune story](operations/US-OPS-02-prune-old-rows-from-application-code.md) distinguishes initial refusal from failures after deletion. | Clarify whether the pre-SQL decision is limited to statements writing each event or should apply to receipt preparation before retention deletes. |

## Catalogue refresh at v0.2.6

- The package test runner now fails when no test executes or any test is skipped or pending, even if Japa would otherwise exit successfully. [US-OPS-04](operations/US-OPS-04-verify-package-and-consumers.md) records package and packed-consumer verification. Evidence: [runner](../bin/test.ts), [runner tests](../tests/tooling/test_runner.spec.ts), [consumer CLI](../bin/test_consumer.ts) and [contributor checks](../.github/CONTRIBUTING.md).
- GAP-01 remains open: the accepted pre-SQL validation decision still differs from prune's source ordering. The test-runner change creates no additional product decision gap.
