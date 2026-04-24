const fs = require('fs');
const path = require('path');
const { parseStringPromise, Builder } = require('xml2js');

const rootPath = process.cwd();
const outputDir = path.join(rootPath, 'coverage');
const backendCoverageDir = path.join(rootPath, 'coverage', 'backend');
const frontendCoverageDir = path.join(rootPath, 'client', 'coverage');

function readJson(filePath) {
  if (!fs.existsSync(filePath)) {
    return null;
  }

  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function sumSummary(target, source) {
  for (const key of ['lines', 'statements', 'functions', 'branches']) {
    target[key] = target[key] || { total: 0, covered: 0, skipped: 0, pct: 0 };
    target[key].total += source[key]?.total || 0;
    target[key].covered += source[key]?.covered || 0;
    target[key].skipped += source[key]?.skipped || 0;
    target[key].pct = target[key].total
      ? Number(((target[key].covered / target[key].total) * 100).toFixed(2))
      : 100;
  }
}

function mergeSummaries() {
  const backendSummary = readJson(path.join(backendCoverageDir, 'coverage-summary.json'));
  const frontendSummary = readJson(path.join(frontendCoverageDir, 'coverage-summary.json'));
  const merged = {};

  if (backendSummary?.total) {
    sumSummary(merged, backendSummary.total);
  }

  if (frontendSummary?.total) {
    sumSummary(merged, frontendSummary.total);
  }

  return { total: merged };
}

function mergeLcov() {
  const lcovParts = [
    path.join(backendCoverageDir, 'lcov.info'),
    path.join(frontendCoverageDir, 'lcov.info'),
  ]
    .filter((filePath) => fs.existsSync(filePath))
    .map((filePath) => fs.readFileSync(filePath, 'utf8').trim())
    .filter(Boolean);

  return lcovParts.join('\n');
}

function toNumber(value) {
  const parsed = Number(value || 0);

  return Number.isFinite(parsed) ? parsed : 0;
}

function toRate(covered, total) {
  return total ? (covered / total).toFixed(4) : '1.0000';
}

async function readXml(filePath) {
  if (!fs.existsSync(filePath)) {
    return null;
  }

  return parseStringPromise(fs.readFileSync(filePath, 'utf8'));
}

async function mergeCobertura() {
  const reports = await Promise.all([
    readXml(path.join(backendCoverageDir, 'cobertura-coverage.xml')),
    readXml(path.join(frontendCoverageDir, 'cobertura-coverage.xml')),
  ]);

  const availableReports = reports.filter(Boolean);

  if (!availableReports.length) {
    return null;
  }

  const sources = new Set();
  const packages = [];
  let linesValid = 0;
  let linesCovered = 0;
  let branchesValid = 0;
  let branchesCovered = 0;
  let complexity = 0;

  for (const report of availableReports) {
    const coverage = report.coverage || {};
    const attributes = coverage.$ || {};

    linesValid += toNumber(attributes['lines-valid']);
    linesCovered += toNumber(attributes['lines-covered']);
    branchesValid += toNumber(attributes['branches-valid']);
    branchesCovered += toNumber(attributes['branches-covered']);
    complexity += toNumber(attributes.complexity);

    for (const source of coverage.sources?.[0]?.source || []) {
      if (source) {
        sources.add(source);
      }
    }

    for (const pkg of coverage.packages?.[0]?.package || []) {
      packages.push(pkg);
    }
  }

  const builder = new Builder({
    headless: false,
    renderOpts: {
      pretty: true,
      indent: '  ',
      newline: '\n',
    },
    xmldec: {
      version: '1.0',
      encoding: 'UTF-8',
    },
  });

  return builder.buildObject({
    coverage: {
      $: {
        'lines-valid': String(linesValid),
        'lines-covered': String(linesCovered),
        'line-rate': toRate(linesCovered, linesValid),
        'branches-valid': String(branchesValid),
        'branches-covered': String(branchesCovered),
        'branch-rate': toRate(branchesCovered, branchesValid),
        timestamp: String(Date.now()),
        complexity: String(complexity),
        version: 'merged',
      },
      sources: [
        {
          source: Array.from(sources),
        },
      ],
      packages: [
        {
          package: packages,
        },
      ],
    },
  });
}

async function main() {
  fs.mkdirSync(outputDir, { recursive: true });

  const mergedSummary = mergeSummaries();
  const mergedLcov = mergeLcov();
  const mergedCobertura = await mergeCobertura();

  fs.writeFileSync(path.join(outputDir, 'coverage-summary.json'), `${JSON.stringify(mergedSummary, null, 2)}\n`);
  fs.writeFileSync(path.join(outputDir, 'lcov.info'), `${mergedLcov}\n`);

  if (mergedCobertura) {
    fs.writeFileSync(path.join(outputDir, 'cobertura-coverage.xml'), `${mergedCobertura}\n`);
  }
}

main().catch((error) => {
  console.error(error); // eslint-disable-line no-console
  process.exitCode = 1;
});
