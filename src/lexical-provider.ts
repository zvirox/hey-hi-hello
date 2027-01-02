import { metadataSequences } from "./lexical-index.js";
import {
  type AnalyzedToken,
  tokenize,
  tokenizeSequence,
  uniqueTokens,
} from "./lexical-tokenizer.js";
import { idOrder } from "./ordering.js";
import { readProjectSignals } from "./project-signals.js";
export { type AnalyzedToken, tokenize, tokenizeWords } from "./lexical-tokenizer.js";
import type { TaskEnvelope } from "./task-envelope.js";
import { DESCRIPTION_TOPICS, TECHNICAL_TOPICS } from "./technical-topics.js";
import type { HybridEvidence, SkillRecord } from "./types.js";

// Relative signal quality. Name and tags are stronger evidence than free-text
// description; category is structured but often absent. These weights keep the
// five PRD signals while letting a name+description skill reach a strong band.
const FIELD_QUALITY = {
  name: 1.0,
  tags: 0.92,
  category: 0.85,
  description: 0.78,
} as const;

// A phrase is stronger evidence than the same words scattered in a description:
// "crash looping" against "crash loops", or "threat model" against "threat
// modeling". The bonus is additive and capped so one phrase cannot carry a
// skill on its own.
const PHRASE_BONUS = 8;
const MAX_PHRASE_BONUS = 16;

// A term in the skill's name is the strongest evidence there is; the max-field
// aggregation otherwise flattens name, tags, and description into one number.
const NAME_BONUS = 5;
const MAX_NAME_BONUS = 10;

// Document-frequency smoothing uses a fixed reference corpus so adding
// unrelated skills to the inventory does not silently change existing scores.
const REFERENCE_CORPUS_SIZE = 200;

const MAX_FACET_TERMS = 192;
const MAX_ANCHOR_DOCUMENTS = 4;
const ANCHOR_WINDOW = 4;
const MIN_CALIBRATION_LEAD = 3;
const UNINDEXED_WEIGHT_LIMIT = 0.2;

type FieldName = "name" | "tags" | "category" | "description";

interface SkillDoc {
  skill: SkillRecord;
  fields: Record<FieldName, Set<string>>;
  /** Stems in their original order, for phrase matching. */
  sequences: Record<FieldName, string[]>;
}

const SUPPORTING_FLOOR = 55;
const RELEVANT_FLOOR = 70;

export interface ScoredCandidate {
  evidence?: HybridEvidence;
  skill: SkillRecord;
  score: number;
  matchedTerms: string[];
  matchedFields: string[];
  reason: string;
  requiredBy?: string;
  incidentalWorkflow?: boolean;
}

export type LexicalSignal =
  | "facets"
  | "identifiers"
  | "typos"
  | "project"
  | "topics"
  | "tools"
  | "intent";

export interface CandidateProvider<Options> {
  score(task: TaskEnvelope, skills: readonly SkillRecord[], options: Options): ScoredCandidate[];
}

interface LexicalOptions {
  baseline: boolean;
  disabledSignals: ReadonlySet<LexicalSignal>;
}

function hasAdjacentPair(sequence: string[], first: string, second: string): boolean {
  for (let index = 0; index < sequence.length - 1; index++) {
    if (sequence[index] === first && sequence[index + 1] === second) return true;
  }
  return false;
}

function hasCorroboratedTerms(
  doc: SkillDoc,
  distinctiveTerms: ReadonlySet<string>,
  query: string,
  enhanced: boolean,
): boolean {
  const anchors = [...distinctiveTerms].filter((term) => containsTerm(doc, term));
  if (anchors.length < 2) return false;
  if (anchors.some((term) => doc.fields.name.has(term) || doc.fields.tags.has(term))) return true;

  const descriptionAnchors = new Set(anchors.filter((term) => doc.fields.description.has(term)));
  if (descriptionAnchors.size < 2) return false;
  if (descriptionAnchors.size === 2) {
    // Require actual adjacency and the end of a description fragment.
    // A prefix like "reduce image" in "reduce image sizes" is too ambiguous.
    const queryStems = tokenizeSequence(query, true, enhanced).map(({ stem }) => stem);
    return doc.skill.description.split(/[,.;:!?()]|\b(?:and|or)\b/iu).some((fragment) => {
      const [first, second] = tokenizeSequence(fragment, true, enhanced).slice(-2);
      return (
        first !== undefined &&
        second !== undefined &&
        first.stem !== second.stem &&
        descriptionAnchors.has(first.stem) &&
        descriptionAnchors.has(second.stem) &&
        hasAdjacentPair(queryStems, first.stem, second.stem)
      );
    });
  }

  // Three distinct description terms provide more evidence, but still need
  // a nearby pair to avoid combining scattered mentions from separate topics.
  const description = doc.sequences.description;
  return description.some(
    (term, index) =>
      descriptionAnchors.has(term) &&
      description
        .slice(index + 1, index + 1 + ANCHOR_WINDOW)
        .some((neighbor) => term !== neighbor && descriptionAnchors.has(neighbor)),
  );
}

function fieldTermScore(field: FieldName, present: boolean, idfQuality: number): number {
  // Repeated terms count once per field. Phrase order uses the full sequence.
  return present ? Math.min(1, FIELD_QUALITY[field] * idfQuality * 0.85) : 0;
}

function buildDocs(
  skills: readonly SkillRecord[],
  enhanced: boolean,
  misses: ScoredCandidate[],
  exactQuery?: readonly string[],
): SkillDoc[] {
  const docs: SkillDoc[] = [];
  for (const skill of skills) {
    const sequences = metadataSequences(skill, enhanced, exactQuery);
    if (!sequences) {
      misses.push({
        skill,
        score: 0,
        matchedTerms: [],
        matchedFields: [],
        reason: "No query terms matched",
      });
      continue;
    }
    const fields = {
      name: new Set(sequences.name),
      tags: new Set(sequences.tags),
      category: new Set(sequences.category),
      description: new Set(sequences.description),
    };
    docs.push({ skill, fields, sequences });
  }
  return docs;
}

