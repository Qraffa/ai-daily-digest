# Session AI Executor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `/digest` use the current agent session for scoring, summarization, and highlights while preserving the existing CLI API-based execution path.

**Architecture:** Extract the digest pipeline so it depends on a small `AIExecutor` interface instead of directly owning provider-specific transport logic. Keep the existing CLI entry point and Gemini/OpenAI-compatible fallback path, then add a Skill-oriented session executor path that reuses the same prompts, batching, parsing, and report generation.

**Tech Stack:** TypeScript, Bun runtime, built-in `fetch`, Markdown docs, Bun test

---

## File Map

### Existing files to modify

- `scripts/digest.ts`
  Current single-file CLI implementation. Reduce it to CLI entry responsibilities plus API executor wiring, or keep it as the entry point that imports shared logic.
- `README.md`
  Update usage docs to explain Skill mode vs CLI mode.
- `SKILL.md`
  Update `/digest` behavior to state that Skill mode uses the current agent session by default and API keys are no longer the primary path there.

### New files to create

- `scripts/digest-core.ts`
  Shared digest pipeline and prompt-building logic that both CLI mode and Skill mode can reuse.
- `scripts/digest-executors.ts`
  Executor interface plus API-backed executor implementation.
- `scripts/digest-session.ts`
  Session-oriented entry or adapter for Skill mode orchestration.
- `tests/digest-core.test.ts`
  Tests for scoring/summarization/highlights behavior with stub executors.
- `tests/digest-executors.test.ts`
  Tests for API executor selection/fallback behavior.

### Notes on boundaries

- Keep prompt text in one place only.
- Keep transport logic out of the shared pipeline.
- Do not duplicate scoring/summarization/highlights logic between Skill mode and CLI mode.

---

### Task 1: Lock in a test harness for extracted digest logic

**Files:**
- Create: `tests/digest-core.test.ts`
- Modify: `scripts/digest.ts`

- [ ] **Step 1: Write the first failing test for executor-driven scoring**

