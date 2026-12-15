import type { AgentType } from "./types.js";

const MAX_ANALYZED_LENGTH = 16_384;
const MAX_FACETS = 4;
const FOLLOW_UP =
  /^(?:ok(?:ay)?[, ]+)?(?:please +)?(?:do (?:it|that|this)|go ahead|continue|carry on|proceed|same again|try again|yes|yep)(?: +please)?[.!? ]*$/iu;
const FACET_BOUNDARY =
  /[;\n]+|\band\s+then\s+|,\s*and\s+(?=(?:add|audit|build|create|debug|design|document|fix|implement|optimi[sz]e|profile|review|test|write)\b)/giu;
const QUOTED = /“[^”\n]+”|‘[^’\n]+’|"[^"\n]+"|(?<![\p{L}\p{N}])'[^'\n]+'(?![\p{L}\p{N}])/gu;
// Limit masking to direct text operations. For example, "debug the uppercase
// conversion in ..." still needs its technical context.
const LITERAL_EDIT = [
  /^(?:uppercase|lowercase|capitali[sz]e)\b/iu,
  /^(?:convert|change|put|turn|rewrite|format)\b.*\b(?:capitalization|capitalisation|(?:title|sentence|upper|lower) case|uppercase|lowercase)\b/iu,
  /^(?:count|reverse|sort|reorder) (?:the )?(?:words?|letters?|characters?|lines?|syllables?)\b/iu,
  /^(?:give|show|return|extract|list)\b.*\b(?:first|last) (?:letter|character|word)\b/iu,
  /^(?:remove|strip) (?:the )?(?:parentheses|punctuation|spaces|commas|quotes)\b/iu,
  /^how many (?:letters|characters|words|syllables|times does (?:the )?(?:letter|word|character))\b/iu,
];

function isLiteralEdit(clause: string) {
  const request = clause.trim().replace(/^(?:(?:can|could|would) you )?(?:please )?/iu, "");
  return LITERAL_EDIT.some((pattern) => pattern.test(request));
}

