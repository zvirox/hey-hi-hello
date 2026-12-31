// Preload in the installed CLI process. Fail even if the router catches the error.
function deny() {
  process.exitCode = 91;
  throw new Error("Unexpected network access during offline release smoke");
}
require("node:net").Socket.prototype.connect = deny;
require("node:dgram").Socket.prototype.send = deny;
globalThis.fetch = deny;
require("node:module").syncBuiltinESMExports();
