/**
 * The README's code compiles.
 *
 * The docs site quotes its code out of example files that have a spec
 * beside them, so a page cannot show code that does not build. The
 * README could: GitHub renders a fenced block as it is written, and the
 * README had drifted to two ways of declaring a channel, a form of
 * `serveChannels` the types no longer check, and a data type and a
 * component that shared one name. Nothing failed, because nothing read
 * the blocks.
 *
 * So the root pages are read as small projects. Every `ts` and `tsx`
 * block opens with a comment that names its file:
 *
 *   // clicks.ts: the count, as a channel
 *
 * Each page's blocks are written under those names into a directory of
 * their own, the workspace's packages are linked in by name the way an
 * installed app sees them, and `tsc` checks the lot under `strict`, as
 * the scaffold's own `tsconfig.json` does. A block that imports
 * `./clicks` gets the block named `clicks.ts`, so the files of one page
 * have to agree with each other too. A `ts` or `tsx` block with no file
 * name fails, and so does any error in a block; errors inside the
 * packages are the package typecheck's to report, not this one's.
 *
 * What it cannot see: whether a sample does what the prose says it
 * does. `check:scaffold` runs the app the scaffold writes, which is
 * where the README's first app comes from.
 *
 *   pnpm readme:check
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const root = join(import.meta.dirname, '..');

/** The root pages GitHub shows, whose code nothing else compiles. */
const PAGES = ['README.md', 'ARCHITECTURE.md'];

const out = join(root, 'node_modules/.cache/gesso/readme-samples');

interface Sample {
  readonly file: string;
  readonly line: number;
  readonly code: string;
}

/** `// name.ts` or `// name.tsx: what it is`, on a block's first line. */
const NAMED = /^\/\/ ([\w.-]+\.tsx?)(?::|$)/;

function samplesIn(page: string): { samples: Sample[]; problems: string[] } {
  const text = readFileSync(join(root, page), 'utf8');
  const samples: Sample[] = [];
  const problems: string[] = [];
  const fence = /^```(tsx?)\n([\s\S]*?)^```$/gm;
  for (const match of text.matchAll(fence)) {
    const code = match[2]!;
    const line = text.slice(0, match.index).split('\n').length;
    const named = NAMED.exec(code.split('\n', 1)[0]!);
    if (named === null) {
      problems.push(`${page}:${line}: a ${match[1]} block with no file name. Open it with \`// name.${match[1]}\`.`);
      continue;
    }
    if (samples.some(sample => sample.file === named[1])) {
      problems.push(`${page}:${line}: a second block called ${named[1]}. Each file name is used once per page.`);
      continue;
    }
    samples.push({ file: named[1]!, line, code });
  }
  return { samples, problems };
}

/** The workspace's packages by their published names, linked the way an installed app finds them. */
function linkPackages(modules: string): void {
  mkdirSync(modules, { recursive: true });
  for (const entry of readdirSync(join(root, 'packages'))) {
    const manifest = join(root, 'packages', entry, 'package.json');
    if (!existsSync(manifest)) {
      continue;
    }
    const { name } = JSON.parse(readFileSync(manifest, 'utf8')) as { name: string };
    symlinkSync(join(root, 'packages', entry), join(modules, name), 'dir');
  }
  symlinkSync(join(root, 'node_modules/rxjs'), join(modules, 'rxjs'), 'dir');
}

function writeProject(page: string, samples: readonly Sample[]): string {
  const dir = join(out, page.replace(/\.md$/, ''));
  mkdirSync(join(dir, 'src'), { recursive: true });
  linkPackages(join(dir, 'node_modules'));
  for (const sample of samples) {
    writeFileSync(join(dir, 'src', sample.file), sample.code);
  }
  // The scaffold's compiler options, so a sample builds where a new app builds.
  writeFileSync(
    join(dir, 'tsconfig.json'),
    JSON.stringify(
      {
        compilerOptions: {
          target: 'es2023',
          module: 'esnext',
          lib: ['ES2023', 'DOM'],
          types: ['@webgpu/types'],
          moduleResolution: 'bundler',
          verbatimModuleSyntax: true,
          moduleDetection: 'force',
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          allowImportingTsExtensions: true,
          experimentalDecorators: true,
          jsx: 'react-jsx',
          jsxImportSource: 'gesso-framework'
        },
        include: ['src']
      },
      null,
      2
    )
  );
  return dir;
}

/** `tsc`'s errors that are in a sample, mapped back to the page and line they came from. */
function compile(page: string, dir: string, samples: readonly Sample[]): string[] {
  let output = '';
  try {
    execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', dir, '--pretty', 'false'], {
      cwd: dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    });
  } catch (error) {
    output = String((error as { stdout?: string }).stdout ?? error);
  }
  const problems: string[] = [];
  for (const line of output.split('\n')) {
    const at = /^src\/([\w.-]+\.tsx?)\((\d+),(\d+)\): (.*)$/.exec(line);
    if (at === null) {
      continue;
    }
    const sample = samples.find(candidate => candidate.file === at[1]);
    if (sample === undefined) {
      continue;
    }
    problems.push(`${page}:${sample.line + Number(at[2])}: ${sample.file}: ${at[4]}`);
  }
  return problems;
}

rmSync(out, { recursive: true, force: true });
const problems: string[] = [];
let checked = 0;
for (const page of PAGES) {
  const { samples, problems: unnamed } = samplesIn(page);
  problems.push(...unnamed);
  if (samples.length === 0) {
    continue;
  }
  const dir = writeProject(page, samples);
  problems.push(...compile(page, dir, samples));
  checked += samples.length;
  console.log(`  ${page}: ${samples.length} files in ${relative(root, dirname(join(dir, 'src', 'x')))}`);
}

if (problems.length > 0) {
  console.error(`\nThe root pages show code that does not compile:\n\n  ${problems.join('\n  ')}\n`);
  process.exit(1);
}
console.log(`\nEvery code block in ${PAGES.join(' and ')} compiles (${checked} files).`);
