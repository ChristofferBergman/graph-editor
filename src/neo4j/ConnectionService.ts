import type { Session } from 'neo4j-driver';
import type { RecordConsumer, QueryParameters } from './queryTypes';
import { connectionProblem, defaultConnectionDetails, validateConnection } from './connectionDetails';
import type { ConnectionDetails, ConnectionInput, ConnectionProblem } from './connectionDetails';
import { createDriverConnection } from './driverConnection';
import type { DatabaseInfo, DriverConnection, DriverFactory } from './driverConnection';
import type { MutationTransaction } from './mutationTypes';
import { readConnectionTarget, rememberConnectionTarget } from './connectionPreferences';

export interface ConnectionScope extends DatabaseInfo, ConnectionDetails { generation: number }

export type ConnectionState = {
  status: 'disconnected' | 'connecting' | 'connected' | 'failed';
  generation: number;
  details: ConnectionDetails;
  scope: ConnectionScope | null;
  problem: ConnectionProblem | null;
};

export class StaleConnectionError extends Error {
  constructor() { super('The connection changed before this operation completed.'); }
}

export class ConnectionService {
  private driver: DriverConnection | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly closing = new Set<Promise<void>>();
  private state: ConnectionState = {
    status: 'disconnected', generation: 0, details: { ...defaultConnectionDetails, ...readConnectionTarget() }, scope: null, problem: null,
  };

  constructor(private readonly createDriver: DriverFactory = createDriverConnection) {}

  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private publish(state: ConnectionState) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }

  private close(driver: DriverConnection | null) {
    if (!driver) return;
    // Closing invalidated drivers must not overwrite a newer connection state.
    const closing = Promise.resolve().then(() => driver.close()).catch(() => undefined);
    this.closing.add(closing);
    void closing.finally(() => this.closing.delete(closing));
  }

  async connect(raw: ConnectionInput): Promise<boolean> {
    const input = validateConnection(raw);
    rememberConnectionTarget(input);
    const details = { url: input.url, database: input.database, username: input.username };
    const generation = this.state.generation + 1;
    const previous = this.driver;
    this.driver = null;
    this.publish({ status: 'connecting', generation, details, scope: null, problem: null });
    this.close(previous);
    let driver: DriverConnection | null = null;
    try {
      driver = this.createDriver(input);
      this.driver = driver;
      await driver.verifyConnectivity(input.database || undefined);
      if (generation !== this.state.generation) return false;
      const info = await driver.inspect(input.database || undefined);
      if (generation !== this.state.generation) return false;
      const scope = { ...details, ...info, generation };
      this.publish({ status: 'connected', generation, details, scope, problem: null });
      return true;
    } catch (error) {
      if (generation !== this.state.generation) return false;
      this.driver = null;
      this.close(driver);
      this.publish({ status: 'failed', generation, details, scope: null, problem: connectionProblem(error, input.password) });
      return false;
    }
  }

  /** Invalidate immediately; close sessions/sockets asynchronously. Safe to repeat. */
  disconnect = () => {
    const previous = this.driver;
    this.driver = null;
    this.publish({ ...this.state, status: 'disconnected', generation: this.state.generation + 1, scope: null, problem: null });
    this.close(previous);
  };

  isCurrent = (scope: ConnectionScope) => this.state.status === 'connected' && this.state.scope === scope;

  /** Never retry/classify/rewrite an arbitrary statement, or discard a confirmed write summary. */
  async runStatement(scope: ConnectionScope, text: string, parameters: QueryParameters, consume: RecordConsumer, mode: 'READ' | 'WRITE' = 'WRITE') {
    const driver = this.driver;
    if (!driver || !this.isCurrent(scope)) throw new StaleConnectionError();
    return driver.stream(scope.database, text, parameters, consume, mode);
  }

  /** Explicit generated mutation; return confirmed commits even if the view changes. */
  async mutate<T>(scope: ConnectionScope, work: (tx: MutationTransaction) => Promise<T>) {
    const driver = this.driver;
    if (!driver || !this.isCurrent(scope)) throw new StaleConnectionError();
    return driver.mutate(scope.database, work);
  }

  /** Reads capture a resolved database/generation. Mutations need separate commit reconciliation. */
  async withReadSession<T>(scope: ConnectionScope, work: (session: Session) => Promise<T>): Promise<T> {
    const driver = this.driver;
    if (!driver || !this.isCurrent(scope)) throw new StaleConnectionError();
    try {
      const result = await driver.withReadSession(scope.database, work);
      if (!this.isCurrent(scope)) throw new StaleConnectionError();
      return result;
    } catch (error) {
      if (!this.isCurrent(scope)) throw new StaleConnectionError();
      throw error;
    }
  }

  async dispose() {
    this.disconnect();
    await Promise.all(this.closing);
  }
}
