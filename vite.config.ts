// vp migrate: merged .oxlintrc.json (0f0b51d990430523d114cfa42eb66b46).
import { defineConfig } from 'vite-plus';

export default defineConfig({
  fmt: {},
  lint: {
    "plugins": [
      "oxc",
      "typescript",
      "unicorn",
      "vitest"
    ],
    "categories": {
      "correctness": "warn"
    },
    "env": {
      "builtin": true,
      "browser": true,
      "node": true
    },
    "settings": {
      "import-x/parsers": {
        "espree": [
          ".js",
          ".cjs",
          ".mjs",
          ".jsx"
        ]
      },
      "import-x/resolver": {
        "node": true,
        "alias": {
          "map": [
            [
              "@",
              "./src"
            ],
            [
              "~",
              "./node_modules"
            ]
          ],
          "extensions": [
            ".js",
            ".jsx"
          ]
        }
      }
    },
    "ignorePatterns": [
      ".vscode/",
      ".yarn/",
      "dist/",
      "public/",
      "docs/",
      "pnpm-lock.yml",
      "astro.config.mjs",
      "src/pages/**/*.astro",
      "src/**/*.generated.*",
      "eslint.config.js"
    ],
    "rules": {
      "vite-plus/prefer-vite-plus-imports": "error",
      "vite-plus/vitest-matcher-types": "error"
    },
    "options": {
      "typeAware": true,
      "typeCheck": true
    },
    "jsPlugins": [
      {
        "name": "vite-plus",
        "specifier": "vite-plus/oxlint-plugin"
      }
    ]
  },
});
