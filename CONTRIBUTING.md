# Contributing to Easel

Thanks for helping. A few ground rules keep the project healthy.

## Getting started

1. Fork and clone the repository.
2. `pnpm install`
3. `pnpm dev` to run the app.

## Before opening a pull request

- `pnpm format:check`, `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.
- New logic in `packages/canvas-core` comes with unit tests.
- Keep pull requests focused: one change per PR.
- Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages
  (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`).

## Originality

Easel is written from scratch. Do not contribute code, assets, icons or text copied or
decompiled from other products. Only contribute work you have the right to license under
Apache-2.0.

## Licensing of contributions

By submitting a contribution you agree that it is licensed under the Apache License 2.0
(see section 5 of the [LICENSE](LICENSE)).

## Design decisions

Large decisions are recorded in [`docs/adr`](docs/adr). If your change reverses or adds
one, add an ADR in the same pull request.

## Code of conduct

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md).
