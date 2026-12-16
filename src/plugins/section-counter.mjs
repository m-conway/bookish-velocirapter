// One counter per document and item type. Match the article's h2 CSS counter
// in both the Markdown (remark) and HTML (rehype) trees.
export function sectionCounter() {
  let section = 0;
  let item = 0;
  return {
    observe(node) {
      if ((node.type === 'heading' && node.depth === 2) ||
          node.tagName === 'h2' || node.name === 'h2' || node.name === 'ArticlePart') {
        section++;
        item = 0;
      }
    },
    next() {
      item++;
      return section ? `${section}.${item}` : String(item);
    },
  };
}
