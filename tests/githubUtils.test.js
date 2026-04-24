const { splitDiffByFile } = require('../src/utils/github');

describe('github utils', () => {
  test('splitDiffByFile throws on empty/non-string input', () => {
    expect(() => splitDiffByFile('')).toThrow('Invalid diff text received');
    expect(() => splitDiffByFile(null)).toThrow('Invalid diff text received');
  });

  test('splitDiffByFile splits diff blocks by file', () => {
    const diff = [
      'diff --git a/a.txt b/a.txt',
      'index 111..222 100644',
      '--- a/a.txt',
      '+++ b/a.txt',
      '@@',
      '+hi',
      'diff --git a/b.txt b/b.txt',
      '@@',
      '+yo',
      '',
    ].join('\n');

    const out = splitDiffByFile(diff);
    expect(Object.keys(out).sort()).toEqual(['a.txt', 'b.txt']);
    expect(out['a.txt']).toContain('diff --git');
    expect(out['b.txt']).toContain('diff --git');
  });
});
