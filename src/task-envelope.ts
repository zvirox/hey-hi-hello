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
  /^(?:spell|pronounce|which words|identify the (?:nouns|verbs|adjectives))\b/iu,
  /^(?:say|rewrite|put|change|convert|turn)\b.*\b(?:caps|past tense|present tense|future tense|passive voice|active voice)\b/iu,
  /^(?:uppercase|lowercase|capitali[sz]e|alphabetize)\b/iu,
  /^(?:convert|change|put|turn|rewrite|format)\b.*\b(?:capitalization|capitalisation|(?:title|sentence|upper|lower) case|uppercase|lowercase)\b/iu,
  /^(?:count|reverse|sort|reorder) (?:the )?(?:words?|letters?|characters?|lines?|syllables?)\b/iu,
  /^(?:give|show|return|extract|list)\b.*\b(?:first|last) (?:letter|character|word)\b/iu,
  /^(?:remove|strip) (?:the )?(?:parentheses|punctuation|spaces|commas|quotes)\b/iu,
  /^how many (?:letters|characters|words|vowels|consonants|syllables|times does (?:the )?(?:letter|word|character))\b/iu,
];

// A language exercise can contain a complete technical request as its
// example. Identify the operation before any embedded controls are parsed.
function languageExercise(request: string) {
  const text = request.trim().replace(/^(?:(?:can|could|would) you )?(?:please )?/iu, "");
  if (/^(?:debug|fix|implement|test|configure|build|investigate|design|audit)\b/i.test(text))
    return false;
  if (
    /\b(?:localization|translation|i18n|parser|regex|regular expression|unicode|compiler|algorithm|function|tests?|database|editor|API|script)\b/i.test(
      text,
    ) &&
    !/["“‘'\0]/.test(text)
  )
    return false;
  return (
    /^(?:write|make|form|compose|give me|create|construct|complete|finish|rearrange|correct|punctuate|rewrite|rephrase|shorten|simplify|choose|pick|suggest|find|provide|list|give|tell me)\b.{0,50}\b(?:sentences?|synonyms?|antonyms?|rhymes?|puns?|wordplay|anagrams?)\b/i.test(
      text,
    ) ||
    /^(?:use|put|include|combine)\b.*\b(?:in (?:a |one |the |a single |the same )?sentence|alphabetical order)\b/i.test(
      text,
    ) ||
    /^(?:what|which|is|are|does|how|do|tell me|identify|check|explain|correct|spell|pronounce|pluralize)\b.*\b(?:gramma\w*|part of speech|plural|singular|syllables?|pronounc\w*|spelled|spelling|capitalization|punctuation|verbs?|nouns?|adjectives?)\b/i.test(
      text,
    )
  );
}

function isLiteralEdit(clause: string) {
  const request = clause.trim().replace(/^(?:(?:can|could|would) you )?(?:please )?/iu, "");
  if (
    /^(?:translate|rephrase|paraphrase|proofread|spellcheck|correct|shorten|reword)\b/iu.test(
      request,
    )
  )
    return true;
  if (
    /\b(?:translate|translation|paraphrase|synonyms?|antonyms?|rhymes?|meaning of|definition of|spell(?:ing)?)\b/iu.test(
      request,
    ) &&
    !/^(?:fix|debug|implement|build|test|configure|audit|review)\b/iu.test(request)
  )
    return true;
  if (/^repeat(?: the (?:word|phrase|sentence))? $/iu.test(request.split("\0")[0] ?? ""))
    return true;
  return languageExercise(request) || LITERAL_EDIT.some((pattern) => pattern.test(request));
}

/** Hide text being edited before parsing controls or scoring enhanced facets. */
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
  /^(?:write|draft|compose|suggest|make|tell me|give me) (?:[\w-]+ ){0,3}(?:poem|limerick|joke|slogan|mascot|dialogue|haiku|greeting|invitation|story|riddle|caption|punchline|parable|birthday card|thank-you note|eulogy|speech|pun|toast(?= (?:to|about|for) ))(?= (?:for|to|about|between|celebrating|featuring) )/iu;
const NAMING_REQUEST =
  /^name (?:[\w-]+ ){0,2}(?:workshop|course|conference|podcast|newsletter|event|meetup)(?= (?:about|on|for) )/iu;
const INTERVIEW_REQUEST =
  /^(?:write|draft|suggest|prepare) (?:[\w-]+ ){0,3}questions? (?:about|on) [^.!?]+?(?= for (?:an? |the |our )?(?:podcast |interview |conference )?(?:guest|speaker|panelist|audience)\b)/iu;
const PERSONAL_REPLY =
  /^I (?:was|used to|worked|spent|missed|forgot|had|left|joined) [^.!?]+[.!?] ((?:please )?help me (?:apologi[sz]e|thank|congratulate|introduce myself|explain (?:my|the) (?:career|life|personal)\b).*)$/iu;
// In a conversion request the input is source material. Keep the requested
// document and its constraints, including any subsequent instructions.
const DOCUMENT_CONVERSION =
  /^(?:turn|convert|rewrite|transform) [^.!?]{1,160}? (?:as|into) (?:an? |the )?((?:[\w-]+ ){0,2}(?:runbook|readme|guide|documentation)\b.*)$/iu;
// An event can be the setting for a physical or personal question. Retain
// requests for the event materials themselves and any following sentences.
const EVENT_SETTING =
  /\b(?:for|before|after|during|while (?:I|we) (?:give|attend|deliver)) (?:an? |the |my |our )?(?:[\w-]+ ){0,2}(?:meeting|conference|interview|speech|presentation|workshop)(?=[.?!]|$| (?:at|on|in) )/iu;
const EVENT_MATERIAL =
  /\b(?:notes?|agenda|minutes|slides?|transcri\w+|record\w+|brief\w*|summar\w+|write|draft|prepare|plan|present|schedule|design|make|create|edit|build|generate|publish|rehearse)\b/iu;
const OTHER_INSTRUCTION =
  /\b(?:and|then|also|but|before|after|to) (?:please )?(?:add|audit|build|change|check|create|debug|deploy|design|document|fix|implement|investigate|optimi[sz]e|profile|review|run|test|update|write)\b/iu;

// Distinguish work on words, an audience or a physical object from
// working on the technology those words happen to name. Match just one
// sentence and keep later instructions available for separate routing.
const PRESENTATION =
  /^(?:write|draft|create|give me|suggest|brainstorm|generate|come up with|pick|choose|find|make) (?:[\w-]+ ){0,3}(?:title|name|tagline|theme|headline|slogan|pun|mnemonic|synonym|antonym|rhyme|nickname|metaphor|analogy)s?(?= (?:on|about|for|involving|using|with|that|based on) )/iu;
const SOCIAL =
  /^(?:(?:write|draft|compose|send) (?:[\w-]+ ){0,3}(?:message|note|card|email|letter) (?:to )?(?:thank\w*|congratulat\w*|apologi\w*)|(?:help me )?(?:plan|organize|choose|order|arrange|book|recommend) (?:[\w-]+ ){0,3}(?:party|lunch|dinner|breakfast|venue|catering|snacks|seating|travel))\b/iu;
const FIGURATIVE = [
  [/\b(?:game|board|scor\w*|tournament|stones?)\b/i, /\bgo\b/gi],
  [/\b(?:metal|iron|steel|chain|bicycle|bike|pan|stain|paint)\b/i, /\brust\b/gi],
  [/\b(?:sink|plumbing|pipe|faucet|roof|water|kitchen|bathroom)\b/i, /\bleaks?\b/gi],
  [/\b(?:snake|reptile|constrictor|enclosure|venom)\b/i, /\bpython\b/gi],
] as const;
const TECHNICAL_WORK =
  /\b(?:program\w*|code|implement|debug|software|function|algorithm|compiler|app|rustc|cargo|goroutine|memory|process|script|server|library|test|class|package|module|simulation|simulator)\b/i;

function incidentalFocus(request: string): string | undefined {
  if (
    /^(?:change|rewrite|convert|turn) \.\.\. (?:into |to )?(?:sentence|title) case[.!?]?$/i.test(
      request,
    )
  )
    return request.slice(request.indexOf("...") + 3).trim();
  const end = request.search(/(?<!\.)[.!?]\s/u);
  const sentence = end < 0 ? request : request.slice(0, end);
  const tail = end < 0 ? "" : request.slice(end);
  if (/\b(?:wear|outfit|dress code|attire)\b/iu.test(sentence) && !TECHNICAL_WORK.test(sentence)) {
    const attire = sentence.replace(
      / (?:at|to|for|during) (?:[\w-]+ ){0,4}(?:meeting|interview|conference|workshop)\b.*$/iu,
      "",
    );
    if (attire !== sentence) return attire + tail;
  }
  const form = PRESENTATION.exec(sentence) ?? SOCIAL.exec(sentence);
  if (form) return form[0].replace(/^plan /i, "") + tail;
  if (TECHNICAL_WORK.test(sentence)) return;
  for (const [context, word] of FIGURATIVE) {
    if (!context.test(sentence)) continue;
    const focused = sentence.replace(word, " ").trim();
    if (focused && focused !== sentence) return focused + tail;
  }
}

// Separate explicit refusals from symptoms ("not working") and quality
// constraints ("without downtime", "without changing behaviour").
const DECLINED_TASK =
  /^(?:please )?(?:(?:do not|don['’]t) (?!skip|avoid|ignore|forget|miss|stop)|(?:never|avoid) (?=use |run |write |create |review |deploy |test |install )|i don['’]t want |no need to |ignore |skip )/iu;
const CONTRAST =
  /(?:,\s*(?:(?:but|and)\s+)?|\s+(?:but|and)\s+)(?:not (?!only\b|just\b|working\b|found\b|sure\b|yet\b)|no |skip |ignore |leave (?=[^.!?]{1,140} (?:alone|untouched|as is|for later))|do not |don['’]t |avoid )|\s+(?:instead of|rather than|without (?:running|using|doing|making|creating|writing|touching|addressing|fixing|reviewing|deploying|resolving|editing|publishing|sending))\s+/iu;
// An already completed step or one explicitly put off is context. Keep
// problem reports like "the build still fails after review" intact.
const BACKGROUND_STEP =
  /^(?:please )?leave [^.!?]{1,140} (?:alone|untouched|as is|for later)[.!]?$/i;
const FINISHED_STEP =
  /^(?:(?:the|all|our|my|these|those|review|code|build|ci) ){0,4}(?:comments?|threads?|checks?|jobs?|reviews?|builds?|tasks?) (?:can wait|(?:are |is |were |have been )?(?:already )?(?:resolved|done|handled|passed|complete|finished))[.!]?$/i;
const NEXT_REQUEST =
  /(?<=[.!?])\s+|(?:,\s*|\s+but\s+)(?=(?:please )?(?:add|address|audit|build|check|compare|create|debug|deploy|design|document|fix|implement|investigate|measure|reply|research|resolve|review|run|test|update|write)\b)/iu;
const SOURCE_MATERIAL =
  /^(?:please )?(?:turn|transform|convert|distill|synthesize|summarize|condense) [^.!?]{1,140}? (?:into|as) (?:an? |the )?([^.!?]{0,80}\b(?:newsletters?|announcements?|reports?|briefs?|agendas?|slides?|action items?|guides?|implementation plans?|tasks?|wiki pages?|faqs?|summaries|summary|readme)\b.*)$/iu;
const WRITTEN_OUTPUT =
  /^(?:please )?(?:write|draft|prepare|compose|produce) ([^.!?]{1,65}\b(?:newsletter|announcement|report|brief|agenda|guide|readme)) (?:based on|from|using) [^.!?]+(?=[.!?]?$)/iu;

function requestedWork(text: string) {
  const creative =
    /^(?:(?:can|could|would) you )?(?:please )?(?:write|compose|give me|create|make|suggest|draft|invent|come up with) (?:[\w-]+ ){0,4}(one-liner|line|verse|text message|riddle|pun|headline|tagline|caption|story|joke|slogan|motto|rhyme|lyrics?|clue|postcard|greeting)s?\b/i.exec(
      text,
    );
  if (
    creative?.[1] &&
    !/\b(?:code|command|script|shell|SQL|regex|function|program|component|config|file|log|terminal|css|html)\b/i.test(
      text,
    ) &&
    !OTHER_INSTRUCTION.test(text) &&
    !/[.!?]\s/.test(text)
  )
    return creative[1];
  if (languageExercise(text) && !OTHER_INSTRUCTION.test(text) && !/[.!?]\s/.test(text)) {
    // Keep the requested language operation available to a writing skill.
    const operation =
      /\b(?:sentences?|synonyms?|antonyms?|rhymes?|puns?|wordplay|anagrams?|alphabetical order|gramma\w*|part of speech|plural|singular|syllables?|pronounc\w*|spelled|spelling|capitalization|punctuation|verbs?|nouns?|adjectives?)\b/i.exec(
        text,
      );
    if (operation) return `grammar ${operation[0]}`;
  }
  // Keep quoted errors intact when searching for refusals and boundaries.
  const quotes: string[] = [];
  const protectedText = text.replaceAll("\0", " ").replace(QUOTED, (quote) => {
    quotes.push(quote);
    return `\0${quotes.length - 1}\0`;
  });
  const parts = protectedText.split(NEXT_REQUEST);
  const kept = parts.map((part) => {
    if (
      DECLINED_TASK.test(part) ||
      BACKGROUND_STEP.test(part) ||
      (parts.length > 1 && FINISHED_STEP.test(part))
    )
      return "";
    const contrast = CONTRAST.exec(part);
    if (contrast) return part.slice(0, contrast.index).trim();
    // Comparing multiple sources is itself requested work. Preserve their
    // location for the workflow scorer even when a brief is the output.
    if (
      OTHER_INSTRUCTION.test(part) ||
      (/\b(?:compare|research|synthesi[sz]e|brief|report)\b/i.test(part) &&
        /\b(?:multiple|across|several|compare|citations?)\b/i.test(part) &&
        /\b(?:sources|pages|documents|notes|docs)\b/i.test(part))
    )
      return part;
    return SOURCE_MATERIAL.exec(part)?.[1] ?? part.replace(WRITTEN_OUTPUT, "$1");
  });
  if (kept.every((part, i) => part === parts[i])) return text;
  return kept
    .filter(Boolean)
    .join(" ")
    .replace(/\0(\d+)\0/g, (_, n) => quotes[Number(n)] ?? "");
}

function writingFocus(facet: string): string {
  const reply = PERSONAL_REPLY.exec(facet)?.[1];
  if (reply && !OTHER_INSTRUCTION.test(facet)) return reply;
  const request = facet.replace(/^(?:(?:can|could|would) you )?(?:please )?/iu, "");
  if (!OTHER_INSTRUCTION.test(request)) {
    const focused = incidentalFocus(request);
    if (focused) return focused;
  }
  if (!EVENT_MATERIAL.test(request) && !OTHER_INSTRUCTION.test(request)) {
    const setting = request.replace(EVENT_SETTING, "").trim();
    if (setting && setting !== request) return setting;
  }
  const document = DOCUMENT_CONVERSION.exec(request)?.[1];
  if (document && !OTHER_INSTRUCTION.test(request)) return document;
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
  return (
    text
      .normalize("NFKC")
      // A platform name is one cue. Splitting it can manufacture a phrase
      // bonus for every unrelated action supported on the same platform.
      .replace(
        /\b(?:GitHub|GitLab|BitBucket|TypeScript|JavaScript|WebKit|PyTorch|NumPy|CloudFlare)\b/gu,
        (brand) => brand.toLowerCase(),
      )
      .replace(/\b([A-Z]{2,})s\b/gu, "$1")
      .replace(/([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])(?=[A-Za-z])/gu, "$1 ")
      .replace(/([A-Za-z])(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu, "$1 ")
      .replace(/(\p{Lu}{2})(\p{Lu}\p{Ll})/gu, "$1 $2")
      .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2")
      .replace(/\.net\b/giu, "dotnet")
  );
}

export function analyzeTask(prompt: string, cwd: string, agent?: AgentType): TaskEnvelope {
  const bounded = prompt.slice(0, MAX_ANALYZED_LENGTH).normalize("NFKC").trim();
  const explicitRequests = new Set<string>();
  const excludedSkillIds = new Set<string>();
  let technologies: Set<string> | undefined;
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
    // Baseline ranking needs explicit controls but never reads technologies.
    get technologies() {
      technologies ??= technologiesFor(facets);
      return technologies;
    },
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
  const facets = task.facets.map(requestedWork).filter(Boolean).map(writingFocus);
  return facets.length !== task.facets.length || facets.some((facet, i) => facet !== task.facets[i])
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
