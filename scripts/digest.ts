import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import process from 'node:process';

import { RSS_FEEDS, fetchAllFeeds, runDigestPipeline } from './digest-core';
import { createApiExecutor, inferOpenAIModel } from './digest-executors';

function printUsage(): never {
  console.log(`AI Daily Digest - AI-powered RSS digest from 90 top tech blogs

Usage:
  bun scripts/digest.ts [options]

Options:
  --hours <n>     Time range in hours (default: 48)
  --top-n <n>     Number of top articles to include (default: 15)
  --lang <lang>   Summary language: zh or en (default: zh)
  --output <path> Output file path (default: ./digest-YYYYMMDD.md)
  --help          Show this help

Environment:
  GEMINI_API_KEY   Optional but recommended. Get one at https://aistudio.google.com/apikey
  OPENAI_API_KEY   Optional fallback key for OpenAI-compatible APIs
  OPENAI_API_BASE  Optional fallback base URL (default: https://api.openai.com/v1)
  OPENAI_MODEL     Optional fallback model (default: deepseek-chat for DeepSeek base, else gpt-4o-mini)

Examples:
  bun scripts/digest.ts --hours 24 --top-n 10 --lang zh
  bun scripts/digest.ts --hours 72 --top-n 20 --lang en --output ./my-digest.md
`);
  process.exit(0);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) printUsage();

  let hours = 48;
  let topN = 15;
  let lang: 'zh' | 'en' = 'zh';
  let outputPath = '';

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === '--hours' && args[i + 1]) {
      hours = parseInt(args[++i]!, 10);
    } else if (arg === '--top-n' && args[i + 1]) {
      topN = parseInt(args[++i]!, 10);
    } else if (arg === '--lang' && args[i + 1]) {
      lang = args[++i] as 'zh' | 'en';
    } else if (arg === '--output' && args[i + 1]) {
      outputPath = args[++i]!;
    }
  }

  const geminiApiKey = process.env.GEMINI_API_KEY;
  const openaiApiKey = process.env.OPENAI_API_KEY;
  const openaiApiBase = process.env.OPENAI_API_BASE;
  const openaiModel = process.env.OPENAI_MODEL;

  if (!geminiApiKey && !openaiApiKey) {
    console.error('[digest] Error: Missing API key. Set GEMINI_API_KEY and/or OPENAI_API_KEY.');
    console.error('[digest] Gemini key: https://aistudio.google.com/apikey');
    process.exit(1);
  }

  if (!outputPath) {
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    outputPath = `./digest-${dateStr}.md`;
  }

  console.log(`[digest] === AI Daily Digest ===`);
  console.log(`[digest] Time range: ${hours} hours`);
  console.log(`[digest] Top N: ${topN}`);
  console.log(`[digest] Language: ${lang}`);
  console.log(`[digest] Output: ${outputPath}`);
  console.log(`[digest] AI provider: ${geminiApiKey ? 'Gemini (primary)' : 'OpenAI-compatible (primary)'}`);
  if (openaiApiKey) {
    const resolvedBase = (openaiApiBase?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const resolvedModel = openaiModel?.trim() || inferOpenAIModel(resolvedBase);
    console.log(`[digest] Fallback: ${resolvedBase} (model=${resolvedModel})`);
  }
  console.log('');

  console.log(`[digest] Step 1/5: Fetching ${RSS_FEEDS.length} RSS feeds...`);
  const allArticles = await fetchAllFeeds(RSS_FEEDS);
  if (allArticles.length === 0) {
    console.error('[digest] Error: No articles fetched from any feed. Check network connection.');
    process.exit(1);
  }

  console.log(`[digest] Step 2/5: Filtering by time range (${hours} hours)...`);
  const recentArticles = allArticles.filter(article => article.pubDate.getTime() > Date.now() - hours * 60 * 60 * 1000);
  console.log(`[digest] Found ${recentArticles.length} articles within last ${hours} hours`);
  if (recentArticles.length === 0) {
    console.error(`[digest] Error: No articles found within the last ${hours} hours.`);
    console.error('[digest] Try increasing --hours (e.g., --hours 168 for one week)');
    process.exit(1);
  }

  const executor = createApiExecutor({
    geminiApiKey,
    openaiApiKey,
    openaiApiBase,
    openaiModel,
  });

  console.log(`[digest] Step 3/5: AI scoring ${recentArticles.length} articles...`);
  const result = await runDigestPipeline({
    articles: allArticles,
    hours,
    topN,
    lang,
    executor,
    totalFeeds: RSS_FEEDS.length,
    successFeeds: new Set(allArticles.map(article => article.sourceName)).size,
  });

  console.log(`[digest] Top ${topN} articles selected (score range: ${result.finalArticles.at(-1)?.score || 0} - ${result.finalArticles[0]?.score || 0})`);
  console.log(`[digest] Step 4/5: Generating AI summaries...`);
  console.log(`[digest] Step 5/5: Generating today's highlights...`);

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, result.markdown);

  console.log('');
  console.log('[digest] ✅ Done!');
  console.log(`[digest] 📁 Report: ${outputPath}`);
  console.log(`[digest] 📊 Stats: ${new Set(allArticles.map(article => article.sourceName)).size} sources → ${allArticles.length} articles → ${result.recentArticles.length} recent → ${result.finalArticles.length} selected`);

  if (result.finalArticles.length > 0) {
    console.log('');
    console.log('[digest] 🏆 Top 3 Preview:');
    for (let i = 0; i < Math.min(3, result.finalArticles.length); i++) {
      const article = result.finalArticles[i]!;
      console.log(`  ${i + 1}. ${article.titleZh || article.title}`);
      console.log(`     ${article.summary.slice(0, 80)}...`);
    }
  }
}

await main().catch((err) => {
  console.error(`[digest] Fatal error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
