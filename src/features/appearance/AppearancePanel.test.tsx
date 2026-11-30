// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NeedleThemeProvider } from '@neo4j-ndl/react/theme';
import { AppearancePanel } from './AppearancePanel';
import { defaultAppearance } from './appearance';
import type { AppearanceSettings } from './appearance';

afterEach(cleanup);
function setup() {
  const change = vi.fn<(value: AppearanceSettings) => void>();
  function View() {
    const [settings, setSettings] = useState(defaultAppearance);
    return <NeedleThemeProvider theme="light"><AppearancePanel labels={['Person', 'Project']} settings={settings} connected notice={null}
      onChange={(value) => { change(value); setSettings(value); }} onReset={() => setSettings({ version: 1, labels: [], priority: [] })} /></NeedleThemeProvider>;
  }
  render(<View />);
  return change;
}

it('keeps invalid color/property text local, applies valid values, and resets invalid field drafts', () => {
  const change = setup();
  const color = screen.getByLabelText<HTMLInputElement>('Color for Person');
  fireEvent.change(color, { target: { value: 'url(unsafe)' } });
  expect(change).not.toHaveBeenCalled();
  expect(color.getAttribute('aria-invalid')).toBe('true');
  fireEvent.change(color, { target: { value: '#112233' } });
  expect(change.mock.lastCall?.[0].labels[0]?.color).toBe('#112233');
  const property = screen.getByLabelText<HTMLInputElement>('Caption property');
  fireEvent.change(property, { target: { value: '' } });
  expect(change).toHaveBeenCalledTimes(1);
  expect(property.getAttribute('aria-invalid')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: 'Reset appearance' }));
  expect(property.value).toBe('name');
  expect(property.getAttribute('aria-invalid')).not.toBe('true');
});

it('changes explicit priority with accessible controls and bounds the highest/lowest actions', () => {
  const change = setup();
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Raise priority for Person' }).disabled).toBe(true);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Lower priority for Project' }).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Raise priority for Project' }));
  expect(change.mock.lastCall?.[0].priority).toEqual(['Project', 'Person']);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Raise priority for Project' }).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Lower priority for Project' }));
  expect(change.mock.lastCall?.[0].priority).toEqual(['Person', 'Project']);
});