/** Hide text being edited before parsing controls or scoring hybrid facets. */
export function maskQuotedOperands(prompt: string): string {
  const bounded = prompt.slice(0, MAX_ANALYZED_LENGTH);
  if (!/["“‘']/u.test(bounded)) return prompt;
  const quotes: string[] = [];
  // Protect delimiters inside quotes while identifying each edit's scope.
  const marked = bounded.replaceAll("\0", " ").replace(QUOTED, (quote) => {
    quotes.push(quote);
    return "\0";
  });
  if (!quotes.length) return prompt;
  let next = 0;
  let changed = false;
  const boundary = new RegExp(`(${FACET_BOUNDARY.source})`, FACET_BOUNDARY.flags);
  const masked = marked
    .split(boundary)
    .map((part) => {
      const edit = isLiteralEdit(part);
      return part.replaceAll("\0", () => {
        const quote = quotes[next++] ?? "";
        if (!edit) return quote;
        changed = true;
        return "...";
      });
    })
    .join("");
  return changed ? masked : prompt;
}

const SKILL_CONTROL =
  /^(?:please\s+)?(?:(do not use|don't use|skip|avoid|without)|use)\s+skill\s+([a-z0-9][a-z0-9_-]{0,63})[.!]?$/iu;
const TECHNOLOGY =
  /(?:^|[^\p{L}\p{N}_])(?<tech>c\+\+|c#|\.net|node\.js|tsx?|typescript|javascript|python|kotlin|rust|sql|k8s|kubernetes|docker|react)(?![\p{L}\p{N}_+#])/giu;

// Score the requested form of writing. A subject, recipient or personal
// backstory can mention a technology without asking for help using it.
const CREATIVE_REQUEST =
  /^(?:write|draft|compose|suggest|give me) (?:[\w-]+ ){0,3}(?:poem|limerick|joke|slogan|mascot|dialogue|haiku|greeting|invitation|eulogy|speech|pun|toast(?= to (?:the|our|my|a|an) ))(?= (?:for|to|about|between|celebrating|featuring) )/iu;
const NAMING_REQUEST =
  /^name (?:[\w-]+ ){0,2}(?:workshop|course|conference|podcast|newsletter|event|meetup)(?= (?:about|on|for) )/iu;
const INTERVIEW_REQUEST =
  /^(?:write|draft|suggest|prepare) (?:[\w-]+ ){0,3}questions? (?:about|on) [^.!?]+?(?= for (?:an? |the |our )?(?:podcast |interview |conference )?(?:guest|speaker|panelist|audience)\b)/iu;
const PERSONAL_REPLY =
  /^I (?:was|used to|worked|spent|missed|forgot|had|left|joined) [^.!?]+[.!?] ((?:please )?help me (?:apologi[sz]e|thank|congratulate|introduce myself|explain (?:my|the) (?:career|life|personal)\b).*)$/iu;
const OTHER_INSTRUCTION =
  /\b(?:and|then|also|but|before|after|to) (?:please )?(?:add|audit|build|change|check|create|debug|deploy|design|document|fix|implement|investigate|optimi[sz]e|profile|review|run|test|update|write)\b/iu;

function writingFocus(facet: string): string {
  const reply = PERSONAL_REPLY.exec(facet)?.[1];
  if (reply && !OTHER_INSTRUCTION.test(facet)) return reply;
  const request = facet.replace(/^(?:(?:can|could|would) you )?(?:please )?/iu, "");
  const form =
    CREATIVE_REQUEST.exec(request) ??
    NAMING_REQUEST.exec(request) ??
    INTERVIEW_REQUEST.exec(request);
  if (!form || OTHER_INSTRUCTION.test(request)) return facet;
  // A toast may be a UI control. Preserve implementation context in that case.
  if (
    /\btoast$/iu.test(form[0]) &&
    /\b(?:android|ios|ui|app|screen|button|notification|component|user|browser)\b/iu.test(request)
  )
    return facet;
  // Keep subsequent sentences, which may contain independent technical work.
  const next = request.search(/[.!?]\s/u);
  return form[0] + (next < 0 ? "" : request.slice(next));
}

export interface TaskEnvelope {
  /** Short-lived input for ranking and explanations. Never serialized by this module. */
  prompt: string;
  cwd: string;
  agent?: AgentType;
  explicitRequests: ReadonlySet<string>;
  technologies: ReadonlySet<string>;
  constraints: { excludedSkillIds: ReadonlySet<string> };
  facets: readonly string[];
}

export function splitIdentifiers(text: string): string {
  // Split HTTPRequest, but keep OAuth as one piece of lexical evidence.
  return text
    .normalize("NFKC")
    .replace(/(\p{Lu}{2})(\p{Lu}\p{Ll})/gu, "$1 $2")
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2")
    .replace(/\.net\b/giu, "dotnet");
}

export function analyzeTask(prompt: string, cwd: string, agent?: AgentType): TaskEnvelope {
  const bounded = prompt.slice(0, MAX_ANALYZED_LENGTH).normalize("NFKC").trim();
  const explicitRequests = new Set<string>();
  const excludedSkillIds = new Set<string>();
  const facets: string[] = [];
  for (const clause of bounded.split(FACET_BOUNDARY)) {
    const text = clause.trim();
    const control = SKILL_CONTROL.exec(text);
    const id = control?.[2]?.toLowerCase();
    if (id !== undefined) {
      (control?.[1] ? excludedSkillIds : explicitRequests).add(id);
    } else if (text && !FOLLOW_UP.test(text) && facets.length < MAX_FACETS) {
      facets.push(text);
    }
  }
  return {
    prompt,
    cwd,
    ...(agent && { agent }),
    explicitRequests,
    technologies: technologiesFor(facets),
    constraints: { excludedSkillIds },
    facets,
  };
}

function technologiesFor(facets: readonly string[]) {
  const technologies = new Set<string>();
  for (const match of splitIdentifiers(facets.join(" ")).matchAll(TECHNOLOGY)) {
    const tech = match.groups?.tech;
    if (tech) technologies.add(tech.toLowerCase());
  }
  return technologies;
}

export function focusWriting(task: TaskEnvelope): TaskEnvelope {
  const facets = task.facets.map(writingFocus);
  return facets.some((facet, i) => facet !== task.facets[i])
    ? { ...task, facets, technologies: technologiesFor(facets) }
    : task;
}

export function matchesNegativeTrigger(
  skillMetadata: Record<string, unknown>,
  facets: readonly string[],
): boolean {
  const patterns = skillMetadata.negative_triggers;
  if (!Array.isArray(patterns)) return false;
  const normalize = (text: string): string =>
    text
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}+#]+/gu, " ")
      .trim();
  const normalizedFacets = facets.map((facet) => ` ${normalize(facet)} `);
  return patterns.slice(0, 8).some((pattern) => {
    if (typeof pattern !== "string" || pattern.length > 80) return false;
    const trigger = normalize(pattern);
    return trigger.length >= 3 && normalizedFacets.some((facet) => facet.includes(` ${trigger} `));
  });
}
