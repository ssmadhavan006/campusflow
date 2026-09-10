module.exports = {
  root: true,
  env: { node: true, es2020: true, jest: true },
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
  ],
  parser: '@typescript-eslint/parser',
  parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
  plugins: ['@typescript-eslint'],
  ignorePatterns: ['dist', 'node_modules'],
  rules: {
    '@typescript-eslint/no-explicit-any': 'warn',
    '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
    // `declare global { namespace Express { ... } }` is the standard way to augment Express's
    // Request type (see middleware/auth.middleware.ts) — not the legacy organizational
    // namespace pattern this rule is meant to discourage.
    '@typescript-eslint/no-namespace': 'off',
  },
};
