# Releasing

How a version of this application gets from a tag to people's
machines, and how it keeps itself current once it is there.

## What a release is

Push a tag `v<version>`, where `<version>` is `app.version` in
`electrobun.config.ts`, and `.github/workflows/release.yml` builds on
six runners, because Hutch builds only for the machine it runs on:

| Platform      | Installer people download        | Signed by                           |
| ------------- | -------------------------------- | ----------------------------------- |
| macOS arm64   | `macos-arm64-<App>.dmg`          | Developer ID, notarized and stapled |
| macOS x64     | `macos-x64-<App>.dmg`            | Developer ID, notarized and stapled |
| Windows x64   | `win-x64-<App>-Setup.zip`        | Azure Artifact Signing              |
| Windows arm64 | `win-arm64-<App>-Setup.zip`      | Azure Artifact Signing              |
| Linux x64     | `linux-x64-<App>-Setup.tar.gz`   | nothing; see below                  |
| Linux arm64   | `linux-arm64-<App>-Setup.tar.gz` | nothing; see below                  |

Beside each installer are the files the updater reads:
`stable-<os>-<arch>-update.json` (and its `-v2` twin), the whole
application as `.tar.zst`, and from the second release on a `.patch`
that takes the previous release to this one.

All of it goes onto a **draft** GitHub Release, with a `SHA256SUMS`
file and a build provenance attestation for every file. Publishing the
draft is the release: installed copies look at
`/releases/latest/download`, which a draft is not, so nobody is offered
it until a person has looked at it and pressed Publish.

macOS needs 14 or later, on Apple silicon or Intel. The two Macs are
separate builds with separate installers and update feeds, made on
separate runners, because Hutch builds only for the machine it runs on;
the same Developer ID certificate and App Store Connect key sign and
notarize both.

On a **private** repository, GitHub counts a macOS runner's minutes ten
times over, so the two Mac builds are most of what a release costs. A Mac of
your own as a self-hosted runner avoids that; give its job a keychain
of its own as the workflow does, and delete it afterwards, because that
machine is not thrown away after the job.

A version with `-canary` in it (`1.2.0-canary.1`, tagged
`v1.2.0-canary.1`) builds the canary channel instead, as a prerelease.
The channels never mix: a canary install only ever updates to a newer
canary.

## Cutting one

1. Change `app.version` in `electrobun.config.ts` and commit it.
2. `git tag v<version> && git push origin v<version>`.
3. Wait for **Release** in the Actions tab. A tag that does not match
   `app.version` stops at the first job, because the updater compares
   the version in the config, not the tag.
4. Open the draft release, install the build for your machine from it,
   and publish it.

`workflow_dispatch` runs the build on all six runners with no tag and
publishes nothing, which is how to try the pipeline before the first
real release.

## Updates

`src/main/index.ts` calls `keepUpToDate` from `gesso-electrobun/desktop`.
Ten seconds after launch and every six hours after that, it asks the
release host whether this channel has something newer, downloads it in
the background (the patch when there is one, the whole archive when
there is not), and then asks the person, with the operating system's
own dialog, whether to restart into it. Later is the default answer.

On a Mac, a build signed with a Developer ID first checks the
downloaded application with `codesign` and refuses it unless it is
intact and signed by the same Apple team (`src/main/updates.ts`).
Electrobun checks that a download is whole, not who signed it, so
without this whoever could write to the release host could replace
your application with one signed by someone else.
`hutch run dev` and any build made without `RELEASE_BASE_URL` never
look.

The host is wherever `RELEASE_BASE_URL` pointed when the build was
made, and it is baked into the build. The workflow uses this
repository's GitHub Releases unless the repository variable
`RELEASE_BASE_URL` says otherwise. GitHub Releases has three limits
worth knowing before the first release, because a build made against
one host cannot be moved to another:

- It serves only a **public** repository's assets without signing in.
  An installed application cannot sign in, so a private repository
  needs another host.
- `/releases/latest` never points at a prerelease, so **canary builds
  cannot update from it**. They need a static host of their own.
- Only the latest release's files are reachable, so an install two or
  more releases behind cannot chain patches and downloads the whole
  archive instead. That works; it is only bigger.

Any static HTTPS host does better on all three (Cloudflare R2, S3, a
plain web server): upload the contents of each platform's `artifacts/`
there under the names they already have, keep the old `.patch` files,
and set `RELEASE_BASE_URL` to the directory.

## The credentials

Nothing here is in the repository, and nothing has to be: each is a
repository **secret** (Settings, Secrets and variables, Actions,
Secrets) or **variable** (the Variables tab beside it). Without them
the workflow still builds, unsigned, and a tag refuses to publish an
unsigned macOS or Windows build unless the variable `ALLOW_UNSIGNED`
allows it: `1` for both, or `windows` or `macos` for one. Until Windows
signing is set up, `windows` lets a tag publish while the Mac build is
still held to its signature.

The signature checks run on every build that had credentials, a
`workflow_dispatch` run included, so adding the secrets and running
**Release** by hand proves signing and notarization before any tag.

### macOS: Developer ID and notarization

You need a paid Apple Developer Program membership.

