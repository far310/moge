import fs from "node:fs";
import ts from "typescript";

// The skill viewer's controls remain intact; the artwork uses MOGE's palette.
let html = fs.readFileSync(
  new URL("./templates/brand-art-viewer.html", import.meta.url),
  "utf8",
);
const runtime = fs.readFileSync("node_modules/p5/lib/p5.min.js", "utf8");
const algorithm = ts
  .transpileModule(fs.readFileSync("features/home/ink/ink-field.ts", "utf8"), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.ESNext,
    },
  })
  .outputText.replace("export function", "function");
const cdnStart = html.indexOf("    <script src=");
const cdnEnd = html.indexOf("</script>", cdnStart) + 9;
html =
  html.slice(0, cdnStart) +
  "<script>" +
  runtime.replaceAll("</script>", "<" + String.fromCharCode(92) + "/script>") +
  "</script>" +
  html.slice(cdnEnd);
html = html
  .replace("Generative Art Viewer", "折序 / Folded Order — MOGE")
  .replace("TITLE - EDIT", "折序 / Folded Order")
  .replace("SUBHEADER - EDIT", "MOGE · 从散落的经历，到一页清晰的表达。");
const controlsStart = html.indexOf("            <!-- Parameters Section");
const controlsEnd = html.indexOf(
  "            <!-- Actions Section",
  controlsStart,
);
const parameters = [
  ["strands", "Line density", 30, 108, 3, 78],
  ["tension", "Field tension", 0, 2, 0.1, 0.8],
  ["fold", "Composed progress", 0, 1, 0.01, 0.18],
];
let controls = '<div class="control-section"><h3>Parameters</h3>';
for (const [id, label, min, max, step, value] of parameters)
  controls += `<div class="control-group"><label for="${id}">${label}</label><div class="slider-container"><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}" oninput="updateParam('${id}',this.value)"><span class="value-display" id="${id}-value">${value}</span></div></div>`;
controls += "</div>";
html = html.slice(0, controlsStart) + controls + html.slice(controlsEnd);
html = html.replace(
  '<div class="button-row">',
  '<button class="button secondary" onclick="initializeSystem()" style="margin-bottom:8px">Regenerate</button><button class="button tertiary" onclick="saveCanvas(artCanvas, `moge-folded-order-${params.seed}`, `png`)" style="margin-bottom:8px">Download PNG</button><div class="button-row">',
);
const scriptStart = html.lastIndexOf("    <script>");
html =
  html.slice(0, scriptStart) +
  `<script>
${algorithm}
let params={seed:20261114,strands:78,tension:.8,fold:.18,time:0,dark:true};
const defaultParams={...params};
let artCanvas;
function setup(){artCanvas=createCanvas(1600,1100);artCanvas.parent('canvas-container');pixelDensity(1);noLoop();document.querySelector('.loading').style.display='none';initializeSystem();}
function draw(){background('#0e1530');const p={clear:()=>{},push,pop,translate,scale,noFill,lerpColor,color,stroke,strokeWeight,beginShape,noise,vertex,lerp,endShape,width,height};drawInkField(p,params);}
function initializeSystem(){randomSeed(params.seed);noiseSeed(params.seed);redraw();}
function updateParam(name,value){params[name]=Number(value);document.getElementById(name+'-value').textContent=value;initializeSystem();}
function updateSeedDisplay(){document.getElementById('seed-input').value=params.seed;}
function updateSeed(){const seed=Number(document.getElementById('seed-input').value);if(Number.isSafeInteger(seed)&&seed>0){params.seed=seed;initializeSystem();}else updateSeedDisplay();}
function previousSeed(){params.seed=Math.max(1,params.seed-1);updateSeedDisplay();initializeSystem();}
function nextSeed(){params.seed++;updateSeedDisplay();initializeSystem();}
function randomSeedAndUpdate(){params.seed=Math.floor(Math.random()*999999)+1;updateSeedDisplay();initializeSystem();}
function resetParameters(){params={...defaultParams};for(const key of ['strands','tension','fold']){document.getElementById(key).value=params[key];document.getElementById(key+'-value').textContent=params[key];}updateSeedDisplay();initializeSystem();}
window.addEventListener('load',updateSeedDisplay);
</script></body></html>`;
fs.mkdirSync("public/art", { recursive: true });
fs.writeFileSync("public/art/folded-order.html", html);
