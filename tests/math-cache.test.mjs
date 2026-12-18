import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mathRendering } from '../.vitepress/math-cache.mjs'

function fixture(mode) {
  let calls = 0
  function render(tokens, index) {
    calls++
    const tex = tokens[index].content
    return '<mjx-container class="MathJax">' +
      (tex === 'bad' ? '<merror/>' : tex) + '</mjx-container>'
  }
  const rules = { math_inline: render, math_block: render }
  const cache = mathRendering(mode)
  cache.config?.({ renderer: { rules } })
  return {
    render(tex, name = 'math_inline') { return rules[name]([{ content: tex }], 0) },
    count() { return calls },
    save() { cache.buildEnd?.() }
  }
}

test('formula caching, context-dependent TeX and recovery', () => {
  const root = process.cwd()
  const env = process.env.NODE_ENV
  const temp = mkdtempSync(join(tmpdir(), 'math-cache-'))
  try {
    process.chdir(temp)
    mkdirSync('.vitepress')
    writeFileSync('.vitepress/math-cache.mjs', 'cache format v1')
    writeFileSync('package-lock.json', '{}')
    process.env.NODE_ENV = 'development'
    assert.deepEqual(mathRendering('disk'), {})
    process.env.NODE_ENV = 'production'
    assert.deepEqual(mathRendering('off'), {})
    const cold = fixture('disk')
    const expected = cold.render('x')
    assert.equal(cold.render('x'), expected)
    cold.render('x', 'math_block')
    cold.render('bad')
    cold.render('bad')
    cold.render('\\tag{1} x')
    cold.render('x')
    assert.equal(cold.count(), 5)
    cold.save()
    const file = '.cache/mathjax.json'
    assert.equal(JSON.parse(readFileSync(file)).entries.length, 2)
    const warm = fixture('disk')
    assert.equal(warm.render('x'), expected)
    assert.equal(warm.count(), 0)
    warm.render('\\label{eq:a}')
    warm.render('\\eqref{eq:a}')
    warm.render('x')
    assert.equal(warm.count(), 2)
    warm.render('\\newcommand{\\y}{z}')
    warm.render('x')
    assert.equal(warm.count(), 4)
    warm.save()
    assert.equal(JSON.parse(readFileSync(file)).entries.length, 1)
    writeFileSync('package-lock.json', '{"changed":true}')
    const changed = fixture('disk')
    changed.render('x')
    assert.equal(changed.count(), 1)
    writeFileSync(file, 'not json')
    const recovered = fixture('disk')
    recovered.render('x')
    recovered.save()
    assert.equal(recovered.count(), 1)
    assert.equal(JSON.parse(readFileSync(file)).entries.length, 1)
  } finally {
    process.chdir(root)
    if (env === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = env
  }
})
