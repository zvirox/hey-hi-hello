import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
export function seed(homeDir: string, size: number, distinct = false) {
  const root = path.resolve(here, "../eval/skills");
  const templates = fs
    .readdirSync(root)
    .sort()
    .map((name) => ({
      name,
      text: fs.readFileSync(path.join(root, name, "SKILL.md"), "utf8"),
    }));
  // Vary descriptions, tag density and YAML complexity without reading a live catalog.
  if (distinct) {
    const { skills }: { skills: [string, string, string][] } = JSON.parse(
      fs.readFileSync(path.resolve(here, "../eval/inventory-development.json"), "utf8"),
    );
    for (const [name, description] of skills)
      templates.push({
        name,
        text: `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n`,
      });
  }
  const inventory = path.join(homeDir, ".agents/skills");
  for (let i = 0; i < size; i++) {
    const template = templates[i % templates.length];
    assert(template);
    const id = `${template.name}-${i + 1}`;
    const dir = path.join(inventory, id);
    fs.mkdirSync(dir, { recursive: true });
    let text = template.text.replace(/^name: .+$/m, `name: ${id}`);
    if (distinct) {
      const scope = ["billing", "analytics", "onboarding", "infrastructure", "support"][i % 5];
      const metadata = i % 10 === 0 ? `\nmetadata:\n  team: ${scope}` : "";
      text = text.replace(
        /^description: (.+)$/m,
        (_, description) =>
          `description: ${JSON.stringify(`${JSON.parse(description)} For ${scope} workspace ${i + 1}.`)}${metadata}`,
      );
    }
    fs.writeFileSync(path.join(dir, "SKILL.md"), text);
  }
  return inventory;
}
