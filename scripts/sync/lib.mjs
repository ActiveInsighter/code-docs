/**
 * Small text helpers shared by the content sync adapters.
 * No third-party dependencies so the sync step stays runnable on a bare Node 22.
 */

export function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function slugify(value) {
  const slug = String(value)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['"’]/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'page';
}

/**
 * Split markdown into top-level fenced and prose segments so link rewriting
 * never touches code fences.
 */
export function mapProseLines(markdown, transformLine) {
  const lines = markdown.split(/\r?\n/);
  const output = [];
  let fence = null;

  for (const line of lines) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      output.push(line);
      if (
        marker &&
        marker[1][0] === fence.char &&
        marker[1].length >= fence.length &&
        !marker[2].trim()
      ) {
        fence = null;
      }
      continue;
    }
    if (marker) {
      fence = { char: marker[1][0], length: marker[1].length };
      output.push(line);
      continue;
    }
    output.push(transformLine(line));
  }

  return output.join('\n');
}

/** Remove HTML comments (MDX rejects `<!-- -->`) outside code fences. */
export function stripHtmlComments(markdown) {
  const withoutBlockComments = markdown.replace(/<!--[\s\S]*?-->/g, (comment) => {
    // Keep comments that live inside a fenced code block untouched.
    return comment.includes('```') || comment.includes('~~~') ? comment : '';
  });
  return withoutBlockComments.replace(/\n{3,}/g, '\n\n');
}

const IMAGE_OR_LINK =
  /(!?)\[((?:[^[\]\\]|\\.|\[[^[\]]*\])*)\]\(\s*(<[^>\n]+>|[^)\s]+)((?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?)\s*\)/g;
const DEFINITION = /^ {0,3}\[((?:[^\]\\]|\\.)+)\]:[ \t]*(<[^>\n]+>|\S+)(.*)$/;
const AUTOLINK = /<((?:https?|mailto):[^>\s]+)>/g;

/**
 * Rewrite inline markdown links/images and link definitions in prose.
 * `resolveLink(destination)` and `resolveImage(destination)` return the new
 * destination, or the original value to leave it untouched.
 */
export function rewriteMarkdownLinks(markdown, { resolveLink, resolveImage }) {
  const unwrap = (value) => {
    const trimmed = value.trim();
    return trimmed.startsWith('<') && trimmed.endsWith('>') ? trimmed.slice(1, -1) : trimmed;
  };

  return mapProseLines(markdown, (line) => {
    const definition = DEFINITION.exec(line);
    if (definition) {
      const target = unwrap(definition[2]);
      const isImage = resolveImage ? target.match(/\.(svg|png|jpe?g|gif|webp|avif|ico)(?:[?#].*)?$/i) : null;
      const next = isImage ? resolveImage(target) : resolveLink ? resolveLink(target) : target;
      if (next === target) return line;
      return `[${definition[1]}]: ${definition[3]?.trimStart() ? `<${next}> ${definition[3].trimStart()}` : `<${next}>`}`;
    }

    // Protect autolinks (`<https://…>`) so their `://` is never treated as a destination.
    const autolinks = [];
    const shielded = line.replace(AUTOLINK, (match) => {
      autolinks.push(match);
      return `\u0000${autolinks.length - 1}\u0000`;
    });

    const rewritten = shielded.replace(IMAGE_OR_LINK, (match, bang, text, rawTarget, title = '') => {
      const target = unwrap(rawTarget);
      const next = bang
        ? resolveImage
          ? resolveImage(target)
          : target
        : resolveLink
          ? resolveLink(target)
          : target;
      if (next === target) return match;
      const wrapped = /[\s()<>]/.test(next) ? `<${next}>` : next;
      return `${bang}[${text}](${wrapped}${title ?? ''})`;
    });

    return rewritten.replace(/\u0000(\d+)\u0000/g, (_match, index) => autolinks[Number(index)]);
  });
}

/** Parse a leading `# H1` from markdown body (ignoring frontmatter). */
export function extractHeading(markdown) {
  const lines = markdown.split(/\r?\n/);
  for (const line of lines) {
    const match = /^#\s+(.+?)\s*#*\s*$/.exec(line);
    if (match) return match[1].trim();
  }
  return null;
}

/** Drop the first H1 from a markdown body; the page title is rendered from frontmatter. */
export function stripLeadingHeading(markdown) {
  const lines = markdown.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    if (!lines[index].trim()) continue;
    if (/^#\s+/.test(lines[index])) {
      lines.splice(index, 1);
      while (index < lines.length && !lines[index].trim()) lines.splice(index, 1);
    }
    break;
  }
  return lines.join('\n');
}

/** Remove a leading YAML frontmatter block if the upstream file has one. */
export function splitFrontmatter(content) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(content);
  if (!match) return { frontmatter: '', body: content };
  return { frontmatter: match[1], body: content.slice(match[0].length) };
}

export function yamlString(value) {
  return JSON.stringify(String(value).replace(/\r?\n/g, ' ').trim());
}

/** Shift ATX headings so an embedded document starts at `##`. */
export function demoteHeadings(markdown, levels = 1) {
  return mapProseLines(markdown, (line) => {
    const match = /^(#{1,5})(\s+.*)$/.exec(line);
    if (!match) return line;
    return `${'#'.repeat(Math.min(6, match[1].length + levels))}${match[2]}`;
  });
}

/** Rough CJK/Latin word-style length used for home page statistics. */
export function countCharacters(markdown) {
  return markdown.replace(/```[\s\S]*?```/g, '').replace(/[#>*`_\-[\]()!]/g, '').replace(/\s+/g, '').length;
}
