import { expect, it, vi } from 'vitest';
import { Record as DriverRecord } from 'neo4j-driver';
import { ConnectionService } from '../neo4j/ConnectionService';
import { Catalog } from './Catalog';
import { deferred } from '../../tests/connectionFixtures';
import { fixtureConnection, queryDriver, summary } from '../../tests/queryFixtures';
import { catalogStatements } from '../neo4j/catalogOperations';

it('loads complete, deduplicated metadata with independent read errors and refresh', async () => {
  let denied = true;
  const calls: string[] = [];
  const service = new ConnectionService(() => queryDriver(async (call, consume) => {
    expect(call.mode).toBe('READ'); calls.push(call.text);
    if (call.text === catalogStatements.labels) {
      if (denied) throw new Error('Labels denied');
      for (let index = 0; index < 1005; index++) consume(new DriverRecord(['label'], [`Label ${index}`]));
      consume(new DriverRecord(['label'], ['Label 0']));
    } else consume(new DriverRecord(['relationshipType'], ['KNOWS']));
    return summary();
  }));
  const catalog = new Catalog(service);
  const unsubscribe = service.subscribe(catalog.syncConnection);
  await service.connect(fixtureConnection);
  await vi.waitFor(() => expect(catalog.getSnapshot().labels.phase).toBe('error'));
  expect(catalog.getSnapshot().relationshipTypes.names).toEqual(['KNOWS']);
  denied = false; await catalog.refresh('labels');
  expect(catalog.getSnapshot().labels.names).toHaveLength(1005);
  expect(calls.filter((text) => text === catalogStatements.relationshipTypes)).toHaveLength(1);
  unsubscribe(); catalog.dispose(); await service.dispose();
});

it('discards metadata from an old connection and an older overlapping refresh', async () => {
  const first = deferred<void>();
  const second = deferred<void>();
  let labels = 0;
  const service = new ConnectionService(() => queryDriver(async (call, consume) => {
    if (call.text === catalogStatements.labels) {
      const attempt = ++labels;
      if (attempt === 2) await first.promise;
      if (attempt === 3) await second.promise;
      consume(new DriverRecord(['label'], [`Label ${attempt}`]));
    }
    return summary();
  }));
  const catalog = new Catalog(service);
  const unsubscribe = service.subscribe(catalog.syncConnection);
  await service.connect(fixtureConnection);
  await vi.waitFor(() => expect(catalog.getSnapshot().labels.names).toEqual(['Label 1']));
  const older = catalog.refresh('labels');
  const newer = catalog.refresh('labels');
  second.resolve(); await newer;
  expect(catalog.getSnapshot().labels.names).toEqual(['Label 3']);
  first.resolve(); await older;
  expect(catalog.getSnapshot().labels.names).toEqual(['Label 3']);
  service.disconnect();
  expect(catalog.getSnapshot().labels.names).toEqual([]);
  await service.connect(fixtureConnection);
  await vi.waitFor(() => expect(catalog.getSnapshot().labels.names).toEqual(['Label 4']));
  unsubscribe(); catalog.dispose(); await service.dispose();
});

it('never publishes late metadata after disconnect', async () => {
  const gate = deferred<void>();
  const service = new ConnectionService(() => queryDriver(async (_call, consume) => {
    await gate.promise; consume(new DriverRecord(['label'], ['Old database'])); return summary();
  }));
  const catalog = new Catalog(service);
  const unsubscribe = service.subscribe(catalog.syncConnection);
  await service.connect(fixtureConnection);
  const pending = catalog.refresh('labels');
  service.disconnect(); gate.resolve(); await pending;
  expect(catalog.getSnapshot().labels).toMatchObject({ phase: 'idle', names: [] });
  unsubscribe(); catalog.dispose(); await service.dispose();
});
