import { sectionCounter } from './section-counter.mjs';

// A paragraph of the form ": [Caption](#tab:name)" labels the next table.
export default function rehypeTables() {
  return (tree, file) => {
    const labels = new Map();
    const references = [];
    const counter = sectionCounter();

    function visit(parent) {
      let pending;
      for (const node of parent.children) {
        counter.observe(node);
        if (node.type === 'text' && !node.value.trim()) continue;
        const [prefix, link] = node.children ?? [];
        if (node.tagName === 'p' && prefix?.value === ': ' &&
            node.children.length === 2 && link?.tagName === 'a' &&
            link.properties.href?.startsWith('#tab:')) {
          if (pending) file.fail('Expected a table after the caption', pending);
          pending = node;
          continue;
        }
        if (pending && node.tagName !== 'table') {
          file.fail('Expected a table after the caption', pending);
        }
        if (node.tagName === 'table') {
          const number = counter.next();
          const caption = pending?.children[1];
          const id = caption?.properties.href.slice(1) ?? 'table-' + number;
          if (labels.has(id)) file.fail('Duplicate table label: ' + id, pending);
          labels.set(id, number);
          node.properties.id = id;
          node.children.unshift({
            type: 'element', tagName: 'caption', properties: {},
            children: [
              { type: 'element', tagName: 'strong', properties: {},
                children: [{ type: 'text', value: 'Table ' + number }] },
              ...(caption ? [{ type: 'text', value: '. ' }, ...caption.children] : []),
            ],
          });
          if (pending) {
            parent.children[parent.children.indexOf(pending)] = { type: 'text', value: '' };
            pending = undefined;
          }
        }
        if (node.tagName === 'a' && node.properties.href?.startsWith('#tab:')) {
          references.push(node);
        }
        if (node.children) visit(node);
      }
      if (pending) file.fail('Expected a table after the caption', pending);
    }

    visit(tree);
    for (const link of references) {
      const id = link.properties.href.slice(1);
      if (!labels.has(id)) file.fail('Undefined table label: ' + id, link);
      link.children = [{ type: 'text', value: 'Table ' + labels.get(id) }];
    }
  };
}
