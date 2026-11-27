import { createHash } from 'node:crypto';
import { sha256Canonical } from './canonicalize.js';

export const H5_PROFILE = 'umg.h5.professional.v0.1';

type Stack = { id: string; default_state: string };
type Block = Stack & { parent: string };
type Molt = { id: string; parent: string; type: string; operator: string };
type Relation = { source: string; target: string; type: string };
type Position = { id: string; kind: string; scope: string; tier: number; order: number };
type Binding = { blockId: string; lane: string; kind: string; sourceMoltId?: string };
type Source = { id: string; neostacks: Stack[]; neoblocks: Block[]; molts: Molt[]; relations: Relation[] };
type Prerequisite = { producerId: string; consumerId: string };
type Recursive = { profile: 'umg.h5.recursive-geometry.v0.1'; edges: Relation[];
  addPrerequisites: Prerequisite[]; removePrerequisites: Prerequisite[] };
type Overlay = { sourceId: string; sourceSha256: string; nodes: Position[]; edges: Relation[]; recursive?: Recursive };
type Merge = { id: string; blockId: string; sourceIds: string[]; resultId: string };
type Bundle = { id: string; blockId: string; lane: string; baseIds: string[]; memberIds: string[] };
type ModularComposition = { profile: 'umg.h5.modular-composition.v0.1'; merges: Merge[]; bundles: Bundle[] };
type Composition = { sourceDigest: string; controllerId: string; bindings: Binding[]; modular?: ModularComposition };
type Activation = { mergeIds: string[]; bundleIds: string[] };
const laneKinds = new Map([
  ['Trigger', 'reviewed-selection'], ['Directive', 'source-directive'],
  ['Subject', 'reviewed-task-subject'], ['Primary', 'reviewed-task-objective'],
]);
const required = [...laneKinds.keys(), 'Instruction'];
const knownLanes = new Set([...required, 'Philosophy', 'Blueprint']);
const compare = (a: Position, b: Position) =>
  a.tier - b.tier || a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function check(condition: unknown, code: string): asserts condition {
  if (!condition) throw Object.assign(new Error(code), { code });
}
function byId<T extends { id: string }>(rows: T[]) {
  check(Array.isArray(rows), 'H5_ROWS_REQUIRED');
  const map = new Map(rows.map(row => [row.id, row]));
  check(map.size === rows.length && rows.every(row => typeof row.id === 'string' && row.id.length), 'H5_INVALID_ID');
  return map;
}
function acyclic(edges: Map<string, string[]>, code: string) {
  const visiting = new Set<string>(), visited = new Set<string>();
  function visit(id: string) {
    check(!visiting.has(id), code);
    if (visited.has(id)) return;
    visiting.add(id);
    for (const next of edges.get(id) ?? []) visit(next);
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of edges.keys()) visit(id);
}

const moduleLanes = ['Directive', 'Instruction', 'Subject', 'Primary', 'Philosophy', 'Blueprint'];
function exactFields(row: object, fields: string[]) {
  return row && Object.keys(row).length === fields.length && fields.every(field => Object.hasOwn(row, field));
}
function orderedIds(ids: string[], minimum: number) {
  return Array.isArray(ids) && ids.length >= minimum && ids.length <= 20 &&
    new Set(ids).size === ids.length && ids.every(id => typeof id === 'string' && id.length > 0 && id.length <= 240);
}
function compileModular(modular: ModularComposition, molts: Map<string, Molt>) {
  check(exactFields(modular, ['profile', 'merges', 'bundles']) && modular.profile === 'umg.h5.modular-composition.v0.1' &&
    Array.isArray(modular.merges) && Array.isArray(modular.bundles) &&
    modular.merges.length + modular.bundles.length <= 64, 'H5_MODULAR_CONTRACT');
  check([...modular.merges, ...modular.bundles].every(row => row && typeof row === 'object'), 'H5_MODULAR_CONTRACT');
  const recipes = byId([...modular.merges, ...modular.bundles]);
  check([...recipes.keys()].every(id => id.length <= 240), 'H5_MODULAR_ID');
  const results = new Set(modular.merges.map(merge => merge.resultId));
  check(results.size === modular.merges.length, 'H5_MERGE_DUPLICATE_RESULT');
  for (const merge of modular.merges) {
    check(exactFields(merge, ['id', 'blockId', 'sourceIds', 'resultId']) && orderedIds(merge.sourceIds, 2), 'H5_MERGE_MEMBERS');
    const result = molts.get(merge.resultId);
    check(result?.parent === merge.blockId && moduleLanes.includes(result.type) &&
      typeof result.operator === 'string' && result.operator.trim(), 'H5_MERGE_TYPED_RESULT');
    const sourceAuthority = merge.sourceIds.map(id => {
      const source = molts.get(id);
      check(source && source.parent === merge.blockId && !results.has(id) && moduleLanes.includes(source.type), 'H5_MERGE_SOURCE');
      return moduleLanes.indexOf(source.type);
    });
    check(moduleLanes.indexOf(result.type) >= Math.min(...sourceAuthority), 'H5_MERGE_AUTHORITY');
  }
  const lanes = new Set<string>();
  for (const bundle of modular.bundles) {
    check(exactFields(bundle, ['id', 'blockId', 'lane', 'baseIds', 'memberIds']) &&
      orderedIds(bundle.baseIds, 1) && orderedIds(bundle.memberIds, 1) &&
      bundle.lane !== 'Directive' && moduleLanes.includes(bundle.lane) &&
      [...bundle.baseIds, ...bundle.memberIds].every(id => {
        const member = molts.get(id);
        return member?.parent === bundle.blockId && member.type === bundle.lane;
      }) && bundle.baseIds.every(id => !results.has(id)), 'H5_BUNDLE_MEMBERS');
    const key = JSON.stringify([bundle.blockId, bundle.lane]);
    check(!lanes.has(key), 'H5_BUNDLE_LANE_CONFLICT');
    lanes.add(key);
    const declared = new Set([...bundle.baseIds, ...bundle.memberIds]);
    check([...molts.values()].every(row => row.parent !== bundle.blockId || row.type !== bundle.lane ||
      declared.has(row.id) || results.has(row.id)), 'H5_BUNDLE_BASE_SCOPE');
    check(bundle.lane !== 'Philosophy' || bundle.baseIds.every(id => bundle.memberIds.includes(id)),
      'H5_BUNDLE_GOVERNING_CONTEXT');
  }
  return structuredClone(modular);
}

