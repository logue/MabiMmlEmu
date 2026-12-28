// vp migrate: merged .oxlintrc.json (0f0b51d990430523d114cfa42eb66b46).
import { defineConfig } from 'vite-plus';

export default defineConfig({
  // .prettierrc.ymlと同じ設定
  fmt: {
    printWidth: 80,
    singleQuote: true,
    trailingComma: 'es5',
    arrowParens: 'avoid',
    htmlWhitespaceSensitivity: 'ignore',
  },
  test: {
    environment: 'happy-dom',
    include: ['tests/**/*.test.ts'],
  },
  lint: {
    plugins: ['oxc', 'typescript', 'unicorn', 'vitest'],
    categories: {
      correctness: 'warn',
    },
    env: {
      builtin: true,
      browser: true,
      node: true,
    },
    settings: {
      'import-x/parsers': {
        espree: ['.js', '.cjs', '.mjs', '.jsx'],
      },
      'import-x/resolver': {
        node: true,
        alias: {
          map: [
            ['@', './src'],
            ['~', './node_modules'],
          ],
          extensions: ['.ts', '.js'],
        },
      },
    },
    ignorePatterns: [
      '.vscode/',
      '.yarn/',
      'dist/',
      'public/',
      'docs/',
      'pnpm-lock.yml',
      'astro.config.ts',
      'src/pages/**/*.astro',
      'src/**/*.generated.*',
      'eslint.config.js',
    ],
    rules: {
      'vite-plus/prefer-vite-plus-imports': 'error',
      'vite-plus/vitest-matcher-types': 'error',
    },
    overrides: [
      {
        files: ['tests/**/*.ts'],
        rules: {
          // モックの型は、実装や使用箇所から推論できるため省略する
          'vitest/require-mock-type-parameters': 'off',
        },
      },
    ],
    options: {
      typeAware: true,
      typeCheck: true,
    },
    jsPlugins: [
      {
        name: 'vite-plus',
        specifier: 'vite-plus/oxlint-plugin',
      },
    ],
  },
});
