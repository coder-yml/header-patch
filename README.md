# Header Patch

[中文说明](README.zh-CN.md)

Header Patch is a small Manifest V3 extension for Chrome and Edge that sets or overwrites request headers. Rules are saved locally and applied immediately.

<p align="center">
  <img src="docs/images/header-patch-example.png" alt="Header Patch extension example" width="760">
</p>

## Features

- Set request headers for HTTP and HTTPS resources.
- Enable or pause individual rules or all rules at once.
- Turning on the master switch starts a 30-minute auto-off timer by default. Use the clock beside the switch to change the duration or restart the countdown.
- Keep matching keys together and collapsed from the second rule onward, with the active rule visible.
- Keep matching keys mutually exclusive: enabling one disables the others without changing saved order.
- Duplicate, delete, drag, and keyboard-reorder individual rules or complete groups.
- Import `Key Value`, `Key=Value`, `Key:Value`, or alternating Key/Value lines.
- Select rules and copy an export in `Key=Value` format without extra clipboard permissions.
- Show the number of active rules in the popup and toolbar badge.
- Follow the browser language initially and allow a persistent English/Simplified Chinese switch.
- Store all configuration in the browser without analytics or a remote service.

## Install from source

Requirements: Node.js 20.19 or newer and npm.

```bash
npm ci
npm run verify
```

Then open `chrome://extensions` or `edge://extensions`, enable developer mode, choose **Load unpacked**, and select the generated `dist` directory.

For a ready-to-install archive, download the ZIP from the project's GitHub Releases page, extract it, and load the extracted directory.

## Development

```bash
npm run dev
```

The regular web preview uses `localStorage`. Request headers are modified only when the project is loaded as a browser extension.

Run all static checks, unit tests, and the production build:

```bash
npm run verify
```

Run the isolated browser regression after building:

```bash
npm run test:e2e
```

The browser test starts its own localhost server and an isolated Chrome profile with external name resolution blocked. Set `BROWSER_PATH` when the browser executable is not in a standard location. It never needs an external test site.

Version tags create a verified ZIP and GitHub Release. After the first manual Edge submission is in the store, the same workflow can also submit updates through the Edge Add-ons API. See [Automated Microsoft Edge updates](docs/edge-publishing.md).

## Permissions

Header Patch requests `storage`, `declarativeNetRequestWithHostAccess`, `alarms`, and `<all_urls>` host access. The `alarms` permission lets the timer run after the popup closes. Broad host access is required because user-defined request-header rules may target any HTTP or HTTPS page the user visits. Export uses a user-initiated copy operation and does not request clipboard permission. The extension does not include telemetry, analytics, or remote API calls.

Header values can contain sensitive information. Add only values you understand and trust, and remove rules when they are no longer needed. See [PRIVACY.md](PRIVACY.md) for details.

## Project files

- `src/` contains the popup, state, validation, storage, and background worker code.
- `public/` contains the Manifest, locale catalogs, and runtime icons.
- `tests/` contains unit, build, localization, and isolated browser tests.

## License

[MIT](LICENSE)