type CompiledProfessionalSpec = ReturnType<typeof compileProfessionalH5>['runtimeSpec'];
/** Resolve a reviewed composition without admitting a task or granting an operation. */
export function selectProfessionalComposition(spec: CompiledProfessionalSpec, scope: string[], activation: Activation) {
  check(exactFields(activation, ['mergeIds', 'bundleIds']) && orderedIds(activation.mergeIds, 0) &&
    orderedIds(activation.bundleIds, 0) && orderedIds(scope, 1), 'H5_MODULAR_SELECTION');
  const modular = spec.modularComposition;
  const merges = modular?.merges.filter(row => activation.mergeIds.includes(row.id)) ?? [];
  const bundles = modular?.bundles.filter(row => activation.bundleIds.includes(row.id)) ?? [];
  const blocks = spec.blocks.filter(row => scope.includes(row.id));
  const molts = byId(spec.sourceArchitecture.molts);
  check(blocks.length === scope.length && merges.length === activation.mergeIds.length &&
    bundles.length === activation.bundleIds.length && [...merges, ...bundles].every(row => scope.includes(row.blockId)),
    'H5_MODULAR_SELECTION_SCOPE');
  const results = new Set(modular?.merges.map(row => row.resultId));
  const selectedResults = new Set(merges.map(row => row.resultId));
  const mergeKeys = merges.map(row => JSON.stringify([row.blockId, molts.get(row.resultId)!.type]));
  const bundleKeys = bundles.map(row => JSON.stringify([row.blockId, row.lane]));
  check(new Set(mergeKeys).size === mergeKeys.length && new Set(bundleKeys).size === bundleKeys.length,
    'H5_MODULAR_LANE_CONFLICT');
  for (const bundle of bundles) {
    const merge = merges.find(row => row.blockId === bundle.blockId && molts.get(row.resultId)!.type === bundle.lane);
    check((!merge || bundle.memberIds.includes(merge.resultId)) &&
      bundle.memberIds.every(id => !results.has(id) || selectedResults.has(id)), 'H5_BUNDLE_SELECTION_CONFLICT');
  }
  return {
    blocks: blocks.map(block => {
      const localIds = block.localMoltIds.filter(id => !results.has(id));
      function selectLane(lane: string, ids: string[]) {
        const first = localIds.findIndex(id => molts.get(id)?.type === lane);
        check(first >= 0, 'H5_BUNDLE_LANE_MISSING');
        const remaining = localIds.filter(id => molts.get(id)?.type !== lane);
        remaining.splice(first, 0, ...ids);
        localIds.splice(0, localIds.length, ...remaining);
      }
      for (const bundle of modular?.bundles.filter(row => row.blockId === block.id) ?? [])
        selectLane(bundle.lane, bundle.baseIds);
      for (const merge of merges.filter(row => row.blockId === block.id)) {
        // Preserve all governing and source records. The selected result is one additional typed contribution.
        localIds.push(merge.resultId);
      }
      for (const bundle of bundles.filter(row => row.blockId === block.id))
        selectLane(bundle.lane, bundle.memberIds);
      return { blockId: block.id, localMoltIds: localIds };
    }),
    merges, bundles, capabilityAuthority: 'NONE',
  };
}

