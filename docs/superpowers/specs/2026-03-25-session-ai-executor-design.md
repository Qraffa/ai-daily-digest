# Session AI Executor Design

## Summary

This design changes the AI invocation path for the `ai-daily-digest` workflow without changing the core digest pipeline.

The existing digest flow remains intact:

1. Fetch RSS feeds
2. Filter by time range
3. Score articles with AI
4. Summarize top articles with AI
5. Generate highlights
6. Render Markdown output

The change is limited to how prompts are executed.

- In Skill mode (`/digest`), AI analysis should use the current agent session by default.
- In CLI mode (`scripts/digest.ts`), AI analysis should continue using the existing Gemini/OpenAI-compatible API chain.

This applies to all three AI-driven stages:

- article scoring
- article summarization
- daily highlights generation

## Goals

- Preserve current prompt content, batching semantics, and report-generation logic.
- Preserve current CLI behavior for direct script execution.
- Make Skill mode use the current agent session instead of external AI APIs by default.
- Keep the AI execution boundary explicit and easy to reason about.
- Avoid duplicating business logic between Skill mode and CLI mode.

## Non-Goals

- Rewriting scoring prompts or summary prompts
- Changing ranking formulas or category definitions
- Adding new provider-specific prompt formats
- Introducing a new network fallback path for Skill mode
- Refactoring unrelated parts of the repository

## Current State

Today, the digest script owns both the business pipeline and the AI transport layer.

The current AI path is:

- `createAIClient()` builds a client that prefers Gemini
- Gemini failure may fall back to an OpenAI-compatible API
- `scoreArticlesWithAI()`, `summarizeArticles()`, and `generateHighlights()` all call `aiClient.call(prompt)`

This works for CLI usage but couples the digest pipeline to external API execution.

## Proposed Design

### 1. Introduce an AI executor boundary

Define a single execution interface for prompt handling.

Conceptually:

```ts
interface AIExecutor {
  call(prompt: string): Promise<string>;
}
```

This interface becomes the only dependency for scoring, summarization, and highlights generation.

The core digest pipeline should depend on this interface, not on Gemini/OpenAI-specific functions.

### 2. Support two executor implementations

#### API executor

Used by CLI mode.

Behavior:

- Keeps existing Gemini-first behavior
- Keeps existing OpenAI-compatible fallback behavior
- Reuses the current request/response logic as much as possible

This preserves backward compatibility for:

- direct `bun scripts/digest.ts`
- `npx -y bun scripts/digest.ts`
- any user automation that currently depends on environment-based API access

#### Session executor

Used by Skill mode.

Behavior:

- Sends scoring, summary, and highlight prompts to the current agent session
- Does not use Gemini or OpenAI API calls as the primary path
- Returns the model output as plain text to the existing parsing/reporting pipeline

The session executor is responsible only for prompt execution. It should not own digest-specific logic.

### 3. Separate pipeline logic from execution mode

The digest workflow should be structured so the same core functions can be used from both modes.

Shared pipeline responsibilities:

- fetch feeds
- parse RSS/Atom
- filter recent articles
- batch prompts
- parse JSON results
- clamp scores
- validate categories
- apply default fallbacks
- sort and select Top N
- generate Markdown report

Mode-specific responsibilities:

- CLI mode chooses the API executor
- Skill mode chooses the session executor

### 4. Preserve batching and prompt behavior

The following behaviors should remain unchanged:

- scoring prompt text
- summary prompt text
- highlights prompt text
- scoring batch size
- summary batch size
- concurrency grouping behavior
- score aggregation formula
- default fallback values when a batch fails

This keeps output behavior stable while replacing only the transport path.

## Mode Selection Rules

### Skill mode

Triggered when the user runs `/digest` through the Skill.

Rules:

- Default executor: session executor
- Target stages: scoring, summarization, highlights
- No external AI API should be used as the default path

Skill mode should not require `GEMINI_API_KEY` or `OPENAI_API_KEY` to perform its primary AI work.

### CLI mode

Triggered when the user runs `scripts/digest.ts` directly.

Rules:

- Default executor: API executor
- Gemini remains primary when configured
- OpenAI-compatible fallback remains available when configured

CLI mode behavior should remain as close as possible to the current implementation.

## Failure Handling

### Skill mode

Session-mode failures should be visible and explicit.

Recommended behavior:

- scoring batch failure: keep current per-batch fallback values
- summary batch failure: keep current per-batch fallback values
- highlights failure: keep current empty-string fallback

But logs/messages should identify the failure source clearly, for example:

- `session scoring failed`
- `session summary failed`
- `session highlights failed`

Skill mode should not silently switch to external AI APIs unless that behavior is explicitly added later as a separate feature.

### CLI mode

Current fallback semantics remain:

- Gemini first
- OpenAI-compatible fallback if configured
- hard failure if no usable API path exists

## Repository Structure Impact

The repository should evolve toward a small shared core plus mode-specific entry points.

Recommended direction:

- keep `scripts/digest.ts` as the CLI entry point
- extract reusable digest pipeline logic into a shared module such as `scripts/digest-core.ts`
- keep Skill-facing orchestration outside the CLI-only entry path

This keeps the repository understandable:

- CLI remains easy to run
- Skill mode gains session-native execution
- core business logic stays single-sourced

## SKILL.md Changes

The Skill documentation should be updated to match the new behavior.

Changes needed:

- `/digest` should describe current-session AI analysis as the default path
- API key collection should no longer be the default requirement for Skill mode
- CLI usage documentation should remain responsible for API-driven execution
- wording should distinguish clearly between Skill mode and direct CLI mode

## README Changes

The README should be updated to explain the two execution modes:

- Skill mode: uses the current agent session by default
- CLI mode: uses Gemini/OpenAI-compatible APIs

This avoids confusing users who expect `/digest` and CLI to behave identically at the transport layer.

## Testing Strategy

The implementation plan should include tests or verification for the following:

- CLI mode still works with existing API env vars
- session executor path is selected for Skill mode
- scoring still parses batch results correctly
- summarization still parses batch results correctly
- highlights still flow into the final report
- failure fallbacks still work per stage
- mode-specific logging is understandable

Because the repository currently has no test harness, initial verification may rely on focused runtime checks and controlled prompt-execution stubs.

## Open Questions Resolved

- Should the change apply only to scoring?
  No. It applies to scoring, summarization, and highlights.

- Should CLI behavior change?
  No. CLI remains API-based.

- Should Skill mode silently fall back to API execution?
  No. Not in this design.

## Recommended Implementation Direction

Proceed with a minimal extraction that:

1. defines a reusable executor boundary
2. lifts digest business logic onto that boundary
3. preserves current CLI behavior
4. adds a session-backed Skill execution path

This is the smallest change that satisfies the new product behavior while keeping the repository maintainable.
