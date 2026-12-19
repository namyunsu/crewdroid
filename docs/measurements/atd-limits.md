# What the google_atd images lack (T76)

Date: 2026-10-29 · raw: `atd-limits.json` · script: `node scripts/check-atd-limits.mjs --apis 31,34,36 --write` (re-check one API: `node scripts/check-atd-limits.mjs`)
Each API on a fresh crew device (profile s22, one device at a time). WebView check: the probe app's `check=webview` loads `http://10.0.2.2:<port>/` from a tiny host server (title "crewdroid webview page"). Intents: `cmd package resolve-activity --brief`; packages: `pm path`.

| | API 31 | API 34 | API 36 |
|---|---|---|---|
| WebView provider (`dumpsys webviewupdate`) | `com.android.webview` 91.0.4472.114 | `com.android.webview` 113.0.5672.136 | `com.android.webview` 133.0.6943.137 |
| App WebView renders a local page | yes (`ok title=crewdroid webview page`) | yes (`ok title=crewdroid webview page`) | yes (`ok title=crewdroid webview page`) |
| `VIEW https://example.com` resolves to | `com.android.fakesystemapp/.browser.StubBrowserActivity` | `com.android.fakesystemapp/.browser.StubBrowserActivity` | chooser: `com.android.fakesystemapp/.browser.StubBrowserActivity`, `org.chromium.webview_shell/.WebViewBrowserActivity` |
| `IMAGE_CAPTURE` resolves to | nothing | nothing | `com.android.camera2/com.android.camera.CaptureActivity` |
| `MAIN/HOME` resolves to | `com.android.fakesystemapp/.launcher.EmptyHomeActivity` | `com.android.fakesystemapp/.launcher.EmptyHomeActivity` | `com.android.fakesystemapp/.launcher.EmptyHomeActivity` |
| `SEND text/plain` resolves to | chooser: `com.android.bluetooth/.opp.BluetoothOppLauncherActivity`, `com.android.nfc/.BeamShareActivity`, `com.google.android.gms/.nearby.sharing.ShareSheetActivity` | chooser: `com.google.android.bluetooth/com.android.bluetooth.opp.BluetoothOppLauncherActivity`, `com.google.android.gms/.nearby.sharing.ShareSheetActivity` | chooser: `com.google.android.bluetooth/com.android.bluetooth.opp.BluetoothOppLauncherActivity`, `com.google.android.gms/.nearby.sharing.send.SendActivity` |
| `PICK_IMAGES` resolves to | nothing | `com.google.android.providers.media.module/com.android.providers.media.photopicker.PhotoPickerActivity` | `com.google.android.providers.media.module/com.android.providers.media.photopicker.PhotoPickerActivity` |
| `VIEW market://details` resolves to | nothing | nothing | nothing |
| `ADD_ACCOUNT_SETTINGS` resolves to | nothing | nothing | nothing |
| `com.google.android.gms` installed | yes, `/product/priv-app/PrebuiltGmsCore` 22.50.14 (190800-499278674) | yes, `/product/priv-app/PrebuiltGmsCore` 23.18.18 (190800-535401451) | yes, `/product/priv-app/PrebuiltGmsCore` 25.08.34 (260800-739221510) |
| `com.android.vending` installed | yes, `/product/app/LicenseChecker` 1.8 | yes, `/product/app/LicenseChecker` 1.8 | yes, `/product/app/LicenseChecker` 1.8 |
| `com.android.chrome` installed | no | no | no |
| Accounts on the device (`dumpsys account`) | 0 | 0 | 0 |
| Stylus / handwriting onboarding window after the first typed text (T86, `node scripts/check-stylus.mjs`; `dumpsys window` + `screen`, probe `check=form`) | none (typed text in the field, focus stays on the probe) | none (same) | none (same) |
| On-screen keyboard (2026-12-19, `ime list -a -s`; field focused in the probe `check=form`) | none installed | none installed | `com.android.inputmethod.latin`; takes no room by default, 783 px of 2340 after `env <serial> keyboard on`, taps on it type, its keys are blank in screenshots |

## WebView apps and guest RAM (2026-12-19, API 36, s24ultra, one device)

A WebView page makes 20 photos of 12 MP (canvas, JPEG, base64, IndexedDB) and is covered by the home screen twice, 5 runs; then a page that only allocates memory until Android kills it, 3 runs. Not a real app.

| | 896 MB (default) | `--ram 2048` |
|---|---|---|
| Runs in which lowmemorykiller killed the page (`com.android.webview:sandboxed_process`) | 1 of 5 | 0 of 5 |
| Mean time of the photo work | 39.6 s | 21.4 s |
| Memory the page held before it was killed | 275 / 300 / 275 MB | 1425 / 1250 / 1150 MB |
| Host RAM idle / peak | 1506 / 1605 MB | 2672 / 2758 MB |
