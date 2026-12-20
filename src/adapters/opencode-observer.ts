// Source embedded in the installed plugin. Only OpenCode callbacks may supply
// evidence. No CLI, transcript or prompt text is parsed as a tool event.
export const OPEN_CODE_OBSERVER = String.raw`
type Candidate = { id: string; path: string };
type EventRecord = { state: string; evidence: string; timestamp: string };
type Pending = { path: string; events: EventRecord[]; call?: string; message?: string };
const record = (state: string, evidence: string): EventRecord =>
  ({ state, evidence, timestamp: new Date().toISOString() });

// OpenCode 2.6.4 adds a heading and a directory footer even for an empty body.
function hasSkillBody(content: unknown, id: string): boolean {
  if (typeof content !== "string") return false;
  const start = '<skill_content name="' + id + '">\n# Skill: ' + id + '\n';
  const end = "</skill_content>";
  const text = content.trimEnd();
  if (!text.startsWith(start) || !text.endsWith(end)) return false;
  const body = text.slice(start.length, -end.length).trim();
  return body.length > 0 && !body.startsWith("Base directory for this skill:");
}

function observe(ctx: any) {
  const sessions = new Map<string, { expires: number; skills: Map<string, Pending> }>();
  function lookup(event: any) {
    if (event.tool !== "skill" || typeof event.id !== "string" || !event.id) return;
    if (typeof event.messageID !== "string" || !event.messageID) return;
    const current = sessions.get(event.sessionID);
    if (!current || Date.now() >= current.expires) return;
    return current.skills.get(event.input?.id);
  }
  async function install() {
    if (!ctx.tool?.hook || !ctx.skill?.list) return;
    await ctx.tool.hook("execute.before", (event: any) => {
      const item = lookup(event);
      if (!item || item.call) return;
      item.call = event.id;
      item.message = event.messageID;
      item.events.push(record("invocation_requested", "skill_tool_before"));
    });
    await ctx.tool.hook("execute.after", (event: any) => {
      try {
        const item = lookup(event);
        if (!item || item.call !== event.id || item.message !== event.messageID) return;
        sessions.get(event.sessionID)?.skills.delete(event.input.id);
        if (event.status !== "completed") return;
        const { metadata, output } = event.result;
        const directory = metadata?.directory;
        const id = event.input.id;
        const verified = typeof directory === "string" && directory.length > 0 &&
          metadata.name === id && metadata.truncated !== true &&
          output?.directory === directory && join(directory, "SKILL.md") === item.path &&
          hasSkillBody(output.content, id);
        // Metadata is visible to the host, never appended to the model's text.
        event.result = { ...event.result, metadata: { ...metadata, heyHiHello: {
          skillId: id, activation: [...item.events, record(
            verified ? "loaded_verified" : "not_verifiable", "skill_tool_result"
          )],
        } } };
      } catch { /* unexpected host schema: leave the original result intact */ }
    });
  }
  return {
    install,
    begin(sessionID: string) {
      sessions.delete(sessionID);
      if (sessions.size >= 128) sessions.delete(sessions.keys().next().value!);
      const current = { expires: Date.now() + 300000, skills: new Map<string, Pending>() };
      sessions.set(sessionID, current);
      return current;
    },
    async match(sessionID: string, current: {skills: Map<string, Pending>}, candidates: Candidate[]) {
      if (!sessionID || !candidates.length || !ctx.skill?.list) return [];
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const catalog: any = await Promise.race([
          ctx.skill.list(),
          new Promise(resolve => { timer = setTimeout(() => resolve(null), 500); }),
        ]);
        if (sessions.get(sessionID) !== current || !Array.isArray(catalog?.data)) return [];
        const skills = new Map<string, Pending>();
        for (const { id, path } of candidates) {
          const entries = catalog.data.filter((s: Candidate) => s.id === id);
          if (entries.length !== 1 || entries[0].path !== path) continue;
          skills.set(id, { path, events: [record("discovered", "host_catalog"), record("selected", "ranking")] });
        }
        current.skills = skills;
        return Array.from(skills.keys());
      } catch { return []; }
      finally { clearTimeout(timer); }
    },
  };
}
`;
