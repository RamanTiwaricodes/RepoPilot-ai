import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseGitHubRepoUrl, validateSafeRepoPath } from '../server/src/lib/validation.js';

describe('parseGitHubRepoUrl', () => {
  it('parses full HTTPS GitHub URLs and strips .git', () => {
    const res = parseGitHubRepoUrl('https://github.com/fastapi/fastapi.git/');
    assert.equal(res.owner, 'fastapi');
    assert.equal(res.repo, 'fastapi');
    assert.equal(res.normalizedUrl, 'https://github.com/fastapi/fastapi');
  });

  it('parses owner/repo shorthand', () => {
    const res = parseGitHubRepoUrl('expressjs/express');
    assert.equal(res.owner, 'expressjs');
    assert.equal(res.repo, 'express');
  });

  it('rejects non-GitHub hosts (SSRF protection)', () => {
    assert.throws(() => parseGitHubRepoUrl('http://localhost:8080/admin/secret'), /github\.com/);
    assert.throws(() => parseGitHubRepoUrl('https://evil.example.com/a/b'), /github\.com/);
  });

  it('rejects malformed or traversal inputs', () => {
    assert.throws(() => parseGitHubRepoUrl(''));
    assert.throws(() => parseGitHubRepoUrl('https://github.com/onlyowner'));
    assert.throws(() => parseGitHubRepoUrl('../etc/passwd'));
  });
});

describe('validateSafeRepoPath', () => {
  it('allows valid repository paths', () => {
    assert.equal(validateSafeRepoPath('/src/index.ts'), 'src/index.ts');
  });

  it('blocks directory traversal and backslashes', () => {
    assert.throws(() => validateSafeRepoPath('../../etc/passwd'));
    assert.throws(() => validateSafeRepoPath('src\\secret.txt'));
  });
});
