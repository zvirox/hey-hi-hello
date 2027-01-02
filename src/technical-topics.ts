// Each row connects two independent groups of request terms to vocabulary
// that a skill author might use in the name, tags or description. No skill ids or paths.
// The first metadata term can stand on its own. Other terms need a second hit.
// Keep ambiguous terms (cargo, shell, chart, session...) conditional.
type Topic = readonly [subject: string, context: string, metadata: string];

export const TECHNICAL_TOPICS: readonly Topic[] = [
  // Tool vocabulary and failure modes often imply a specialist without
  // naming the operation. Keep each tied to independent context.
  [
    "rust rustc cargo",
    "panic panics lifetime reference move moved borrow type trait crate code compile compiler program enum struct ownership async result option error library dependency build workspace",
    "rust cargo",
  ],
  [
    "serde tokio",
    "json serialize deserialize struct async spawn runtime await task thread",
    "rust cargo tokio",
  ],
  [
    "borrow borrowing mutable lifetime",
    "closure ownership returned returning reference compiler variable",
    "rust borrowing cargo",
  ],
  [
    "classifier classification model training prediction",
    "loss trained predicting validation accuracy overfitting threshold imbalance imbalanced metrics roc auc precision recall baseline split leakage labels generalize data drift",
    "ml training prediction evaluation",
  ],
  [
    "threshold detector classifier",
    "false positives negatives sensitivity specificity predictions",
    "ml training prediction",
  ],
  [
    "translation translated translator translators locale localization languages",
    "label labels placeholder placeholders order strings interface menus keys translation missing fallback formatting date dates language currency plural plurals",
    "i18n localization translation",
  ],
  [
    "arabic hebrew rtl",
    "layout interface sidebar alignment direction localization translation",
    "i18n localization layouts",
  ],
  [
    "trace track correlate",
    "requests request services spans hops latency",
    "observability tracing logging",
  ],
  [
    "grafana prometheus telemetry alerting monitor",
    "throughput errors latency saturation production metrics requests dashboard",
    "observability metrics logging",
  ],
  [
    "exception traceback fails hangs crash freezes incorrect bug broken",
    "cause causes reproduce diagnose investigate isolate sporadic sometimes production regression narrow intermittent",
    "debugging troubleshooting bisect",
  ],
  [
    "duplicate identical duplicated repeated shared",
    "helper logic functions methods modules classes implementation reusable",
    "refactor refactoring duplication",
  ],
  [
    "class module function method",
    "responsibility responsibilities decompose untangle split apart smaller maintainable",
    "refactor refactoring maintainability",
  ],
  [
    "graphql resolver",
    "objects type field fields schema mutation query nested batch list null response database resolvers",
    "graphql resolver",
  ],
  [
    "workflow pipeline automation",
    "release publish artifact artifacts runner trigger branch push",
    "ci workflow pipelines",
  ],
  [
    "request requests",
    "hop hops spans correlation distributed microservice microservices",
    "observability tracing logging",
  ],
  [
    "vec str",
    "moves moved consumes clone borrow unwrap lifetime ownership",
    "rust cargo borrowing",
  ],
  [
    "predictor prediction forecast classifier regression",
    "partition evaluate observations train test split features scores validation fitting",
    "ml training prediction",
  ],
  [
    "accuracy precision recall",
    "model dataset class validation test ensemble network fraud training",
    "ml training prediction",
  ],
  [
    "currencies currency decimal dates numbers",
    "country separators local formatting localize language regional translations",
    "i18n localization translation",
  ],
  [
    "failure fails error bug result",
    "occasional intermittent sporadic reproduce traceback offending pinpoint flaky",
    "debugging troubleshooting",
  ],
  [
    "access permissions authorization",
    "bypass circumvent unauthorized someone another account tenant",
    "owasp idor authorization",
  ],
  [
    "credentials passwords secrets",
    "committed repository accidentally exposed plaintext leaked",
    "owasp security credentials",
  ],
  [
    "metrics counters histogram histograms",
    "collect instrument report services worker server production latency",
    "observability logging metrics",
  ],
  [
    "nested repeated duplicate",
    "flatten simplify guard extract branches conditionals",
    "refactor refactoring simplify",
  ],
  [
    "feedback review suggestions",
    "merge merging diff patch pull change changes proposed",
    "review quality diff",
  ],
  [
    "crate rustc rust",
    "pub visibility edition modules lib macros imports bounds lifetime thread send derive associated iterator enum move",
    "rust cargo",
  ],
  [
    "validation dataset",
    "holdout cross fold features training imbalance generalization prediction predictions",
    "ml training prediction",
  ],
  [
    "gettext icu locale language",
    "strings files labels messages picker switch fallback counts format formatting english translation translations",
    "i18n localization translation",
  ],
  [
    "function result returns output",
    "unexpected unexpectedly incorrect pinpoint debugger wrong diagnose",
    "debugging troubleshooting",
  ],
  [
    "sometimes occasionally intermittent",
    "missing loses dropped disappear hangs failure timeout fails",
    "debugging troubleshooting",
  ],
  [
    "naming code method",
    "readable readability simplify restructure clarity maintainability easier",
    "refactor maintainability simplify",
  ],
  [
    "separate untangle split",
    "responsibilities concerns logic business coupled",
    "refactor refactoring maintainability",
  ],
  ["changes patch diff", "correctness readability", "review quality diff"],
  [
    "branch diff patch",
    "approval blockers merging feedback regression concerns",
    "review quality diff",
  ],
  [
    "checks builds",
    "parallel runners matrix merge dependencies artifacts lint",
    "ci actions workflow",
  ],
  // Runtime symptoms and desired outcomes can identify the operation
  // even when a user doesn't know the tool or framework name.
  [
    "ram memory heap allocations",
    "allocating allocate allocation growing increase freed reclaim release resident retain retained rising steadily idle",
    "profiling memory heap",
  ],
  [
    "process worker server program application",
    "bottleneck cpu spending time hotspots overhead throughput",
    "profiling cpu performance",
  ],
  [
    "revision change commit",
    "broke breaking introduced caused culprit responsible pinpoint narrow",
    "debugging bisect",
  ],
  [
    "crash crashes hangs failing failed",
    "intermittently occasionally reproduce diagnose trace investigate root cause track pinpoint",
    "debugging troubleshooting",
  ],
  [
    "crate rustc cargo",
    "compiler compile compilation moved borrowing ownership reference feature error",
    "rust cargo",
  ],
  [
    "cards sidebar navigation menu",
    "wrap spill overflow viewport mobile width resize",
    "frontend css responsive",
  ],
  [
    "url identifier parameter id",
    "else other another access visitor private someone somebody",
    "owasp idor security",
  ],
  [
    "csv dataframe records dataset",
    "totals breakdown group summarize plot chart distribution",
    "pandas analysis",
  ],
  [
    "newsletter announcement",
    "staff employees company internal team",
    "newsletter internal communication",
  ],
  // Link user-visible symptoms to specialist vocabulary. The metadata
  // side still has to distinguish a provider in the current inventory.
  [
    "bottleneck latency throughput",
    "slower slow longer workload load requests processing response milliseconds seconds",
    "profiling performance cpu memory",
  ],
  [
    "process daemon server",
    "rss resident footprint usage grows climbing increasing spikes",
    "profiling memory",
  ],
  [
    "application app service",
    "crashes exits hangs randomly freezes unresponsive disappears intermittently",
    "debugging troubleshooting",
  ],
  [
    "reproduce regression bug issue",
    "random locally production steps environment consistently reliable isolate trace",
    "debugging troubleshooting",
  ],
  [
    "rust rustc",
    "string threads reference struct clone arc enum option result iterator match trait closure generic crate package install compile linking send sync mutable vector macro library",
    "rust cargo",
  ],
  [
    "e0382 e0502 e0597 e0499",
    "function string reference borrowed variable moved",
    "rust borrow ownership",
  ],
  [
    "python pytest unittest",
    "test patch assert cases order function dependency fake coverage flaky mock returns exceptions",
    "pytest testing",
  ],
  [
    "artifact jobs workflow",
    "tag publish push pull branch green triggered release runner schedule",
    "ci workflow actions",
  ],
  [
    "github",
    "push failed checks workflow jobs runner pipeline matrix cache",
    "ci workflow actions",
  ],
  [
    "endpoint file download",
    "outside traversal arbitrary unauthorized disclosure",
    "owasp vulnerabilities security",
  ],
  [
    "tokens passwords secrets credentials",
    "plaintext exposed output prints printed printing redact sensitive debug dump log logs reports logged leak leaked exposure",
    "owasp vulnerabilities security",
  ],
  [
    "password identity sign sso",
    "visits remember provider single credentials authenticate login store federation",
    "authentication oauth session",
  ],
  [
    "quickstart quick manual tutorial troubleshooting",
    "examples command cli section tool users setup steps",
    "readme guide documentation",
  ],
  [
    "proportion percentage counts average breakdown",
    "category responses observations values entries respondents sample grouped group",
    "pandas dataset aggregation distribution chart",
  ],
  [
    "reader readers narrator voiceover talkback",
    "blind chart contents navigation accessibility labels",
    "accessibility wcag aria",
  ],
  [
    "responsive website",
    "dashboard sidebar navigation cards grid page mobile landing layout",
    "frontend css responsive",
  ],
  [
    "container docker dockerfile",
    "package server root user slim minimal dependencies base binary runtime",
    "docker container",
  ],
  [
    "column schema table",
    "rename change remove safely production compatible online running deployment versions",
    "migration database",
  ],
  [
    "paint lighthouse",
    "speed browser latency startup load vitals",
    "lighthouse paint performance browser",
  ],
  ["api private signing", "keys secrets credentials", "owasp security vulnerabilities"],
  ["merge rebase", "conflict upstream downstream branch head commit resolve", "git rebase merge"],
  [
    "endpoint object resource",
    "tenant somebody unauthorized permission ownership",
    "owasp idor security",
  ],
  ["stack flame", "sampled samples inclusive startup overhead profiler", "profiling cpu memory"],
  // Implicit tasks pair an artifact or runtime with a symptom, constraint
  // or operation. Neither a product name nor a generic verb is enough.
  [
    "tabbing tab blind",
    "outline focus screen announce field trap mouse navigate",
    "accessibility wcag aria",
  ],
  ["status resource", "response malformed endpoint client payload http", "rest api"],
  [
    "pr pull",
    "linter lint checks runner pipeline ci artifacts dependencies",
    "ci workflow actions",
  ],
  [
    "pr patch diff",
    "correctness maintainer bugs risk feedback regression review findings readability",
    "review quality diff",
  ],
  [
    "plot totals median average",
    "quarterly transactions breakdown grouped region columns records",
    "pandas visualization aggregation",
  ],
  [
    "column index schema",
    "batch batches locking locks downtime rows backfill nullable revert",
    "migration database",
  ],
  [
    "minimal intermittent regression sporadic",
    "reproduction example reproduce failure bisect isolate culprit",
    "debugging troubleshooting",
  ],
  [
    "contributors prerequisites",
    "instructions setup install locally repository repo",
    "documentation readme",
  ],
  ["page cards", "stack narrow mobile phones tablet breakpoints responsive", "frontend css layout"],
  ["kubectl pods", "start traffic workloads requests rollout ready replicas", "kubernetes"],
  [
    "memory heap",
    "holding climbs grow increasing objects consumption usage footprint",
    "profiling memory",
  ],
  [
    "method function class",
    "untangle split simplify nested duplication complex",
    "refactor maintainability",
  ],
  ["id identifier url", "tenant unauthorized customer permission", "owasp idor security"],
  ["posix sh bash", "spaces filenames loop files pipe variables arguments wildcard", "bash shell"],
  [
    "android activity",
    "rotate rotation configuration lifecycle restore phone input",
    "android kotlin",
  ],
  ["kotlin jetpack", "screen compose state navigation ui", "kotlin android"],
  ["swift ios", "stack navigate push screen controller layout ui", "swift ios"],
  [
    "goroutines channel mutex",
    "hang block stuck cancellation worker timeout parallel",
    "go concurrency",
  ],
  [
    "resolver schema graphql",
    "loader dataloader batch null query subscription nested",
    "graphql resolver",
  ],
  [
    "locale multilingual languages",
    "message dates plural script currency formatting string",
    "localization translation",
  ],
  [
    "metric logs logging alerts",
    "instrument dashboard tracing errors monitoring latency request production",
    "observability logging metrics",
  ],
  [
    "model classifier",
    "accuracy training precision recall heldout generalization evaluation test unseen",
    "training evaluation prediction",
  ],
  ["test python", "monkeypatch pytest parametrize parametrized unittest", "pytest testing"],
  [
    "query join",
    "index indexes full scan plan slow latency timeout optimize speed faster explain",
    "sql performance index",
  ],
  [
    "untrusted user input",
    "injection ssrf xss credentials vulnerability vulnerabilities exploit",
    "owasp security vulnerabilities",
  ],
  [
    "password login session",
    "sign cookies expire authentication secure hash logout",
    "authentication oauth",
  ],
  ["git branch commits", "recover reset conflict history restore undo merge", "git rebase"],
  ["docker container", "build image stage runtime registry compose port", "docker container"],
  [
    "react rendering",
    "renders props memoization slow rerenders updates hooks expensive",
    "react memoization performance",
  ],
  ["rust borrow", "checker lifetime traits async ownership reference compiler", "rust cargo"],
  ["workspace manifest", "dependency feature crate rustc cargo", "rust cargo"],
  [
    "data codebook dataset",
    "monthly extracts counts variables aggregation statistics",
    "pandas analysis dataset",
  ],
  ["css web", "responsive flex grid interface browser mobile width layout", "css html layout"],
  [
    "react",
    "bundle size rendering memoize performance rerender profiler",
    "react bundle performance",
  ],
  ["xcode ios", "simulator apple target build swift linker archive", "swift xcode simulator"],
  ["git rebase branch", "commits resolve recover squash conflict history", "commit rebase branch"],
  [
    "function method code",
    "simplify extract reduce restructure duplicate refactor rename",
    "extract duplication simplify function",
  ],
  [
    "bug flaky failure trace",
    "isolate regression failing stack reproduce intermittent",
    "regression reproduce failure",
  ],
  ["ios xcode", "navigation signing extension simulator stack", "swift xcode navigation"],
  ["bash posix shell", "quote filenames newlines tar loop wildcard glob", "bash quoting arrays"],
  ["accessible accessibility", "names keyboard buttons screen label form", "wcag keyboard aria"],
  [
    "browser web css",
    "dialog controls scroll width overflow flex responsive",
    "css layout component",
  ],
  ["git commit", "split push merge rama rebase local conflict", "commit merge rebase"],
  // Symptoms, artifacts and actions used when the request omits the name
  // of the specialty. Each pair still needs an unambiguous metadata match.
  [
    "nvda voiceover jaws screenreader aria",
    "focus announce silent announcements label button form keyboard reader",
    "wcag accessibility aria",
  ],
  [
    "wcag teclado",
    "contraste navegación teclado accesibilidad contrast focus",
    "wcag accessibility",
  ],
  ["cursor pagination", "response client results ordering stable sort listing", "rest api"],
  [
    "refresh revoke rotation bearer",
    "token cookie authentication credentials oauth session",
    "authentication oauth",
  ],
  [
    "patch diff reviewer",
    "review regression feedback comment quality risk blocking",
    "review pull",
  ],
  [
    "csv spreadsheet dataset",
    "compare total graph average summary group median pivot",
    "pandas dataset chart",
  ],
  [
    "postgres database table",
    "column nullable null timestamp backfill downtime schema reversible alter",
    "migration database",
  ],
  [
    "plural singular rtl",
    "language count arabic plural mirror translation string text",
    "localization translation plural",
  ],
  [
    "correlation trace span tracing structured",
    "log telemetry request distributed metrics propagation service events sink",
    "observability logging tracing metrics",
  ],
  [
    "tenant tenants sensitive untrusted",
    "leak exposure isolation permission authorization input",
    "owasp vulnerability security",
  ],
  ["rust rustc cargo", "préstamo compilador compilación", "rust cargo"],
  [
    "goroutine channel mutex",
    "cancel shutdown panic send race worker concurrency leak",
    "golang concurrency",
  ],
  [
    "flaky intermittent regression",
    "isolate bisect reproduce failure failing repro",
    "debugging troubleshooting",
  ],
  [
    "dockerfile container image",
    "layer multistage stage buildkit compose dockerfile",
    "docker dockerfile container",
  ],
  [
    "pytest monkeypatch conftest",
    "assertion coverage mock fixture parametrized tests setup temporary patch isolation teardown",
    "pytest testing",
  ],
  [
    "classifier model training",
    "auc validation predictive prediction baseline leakage overfit",
    "training prediction evaluation",
  ],
  [
    "react",
    "freezes lag stalls render profiler memo virtualization rerender performance",
    "react profiler memoization",
  ],
  ["swiftui xcode", "sheet dismiss navigation simulator state", "swiftui swift ios"],
  ["compose viewmodel gradle", "rotation android state kotlin lifecycle", "android kotlin"],
  [
    "css html browser",
    "screen breakpoint width sidebar scroll responsive component",
    "frontend css html",
  ],
  ["bash shell", "quoting loop glob whitespace filename portable variable", "bash shell"],
  ["sql postgres", "explain join sequential slow execution scan index", "sql query performance"],
  ["head reflog branch", "detached git merge commit cherry checkout reset", "git rebase"],
  ["guide", "prerequisite command setup", "guide docs readme"],
  ["readme", "install prerequisite command example setup", "documentation readme"],
  ["内存 堆", "泄漏 快照 分配 占用 增长", "profiling memory"],
  ["assistive", "technology label text keyboard navigation", "wcag accessibility"],
  ["session", "sign revoke stolen expire logout", "authentication oauth"],
  ["matrix", "runner job release artifacts pipeline", "ci workflow actions"],
  [
    "group aggregate",
    "counts histogram distribution dataset",
    "pandas dataset aggregation distribution chart",
  ],
  ["readme", "variable default option example environment", "documentation readme"],
  [
    "prometheus opentelemetry",
    "instrument histogram duration metric span",
    "observability metric tracing",
  ],
  ["localize localization", "currency dates language string", "localization translation"],
  ["ios xcode", "crash device launch simulator", "ios swift"],
  ["quote quoting", "argument shell script bash", "bash shell"],
  [
    "cpu heap rss",
    "allocation leak hotspot retained memory usage flame snapshot",
    "profiling memory",
  ],
  [
    "rust cargo",
    "crate trait mut vec borrow lifetime ownership workspace dependency feature manifest binary compiler",
    "rust cargo",
  ],
  ["borrow lifetime", "slice buffer reference mutable ownership", "rust"],
  [
    "react",
    "component layout grid dialog sidebar responsive sketch styling stylesheet flexbox viewport header picker menu navigation form button dashboard",
    "frontend css ui html layout",
  ],
  [
    "html css typescript vue svelte angular website",
    "component layout grid dialog sidebar responsive sketch styling stylesheet flexbox viewport page header picker menu navigation form button dashboard",
    "frontend css ui html layout",
  ],
  [
    "web responsive",
    "layout screen drawer scroll viewport breakpoint",
    "frontend css ui html layout",
  ],
  ["android kotlin jetpack", "compose gradle activity fragment viewmodel", "android kotlin"],
  ["saveable viewmodel", "rotation state lifecycle", "android kotlin"],
  [
    "ios swift swiftui",
    "xcode simulator navigation view extension uikit swiftui layout",
    "ios swift swiftui",
  ],
  [
    "bash shell linux",
    "tar script filename directory exit pkg pipe stdout stderr",
    "bash shell script",
  ],
  [
    "commit git rebase",
    "push squash merge branch cherry revert reflog history remote amend diff conflict checkout message",
    "git rebase",
  ],
  [
    "pod pods kubernetes replica kubelet",
    "deployment readiness manifest rollout cluster probe",
    "kubernetes",
  ],
  ["cluster container", "oom kubectl nodepool", "kubernetes"],
  [
    "jwt oauth authentication",
    "issuer audience pkce token session login middleware refresh redirect verification",
    "jwt oauth authentication",
  ],
  ["http endpoint", "idempotency retry retries version routing header", "rest api"],
  [
    "session login password",
    "cookie invalidation hashing csrf reset token stale authentication",
    "authentication oauth",
  ],
  [
    "credential secret password",
    "leak expose disclose log plaintext",
    "owasp vulnerability injection security",
  ],
  ["upload path", "disclose traversal sanitization", "owasp vulnerability injection security"],
  [
    "endpoint rest api",
    "cursor pagination versioning deprecated idempotency status response contract resource method validation",
    "rest api",
  ],
  ["table column schema", "rollback backfill migration constraint", "migration database"],
  [
    "extract simplify refactor",
    "function method duplicate repeated",
    "refactor refactoring maintainability",
  ],
  [
    "refactor restructure",
    "behavior behaviour compatibility",
    "refactor refactoring maintainability",
  ],
  [
    "isolate reproduce trace bisect",
    "regression failing failure bug intermittent crash",
    "debugging bisect troubleshooting",
  ],
  [
    "cpu heap stack memory",
    "sampled snapshot profiling allocation flame leak growth profile",
    "profiling memory",
  ],
  [
    "readme runbook manual",
    "rewrite section setup instruction installation documentation operator clone quickstart command",
    "readme documentation guide",
  ],
  [
    "pandas dataframe",
    "csv count export row rows group merge column index join median mediana mediano moyenne",
    "pandas visualization dataset aggregation distribution chart",
  ],
  [
    "csv csvs dataset survey",
    "distribution count column aggregate clean respondent",
    "pandas visualization dataset aggregation distribution chart",
  ],
  [
    "chart histogram",
    "distribution sample notebook compare variance trend",
    "pandas visualization dataset aggregation distribution chart",
  ],
  [
    "row rows dataset",
    "daily monthly aggregate grouping",
    "pandas visualization dataset aggregation distribution chart",
  ],
  ["wcag aria", "keyboard tab accessible contrast navigation label", "wcag accessibility keyboard"],
  [
    "translation localization locale",
    "plural number language format date interpolation",
    "localization translation plural",
  ],
  ["pytest", "fixture case patch mock parametrize coverage suite", "pytest testing"],
];

