/**
 * 通用仓测试夹具插件（替代主仓业务 qa-rules.mjs）。
 * 仅用于验证核心引擎的插件接缝（项目 AST 扩展、精确选测、qa_engine_tests 路由、隔离构建与 beforeDelivery 快照恢复），
 * 不含任何宿主业务路径假设。
 */
const SMALL_SIZE_RE = /\b(?:min-h-\[(?:[1-3]\d|[1-9])px\]|h-(?:[1-9]|10)\b|w-(?:[1-9]|10)\b|p-1(?:\.5)?\b)/;
const SAFE_TOUCH_RE = /\b(?:min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-9]|h-1[1-9]|after:-inset-|min-w-\[(?:4[4-9]|[5-9]\d)px\])/;
const ESC_GUARD_RE = /(?:confirmOpen|isOpen|defaultPrevented|Dialog)/;

export const nonProcessScriptPaths = ['tooling/scripts/qa'];

export function astRules({ ts, sf, filePath, changedLines, isTest, lineOf }) {
  if (isTest || !changedLines?.size) return [];
  const findings = [];
  const seen = new Set();
  const push = (code, line) => {
    const key = `${code}:${line}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ code, level: 'ERROR', file: filePath, line });
  };
  const walk = (node) => {
    const ln = lineOf(node);
    if (ts.isJsxAttribute(node) && node.name.text === 'className') {
      const txt = node.getText(sf);
      const opening = node.parent?.parent;
      const tag = ts.isJsxOpeningLikeElement(opening) ? opening.tagName.getText(sf) : '';
      const attrs = opening ? opening.getText(sf) : '';
      const isPlainTextInput = tag === 'input' && !/type\s*=\s*['"]checkbox['"]/.test(attrs);
      const touches = [...changedLines].some((l) => l >= ln && l <= sf.getLineAndCharacterOfPosition(node.getEnd()).line + 1);
      if (touches && !isPlainTextInput && (tag === 'button' || tag === 'Button' || tag === 'input' || tag === 'Checkbox' || tag === 'Switch') && SMALL_SIZE_RE.test(txt) && !SAFE_TOUCH_RE.test(txt)) {
        push('TOUCH_TARGET_LT_44', ln);
      }
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'addEventListener') {
      const obj = node.expression.expression.getText(sf);
      const evt = node.arguments[0];
      if (['window', 'document'].includes(obj) && evt && ts.isStringLiteral(evt) && evt.text === 'keydown') {
        let block = node.parent;
        while (block && !ts.isBlock(block)) block = block.parent;
        const scopeText = block ? block.getText(sf) : node.getText(sf);
        if (scopeText.includes('Escape') && !ESC_GUARD_RE.test(scopeText)) push('UNGUARDED_GLOBAL_ESC', ln);
      }
    }
    ts.forEachChild(node, walk);
  };
  walk(sf);
  return findings;
}

export const mutationConfig = {
  inScope: ['apps/web/src/'],
  workspacePackages: ['packages/'],
  packageRoot: '.',
  async resolveTests(relPath) {
    return relPath.endsWith('.tsx') ? ['src/__tests__/page-action.test.mjs'] : [];
  },
  runner: null,
};

export async function checkCommands({ changedFiles }) {
  const cmds = [
    { label: 'typecheck', kind: 'check', argv: [process.execPath, '-e', 'process.exit(0)'] },
  ];
  const affected = changedFiles.filter((f) => f.startsWith('apps/web/src/') && !f.endsWith('.test.mjs'));
  if (affected.some((f) => f.includes('conversation-orchestrator'))) {
    cmds.push({ label: 'affected_tests', kind: 'check', argv: [process.execPath, '--test', 'src/__tests__/conversation-orchestrator.test.ts'] });
  }
  if (changedFiles.some((f) => f.startsWith('tooling/scripts/'))) {
    cmds.push({ label: 'qa_engine_tests', kind: 'check', argv: [process.execPath, '--test', 'tests/qa-vnext2-contract.test.mjs'] });
  }
  return cmds;
}

export function deliveryEnv({ command } = {}) {
  const cmd = String(command ?? '');
  if (/\b(?:vitest|jest)\b/.test(cmd)) return {};
  if (/\b(?:npm|pnpm|yarn|bun|turbo)\b[^\n|;&]*\bbuild\b|\bnext\s+build\b/.test(cmd)) return { NEXT_DIST_DIR: '.next-qa-build' };
  return {};
}

export async function beforeDelivery({ root, extraEnv } = {}) {
  if (!extraEnv?.NEXT_DIST_DIR || !root) return null;
  const { readFile, writeFile } = await import('node:fs/promises');
  const path = (await import('node:path')).default;
  const targets = ['apps/web/tsconfig.json', 'apps/web/next-env.d.ts'].map((r) => path.join(root, r));
  const snapshots = await Promise.all(targets.map(async (p) => [p, await readFile(p).catch(() => null)]));
  return async () => {
    for (const [p, prev] of snapshots) {
      if (!prev) continue;
      const cur = await readFile(p).catch(() => null);
      if (!cur || !cur.equals(prev)) await writeFile(p, prev);
    }
  };
}

export function isNonRuntimeFile(relPath) {
  const rel = String(relPath ?? '').replaceAll('\\', '/');
  return rel.startsWith('tooling/') || rel.startsWith('docs/') || rel.startsWith('.claude/') || rel.endsWith('.md') || /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(rel);
}
