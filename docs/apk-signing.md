# APK signing — ملفّي

The app has **one signing certificate for its whole life**. Android installs an update only
when it carries the same certificate as the copy already on the phone (or a v3 rotation
lineage signed by the old key, which needs the old private key). A build with a different
certificate is not an update at all: everyone has to uninstall first. That has already
happened three times, and `tools/check-signing.sh` exists so it cannot happen quietly again.

## The certificate in use

```
SHA-256  95:BE:15:1C:43:63:4B:DF:3F:B9:FB:8B:5D:4E:A7:3D:3A:09:46:2B:F3:AD:B4:7D:12:E0:E1:24:EB:21:50:E5
alias    malaffi          PKCS12, RSA 2048, SHA256withRSA, valid to 2053
since    1.4, versionCode 24, built 2026-12-22 — the 1.3 key, recovered and backed up
```

This is the key that signed 1.3 and, again, the real 1.4 (versionCode 24). It installs over 1.3
with no uninstall. The build that briefly sat on versionCode 23 used a different, newer key and
was withdrawn: it could not install over anyone's 1.3 copy without an uninstall first.

`tools/expected-signing-cert.txt` holds that fingerprint. It is the reference every build
is checked against.

## Where the key lives

- **Keystore:** Mido's Google Drive, file `malaffi-upload.jks`
  (id `1toS60mqbW7egKUvhv_Kbop17umya1XEx`), private to ahmedelashrey996@gmail.com. This is the
  key the app is signed with (the 1.3 key). It was found intact in the build sandbox on
  2026-12-22 after being reported lost, and backed up the same day.
- **Password:** the Instinct vault, entry `Malaffi APK signing key`.
- **Second copy:** `/workspace/malaffi-signing/` in the build sandbox — keystore, `password.txt`
  (mode 600) and a README. It sits outside the repo and outside `/downloads`, which is scratch.
- The retired 1.4-era key (`DE:4B:6C:…:0C:84`) is in Drive as `malaffi-signing-key.keystore`
  (id `1yYQELaX6PkLN7-c8CewuIQaUDiFmlUmK`). It is **not** the app's certificate and must not
  sign a build; it only ever signed the withdrawn versionCode 23.
- The older 1.2 key is also in Drive, in the folder «ملفي - المصدر» as `malaffi-release.jks`
  with `README-signing-key.txt`. It is **not** the key in use and cannot sign anything
  installable today; it is kept only so it is never lost.

## Before publishing any build

```bash
tools/check-signing.sh app.apk          # must print OK
tools/release-apk.sh app.apk 1.5        # runs the same check, then puts the APK in the repo
```

If the check fails, **do not publish**. Do not generate a keystore to get past it. Go and
download the one above. `tools/release-apk.sh` refuses to copy the file until the check
passes, so publishing cannot skip it.

The page inside the APK must come from the same commit as the site and carry the same
build stamp — run `tools/stamp.sh` and `node tests/run.mjs` before either of the above.

## Backup

- Download the keystore from Drive on the build machine; **never commit it** and never put
  it in the repo or on the site. Anyone holding it could sign an update that installs over
  the app.
- Keep **two copies**: the Drive file, and a second one Mido holds himself (a password
  manager, or a USB stick). One copy is how the first two keys were lost. Right now there
  are three: the Drive file, the vault entry for the password, and `/workspace/malaffi-signing/`
  on the build machine.
- The password stays in the vault, not in a file sitting next to the keystore.

## If the key is genuinely lost

Say it out loud before shipping anything. Then: every user uninstalls once, the new build
goes out, and the new certificate's fingerprint replaces the one in
`tools/expected-signing-cert.txt` **in the same commit as that build**, with its version and
date in the header. That file is never edited just to make a build pass.

## History

| version | built | certificate SHA-256 | what happened |
| --- | --- | --- | --- |
| 1.1 | 2026-12-11 | `1E:42:5F:D5:1D:B4:19:B1:59:94:05:0C:82:55:A8:83:3C:3B:81:0E:57:9E:A9:B9:E5:FD:23:AE:53:80:AD:92` | made in a sandbox, never saved |
| 1.2 | 2026-12-13 | `33:03:03:3C:7C:56:99:01:FF:90:2D:6C:01:56:8B:BF:98:41:3B:43:64:AC:17:02:31:B3:F7:18:FE:A2:97:CA` | new key; 1.1 users had to uninstall. Saved to Drive with a README. |
| 1.3 | 2026-12-19 | `95:BE:15:1C:43:63:4B:DF:3F:B9:FB:8B:5D:4E:A7:3D:3A:09:46:2B:F3:AD:B4:7D:12:E0:E1:24:EB:21:50:E5` | a new key generated at 07:12 while the app was rebuilt as a real Android project; believed lost on 2026-12-22, then found intact in the sandbox and backed up. 1.2 users had to uninstall. |
| 1.4 (vc23) | 2026-12-22 | `DE:4B:6C:89:10:A1:2D:68:8E:D3:2B:FA:97:F5:C1:17:7A:1F:48:0D:8C:24:D2:87:4E:CB:9B:95:03:1B:0C:84` | the wrong-key build: made on a new key because 1.3's was believed lost. It cannot install over 1.3 without an uninstall, so it was withdrawn the same day. |
| 1.4 (vc24) | 2026-12-22 | `95:BE:15:1C:43:63:4B:DF:3F:B9:FB:8B:5D:4E:A7:3D:3A:09:46:2B:F3:AD:B4:7D:12:E0:E1:24:EB:21:50:E5` | the real 1.4: the 1.3 key was found in the sandbox and backed up to Drive, the vault and `/workspace`, and the build was re-signed with it. Installs over 1.3 with no uninstall. |
