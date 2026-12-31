# Tailwind migration and verification

Use Node 24 and the locked npm dependencies. Run commands from the repository root.

```sh
npm run build
npm run migrate:tailwind -- verify --built
node --test scripts/tailwind/migrate.test.mjs
npm test
```

The application scans all TSX in src. The prebuild check validates static class lists, forwarded className defaults and template prefixes against the pinned Tailwind compiler. It rejects application-defined CSS classes, bracket syntax, palette utilities, undeclared roles and off-scale spacing or opacity. Production verification checks the utilities layer for each emitted class. Group and peer markers have no declarations of their own.

The stylesheet imports theme and utilities separately to retain native control behavior without Preflight. Base rules provide document defaults and geometry driven by application data. The states layer handles interactions that cross component boundaries, browser-specific controls, dynamic instrument colors and effects. Width queries use Tailwind breakpoints. Height, container and input-device queries handle short windows, timeline labels and touch devices.

## Reproducing the conversion

```sh
npm run migrate:tailwind -- analyze
npm run migrate:tailwind -- migrate src/views/Projects.tsx --dry-run
npm run migrate:tailwind -- workspace --dry-run
npm run migrate:tailwind -- workspace
```

Use the incremental migrate command on an original file or directory with class-based CSS. It reports unsupported selectors, runtime hooks and dynamic expressions before writing. Its local snapshot under node_modules/.cache/tailwind-migration supports restore and migrate --replay for an unchanged scope.

The workspace command runs the coordinated conversion on the remaining class-based CSS, TSX and test selectors. Start from a clean committed input. The workspace pass skips files registered by the incremental converter. It resolves static selectors, conditional states, forwarded props, shared defaults and DOM hooks together. The dry run reports totals without writing files. Review the Git diff and run the checks above. Use Git for rollback of a workspace conversion.

After conversion the workspace command validates the result without editing it. File and directory arguments still work with verify. The converter checks utility validity and repeatability. It cannot prove pixel equivalence or resolve every dynamically constructed selector.

## Colors

The theme exposes 14 semantic UI roles. Only their definitions reference Tailwind's base palette. The restricted compiler used for class validation clears the default color namespace. The eight instrument colors stay in the model for saved projects and illustrations.

Run `npm run colors:check` to verify the checked-in inventory. It covers CSS variables, layer colors, mixes, literal counts per file, test fixtures, migration inputs and PNG pixel counts and hashes. Imported project data and runtime user values are outside this static check.

For intentional changes, compare `node scripts/color-inventory.mjs --json` with the lock before replacing it. The build never rewrites the lock. Use `node scripts/color-inventory.mjs --pixels` to inspect PNG colors and frequencies.

## Refining scoped styles

Run `npm run migrate:tailwind -- refine --dry-run` after the workspace pass to list proposed changes. Run `npm run migrate:tailwind -- refine` on a clean working tree to apply them. This pass uses the current TSX and CSS files, without a local replay snapshot.

The pass follows static component roots, converts supported declarations and state variants, and keeps selectors used by application code and tests. Inspect the diff for cascade changes, particularly at component boundaries. Browser-specific controls, content-dependent geometry, animation and instrument paint can still require scoped rules. Review the color inventory diff if a conversion retires an explicit mix. Repeat the dry run to check that no further edits are proposed.
