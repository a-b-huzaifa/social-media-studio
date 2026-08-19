import fetch from 'node-fetch';
import { z } from 'zod';
import { createPost } from '../repositories/postRepository.js';

// Schema enforcing exactly one of 'url' or 'markdown'
export const IngestInputSchema = z.object({
  url: z.string().url('Invalid URL format').optional(),
  markdown: z.string().min(1, 'Markdown content cannot be empty').optional()
}).refine(
  (data) => (Boolean(data.url) !== Boolean(data.markdown)),
  { message: "Must provide exactly one of 'url' or 'markdown'" }
);

/**
 * Lightweight HTML parser:
 * 1. Strips out non-content blocks (<script>, <style>, <noscript>, <svg>)
 * 2. Extracts the HTML <title> or <h1> for the article title
 * 3. Strips all remaining HTML tags
 * 4. Decodes common HTML entities and collapses extraneous whitespace
 */
function extractTextAndTitleFromHtml(html, fallbackUrl) {
  // 1. Extract <title> or <h1>
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i) || html.match(/<h1[^>]*>([^<]+)<\/h1>/i);
  let title = titleMatch ? titleMatch[1].trim() : '';

  if (!title) {
    try {
      const parsedUrl = new URL(fallbackUrl);
      title = `Article from ${parsedUrl.hostname}`;
    } catch {
      title = 'Ingested Web Content';
    }
  }

  // 2. Remove script, style, svg, and comment tags
  let cleaned = html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, '')
    .replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  // 3. Replace structural tags with newlines before stripping
  cleaned = cleaned
    .replace(/<\/(p|div|h[1-6]|li|tr|section|article)>/gi, '\n\n')
    .replace(/<br\s*[\/]?>/gi, '\n');

  // 4. Strip all remaining HTML tags
  cleaned = cleaned.replace(/<[^>]+>/g, '');

  // 5. Decode HTML entities
  cleaned = cleaned
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

  // 6. Normalize whitespace
  const content = cleaned
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0)
    .join('\n\n');

  return { title, content };
}

/**
 * Extracts a title from raw markdown by searching for a top-level `# Title`
 * or using the first non-empty line.
 */
function extractTitleFromMarkdown(markdown) {
  const headingMatch = markdown.match(/^#\s+(.+)$/m);
  if (headingMatch && headingMatch[1].trim()) {
    return headingMatch[1].trim();
  }

  const firstLine = markdown.split('\n').map(l => l.trim()).find(l => l.length > 0);
  if (firstLine) {
    // Strip markdown formatting if any
    const cleanLine = firstLine.replace(/^[#*>\s]+/, '').trim();
    return cleanLine.length > 100 ? cleanLine.substring(0, 97) + '...' : cleanLine;
  }

  return 'Untitled Markdown Post';
}

/**
 * Ingests content from a URL or raw markdown text.
 * 
 * @param {Object} input - { url?: string, markdown?: string }
 * @returns {Promise<Object>} Created post record
 */
export async function ingestPost(input) {
  // Validate input using Zod
  const validated = IngestInputSchema.parse(input);

  let sourceType;
  let sourceUrl = null;
  let content;
  let title;

  if (validated.url) {
    sourceType = 'url';
    sourceUrl = validated.url;

    const response = await fetch(validated.url, {
      headers: {
        'User-Agent': 'SocialMediaStudioBot/1.0 (+https://github.com/a-b-huzaifa/social-media-studio)'
      }
    });

    if (!response.ok) {
      const error = new Error(`Failed to fetch URL: ${response.status} ${response.statusText}`);
      error.statusCode = 502;
      throw error;
    }

    const html = await response.text();
    const extracted = extractTextAndTitleFromHtml(html, validated.url);
    title = extracted.title;
    content = extracted.content;

    if (!content || content.length < 10) {
      const error = new Error('Extracted content from URL is empty or insufficient');
      error.statusCode = 422;
      throw error;
    }
  } else {
    sourceType = 'markdown';
    content = validated.markdown.trim();
    title = extractTitleFromMarkdown(content);
  }

  const post = await createPost(sourceType, sourceUrl, content, title);
  return post;
}
