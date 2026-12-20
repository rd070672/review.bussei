function activate(){
 const {entries,search}=window.__BUSSEI_EN__
 const translate=makeEnglish(entries)
 // Dynamic chart labels contain live values, units and chemical formulas.
 // Translate their text only. Never round or rewrite their numeric fields.
 function english(s){
   const text=translate(s.replace(/。 +(?=\S)/g,'。'))
   if(!japanese.test(text))return text
   return text.replace(/[ぁ-ヶ一-龯ー々]+/gu,term=>{
     const result=entries[term]
     return result?' '+result+' ':term
   }).replaceAll('（',' (').replaceAll('）',')').replaceAll('、',', ').replaceAll('。','. ')
     .replaceAll('・',' · ').replaceAll('／','/').replaceAll('〜','–')
     .replace(/[ \t]+/g,' ').replace(/ +([.,%)])/g,'$1').replace(/\( +/g,'(').trim()
 }
 window.busseiEnglish=english
 document.documentElement.lang='en'
 const exclude='style,script,math,mjx-container,kbd,[translate="no"],[contenteditable]'
 function change(el){
   if(!el||el.matches(exclude))return
   if(el.matches('a[href]')){
     const href=el.getAttribute('href')
     if(!el.closest('.bussei-language')&&!el.hasAttribute('download')){
       const url=localizeLink(href)
       if(url===href&&/^(?:\/|https:\/\/)/.test(href)&&!hasEnglish(new URL(href,currentOrigin)))el.dataset.japanese='true'
       if(url!==href)el.setAttribute('href',url)
     }
     if(el.origin===location.origin&&el.pathname!==location.pathname&&!el.hasAttribute('target'))el.setAttribute('target','_self')
   }
   for(const attr of ['title','aria-label','placeholder','alt']){
     const old=el.getAttribute(attr)
     if(old&&japanese.test(old)){
       const val=english(old)
       if(val!==old)el.setAttribute(attr,val)
     }
   }
 }
 function localText(node){
   if(node.parentElement?.closest('textarea'))return node.data
   if(node.parentElement?.closest('pre,code')){
     const key=normalize(node.data)
     return entries[key]?node.data.replace(node.data.trim(),entries[key]):node.data
   }
   return english(node.data)
 }
 function paint(node){
   if(!node.isConnected)return
   if(node.nodeType===3){
     const text=node.data
     if(!japanese.test(text)&&!['Favorite','DOI：'].includes(text.trim()))return
     if(node.parentElement?.closest(exclude))return
     const value=localText(node)
     if(value!==text)node.data=value
   }else if(node.nodeType===1&&!node.closest(exclude)){
     change(node)
     const iter=document.createTreeWalker(node,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{acceptNode:el=>el.nodeType===1&&el.matches(exclude)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT})
     while(iter.nextNode()){
       const el=iter.currentNode
       if(el.nodeType===1)change(el)
       else if(japanese.test(el.data)||['Favorite','DOI：'].includes(el.data.trim())){
         const value=localText(el)
         if(value!==el.data)el.data=value
       }
     }
   }
 }
 const observer=new MutationObserver(records=>{
   for(const r of records){
     if(r.type==='attributes')change(r.target)
     else if(r.type==='characterData')paint(r.target)
     else for(const n of r.addedNodes)paint(n)
   }
   const locale=document.querySelector('.bussei-language a')
   if(locale&&locale.pathname.startsWith('/en/'))locale.href=location.pathname.slice(3)+location.search+location.hash
   if(japanese.test(document.title))document.title=english(document.title)
 })
 observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['href','alt','title','aria-label','placeholder']})
 const app=document.getElementById('app')
 // Hydrate the original shared Vue tree synchronously, then localize live labels.
 const edited=new Map()
 window.__BUSSEI_EN__.prepare=()=>{
   // Only static prose blocks are eligible. Preserve their translated nodes
   // while Vue attaches the original component, then put them back together.
   for(const el of app.querySelectorAll('[data-en-block]')){
     const source=window.__BUSSEI_EN__.blocks?.[el.dataset.enBlock]
     if(!source)continue
     const template=document.createElement('template')
     template.innerHTML=source
     const equations=el.querySelectorAll('mjx-container')
     template.content.querySelectorAll('[data-equation]').forEach((slot,i)=>slot.replaceWith(equations[i].cloneNode(true)))
     edited.set(el,[...el.childNodes])
     el.replaceChildren(template.content)
   }
   delete window.__BUSSEI_EN__.blocks
   const source=window.__BUSSEI_EN__.originals
   const nodes=document.createTreeWalker(app,NodeFilter.SHOW_TEXT)
   while(nodes.nextNode()){
     const text=nodes.currentNode
     if(text.parentElement.closest('code,pre')&&!Object.hasOwn(source,text.data))continue
     if(Object.hasOwn(source,text.data)&&!text.parentElement.closest(exclude))text.data=source[text.data]
   }
   delete window.__BUSSEI_EN__.originals
 }
 window.__BUSSEI_EN__.finish=()=>{
   for(const [el,nodes] of edited){
     el.replaceChildren(...nodes)
     el.removeAttribute('data-en-block')
   }
   edited.clear()
   paint(app)
   for(const link of app.querySelectorAll('main p a,main li a')){
     const before=link.previousSibling,after=link.nextSibling
     if(before?.nodeType===3&&/[a-zA-Z.,]$/.test(before.data)&&/^[a-zA-Z]/.test(link.textContent))before.data+=' '
     if(after?.nodeType===3&&/^[a-zA-Z]/.test(after.data)&&/[a-zA-Z]$/.test(link.textContent))after.data=' '+after.data
   }
   const title=app.querySelector('main h1')?.textContent.replace(/\u200b/g,'').trim()
   if(title)for(const link of app.querySelectorAll('.article-share-x,.article-meta .share-x')){
     const intent=new URL(link.href)
     intent.searchParams.set('text',title)
     intent.searchParams.set('url',currentOrigin+location.pathname)
     link.href=intent.href
   }
   const trail=app.querySelector('.bussei-trail')
   if(title&&trail?.lastChild?.nodeType===3)trail.lastChild.data=' / '+title
   for(const el of app.querySelectorAll('.article-written time[datetime]')){
     el.textContent=el.dateTime
   }
   // Open the vector original for close inspection on small screens.
   for(const img of app.querySelectorAll('.vp-doc img[src^="/en/assets/"][src$=".svg"]')){
     if(img.closest('a,button'))continue
     const link=document.createElement('a')
     link.className='en-figure'
     link.href=img.src
     link.target='_blank'
     link.rel='noopener'
     link.setAttribute('aria-label','Open full-size figure in a new tab: '+img.alt)
     img.replaceWith(link)
     link.append(img)
   }
 }

 function head(){
   document.documentElement.lang='en'
   if(japanese.test(document.title))document.title=english(document.title)
   for(const el of document.querySelectorAll('meta[name="description"],meta[property="og:description"],meta[property="og:title"]')){
     const s=english(el.content)
     if(el.content!==s)el.content=s
   }
 }
 new MutationObserver(head).observe(document.head,{childList:true,subtree:true,attributes:true,attributeFilter:['content']})
 head()
 let dialog,index
 async function openSearch(){
   if(!dialog){
     dialog=document.createElement('dialog')
     dialog.className='en-search'
     dialog.innerHTML='<form method="dialog"><input type="search" autocomplete="off" placeholder="Search in English" aria-label="Search in English"><button aria-label="Close">×</button></form><div role="list"></div>'
     document.body.append(dialog)
     dialog.querySelector('form').onsubmit=e=>{if(!e.submitter){e.preventDefault();dialog.querySelector('a')?.click()}}
     dialog.querySelector('input').oninput=show
   }
   dialog.showModal()
   dialog.querySelector('input').focus()
   if(!index)try{index=await fetch(search).then(r=>r.json())}catch{dialog.lastChild.textContent='Search is temporarily unavailable.';return}
   show()
 }
 function show(){
   const q=dialog.querySelector('input').value.trim().toLowerCase().split(/\s+/)
   const area=dialog.lastChild
   area.replaceChildren()
   for(const [href,title,detail] of (index||[]).filter(row=>q.every(w=>row.join(' ').toLowerCase().includes(w))).sort((a,b)=>Number(b[1].toLowerCase().includes(q[0]))-Number(a[1].toLowerCase().includes(q[0]))).slice(0,40)){
     const a=document.createElement('a')
     a.target='_self';a.href=href;a.textContent=title;a.setAttribute('role','listitem')
     area.append(a)
   }
   if(!area.children.length)area.textContent='No matching pages'
 }
 document.addEventListener('click',e=>{
   if(e.target.closest?.('.VPNavBarSearch, .DocSearch-Button, .VPLocalSearchBox, .VPNavScreenSearch')){
    e.preventDefault();e.stopImmediatePropagation();openSearch()
   }
 },true)
 window.addEventListener('keydown',e=>{
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
    e.preventDefault();e.stopImmediatePropagation()
    if(!dialog?.open)openSearch()
   }
 },true)
}
