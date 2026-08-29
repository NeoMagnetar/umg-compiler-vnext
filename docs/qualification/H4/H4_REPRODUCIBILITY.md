# H4 qualification harness reproducibility

Run the harness with an explicit immutable qualification identity:

```sh
UMG_H4_QUALIFICATION_TARGET=compiler-vnext-v0.1.0-experimental-h4-qualified \
  node docs/qualification/H4/h4-qualification.mjs
```

The harness deliberately records two different identities:

- `invocationStartingHead` is the commit containing the qualification tooling that is executing. The harness verifies that this HEAD does not change during the invocation.
- `qualificationTargetCommit` is resolved once from the required `UMG_H4_QUALIFICATION_TARGET` ref and is the component identity checked by fresh-clone qualification and recorded in generated evidence.

The former hard-coded commit `d3796e1afe0c9fc84fff06c3fa0b19b754a436c9` is the H3 evidence commit and parent of the historical H4 evidence/freeze commit. It proves the input HEAD used by the one-time historical H4 evidence run; it is not an invariant for every later invocation of the committed H4 harness. The annotated tag `compiler-vnext-v0.1.0-experimental-h4-qualified` resolves to `c505f9a7f23010574733c8c03c4162af5317a5eb`, which contains that historical H4 harness and evidence.

Fresh-clone qualification clones only the local invocation repository, detaches at the resolved target commit, and performs no fetch, `ls-remote`, or network clone.

Cross-platform evidence has explicit `nativeLinux`, `wsl`, and `windows` slots. Only the slot matching the current Node/OS provenance is executed. Every unavailable slot is emitted as `NOT_EXECUTED`; it is never inferred from a subprocess or mislabeled as another platform.
