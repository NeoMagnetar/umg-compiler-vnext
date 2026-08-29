import { spawnSync } from 'node:child_process';

function git(root, args) {
  return spawnSync('git', ['-C', root, ...args], {
    encoding: 'utf8',
    windowsHide: true,
  });
}

function resolveCommit(root, ref) {
  if (typeof ref !== 'string' || ref.trim().length === 0) {
    throw new Error('An explicit H4 qualification target ref is required. Use --qualification-target <ref>.');
  }
  const result = git(root, ['rev-parse', '--verify', `${ref}^{commit}`]);
  if (result.status !== 0) {
    throw new Error(`Cannot resolve qualification target ${JSON.stringify(ref)}: ${result.stderr || result.stdout}`);
  }
  const commit = result.stdout.trim();
  if (!/^[0-9a-f]{40}$/u.test(commit)) {
    throw new Error(`Qualification target did not resolve to a full commit identity: ${commit}`);
  }
  return commit;
}

export function createQualificationIdentity(root, qualificationTargetRef, invocationStartingHead) {
  if (!/^[0-9a-f]{40}$/u.test(invocationStartingHead)) {
    throw new Error(`Invocation starting HEAD must be a full commit identity: ${invocationStartingHead}`);
  }
  return {
    invocationStartingHead,
    qualificationTargetRef,
    qualificationTargetCommit: resolveCommit(root, qualificationTargetRef),
  };
}

export function platformExecutionPlan(nodePlatform, osRelease) {
  const isWsl = nodePlatform === 'linux' && /microsoft|wsl/iu.test(osRelease);
  return {
    nativeLinux: nodePlatform === 'linux' && !isWsl ? 'EXECUTED' : 'NOT_EXECUTED',
    wsl: isWsl ? 'EXECUTED' : 'NOT_EXECUTED',
    windows: nodePlatform === 'win32' ? 'EXECUTED' : 'NOT_EXECUTED',
  };
}
