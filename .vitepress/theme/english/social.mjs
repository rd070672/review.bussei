import {createCanvas,GlobalFonts} from '@napi-rs/canvas'
import {createHash} from 'node:crypto'
import {mkdirSync,writeFileSync} from 'node:fs'
import path from 'node:path'
import {normalize} from './words.mjs'

const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const plain=s=>normalize(s.replace(/<mjx-container\b.*?<\/mjx-container>/gs,' ').replace(/<[^>]*>|\u200b|&ZeroWidthSpace;/g,'').replace(/&nbsp;/g,' '))
const font=['Noto Sans CJK JP','Yu Gothic','Hiragino Sans','Meiryo','Noto Sans JP'].find(f=>GlobalFonts.has(f))
const sites={'bussei.jp':'Bussei.jp',review:'Bussei Review',notes:'Bussei Notes',tools:'Bussei Tools',ai:'Bussei Data & AI'}
const canvas=createCanvas(1200,630)
const ctx=canvas.getContext('2d')
function wrap(title,size){
 ctx.font='bold '+size+'px "'+font+'", sans-serif'
 const lines=[]
 let line=''
 for(const word of title.match(/[A-Za-z0-9]+(?:[-.][A-Za-z0-9]+)*|./gu)||[]){
   if(line && ctx.measureText(line+word).width>1010 && !/^[、。）」？,.)?!]/.test(word)){
     lines.push(line.trim())
     line=''
   }
   line+=word
 }
 return [...lines,line.trim()].filter(Boolean)
}
export function card(title,site,host){
 if(!font)throw Error('Install a Japanese font for social cards (fonts-noto-cjk).')
 const accent=({notes:'#75d6bd',review:'#82b4ff',tools:'#c2a4ff',ai:'#ffae72'})[host]||'#89c6ef'
 ctx.fillStyle='#102338'
 ctx.fillRect(0,0,1200,630)
 ctx.fillStyle=accent
 ctx.fillRect(72,70,10,40)
 ctx.font='bold 34px "'+font+'", sans-serif'
 ctx.fillText(site,105,102)
 // A small lattice motif stays clear of the title.
 for(let i=0;i<8;i++)for(let j=0;j<3;j++){
   ctx.beginPath()
   ctx.arc(931+i*24+j*9,64+j*18,3+(i+j)%3,0,2*Math.PI)
   ctx.fill()
 }
 let size=68,lines=wrap(title,size)
 while(size>30 && lines.length*size*1.33>355)lines=wrap(title,size-=2)
 ctx.fillStyle='#ffffff'
 const y=326+size*.34-(lines.length-1)*size*.665
 lines.forEach((line,i)=>ctx.fillText(line,72,y+i*size*1.33,1056))
 ctx.fillStyle='#38506a'
 ctx.fillRect(72,514,1056,2)
 ctx.fillStyle='#b5cbdf'
 ctx.font='28px "'+font+'", sans-serif'
 ctx.fillText(host==='bussei.jp'?host:host+'.bussei.jp',72,571)
 return canvas.toBuffer('image/jpeg',85)
}

