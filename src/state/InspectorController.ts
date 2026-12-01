import type { ConnectionService, ConnectionScope } from '../neo4j/ConnectionService';
import { MutationFailure, errorCode, errorMessage } from '../neo4j/mutationTypes';
import { deleteEntity, readEntity, saveEntity } from '../neo4j/entityOperations';
import type { SavedEntity } from '../neo4j/entityOperations';
import { buildPatch, draftDirty, makeDraft } from './inspectorDraft';
import type { EntitySelection, InspectorDraft, PropertyDraft } from './inspectorDraft';
import type { WorkspaceState } from './workspace';
import type { EditableType } from '../features/inspector/propertyCodec';
import { changeScalarType } from '../features/inspector/propertyCodec';
import { uuidCapability } from '../features/inspector/uuidCapability';

export interface InspectorState {
  draft: InspectorDraft | null;
  typeRename: boolean;
  phase: 'idle' | 'saving' | 'deleting' | 'reloading' | 'error' | 'unresolved';
  message: string | null;
  code?: string;
  navigation: string | null;
  deleteTarget: EntitySelection | null;
}
interface GraphPort {
  snapshot: () => WorkspaceState;
  busy: () => boolean;
  prepare: () => number;
  apply: (saved: SavedEntity) => void;
  remove: (selection: EntitySelection) => void;
  notice: (message: string) => void;
}
const empty = (): InspectorState => ({ draft: null, typeRename: false, phase: 'idle', message: null, navigation: null, deleteTarget: null });
export function inspectorPending(state: InspectorState) { return ['saving', 'deleting', 'reloading'].includes(state.phase); }

/** Draft/confirmation ownership; database work and canonical graph changes have separate boundaries. */
export class InspectorController {
  private state = empty();
  private operation = 0;
  private nextAction: (() => void) | null = null;
  private replacements = new Map<string, string>();
  private unresolved: { scope: ConnectionScope; generation: number; target: EntitySelection; candidate: EntitySelection | null } | null = null;
  private readonly listeners = new Set<() => void>();
  constructor(private readonly service: ConnectionService, private readonly graph: GraphPort) {}
  getSnapshot = () => this.state;
  getUuidCapability = () => uuidCapability(this.service.getSnapshot().scope, this.state.draft?.original.properties);
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private publish(state: InspectorState) { this.state = state; for (const listener of this.listeners) listener(); }
  resolve = (selection: EntitySelection): EntitySelection => {
    if (selection.kind === 'node') return selection;
    let id = selection.elementId;
    const visited = new Set<string>();
    while (this.replacements.has(id) && !visited.has(id)) { visited.add(id); id = this.replacements.get(id) ?? id; }
    return { kind: 'relationship', elementId: id };
  };
  reset = () => {
    const notice = inspectorPending(this.state) || this.state.phase === 'unresolved'
      ? `The connection changed during an inspector mutation or verification. It may have committed on ${this.unresolved?.scope.url ?? 'the previous connection'} (database ${this.unresolved?.scope.database ?? 'previous database'}). Check that database before repeating it.` : null;
    this.operation++; this.nextAction = null; this.unresolved = null; this.replacements.clear(); this.publish(empty());
    return notice;
  };
  dispose = () => { this.operation++; this.nextAction = null; };
  graphReplaced = () => { this.replacements.clear(); if (this.state.draft) this.publish({ ...this.state, draft: null, typeRename: false }); };

