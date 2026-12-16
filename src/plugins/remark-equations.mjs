import { sectionCounter } from './section-counter.mjs';

// Run after remark-math. Each document gets its own numbering and references.
export default function remarkEquations() {
  return (tree, file) => {
    const labels = new Map();
    const references = [];
    const counter = sectionCounter();

    function visit(parent) {
      parent.children.forEach((node, index) => {
        counter.observe(node);
        if (node.type === 'inlineMath') {
          const match = node.value.trim().match(/^\\eqref\{([^{}]+)\}$/);
          if (match) references.push({ parent, index, node, label: match[1] });
          return;
        }

        if (node.type !== 'math') {
          if (node.children) visit(node);
          return;
        }

        if (!/\\label\b/.test(node.value)) return;
        const match = node.value.match(/\\label\{([\w:.-]+)\}/);
        if (!match || node.value.match(/\\label\b/g).length !== 1) {
          file.fail('Expected one equation label such as \\label{eq:lift}', node);
        }
        const label = match[1];
        if (labels.has(label)) file.fail(`Duplicate equation label: ${label}`, node);
        if (/\\tag\b/.test(node.value)) file.fail('Use either \\label or \\tag', node);

        const number = counter.next();
        labels.set(label, number);
        const value = node.value.replace(match[0], '').trim() + '\n\\tag{' + number + '}';

        // A math code block feeds rehype-katex without reusing remark-math's
        // cached HTML. The outer div survives replacement of the pre element.
        parent.children[index] = {
          type: 'equation',
          data: { hName: 'div', hProperties: { id: label } },
          children: [{ type: 'code', lang: 'math', value }],
          position: node.position,
        };
      });
    }

    visit(tree);
    // Resolve after numbering so references can precede their equations.
    for (const { parent, index, node, label } of references) {
      if (!labels.has(label)) file.fail(`Undefined equation label: ${label}`, node);
      parent.children[index] = {
        type: 'link',
        url: '#' + label,
        data: { hProperties: { className: ['equation-ref'] } },
        children: [{ type: 'text', value: `(${labels.get(label)})` }],
        position: node.position,
      };
    }
  };
}
