# Incremental Tailwind migration

Run from the repository root with Node 24 and the locked npm dependencies.

```sh
npm run migrate:tailwind -- analyze
npm run migrate:tailwind -- migrate src/views --dry-run
npm run migrate:tailwind -- migrate src/views/Projects.tsx
npm run build
npm run migrate:tailwind -- verify src/views/Projects.tsx --built
node --test scripts/tailwind/migrate.test.mjs
```

The default target is all TSX files in `src`. Folder and file targets still read the whole stylesheet and scan the source tree and tests for class references. Use `npm run --silent migrate:tailwind -- analyze --json` for the declaration inventory. Use `migrate <target> --json --dry-run` for per-element decisions, component boundaries and blockers.

## Review cycle

The first write saves the original TSX and stylesheet in `node_modules/.cache/tailwind-migration`. Adjust the conversion rules, then use `migrate <same target> --replay --dry-run` to preview the original input again. Drop `--dry-run` to regenerate. Replay checks that the last output and the stylesheet are unchanged. An ordinary repeat should produce no diff. Use `restore <same target>` to restore the original input if the generated files are still unchanged. The cache is local and disposable, so keep the original sources in Git.

A reported blocker stops the whole batch before writing. Dynamic classes, spread attributes, selectors across siblings and unsupported queries may require additional compiler work. Imported components use their own defaults when the migrated parent loses an ancestor selector. The report lists these boundaries for review. The scanner recognizes literal selectors in common DOM and Playwright methods. It cannot prove the absence of dynamically assembled references.

## Conversion policy

- Parse TSX with Babel, CSS with PostCSS and selectors with postcss-selector-parser. Resolve static matches in specificity and source order within each variant.
- Derive single-property utilities, spacing and theme scales from the pinned Tailwind compiler. Validate and order the final classes with the same design system. Upgrade its unstable API together with the tests.
- Use the traditional Tailwind spacing scale, nearest font sizes and radii, a shared palette mapping and default breakpoints. These are design changes. Check responsive layouts and interactions in addition to `verify`, which checks utility validity and repeatability.
- Utilities use standard unprefixed names. During the pilot the converter registers each migrated file with `@source` to keep unmigrated files out of Tailwind scanning. Production verification checks the utilities layer for collisions with application CSS. The app retains its existing resets and imports only the theme and utilities. The root uses the browser font size for rem spacing while the body keeps the original text size.
- Convert centered gutters to capped widths and padding, font stacks to default families, and repeated vertical lines to flex tracks driven by the original variable. Unsupported declarations block the batch.

Both migration and verification parse the entire output and check every class against the stock Tailwind compiler. Mixed class lists, application-defined overrides, arbitrary values and unresolved runtime hooks block the operation.

The tool does not finalize the stylesheet automatically. Enabling Preflight and switching to the single Tailwind import require all remaining views, shared hooks and retained declarations to be resolved first.

Spacing rounds to the closest approved step with ties going up. A single pixel uses the native pixel utility. Centered layouts use named container widths. The converter blocks changes larger than 10% or one pixel, whichever tolerance is greater. Verification checks numeric spacing utilities even inside variants.

## Color roles

Declare only used `--color-*` roles in the stylesheet's Tailwind theme. The default color namespace is cleared. The converter maps legacy input values to roles by property and state, validates generated classes against that restricted theme, and checks JSX paint attributes and inline styles. Data properties such as a user-selected layer color remain dynamic. The prebuild check revisits all registered files and rejects unused tokens. Unmigrated components remain outside this check.

## Repository color inventory

Run `npm run colors:check` to verify the checked-in `colors.lock.json` before building. It records the CSS definitions, layer palette, color mixes, literal values and their counts per file, plus PNG pixel counts and file hashes. The inventory includes test fixtures and migration inputs. Git-ignored outputs and local exports are excluded.

To review an intentional palette change, run `node scripts/color-inventory.mjs --json` and compare the result with the lock. Keep new UI literals in semantic CSS variables. Review any new literal outside those definitions before updating the lock. The build never rewrites it. Use `node scripts/color-inventory.mjs --pixels` for individual PNG colors and frequencies.

Saved projects keep their existing color data. The lock covers the bundled palette and static source, not values supplied at runtime by users or imported projects.
