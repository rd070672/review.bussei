import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createMarkdownRenderer} from 'vitepress'
import {articleEmphasis} from '../.vitepress/markdown-display.mjs'
import {renderArticle} from '../.vitepress/fields.mjs'
import {classify} from '../.vitepress/research.mjs'

test('強調を日本語の括弧とリンクにも適用し、コードとエスケープは保つ',async()=>{
 const md=await createMarkdownRenderer(process.cwd())
 md.use(articleEmphasis)
 assert.match(md.renderInline('これは**共鳴励起（例）**の測定。'),/<strong>共鳴励起（例）<\/strong>/)
 assert.ok(md.renderInline('これは**[結果](/test)（例）**の測定。').includes('<strong><a href="/test.html">結果</a>（例）</strong>'))
 assert.ok(md.renderInline('`**code**`').includes('<code>**code**</code>'))
 assert.ok(md.renderInline('\\*\\*example\\*\\*').includes('**example**'))
 assert.ok(md.renderInline('The Basic B*** Effect').includes('B***'))
})
test('論文リンク中の添字だけを置換する',()=>{
 const ref='[MgB&#36;&#95;2&#36;](https://arxiv.org/abs/2001.01234)'
 const body=renderArticle('# MgB2\n## 1. 参考文献\n'+ref+'\n&#36;&#95;2&#36;', 'topic/example')
 assert.ok(body.includes('[MgB₂](https://arxiv.org/abs/2001.01234)'))
 assert.ok(body.includes('&#36;&#95;2&#36;'))
})
test('主題の分光手法や磁歪に対応する実習ページを選ぶ',()=>{
 const spec=classify('# XANES測定\n## 5. 関連研究\n磁歪').links
 assert.deepEqual(spec,{notes:'/exp/sr-xafs',tools:'/tools/xafs-thickness',ai:'/xanes'})
 const strain=classify('# 磁歪定数の計算').links
 assert.equal(strain.tools,'/tools/magnetostriction')
 assert.equal(strain.ai,'/magnetostriction')
})
