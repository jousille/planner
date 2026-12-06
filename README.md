# INAMORA Planner

Shared product repository for Web/PWA and future Android APK.

- `develop`: development and staging.
- `main`: stable releases.
- Proposed staging URL: https://jousille.github.io/planner/ (Pages availability depends on repository visibility and plan).
- Production target: https://planner.inamora.ru/ on Timeweb; deploy only approved releases.

## Safety
- License API: https://license.inamora.ru/api/; use dedicated test licenses until environment isolation is implemented.
- Personal records remain local. Never commit real backups, license codes or secrets.
- Preserve existing local storage key prefixes for compatibility. Changing the hosting origin requires export/import; verify backups before migration.
- Service worker scope is relative to the deployed application directory. Cache names are scoped to that directory.
- Android integration and production migration are pending.

Run regression tests: `node --test tests/*.test.cjs`.
