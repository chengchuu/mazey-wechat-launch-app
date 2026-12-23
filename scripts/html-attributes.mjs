export function htmlAttributes(tag) {
  return Object.fromEntries(
    [ ...tag.matchAll(/(?:^|\s)([:\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g) ].map(
      (match) => [ match[1].toLowerCase(), match[2] ?? match[3] ?? match[4] ?? "" ],
    ),
  );
}