// These additional cues support untagged descriptions. For tagged skills
// require the subject in the tags and the context in the description.
export const DESCRIPTION_TOPICS: readonly Topic[] = [
  [
    "interface ui website typography layout",
    "polished intentional distinctive visual direction taste hierarchy spacing redesign typography aesthetic",
    "visual design typography interface direction",
  ],
  [
    "art drawing graphics canvas",
    "seeded procedural generative randomness geometry particles flow interactive",
    "generative algorithmic art randomness",
  ],
  [
    "desktop monitor window region",
    "grab capture screen image snapshot screenshot",
    "screenshot screen desktop window",
  ],
  [
    "terminal script automate navigate",
    "browser forms extract selectors navigation",
    "automate browser terminal navigation",
  ],
  ["pages pdf", "append extract reorder rotate combine pdf document", "pdf pages document"],
  [
    "workbook excel xlsx",
    "formulas formula freeze lookup cells formatting rows",
    "excel workbook spreadsheet formula",
  ],
  [
    "report literature studies",
    "cite sources synthesize citations survey research",
    "research sources report",
  ],
  [
    "coworkers employees company",
    "announcement internal update newsletter staff",
    "employee company newsletter",
  ],
  ["aloud narration voice", "mp3 audio read recording speech", "speech spoken narration"],
  [
    "chromium firefox webdriver playwright",
    "assert flow automate click checkout browser test",
    "playwright browser selectors assertions",
  ],
  ["gh pr", "feedback thread comments respond outstanding address", "github pull review comment"],
  ["pdf", "reader editable form document fill sign combine export", "pdf layout document"],
  [
    "deck slides presentation",
    "fonts style typography palette colours colors consistent template",
    "theme presentation slides",
  ],
  [
    "poster vector illustration",
    "print artwork design draw graphic image layout",
    "poster vector design illustration",
  ],
  [
    "github ci checks",
    "failure failed failing pipeline logs job workflow actions",
    "ci github workflow",
  ],
  ["deploy publish host", "static site website hosting project", "deploy static website"],
  [
    "recording audio video",
    "transcript subtitles speakers timestamp text interview transcribe",
    "transcribe audio speaker transcript",
  ],
  ["screenshot capture", "window desktop screen region monitor", "screenshot capture desktop"],
  ["mcp", "tools server protocol integration service", "mcp tools server"],
  [
    "keyboard focus aria wcag",
    "trap tab modal button screen ratio navigation reader label accessible contrast",
    "wcag accessibility aria keyboard",
  ],
  [
    "ci workflow actions pipeline",
    "github runner cache matrix failed failing job checks build artifact integration automation",
    "ci workflow actions",
  ],
  ["pull pr diff", "comment review feedback address thread suggestion", "review comment"],
  [
    "browser playwright selenium",
    "automate automation selector assert checkout click navigate interact",
    "playwright selenium browser",
  ],
  [
    "react component",
    "rerender rendering memo hooks profiler slow performance virtualize",
    "react profiling performance",
  ],
  [
    "render lighthouse browser",
    "paint cls shift latency vitals",
    "lighthouse profiling performance",
  ],
  [
    "dockerfile dockerfiles docker",
    "container image build compose layer stage docker",
    "docker dockerfile dockerfiles image",
  ],
  [
    "postgres sql query",
    "slow explain join scan index performance optimize execution",
    "sql index performance",
  ],
  ["graphql resolver", "schema query mutation batching nullable field", "graphql resolver"],
  [
    "testing pytest python test tests",
    "fixture mock unittest parametrization assert coverage pytest",
    "pytest testing python",
  ],
  [
    "goroutine golang channel",
    "race lock context leak deadlock concurrency mutex",
    "golang concurrency",
  ],
  [
    "training classifier regression",
    "feature split prediction evaluate leakage model validation",
    "ml classifier training",
  ],
  [
    "translation locale localization",
    "plural string format language date interpolation",
    "localization plural translation",
  ],
  [
    "alert metrics service",
    "prometheus telemetry tracing opentelemetry dashboard",
    "observability tracing metrics",
  ],
  ["exception error production", "sentry incident spike", "sentry"],
  [
    "security audit review",
    "injection vulnerability permission exposure risk untrusted",
    "owasp security vulnerability",
  ],
  ["bash shell", "quote argument variable glob array trap command", "bash shell script"],
  ["kotlin android", "screen app permission navigation lifecycle coroutine", "android kotlin"],
  ["lambda serverless", "aws handler deploy endpoint gateway", "lambda aws serverless"],
  [
    "postgres database sql",
    "migrate downgrade schema alter transaction backfill",
    "database migration",
  ],
  // Artifacts and operations may occur only in the description.
  [
    "pdf pdfs",
    "page file merge split combine form annotate extract convert layout document join remove",
    "pdf",
  ],
  ["pdf pdfs", "join merge split extract remove watermark", "pdf merge split watermark"],
  ["spoken narration voiceover", "audio text script mp3", "narration speech voiceover"],
  ["excel xlsx spreadsheet", "workbook formula cell pivot sheet column", "excel xlsx spreadsheet"],
  ["ipynb jupyter notebook", "python experiment notebook cell kernel", "jupyter notebook"],
  [
    "pptx presentation slides",
    "palette theme color typography style restyle deck",
    "theme palette slides",
  ],
  [
    "newsletter announcement bulletin",
    "company staff team employee internal",
    "newsletter internal announcement",
  ],
  [
    "meeting interview",
    "minutes decisions agenda owner summarize action preparation",
    "meeting agenda minutes",
  ],
  ["research sources", "report comparison compare synthesize findings citation", "research report"],
  [
    "video audio interview recording",
    "transcribe transcript speaker subtitle timestamp caption text diarization",
    "transcribe subtitle speaker",
  ],
  [
    "voiceover narration speech",
    "audio mp3 aloud synthesize voiceover read spoken text",
    "narration speech voiceover",
  ],
  [
    "gif gifs animation",
    "animated animation looping loop slack export optimize",
    "gif animation animated",
  ],
  ["png svg poster", "illustration draw print typography artwork design", "illustration poster"],
  ["screenshot capture", "desktop window region screen screenshot", "screenshot"],
  [
    "agent skill",
    "skill workflow frontmatter author trigger yaml reusable instructions install",
    "skill",
  ],
  ["mcp protocol", "server tool integration stdio client", "mcp"],
  ["audio mp3 wav", "aloud narrate synthesize voice text", "speech narration voiceover"],
  [
    "newsletter memo communication",
    "company internal employee staff announcement",
    "internal newsletter communication",
  ],
  [
    "website web ui",
    "interface frontend dashboard landing mockup layout component",
    "frontend ui layout",
  ],
  ["brand company", "guideline typography palette branding logo", "brand branding guideline"],
  ["agenda meeting", "prepare materials participants discussion attendee", "meeting agenda"],
  ["decision conversation", "capture wiki knowledge document notes", "knowledge capture wiki"],
  ["spec requirements", "implementation plan tasks milestone roadmap", "implementation spec plan"],
  ["research compare", "findings source citation report summary", "research report"],
  ["website webapp page", "testing automate interaction", "testing browser playwright"],
  ["art artwork", "generative procedural algorithm random seed", "algorithmic generative art"],

  ["git github", "feedback comment thread review", "review comment"],
  ["actions workflow", "github ci red log checks failure failed", "ci github workflow"],
];