function compileRecursive(graph: Recursive, blocks: Map<string, Block>, prerequisites: Map<string, string[]>) {
  check(graph?.profile === 'umg.h5.recursive-geometry.v0.1' &&
    Object.keys(graph).length === 4 &&
    [graph.edges, graph.addPrerequisites, graph.removePrerequisites].every(rows => Array.isArray(rows) && rows.length <= 128),
    'H5_RECURSIVE_GEOMETRY');
  const parents = new Map<string, string>(), peers: Relation[] = [], seen = new Set<string>();
  for (const { source, target, type } of graph.edges) {
    const from = blocks.get(source), to = blocks.get(target);
    const key = JSON.stringify([source, target, type]);
    check(from && to && from.parent === to.parent && source !== target && !seen.has(key) &&
      (type === 'coordinator_child' || type === 'peer_exchange'), 'H5_BLOCK_RELATION_INVALID');
    seen.add(key);
    if (type === 'peer_exchange') peers.push({ source, target, type });
    else {
      check(!parents.has(target), 'H5_BLOCK_MULTIPLE_COORDINATORS');
      parents.set(target, source);
    }
  }
  acyclic(new Map([...parents].map(([child, parent]) => [child, [parent]])), 'H5_BLOCK_COORDINATION_CYCLE');
  const touched = new Set<string>();
  for (const [adding, rows] of [[false, graph.removePrerequisites], [true, graph.addPrerequisites]] as const) {
    for (const { producerId, consumerId } of rows) {
      const key = JSON.stringify([producerId, consumerId]), prior = prerequisites.get(consumerId) ?? [];
      check(blocks.has(producerId) && blocks.has(consumerId) && producerId !== consumerId &&
        !touched.has(key) && prior.includes(producerId) !== adding, 'H5_PREREQUISITE_EDIT_INVALID');
      touched.add(key);
      prerequisites.set(consumerId, adding ? [...prior, producerId] : prior.filter(id => id !== producerId));
    }
  }
  return { blockCoordination: [...parents].map(([childId, coordinatorId]) => ({ childId, coordinatorId })),
    blockPeerExchange: peers, recursiveGeometry: graph };
}

