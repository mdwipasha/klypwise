import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    ignores: [
      '**/dist/**',
      '**/target/**',
      '**/node_modules/**',
      '**/spikes/**',
      'apps/bridge/**',
      'apps/desktop/src/ipc/bindings.ts',
      'apps/desktop/src/ipc/bindings.dev.ts',
    ],
  },
  {
    files: ['tools/**/*.{js,ts}', '*.{js,mjs}'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    files: [
      'apps/desktop/src/ui/**/*.{ts,tsx}',
      'apps/desktop/src/shell/**/*.{ts,tsx}',
      'apps/desktop/src/commands/**/*.{ts,tsx}',
    ],
    ignores: ['apps/desktop/src/ui/tokens.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Literal[value=/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/]',
          message: 'Use semantic kw-* Tailwind classes or CSS custom properties instead of raw hex colors.',
        },
        {
          selector: 'TemplateElement[value.raw=/#(?:[0-9a-fA-F]{3,8})\\b/]',
          message: 'Use semantic kw-* Tailwind classes or CSS custom properties instead of raw hex colors.',
        },
      ],
    },
  }
);
