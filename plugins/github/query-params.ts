/*
 * One parameter of a URL's query string, decoded, or nothing when it is absent. The Plugin's realm has no
 * `URLSearchParams`, so the query is read with `split`.
 */
export function queryParam(query: string, name: string): string | undefined {
  for (const pair of query.split('&')) {
    const [key = '', ...rest] = pair.split('=');

    if (decodeURIComponent(key) === name)
      return decodeURIComponent(rest.join('=').replaceAll('+', ' '));
  }

  return undefined;
}
