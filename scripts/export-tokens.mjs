import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { materialToCss, materialToDtcg, parseMaterialTokens } from "./material-tokens.mjs";
import { motionToCss, motionToDtcg, parseMotionTokens } from "./motion-tokens.mjs";

const root = process.cwd();
const outputDirectory = path.join(root, "tokens");
const checkOnly = process.argv.includes("--check");
const designMdCli = path.join(root, "node_modules", "@google", "design.md", "dist", "index.js");
const designSource = fs.readFileSync(path.join(root, "DESIGN.md"), "utf8");
const materialTokens = parseMaterialTokens(designSource);
const motionTokens = parseMotionTokens(designSource);

const targets = [
  {
    format: "css-tailwind",
    file: "kin.tailwind.css",
    header: [
      "/* Generated from DESIGN.md by scripts/export-tokens.mjs.",
      " * Do not edit directly. Regenerate from the design contract.",
      " */",
      "",
    ].join("\n"),
  },
  {
    format: "dtcg",
    file: "kin.tokens.json",
    header: "",
  },
];

function generate(format) {
  if (!fs.existsSync(designMdCli)) {
    throw new Error("@google/design.md is not installed. Run npm ci before exporting tokens.");
  }
  const result = spawnSync(
    process.execPath,
    [designMdCli, "export", "--format", format, "DESIGN.md"],
    { cwd: root, encoding: "utf8" },
  );

  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(result.stderr || `designmd export failed for ${format} with exit code ${result.status}`);
  }
  return result.stdout.replace(/\r\n/g, "\n").trimEnd();
}

function* tokenValues(group, prefix = "") {
  for (const [name, token] of Object.entries(group ?? {})) {
    if (name.startsWith("$")) continue;
    const key = `${prefix}${name}`;
    if ("$value" in token) yield [key, token.$value];
    else yield* tokenValues(token, `${key}-`);
  }
}

const tailwind = generate("css-tailwind");
const dtcg = JSON.parse(generate("dtcg"));
const cssValues = new Map(Array.from(tailwind.matchAll(/^\s*--([\w-]+): (.+);$/gm), ([, name, value]) => [name, value]));
const fontStacks = new Map();
for (const [name, value] of tokenValues(dtcg.color)) {
  const color = cssValues.get(`color-${name}`);
  if (value.alpha !== undefined && /^#[0-9a-f]{8}$/i.test(color)) {
    value.hex = color.toLowerCase();
    delete value.alpha;
  }
}
for (const [name, value] of tokenValues(dtcg.typography)) {
  if (value.fontFamily) fontStacks.set(name, value.fontFamily);
  const lineHeight = cssValues.get(`leading-${name}`);
  if (lineHeight !== undefined) value.lineHeight = Number.parseFloat(lineHeight);
}
dtcg.motion = motionToDtcg(motionTokens);
dtcg.material = materialToDtcg(materialTokens);
const css = tailwind.replace(/^(\s*--font-([\w-]+): ).+;$/gm,
  (declaration, prefix, name) => fontStacks.has(name) ? `${prefix}${fontStacks.get(name)};` : declaration);
const exports = {
  "css-tailwind": `${css}\n\n${motionToCss(motionTokens)}\n${materialToCss(materialTokens)}`,
  dtcg: `${JSON.stringify(dtcg, null, 2)}\n`,
};

fs.mkdirSync(outputDirectory, { recursive: true });
const drift = [];

for (const target of targets) {
  const output = target.header + exports[target.format];
  const destination = path.join(outputDirectory, target.file);

  if (checkOnly) {
    const existing = fs.existsSync(destination)
      ? fs.readFileSync(destination, "utf8").replace(/\r\n/g, "\n")
      : null;
    if (existing !== output) drift.push(path.relative(root, destination).replaceAll(path.sep, "/"));
  } else {
    fs.writeFileSync(destination, output, "utf8");
    console.log(`Generated ${path.relative(root, destination)}`);
  }
}

if (!checkOnly) {
  const figma = spawnSync(process.execPath, [path.join(root, "scripts", "export-figma-variables.mjs")], {
    cwd: root,
    encoding: "utf8",
  });
  if (figma.error) throw figma.error;
  if (figma.status !== 0) throw new Error(figma.stderr || "Figma Variables export failed.");
  process.stdout.write(figma.stdout);
}

if (drift.length > 0) {
  console.error("Generated token files are out of date:");
  for (const file of drift) console.error(`- ${file}`);
  console.error("Run: node scripts/export-tokens.mjs");
  process.exit(1);
}

if (checkOnly) console.log("Generated token files match DESIGN.md.");
