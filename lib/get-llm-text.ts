import type { source } from '@/lib/source';
import { renderStaticMarkdown } from './markdown-export.mjs';

export async function getLLMText(page: (typeof source)['$inferPage']) {
  return renderStaticMarkdown(await page.data.getText('raw'), {
    title: page.data.title,
    url: page.url,
  });
}
