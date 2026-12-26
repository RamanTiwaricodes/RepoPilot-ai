import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseDependencies } from '../server/src/services/dependencies.js';

describe('parseDependencies', () => {
  it('parses package.json dependencies, devDependencies, and flags wildcards', () => {
    const res = parseDependencies({
      'package.json': JSON.stringify({
        dependencies: { express: '^5.1.0', sketchy: '*' },
        devDependencies: { typescript: '^5.7.3' },
      }),
    });
    assert.equal(res.manifests.length, 1);
    assert.equal(res.items.length, 3);
    const sketchy = res.items.find((i) => i.name === 'sketchy');
    assert.ok(sketchy?.flags.includes('unpinned'));
    assert.equal(res.items.find((i) => i.name === 'typescript')?.scope, 'development');
  });

  it('parses requirements.txt and go.mod', () => {
    const res = parseDependencies({
      'requirements.txt': 'fastapi>=0.115.0\nrequests\n# comment\n',
      'go.mod': 'module example.com/app\n\nrequire (\n\tgithub.com/gin-gonic/gin v1.10.0\n\tgolang.org/x/net v0.20.0 // indirect\n)\n',
    });
    assert.equal(res.manifests.length, 2);
    assert.ok(res.items.some((i) => i.name === 'fastapi' && i.ecosystem === 'python'));
    assert.ok(res.items.find((i) => i.name === 'requests')?.flags.includes('unpinned'));
    assert.ok(res.items.some((i) => i.name === 'github.com/gin-gonic/gin' && i.scope === 'production'));
    assert.ok(res.items.some((i) => i.name === 'golang.org/x/net' && i.scope === 'optional'));
  });

  it('parses Cargo.toml sections', () => {
    const res = parseDependencies({
      'Cargo.toml': '[dependencies]\nserde = { version = "1.0", features = ["derive"] }\n[dev-dependencies]\ntokio = "1.40"\n',
    });
    assert.equal(res.items.length, 2);
    assert.equal(res.items.find((i) => i.name === 'serde')?.version, '1.0');
    assert.equal(res.items.find((i) => i.name === 'tokio')?.scope, 'development');
  });
});
