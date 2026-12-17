// Syntax-checks the Talk panel's script before a build.
const fs = require("fs"), vm = require("vm"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "talk.html"), "utf8");
const js = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n;\n");
new vm.Script(js, { filename: "talk.html" });
console.log("talk.html script OK");
