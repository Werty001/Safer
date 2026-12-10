#!/usr/bin/env node
/**
 * Fails when a Nest controller route exists in backend/src but not in api/openapi.yaml.
 *
 * Extra paths in the spec are allowed (a docs-only section can land before its
 * controller). *.spec.ts files are ignored. Parameter names must match the
 * controller (`:userId` is `{userId}`).
 *
 *   node api/check-routes.mjs
 *   node api/check-routes.mjs --self-test
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const srcDir = join(root, 'backend', 'src');
const specPath = join(root, 'api', 'openapi.yaml');

const METHOD_RE = /^@(Get|Post|Put|Patch|Delete|Head|Options|All)\(\s*(?:'([^']*)'|"([^"]*)")?\s*\)/;
const CONTROLLER_RE = /^@Controller\(\s*(?:'([^']*)'|"([^"]*)")?\s*\)/;

export function joinRoute(prefix, methodPath) {
  const raw = [prefix ?? '', methodPath ?? ''].filter((part) => part !== undefined && part !== '').join('/');
  const segments = raw.split('/').filter(Boolean).map((part) => (part.startsWith(':') ? `{${part.slice(1)}}` : part));
  return `/${segments.join('/')}`;
}

/** Controller routes as "METHOD /path", from Nest decorator source. */
export function routesFromSource(source) {
  const routes = [];
  let prefix = null;
  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trim();
    const controller = CONTROLLER_RE.exec(trimmed);
    if (controller) {
      prefix = controller[1] ?? controller[2] ?? '';
      continue;
    }
    if (prefix === null) continue;
    const method = METHOD_RE.exec(trimmed);
    if (!method) continue;
    const verb = method[1] === 'All' ? 'ALL' : method[1].toUpperCase();
    routes.push(`${verb} ${joinRoute(prefix, method[2] ?? method[3] ?? '')}`);
  }
  return routes;
}

export function routesFromSpec(yaml) {
  const routes = [];
  let inPaths = false;
  let current = null;
  for (const line of yaml.split(/\r?\n/)) {
    if (!inPaths) {
      if (line === 'paths:') inPaths = true;
      continue;
    }
    if (/^[A-Za-z]/.test(line)) break;
    const path = /^  (\/[^:]*):\s*$/.exec(line);
    if (path) {
      current = path[1];
      continue;
    }
    const verb = /^    (get|post|put|patch|delete|head|options|trace):\s*$/.exec(line);
    if (verb && current) routes.push(`${verb[1].toUpperCase()} ${current}`);
  }
  return routes;
}

export function missingFromSpec(codeRoutes, specRoutes) {
  const spec = new Set(specRoutes);
  return [...new Set(codeRoutes)].filter((route) => !spec.has(route)).sort();
}

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(path));
    else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) files.push(path);
  }
  return files;
}

export function controllerRoutes(dir = srcDir) {
  const routes = [];
  for (const file of walk(dir)) {
    routes.push(...routesFromSource(readFileSync(file, 'utf8')));
  }
  return routes;
}

function selfTest() {
  const parsed = routesFromSource(`
    // @Get('ignored')
    /**
     * @Post('ignored')
     */
    @Controller('demo')
    export class Demo {
      @Get('items')
      list() {}
      @Post()
      create() {}
      @Get(':id')
      one() {}
    }
    @Controller('users/:userId/missions')
    export class UserMissions {
      @Post(':missionId/reset')
      reset() {}
    }
    @Controller()
    export class Root {
      @Get('health')
      health() {}
    }
  `);
  const expected = [
    'GET /demo/items',
    'POST /demo',
    'GET /demo/{id}',
    'POST /users/{userId}/missions/{missionId}/reset',
    'GET /health',
  ];
  if (parsed.join('\n') !== expected.join('\n')) {
    console.error('self-test: parser mismatch');
    console.error(' got:', parsed);
    console.error(' want:', expected);
    process.exit(1);
  }
  const missing = missingFromSpec(parsed, routesFromSpec('paths:\n  /demo/items:\n    get:\n  /health:\n    get:\ncomponents:\n'));
  const wantMissing = ['GET /demo/{id}', 'POST /demo', 'POST /users/{userId}/missions/{missionId}/reset'];
  if (missing.join('\n') !== wantMissing.join('\n')) {
    console.error('self-test: a route in code but not in the spec was not reported');
    console.error(missing);
    process.exit(1);
  }
  if (missingFromSpec(['GET /health'], ['GET /health', 'POST /future']).length !== 0) {
    console.error('self-test: extra spec paths must be allowed');
    process.exit(1);
  }
  console.log('self-test: a controller route missing from the spec fails the check');
}

function main() {
  if (process.argv.includes('--self-test')) selfTest();
  const code = controllerRoutes();
  const spec = routesFromSpec(readFileSync(specPath, 'utf8'));
  const missing = missingFromSpec(code, spec);
  if (missing.length) {
    console.error(`${missing.length} controller route(s) missing from api/openapi.yaml:`);
    for (const route of missing) console.error(`  ${route}`);
    process.exit(1);
  }
  console.log(`${new Set(code).size} controller routes are in api/openapi.yaml`);
}

const isMain = process.argv[1] && relative(process.argv[1], fileURLToPath(import.meta.url)) === '';
if (isMain) main();