export function excerpt(body,title,en){
 const min=en?46:22,max=en?195:132
 for(const [,raw] of body.replace(/<aside\b[^>]*>.*?<\/aside>/gs,'').matchAll(/<p(?: [^>]*)?>(.*?)<\/p>/gs)){
   if(/<img|<mjx-container|class="(?:badge|tag)/.test(raw))continue
   const text=plain(raw)
   if(text.length<min||/^(?:著者|タグ|ラベル|注目論文|ライセンス|図\d|DOI|Authors|Keywords|Featured paper|License|Figure \d|https?:)/i.test(text))continue
   if(text.length<=max)return text
   const sentences=text.slice(0,max).match(en?/^.*[.?!](?=\s)/:/^.*[。！？]/)?.[0]
   if(sentences?.length>=min)return sentences
   return (en?text.slice(0,max).replace(/\s\S*$/,''):text.slice(0,max))+'…'
 }
 return en?'Read “'+title+'” on Bussei.jp.':'「'+title+'」の背景と要点を紹介します。'
}
// These older Notes share an introductory paragraph with other articles.
const summaries={
  "/calc/curie-weiss-law": "キュリー・ワイス則を平均場理論から導き、逆磁化率の温度依存性からワイス温度と有効磁気モーメントを読み取る方法を解説します。",
  "/calc/kitaev-honeycomb-model": "蜂の巣格子の結合方向によって相互作用するスピン成分が変わるキタエフ模型を取り上げ、量子スピン液体の特徴を解説します。",
  "/calc/spin": "スピンの状態を量子力学でどう表すか、スピン演算子と量子状態の回転を使って解説します。",
  "/calc/perturbation-damping": "磁気ダンピングを二次摂動理論から導く過程を、スピン軌道相互作用と磁化の緩和に着目してたどります。",
  "/exp/sampling-digital": "連続信号をデジタル化する際の標本化周波数の選び方と、折り返しによって測定スペクトルに生じる影響を解説します。",
  "/exp/transmission": "入力と出力の関係を伝達関数で表し、測定した応答から系の特性を推定するシステム同定の考え方を解説します。",
  "/data/temporal": "時間とともに変わる観測値から、周期性や変動の特徴を読み取る時系列解析の基礎を解説します。"
}
// VitePress restores the generic site description during hydration.
// Keep the server-rendered excerpt on a direct visit to this article.
function restoreExcerpt(){
 const description=document.querySelector('meta[name="description"]')
 const share=document.querySelector('meta[property="og:description"]')
 const path=location.pathname
 if(!description||!share)return
 const observer=new MutationObserver(()=>{
   observer.disconnect()
   if(location.pathname===path)description.content=share.content
 })
 observer.observe(description,{attributes:true,attributeFilter:['content']})
}
export function social(html,origin,route,outDir,en=false){
 const url=origin+(en?'/en':'')+route
 const domain=new URL(origin).hostname
 const host=domain==='bussei.jp'?domain:domain.split('.')[0]
 const site=sites[host]
 const article=!route.includes('/figures/')&&['notes','review'].includes(host)&&/^\/(?:focus|topic|calc|sys|data|elem|lab|exp|other)\//.test(route)
 const head=html.slice(0,html.indexOf('</head>'))
 const body=html.split('<main')[1]?.split('</main>')[0]||''
 const heading=body.match(/<h1\b[^>]*>(.*?)<\/h1>/s)
 const title=plain(article&&heading?heading[1]:head.match(/<title>(.*?)<\/title>/s)?.[1]||site).replace(/ \| (?:(?:Notes|Review|Tools|Data & AI) \| )?Bussei\.jp$/,'')
 const description=!en&&host==='notes'&&summaries[route]?summaries[route]:route==='/exp/ion-milling-bl25su'?(en?'Notes on sample transfer, argon ion milling and surface cleaning at SPring-8 BL25SU.':'SPring-8 BL25SU で表面酸化膜やキャップ層を取り除くための試料搬送、アルゴンイオンミリング、照射条件の記録です。'):article?excerpt(body.split('</h1>').at(-1),title,en):plain(head.match(/<meta name="description" content="([^"]*)"/)?.[1]||title)
 const imageTitle=route==='/'&&title===site?description:title
 const key=createHash('sha256').update(JSON.stringify([3,url,imageTitle])).digest('hex').slice(0,16)
 const file=(en?'en/':'')+'social/'+key+'.jpg'
 const image=origin+'/'+file
 mkdirSync(path.dirname(path.join(outDir,file)),{recursive:true})
 writeFileSync(path.join(outDir,file),card(imageTitle,site,host))
 const meta={'description':description,'og:title':title,'og:description':description,'og:locale':en?'en_US':'ja_JP','og:type':article?'article':'website','og:image':image,'og:image:alt':imageTitle,'og:image:width':'1200','og:image:height':'630','og:image:type':'image/jpeg','twitter:card':'summary_large_image','twitter:title':title,'twitter:description':description,'twitter:image':image,'twitter:image:alt':imageTitle}
 const data={'@context':'https://schema.org','@type':article?'Article':route==='/'?'WebSite':'WebPage',url,name:title,description,image,inLanguage:en?'en':'ja'}
 if(article){
   const date=body.match(/<time datetime="(\d{4}-\d\d-\d\d)"/)?.[1]
   Object.assign(data,{headline:title,author:{'@type':'Person',name:'@antimeron',url:'https://x.com/antimeron'}})
   if(host==='review'&&/class="article-written">(?:記事公開日|Published)/.test(body))data.datePublished=date
   if(host==='notes')data.dateModified=body.match(/(?:記事更新日|Last updated|Updated)\s*<time datetime="(\d{4}-\d\d-\d\d)"/)?.[1]
 }
 const tags=Object.entries(meta).map(([key,value])=>'<meta '+(key.startsWith('og:')?'property':'name')+'="'+key+'" content="'+esc(value)+'">')
 tags.push('<script type="application/ld+json">'+JSON.stringify(data).replaceAll('<','\\u003c')+'</script>')
 if(article)tags.push('<script data-description>('+restoreExcerpt.toString()+')()</script>')
 return head.replace(/<script data-description>.*?<\/script>/gs,'').replace(/<meta (?:property|name)="([^"]+)"[^>]*>/g,(tag,key)=>Object.hasOwn(meta,key)?'':tag)
   +tags.join('\n')+html.slice(head.length)
}