  /** Returns true when a navigation was held or refused. The callback is never executed twice. */
  protect = (label: string, action: () => void): boolean => {
    if (inspectorPending(this.state)) return true;
    if (draftDirty(this.state.draft)) {
      this.nextAction = action; this.publish({ ...this.state, navigation: label }); return true;
    }
    if (this.state.draft) this.publish({ ...this.state, draft: null, typeRename: false });
    return false;
  };
  navigate = (label: string, action: () => void) => { if (!this.protect(label, action)) action(); };
  resolveNavigation = async (choice: 'save' | 'discard' | 'cancel') => {
    const action = this.nextAction;
    if (!action) return;
    if (choice === 'cancel') { this.nextAction = null; this.publish({ ...this.state, navigation: null }); return; }
    if (choice === 'save' && !(await this.save())) return;
    if (this.nextAction !== action) return;
    this.nextAction = null;
    this.publish({ ...this.state, draft: null, typeRename: false, navigation: null });
    action();
  };
  begin = () => this.beginDraft(false);
  beginTypeRename = () => this.beginDraft(true);
  private beginDraft(typeRename: boolean) {
    if (this.graph.busy() || inspectorPending(this.state) || this.state.phase === 'unresolved') return;
    const selection = this.graph.snapshot().selection;
    if (!selection || (typeRename && selection.kind !== 'relationship')) return;
    const entity = (selection.kind === 'node' ? this.graph.snapshot().nodes : this.graph.snapshot().relationships).get(selection.elementId);
    if (entity) this.publish({ ...empty(), draft: makeDraft(selection, entity), typeRename });
  }
  saveType = async (type: string) => {
    if (!this.state.typeRename || !this.state.draft || inspectorPending(this.state) || this.state.phase === 'unresolved') return false;
    this.update((draft) => ({ ...draft, type }));
    return this.save();
  };
  update = (change: (draft: InspectorDraft) => InspectorDraft) => {
    if (!this.state.draft || inspectorPending(this.state) || this.state.phase === 'unresolved') return;
    this.publish({ ...this.state, draft: change(this.state.draft), phase: 'idle', message: null, code: undefined });
  };
  property = (id: string, change: Partial<Pick<PropertyDraft, 'key' | 'type' | 'text' | 'point' | 'list' | 'removed'>>) => this.update((draft) => ({ ...draft, rows: draft.rows.map((row) => row.id === id ? { ...row, ...change, key: row.originalKey ?? change.key ?? row.key } : row) }));
  propertyType = (id: string, type: EditableType) => this.update((draft) => ({ ...draft, rows: draft.rows.map((row) => {
    if (row.id !== id || row.type === type || row.type === 'Unsupported') return row;
    if ((type === 'UUID' && !this.getUuidCapability().enabled) || (type === 'List' && row.type === 'Bytes')) return row;
    if (type === 'List') return row.type === 'List' ? row : { ...row, type, list: { elementType: row.type, entries: [{ id: '0', text: row.text, ...(row.point ? { point: row.point } : {}) }], nextEntry: 1 } };
    if (row.type === 'List' && (row.list?.entries.length ?? 0) > 1) return row;
    const scalar = row.type === 'List' ? row.list?.entries[0] ?? { text: '' } : row;
    return { ...row, type, point: undefined, ...changeScalarType(scalar, type) };
  }) }));
  addProperty = () => this.update((draft) => ({ ...draft, rows: [...draft.rows, { id: String(draft.nextRow), originalKey: null, key: '', type: 'String', text: '', removed: false }], nextRow: draft.nextRow + 1 }));
  cancel = () => {
    if (inspectorPending(this.state)) return;
    this.publish({ ...this.state, draft: null, typeRename: false, phase: this.state.phase === 'unresolved' ? 'unresolved' : 'idle', message: this.state.phase === 'unresolved' ? this.state.message : null });
  };
  private current(scope: ConnectionScope, token: number, generation: number) { return token === this.operation && this.service.isCurrent(scope) && generation === this.graph.snapshot().generation; }
  private fail(error: unknown, scope: ConnectionScope, token: number, kind: string) {
    const unknown = error instanceof MutationFailure && error.outcome === 'unknown';
    if (token !== this.operation || !this.service.isCurrent(scope)) {
      this.graph.notice(`Inspector ${kind} on ${scope.url} (database ${scope.database}) ${unknown ? 'has an uncertain commit outcome' : 'failed before a confirmed commit'}. Check that database before repeating it.`);
      return;
    }
    if (!unknown) this.unresolved = null;
    this.publish({ ...this.state, phase: unknown ? 'unresolved' : 'error', message: errorMessage(error), code: errorCode(error) });
  }
  save = async (): Promise<boolean> => {
    const draft = this.state.draft;
    const scope = this.service.getSnapshot().scope;
    if (!draft || !scope || this.graph.busy() || inspectorPending(this.state) || this.state.phase === 'unresolved') return false;
    try { buildPatch(draft); } catch (error) { this.publish({ ...this.state, phase: 'error', message: errorMessage(error) }); return false; }
    if (!draftDirty(draft)) { this.publish({ ...this.state, draft: null, typeRename: false, message: 'No changes to save.' }); return true; }
    const token = ++this.operation;
    this.publish({ ...this.state, phase: 'saving', message: 'Saving inspector changes…', code: undefined });
    const generation = this.graph.prepare();
    this.unresolved = { scope, generation, target: draft.selection, candidate: null };
    try {
      const result = await saveEntity(this.service, scope, draft, (prepared) => { if (token === this.operation && this.unresolved) this.unresolved.candidate = prepared.selection; });
      if (!this.current(scope, token, generation)) {
        this.graph.notice(`Inspector save on ${scope.url} (database ${scope.database}) committed. Its entities were not applied to this workspace.`); return false;
      }
      if (draft.selection.kind === 'relationship' && result.value.selection.elementId !== draft.selection.elementId) this.replacements.set(draft.selection.elementId, result.value.selection.elementId);
      this.graph.apply(result.value); this.unresolved = null;
      this.publish({ ...this.state, draft: null, typeRename: false, phase: 'idle', message: `Saved inspector changes.${result.cleanupFailed ? ' Session cleanup reported a problem after commit.' : ''}` });
      return true;
    } catch (error) { this.fail(error, scope, token, 'save'); return false; }
  };
  requestDelete = (selection: EntitySelection) => {
    if (this.graph.busy() || inspectorPending(this.state) || this.state.phase === 'unresolved') return;
    if (this.protect('delete this entity', () => this.requestDelete(selection))) return;
    const target = this.resolve(selection);
    if (!(target.kind === 'node' ? this.graph.snapshot().nodes : this.graph.snapshot().relationships).has(target.elementId)) return;
    this.publish({ ...this.state, deleteTarget: target });
  };
  cancelDelete = () => { if (!inspectorPending(this.state)) this.publish({ ...this.state, deleteTarget: null }); };
  confirmDelete = async () => {
    const target = this.state.deleteTarget;
    const scope = this.service.getSnapshot().scope;
    if (!target || !scope || this.graph.busy() || inspectorPending(this.state) || this.state.phase === 'unresolved') return;
    const token = ++this.operation;
    this.publish({ ...this.state, phase: 'deleting', message: 'Deleting the selected entity…', code: undefined });
    const generation = this.graph.prepare(); this.unresolved = { scope, generation, target, candidate: null };
    try {
      const result = await deleteEntity(this.service, scope, target);
      if (!this.current(scope, token, generation)) { this.graph.notice(`Inspector deletion on ${scope.url} (database ${scope.database}) committed. Its result was not applied to this workspace.`); return; }
      this.graph.remove(target); this.unresolved = null;
      this.publish({ ...empty(), message: `Deleted ${target.kind}.${result.cleanupFailed ? ' Session cleanup reported a problem after commit.' : ''}` });
    } catch (error) { this.fail(error, scope, token, 'deletion'); if (token === this.operation && this.service.isCurrent(scope)) this.publish({ ...this.state, deleteTarget: null }); }
  };
  reload = async () => {
    const scope = this.service.getSnapshot().scope;
    const previous = this.state.draft?.selection ?? this.graph.snapshot().selection;
    if (!scope || !previous || inspectorPending(this.state) || this.graph.busy()) return;
    const wasUnresolved = this.state.phase === 'unresolved';
    const context = this.unresolved;
    const targets = context?.candidate && context.generation === this.graph.snapshot().generation && previous.kind === context.target.kind && previous.elementId === context.target.elementId
      ? [context.candidate, previous] : [previous];
    const token = ++this.operation; const generation = this.graph.snapshot().generation;
    this.publish({ ...this.state, phase: 'reloading', message: 'Reading the latest entity…' });
    try {
      for (const target of targets) {
        const result = await readEntity(this.service, scope, target);
        if (!this.current(scope, token, generation)) return;
        if (!result.entity) continue;
        if (previous.kind === 'relationship' && target.elementId !== previous.elementId) this.replacements.set(previous.elementId, target.elementId);
        this.graph.apply({ graph: result.graph, previous, selection: target });
        this.publish({ ...this.state, draft: null, typeRename: false, phase: wasUnresolved ? 'unresolved' : 'idle', message: wasUnresolved ? 'Latest entity loaded. Verify the uncertain outcome before acknowledging.' : 'Latest entity loaded; the local draft was discarded.' }); return;
      }
      this.publish({ ...this.state, phase: wasUnresolved ? 'unresolved' : 'error', message: 'The entity was not found or is not accessible. The draft was kept. A missing read does not establish a lost commit outcome.' });
    } catch (error) { if (this.current(scope, token, generation)) this.publish({ ...this.state, phase: wasUnresolved ? 'unresolved' : 'error', message: errorMessage(error) }); }
  };
  acknowledge = () => { if (this.state.phase === 'unresolved') { this.unresolved = null; this.publish({ ...this.state, phase: 'idle', message: 'Verification acknowledged. No mutation was retried.' }); } };
}
