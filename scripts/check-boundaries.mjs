import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
const layers = [
  "app",
  "components",
  "features",
  "types",
  "config",
  "lib",
  "utils",
  "server",
];
const excluded = ["node_modules", ".next"];

/** 把相对路径与 @/ 导入统一为项目内路径；外部包不参与目录检查。 */
function localTarget(source, specifier) {
  if (specifier.startsWith("@/"))
    return path.posix.normalize(specifier.slice(2));
  if (specifier.startsWith("."))
    return path.posix.join(path.posix.dirname(source), specifier);
  return null;
}

/** 检查种类相同的导入是否遵守源码的目录依赖方向。 */
function violation(source, target, isType) {
  const [from, scope] = source.split("/");
  const [to] = target.split("/");
  if (from !== "app" && to === "app") return "应用入口不能被下层引用";
  if (to === "server" && from !== "app" && from !== "server")
    return "前端和共享模块不能引用服务端实现";
  if (
    ["features", "types", "lib", "config", "utils", "server"].includes(from) &&
    to === "components"
  )
    return "数据、工具和服务端模块不能依赖组件";
  if (
    from === "components" &&
    ["common", "ui", "web-components"].includes(scope) &&
    /^(components\/business|features|types\/business)\//.test(target)
  )
    return "通用组件不能依赖业务模块";
  if (
    ["lib", "utils", "config"].includes(from) &&
    /^(features|types\/business)\//.test(target)
  )
    return "通用设施不能依赖业务模块";
  if (from === "types" && !isType) return "类型目录只能引用类型";
  if (
    from === "types" &&
    scope === "common" &&
    /^(features|types\/business)\//.test(target)
  )
    return "通用类型不能依赖业务模块";
  return null;
}

/** 通过 TypeScript AST 识别静态、动态和类型导入以及再导出。 */
function inspect(file) {
  const source = path.relative(root, file).split(path.sep).join("/");
  const tree = ts.createSourceFile(
    file,
    ts.sys.readFile(file) ?? "",
    ts.ScriptTarget.Latest,
    true,
  );
  const errors = [];
  function visit(node) {
    let specifier;
    let isType = false;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      specifier = node.moduleSpecifier;
      const bindings = node.importClause?.namedBindings ?? node.exportClause;
      isType =
        node.isTypeOnly ||
        node.importClause?.isTypeOnly ||
        (!node.importClause?.name &&
          !!bindings?.elements?.length &&
          bindings.elements.every((item) => item.isTypeOnly));
    } else if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument)
    ) {
      specifier = node.argument.literal;
      isType = true;
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        node.expression.getText(tree) === "require")
    ) {
      specifier = node.arguments[0];
    }
    if (specifier && ts.isStringLiteralLike(specifier)) {
      const target = localTarget(source, specifier.text);
      const problem = target && violation(source, target, isType);
      if (problem) {
        const { line } = tree.getLineAndCharacterOfPosition(
          specifier.getStart(tree),
        );
        errors.push(`${source}:${line + 1} → ${target}：${problem}`);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return errors;
}

const files = layers.flatMap((dir) =>
  ts.sys.readDirectory(
    path.join(root, dir),
    [".ts", ".tsx", ".js", ".jsx", ".mjs", ".mts", ".cjs", ".cts"],
    excluded,
  ),
);
const errors = files.flatMap(inspect);
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`目录导入检查通过（${files.length} 个源码文件）`);
}
