/**
 * The AI crawlers a site can turn away, by family (the Référencement tab's
 * « Assistants IA » switches, `settings.seo.aiSearch` / `.aiTraining`).
 * Each name is the `User-Agent` token its operator documents for
 * `robots.txt`. The settings screen lists these same names, so what the
 * agency reads is what the file writes.
 *
 * Search engines (`Googlebot`, `Bingbot`) are never in either list: they
 * follow `indexable`. `Google-Extended` and `Applebot-Extended` are not
 * crawlers of their own but tokens that withhold pages from Gemini and Apple
 * Intelligence training while search keeps them.
 */

/** Assistants that fetch a page to answer someone's question, and cite it. */
export const AI_SEARCH_CRAWLERS = [
  'OAI-SearchBot',
  'ChatGPT-User',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Perplexity-User',
  'DuckAssistBot',
  'MistralAI-User',
] as const;

/** Crawlers that collect pages to train models. */
export const AI_TRAINING_CRAWLERS = [
  'GPTBot',
  'ClaudeBot',
  'Google-Extended',
  'Applebot-Extended',
  'CCBot',
  'meta-externalagent',
  'Bytespider',
  'cohere-training-data-crawler',
] as const;

export type AiCrawlerFamily = 'aiSearch' | 'aiTraining';

export const AI_CRAWLERS: Readonly<Record<AiCrawlerFamily, readonly string[]>> = {
  aiSearch: AI_SEARCH_CRAWLERS,
  aiTraining: AI_TRAINING_CRAWLERS,
};
