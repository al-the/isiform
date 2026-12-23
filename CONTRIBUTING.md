# Contributing to isiform

Thank you for your interest in contributing to **isiform**! We welcome bug reports, feature proposals, documentation improvements, accessibility enhancements, and pull requests.

## Getting Started

1. Fork the repository and create a branch from `main`:
   ```bash
   git checkout -b feat/your-feature-name
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run tests and verify the production build before opening a pull request:
   ```bash
   npm test
   npm run build
   npm run lint:rules
   ```

## Guidelines

- **Keep `shared/engine.js` isomorphic**: Never import browser-only APIs (`window`, `document`) or Node-only built-ins into `shared/` so the engine runs identically in both the browser and Express server.
- **Write tests for engine changes**: Add unit test coverage in `shared/engine.test.js` whenever adding block types, logic operators, or validation rules.
- **Maintain accessibility & mobile ergonomics**: Ensure interactive controls support keyboard navigation and comfortable touch targets (`>= 40px`).
- **Protect user privacy**: Never log plaintext responses, private decryption keys, or credentials.
- **Keep pull requests focused**: Submit one logical change per PR with a clear description and screenshots for UI updates.

## License

By contributing to isiform, you agree that your contributions will be licensed under the [MIT License](LICENSE).