// The four field sets already contain every stem. Avoid building a fifth
// union set for each skill on every process start.
function containsTerm(doc: SkillDoc, term: string): boolean {
  const { name, tags, category, description } = doc.fields;
  return name.has(term) || tags.has(term) || category.has(term) || description.has(term);
}

function oneEdit(left: string, right: string): boolean {
  const diff = left.length - right.length;
  if (Math.abs(diff) > 1) return false;
  if (diff < 0) return oneEdit(right, left);
  let i = 0;
  while (i < right.length && left[i] === right[i]) i++;
  if (diff === 1) return left.slice(i + 1) === right.slice(i);
  if (i === right.length) return false;
  if (left.slice(i + 1) === right.slice(i + 1)) return true;
  return (
    left[i] === right[i + 1] && left[i + 1] === right[i] && left.slice(i + 2) === right.slice(i + 2)
  );
}

function typoCorrections(
  queryTerms: AnalyzedToken[],
  docs: readonly SkillDoc[],
): Map<string, string> {
  const corrections = new Map<string, string>();
  const fuzzyWord = /^[a-z]{5,24}$/;
  const unresolved = queryTerms
    .filter(({ stem }) => fuzzyWord.test(stem) && !docs.some((doc) => containsTerm(doc, stem)))
    .slice(0, 8);
  if (unresolved.length === 0) return corrections;

  const vocabulary = new Set<string>();
  for (const doc of docs) {
    for (const field of [doc.fields.name, doc.fields.tags]) {
      for (const stem of field.keys()) {
        if (fuzzyWord.test(stem)) vocabulary.add(stem);
        // Skip the fuzzy channel on a large vocabulary; never choose a
        // correction while ignoring possible ambiguous alternatives.
        if (vocabulary.size > 2048) return corrections;
      }
    }
  }
  const exact = new Set(queryTerms.map(({ stem }) => stem));
  for (const { stem } of unresolved) {
    let match: string | undefined;
    for (const candidate of vocabulary) {
      if (!oneEdit(stem, candidate)) continue;
      if (match !== undefined) {
        match = undefined;
        break;
      }
      match = candidate;
    }
    // A prefixed word can be a distinct operation, e.g. preview vs review.
    if (match !== undefined && !exact.has(match) && !stem.endsWith(match) && !match.endsWith(stem))
      corrections.set(stem, match);
  }
  return corrections;
}

function compileTopics(entries: typeof TECHNICAL_TOPICS, descriptionTopic: boolean) {
  return entries.map(([subject, context, metadata]) => ({
    descriptionTopic,
    subject: tokenize(subject),
    context: tokenize(context),
    metadata: tokenize(metadata),
  }));
}
// Baseline routing and non-ranking CLI commands do not use these lexicons.
let topics: ReturnType<typeof compileTopics> | undefined;
function getTopics() {
  topics ??= [
    ...compileTopics(TECHNICAL_TOPICS, false),
    ...compileTopics(DESCRIPTION_TOPICS, true),
  ];
  return topics;
}

// Rescue an otherwise empty facet only when two query terms point to a
// unique specialist. A match or a conflict ends the search. Only a total
// absence of evidence permits the broader description fallback.
function supportTopic(
  terms: readonly AnalyzedToken[],
  candidates: (ScoredCandidate & { doc: SkillDoc })[],
): boolean {
  const words = new Map(terms.map(({ stem, word }) => [stem, word]));
  let match:
    | { candidate: ScoredCandidate; anchors: string[]; fields: string[]; evidence: string[] }
    | undefined;
  for (const topic of getTopics()) {
    const first = topic.subject.find((key) => words.has(key));
    if (!first) continue;
    const second = topic.context.find((key) => key !== first && words.has(key));
    if (!second) continue;

    const hits = [];
    for (const candidate of candidates) {
      const { name, tags, description } = candidate.doc.fields;
      // Curated tags take precedence over inferred capabilities. For
      // description topics require the requested subject in those tags.
      if (topic.descriptionTopic && tags.size && !tags.has(first)) continue;
      const structured = topic.metadata.filter((key) => name.has(key) || tags.has(key));
      const anchors = topic.metadata.filter(
        (key) => name.has(key) || tags.has(key) || description.has(key),
      );
      if (!anchors.length || (anchors.length === 1 && anchors[0] !== topic.metadata[0])) continue;
      // Count distinct exact terms, never spelling corrections or project
      // hints. A lone label buried in a description needs two direct hits.
      const overlap = [...words.keys()].filter(
        (key) => name.has(key) || tags.has(key) || description.has(key),
      ).length;
      if (topic.descriptionTopic && tags.size && (overlap < 2 || !description.has(second)))
        continue;
      if (!structured.length && anchors.length < 2 && overlap < 2) continue;
      if (!structured.length && !overlap && anchors.length < 3) continue;
      if (
        !overlap &&
        structured.length === 1 &&
        anchors.length < 3 &&
        !tags.has(anchors[0] ?? "") &&
        topic.metadata.length > 1
      )
        continue;
      // More matching synonyms in tags should not drown out direct evidence.
      const strength =
        Math.min(4, overlap) * 5 + Math.min(3, anchors.length) + Number(!!structured.length);
      hits.push({ candidate, anchors, strength });
    }
    const [best, other] = hits.sort((a, b) => b.strength - a.strength);
    if (!best) continue;
    if (best.strength === other?.strength || (match && match.candidate !== best.candidate))
      return true;
    const fields = (["name", "tags", "description"] as const).filter((field) =>
      best.anchors.some((key) => best.candidate.doc.fields[field].has(key)),
    );
    match = { ...best, fields, evidence: [words.get(first) ?? first, words.get(second) ?? second] };
  }
  if (!match) return false;
  const { candidate, anchors, fields, evidence } = match;
  // Show the author's vocabulary (e.g. "k8s"), never internal stems.
  const labels = uniqueTokens(
    tokenizeSequence(
      [candidate.skill.name, ...candidate.skill.tags, candidate.skill.description].join(" "),
      false,
      true,
    ),
  )
    .filter(({ stem }) => anchors.includes(stem))
    .map(({ word }) => word);
  const reason = `Related terms ${evidence.join(", ")} support ${labels.join(", ")} in ${fields.join(", ")}`;
  candidate.score = SUPPORTING_FLOOR;
  candidate.reason = candidate.matchedTerms.length ? `${candidate.reason}; ${reason}` : reason;
  candidate.matchedTerms = [...new Set([...candidate.matchedTerms, ...evidence])];
  candidate.matchedFields = [...new Set([...candidate.matchedFields, ...fields])];
  return true;
}

