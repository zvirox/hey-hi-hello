// Provisional C1 weights only. Term ordinals refer to distinct query terms.
// project is 0 for incompatible, 1 for unknown and 2 for compatible.
export interface Row {
  id: number;
  length: number;
  project: number;
  terms: number;
  hits: { term: number; tf: number; df: number }[];
}
export interface Request {
  schema: 1;
  model: 1;
  nonce: number;
  documents: number;
  average: number;
  rows: Row[];
}
export interface ResultRow {
  id: number;
  nano: number;
  score: number;
  reason: number;
}

function integer(n: number, lo: number, hi: number) {
  if (!Number.isSafeInteger(n) || n < lo || n > hi) throw Error("Invalid feature");
}

export function fields(obj: object, expected: string[]) {
  if (Object.keys(obj).length !== expected.length || !expected.every((k) => Object.hasOwn(obj, k)))
    throw Error("Invalid fields");
}
export function validate(req: Request) {
  fields(req, ["schema", "model", "nonce", "documents", "average", "rows"]);
  if (!Array.isArray(req.rows)) throw Error("Invalid rows");
  if (req.schema !== 1 || req.model !== 1 || req.rows.length > 240) throw Error("Invalid request");
  integer(req.nonce, 0, 0xffffffff);
  integer(req.documents, 1, 100000);
  integer(req.average, 1, 100000);
  const seen = new Set<number>();
  for (const row of req.rows) {
    fields(row, ["id", "length", "terms", "project", "hits"]);
    if (!Array.isArray(row.hits)) throw Error("Invalid hits");
    integer(row.id, 0, 239);
    if (seen.has(row.id)) throw Error("Repeated ordinal");
    seen.add(row.id);
    integer(row.project, 0, 2);
    integer(row.length, 0, 100000);
    integer(row.terms, 0, 192);
    let next = 0;
    let count = 0;
    for (const hit of row.hits) {
      fields(hit, ["term", "tf", "df"]);
      integer(hit.term, next, row.terms - 1);
      integer(hit.df, 1, req.documents);
      integer(hit.tf, 1, row.length);
      next = hit.term + 1;
      count += hit.tf;
    }
    if (count > row.length) throw Error("Inconsistent term counts");
  }
}

export function compare(a: ResultRow, b: ResultRow) {
  return b.nano - a.nano || a.id - b.id;
}

export function reference(req: Request): ResultRow[] {
  validate(req);
  return req.rows
    .map(({ id, length, terms, hits, project }) => {
      if (!hits.length) return { id, nano: 0, score: 0, reason: 0 };
      const norm = 1.2 * (0.25 + (0.75 * length) / req.average);
      let sparse = 0;
      for (const { tf, df } of hits) {
        const idf = Math.log(1 + (req.documents - df + 0.5) / (df + 0.5));
        sparse += (idf * (tf * 2.2)) / (tf + norm);
      }
      const z = -3 + 2 * (hits.length / terms) + 1.5 * sparse + 0.75 * (project - 1);
      const nano = Math.round(1e9 / (1 + Math.exp(-z)));
      return { id, nano, score: Math.floor((nano + 5e6) / 1e7), reason: project + 1 };
    })
    .sort(compare);
}