/** Compile source-bound declarations. Authentication and owner review are caller responsibilities. */
export function compileProfessionalH5(input: { manifest: string; overlay: Overlay; composition: Composition }) {
  const { manifest, overlay, composition } = input;
  const source: Source = JSON.parse(manifest);
  const sourceDigest = createHash('sha256').update(manifest).digest('hex');
  check(overlay.sourceId === source.id && overlay.sourceSha256 === sourceDigest &&
    composition.sourceDigest === sourceDigest, 'H5_SOURCE_MISMATCH');
  const stacks = byId(source.neostacks), blocks = byId(source.neoblocks), molts = byId(source.molts);
  const positions = byId(overlay.nodes);
  check(stacks.has(composition.controllerId) && positions.size === stacks.size + blocks.size, 'H5_GEOMETRY');
  for (const p of positions.values()) {
    check(Number.isSafeInteger(p.tier) && p.tier >= 0 && Number.isSafeInteger(p.order) && p.order >= 0 &&
      (p.kind === 'NeoStack' ? stacks.has(p.id) && p.scope === source.id :
        p.kind === 'NeoBlock' && blocks.get(p.id)?.parent === p.scope), 'H5_GEOMETRY');
  }
  const local = new Map<string, Molt[]>();
  for (const block of blocks.values()) {
    check(stacks.has(block.parent), 'H5_BLOCK_PARENT');
    local.set(block.id, []);
  }
  for (const molt of molts.values()) {
    const members = local.get(molt.parent);
    check(members && knownLanes.has(molt.type), 'H5_MOLT_MEMBERSHIP');
    if (molt.type === 'Instruction') check(typeof molt.operator === 'string' && molt.operator.trim(), 'H5_INSTRUCTION_REQUIRED');
    members.push(molt);
  }
  const modularComposition = composition.modular === undefined ? undefined : compileModular(composition.modular, molts);
  const mergeResults = new Set(modularComposition?.merges.map(row => row.resultId));
  const contextual = new Map<string, Map<string, Binding>>();
  for (const binding of composition.bindings) {
    const { blockId, lane, kind, sourceMoltId } = binding;
    const members = local.get(blockId);
    const declarations = contextual.get(blockId) ?? new Map<string, Binding>();
    check(members && laneKinds.get(lane) === kind && !!kind &&
      !members.some(molt => molt.type === lane && !mergeResults.has(molt.id)) && !declarations.has(lane), 'H5_CONTEXT_CONFLICT');
    check(kind === 'source-directive' ? sourceMoltId && !mergeResults.has(sourceMoltId) && molts.get(sourceMoltId)?.type === 'Directive' :
      sourceMoltId === undefined, 'H5_CONTEXT_SOURCE');
    declarations.set(lane, { blockId, lane, kind, ...(sourceMoltId === undefined ? {} : { sourceMoltId }) });
    contextual.set(blockId, declarations);
  }
  for (const [blockId, members] of local) {
    for (const lane of required) {
      check(members.some(molt => molt.type === lane && !mergeResults.has(molt.id)) || contextual.get(blockId)?.has(lane),
        'H5_CONTEXT_REQUIRED:' + blockId + ':' + lane);
    }
  }
  const prerequisites = new Map<string, string[]>(), parents = new Map<string, string>();
  const peerExchange: Relation[] = [], retained: Relation[] = [];
  for (const edge of overlay.edges) {
    const { source: from, target: to, type } = edge;
    check(from !== to, 'H5_SELF_RELATION');
    if (type === 'coordinator_child' || type === 'peer_exchange') {
      check(stacks.has(from) && stacks.has(to), 'H5_STACK_RELATION_ENDPOINT');
      if (type === 'peer_exchange') peerExchange.push(edge);
      else {
        check(!parents.has(to), 'H5_MULTIPLE_COORDINATORS');
        parents.set(to, from);
      }
    } else retained.push(edge);
  }
  const relationshipHashes = (edges: Relation[]) => edges.map(sha256Canonical).sort();
  check(sha256Canonical(relationshipHashes(retained)) === sha256Canonical(relationshipHashes(source.relations)),
    'H5_SOURCE_RELATION_CHANGED');
  check(!parents.has(composition.controllerId) && parents.size === stacks.size - 1, 'H5_CONTROLLER_ROOT');
  acyclic(new Map([...parents].map(([child, parent]) => [child, [parent]])), 'H5_COORDINATION_CYCLE');
  const seen = new Set<string>();
  for (const edge of source.relations) {
    const { source: from, target: to, type } = edge;
    const key = JSON.stringify([from, to, type]);
    check(blocks.has(from) && blocks.has(to) && ['requires', 'moderates', 'strengthens'].includes(type) &&
      !seen.has(key), 'H5_SOURCE_RELATION_INVALID');
    seen.add(key);
    if (type === 'requires') prerequisites.set(from, [...(prerequisites.get(from) ?? []), to]);
  }
  const recursive = overlay.recursive === undefined ? null : compileRecursive(overlay.recursive, blocks, prerequisites);
  acyclic(prerequisites, 'H5_PREREQUISITE_CYCLE');
  const provenance = { sourceId: source.id, manifestSha256: sourceDigest, overlayDigest: sha256Canonical(overlay),
    compositionDigest: sha256Canonical(composition) };
  const spec = {
    schemaVersion: 'umg.h5.RuntimeSpec.v0.1', profile: H5_PROFILE, provenance,
    sourceArchitecture: source, controllerId: composition.controllerId,
    ...(modularComposition ? { modularComposition } : {}),
    stacks: overlay.nodes.filter(p => p.kind === 'NeoStack').sort(compare).map(p => ({
      ...p, parentId: parents.get(p.id) ?? null, authoredState: stacks.get(p.id)!.default_state,
    })),
    blocks: overlay.nodes.filter(p => p.kind === 'NeoBlock').sort(compare).map(p => ({
      ...p, stackId: blocks.get(p.id)!.parent, authoredState: blocks.get(p.id)!.default_state,
      localMoltIds: local.get(p.id)!.map(molt => molt.id),
    })),
    contextualBindings: [...contextual.values()].flatMap(rows => [...rows.values()]).map(binding => ({
      ...binding, scope: blocks.get(binding.blockId)!.parent, sourceDigest,
      resolution: binding.sourceMoltId ? 'source-record-pinned' : 'requires-reviewed-invocation',
    })),
    relations: { source: source.relations, peerExchange, ...(recursive ?? {}),
      coordination: [...parents].map(([childId, coordinatorId]) => ({ childId, coordinatorId })),
      prerequisites: [...prerequisites].flatMap(([consumerId, ids]) => ids.map(producerId => ({ producerId, consumerId }))),
    },
    invocationRequired: true, capabilityAuthority: 'NONE',
  };
  const runtimeSpec = structuredClone(spec);
  const proof = { profile: H5_PROFILE, operation: 'compile-only', provenance, runtimeSpecDigest: sha256Canonical(runtimeSpec),
    grantedCapabilities: [] as string[], registered: false, activated: false, executed: false };
  return { status: 'success', runtimeSpec, receipt: { ...proof, id: 'h5.compile.' + sha256Canonical(proof) } };
}
