import type { AIExecutionContext, AIExecutor, Article, DigestPipelineResult } from './digest-core';
import { RSS_FEEDS, fetchAllFeeds, runDigestPipeline } from './digest-core';

export interface SessionPromptInput {
  prompt: string;
  stage: AIExecutionContext['stage'];
  batchIndex?: number;
}

export type SessionPromptRunner = (input: SessionPromptInput) => Promise<string>;

export function createSessionExecutor(runPrompt: SessionPromptRunner): AIExecutor {
  return {
    async call(prompt: string, context?: AIExecutionContext): Promise<string> {
      const stage = context?.stage || 'scoring';
      try {
        return await runPrompt({
          prompt,
          stage,
          batchIndex: context?.batchIndex,
        });
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`session ${stage} failed: ${reason}`);
      }
    },
  };
}

export interface RunSessionDigestOptions {
  hours: number;
  topN: number;
  lang: 'zh' | 'en';
  runPrompt: SessionPromptRunner;
  articles?: Article[];
}

export async function runSessionDigest(options: RunSessionDigestOptions): Promise<DigestPipelineResult> {
  const allArticles = options.articles || await fetchAllFeeds(RSS_FEEDS);

  return runDigestPipeline({
    articles: allArticles,
    hours: options.hours,
    topN: options.topN,
    lang: options.lang,
    executor: createSessionExecutor(options.runPrompt),
    totalFeeds: RSS_FEEDS.length,
    successFeeds: new Set(allArticles.map(article => article.sourceName)).size,
  });
}
