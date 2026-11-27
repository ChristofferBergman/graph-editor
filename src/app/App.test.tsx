// @vitest-environment jsdom
import { StrictMode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NeedleThemeProvider } from '@neo4j-ndl/react/theme';
import { ConnectionService } from '../neo4j/ConnectionService';
import { deferred, fakeDriver } from '../../tests/connectionFixtures';
import type { DatabaseInfo, DriverFactory } from '../neo4j/driverConnection';
import { App } from './App';
import { connectionPreferenceKey } from '../neo4j/connectionPreferences';
import * as passwordManager from '../features/connection/passwordManager';

// Canvas behavior is verified separately in real Chrome, not by this UI mock.
vi.mock('../features/graph/GraphCanvas', () => ({ GraphCanvas: ({ connected }: { connected: boolean }) => <div>{connected ? 'Connected canvas' : 'Disconnected canvas'}</div> }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); sessionStorage.clear(); });

function setup(service: ConnectionService) {
  return render(<StrictMode><NeedleThemeProvider theme="light"><App connectionService={service} /></NeedleThemeProvider></StrictMode>);
}
async function enterPassword(password = 'fixture-password') {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Connect' }));
  const dialog = screen.getByRole('dialog');
  await user.type(within(dialog).getByLabelText('Password'), password);
  await user.click(within(dialog).getByRole('button', { name: 'Connect' }));
  return user;
}

it('connects, resolves the default database, reconnects with a blank password and disconnects', async () => {
  const driver = fakeDriver();
  const nextDriver = fakeDriver({ database: 'other', server: 'Neo4j/2026.01', cypher: '25' });
  const factory = vi.fn().mockReturnValueOnce(driver).mockReturnValueOnce(nextDriver);
  const service = new ConnectionService(factory);
  setup(service);
  const user = await enterPassword();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByText('Connected canvas')).toBeTruthy();
  expect(screen.getByText('Neo4j/2025.06.2')).toBeTruthy();
  expect(factory.mock.calls[0]?.[0]).toMatchObject({ database: '', password: 'fixture-password' });
  expect(JSON.stringify(service.getSnapshot())).not.toContain('fixture-password');
  expect({ ...localStorage }).toEqual({ [connectionPreferenceKey]: JSON.stringify({ version: 1, url: 'neo4j://localhost:7687', database: '' }) });
  expect(sessionStorage.length).toBe(0);
  await user.click(screen.getByRole('button', { name: 'Reconnect' }));
  expect(within(screen.getByRole('dialog')).getByLabelText<HTMLInputElement>('Password').value).toBe('');
  // Merely opening/cancelling the dialog preserves the verified connection.
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(driver.close).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Reconnect' }));
  const dialog = within(screen.getByRole('dialog'));
  await user.type(dialog.getByLabelText('Database (optional)'), 'other');
  await user.type(dialog.getByLabelText('Password'), 'new-password');
  await user.click(dialog.getByRole('button', { name: 'Connect' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(service.getSnapshot().scope?.database).toBe('other');
  expect(driver.close).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole('button', { name: 'Disconnect' }));
  expect(screen.getByText('Disconnected canvas')).toBeTruthy();
  await waitFor(() => expect(nextDriver.close).toHaveBeenCalledTimes(1));
  await user.click(screen.getByRole('button', { name: 'Connect' }));
  expect(screen.getByLabelText<HTMLInputElement>('Password').value).toBe('');
});

it('clears failed passwords and shows sanitized authentication failures with code and retry', async () => {
  const offer = vi.spyOn(passwordManager, 'offerPasswordToManager').mockResolvedValue();
  const driver = fakeDriver();
  vi.spyOn(driver, 'inspect').mockRejectedValue(Object.assign(new Error('Denied fixture-password'), { code: 'Neo.ClientError.Security.Unauthorized' }));
  const service = new ConnectionService(() => driver);
  setup(service);
  await enterPassword();
  await screen.findByText('Denied [redacted]');
  expect(screen.getByText('Neo.ClientError.Security.Unauthorized')).toBeTruthy();
  expect(screen.getByLabelText<HTMLInputElement>('Password').value).toBe('');
  expect(document.body.textContent).not.toContain('fixture-password');
  expect(offer).not.toHaveBeenCalled();
  expect({ ...localStorage }).toEqual({ [connectionPreferenceKey]: JSON.stringify({ version: 1, url: 'neo4j://localhost:7687', database: '' }) });
});

it('Escape cancels an in-flight connection, blocks its late success and allows retry', async () => {
  const offer = vi.spyOn(passwordManager, 'offerPasswordToManager').mockResolvedValue();
  const driver = fakeDriver();
  const pending = deferred<DatabaseInfo>();
  vi.spyOn(driver, 'inspect').mockReturnValue(pending.promise);
  const service = new ConnectionService(() => driver);
  setup(service);
  const user = await enterPassword();
  await waitFor(() => expect(driver.inspect).toHaveBeenCalled());
  expect(screen.getByLabelText<HTMLInputElement>('Password').readOnly).toBe(true);
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  await act(async () => { pending.resolve({ database: 'late', server: 'Neo4j/2025.06.2', cypher: '25' }); });
  expect(service.getSnapshot().status).toBe('disconnected');
  expect(offer).not.toHaveBeenCalled();
  expect(screen.getByText('Disconnected canvas')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Connect' }));
  expect(screen.getByLabelText<HTMLInputElement>('Password').value).toBe('');
  await waitFor(() => expect(driver.close).toHaveBeenCalledTimes(1));
});

it('closes a successful connection on unmount even under Strict Mode', async () => {
  const driver = fakeDriver();
  const service = new ConnectionService(() => driver);
  const view = setup(service);
  await enterPassword();
  await waitFor(() => expect(service.getSnapshot().status).toBe('connected'));
  view.unmount();
  await waitFor(() => expect(driver.close).toHaveBeenCalledTimes(1));
});

it('accepts password-manager DOM autofill and offers credentials only after successful verification', async () => {
  const offer = vi.spyOn(passwordManager, 'offerPasswordToManager').mockResolvedValue();
  const driver = fakeDriver(), pending = deferred<DatabaseInfo>();
  vi.spyOn(driver, 'inspect').mockReturnValue(pending.promise);
  const factory = vi.fn<DriverFactory>(() => driver); setup(new ConnectionService(factory));
  fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
  const form = document.getElementById('neo4j-connection');
  if (!form) throw new Error('Missing login form');
  expect(form.getAttribute('autocomplete')).toBe('on'); expect(form.getAttribute('method')).toBe('post');
  const username = screen.getByLabelText<HTMLInputElement>('Username'), password = screen.getByLabelText<HTMLInputElement>('Password');
  expect(username.autocomplete).toBe('username'); expect(username.name).toBe('username');
  expect(password.autocomplete).toBe('current-password'); expect(password.name).toBe('password');
  // Password managers may write the DOM without a React change event.
  username.value = 'autofilled-user'; password.value = 'autofilled-secret';
  fireEvent.submit(form);
  await waitFor(() => expect(driver.inspect).toHaveBeenCalled());
  expect(factory.mock.calls[0]?.[0]).toMatchObject({ username: 'autofilled-user', password: 'autofilled-secret' });
  expect(offer).not.toHaveBeenCalled(); expect(password.readOnly).toBe(true);
  await act(async () => { pending.resolve({ database: 'home', server: 'Neo4j/2025.06.2', cypher: '25' }); });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(offer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ username: 'autofilled-user', password: 'autofilled-secret' }));
  expect(localStorage.getItem(connectionPreferenceKey)).not.toContain('autofilled');
});
