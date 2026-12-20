import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import {Parser} from 'htmlparser2'
import {configureArticles,hasEnglish,makeEnglish,localizeLink,japanese,normalize} from './words.mjs'
const read=file=>fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')
const write=(file,text)=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,text)}
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const json=x=>JSON.stringify(x).replaceAll('<','\\u003c')
const hash=x=>createHash('sha256').update(x).digest('hex').slice(0,12)
const attributes=['alt','aria-label','title','placeholder','content']
function walk(html,visit,open=()=>{}){
 let skip=0,sample=false,stack=[]
 const parser=new Parser({
  onopentag(tag,a){
    stack.push([skip,sample])
    if(tag==='pre'||tag==='code')sample=true
    if(['script','style','math','mjx-container','textarea','kbd'].includes(tag)||a.translate==='no')skip++
    if(!skip||a.hreflang||tag==='textarea') open(tag,a,parser.startIndex,parser.endIndex)
  },
  ontext(t){
    if(!skip&&(japanese.test(t)||t.trim()==='Favorite'))visit(t,parser.startIndex,parser.endIndex,sample)
  },
  onclosetag(){[skip,sample]=stack.pop()||[0,false]}
 },{decodeEntities:false})
 parser.end(html)
}

// Extract text for controls which appear only after selecting a tab or dataset.
function controls(root) {
 const keys=new Set()
 for(const file of fs.readdirSync(root,{recursive:true})){
   if(!/\.(?:vue|mjs|ts)$/.test(file)||/^english[\\/]/.test(file))continue
   const code=read(path.join(root,file))
   if(file.endsWith('.vue')){
    const body=code.split(/<template(?:\s[^>]*)?>/)[1]?.split(/<style/)[0]||''
    for(const s of body.split(/<[^>]*>|\{\{.*?\}\}/)){
      const k=normalize(s)
      if(japanese.test(k)&&k.length<=360&&!/[{}<>]/.test(k))keys.add(k)
    }
   }
   for(const m of code.matchAll(/(['"])([^'"\n<>]{1,180})\1|>([^><{}=\n]{1,160})</g)){
     const key=normalize(m[2]||m[3])
     if(japanese.test(key)&&!/[;{}]|^\/\//.test(key))keys.add(key)
   }
 }
 return keys
}
function englishHTML(html,translate,originals,url,canonical,glossary) {
 const patches=[]
 const add=(start,end,s)=>patches.push([start,end,s])
 walk(html,(text,start,end,sample)=>{
   // Translate only reviewed literal examples. Never run code through a translator.
   if(sample&&!Object.hasOwn(glossary,normalize(text)))return
   const v=translate(text)
   if(v!==text){
     add(start,end,esc(v))
     if(text.trim()&&html[start-1]==='>')originals[v]=text.replace(/&amp;/g,'&').replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>')
   }
 },(tag,a,start,end)=>{
   let s=html.slice(start,end+1)
   if(tag==='meta'&&a['http-equiv']==='refresh')s=s.replace('https://ai.bussei.jp/layered','https://ai.bussei.jp/en/layered')
   if(tag==='html')s=s.replace(/lang="[^"]*"/,'lang="en"')
   if(a.id==='app')s=s.replace('id="app"','id="app" data-allow-mismatch')
   if(tag==='img'&&/^\/assets\/[^/]+\.svg$/.test(a.src))s=s.replace('src="'+a.src+'"','src="/en'+a.src+'"')
   if(tag==='a'&&a.href&&!a.hreflang&&!('download' in a)){
     const link=localizeLink(a.href)
     if(link===a.href&&/^(?:\/|https:\/\/)/.test(link)&&!hasEnglish(new URL(link,canonical)))s=s.replace('<a ','<a data-japanese="true" ')
     if(link!==a.href)s=s.replace('href="'+a.href+'"','href="'+link+'"')
   }
   if(tag==='a'&&a.hreflang==='en')s=s.replace('href="'+a.href+'"','href="'+url+'"').replace('hreflang="en"','hreflang="ja"').replace('aria-label="English"','aria-label="日本語"')
   if(tag==='meta'&&a.property==='og:url')s=s.replace('content="'+a.content+'"','content="'+canonical+'"')
   if(tag==='link'&&a.rel==='canonical')s=s.replace('href="'+a.href+'"','href="'+canonical+'"')
   for(const k of attributes){
    if(a[k]&&japanese.test(a[k]))s=s.replace(k+'="'+a[k]+'"',k+'="'+esc(translate(a[k]))+'"')
   }
   if(html.slice(start,end+1)!==s)add(start,end,s)
 })
 let cursor=0,parts=[]
 for(const [i,j,v] of patches){parts.push(html.slice(cursor,i),v);cursor=j+1}
 return parts.join('')+html.slice(cursor)
}
// Retain diagram geometry, labels and dark-mode styles in the same coordinate system.
function localizeDiagram(source,translate){
 const width=s=>Array.from(normalize(s)).reduce((n,ch)=>n+(
    japanese.test(ch)||/[。、（）]/.test(ch)?1:/[ilIt1.,: ]/.test(ch)?.30:/[MW]/.test(ch)?.85:.56),0)
 return source.replace(/<(text|tspan|title|desc)(\s[^<>]*?)?>([^<>]+)<\/\1>/g,(whole,tag,attrs='',text)=>{
   if(!japanese.test(text))return whole
   const label=translate(text)
   const size=parseFloat(attrs.match(/font-size(?:="|:\s*)([\d.]+)/)?.[1])
   if(size>0&&!attrs.includes('textLength')&&width(label)>width(text)*1.12){
     const allowance=Math.max(width(text)*1.08,2.6)
     attrs+=' textLength="'+(size*allowance).toFixed(2)+'" lengthAdjust="spacingAndGlyphs"'
   }
   return '<'+tag+attrs+'>'+esc(label)+'</'+tag+'>'
 })
}
export function withEnglish(config){
 const dir=path.resolve('.vitepress/theme/english')
 const origin=config.sitemap.hostname
 const lists=JSON.parse(read(path.join(dir,'articles.mjs')).slice('export default '.length))
 configureArticles(lists,origin)
 const enabled=url=>hasEnglish(new URL(url,origin))
 const figures=new Set()
 config.sitemap.transformItems=items=>items.flatMap(item=>enabled(item.url)?[item,{...item,url:'en/'+item.url.replace(/^\//,'')}]:[item])
 if(/^https:\/\/(review|notes)\./.test(origin)){
   config.vite??={}
   config.vite.build??={}
   config.vite.build.assetsInlineLimit=(f)=>f.endsWith('.svg')?false:undefined
 }
 const prev=config.buildEnd
 const cache=path.join(dir,'translations.mjs')
 const glossary=JSON.parse(read(path.join(dir,'labels.json')))
 const prefix='export default '
 const memory=fs.existsSync(cache)?JSON.parse(read(cache).slice(prefix.length)):{}
 const active=new Set(),missing=new Set(),ui=new Set()
 const dict=Object.assign(Object.create(null),memory,glossary)
 const track=k=>{if(!Object.hasOwn(glossary,k))active.add(k)}

 const sync=process.env.BUSSEI_EN_PY
 const requested=new Set(JSON.parse(process.env.BUSSEI_EN_ONLY||'[]'))
 const matched=new Set()

 const index=[],retry=[],handoff={}

 function collectUI(){
   const add=makeEnglish(dict,k=>{missing.add(k);active.add(k);ui.add(k)},k=>{ui.add(k);track(k)})
   for(const key of controls(path.dirname(dir)))add(key)
   if(fs.existsSync('src/feed-review.json')){
    for(const f of fs.readdirSync('src').filter(k=>/^feed-.*json$/.test(k)))
     for(const r of JSON.parse(read('src/'+f)))add(r.title)
   }
 }
 function render(html,file,ctx){
   const output=ctx.siteConfig.outDir
   const url='/'+ctx.page.replace(/(^|\/)index\.md$/,'$1').replace(/\.md$/,'')
   const en='/en'+url,canonical=origin+en
   const alternates='<link rel="alternate" hreflang="ja" href="'+origin+url+'"><link rel="alternate" hreflang="en" href="'+canonical+'">'
   const matches=html.match(/href="\/assets\/([^"/]+\.md)\.([-\w]+)\.lean\.js"/)
   if(!matches)throw new Error('Missing page module for '+url)
   const [,name,version]=matches
   const pageEntries=Object.create(null)
   let pending=false
   const translate=makeEnglish(dict,k=>{missing.add(k);active.add(k);pending=true},(k,v)=>{
      track(k)
      if(!Object.hasOwn(glossary,k))pageEntries[k]=v
   })
   const originals=Object.create(null)
   let out=englishHTML(html,translate,originals,url,canonical,glossary)
   const title=translate(ctx.pageData.title||ctx.pageData.frontmatter?.title||ctx.page)
   const description=translate(ctx.pageData.description||ctx.pageData.frontmatter?.description||config.description||'')
   if(pending&&sync){
     retry.push({file,page:ctx.page,siteConfig:ctx.siteConfig,pageData:ctx.pageData})
   }else{
     const pageOverrides={description}
     const original='./'+name+'.'+version+'.lean.js'
     // Load the same computations and components. The English route needs its own page metadata.
     const wrapper='export {default} from '+json(original)+';import {__pageData as p} from '+json(original)+';const m='+json(pageOverrides)+';export const __pageData={...p,description:m.description,relativePath:"en/"+p.relativePath,frontmatter:{...p.frontmatter,...m}};\n'
     const v=hash(wrapper)
     write(path.join(output,'assets/en_'+name+'.'+v+'.lean.js'),wrapper)
     if(origin==='https://ai.bussei.jp'&&['/ml','/descriptors'].includes(url)){
       write(path.join(output,'assets/en_'+name+'.'+v+'.js'),wrapper.replaceAll('.lean.js','.js'))
       handoff['en_'+name.toLowerCase()]=v
       for(const k of Object.keys(pageEntries))ui.add(k)
     }
     const headings=[...out.matchAll(/<h[123][^>]*>(.*?)<\/h[123]>/gs)].map(m=>m[1].replace(/<[^>]*>/g,'').replace(/&ZeroWidthSpace;|​/g,'')).join(' ')
     index.push([en,title,[description,headings].join(' ').slice(0,1600)])
     const init='window.__VP_HASH_MAP__['+json('en_'+name.toLowerCase())+']='+json(v)+';window.__VP_SITE_DATA__.lang="en";window.__VP_SITE_DATA__.router={...window.__VP_SITE_DATA__.router,prefetchLinks:false};window.__BUSSEI_EN__={entries:'+json(pageEntries)+',originals:'+json(originals)+',search:"/en/search.json"};'
     out=out.replace('</head>',alternates+(pending?'<meta name="robots" content="noindex">':'')+'</head>')
       .replace('</body>','<script>'+init+'</script><script src="/en/english.js"></script></body>')
       .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g,'')
       .replace(/(<span class="bussei-language"[\s\S]*?<a [^>]*>)[\s\S]*?<\/a>/,'$1<span>JP</span><span aria-hidden="true"> | </span><span class="active">EN</span></a>')
     write(path.join(output,'en',path.relative(output,file)),out)
   }
   return html.replace('</head>',alternates+'</head>')
 }
 config.transformHtml=(html,file,ctx)=>{
   if(requested.size){
     const route='/'+ctx.page.replace(/\.md$/,'')
     if(requested.has(route))matched.add(route)
     else if(/^\/(?:focus|topic|calc|sys|data|elem|lab|exp|other)\//.test(route))return html
   }
   if(ctx.page==='404.md'||ctx.pageData.isNotFound||!enabled('/'+ctx.page.replace(/\.md$/,'')))return html
   for(const m of html.matchAll(/src="\/assets\/([^"/]+\.svg)"/g))figures.add(m[1])
   return render(html,file,ctx)
 }
 config.buildEnd=async site=>{
   await prev?.(site)
   if(requested.size!==matched.size)throw Error('Unknown article: '+[...requested].filter(x=>!matched.has(x)).join(', '))
   if(!requested.size)collectUI()
   const diagrams=[]
   const translateSVG=makeEnglish(dict,k=>{missing.add(k);active.add(k)},track)
   const assetDir=path.join(site.outDir,'assets')
   for(const name of figures){
     const svg=read(path.join(assetDir,name))
     localizeDiagram(svg,translateSVG)
     diagrams.push([name,svg])
   }
   if(sync){
    if(missing.size){
      const input=path.resolve('.vitepress/cache/to-translate.json')
      write(input,json([...missing]))
      const result=spawnSync(sync,[process.env.BUSSEI_EN_ENGINE,input],{stdio:'inherit'})
      if(result.status!==0)throw result.error||Error('English translation failed')
      const added=JSON.parse(read(input))
      for(const k of missing){
        if(typeof added[k]!=='string'||!added[k].trim())throw Error('Empty translation for '+k.slice(0,80))
        dict[k]=added[k]
      }
      missing.clear()
      for(const ctx of retry.splice(0)){
       const html=read(ctx.file).replace(/<link rel="alternate" hreflang="(?:ja|en)" [^>]+>/g,'')
       render(html,ctx.file,ctx)
      }
    }
    if(missing.size||retry.length)throw Error('Incomplete English output')
    const entries=Object.fromEntries([...active].sort().map(k=>[k,dict[k]]))
    const next=prefix+JSON.stringify(requested.size?{...memory,...entries}:entries,null,1)+'\n'
    if(!fs.existsSync(cache)||read(cache)!==next){write(cache+'.tmp',next);fs.renameSync(cache+'.tmp',cache)}
   }else if(missing.size)console.warn('English updates pending: '+missing.size+' segments. Run ./en.')
   const dest=site.outDir
   for(const [name,svg] of diagrams)write(path.join(dest,'en/assets',name),localizeDiagram(svg,translateSVG))
   const globalEntries={...glossary}
   for(const k of ui)if(dict[k])globalEntries[k]=dict[k]
   const runtime=read(path.join(dir,'words.mjs')).split('// exports')[0]+'\nconfigureArticles('+json(lists)+','+json(origin)+');\n'+read(path.join(dir,'browser.js'))
   write(path.join(dest,'en/english.js'),'(()=>{Object.assign(window.__VP_HASH_MAP__,'+json(handoff)+');Object.assign(window.__BUSSEI_EN__.entries,'+json(globalEntries)+');\n'+runtime+'\nactivate()})()')
   write(path.join(dest,'en/search.json'),json(index.sort((a,b)=>a[0].localeCompare(b[0]))))
   if(process.env.BUSSEI_EN_CHECK&&missing.size)throw Error('English is out of date. Run ./en')
   console.log('English pages: '+index.length)
 }
 return config
}
