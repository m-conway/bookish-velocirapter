# Astro tutorial blog

Use pnpm and a Node.js version that satisfies `package.json`. Run `pnpm install` from the project root.

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start Astro in the background |
| `pnpm astro dev status` | Check the server address and status |
| `pnpm astro dev logs` | Read development logs |
| `pnpm astro dev stop` | Stop the background server |
| `pnpm build` | Generate the static site in `dist/` |
| `pnpm preview` | Preview the production build |

## Add a post

1. Copy `src/pages/posts/post-1.mdx` to a new filename in the same directory.
2. Keep the article layout and update the title, author, publication date (`YYYY-MM-DD`), description and body. Replace or remove the example image and tags.
3. Add a link to `src/pages/blog.mdx`. For example, `posts/example.mdx` becomes `/posts/example/`.
4. Run `pnpm build` and check the post from the blog index.

## Layout and styling

- `src/layouts/BaseLayout.astro` supplies page metadata, the header and the footer.
- `src/layouts/ArticleLayout.astro` adds the byline, publication date and article styles. Start post sections at level two because the layout supplies the title.
- `src/styles/global.css` imports font declarations, design variables and typography. Font paths must match the filenames in `public/fonts/` exactly.
