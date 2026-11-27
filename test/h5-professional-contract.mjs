import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { compileProfessionalH5, sha256Canonical } from '../dist/index.js';

function fixture(extra = []) {
  const source = {
    id: 'fixture',
    neostacks: [{ id: 'controller', default_state: 'ON' }, { id: 'child', default_state: 'BLOCKED' }],
    neoblocks: [{ id: 'intake', parent: 'controller', default_state: 'ON' },
      { id: 'review', parent: 'child', default_state: 'ON' }],
    molts: [{ id: 'policy', parent: 'intake', type: 'Directive', operator: 'Verify.' },
      ...['intake', 'review'].map(parent => ({ id: parent + '.operator', parent, type: 'Instruction', operator: 'Inspect.' }))],
    relations: [{ source: 'review', target: 'intake', type: 'requires' }, ...extra],
  };
  const manifest = JSON.stringify(source);
  const sourceDigest = createHash('sha256').update(manifest).digest('hex');
  const overlay = {
    sourceId: source.id, sourceSha256: sourceDigest,
    nodes: [
      ...source.neostacks.map(({ id }, tier) => ({ id, kind: 'NeoStack', scope: source.id, tier, order: 0 })),
      ...source.neoblocks.map(({ id, parent }) => ({ id, kind: 'NeoBlock', scope: parent, tier: 0, order: 0 })),
    ],
    edges: [...source.relations, { source: 'controller', target: 'child', type: 'coordinator_child' }],
  };
  const bindings = source.neoblocks.flatMap(({ id: blockId }) => [
    { blockId, lane: 'Trigger', kind: 'reviewed-selection' },
    { blockId, lane: 'Subject', kind: 'reviewed-task-subject' },
    { blockId, lane: 'Primary', kind: 'reviewed-task-objective' },
  ]);
  bindings.push({ blockId: 'review', lane: 'Directive', kind: 'source-directive', sourceMoltId: 'policy' });
  return { manifest, overlay, composition: { sourceDigest, controllerId: 'controller', bindings } };
}

const input = fixture();
const result = compileProfessionalH5(input);
assert.equal(result.receipt.runtimeSpecDigest, sha256Canonical(result.runtimeSpec));
assert.deepEqual(compileProfessionalH5(input), result);
assert.deepEqual(result.runtimeSpec.relations.prerequisites, [{ producerId: 'intake', consumerId: 'review' }]);
assert.equal(result.runtimeSpec.stacks.find(stack => stack.id === 'child').authoredState, 'BLOCKED');
assert.deepEqual(result.runtimeSpec.blocks.find(block => block.id === 'review').localMoltIds, ['review.operator']);
assert.equal(result.runtimeSpec.invocationRequired, true);
assert.deepEqual(result.receipt.grantedCapabilities, []);
const { bindings } = input.composition;
for (const [rows, error] of [[bindings.slice(1), /H5_CONTEXT_REQUIRED/], [[...bindings, bindings[0]], /H5_CONTEXT_CONFLICT/]]) {
  assert.throws(() => compileProfessionalH5({ ...input, composition: { ...input.composition, bindings: rows } }), error);
}
assert.throws(() => compileProfessionalH5(fixture([{ source: 'intake', target: 'review', type: 'requires' }])), /H5_PREREQUISITE_CYCLE/);
assert.throws(() => compileProfessionalH5(fixture([{ source: 'intake', target: 'missing', type: 'requires' }])), /H5_SOURCE_RELATION_INVALID/);
console.log('H5 professional compiler contract passed');

const recursive = fixture();
const authored = JSON.parse(recursive.manifest);
authored.neoblocks.find(block => block.id === 'review').parent = 'controller';
recursive.manifest = JSON.stringify(authored);
const revisedDigest = createHash('sha256').update(recursive.manifest).digest('hex');
recursive.overlay.nodes.find(node => node.id === 'review').scope = 'controller';
recursive.overlay.sourceSha256 = revisedDigest;
recursive.composition.sourceDigest = revisedDigest;
const prereq = { producerId: 'intake', consumerId: 'review' };
recursive.overlay.recursive = {
  profile: 'umg.h5.recursive-geometry.v0.1',
  edges: [
    { source: 'intake', target: 'review', type: 'coordinator_child' },
    { source: 'intake', target: 'review', type: 'peer_exchange' },
  ],
  addPrerequisites: [],
  removePrerequisites: [prereq],
};
const added = compileProfessionalH5(recursive);
assert.deepEqual(added.runtimeSpec.relations.blockCoordination, [{ coordinatorId: 'intake', childId: 'review' }]);
assert.equal(added.runtimeSpec.relations.blockPeerExchange.length, 1);
assert.deepEqual(added.runtimeSpec.relations.prerequisites, []);
assert.deepEqual(added.runtimeSpec.relations.source, authored.relations);
assert.deepEqual(added.receipt.grantedCapabilities, []);
const cycle = structuredClone(recursive);
cycle.overlay.recursive.removePrerequisites = [];
cycle.overlay.recursive.addPrerequisites = [{ producerId: 'review', consumerId: 'intake' }];
assert.throws(() => compileProfessionalH5(cycle), /H5_PREREQUISITE_CYCLE/);
const coordinationCycle = structuredClone(recursive);
coordinationCycle.overlay.recursive.edges.push({ source: 'review', target: 'intake', type: 'coordinator_child' });
assert.throws(() => compileProfessionalH5(coordinationCycle), /H5_BLOCK_COORDINATION_CYCLE/);
const invalid = structuredClone(recursive);
invalid.overlay.recursive.edges[0].target = 'child';
assert.throws(() => compileProfessionalH5(invalid), /H5_BLOCK_RELATION_INVALID/);
console.log('H5 recursive geometry and prerequisite edits passed');
