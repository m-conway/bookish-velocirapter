// @ts-check
import rehypeTables from './src/plugins/rehype-tables.mjs';
import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import mdx from '@astrojs/mdx';
import remarkMath from 'remark-math';
import remarkEquations from './src/plugins/remark-equations.mjs';
import rehypeKatex from 'rehype-katex';

export default defineConfig({
  integrations: [mdx()],
  // Keep the engine cacheable across edits to the interactive figure.
  vite: {
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'three-core', test: /\/three\/build\/three\.core\.js$/ },
              { name: 'three-webgl', test: /\/three\/build\/three\.module\.js$/ },
            ],
          },
        },
      },
    },
  },
  markdown: {
    processor: unified({
      remarkPlugins: [remarkMath, remarkEquations],
      rehypePlugins: [rehypeTables, rehypeKatex],
    }),
  },
});
