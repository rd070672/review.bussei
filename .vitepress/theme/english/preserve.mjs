// A Japanese-only release keeps the English sources at the last published revision.
// Check out that exact commit on the disposable Pages runner. No history rewrites.
import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import edition from '../english-revision.mjs'

export function mergeEnglish(dest,old,selected=[]){
 const load=root=>JSON.parse(fs.readFileSync(path.join(root,'en/search.json'),'utf8'))
 const previous=load(old)
 const current=load(dest)
 if(!previous.length)throw Error('The previous English edition has no pages.')
 const parts=new Set(selected.map(route=>'/en'+route))
 // Keep the current English shell and index when updating individual articles.
 const isArticle=url=>/^\/en\/(?:topic|focus|calc|sys|exp|data|lab|elem|other)\//.test(url)
 const pages=parts.size?current.map(row=>{
   const [url]=row
   if(!isArticle(url)||parts.has(url))return row
   const oldRow=previous.find(([u])=>u===url)
   if(!oldRow)throw Error('Missing previous article '+url)
   return oldRow
 }):previous
 const copy=(rel,overwrite=true)=>{
   const file=path.resolve(old,rel)
   if(!file.startsWith(path.resolve(old)+path.sep))throw Error('Bad page path')
   fs.cpSync(file,path.join(dest,rel),{recursive:true,force:overwrite})
 }
 if(!parts.size){
   // A Japanese-only release must not introduce new routes under /en/.
   fs.renameSync(path.join(dest,'en'),path.join(path.dirname(dest),'english-current-'+Date.now()))
   copy('en')
 }
 else{
   if(fs.existsSync(path.join(old,'en/social')))copy('en/social',false)
   if(fs.existsSync(path.join(old,'en/assets')))copy('en/assets',false)
   for(const [url] of pages)if(isArticle(url)&&!parts.has(url))copy(url.slice(1)+'.html')
 }
 // The pinned pages refer to the old content-addressed chunks and figures.
 copy('assets',false)
 // A pinned edition may predate the site-wide English indexing policy.
 for(const file of fs.readdirSync(path.join(dest,'en'),{recursive:true})){
   if(!file.endsWith('.html'))continue
   const target=path.join(dest,'en',file)
   const html=fs.readFileSync(target,'utf8')
   const safe=html.replace(/<link rel="alternate" hreflang="(?:ja|en)" [^>]+>/g,'')
     .replace(/<meta name="robots" [^>]*>/g,'')
     .replace('</head>','<meta name="robots" content="noindex,follow"></head>')
   if(safe!==html)fs.writeFileSync(target,safe)
 }
 fs.writeFileSync(path.join(dest,'en/search.json'),JSON.stringify(pages))
}
if(edition.revision && process.env.GITHUB_ACTIONS==='true'){
 const rev=edition.revision
 const depth=Number(process.env.BUSSEI_PIN_BUILD||0)
 if(depth>3)throw Error('Please run ./en before publishing again.')
 if(!/^[a-f0-9]{40}$/.test(rev))throw Error('Invalid English base revision')
 const run=(cmd,args,cwd=process.cwd())=>execFileSync(cmd,args,{cwd,stdio:'inherit',env:{...process.env,BUSSEI_PIN_BUILD:String(depth+1),MATH_CACHE:'disk'}})
 run('git',['merge-base','--is-ancestor',rev,'HEAD'])
 const temp=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP,'bussei-en-'))
 const prefix=execFileSync('git',['rev-parse','--show-prefix'],{encoding:'utf8'}).trim()
 const tree=path.join(temp,'source')
 run('git',['worktree','add','--detach',tree,rev])
 const cwd=path.join(tree,prefix)
 if(fs.existsSync(path.join(cwd,'.github/restore-figures.mjs')))run(process.execPath,['.github/restore-figures.mjs'],cwd)
 if(fs.readFileSync(path.join(cwd,'package-lock.json')).equals(fs.readFileSync('package-lock.json'))){
   fs.symlinkSync(path.resolve('node_modules'),path.join(cwd,'node_modules'),process.platform==='win32'?'junction':'dir')
 }else run('npm',['ci','--no-audit','--no-fund'],cwd)
 if(fs.existsSync('.cache/mathjax.json')){
   fs.mkdirSync(path.join(cwd,'.cache'),{recursive:true})
   fs.copyFileSync('.cache/mathjax.json',path.join(cwd,'.cache/mathjax.json'))
 }
 run('npm',['run','docs:build'],cwd)
 mergeEnglish(path.resolve('.vitepress/dist'),path.join(cwd,'.vitepress/dist'),edition.selected)
}
