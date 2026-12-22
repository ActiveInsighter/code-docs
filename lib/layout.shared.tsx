import type {
  BaseLayoutProps,
  LinkItemType,
} from 'fumadocs-ui/layouts/shared';
import registry from '@/sources.json';
import { siteConfig } from './site-config';

const enabledSources = registry.sources.filter((source) => source.enabled !== false);

export function baseOptions(): BaseLayoutProps {
  return {
    nav: {
      title: siteConfig.name,
    },
    githubUrl: siteConfig.repository.url,
  };
}

/** Top navigation under the (home) route group: one entry per synced source. */
export const linkItems: LinkItemType[] = [
  ...enabledSources.map((source) => ({
    type: 'main' as const,
    text: source.title,
    url: `/docs/${source.id}`,
  })),
  {
    type: 'main',
    text: '文档索引',
    url: '/llms.txt',
  },
];
