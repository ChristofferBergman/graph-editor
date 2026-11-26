import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { NeedleThemeProvider } from '@neo4j-ndl/react/theme';
import '@neo4j-ndl/base/lib/neo4j-ds-styles.css';
import { App } from './app/App';
import './app/styles.css';
import { applyThemeTokens } from './app/theme';

applyThemeTokens();

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');
createRoot(root).render(
  <StrictMode>
    <NeedleThemeProvider theme="light"><App /></NeedleThemeProvider>
  </StrictMode>,
);
