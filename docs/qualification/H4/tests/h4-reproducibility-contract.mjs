#!/usr/bin/env node
import assert from 'node:assert/strict';
import {
  createQualificationIdentity,
  platformExecutionPlan,
} from '../qualification-identity.mjs';

const repoRoot = new URL('../../../..', import.meta.url).pathname;
const invocationStartingHead = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const identity = createQualificationIdentity(
  repoRoot,
  'compiler-vnext-v0.1.0-experimental-h4-qualified',
  invocationStartingHead,
);

assert.equal(identity.invocationStartingHead, invocationStartingHead);
assert.equal(identity.qualificationTargetRef, 'compiler-vnext-v0.1.0-experimental-h4-qualified');
assert.equal(identity.qualificationTargetCommit, 'c505f9a7f23010574733c8c03c4162af5317a5eb');
assert.notEqual(identity.qualificationTargetCommit, 'd3796e1afe0c9fc84fff06c3fa0b19b754a436c9');

assert.deepEqual(platformExecutionPlan('linux', '6.6.87.2-microsoft-standard-WSL2'), {
  nativeLinux: 'NOT_EXECUTED',
  wsl: 'EXECUTED',
  windows: 'NOT_EXECUTED',
});
assert.deepEqual(platformExecutionPlan('linux', '6.8.0-generic'), {
  nativeLinux: 'EXECUTED',
  wsl: 'NOT_EXECUTED',
  windows: 'NOT_EXECUTED',
});
assert.deepEqual(platformExecutionPlan('win32', '10.0.19045'), {
  nativeLinux: 'NOT_EXECUTED',
  wsl: 'NOT_EXECUTED',
  windows: 'EXECUTED',
});

process.stdout.write('H4 qualification reproducibility contract: PASS\n');
