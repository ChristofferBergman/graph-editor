import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { NeedleThemeProvider } from '@neo4j-ndl/react/theme';
import { tokens } from '@neo4j-ndl/base';
import '@neo4j-ndl/base/lib/neo4j-ds-styles.css';
import { App } from './app/App';
import './app/styles.css';

const { neutral, primary, success, danger } = tokens.theme.light.color;
const variables = {
  surface: neutral.bg.default,
  canvas: neutral.bg.weak,
  text: neutral.text.default,
  muted: neutral.text.weak,
  border: neutral.border.weak,
  accent: primary.text,
  success: success.text,
  danger: danger.text,
  'space-8': tokens.space[8],
  'space-16': tokens.space[16],
  'space-24': tokens.space[24],
  radius: tokens.borderRadius.md,
};
for (const [key, value] of Object.entries(variables)) {
  document.documentElement.style.setProperty(`--${key}`, value);
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');
createRoot(root).render(
  <StrictMode>
    <NeedleThemeProvider theme="light"><App /></NeedleThemeProvider>
  </StrictMode>,
);
