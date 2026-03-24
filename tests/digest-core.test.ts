import { describe, expect, test } from 'bun:test';

import {
  type Article,
  generateHighlights,
  runDigestPipeline,
  scoreArticlesWithAI,
  summarizeArticles,
} from '../scripts/digest-core';

function buildArticle(overrides: Partial<Article> = {}): Article {
  return {
    title: 'Example article',
    link: 'https://example.com/article',
    pubDate: new Date('2026-03-25T00:00:00Z'),
    description: 'Article body summary',
    sourceName: 'example-feed',
    sourceUrl: 'https://example.com',
    ...overrides,
  };
}

describe('digest core AI pipeline', () => {
  test('scoreArticlesWithAI maps executor results by article index', async () => {
    const result = await scoreArticlesWithAI(
      [buildArticle()],
      {
        async call() {
          return JSON.stringify({
            results: [
              {
                index: 0,
                relevance: 8,
                quality: 7,
                timeliness: 9,
                category: 'engineering',
                keywords: ['TypeScript', 'RSS'],
              },
            ],
          });
        },
      }
    );

    expect(result.get(0)).toEqual({
      relevance: 8,
      quality: 7,
      timeliness: 9,
      category: 'engineering',
      keywords: ['TypeScript', 'RSS'],
    });
  });

  test('summarizeArticles falls back when executor throws', async () => {
    const input = [{ ...buildArticle(), index: 0 }];
    const result = await summarizeArticles(
      input,
      {
        async call() {
          throw new Error('session failed');
        },
      },
      'zh'
    );

    expect(result.get(0)).toEqual({
      titleZh: input[0].title,
      summary: input[0].title,
      reason: '',
    });
  });

  test('generateHighlights returns plain text from executor output', async () => {
    const text = await generateHighlights(
      [
        {
          ...buildArticle(),
          score: 20,
          scoreBreakdown: { relevance: 8, quality: 6, timeliness: 6 },
          category: 'engineering',
          keywords: ['TypeScript'],
          titleZh: '示例文章',
          summary: '摘要内容',
          reason: '值得读',
        },
      ],
      {
        async call(prompt) {
          expect(prompt).toContain('今日看点');
          return '今天的重点是工程效率与 AI 工具协同。';
        },
      },
      'zh'
    );

    expect(text).toBe('今天的重点是工程效率与 AI 工具协同。');
  });

  test('runDigestPipeline reuses the same executor across scoring, summaries, and highlights', async () => {
    const prompts: string[] = [];
    const report = await runDigestPipeline({
      articles: [buildArticle()],
      hours: 48,
      topN: 1,
      lang: 'zh',
      executor: {
        async call(prompt) {
          prompts.push(prompt);
          if (prompt.includes('请对以下文章进行三个维度的评分')) {
            return JSON.stringify({
              results: [
                {
                  index: 0,
                  relevance: 8,
                  quality: 7,
                  timeliness: 9,
                  category: 'engineering',
                  keywords: ['TypeScript'],
                },
              ],
            });
          }

          if (prompt.includes('请为以下文章完成三件事')) {
            return JSON.stringify({
              results: [
                {
                  index: 0,
                  titleZh: '示例文章',
                  summary: '结构化摘要',
                  reason: '推荐理由',
                },
              ],
            });
          }

          return '今日聚焦工程效率。';
        },
      },
    });

    expect(prompts).toHaveLength(3);
    expect(report.finalArticles[0]?.titleZh).toBe('示例文章');
    expect(report.highlights).toBe('今日聚焦工程效率。');
    expect(report.markdown).toContain('示例文章');
  });
});
