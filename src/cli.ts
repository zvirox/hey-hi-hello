import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import type { CommanderError as CommandFailure } from "commander";
import { routingEvents } from "./activation.js";
import { ESSENTIALS, changePolicy, readPolicy } from "./adapters/opencode-policy.js";
import {
  type ConfigReport,
  inventoryEntries,
  printConfig,
  printContext,
  printDoctor,
  printExplanation,
  printInit,
  printInventory,
  printRank,
  printRefresh,
  printRetrieval,
  printScan,
  printStatus,
  printUpdate,
  printVault,
  printVaultInspection,
  scanSummary,
  writeJson,
  writeText,
} from "./cli-format.js";
import { zod } from "./config.js";

import {
  type AppConfig,
  ConfigError,
  createTrustResolver,
  loadConfig,
  resolveVaultPath,
  resolveVisibility,
} from "./config.js";
import type { HookAgent, parseAgentList } from "./init.js";
import { slugifySkillId } from "./parser.js";
import { type ProfileAction, profileBudgets, profileExclusion, resolveProfile } from "./profile.js";
import { readProjectSignals } from "./project-signals.js";
import { type RankOptions, type RankingResult, prepareRanking, rankSkills } from "./ranker.js";
import { scanSkills } from "./scanner.js";
import { sanitizeDisplay } from "./text.js";
import type { ErrorOutput, RankOutput, RetrievalReport, SkillRecord } from "./types.js";
import { recordUsage, usageReport } from "./usage.js";
import { isArchiveId } from "./vault-manifest.js";
import { VaultError } from "./vault-transaction.js";
import type { VaultResult } from "./vault.js";
import { packageVersion } from "./version.js";

type ErrorCode = "USAGE" | "CONFIG" | "INTERNAL";

class CliError extends Error {
  readonly code: ErrorCode;
  readonly exitCode: number;

  constructor(code: ErrorCode, message: string, exitCode = 2) {
    super(message);
    this.name = "CliError";
    this.code = code;
    this.exitCode = exitCode;
  }
}

function loadAppConfig(configPath: string | undefined) {
  try {
    return loadConfig({ ...(configPath !== undefined ? { path: configPath } : {}) });
  } catch (err) {
    if (err instanceof ConfigError) {
      throw new CliError("CONFIG", err.message);
    }
    throw err;
  }
}

function resolveCwd(value: string): string {
  const expanded = value.replace(/^~(?=$|[\\/])/, os.homedir());
  const resolved = path.resolve(expanded);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(resolved);
  } catch {
    throw new CliError("USAGE", `--cwd does not exist: ${resolved}`);
  }
  if (!stat.isDirectory()) {
    throw new CliError("USAGE", `--cwd is not a directory: ${resolved}`);
  }
  return resolved;
}

