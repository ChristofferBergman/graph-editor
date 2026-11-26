import { tokens } from '@neo4j-ndl/base';

export function applyThemeTokens() {
  const { neutral, primary, success, danger } = tokens.theme.light.color;
  const variables = {
    surface: neutral.bg.default, canvas: neutral.bg.weak, text: neutral.text.default,
    muted: neutral.text.weak, border: neutral.border.weak, accent: primary.text,
    success: success.text, danger: danger.text,
    'space-8': tokens.space[8], 'space-16': tokens.space[16], 'space-24': tokens.space[24], radius: tokens.borderRadius.md,
  };
  for (const [key, value] of Object.entries(variables)) document.documentElement.style.setProperty(`--${key}`, value);
}