| Name                         | Kind     | What it is                                                                                                                           |
| ---------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `MACOS_CERTIFICATE_P12`      | secret   | A **Developer ID Application** certificate and its private key, exported from Keychain Access as a `.p12`, then `base64 -i cert.p12` |
| `MACOS_CERTIFICATE_PASSWORD` | secret   | The password you gave the `.p12` when exporting it                                                                                   |
| `APPLE_API_KEY_P8`           | secret   | An App Store Connect API key (Users and Access, Integrations, Team Keys, role Developer), the whole `AuthKey_<id>.p8` file's text    |
| `APPLE_API_KEY_ID`           | variable | That key's ID                                                                                                                        |
| `APPLE_API_ISSUER_ID`        | variable | The Issuer ID shown above the list of keys                                                                                           |

The workflow puts the certificate in a keychain of its own, finds the
`Developer ID Application: …` identity in it, and hands Electrobun
`ELECTROBUN_DEVELOPER_ID`, `ELECTROBUN_APPLEAPIKEYPATH`,
`ELECTROBUN_APPLEAPIKEY` and `ELECTROBUN_APPLEAPIISSUER`. Hutch then
signs every nested binary and the application, submits it to Apple,
staples the ticket and checks it, and stops the build if any of that
fails.

To sign on your own Mac instead, with the certificate in your login
keychain:

```sh
export ELECTROBUN_DEVELOPER_ID="Developer ID Application: Your Name (TEAMID)"
export ELECTROBUN_APPLEID=you@example.com ELECTROBUN_APPLEIDPASS=<app-specific password> ELECTROBUN_TEAMID=TEAMID
hutch run build
```

`ELECTROBUN_SKIP_NOTARIZATION=1` signs without notarizing, which is
quicker while you check the signature itself.

### Windows: Azure Artifact Signing

Electrobun calls its Windows signing experimental. It signs with
[Azure Artifact Signing](https://learn.microsoft.com/azure/artifact-signing/),
which needs a paid Azure subscription, an Artifact Signing account, a
public identity validation that has completed, a Public Trust
certificate profile, and an app registration with a federated
credential for this repository (so the workflow signs in with OIDC and
no client secret) holding the _Artifact Signing Certificate Profile
Signer_ role on the account.

| Name                                     | Kind     | What it is                                                                   |
| ---------------------------------------- | -------- | ---------------------------------------------------------------------------- |
| `ELECTROBUN_WINDOWS_CODESIGN`            | variable | `1` to sign                                                                  |
| `AZURE_CLIENT_ID`                        | variable | The app registration's client ID                                             |
| `AZURE_TENANT_ID`                        | variable | Its tenant                                                                   |
| `AZURE_SUBSCRIPTION_ID`                  | variable | The subscription the signing account is in                                   |
| `AZURE_SIGNING_ENDPOINT`                 | variable | The account's regional endpoint, such as `https://eus.codesigning.azure.net` |
| `AZURE_SIGNING_ACCOUNT_NAME`             | variable | The Artifact Signing account                                                 |
| `AZURE_SIGNING_CERTIFICATE_PROFILE_NAME` | variable | The certificate profile                                                      |

None of these is a secret: without the federated credential they let
nobody sign anything. A certificate from another authority, installed
in a Windows certificate store, works too: set `build.win.signing` to
`{ provider: 'certificateStore', certificateThumbprint: '…' }` in
`electrobun.config.ts` and build on a machine that holds it.

### Linux

Electrobun does not sign Linux builds, and no desktop checks a
signature on a `.tar.gz` anyway. What a Linux user can check is
`SHA256SUMS` and the attestation:

```sh
gh attestation verify linux-x64-<App>-Setup.tar.gz --repo <owner>/<repo>
```

## Not checked yet

This file and the workflow were written from Electrobun's
documentation and from what Mockz, a Gesso application on the same
Electrobun, ran into shipping its own installers (the ustar format on
Linux, Windows' own `tar`, the Mac team check). This template has not
yet made a release. Expect the first run to need a fix or two; these
are the parts most likely to:

- That a Cottontail main process has `Bun.spawnSync`, and that its
  `process.execPath` is inside the `.app`, which the Mac team check
  needs. Mockz's main process is Bun, not Cottontail.
- That Hutch reads `process.env` while it loads `electrobun.config.ts`.
  If it does not, signing and the release url stay off. The workflow
  checks the built application's signature on macOS and Windows after
  every tagged build, so this shows up as a failed check rather than an
  unsigned release, but the check itself guesses where Hutch leaves the
  `.app` (somewhere under `build/`) and that the Windows zip holds the
  executables to check.
- That `build.win.signing` takes the field names it is given here.
- That the x64 Artifact Signing library signs on the Windows arm64
  runner, and that `nuget` is on that runner at all.
- That the Hutch bootstrap runs on `windows-11-arm` and
  `ubuntu-24.04-arm`.
- That `release.baseUrl` accepts `/releases/latest/download` for the
  patch step on the first release, when there is no previous release
  to fetch.

## Not here

**MSI and AppImage.** Electrobun makes a DMG, a Windows setup
executable in a zip, and a Linux self-extracting installer, and its
updater replaces the application in the place its own installer put
it. An MSI or an AppImage would install somewhere the updater does not
manage, and AppImage brings an update mechanism of its own, so either
one is a second distribution with its own update story rather than a
different wrapper around this one. Electrobun can write a Flatpak
manifest (`build.linux.flatpak`), which is the nearer route to a Linux
package store.

**The Mac App Store and the Microsoft Store.** Both sign and update
for you and need sandboxing this application has not been tried
under.
