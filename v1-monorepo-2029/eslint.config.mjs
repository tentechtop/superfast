import tseslint from 'typescript-eslint';

export default tseslint.config({ ignores: ['**/generated/**'] }, ...tseslint.configs.recommended, {
  files: ['**/*.ts', '**/*.tsx'],
  rules: {
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/consistent-type-imports': 'error',
  },
});