```ts
import { describe, expect, test } from "bun:test";
import { scoreArticlesWithAI } from "../scripts/digest-core";

describe("scoreArticlesWithAI", () => {
  test("uses executor output and maps results by article index", async () => {
    const articles = [
      {
        title: "A",
        link: "https://example.com/a",
        pubDate: new Date("2026-03-25T00:00:00Z"),
        description: "Article A",
        sourceName: "feed-a",
        sourceUrl: "https://example.com",
      },
    ];

    const executor = {
      async call() {
        return JSON.stringify({
          results: [
            {
              index: 0,
              relevance: 8,
              quality: 7,
              timeliness: 9,
              category: "engineering",
              keywords: ["TypeScript", "RSS"],
            },
          ],
        });
      },
    };

    const result = await scoreArticlesWithAI(articles, executor);
    expect(result.get(0)?.category).toBe("engineering");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `bun test tests/digest-core.test.ts`
Expected: FAIL because `scripts/digest-core.ts` does not exist yet or the export is missing.

- [ ] **Step 3: Extract the minimum shared exports needed for the test**

Move or copy only the smallest set of types/functions into `scripts/digest-core.ts`:

- `Article`
- `CategoryId`
- `buildScoringPrompt()`
- `parseJsonResponse()`
- `scoreArticlesWithAI()`

Keep signatures executor-based:

```ts
export interface AIExecutor {
  call(prompt: string): Promise<string>;
}
```

- [ ] **Step 4: Re-run the test and make it pass**

Run: `bun test tests/digest-core.test.ts`
Expected: PASS

- [ ] **Step 5: Commit the extraction checkpoint**

```bash
git add scripts/digest-core.ts tests/digest-core.test.ts scripts/digest.ts
git commit -m "refactor: extract digest scoring core"
```

---

### Task 2: Extract the full shared digest pipeline behind `AIExecutor`

**Files:**
- Modify: `scripts/digest-core.ts`
- Modify: `scripts/digest.ts`
- Test: `tests/digest-core.test.ts`

- [ ] **Step 1: Write failing tests for summary and highlights stages**

Add tests that verify:

- summarization calls the executor and parses `titleZh`, `summary`, `reason`
- highlights use the executor output as plain text
- failed executor calls still trigger current fallbacks

Test sketch:

```ts
test("summarizeArticles falls back when executor throws", async () => {
  const executor = {
    async call() {
      throw new Error("session failed");
    },
  };

  const result = await summarizeArticles(input, executor, "zh");
  expect(result.get(0)?.titleZh).toBe(input[0].title);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test tests/digest-core.test.ts`
Expected: FAIL because summary/highlights exports or fallback behavior are not fully extracted yet.

- [ ] **Step 3: Move the remaining shared business logic into `scripts/digest-core.ts`**

Extract and export:

- `buildSummaryPrompt()`
- `summarizeArticles()`
- `generateHighlights()`
- report helpers and `generateDigestReport()`
- any shared types needed by both entry paths

Keep unchanged:

- prompt text
- batch sizing
- concurrency grouping
- score formula
- fallback values

- [ ] **Step 4: Shrink `scripts/digest.ts` into a CLI-oriented entry point**

After extraction, `scripts/digest.ts` should mostly:

- parse CLI args
- read env vars
- create API executor
- call shared pipeline functions
- write output

- [ ] **Step 5: Re-run the focused tests**

Run: `bun test tests/digest-core.test.ts`
Expected: PASS

- [ ] **Step 6: Commit the shared-core checkpoint**

```bash
git add scripts/digest-core.ts scripts/digest.ts tests/digest-core.test.ts
git commit -m "refactor: share digest pipeline through AI executor"
```

---

### Task 3: Keep the existing API transport path as an explicit executor

**Files:**
- Create: `scripts/digest-executors.ts`
- Create: `tests/digest-executors.test.ts`
- Modify: `scripts/digest.ts`

- [ ] **Step 1: Write failing tests for API executor behavior**

Cover:

- Gemini is used first when configured
- OpenAI-compatible fallback is used after Gemini failure
- OpenAI-compatible mode works directly when Gemini is absent

Test sketch:

```ts
test("api executor disables Gemini after fallback", async () => {
  // stub underlying transport functions and assert fallback state
});
```

- [ ] **Step 2: Run the executor tests to verify they fail**

Run: `bun test tests/digest-executors.test.ts`
Expected: FAIL because the executor module is not extracted yet.

- [ ] **Step 3: Move provider-specific logic into `scripts/digest-executors.ts`**

Extract:

- `callGemini()`
- `callOpenAICompatible()`
- `inferOpenAIModel()`
- `createApiExecutor()` or equivalent

Keep behavior unchanged from the current implementation.

- [ ] **Step 4: Wire the CLI entry to the extracted API executor**

`scripts/digest.ts` should import the new executor factory instead of owning provider logic inline.

- [ ] **Step 5: Run the executor tests**

Run: `bun test tests/digest-executors.test.ts`
Expected: PASS

- [ ] **Step 6: Run the core tests as a regression check**

Run: `bun test tests/digest-core.test.ts tests/digest-executors.test.ts`
Expected: PASS

- [ ] **Step 7: Commit the executor extraction**

```bash
git add scripts/digest-executors.ts scripts/digest.ts tests/digest-executors.test.ts tests/digest-core.test.ts
git commit -m "refactor: extract digest API executor"
```

---

### Task 4: Add a session executor path for Skill mode

**Files:**
- Create: `scripts/digest-session.ts`
- Modify: `SKILL.md`
- Test: `tests/digest-core.test.ts`

- [ ] **Step 1: Write failing tests for session-mode wiring**

Add tests that verify:

- a session executor can satisfy scoring/summarization/highlights through the same shared pipeline
- session failures keep existing batch-level fallbacks
- error messages identify session-specific failure sources

Test sketch:

```ts
test("shared pipeline accepts a session executor", async () => {
  const prompts: string[] = [];
  const executor = {
    async call(prompt: string) {
      prompts.push(prompt);
      return JSON.stringify({ results: [] });
    },
  };

  await scoreArticlesWithAI(articles, executor);
  expect(prompts).toHaveLength(1);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `bun test tests/digest-core.test.ts`
Expected: FAIL because session-mode logging or adapter wiring does not exist yet.

- [ ] **Step 3: Implement the session-oriented adapter**

Create `scripts/digest-session.ts` with responsibilities limited to:

- accepting digest parameters from Skill mode
- creating a session-backed executor
- calling the shared digest pipeline
- surfacing Skill-friendly results

Do not copy prompt-building or ranking logic into this file.

- [ ] **Step 4: Update `SKILL.md` to match the new default behavior**

Revise the interaction flow to say:

- `/digest` uses the current agent session by default
- API key collection is no longer the default first path in Skill mode
- CLI remains the documented API-based path

- [ ] **Step 5: Run the core tests again**

Run: `bun test tests/digest-core.test.ts`
Expected: PASS

- [ ] **Step 6: Commit the Skill-mode path**

```bash
git add scripts/digest-session.ts SKILL.md tests/digest-core.test.ts
git commit -m "feat: add session-backed digest skill mode"
```

---

### Task 5: Refresh user-facing docs and do end-to-end verification

**Files:**
- Modify: `README.md`
- Modify: `SKILL.md`
- Modify: `scripts/digest.ts`
- Modify: `scripts/digest-session.ts`

- [ ] **Step 1: Write a small doc-focused verification checklist**

Confirm the docs explain:

- Skill mode uses the current agent session
- CLI mode uses Gemini/OpenAI-compatible APIs
- the two paths share the same digest logic but different AI transports

- [ ] **Step 2: Update `README.md`**

Add or revise sections so users can clearly distinguish:

- `/digest` Skill usage
- direct CLI usage
- when API keys are required

- [ ] **Step 3: Run the test suite**

Run: `bun test`
Expected: PASS

- [ ] **Step 4: Perform a focused CLI smoke check**

Run: `bun scripts/digest.ts --help`
Expected: usage text prints successfully

- [ ] **Step 5: Perform a focused session-path smoke check with a stub executor**

Run a minimal local invocation path for `scripts/digest-session.ts`
Expected: it reaches the shared pipeline without requiring API env vars

- [ ] **Step 6: Review git diff for accidental prompt or behavior drift**

Run: `git diff -- README.md SKILL.md scripts/digest.ts scripts/digest-core.ts scripts/digest-executors.ts scripts/digest-session.ts tests/digest-core.test.ts tests/digest-executors.test.ts`
Expected: changes are limited to executor extraction, session wiring, tests, and docs

- [ ] **Step 7: Commit the final documentation and verification pass**

```bash
git add README.md SKILL.md scripts/digest.ts scripts/digest-core.ts scripts/digest-executors.ts scripts/digest-session.ts tests/digest-core.test.ts tests/digest-executors.test.ts
git commit -m "docs: document session-backed digest mode"
```

---

## Implementation Notes

- Prefer keeping prompt text byte-for-byte identical unless a test proves a change is needed.
- Keep category validation and score clamping in shared core code.
- Keep Skill mode free of silent API fallback.
- Keep CLI mode backward compatible for existing automation.
- If repository constraints make `scripts/digest-session.ts` awkward, a similarly named file is acceptable, but the session-specific adapter must stay separate from the CLI-only entry path.

## Verification Summary

Minimum expected verification before calling the implementation complete:

- `bun test`
- `bun scripts/digest.ts --help`
- one stubbed shared-pipeline run through the session executor path
- documentation review for `README.md` and `SKILL.md`
