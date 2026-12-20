# Repository guidance

This project provides a Home Assistant voice recorder integration and Lovelace card. Follow the existing Python and JavaScript conventions and keep changes focused on the requested issue.

## Development

- Preserve compatibility with existing card configurations and supported Home Assistant versions.
- Keep user-facing documentation in README.md and README-zh-TW.md consistent when options change.
- Contributors should test their changes locally and include the results in the PR. Contributors may design the checks themselves or use an LLM. The choice of tools and methods is up to them.

## Code review rules

- Check Home Assistant API and frontend component compatibility.
- Check async operations for blocking calls, resource cleanup, and task cancellation.
- Check entity lifecycle, coordinator updates where applicable, and compatibility with existing configurations.
- Check for memory leaks and unnecessary listeners, including cleanup when a card is removed.
- Verify error handling and config entry migration when relevant.
- Report only regressions introduced by the PR that can be supported by evidence. Keep speculative concerns separate from confirmed bugs.
- For each finding, include the file path, line number, severity, and a reproduction scenario.

## Pull requests

- Explain the change and reference the relevant GitHub issues.
- Use `Fixes #123` only when the PR fully resolves that issue. Use `Related to #123` for partial or related work.
- Include local test results for the changes and disclose any limitations.
