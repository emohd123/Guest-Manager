const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

test('dark shared surfaces are neutral black and light mode is unchanged', () => {
  let dark = true;
  const output = {};
  const imports = {
    react: require('react'), 'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { StyleSheet: { create: value => value } },
    './typography': {}, '../features/appAppearance': { useAppAppearance: () => ({ dark }) },
  };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('mobile/src/ui/native-kit.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText, { exports: output, require: name => imports[name] });
  assert.equal(output.useNativeStyles().root.backgroundColor, '#000000');
  assert.equal(output.useNativeStyles().header.backgroundColor, '#000000');
  assert.equal(output.useNativeStyles().card.backgroundColor, '#111111');
  assert.equal(output.useNativeStyles().input.backgroundColor, '#161616');
  dark = false;
  assert.equal(output.useNativeStyles().root.backgroundColor, '#FFFFFF');
  assert.equal(output.useNativeStyles().card.backgroundColor, 'white');
});
