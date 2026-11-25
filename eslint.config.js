const js = require('@eslint/js');
const vue = require('eslint-plugin-vue');
const globals = require('globals');
const prettier = require('eslint-config-prettier');
const babelParser = require('@babel/eslint-parser');
const path = require('path');

const rules = {
  'no-redeclare': ['error', { builtinGlobals: false }],
  'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
  'max-lines': ['warn', { max: 250, skipBlankLines: true, skipComments: true }],
  'max-lines-per-function': ['warn', { max: 40, skipBlankLines: true, skipComments: true }],
};

module.exports = [
  { ignores: ['**/node_modules/**', '**/dist/**', '**/dist-probe/**', '**/storage/**', '**/coverage/**'] },
  js.configs.recommended,
  ...vue.configs['flat/recommended'],
  prettier,
  {
    files: ['backend/**/*.js'],
    languageOptions: { parser: babelParser, parserOptions: { requireConfigFile: true, babelOptions: { configFile: path.join(__dirname, 'backend/babel.config.js') } }, sourceType: 'commonjs', globals: { ...globals.node, ...globals.jest } },
    rules: { ...rules, 'max-lines-per-function': 'off' },
  },
  {
    files: ['frontend/**/*.{js,vue}'],
    languageOptions: { sourceType: 'module', globals: { ...globals.browser, ...globals.node } },
    rules: { ...rules, 'vue/multi-word-component-names': 'off', 'vue/max-attributes-per-line': 'off', 'vue/singleline-html-element-content-newline': 'off', 'vue/html-self-closing': 'off', 'vue/require-default-prop': 'off', 'vue/require-prop-types': 'off', 'vue/attributes-order': 'off', 'vue/no-v-html': 'off', 'max-lines-per-function': 'off' },
  },
  { files: ['*.config.js', 'frontend/*.config.js'], languageOptions: { sourceType: 'module' } },
];
