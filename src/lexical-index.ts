import { hash } from "node:crypto";
import { tokenizeSequence } from "./lexical-tokenizer.js";
import type { SkillRecord } from "./types.js";

// Bump when stemming, normalization, synonyms or the packed field order changes.
const TOKENIZER_VERSION = 2;
interface Packed {
  version: number;
  digest: string;
  basic: string;
  enhanced?: string;
}
type Inputs = [name: string, tags: string, category: string, description: string];

// Keep derived fields out of public records and JSON responses. A caller may
// modify its record after scanning, so check the current fields on every use.
const indexed = new WeakMap<SkillRecord, { inputs: Inputs; packed: Packed }>();

function inputsOf(skill: SkillRecord): Inputs {
  return [skill.name, skill.tags.join(" "), skill.category ?? "", skill.description];
}

function digest(skill: SkillRecord, inputs: Inputs, basic: string, enhanced?: string) {
  return hash(
    "sha256",
    JSON.stringify([TOKENIZER_VERSION, skill.contentHash, inputs, basic, enhanced]),
  );
}

function stems(value: string, enhanced: boolean) {
  return tokenizeSequence(value, false, enhanced).map((token) => token.stem);
}

// Neither whitespace nor tabs can occur inside a stem. Retain repeats for
// phrase matching, avoiding a JSON object for every word.
function pack(skill: SkillRecord, inputs: Inputs): Packed {
  const fields = inputs.map((text) => stems(text, false).join(" "));
  const basic = fields.join("\t");
  // Plain ASCII without identifier boundaries or special language names
  // has the same token stream in both modes.
  const alternate = inputs
    .map((text, i) =>
      /[^ -~]|[a-z0-9][A-Z]|[A-Z]{3}[a-z]|[A-Z]{2}s\b|[+#]|\.[nN][eE][tT]/u.test(text)
        ? stems(text, true).join(" ")
        : fields[i],
    )
    .join("\t");
  const enhanced = alternate === basic ? undefined : alternate;
  return {
    version: TOKENIZER_VERSION,
    digest: digest(skill, inputs, basic, enhanced),
    basic,
    ...(enhanced !== undefined ? { enhanced } : {}),
  };
}

function valid(value: unknown, skill: SkillRecord, inputs: Inputs): value is Packed {
  if (!value || typeof value !== "object") return false;
  const { version, digest: saved, basic, enhanced } = value as Partial<Packed>;
  return (
    version === TOKENIZER_VERSION &&
    typeof basic === "string" &&
    (enhanced === undefined || typeof enhanced === "string") &&
    saved === digest(skill, inputs, basic, enhanced)
  );
}

export function indexMetadata(skill: SkillRecord, cached: unknown) {
  const inputs = inputsOf(skill);
  const packed = valid(cached, skill, inputs) ? cached : pack(skill, inputs);
  indexed.set(skill, { inputs, packed });
  return packed;
}

export function metadataSequences(
  skill: SkillRecord,
  enhanced: boolean,
  exactQuery?: readonly string[],
) {
  const cached = indexed.get(skill);
  const inputs = inputsOf(skill);
  if (cached && inputs.every((text, i) => text === cached.inputs[i])) {
    const { packed } = cached;
    // A substring miss proves absence. False positives (e.g. "go" in
    // "cargo") still go through exact field matching. Never prefilter
    // enhanced requests, which can match without sharing a stem.
    if (!enhanced && exactQuery && !exactQuery.some((stem) => packed.basic.includes(stem))) return;
    const fields = (enhanced ? (packed.enhanced ?? packed.basic) : packed.basic).split("\t");
    const [name, tags, category, description] = fields.map((field) =>
      field ? field.split(" ") : [],
    );
    if (fields.length === 4 && name && tags && category && description)
      return { name, tags, category, description };
  }
  return {
    name: stems(inputs[0], enhanced),
    tags: stems(inputs[1], enhanced),
    category: stems(inputs[2], enhanced),
    description: stems(inputs[3], enhanced),
  };
}