function parseBoundedInteger(flag: string, raw: string, min: number, max: number): number {
  if (!/^\d+$/.test(raw)) {
    throw new CliError("USAGE", `${flag} must be an integer between ${min} and ${max}.`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new CliError("USAGE", `${flag} must be an integer between ${min} and ${max}.`);
  }
  return value;
}

async function manualRank(
  strategy: string,
  prompt: string,
  skills: SkillRecord[],
  options: RankOptions,
  rebuild = false,
): Promise<RankingResult & { retrieval?: RetrievalReport }> {
  if (strategy === "lexical" || strategy === "bm25") return rankSkills(prompt, skills, options);
  if (strategy !== "hybrid") throw usageError("--strategy must be lexical or hybrid");
  const { manualHybrid } = await import("./manual-rank.js");
  return manualHybrid({ prompt, skills, options, homeDir: os.homedir(), rebuild });
}

function referenceOptions(id: string | undefined, config: AppConfig, strict: boolean) {
  if (id === undefined) return {};
  if (slugifySkillId(id) !== id)
    throw usageError("Expected a canonical skill ID for --with-references.");
  const trust = createTrustResolver(config);
  return {
    requestedReferences: id,
    allowReference: (skillFile: string) => {
      const state = trust({ skillFile });
      return state !== "disabled" && (!strict || state === "trusted");
    },
  };
}

async function resolveAgentOption(
  value: string | undefined,
): Promise<ReturnType<typeof parseAgentList> | undefined> {
  if (value === undefined) return undefined;
  const { parseAgentList } = await import("./init.js");
  try {
    return parseAgentList(value);
  } catch (err) {
    throw new CliError("USAGE", err instanceof Error ? err.message : String(err));
  }
}

function usageError(message: string): CliError {
  return new CliError("USAGE", message);
}

/** Hard cap for `rank --stdin`: a task prompt is a few paragraphs, not a file. */
const MAX_RANK_STDIN_BYTES = 1024 * 1024;

/**
 * Read the whole task from stdin (the safe path for shell metacharacters:
 * the entry skill feeds it through a quoted heredoc). Exactly one trailing
 * line terminator is stripped — heredocs add one — everything else,
 * including internal newlines and quotes, arrives byte-identical.
 */
async function readRankStdin(): Promise<string> {
  if (process.stdin.isTTY) {
    throw usageError(
      "--stdin expects the task on stdin (for example a quoted heredoc); no input was piped.",
    );
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += buffer.length;
    if (size > MAX_RANK_STDIN_BYTES) {
      throw usageError(`--stdin input exceeds ${MAX_RANK_STDIN_BYTES} bytes.`);
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks)
    .toString("utf8")
    .replace(/\r\n$|\n$|\r$/, "");
}

// A failed integrity check still returns its structured report exactly once.
class VaultReportFailure extends Error {}

function vaultError(err: unknown): never {
  if (err instanceof VaultError) throw new CliError("USAGE", err.message);
  throw err;
}

/**
 * Accept prompts that begin with a dash without requiring the caller to know
 * about the `--` separator. Known flags are left alone.
 */
export function normalizeArgv(argv: string[]): string[] {
  const rankIndex = argv.indexOf("rank");
  if (rankIndex === -1) return argv;
  if (argv.slice(rankIndex + 1).includes("--")) return argv;

  const knownFlags = new Set([
    "--json",
    "--pretty",
    "--strict-trust",
    "--no-cache",
    "--strategy",
    "--stdin",
    "--help",
    "-h",
    "--top",
    "-k",
    "--min-score",
    "--with-references",
    "--cwd",
    "--custom",
    "--config",
  ]);

  const flagsWithValues = new Set([
    "--strategy",
    "--top",
    "-k",
    "--min-score",
    "--with-references",
    "--cwd",
    "--config",
  ]);

  for (let index = rankIndex + 1; index < argv.length; index++) {
    const argument = argv[index];
    if (argument === undefined) break;
    if (argument === "--") return argv;

    if (argument === "--custom") {
      index++;
      while (index < argv.length && !argv[index]?.startsWith("-")) index++;
      index--;
      continue;
    }

    if (flagsWithValues.has(argument)) {
      index++;
      continue;
    }

    if (
      /^-k\d+$/.test(argument) ||
      argument.startsWith("--strategy=") ||
      argument.startsWith("--with-references=") ||
      argument.startsWith("--top=") ||
      argument.startsWith("--min-score=") ||
      argument.startsWith("--cwd=") ||
      argument.startsWith("--config=")
    )
      continue;

    if (argument.startsWith("-")) {
      if (knownFlags.has(argument)) continue;
      // Move trailing flags ahead of the separator so `rank -prompt --json`
      // still parses --json as an option and the prompt as a single operand.
      return [...argv.slice(0, index), ...argv.slice(index + 1), "--", argument];
    }

    break;
  }

  return argv;
}

async function runRank(
  prompt: string | undefined,
  opts: {
    stdin: boolean;
    strategy?: string;
    top?: string;
    minScore?: string;
    withReferences?: string;
    cwd: string;
    custom?: string[];
    config?: string;
    cache: boolean;
    strictTrust: boolean;
    json: boolean;
    pretty: boolean;
  },
) {
  if (opts.stdin && prompt !== undefined) {
    throw usageError("Pass either a prompt argument or --stdin, not both.");
  }
  const task = opts.stdin ? await readRankStdin() : prompt;
  if (task === undefined || task.trim().length === 0) {
    throw usageError("The task prompt must not be empty. Pass a prompt argument or --stdin.");
  }

  const cwd = resolveCwd(opts.cwd);
  const loaded = loadAppConfig(opts.config);

  // Explicit flags win over config; config wins over built-in defaults.
  const topOverride =
    opts.top === undefined ? undefined : parseBoundedInteger("--top", opts.top, 1, 50);
  const profile = resolveProfile(cwd, loaded.config, "preview", topOverride);
  const topK = topOverride ?? loaded.config.ranking.primary_limit;
  const minScore =
    opts.minScore === undefined
      ? loaded.config.ranking.minimum_score
      : parseBoundedInteger("--min-score", opts.minScore, 0, 100);
  const strictTrust = opts.strictTrust || loaded.config.safety.strict_trust;
  profile.effective.strict_trust = strictTrust;

  const pilot = readPolicy(cwd);
  const scan = scanSkills({
    cwd,
    openCodeLocalOnly: !!pilot,
    ...(opts.custom ? { customPaths: opts.custom } : {}),
    config: loaded.config,
    useCache: opts.cache,
  });

  const ranked: Awaited<ReturnType<typeof manualRank>> = pilot
    ? (await import("./adapters/opencode-catalog.js")).routeRequest(
        task,
        cwd,
        loaded.config,
        scan,
        {
          remaining: 12000,
          strict: strictTrust,
          top: topK,
        },
      ).result
    : await manualRank(
        opts.strategy ?? loaded.config.ranking.strategy,
        task,
        scan.skills,
        {
          mode: loaded.config.ranking.lexical_mode,
          topK,
          minScore,
          strictTrust,
          cwd,
          profile,
          context: referenceOptions(opts.withReferences, loaded.config, strictTrust),
          budgets: profileBudgets(loaded.config, profile, topOverride),
          dependencies: loaded.config.dependencies,
        },
        !opts.cache,
      );

  if (!pilot && loaded.config.vault.usage_counters) recordUsage(ranked.selected);
  const output: RankOutput = {
    ok: true,
    query: task,
    ...(ranked.context && { context: ranked.context }),
    profile,
    ...(ranked.retrieval && { retrieval: ranked.retrieval }),
    discoveredCount: scan.skills.length,
    eligibleCount: ranked.eligibleCount,
    selected: ranked.selected,
    activation: routingEvents(
      ranked.selected.length
        ? "selected"
        : ranked.deferred.some((item) => item.reason === "token_budget")
          ? "token_budget"
          : ranked.deferred.length
            ? "selection_limits"
            : "no_match",
    ),
    nearMisses: ranked.nearMisses,
    deferred: ranked.deferred,
    dependencyIssues: ranked.dependencyIssues,
    scan: scanSummary(scan),
    timing: {
      scanMs: scan.scanMs,
      inProcessRankMs: ranked.inProcessRankMs,
      // performance.now() is measured from Node process start, so this
      // includes module loading and argument parsing. Shell spawn overhead
      // is still outside the process and must be measured externally.
      totalWallClockMs: Number(performance.now().toFixed(2)),
    },
  };

  if (opts.json) {
    writeJson(output, opts.pretty);
    return;
  }
  printRank(output, resolveVisibility(loaded.config));
}

// Most hosts use one of these exact JSON forms. Anything ambiguous,
// including option-looking operands, goes through the full CLI parser.
// Keep config, stdin limits, policy and validation inside the shared action.
function simpleRank(argv: readonly string[]) {
  if (argv[2] !== "rank" || argv[4] !== "--json") return;
  const input = argv[3];
  if (input === undefined) return;
  const stdin = input === "--stdin";
  if (!stdin && input.startsWith("-")) return;
  const top = argv[6];
  if (argv.length !== 5 && !(argv.length === 7 && argv[5] === "--top" && top && /^\d+$/.test(top)))
    return;
  return {
    prompt: stdin ? undefined : input,
    options: {
      stdin,
      cwd: process.cwd(),
      cache: true,
      strictTrust: false,
      json: true,
      pretty: false,
      ...(top !== undefined && { top }),
    },
  };
}

const require = createRequire(import.meta.url);
function loadCommander() {
  return require("commander") as typeof import("commander");
}

function createProgram() {
  const { Command } = loadCommander();
  const program = new Command();

  program
    .name("hey-hi-hello")
    .description("Local skill discovery and keyword skill router for AI coding agents")
    .version(packageVersion())
    .exitOverride();

  program
    .command("scan")
    .description("Discover and validate installed SKILL.md files (read-only)")
    .option("--cwd <dir>", "Project directory to scan", process.cwd())
    .option("--custom <paths...>", "Additional global skill directories")
    .option("--config <file>", "Config file (defaults to the platform config path)")
    // A `--no-` flag defaults to true in commander; passing no default keeps it
    // that way. Supplying `false` inverts it and would disable the cache always.
    .option("--no-cache", "Ignore and rebuild the local index cache")
    .option("--json", "Output machine-readable JSON", false)
    .option("--pretty", "Pretty-print JSON output", false)
    .action(
      (opts: {
        cwd: string;
        custom?: string[];
        config?: string;
        cache: boolean;
        json: boolean;
        pretty: boolean;
      }) => {
        const loaded = loadAppConfig(opts.config);
        const result = scanSkills({
          cwd: resolveCwd(opts.cwd),
          ...(opts.custom ? { customPaths: opts.custom } : {}),
          config: loaded.config,
          useCache: opts.cache,
        });

        if (opts.json) {
          writeJson(result, opts.pretty);
          return;
        }
        printScan(result);
      },
    );

  program
    .command("config")
    .description("Show the resolved configuration and where it was read from (read-only)")
    .option("--config <file>", "Config file (defaults to the platform config path)")
    .option("--json", "Output machine-readable JSON", false)
    .option("--pretty", "Pretty-print JSON output", false)
    .action((opts: { config?: string; json: boolean; pretty: boolean }) => {
      const loaded = loadAppConfig(opts.config);
      const report: ConfigReport = {
        path: loaded.path,
        exists: loaded.exists,
        config: loaded.config,
        derived: { vaultPath: resolveVaultPath(loaded.config) },
      };
      if (opts.json) {
        writeJson({ ok: true, ...report }, opts.pretty);
        return;
      }
      printConfig(report);
    });

  const profileCommand = program
    .command("profile")
    .description("Inspect or approve the local project routing profile");
  const profileActions: Record<ProfileAction, string> = {
    list: "Show the current project profile and its approval status",
    validate: "Validate the current project profile without approving it",
    preview: "Show effective preferences and detected technologies",
    explain: "Explain the effective project limits and their sources",
    trust: "Approve the current profile bytes for this local project",
    revoke: "Remove approval for this local project",
  };
  for (const action of Object.keys(profileActions) as ProfileAction[]) {
    profileCommand
      .command(action)
      .description(profileActions[action])
      .option("--cwd <dir>", "Project directory", process.cwd())
      .option("--config <file>", "User configuration")
      .option("--top <number>", "Preview an explicit ranking count")
      .option("--json", "Output machine-readable JSON", false)
      .option("--pretty", "Pretty-print JSON output", false)
      .action(
        (opts: { cwd: string; config?: string; top?: string; json: boolean; pretty: boolean }) => {
          const { config } = loadAppConfig(opts.config);
          const top =
            opts.top === undefined ? undefined : parseBoundedInteger("--top", opts.top, 1, 50);
          const profile = resolveProfile(resolveCwd(opts.cwd), config, action, top);
          const detected = [
            ...readProjectSignals(profile.project, false, (text) => text.split(/\s+/u)),
          ];
          if (opts.json)
            return writeJson({ ok: true, profile: { ...profile, detected } }, opts.pretty);
          writeText(`Project profile · ${profile.status} · ${sanitizeDisplay(profile.file)}`);
          if (profile.hash) writeText(`SHA-256  ${profile.hash}`);
          writeText(`Detected  ${detected.join(", ") || "none"}`);
          writeText(`Requested  ${sanitizeDisplay(JSON.stringify(profile.preferences))}`);
          writeText(`Effective  ${sanitizeDisplay(JSON.stringify(profile.effective))}`);
          for (const reason of profile.reasons) writeText(reason);
        },
      );
  }

  program
    .command("rank")
    .description("Rank installed skills for a task prompt")
    .argument("[prompt]", "Task prompt to analyze (or use --stdin)")
    .option("--strategy <name>", "lexical or experimental offline hybrid")
    .option("--with-references <id>", "Budget optional references for a selected skill")
    .option(
      "--stdin",
      "Read the task prompt from stdin instead of a positional argument (safe for shell metacharacters; use a quoted heredoc)",
      false,
    )
    .option(
      "-k, --top <number>",
      "Maximum skills to return (default: config ranking.primary_limit)",
    )
    .option("--min-score <number>", "Minimum score 0-100 (default: config ranking.minimum_score)")
    .option("--cwd <dir>", "Project directory to scan", process.cwd())
    .option("--custom <paths...>", "Additional global skill directories")
    .option("--config <file>", "Config file (defaults to the platform config path)")
    // Same `--no-` default rule as the scan command.
    .option("--no-cache", "Ignore and rebuild the local index cache")
    .option("--strict-trust", "Only rank skills from trusted directories", false)
    .option("--json", "Output machine-readable JSON", false)
    .option("--pretty", "Pretty-print JSON output", false)
    .action(runRank);

  program
    .command("catalog")
    .description("Inspect or control the location-scoped OpenCode skills pilot")
    .argument("<action>", "preview, status, enable or disable")
    .option("--yes", "Apply enable or disable", false)
    .requiredOption("--agent <agent>", "opencode")
    .requiredOption("--cwd <dir>", "Project directory")
    .option("--request <text>", "Preview an explicit skill request")
    .option("--json", "Output machine-readable JSON", false)
    .option("--pretty", "Pretty-print JSON output", false)
    .action(
      async (
        action: string,
        opts: {
          agent: string;
          cwd: string;
          request?: string;
          json: boolean;
          pretty: boolean;
          yes: boolean;
        },
      ) => {
        if (
          opts.agent !== "opencode" ||
          !["preview", "status", "enable", "disable"].includes(action)
        )
          throw usageError("Expected catalog preview, status, enable or disable for opencode.");
        const mutate = action === "enable" || action === "disable";
        if (mutate !== opts.yes) throw usageError("Only enable and disable require --yes.");
        if (opts.request !== undefined && (action !== "preview" || !opts.request.trim()))
          throw usageError("Use --request with nonempty text on catalog preview.");
        const cwd = fs.realpathSync.native(resolveCwd(opts.cwd));
        const config = loadAppConfig(undefined).config;
        const { previewCatalog } = await import("./adapters/opencode-catalog.js");
        let report: ReturnType<typeof previewCatalog>;
        try {
          if (mutate) changePolicy(cwd, action === "enable");
          const policy = readPolicy(cwd);
          if (policy) {
            const { z } = zod();
            z.array(z.enum(ESSENTIALS)).length(6).parse(policy.essentials);
          }
          report = previewCatalog(cwd, config, opts.request);
        } catch (error) {
          if (error instanceof Error && !("code" in error)) throw usageError(error.message);
          throw error;
        }
        if (opts.json) {
          writeJson(report, opts.pretty);
          return;
        }
        const { plan, request } = report;
        writeText(
          `OpenCode on-demand pilot ${report.enabled ? "enabled" : "disabled"} · ${sanitizeDisplay(report.location)} · Build, Plan and other agents at this location`,
        );
        writeText(report.reason);
        writeText(
          `${plan.registered} local entries, ${plan.eligible} eligible, ${plan.projectedVisible} projected visible (~${plan.estimatedTokens} tokens).`,
        );
        if (report.observed)
          writeText(
            `Last host snapshot · ${report.observed.registered} registered, ${report.observed.projectedVisible} projected visible before agent permissions (~${report.observed.estimatedTokens} tokens).`,
          );
        for (const issue of plan.issues) writeText(sanitizeDisplay(issue));
        if (request) {
          if (request.workspace)
            writeText(
              `Workspace · ${sanitizeDisplay(request.workspace.directory)} (${request.workspace.technologies.join(", ")})`,
            );
          writeText(`Preview picks · ${sanitizeDisplay(request.selectedIds.join(", ")) || "none"}`);
          if (request.clarification) writeText(request.clarification);
          for (const item of request.blocked)
            writeText(sanitizeDisplay(`${item.name} — ${item.reason}`));
          for (const item of request.deferred)
            writeText(sanitizeDisplay(`${item.id} — ${item.reason}`));
        }
      },
    );

  program
    .command("vault")
    .description("Move unused skills into the local vault, or restore them (dry run by default)")
    .argument("<action>", "plan, move, restore, verify, recover, usage, archive or undo")
    .argument("[skill]", "Skill id or archive batch UUID for undo (omit with --all)")
    .option("--all", "Every skill (move skips the entry skill and --keep)", false)
    .option("--group <name>", "A named vault group instead of a skill or --all")
    .option("--keep <ids...>", "Skill ids never moved (only with move --all)")
    .option("--agent <list>", "Comma-separated agents: claude,codex,opencode,cursor,antigravity")
    .option("--config <file>", "Config file (defaults to the platform config path)")
    .option("--yes", "Apply the plan (default is a dry run)", false)
    .option("--json", "Output machine-readable JSON", false)
    .option("--pretty", "Pretty-print JSON output", false)
    .action(
      async (
        action: string,
        skill: string | undefined,
        opts: {
          all: boolean;
          keep?: string[];
          group?: string;
          agent?: string;
          config?: string;
          yes: boolean;
          json: boolean;
          pretty: boolean;
        },
      ) => {
        const loaded = loadAppConfig(opts.config);
        const { vaultRestore, vaultMove, vaultVerify, vaultRecover } = await import("./vault.js");
        const vaultDir = resolveVaultPath(loaded.config);
        if (action === "usage" || action === "archive" || action === "undo") {
          if (
            opts.all ||
            opts.group !== undefined ||
            opts.keep ||
            (opts.agent !== undefined && action !== "archive") ||
            (action !== "undo" && skill !== undefined) ||
            (action === "usage" && opts.yes)
          )
            throw usageError(`Unexpected vault option for ${action}`);
          const policy = loaded.config.vault;
          if (action === "usage") {
            const records = usageReport();
            if (opts.json)
              writeJson({ ok: true, enabled: !!policy.usage_counters, records }, opts.pretty);
            else {
              writeText(
                `Local selection counters ${policy.usage_counters ? "enabled" : "disabled"}`,
              );
              for (const row of records)
                writeText(
                  `${row.id}  ${row.count}  ${new Date(row.lastSelected).toISOString()}  ${row.key.slice(0, 12)}`,
                );
            }
            return;
          }
          if (action === "undo" && (!skill || !isArchiveId(skill)))
            throw usageError("Pass the archive batch UUID to vault undo.");
          if (
            action === "archive" &&
            (!policy.enabled || !policy.usage_counters || !policy.automatic_archival)
          )
            throw usageError(
              "Archive requires vault.enabled, vault.usage_counters and vault.automatic_archival.",
            );
          const agents = await resolveAgentOption(opts.agent);
          const common = { vaultDir, yes: opts.yes, all: true };
          let result: VaultResult;
          try {
            result =
              action === "undo" && skill
                ? vaultRestore({ ...common, archiveId: skill })
                : vaultMove({
                    ...common,
                    ...(agents && { agents }),
                    pinned: policy.pinned ?? [],
                    archiveAfterDays: policy.archive_after_days ?? 90,
                  });
          } catch (err) {
            vaultError(err);
          }
          if (opts.json) writeJson(result, opts.pretty);
          else printVault(result);
          if (!result.ok) throw new VaultReportFailure();
          return;
        }
        if (action === "verify" || action === "recover") {
          if (
            skill !== undefined ||
            opts.group !== undefined ||
            opts.all ||
            opts.keep ||
            opts.agent !== undefined ||
            (opts.yes && action === "verify")
          )
            throw usageError(
              "Verification and recovery operate on the whole vault. Only recovery accepts --yes.",
            );
          let report: ReturnType<typeof vaultVerify> | ReturnType<typeof vaultRecover>;
          try {
            report =
              action === "verify"
                ? vaultVerify({ vaultDir })
                : vaultRecover({ vaultDir, yes: opts.yes });
          } catch (err) {
            vaultError(err);
          }
          if (opts.json) writeJson(report, opts.pretty);
          else printVaultInspection(report);
          if (!report.ok) throw new VaultReportFailure();
          return;
        }
        let skillIds = skill === undefined ? undefined : [skill];
        if (opts.group !== undefined) {
          if (opts.all || skill !== undefined)
            throw usageError("Use --group instead of --all or a skill id.");
          const groups = loaded.config.vault.groups;
          if (!groups || !Object.hasOwn(groups, opts.group))
            throw usageError("Unknown vault group.");
          skillIds = groups[opts.group];
        }
        if (action === "plan") {
          if (opts.yes) throw usageError("vault plan is read-only. Use vault move to apply.");
          if (skillIds === undefined) opts.all = true;
        } else if (action !== "move" && action !== "restore")
          throw usageError("Expected plan, move, restore, verify or recover.");
        if (skillIds === undefined && !opts.all) throw usageError("Pass a skill id or --all.");
        if (skill !== undefined && opts.all)
          throw usageError("Pass either a skill id or --all, not both.");
        if (opts.keep !== undefined && (!opts.all || action === "restore"))
          throw usageError("--keep only applies to vault move --all or vault plan.");
        const agents = await resolveAgentOption(opts.agent);
        const shared = {
          ...(opts.all ? { all: true } : {}),
          ...(skillIds !== undefined ? { skillIds } : {}),
          ...(agents !== undefined ? { agents } : {}),
          vaultDir,
          yes: opts.yes,
        };

        let result: VaultResult;
        try {
          result =
            action !== "restore"
              ? vaultMove({
                  ...shared,
                  pinned: loaded.config.vault.pinned ?? [],
                  ...(opts.keep !== undefined ? { keep: opts.keep } : {}),
                })
              : vaultRestore(shared);
        } catch (err) {
          vaultError(err);
        }

        if (
          action !== "restore" &&
          !loaded.config.vault.enabled &&
          result.items.some((item) => item.status === "planned" || item.status === "moved")
        ) {
          result.warnings.push(
            `vault.enabled is false in ${loaded.path}; moved skills will not be discovered until you enable it`,
          );
        }

        if (opts.json) writeJson(result, opts.pretty);
        else printVault(result);
        if (!result.ok) throw new VaultReportFailure();
      },
    );

  program
    .command("status")
    .description("Show skill counts, estimated token savings, and per-agent routing configuration")
    .option("--config <file>", "Config file (defaults to the platform config path)")
    .option("--json", "Output machine-readable JSON", false)
    .option("--pretty", "Pretty-print JSON output", false)
    .action(async (opts: { config?: string; json: boolean; pretty: boolean }) => {
      const loaded = loadAppConfig(opts.config);
      const { collectStatus } = await import("./status.js");
      const report = collectStatus(undefined, {
        config: loaded.config,
        configPath: loaded.path,
        configExists: loaded.exists,
        vaultDir: resolveVaultPath(loaded.config),
      });
      if (opts.json) {
        writeJson(report, opts.pretty);
        return;
      }
      printStatus(report);
    });

  program
    .command("agents")
    .description("Show documented host capabilities and local hook registration")
    .option("--json", "Output machine-readable JSON", false)
    .option("--pretty", "Pretty-print JSON output", false)
    .action(async (opts: { json: boolean; pretty: boolean }) => {
      const { agentReport } = await import("./adapters/capabilities.js");
      const agents = agentReport();
      if (opts.json) return writeJson({ ok: true, agents }, opts.pretty);
      for (const { agent, routing, capabilities: c } of agents) {
        writeText(
          `${agent} · hook ${routing.hook}${routing.requiresTrustStep ? " · review trust in /hooks" : ""} · checked ${c.checkedClient} ${c.checkedVersion} · evidence ${c.checkedEvidence}`,
        );
        writeText(
          `  Discovery ${c.nativeDiscovery} · invocation ${c.nativeInvocation ?? "manual"} · prompt ${c.promptInterception ?? "unconfirmed"} · context ${c.contextInjection ?? "manual only"}`,
        );
        writeText(
          `  Tool events ${c.toolEventObservation ?? "unconfirmed"} · verification ${c.activationVerification}`,
        );
      }
    });

  program
    .command("inventory")
    .option("--profile", "Filter inventory by the approved project profile", false)
    .option("--duplicates", "Report shadowed IDs without removing files", false)
    .option("--vault-id <id>", "Look up one eligible skill by exact canonical ID in the vault")
    .description("List every discovered skill with scope, trust, and native/vault location")
    .option("--config <file>", "Config file (defaults to the platform config path)")
    .option("--json", "Output machine-readable JSON", false)
    .option("--pretty", "Pretty-print JSON output", false)
    .action(
      (opts: {
        config?: string;
        vaultId?: string;
        profile: boolean;
        duplicates: boolean;
        json: boolean;
        pretty: boolean;
      }) => {
        const { config } = loadAppConfig(opts.config);
        const id = opts.vaultId;
        if ([id !== undefined, opts.profile, opts.duplicates].filter(Boolean).length > 1)
          throw usageError("Choose one of --profile, --duplicates or --vault-id.");
        if (id !== undefined && slugifySkillId(id) !== id)
          throw usageError("Expected a canonical skill ID for --vault-id.");
        const cwd = process.cwd();
        const scan = scanSkills({ cwd, config, vaultOnly: id !== undefined });
        if (id !== undefined) {
          const target = scan.skills.find((skill) => skill.id === id);
          scan.skills = [];
          if (target && !scan.collisions.some((c) => c.skillId === id)) {
            // Only the requested ID may come from the vault-only view. Budget
            // the installed entry and resolve dependencies with normal precedence.
            const profile = resolveProfile(cwd, config);
            const inventory = scanSkills({ cwd, config, useCache: false });
            const group = rankSkills(
              `use skill ${id}`,
              [target, ...inventory.skills.filter((skill) => skill.id !== id)],
              {
                mode: "enhanced",
                cwd,
                profile,
                strictTrust: config.safety.strict_trust,
                dependencies: config.dependencies,
                budgets: {
                  ...profileBudgets(config, profile),
                  maxActivated: Math.min(3, profile.effective.max_activated),
                },
              },
            );
            if (group.selected[0]?.skill.id === id)
              scan.skills = group.selected.map(({ skill }) => skill);
          }
        } else if (opts.profile) {
          const profile = resolveProfile(cwd, config);
          scan.skills = scan.skills.filter((skill) => !profileExclusion(skill, profile));
        }
        const entries = inventoryEntries(scan);
        if (opts.json) {
          writeJson(
            {
              ok: true,
              skills: entries,
              ...(opts.duplicates ? { duplicates: scan.collisions } : {}),
            },
            opts.pretty,
          );
          return;
        }
        printInventory(entries, resolveVisibility(config));
        if (opts.duplicates) {
          writeText(`Duplicate IDs (advisory only): ${scan.collisions.length} collisions`);
          for (const match of scan.collisions)
            writeText(
              sanitizeDisplay(
                `${match.skillId}: kept ${match.keptPath}, shadowed ${match.droppedPath}`,
              ),
            );
        }
      },
    );

  program
    .command("explain")
    .description("Explain why one skill was or was not selected for a prompt")
    .argument("<skill>", "Skill id")
    .argument("<prompt>", "Task prompt to analyze")
    .option("--strategy <name>", "lexical or experimental offline hybrid")
    .option("--with-references <id>", "Budget optional references for a selected skill")
    .option("--cwd <dir>", "Project directory to scan", process.cwd())
    .option("--config <file>", "Config file (defaults to the platform config path)")
    .option("--json", "Output machine-readable JSON", false)
    .option("--pretty", "Pretty-print JSON output", false)
    .action(
      async (
        skill: string,
        prompt: string,
        opts: {
          strategy?: string;
          withReferences?: string;
          cwd: string;
          config?: string;
          json: boolean;
          pretty: boolean;
        },
      ) => {
        if (prompt.trim().length === 0) {
          throw usageError("The task prompt must not be empty.");
        }
        const cwd = resolveCwd(opts.cwd);
        const loaded = loadAppConfig(opts.config);
        const profile = resolveProfile(cwd, loaded.config);
        const pilot = readPolicy(cwd);
        const scan = scanSkills({ cwd, config: loaded.config, openCodeLocalOnly: !!pilot });
        const ranked: Awaited<ReturnType<typeof manualRank>> = pilot
          ? (await import("./adapters/opencode-catalog.js")).routeRequest(
              prompt,
              cwd,
              loaded.config,
              scan,
              { remaining: 12000, explainId: skill },
            ).result
          : await manualRank(opts.strategy ?? loaded.config.ranking.strategy, prompt, scan.skills, {
              mode: loaded.config.ranking.lexical_mode,
              strictTrust: loaded.config.safety.strict_trust,
              topK: loaded.config.ranking.primary_limit,
              minScore: loaded.config.ranking.minimum_score,
              cwd,
              explainId: skill,
              profile,
              context: referenceOptions(
                opts.withReferences,
                loaded.config,
                profile.effective.strict_trust,
              ),
              budgets: profileBudgets(loaded.config, profile),
              dependencies: loaded.config.dependencies,
            });

        if (ranked.explained === undefined) {
          throw usageError(
            `No installed skill with id "${skill}". Try \`hey-hi-hello inventory\`.`,
          );
        }

        if (opts.json) {
          writeJson(
            {
              ok: true,
              query: prompt,
              ...ranked.explained,
              context: ranked.context,
              profile,
              retrieval: ranked.retrieval,
              nearMisses: ranked.nearMisses,
            },
            opts.pretty,
          );
          return;
        }
        printRetrieval(ranked.retrieval);
        printContext(ranked.context);
        printExplanation(ranked.explained, prompt, resolveVisibility(loaded.config));
      },
    );

  program
    .command("doctor")
    .description("Check config, entry skill, hook, vault manifest, and index cache")
    .option("--config <file>", "Config file (defaults to the platform config path)")
    .option("--json", "Output machine-readable JSON", false)
    .option("--pretty", "Pretty-print JSON output", false)
    .action(async (opts: { config?: string; json: boolean; pretty: boolean }) => {
      const { runDoctor } = await import("./doctor.js");
      const report = runDoctor(opts.config !== undefined ? { configPath: opts.config } : {});
      if (opts.json) {
        writeJson(report, opts.pretty);
        return;
      }
      printDoctor(report);
    });

  program
    .command("hook")
    .description(
      "Prompt-submit hook (Claude Code/Codex event JSON on stdin): print relevant skills (fails silent)",
    )
    .option(
      "--agent <agent>",
      "Hook host: claude, codex, opencode, or antigravity (PreInvocation JSON in/out)",
    )
    .option("--retry", "Allow an explicit retry of a prompt while keeping the session cap", false)
    .option("--plugin-json", "Return structured hints to the OpenCode plugin", false)
    .action(async (opts: { agent?: string; retry: boolean; pluginJson: boolean }) => {
      const { runHook } = await import("./hook.js");
      await runHook(opts.agent, opts.retry, opts.pluginJson);
    });

  program
    .command("init")
    .description("Install the hey-hi-hello entry-point skill into detected agents")
    .option("-y, --yes", "Install to all detected agents", false)
    .option("--agents <list>", "Comma-separated agents: claude,codex,opencode,cursor,antigravity")
    .option("--vault", "Create the optional skill vault directory", false)
    .option(
      "--hook <agent>",
      "Wire the automatic prompt hook (supported: claude, codex, opencode, antigravity)",
    )
    .option("--remove", "Remove the hook instead of installing it (requires --hook)", false)
    .option("--no-hooks", "Refuse hook wiring (cannot be combined with --hook)")
    .option(
      "--refresh",
      "Re-render already-installed entry skills (and refresh already-wired hooks) from the packaged template; offline, installs nothing new",
      false,
    )
    .option("--json", "Output machine-readable JSON", false)
    .option("--pretty", "Pretty-print JSON output", false)
    .action(
      async (opts: {
        yes: boolean;
        agents?: string;
        vault: boolean;
        hook?: string;
        remove: boolean;
        hooks: boolean;
        refresh: boolean;
        json: boolean;
        pretty: boolean;
      }) => {
        if (
          opts.refresh &&
          (opts.yes ||
            opts.agents !== undefined ||
            opts.vault ||
            opts.hook !== undefined ||
            !opts.hooks)
        ) {
          throw usageError(
            "--refresh cannot be combined with --yes, --agents, --vault, --hook, or --no-hooks.",
          );
        }
        const { runInitRefresh, runInit } = await import("./init.js");
        if (opts.refresh) {
          const refresh = runInitRefresh();
          if (opts.json) {
            if (refresh.hookError !== undefined) {
              throw new CliError("CONFIG", refresh.hookError);
            }
            writeJson(refresh, opts.pretty);
            return;
          }
          printRefresh(refresh);
          if (refresh.hookError !== undefined) {
            throw new CliError("CONFIG", refresh.hookError);
          }
          return;
        }
        if (opts.remove && opts.hook === undefined) {
          throw usageError("--remove requires --hook <agent>.");
        }
        if (opts.hook !== undefined && !opts.hooks) {
          throw usageError("--no-hooks cannot be combined with --hook.");
        }
        const requestedHook = opts.hook?.toLowerCase();
        const { HOOK_ADAPTER_LIST } = await import("./adapters/index.js");
        const supportedHooks: HookAgent[] = HOOK_ADAPTER_LIST.map((adapter) => adapter.id);
        if (requestedHook !== undefined && !supportedHooks.includes(requestedHook as HookAgent)) {
          throw usageError(
            `Hooks are supported for claude, codex, opencode, and antigravity (got "${opts.hook}").`,
          );
        }
        let hookAgents: HookAgent[] =
          requestedHook !== undefined ? [requestedHook as HookAgent] : [];

        let agents = await resolveAgentOption(opts.agents);
        let vaultRequested = opts.vault;
        const nonInteractive = !process.stdin.isTTY || Boolean(process.env.CI) || opts.json;

        if (!opts.remove && !opts.yes && agents === undefined && hookAgents.length === 0) {
          if (nonInteractive) {
            throw usageError(
              "Non-interactive shell detected. Pass --yes for detected agents or --agents <list> to specify targets.",
            );
          }

          // Lazy: the wizard (and @clack/prompts behind it) loads only on this
          // interactive path, never for hook/rank/scan/status/doctor or for
          // non-interactive init.
          const { runInitWizard } = await import("./wizard.js");
          const choices = await runInitWizard({
            ...(opts.vault ? { vault: true } : {}),
          });
          if (choices === undefined) return;
          agents = choices.agents;
          vaultRequested = choices.vault;
          hookAgents = choices.hooks;
        }

        // An explicit hook target is also an explicit skill target for that agent.
        if (!opts.remove && !opts.yes && agents === undefined && hookAgents.length > 0) {
          agents = [...hookAgents];
        }

        const result = runInit({
          ...(opts.yes ? { yes: true } : {}),
          ...(agents !== undefined ? { agents } : {}),
          ...(vaultRequested
            ? { vault: true, vaultDir: resolveVaultPath(loadAppConfig(undefined).config) }
            : {}),
          ...(hookAgents.length > 0 ? { hooks: hookAgents } : {}),
          ...(opts.remove ? { hookRemove: true, installSkills: false } : {}),
        });

        if (opts.json) {
          // A requested hook that could not be wired is a hard CONFIG error,
          // not a successful install with a note.
          if (result.hookError !== undefined) {
            throw new CliError("CONFIG", result.hookError);
          }
          writeJson(result, opts.pretty);
          return;
        }
        printInit(result);
        if (result.hookError !== undefined) {
          throw new CliError("CONFIG", result.hookError);
        }
      },
    );

  const model = program
    .command("model")
    .description("Manage the optional offline sentence encoder");

  for (const command of ["install", "status", "remove"] as const) {
    const action = model
      .command(command)
      .description(
        command === "status"
          ? "Verify the local model"
          : "Preview the operation or apply it with --yes",
      )
      .option("--json", "Output machine-readable JSON", false)
      .option("--pretty", "Pretty-print JSON output", false);
    if (command !== "status") action.option("-y, --yes", "Apply the operation", false);
    if (command === "install") action.option("--offline", "Forbid downloads", false);
    action.action(
      async (opts: { yes?: boolean; offline?: boolean; json: boolean; pretty: boolean }) => {
        const { modelStatus, installModel, removeModel } = await import("./model-installer.js");
        const homeDir = os.homedir();
        const preview = command !== "status" && !opts.yes;
        if (command === "install" && opts.yes) {
          if (opts.offline) throw usageError("Model installation is disabled in offline mode.");
          if (!opts.json) writeText(modelStatus(homeDir).disclosure);
          await installModel(homeDir);
        }
        if (command === "remove" && opts.yes) {
          removeModel(homeDir);
          const { vectorIndexPath } = await import("./vector-index.js");
          const file = vectorIndexPath(homeDir);
          if (fs.lstatSync(path.dirname(file), { throwIfNoEntry: false })?.isDirectory()) {
            fs.rmSync(file, { force: true });
          }
        }
        const status = modelStatus(homeDir);
        if (opts.json) {
          writeJson({ ok: true, action: preview ? "preview" : command, ...status }, opts.pretty);
          return;
        }
        if (command !== "install" || preview) writeText(status.disclosure);
        writeText(`Model: ${status.installed ? "installed and verified" : "unavailable"}`);
        if (preview) writeText(`Preview only. Run hey-hi-hello model ${command} --yes to apply.`);
      },
    );
  }

  program
    .command("index")
    .description("Manage the local vector cache")
    .command("rebuild")
    .description("Rebuild the metadata vector index using the installed model")
    .option("--cwd <dir>", "Project directory to scan", process.cwd())
    .option("--config <file>", "Config file")
    .option("--json", "Output machine-readable JSON", false)
    .action(async (opts: { cwd: string; config?: string; json: boolean }) => {
      const cwd = resolveCwd(opts.cwd);
      const { config } = loadAppConfig(opts.config);
      const { loadProvider } = await import("./model-runtime.js");
      const { buildVectorIndex } = await import("./vector-index.js");
      const homeDir = os.homedir();
      const provider = await loadProvider(homeDir);
      const { skills } = scanSkills({ cwd, config });
      const { eligible } = prepareRanking("", skills, {
        profile: resolveProfile(cwd, config),
        cwd,
        strictTrust: config.safety.strict_trust,
      });
      const { embedded, persisted } = await buildVectorIndex(eligible, provider, {
        homeDir,
        rebuild: true,
      });
      if (!persisted)
        throw new Error(
          "Could not save the vector index. Check permissions or retry after concurrent writes finish.",
        );
      if (opts.json)
        writeJson(
          { ok: true, embedded, model: provider.model, revision: provider.revision },
          false,
        );
      else writeText(`Rebuilt the local vector index for ${embedded} skills.`);
    });

  program
    .command("update")
    .description(
      "Check npm for a newer hey-hi-hello and upgrade in place (npm-global installs; other install methods get instructions)",
    )
    .option("--check", "Only report current vs latest; change nothing", false)
    .option(
      "-y, --yes",
      "Skip confirmation (required for major upgrades and non-interactive runs)",
      false,
    )
    .option("--dry-run", "Show what would run; run nothing", false)
    .option("--tag <name>", "npm dist-tag or version to resolve (default: latest)")
    .option("--json", "Output machine-readable JSON", false)
    .option("--pretty", "Pretty-print JSON output", false)
    .action(
      async (opts: {
        check: boolean;
        yes: boolean;
        dryRun: boolean;
        tag?: string;
        json: boolean;
        pretty: boolean;
      }) => {
        if (opts.tag !== undefined && !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(opts.tag)) {
          throw usageError(`Invalid --tag "${opts.tag}": expected an npm dist-tag name.`);
        }
        // Lazy: the update module (and the npm spawns behind it) loads only
        // when the user explicitly runs update. No other command imports it.
        const { UpdateError, runUpdate } = await import("./update.js");
        let outcome: Awaited<ReturnType<typeof runUpdate>>;
        try {
          outcome = await runUpdate({
            checkOnly: opts.check,
            json: opts.json,
            yes: opts.yes,
            dryRun: opts.dryRun,
            ...(opts.tag !== undefined ? { tag: opts.tag } : {}),
            interactive: Boolean(process.stdin.isTTY) && !process.env.CI && !opts.json,
          });
        } catch (err) {
          if (err instanceof UpdateError) throw new CliError("INTERNAL", err.message, 1);
          throw err;
        }
        if (outcome.action === "refused") {
          throw new CliError("USAGE", outcome.message, 2);
        }
        if (opts.json) {
          writeJson(
            outcome.action === "check"
              ? {
                  ok: true,
                  current: outcome.current,
                  latest: outcome.latest,
                  updateAvailable: outcome.updateAvailable,
                  installMethod: outcome.installMethod,
                }
              : {
                  ok: true,
                  action: outcome.action,
                  current: outcome.current,
                  latest: outcome.latest ?? null,
                  tag: outcome.tag,
                  installMethod: outcome.installMethod,
                  updateAvailable: outcome.updateAvailable,
                  refresh: outcome.refresh ?? null,
                  rollbackCommands: outcome.rollbackCommands ?? [],
                },
            opts.pretty,
          );
          return;
        }
        printUpdate(outcome);
      },
    );

  return program;
}

function errorFromCommander(error: CommandFailure): CliError {
  if (error.code === "commander.helpDisplayed" || error.code === "commander.version") {
    return new CliError("USAGE", "", 0);
  }
  const message = error.message.replace(/^error:\s*/i, "").trim();
  return new CliError("USAGE", message.length > 0 ? message : "Invalid command line.");
}

const VALUE_FLAGS = new Set([
  "--strategy",
  "--top",
  "-k",
  "--min-score",
  "--with-references",
  "--cwd",
  "--config",
  "--group",
  "--agent",
  "--agents",
  "--hook",
  "--tag",
  "--vault-id",
  "--request",
]);

function hasJsonFlag(argv: readonly string[]): boolean {
  // Scan only CLI options before `--`, skipping option values so prompts like
  // `rank "explain --json"` do not switch error formatting to JSON.
  for (let index = 2; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === undefined || arg === "--") return false;
    if (arg === "--json") return true;
    if (arg === "--custom" || arg === "--keep") {
      index++;
      while (index < argv.length && !argv[index]?.startsWith("-")) index++;
      index--;
      continue;
    }
    if (VALUE_FLAGS.has(arg)) {
      index++;
    }
  }
  return false;
}

export async function main(argv: string[] = process.argv): Promise<number> {
  const normalized = normalizeArgv(argv);
  const wantsJson = hasJsonFlag(normalized);

  try {
    const simple = simpleRank(normalized);
    if (simple) {
      await runRank(simple.prompt, simple.options);
      return 0;
    }
    const program = createProgram();
    program.configureOutput({
      writeOut: (text) => process.stdout.write(text),
      writeErr: (text) => {
        if (!wantsJson) process.stderr.write(text);
      },
    });

    await program.parseAsync(normalized);
    return 0;
  } catch (err) {
    if (err instanceof VaultReportFailure) return 3;
    let cliError: CliError;

    if (err instanceof CliError) {
      cliError = err;
    } else if (err instanceof ConfigError) {
      cliError = new CliError("CONFIG", err.message);
    } else if (err instanceof loadCommander().CommanderError) {
      cliError = errorFromCommander(err);
    } else {
      cliError = new CliError("INTERNAL", err instanceof Error ? err.message : String(err), 3);
    }

    if (cliError.exitCode === 0) return 0;

    if (wantsJson) {
      const output: ErrorOutput = {
        ok: false,
        error: { code: cliError.code, message: cliError.message },
      };
      writeJson(output, normalized.includes("--pretty"));
    } else {
      process.stderr.write(`error: ${cliError.message}\n`);
    }
    return cliError.exitCode;
  }
}

function installPipeGuard(stream: NodeJS.WriteStream): void {
  stream.on("error", (err: NodeJS.ErrnoException) => {
    // A closed consumer (`hey-hi-hello status | head`) is not an error.
    if (err.code === "EPIPE") process.exit(0);
    throw err;
  });
}

if (!process.env.VITEST) {
  installPipeGuard(process.stdout);
  installPipeGuard(process.stderr);
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err: unknown) => {
      process.stderr.write(`error: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = 3;
    });
}
