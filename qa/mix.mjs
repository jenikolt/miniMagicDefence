// Упор на одну башню: половина башен этого вида, остальные поддерживают. Общее для стилей и замера путей.
const REST = { spark: 1, flame: 1, frost: 1.4, ray: 1.4, gale: 1, depth: 1 };
export function focus(kind) {
  const rest = { ...REST };
  delete rest[kind];
  return { ...rest, [kind]: Object.values(rest).reduce((x, y) => x + y, 0) };
}
