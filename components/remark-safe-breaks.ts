interface MarkdownNode {
  type: string;
  value?: string;
  children?: MarkdownNode[];
}

/**
 * GFM table cells encode internal line breaks with <br>. Convert only a bare
 * break tag to a Markdown break node before HTML conversion. Attribute-bearing
 * tags, scripts, images, and all other HTML remain raw and are dropped by
 * react-markdown's skipHtml. Escaped literal text is intentionally untouched.
 */
export function remarkSafeBreaks() {
  return function transform(root: MarkdownNode) {
    function visit(node: MarkdownNode) {
      if (node.type === 'html' && /^<br\s*\/?>$/i.test(node.value?.trim() ?? '')) {
        node.type = 'break';
        delete node.value;
      }
      node.children?.forEach(visit);
    }
    visit(root);
  };
}
