import { Callout } from '@/components/mdx/callout';
import { CodeBlockTabs, Tab, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/mdx/tabs';
import * as AccordionComponents from 'fumadocs-ui/components/accordion';
import * as FilesComponents from 'fumadocs-ui/components/files';
import * as StepsComponents from 'fumadocs-ui/components/steps';
import { TypeTable } from 'fumadocs-ui/components/type-table';
import defaultMdxComponents from 'fumadocs-ui/mdx';
import type { MDXComponents } from 'mdx/types';

/**
 * Global MDX component registry.
 *
 * Synced tutorial content is plain Markdown; these Fumadocs components stay
 * registered so hand-written or future MDX-backed sources can use Callout,
 * Tabs / Tab, code-fence tabs (CodeBlockTabs), Accordions, Files, Steps and
 * TypeTable without importing them in every document.
 */
export function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    ...AccordionComponents,
    ...FilesComponents,
    ...StepsComponents,
    Callout,
    Tab,
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
    CodeBlockTabs,
    TypeTable,
    ...components,
  } satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
