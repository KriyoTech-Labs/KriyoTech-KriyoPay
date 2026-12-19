# Mantis migration

The integration branch starts at `362ebd8991da9bbca048d71a74d284da8f2b06c5`. The frontend had 131 App Router page files at that revision. Git reported pending changes in the backend and temporary verification directories and a clean frontend worktree.

## Upstream and compatibility

The source in `src/mantis` is adapted from the MIT-licensed Next.js edition of [Mantis Free v2.2.0](https://github.com/codedthemes/mantis-free-react-admin-template/tree/v2.2.0) at commit `4384bce3f3ab9e1d18548877ff6728f10db375fb`. The upstream license is preserved in `src/mantis/LICENSE`. The reference checkout is outside this repository.

The tagged template packages Next.js 16, React 19, and Material UI 7. KriyoConnect uses Next.js 14, React 18, and Material UI 9. The compatible theme, card, app bar, drawer, navigation item, and authentication backdrop source is ported to TypeScript and the installed MUI APIs. The application retains its existing App Router cache provider, npm lockfile, routing, locale handling, and semantic finance colors. The upstream demo routes, starter authentication, and chart data are outside the integration.

## Baseline checks

| Check                    | Result before migration                                                                                                                |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Production build         | Webpack could not create a Next.js output directory under the sandbox.                                                                 |
| Lint and type-check      | Admin coupon, dunning, and feature-flag pages contained syntax errors. Lint also reported unresolved symbols in security and webhooks. |
| Unit and component tests | 100 passed and 9 failed across 48 files.                                                                                               |

## Implemented

- Connected the upstream typography, shadows, and component override architecture to the shared MUI provider.
- Applied adapted Mantis app bars, drawers, and navigation items to the workspace and staff shells while preserving their existing access checks and route maps.
- Applied Mantis cards to shared product surfaces, overview sections, and the identity frame. Connected identity feedback, submit actions, and password entry to MUI.
- Replaced shared button, badge, dialog, input, table, tabs, switch, separator, label, and skeleton implementations with MUI equivalents. Migrated the vehicle selects and administrative details drawer.
- Repaired the five admin pages reported by the baseline checks, including coupon and dunning confirmation state and webhook form typing.

## Coverage status

The shared foundation changes reach all routes that mount the root provider. Route coverage also requires reviewing each page's own controls, responsive layout, and API-backed workflows. Existing route files include workspace, fleet, staff, authentication, driver, public, and token-based portal screens. Keep the legacy style dependencies installed until the remaining consumers and their replacements have been verified.
