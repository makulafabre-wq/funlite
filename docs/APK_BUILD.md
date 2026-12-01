# Build an Android APK

The repository is an Expo native app. EAS Build creates the installable Android APK; no APK is checked into the repository.

## One-time setup

1. Install Node.js 20 or newer and run `npm install`.
2. Install EAS CLI (`npm install --global eas-cli`) and sign in with `eas login`.
3. Connect this app to your Expo account from the project directory:

   ```sh
   eas build:configure
   ```

   If prompted to create or link an EAS project, choose the Expo account that should own the builds. This step writes the project ID to Expo config; commit that generated change if you want other developers to use the same project.
4. In the Expo project settings, add the app's public runtime variables for the build environment:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY`
   - `EXPO_PUBLIC_UPLOAD_TICKET_URL` (optional; required for posting videos)

   Use only the Supabase publishable/anon key in the mobile app. Never add a Supabase service-role key or Bunny API key to the app or `EXPO_PUBLIC_*` variables. Bunny credentials belong only in the secure ticket service.

## Build and download

From the repository root:

```sh
npm install
eas build --platform android --profile preview
```

EAS prompts to create Android signing credentials if needed. When the cloud build finishes, open the URL printed by EAS (or the build in your Expo dashboard) and download the `.apk`. Install it on an Android device by opening the downloaded APK and approving installation from that source. For a connected device with Android platform tools installed, use `adb install path/to/app.apk`.

The `preview` profile in `eas.json` is configured for an installable APK. The `production` profile creates an Android App Bundle (`.aab`) for Google Play, not a directly installable APK.

## Local smoke check

Before submitting a cloud build, run:

```sh
npm run typecheck
npx expo-doctor
```

The EAS service must be linked to an Expo account and project, and the required backend environment values must be set by the project owner. Those account settings cannot be supplied by this repository alone.
