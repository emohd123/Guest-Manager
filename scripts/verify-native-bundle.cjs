const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../mobile');
const file = path.join(root, 'android/app/build/generated/sourcemaps/react/nativeTest/index.android.bundle.map');
const map = JSON.parse(fs.readFileSync(file, 'utf8'));
const selected = ['App.tsx', 'src/api/mobileClient.ts', 'src/api/nativeCustomer.ts', 'src/screens/NativeAccountScreen.tsx', 'src/screens/NativeMarketplaceScreen.tsx', 'src/screens/NativeEventScreen.tsx', 'src/screens/NativeConferenceScreen.tsx', 'src/screens/NativeStaffScreen.tsx', 'src/features/nativePush.ts', 'src/ui/NativePushSettings.tsx', 'src/ui/typography.tsx', 'src/ui/BrandWordmark.tsx', 'src/ui/NativeDiscoveryHeader.tsx', 'src/features/discoveryFilters.ts'];
const normalize = (value) => value.replace(/\r\n/g, '\n').trim();
selected.push('src/features/walletGroups.ts', 'src/ui/native-kit.tsx');
let failed = false;
for (const relative of selected) {
  const index = map.sources.findIndex((value) => value.replace(/\\/g, '/').endsWith(`/${relative}`) || value === relative);
  const actual = index >= 0 ? map.sourcesContent?.[index] : null;
  const matches = typeof actual === 'string' && normalize(actual) === normalize(fs.readFileSync(path.join(root, relative), 'utf8'));
  console.log(`${matches ? 'MATCH' : 'MISMATCH'} ${relative}`);
  if (!matches) failed = true;
}
process.exitCode = failed ? 1 : 0;