// A description can advertise the same specialty in different words. Pool
// related terms only across rules with the same primary capability. Require
// the capability itself plus independent evidence on both sides.
function capabilityFamilies() {
  const families = new Map<string, { subjects: Set<string>; contexts: Set<string> }>();
  for (const topic of getTopics()) {
    const label = topic.metadata[0];
    if (!label) continue;
    const family = families.get(label) ?? {
      subjects: new Set<string>(),
      contexts: new Set<string>(),
    };
    for (const term of topic.subject) family.subjects.add(term);
    for (const term of topic.context) family.contexts.add(term);
    families.set(label, family);
  }
  return families;
}
let families: ReturnType<typeof capabilityFamilies> | undefined;

function supportCapability(
  query: string,
  terms: readonly AnalyzedToken[],
  candidates: (ScoredCandidate & { doc: SkillDoc })[],
) {
  if (
    MENTION.test(query) ||
    /\b(?:never|ignore|don't|not|avoid|instead of|without using)\b/i.test(query)
  )
    return;
  families ??= capabilityFamilies();
  let choice:
    | {
        candidate: (typeof candidates)[number];
        words: string[];
        label: string;
        field: "tags" | "description";
      }
    | undefined;
  for (const [label, { subjects, contexts }] of families) {
    const cues = terms.filter((t) => subjects.has(t.stem) || contexts.has(t.stem));
    if (
      cues.length < 2 ||
      !cues.some(
        (t) =>
          subjects.has(t.stem) &&
          cues.some((other) => t.stem !== other.stem && contexts.has(other.stem)),
      )
    )
      continue;
    for (const candidate of candidates) {
      const { fields } = candidate.doc;
      if (fields.tags.size && !fields.tags.has(label)) continue;
      const field = fields.description.has(label) ? "description" : "tags";
      // An author may use a specialty tag without repeating it in prose.
      // Still require independent description evidence and direct overlap.
      if (field === "tags" && !fields.tags.has(label)) continue;
      const extra = [...fields.description].filter(
        (key) => key !== label && (subjects.has(key) || contexts.has(key)),
      );
      if (extra.length < 2) continue;
      const direct = cues.filter((t) => fields.description.has(t.stem));
      if (direct.length < 1 && (field === "tags" || cues.length < 3)) continue;
      if (choice && choice.candidate !== candidate) return;
      choice = { candidate, words: cues.map((t) => t.word), label, field };
    }
  }
  if (!choice) return;
  const { candidate, words, label, field } = choice;
  const original = tokenizeSequence(
    field === "description" ? candidate.skill.description : candidate.skill.tags.join(" "),
    false,
    true,
  ).find((t) => t.stem === label)?.word;
  if (!original) return;
  candidate.score = SUPPORTING_FLOOR;
  candidate.matchedTerms = [...new Set([...candidate.matchedTerms, ...words])];
  candidate.matchedFields = [...new Set([...candidate.matchedFields, "description", field])];
  candidate.reason = `Related terms ${words.join(", ")} support ${original} in ${field}`;
}

// A product can be absent from the topic vocabulary. Require an operation
// and a named technology, with an unambiguous match in the installed catalog.
const TOOL_ACTION =
  /\b(?:analyze|audit|automate|build|check|configure|connect|convert|create|debug|deploy|download|edit|export|extract|fix|generate|import|inspect|install|integrate|investigate|launch|merge|migrate|open|optimize|parse|publish|query|release|run|send|set up|ship|summarize|test|trace|update|upload|use|verify|write|translate|transcribe|review|implement|troubleshoot)\b/i;
const MENTION =
  /\b(?:mention\w*|about|called|named|title|joke|poem|spelling|rhyme|pronounce|mascot|slogan|invitation|acronyms?|alphabetical)\b/i;

function requestsOperation(text: string): boolean {
  return TOOL_ACTION.test(text) && !MENTION.test(text);
}

function directedNames(query: string) {
  const names = new Set<string>();
  // Ignore ordinary sentence-initial capitalization and common acronyms.
  for (const match of query.matchAll(/\b[A-Z][a-zA-Z0-9]{2,}\b/g)) {
    const word = match[0];
    if (
      /^(?:API|CLI|URL|HTTP|JSON|YAML|SDK|IDE|HTML|XML|CPU|RAM|CSS|SQL|CSV|JWT|TLS|SSH|GUI|PRs)$/i.test(
        word,
      )
    )
      continue;
    const before = query.slice(0, match.index);
    if (!/\b(?:with|via|using|use|to|on|in|through|from)\s+$/iu.test(before)) continue;
    if (TOOL_ACTION.test(word)) continue;
    names.add(word.toLowerCase());
  }
  return names;
}

// Distinguish what the user wants to do from the source material. The
// first two columns describe the skill's capabilities. The optional third
// column allows the user to name an input (e.g. pages) instead of a source.
const WORKFLOWS = [
  [/\b(?:comments?|feedback|threads?)\b/i, /\b(?:address|resolve|respond|reply|answer)\b/i],
  [
    /\b(?:ci|checks?|jobs?|actions|builds?|pipelines?)\b/i,
    /\b(?:broken|repair|red|fail\w*|debug|fix|logs?)\b/i,
  ],
  [/\b(?:agendas?|pre-reads?|attendees?)\b/i, /\b(?:draft\w*|prepar\w*|meetings?)\b/i],
  [
    /\b(?:sources?|citations?|comparisons?|synthesi\w*)\b/i,
    /\b(?:reports?|briefs?|synthesi\w*|compar\w*|research|findings|cross-reference|contrast|reconcile|summari[sz]e|discrepancies|differences)\b/i,
    /\b(?:pages|notes|documents|docs|knowledge base|sources?|citations?|across|multiple|several|references|materials)\b/i,
  ],
  [/\b(?:decisions?|conversations?|chats?)\b/i, /\b(?:wiki|capture|record|minutes|faqs?)\b/i],
  [/\b(?:specs?|prds?|requirements?)\b/i, /\b(?:implementation|plans?|milestones?|tasks?)\b/i],
] as const;

function focusWorkflow(query: string, candidates: ScoredCandidate[]) {
  if (
    /\b(?:joke|poem|spelling|rhyme|pronounce|mascot|slogan|invitation|alphabetical)\b/i.test(query)
  )
    return;
  const requests = WORKFLOWS.filter(
    ([object, action, input]) =>
      (input ?? object).test(query) &&
      action.test(query) &&
      (!input || !/\b(?:save|capture|archive|record)\b/i.test(query)),
  );
  const [request] = requests;
  if (!request || requests.length !== 1) return;
  const [object, action] = request;
  // Don't reactivate a declined action. A refusal about a different
  // operation doesn't invalidate independent positive evidence.
  const affirmative =
    query.split(/\b(?:not|never|without|ignore|skip|except|avoid|don't)\b/i)[0] ?? "";
  if (!action.test(affirmative)) return;
  const products = new Map<string, ScoredCandidate[]>();
  for (const candidate of candidates) {
    if (candidate.skill.tags.length || !candidate.matchedTerms.length) continue;
    const brands = new Set(candidate.skill.description.match(/\b[A-Z][a-zA-Z0-9]{3,}\b/g));
    for (const brand of brands) {
      if (TOOL_ACTION.test(brand) || !candidate.matchedTerms.includes(brand.toLowerCase()))
        continue;
      const peers = products.get(brand) ?? [];
      peers.push(candidate);
      products.set(brand, peers);
    }
  }
  for (const [brand, peers] of products) {
    if (peers.length < 2) continue;
    const qualified = peers.filter(
      ({ skill }) => object.test(skill.description) && action.test(skill.description),
    );
    const [target] = qualified;
    if (!target || qualified.length !== 1) continue;
    // The request and description can express the action in different
    // forms, e.g. "compare" vs "comparisons". Keep both pieces of evidence.
    const cue = action.exec(query)?.[0].toLowerCase();
    if (!cue || cue === brand.toLowerCase()) continue;
    if (!target.matchedTerms.includes(cue)) target.matchedTerms.push(cue);
    if (!target.matchedFields.includes("description")) target.matchedFields.push("description");
    for (const peer of peers) {
      if (peer === target || object.test(peer.skill.description)) continue;
      if (
        !WORKFLOWS.some(
          ([noun, verb]) => noun.test(peer.skill.description) && verb.test(peer.skill.description),
        )
      )
        continue;
      peer.score = Math.min(peer.score, SUPPORTING_FLOOR - 1);
      peer.incidentalWorkflow = true;
      peer.reason += "; shared product without the requested workflow";
    }
    if (target.score < SUPPORTING_FLOOR) {
      target.score = SUPPORTING_FLOOR;
      target.reason += "; requested workflow in product description";
    }
    return;
  }
}

function supportTool(query: string, candidates: (ScoredCandidate & { doc: SkillDoc })[]) {
  if (!requestsOperation(query)) return;
  const operations = tokenizeSequence(query, true).filter(({ word }) => TOOL_ACTION.test(word));
  const names = directedNames(query);
  if (!names.size) return;
  const hits = [];
  for (const candidate of candidates) {
    const { name, tags, description } = candidate.skill;
    const labels = [name, ...tags]
      .join(" ")
      .toLowerCase()
      .split(/[^a-z0-9]+/);
    const brands = labels.filter((word) => names.has(word));
    if (!brands.length) continue;
    const brand = description
      .match(/\b[A-Z][a-zA-Z0-9]{2,}\b/g)
      ?.find((word) => brands.includes(word.toLowerCase()));
    if (!brand) continue;
    if (operations.some(({ stem }) => candidate.doc.fields.description.has(stem)))
      hits.push({ candidate, brand });
  }
  const [hit] = hits;
  if (!hit || hits.length !== 1) return;
  const { candidate, brand } = hit;
  const brandTerms = tokenizeSequence(brand, false, true);
  if (
    candidates.some(
      (other) =>
        other !== candidate && brandTerms.every((term) => containsTerm(other.doc, term.stem)),
    )
  )
    return;
  candidate.score = SUPPORTING_FLOOR;
  const key = brand.toLowerCase();
  const field = candidate.skill.name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .includes(key)
    ? "name"
    : "tags";
  candidate.matchedTerms = [...new Set([...candidate.matchedTerms, key])];
  candidate.matchedFields = [...new Set([...candidate.matchedFields, "description", field])];
  candidate.reason = `Requested operation on ${brand} named in the skill and its description`;
}

// A named destination can occur only in the description. A provider match
// also needs a deployment capability and an independent match to the task.
const DEPLOYMENT = /\b(?:deploy|publish|ship|host|release)\b/i;
function supportDestination(query: string, candidates: (ScoredCandidate & { doc: SkillDoc })[]) {
  if (
    !DEPLOYMENT.test(query) ||
    MENTION.test(query) ||
    /\b(?:not|except|avoid|instead|without|never|don't|or|also|then)\b/i.test(query)
  )
    return;
  const names = directedNames(query);
  if (names.size !== 1) return;
  const [name] = names;
  const destinations = [...query.matchAll(/\b(?:to|on|via)\s+([A-Z][a-zA-Z0-9]{2,})\b/gu)];
  if (!name || destinations.length !== 1 || destinations[0]?.[1]?.toLowerCase() !== name) return;
  const matches = candidates.filter(({ skill }) =>
    skill.description.split(/[^a-z0-9]+/i).some((word) => word.toLowerCase() === name),
  );
  const [target] = matches;
  if (
    !target ||
    matches.length !== 1 ||
    !DEPLOYMENT.test(target.skill.description) ||
    target.score >= SUPPORTING_FLOOR ||
    !target.matchedTerms.some((word) => word !== name && !DEPLOYMENT.test(word))
  )
    return;
  const active = candidates.filter((c) => c.score >= SUPPORTING_FLOOR);
  if (active.length > 1) return;
  const [rival] = active;
  if (rival) {
    if (rival.score >= RELEVANT_FLOOR || !DEPLOYMENT.test(rival.skill.description)) return;
    rival.score = SUPPORTING_FLOOR - 1;
    rival.reason += "; missing requested deployment destination";
  }
  target.score = SUPPORTING_FLOOR;
  target.reason += `; requested deployment destination ${name}`;
}

// A skill needs two independent signals: a specialization in its name or
// tags and a different capability in its description. Only an operation with
// an explicit context boundary can displace a match confined to that span.
const intents = [
  [
    /\b(E\d{4})\b[^.!?]{1,100}\b(Err|Ok|borrow\w*|mut|rustc|lifetimes?|trait|crate|impl|enum|struct)\b/,
    "rust cargo",
    "borrowing ownership lifetimes",
  ],
  // Reading instructions while performing a task is different from
  // requesting that somebody author a guide.
  [
    /\b(write|create|draft|produce|prepare|revise|update|expand|need|publish|maintain|generate|give)\b[^.!?]{1,60}\b(changelogs?|readmes?|documentation|quickstarts?|walkthroughs?|tutorials?|guides?)\b(?=[^.!?]{0,100}\b(?:commands?|changes?|versions?|releases?|configuration|options?|packages?|repo|repository|clone|project|upgrading|install\w*|setup|sdk|api|examples?|library|flags?|variables?)\b)/i,
    "documentation readme docs",
    "reference guide changelog",
  ],
  [
    /\b(describe|explain|document|write|draft)\b[^.!?]{1,64}\b(steps|examples?|instructions?|getting started|usage|command line)\b(?=[^.!?]{0,110}\b(?:commands?|configure|packages?|install\w*|sdk|api|libraries|library|guide)\b)/i,
    "documentation readme docs",
    "reference guide changelog",
  ],
  [
    /\b(credentials?|tokens?|secrets?|passwords?)\b[^.!?]{1,88}\b(logs?|printed|logged|leak\w*|exposed)\b/i,
    "security owasp",
    "credentials exposure vulnerabilities",
  ],
  [
    /\b(release) (notes?)\b/i,
    "docs documentation",
    "changelog reference guide",
    /\b(?:from|for|about)\b/i,
  ],
  [
    /\b(safe|unsafe|sanitize|untrusted)\b[^.!?]{1,70}\b(html|input|uploads?|filenames?)\b/i,
    "security owasp",
    "injection vulnerabilities",
    /\b(?:render|display|insert|process)\b/i,
  ],
  [
    /\b(cause|diagnose|reproduce|isolate)\b[^.!?]{1,75}\b(failure|crash|exception|bug|hang)\b/i,
    "debugging troubleshooting",
    "reproduce regression failing",
  ],
  [
    /\b(automatically|trigger)\b[^.!?]{1,90}\b(push|pushed|merge|commits?|pull request)\b/i,
    "ci pipelines",
    "workflow checks",
    /\b(?:tests?|checks?|lint|suite)\b/i,
  ],
  [
    /\b(index|indexes|indices)\b[^.!?]{0,48}\b(improve|faster|accelerate|speed up|slow)\b(?=[^.!?]{0,65}\b(?:query|sql|join)\b)/i,
    "sql optimization",
    "query plans",
    /\b(?:index|indexes|indices)\b/i,
  ],
  [
    /^(?:(?:please|can you|could you) )?(document) (how|why|when|where)\b/i,
    "documentation readme",
    "guide reference readme changelog",
    /\bbefore (?:opening|submitting|sending|filing)\b/i,
  ],
  [
    /^(?:(?:please|can you|could you) )?(split|squash|reorder|amend) (?:[\w-]+ ){0,4}(commits?)\b/i,
    "git rebase",
    "commit rebase reflog",
    /\binto\b/i,
  ],
  [/\b(retry|retrying|replay|replaying) (?:[\w-]+ ){0,3}(POST|PATCH)\b/, "api rest", "idempotency"],
  [
    /\b(keyboard|tab)\b[^.!?]{0,80}\b(modal|dialog|focus|tabbing)\b/i,
    "wcag accessibility aria",
    "keyboard focus",
  ],
  [
    /\b(dialog|modal|focus)\b[^.!?]{0,80}\b(keyboard|tabbing)\b/i,
    "wcag accessibility aria",
    "keyboard focus",
  ],
  [
    /\b(replace|restructure|simplify|extract)\b[^.!?]{1,128}\b(preserving|preserve|unchanged)\b(?=[^.!?]{0,60}\bbehaviou?r\b)/i,
    "refactor maintainability",
    "behavior behaviour duplication",
  ],
] as const;

function compileOperations() {
  return intents.map(([pattern, labels, capabilities, context]) => ({
    pattern,
    labels: tokenize(labels),
    capabilities: tokenize(capabilities),
    context,
  }));
}
let operations: ReturnType<typeof compileOperations> | undefined;

function supportIntent(
  query: string,
  candidates: (ScoredCandidate & { doc: SkillDoc })[],
  terms: AnalyzedToken[],
) {
  if (
    MENTION.test(query) ||
    /\b(?:not|never (?:use|retry|replace|split|document)|avoid using|don't|instead of|rather than|ignore|skip)\b/i.test(
      query,
    )
  )
    return;
  const active = candidates.filter((c) => c.score >= SUPPORTING_FLOOR);
  const [rival] = active;
  if (active.length > 1 || (rival && rival.score >= RELEVANT_FLOOR)) return;
  let choice:
    | { candidate: ScoredCandidate; words: string[]; field: string; context?: RegExp | undefined }
    | undefined;
  operations ??= compileOperations();
  for (const { pattern, labels, capabilities, context } of operations) {
    const match = pattern.exec(query);
    if (!match) continue;
    for (const candidate of candidates) {
      const { name, tags, description } = candidate.doc.fields;
      const anchor = labels.find((key) => name.has(key) || tags.has(key));
      if (!anchor || !capabilities.some((key) => key !== anchor && description.has(key))) continue;
      if (choice && choice.candidate !== candidate) return;
      choice = {
        candidate,
        words: match.slice(1).map((word) => word.toLowerCase()),
        field: name.has(anchor) ? "name" : "tags",
        context,
      };
    }
  }
  // For other domains require a literal operation and an exact subject in
  // both structured metadata and prose. No typo or semantic-only matches.
  if (!choice && !rival) {
    const verb = terms[0];
    if (!verb || !TOOL_ACTION.test(verb.word) || !query.toLowerCase().startsWith(`${verb.word} `))
      return;
    if (directedNames(query).size) return;
    const objects = terms
      .slice(1, 5)
      .filter(({ word }) => word.length >= 4 && !TOOL_ACTION.test(word));
    for (const candidate of candidates) {
      const { name, tags, description } = candidate.doc.fields;
      if (!description.has(verb.stem)) continue;
      const subject = objects.find(
        ({ stem }) => (name.has(stem) || tags.has(stem)) && description.has(stem),
      );
      if (!subject) continue;
      if (
        choice ||
        candidates.some(
          (other) =>
            other !== candidate &&
            (other.doc.fields.name.has(subject.stem) || other.doc.fields.tags.has(subject.stem)),
        )
      )
        return;
      choice = {
        candidate,
        words: [verb.word, subject.word],
        field: name.has(subject.stem) ? "name" : "tags",
      };
    }
  }
  if (!choice || choice.candidate === rival) return;
  const { candidate, words, field, context } = choice;
  if (rival) {
    const boundary = context?.exec(query);
    if (!boundary) return;
    const before = new Set(
      tokenizeSequence(query.slice(0, boundary.index), false, true).map((t) => t.word),
    );
    const after = new Set(
      tokenizeSequence(query.slice(boundary.index), false, true).map((t) => t.word),
    );
    if (
      !rival.matchedTerms.length ||
      !rival.matchedTerms.every((term) => after.has(term) && !before.has(term))
    )
      return;
    if (
      /\b(?:and|also|then|but)\s+(?:please\s+)?(?:write|document|review|debug|inspect|test|check|fix|update|implement|create|add)\b/i.test(
        query,
      )
    )
      return;
    rival.score = SUPPORTING_FLOOR - 1;
    rival.reason += "; matched only incidental context";
  }
  candidate.score = SUPPORTING_FLOOR;
  candidate.matchedTerms = [...new Set([...candidate.matchedTerms, ...words])];
  candidate.matchedFields = [...new Set([...candidate.matchedFields, field, "description"])];
  candidate.reason = `Requested ${words.join(" ")} supported by ${field} and description`;
}

function scoreFacet(
  scoreOrder: (a: ScoredCandidate, b: ScoredCandidate) => number,
  query: string,
  sequence: AnalyzedToken[],
  docs: readonly SkillDoc[],
  contextTokens: ReadonlySet<string>,
  enhanced: boolean,
  splitTerms: boolean,
  fuzzy: boolean,
  useTopics: boolean,
  useTools: boolean,
  useIntent: boolean,
): ScoredCandidate[] {
  // HTTP status codes refer to a protocol, not source code. Do not let
  // "code" in an unrelated skill name count as a structured match.
  const protocol =
    enhanced &&
    /\bstatus codes?\b/i.test(query) &&
    /\b(?:http|clients?|responses?|api|endpoints?)\b/i.test(query) &&
    !/\b(?:pull request|pr|review)\b/i.test(query);
  const protocolTerms = protocol ? tokenize("HTTP status") : [];
  const querySequence = enhanced ? sequence.slice(0, MAX_FACET_TERMS) : sequence;
  const queryTerms = uniqueTokens(querySequence);
  const exactStems = new Set(queryTerms.map(({ stem }) => stem));
  const corrections = fuzzy ? typoCorrections(queryTerms, docs) : new Map<string, string>();
  const matchingStem = (stem: string) => corrections.get(stem) ?? stem;
  const queryBigrams: Array<{ words: string; first: string; second: string }> = [];
  const seenBigrams = new Set<string>();
  for (let index = 0; index < querySequence.length - 1; index++) {
    const first = querySequence[index];
    const second = querySequence[index + 1];
    if (first === undefined || second === undefined || first.stem === second.stem) continue;
    const key = `${first.stem} ${second.stem}`;
    if (seenBigrams.has(key)) continue;
    seenBigrams.add(key);
    queryBigrams.push({
      words: `${first.word} ${second.word}`,
      first: first.stem,
      second: second.stem,
    });
  }

  const df = new Map<string, number>();
  for (const term of queryTerms) {
    let count = 0;
    for (const doc of docs) {
      if (containsTerm(doc, matchingStem(term.stem))) count++;
    }
    df.set(term.stem, count);
  }

  // Term informativeness over this inventory. A match on a rare word says far
  // more than a match on "write" or "about", so coverage is normalized by the
  // information each query term carries. The initial score gives unmatched
  // terms their full weight, even when they are absent from the inventory.
  const idfQualityByStem = new Map<string, number>();
  let totalWeight = 0;
  let indexedWeight = 0;
  for (const term of queryTerms) {
    const docFreq = df.get(term.stem) ?? 0;
    const idf = Math.log(1 + REFERENCE_CORPUS_SIZE / (1 + docFreq));
    const weight = 0.4 + 0.6 * (idf / (1 + idf));
    idfQualityByStem.set(term.stem, weight);
    totalWeight += weight;
    if (docFreq > 0) indexedWeight += weight;
  }
  const denominator = Math.max(1e-9, totalWeight);

  const scored = docs.map((doc) => {
    const matchedTerms = new Set<string>();
    const matchedFields = new Set<FieldName>();
    let coverageSum = 0;
    let contextHits = 0;
    let nameHits = 0;
    let manifestHit = false;
    let typoHit = false;
    const corroboratedTypos =
      corrections.size > 0 && [...exactStems].some((term) => containsTerm(doc, term));

    const reviewOnly =
      protocol &&
      hasAdjacentPair(doc.sequences.tags, "pull", "request") &&
      !protocolTerms.some((key) => containsTerm(doc, key));
    for (const term of queryTerms) {
      const isTypo = corrections.has(term.stem);
      if (isTypo && !corroboratedTypos) continue;
      const match = matchingStem(term.stem);
      const idfQuality = (idfQualityByStem.get(term.stem) ?? 0) * (isTypo ? 0.7 : 1);

      if (reviewOnly && (term.stem === "code" || term.stem === "request")) continue;
      const nameScore = fieldTermScore("name", doc.fields.name.has(match), idfQuality);
      const tagScore = fieldTermScore("tags", doc.fields.tags.has(match), idfQuality);
      const categoryScore = fieldTermScore("category", doc.fields.category.has(match), idfQuality);
      const descriptionScore = fieldTermScore(
        "description",
        doc.fields.description.has(match),
        idfQuality,
      );

      if (nameScore > 0) {
        matchedFields.add("name");
        if (!isTypo) nameHits++;
      }
      if (tagScore > 0) matchedFields.add("tags");
      if (categoryScore > 0) matchedFields.add("category");
      if (descriptionScore > 0) matchedFields.add("description");

      // The strongest field wins for this term. A term buried in a long
      // description never counts as much as the same term in the name.
      const termQuality = Math.max(nameScore, tagScore, categoryScore, descriptionScore);
      if (termQuality > 0) {
        // Report the user's word ("settings"), not the stem ("set").
        matchedTerms.add(term.word);
        coverageSum += termQuality;
        typoHit ||= isTypo;
        manifestHit ||= !isTypo && enhanced && contextTokens.has(term.stem);
      }

      if (!enhanced && contextTokens.has(term.stem) && containsTerm(doc, term.stem)) contextHits++;
    }

    const coverage = coverageSum / denominator;
    const contextCoverage = contextHits / denominator;

    const matchedPhrases =
      matchedTerms.size < 2
        ? []
        : queryBigrams
            .filter((bigram) =>
              (Object.keys(doc.sequences) as FieldName[]).some((field) =>
                hasAdjacentPair(doc.sequences[field], bigram.first, bigram.second),
              ),
            )
            .map((bigram) => bigram.words);
    const phraseBonus = Math.min(MAX_PHRASE_BONUS, matchedPhrases.length * PHRASE_BONUS);
    const nameBonus = Math.min(MAX_NAME_BONUS, nameHits * NAME_BONUS);

    // Multiple independent fields reinforce each other; a single weak field
    // does not. The bonus is deliberately small and capped.
    const synergy = matchedFields.size >= 2 ? Math.min(5, (matchedFields.size - 1) * 2) : 0;
    const bonuses = synergy + (manifestHit ? 4 : 5 * contextCoverage) + phraseBonus + nameBonus;
    // Don't let a pair of incidental prose terms stand in for the
    // author's own tags. A full short request can still match verbatim.
    const proseOnly =
      enhanced &&
      doc.fields.tags.size > 0 &&
      matchedTerms.size === 2 &&
      queryTerms.length > matchedTerms.size &&
      matchedFields.size === 1 &&
      matchedFields.has("description");
    const weakFragment =
      enhanced &&
      queryTerms.length > 1 &&
      matchedTerms.size === 1 &&
      matchedFields.size === 1 &&
      matchedFields.has("description");
    const score = Math.min(
      weakFragment || proseOnly ? SUPPORTING_FLOOR - 1 : 100,
      Math.round(100 * Math.sqrt(coverage) + bonuses),
    );

    const matched = Array.from(matchedTerms);
    const fields = Array.from(matchedFields);

    return {
      doc,
      skill: doc.skill,
      score,
      coverageSum,
      proseOnly,
      bonuses,
      matchedTerms: matched,
      matchedFields: fields,
      reason:
        matched.length === 0
          ? "No query terms matched"
          : `Matched ${matched.join(", ")} in ${fields.join(", ")}${
              matchedPhrases.length > 0 ? `; phrase: ${matchedPhrases.join(", ")}` : ""
            }${typoHit ? "; corroborated typo" : ""}${manifestHit ? "; project manifest" : ""}`,
    };
  });

  const matches = scored.filter((item) => item.matchedTerms.length > 0).sort(scoreOrder);
  const [leader, runnerUp] = matches;
  if (
    leader !== undefined &&
    leader.score < SUPPORTING_FLOOR &&
    leader.matchedTerms.length >= 2 &&
    leader.score - (runnerUp?.score ?? 0) >= MIN_CALIBRATION_LEAD
  ) {
    // Extra words that no skill can match often describe the user's situation.
    // Limit their influence only for a clear leader with corroborated evidence.
    // Indexed terms keep their full weight, including those matched by rivals.
    const conversationalDenominator = Math.min(
      denominator,
      indexedWeight * (1 + UNINDEXED_WEIGHT_LIMIT),
    );
    const conversationalScore = Math.round(
      100 * Math.sqrt(leader.coverageSum / conversationalDenominator) + leader.bonuses,
    );
    const distinctiveTerms = new Set(
      queryTerms
        .filter(
          (term) => !corrections.has(term.stem) && (df.get(term.stem) ?? 0) <= MAX_ANCHOR_DOCUMENTS,
        )
        .map((term) => term.stem),
    );
    const hasAnchor = [...distinctiveTerms].some(
      (term) => leader.doc.fields.name.has(term) || leader.doc.fields.tags.has(term),
    );
    if (
      !leader.proseOnly &&
      hasCorroboratedTerms(leader.doc, distinctiveTerms, query, splitTerms)
    ) {
      if (conversationalScore >= SUPPORTING_FLOOR) {
        leader.score = Math.min(RELEVANT_FLOOR - 1, conversationalScore);
        leader.reason += "; corroborated terms with limited weight for unindexed words";
      } else if (enhanced && hasAnchor && leader.score >= 30) {
        // A distinctive name/tag anchor plus another independent distinctive
        // match can support a clear leader despite competing generic vocabulary.
        leader.score = SUPPORTING_FLOOR;
        leader.reason += "; corroborated distinctive name or tag";
      }
    }
  }
  if (
    useTools &&
    querySequence.length === sequence.length &&
    (leader?.score ?? 0) < SUPPORTING_FLOOR
  )
    supportTool(query, scored);
  if (useTools && querySequence.length === sequence.length) supportDestination(query, scored);
  let fallbackTerms: AnalyzedToken[] | undefined;
  if (useTopics && !scored.some(({ score }) => score >= SUPPORTING_FLOOR)) {
    // Keep technical compounds in product names. Isolate Han cues without
    // changing token counts, quoted operands or baseline stemming.
    const topicQuery = query
      .replace(/(内存|泄漏|堆|快照|分配|占用|增长)/gu, " $1 ")
      .replace(/\b(?:TypeScript|JavaScript|GraphQL|iOS|macOS)(?=\b|[A-Z])/gu, (name) =>
        name.toLowerCase(),
      );
    const terms =
      topicQuery === query
        ? queryTerms
        : uniqueTokens(tokenizeSequence(topicQuery, false, splitTerms).slice(0, MAX_FACET_TERMS));
    if (!supportTopic(terms, scored)) fallbackTerms = terms;
  }
  if (useIntent && querySequence.length === sequence.length)
    supportIntent(query, scored, queryTerms);
  if (
    fallbackTerms &&
    !scored.some((candidate) => candidate.score >= SUPPORTING_FLOOR) &&
    sequence.length === querySequence.length
  )
    supportCapability(query, fallbackTerms, scored);
  if (useIntent && sequence.length === querySequence.length) focusWorkflow(query, scored);
  return scored;
}

export const lexicalProvider: CandidateProvider<LexicalOptions> = {
  score(task, skills, { baseline, disabledSignals }) {
    const splitTerms = !baseline && !disabledSignals.has("identifiers");
    const compareIds = idOrder(skills);
    const scoreOrder = (a: ScoredCandidate, b: ScoredCandidate) =>
      b.score - a.score || compareIds(a.skill.id, b.skill.id);
    const contextTokens = disabledSignals.has("project")
      ? new Set<string>()
      : readProjectSignals(task.cwd, baseline, (text) =>
          uniqueTokens(tokenizeSequence(text, false, splitTerms)).map(({ stem }) => stem),
        );
    const facets = baseline
      ? [
          task.explicitRequests.size || task.constraints.excludedSkillIds.size
            ? task.facets.join(" ")
            : task.prompt,
        ]
      : disabledSignals.has("facets")
        ? [task.facets.join(" ") || ""]
        : task.facets.length > 0
          ? task.facets
          : [""];
    const misses: ScoredCandidate[] = [];
    const sequences = facets.map((facet) => tokenizeSequence(facet, false, splitTerms));
    // A small number of substring checks costs less than unpacking a large
    // inventory. Bound this shortcut so long queries keep the regular path.
    const exactQuery =
      baseline && skills.length >= 64
        ? uniqueTokens(sequences[0] ?? []).map((t) => t.stem)
        : undefined;
    const docs = buildDocs(
      skills,
      splitTerms,
      misses,
      exactQuery && exactQuery.length <= 32 ? exactQuery : undefined,
    );
    const best = new Map<string, ScoredCandidate>();
    for (const item of misses) best.set(item.skill.id, item);
    for (const [i, facet] of facets.entries()) {
      for (const candidate of scoreFacet(
        scoreOrder,
        facet,
        sequences[i] ?? [],
        docs,
        contextTokens,
        !baseline,
        splitTerms,
        !baseline && !disabledSignals.has("typos"),
        !baseline && !disabledSignals.has("topics"),
        !baseline && !disabledSignals.has("tools"),
        !baseline && !disabledSignals.has("intent"),
      )) {
        const previous = best.get(candidate.skill.id);
        if (previous === undefined || candidate.score > previous.score) {
          best.set(candidate.skill.id, candidate);
        }
      }
    }

    if (task.explicitRequests.size) {
      for (const item of best.values()) {
        if (!task.explicitRequests.has(item.skill.id)) continue;
        item.score = 100;
        item.matchedTerms = [item.skill.id];
        item.matchedFields = ["id"];
        item.reason = "Explicit skill request";
      }
    }
    return [...best.values()].sort(scoreOrder);
  },
};
