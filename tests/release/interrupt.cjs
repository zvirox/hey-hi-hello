// Preload only in the disposable installed CLI. Stop after the fixture has
// moved but before the caller can publish its manifest or release its lock.
const fs = require("node:fs");
const path = require("node:path");
const source = path.join(require("node:os").homedir(), ".claude/skills/recovery-fixture");
const rename = fs.renameSync;
fs.renameSync = (from, to) => {
  rename(from, to);
  if (from === source) process.exit(71);
};
require("node:module").syncBuiltinESMExports();
