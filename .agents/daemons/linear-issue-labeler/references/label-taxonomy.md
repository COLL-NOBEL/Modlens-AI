# Modlens label taxonomy

This taxonomy is adapted from current repository label conventions and should be treated as version `2026-05-27` until the team provides a Linear-native update.

## Required label families

Each open issue should have exactly one label from the `type` family:

- `bug`
- `enhancement`
- `documentation`
- `question`

## Optional routing labels

These labels are optional and can coexist with any `type` label:

- `help wanted`
- `good first issue`

## Restricted labels

These labels are not auto-added by this daemon and should only be proposed in a repair comment when relevant:

- `dependencies`
- `javascript`
- `duplicate`
- `invalid`
- `wontfix`

## Deprecated labels

No deprecated labels are currently defined.

## Automatic add policy

Allowed automatic additions are limited to the `type` family labels:

- `bug`
- `enhancement`
- `documentation`
- `question`

The daemon must not auto-add optional routing labels or restricted labels.

## Removal policy

The daemon must not remove labels automatically.

When existing labels conflict with this taxonomy, the daemon posts one repair proposal comment and leaves labels unchanged.
