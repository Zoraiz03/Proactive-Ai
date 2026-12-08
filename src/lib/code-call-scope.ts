// Finds called function names and their top-level definitions with the workspace's existing TypeScript compiler API
// (see code-function-scope.ts). Parsing only: no type checking, no module resolution, never execution.
import ts from 'typescript';

export interface CalledName {
  /** The name as written at the call site. */
  name: string;
  line: number;
  /** Set when the active file imports or requires the name. exportedName is "default" for default imports. */
  imported?: { specifier: string; exportedName: string };
}
export interface FunctionDefinition { name: string; lineStart: number; lineEnd: number }

const BUILT_INS = new Set([
  'Array', 'ArrayBuffer', 'BigInt', 'Boolean', 'Date', 'Error', 'Function', 'Map', 'Number', 'Object', 'Promise', 'Proxy', 'RegExp', 'Set', 'String', 'Symbol', 'WeakMap', 'WeakSet',
  'RangeError', 'SyntaxError', 'TypeError', 'URL', 'URLSearchParams',
  'alert', 'atob', 'btoa', 'clearInterval', 'clearTimeout', 'confirm', 'decodeURI', 'decodeURIComponent', 'encodeURI', 'encodeURIComponent', 'eval', 'fetch', 'isFinite', 'isNaN',
  'parseFloat', 'parseInt', 'prompt', 'queueMicrotask', 'require', 'requestAnimationFrame', 'cancelAnimationFrame', 'setImmediate', 'setInterval', 'setTimeout', 'structuredClone',
]);

const parse = (fileName: string, source: string) => ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);

function unwrap(node: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node) || ts.isAwaitExpression(node)) node = node.expression;
  return node;
}

/** The module specifier when an initializer is require("x") or await import("x"). */
function loadedModule(initializer: ts.Expression | undefined): string | null {
  if (!initializer) return null;
  const call = unwrap(initializer);
  if (!ts.isCallExpression(call)) return null;
  const loads = call.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(call.expression) && call.expression.text === 'require');
  const argument = call.arguments[0];
  return loads && argument && ts.isStringLiteralLike(argument) ? argument.text : null;
}

type Binding = 'local' | { specifier: string; exportedName: string } | null;

function bindingInName(binding: ts.BindingName, name: string, specifier: string | null, exportedName?: string): Binding {
  if (ts.isIdentifier(binding)) return binding.text !== name ? null : specifier ? { specifier, exportedName: exportedName ?? 'default' } : 'local';
  for (const element of binding.elements) {
    if (!ts.isBindingElement(element)) continue;
    const exported = element.propertyName && ts.isIdentifier(element.propertyName) ? element.propertyName.text : ts.isIdentifier(element.name) ? element.name.text : undefined;
    const found = bindingInName(element.name, name, specifier, exported);
    if (found) return found;
  }
  return null;
}

function bindingInStatements(statements: ts.NodeArray<ts.Statement>, name: string): Binding {
  for (const statement of statements) {
    if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) && statement.name?.text === name) return 'local';
    if (ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) {
      const found = bindingInName(declaration.name, name, loadedModule(declaration.initializer));
      if (found) return found;
    }
    if (ts.isImportDeclaration(statement) && ts.isStringLiteralLike(statement.moduleSpecifier) && statement.importClause) {
      const specifier = statement.moduleSpecifier.text, clause = statement.importClause;
      if (clause.name?.text === name) return { specifier, exportedName: 'default' };
      const named = clause.namedBindings;
      if (named && ts.isNamespaceImport(named) && named.name.text === name) return 'local';
      if (named && ts.isNamedImports(named)) for (const element of named.elements) if (element.name.text === name) return { specifier, exportedName: element.propertyName?.text ?? element.name.text };
    }
  }
  return null;
}

/** Walks outwards from a call site to find what the called name refers to inside the active file. */
function bindingFor(node: ts.Node, name: string): Binding {
  for (let scope: ts.Node | undefined = node.parent; scope; scope = scope.parent) {
    let found: Binding = null;
    if (ts.isFunctionLike(scope)) {
      for (const parameter of scope.parameters) found ??= bindingInName(parameter.name, name, null);
      if (ts.isFunctionExpression(scope) && scope.name?.text === name) found ??= 'local';
    } else if (ts.isSourceFile(scope) || ts.isBlock(scope) || ts.isModuleBlock(scope) || ts.isCaseClause(scope) || ts.isDefaultClause(scope)) {
      found = bindingInStatements(scope.statements, name);
    } else if (ts.isCatchClause(scope) && scope.variableDeclaration) {
      found = bindingInName(scope.variableDeclaration.name, name, null);
    } else if ((ts.isForStatement(scope) || ts.isForOfStatement(scope) || ts.isForInStatement(scope)) && scope.initializer && ts.isVariableDeclarationList(scope.initializer)) {
      for (const declaration of scope.initializer.declarations) found ??= bindingInName(declaration.name, name, null);
    }
    if (found) return found;
  }
  return null;
}

/**
 * Direct named calls — `name(...)`, never `object.name(...)` or `new Name()` — whose callee overlaps one of the
 * character ranges. Names defined in the active file and common built-ins are left out.
 */
export function calledFunctionNames(fileName: string, source: string, ranges: readonly { start: number; end: number }[], limit: number): CalledName[] {
  const file = parse(fileName, source);
  const found = new Map<string, CalledName>();
  const visit = (node: ts.Node) => {
    if (found.size >= limit) return;
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const name = node.expression.text, start = node.expression.getStart(file), end = node.expression.end;
      if (!found.has(name) && !BUILT_INS.has(name) && ranges.some((range) => start < range.end && end > range.start)) {
        const binding = bindingFor(node, name);
        if (binding !== 'local') found.set(name, { name, line: file.getLineAndCharacterOfPosition(start).line + 1, ...(binding ? { imported: binding } : {}) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return Array.from(found.values());
}

/**
 * Top-level function definitions only: function declarations (plain, exported, async, generic) and variables assigned
 * an arrow function or function expression. Methods, nested functions and `window.x =` assignments are not matched.
 */
export function topLevelFunctionDefinitions(fileName: string, source: string, names: ReadonlySet<string>): FunctionDefinition[] {
  const file = parse(fileName, source);
  const results: FunctionDefinition[] = [];
  const isFunctionValue = (node: ts.Expression | undefined) => Boolean(node && (ts.isArrowFunction(unwrap(node)) || ts.isFunctionExpression(unwrap(node))));
  const record = (name: string, node: ts.Node) => {
    if (names.has(name)) results.push({ name, lineStart: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1, lineEnd: file.getLineAndCharacterOfPosition(node.end).line + 1 });
  };
  const defaultAlias = file.statements.find((statement): statement is ts.ExportAssignment => ts.isExportAssignment(statement) && ts.isIdentifier(statement.expression));
  const defaultName = defaultAlias && ts.isIdentifier(defaultAlias.expression) ? defaultAlias.expression.text : null;
  for (const statement of file.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.body) {
      if (statement.name) record(statement.name.text, statement);
      if (statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword) || (statement.name && statement.name.text === defaultName)) record('default', statement);
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || !isFunctionValue(declaration.initializer)) continue;
        record(declaration.name.text, statement);
        if (declaration.name.text === defaultName) record('default', statement);
      }
    } else if (ts.isExportAssignment(statement) && isFunctionValue(statement.expression)) record('default', statement);
  }
  return results;
}
