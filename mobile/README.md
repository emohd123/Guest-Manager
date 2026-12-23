# Events Hub Mobile (Expo)

## Quick Start

1. `cd mobile`
2. `npm install`
3. Default production API is `https://www.iticket.info`; set `EXPO_PUBLIC_API_URL` only when testing against a non-production API
4. `npm run start`

## Where things are

- `App.tsx`: opening animation, welcome slides and the main screen
- `src/screens/NativeMarketplaceScreen.tsx`: home, search, favourites and the way to every other screen
- `src/screens/NativeAccountScreen.tsx`: sign-in, account and My tickets
- `src/screens/NativeStaffScreen.tsx`: door scanner
- `src/screens/NativeOrganizerScreen.tsx`: organizer reports

## Release Profiles

- `beta`: Google Play Internal Testing and iPhone TestFlight
- `production`: public store release

Commands:

```bash
npx eas-cli build --platform android --profile beta
npx eas-cli build --platform ios --profile beta
npx eas-cli submit --platform android --profile beta
npx eas-cli submit --platform ios --profile beta
```
