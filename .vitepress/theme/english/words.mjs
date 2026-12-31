// Used both by the static build and by interactive labels on the English pages.
const japanese=/[\u3041-\u30fa\u3400-\u9fff]/
function normalize(s){return s.trim().replace(/\s+/g,' ').replace(/&amp;/g,'&').replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>')}
function pieces(s){
 return normalize(s).split(/(?<=[。！？])\s*/u).flatMap(x=>x.length>360?x.split(/(?<=、)/):[x])
}
function makeEnglish(dict,missing=()=>{},found=()=>{}){
 function phrase(key){
   if(key.match(/^arXiv 投稿日：/))return key.replace('arXiv 投稿日：','Submitted to arXiv · ')
   if(key.match(/^記事公開日 \d{4}-/))return key.replace('記事公開日','Published')
   if(key==='DOI：')return 'DOI · '
   if(!japanese.test(key))return key==='Favorite'?'Favorites':key
   if(key.startsWith('/ '))return '/ '+translate(key.slice(2))
   let m
   if(m=key.match(/^原図 Fig\. (S?\d+)$/))return 'Original Fig. '+m[1]
   if(m=key.match(/^記事更新日? (\d{4}-\d\d-\d\d)$/))return 'Updated '+m[1]
   if(m=key.match(/^(\d+) 記事$/))return m[1]+' articles'
   if(m=key.match(/^(\d{4})年(\d+)月$/))return ['January','February','March','April','May','June','July','August','September','October','November','December'][+m[2]-1]+' '+m[1]
   if(m=key.match(/^(.+?) · 配位数 (\d+)$/))return m[1]+' · Coordination number '+m[2]
   if(m=key.match(/^分野別記事 ([\d,]+)件 ・ 新しい順$/))return m[1]+' articles · Newest first'
   if(Object.hasOwn(dict,key)){found(key,dict[key]);return dict[key]}
   if(m=key.match(/^測定順のまま ([\d,]+) 点を結んでいます。$/))return 'The curve connects '+m[1]+' points in measurement order.'
   if(m=key.match(/^CSV の列名は T_K, x_(\w+), dG_eV_atom, phase。$/))return 'CSV columns: T_K, x_'+m[1]+', dG_eV_atom, phase.'
   if(m=key.match(/^matminer ([\d.]+) の組成特徴量を使用しました。$/))return 'Composition features use matminer '+m[1]+'.'
   if(m=key.match(/^投稿日[：:]\s*(\d{4}-\d{2}-\d{2})$/))return 'Submitted '+m[1]
   if(m=key.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日\s+(\d{1,2}:\d{2})\s*集計（日本時間）$/))return 'Updated '+translate(m[1]+'年'+m[2]+'月'+m[3]+'日')+' at '+m[4]+' JST'
   if(m=key.match(/^いいね\s*([\d,]+)\s*件$/))return m[1]+(m[1]==='1'?' like':' likes')
   if(m=key.match(/^(\d+)位$/))return '#'+m[1]
   if(m=key.match(/^(\d{4})年$/))return m[1]
   if(m=key.match(/^(?:表示中の)?([\d,]+)件をCSVで保存$/))return 'Export '+m[1]+' rows as CSV'
   if(m=key.match(/^さらに\s*([\d,]+)\s*件を表示$/))return 'Show '+m[1]+' more'
   if(m=key.match(/^(.+) ごと$/))return 'By '+translate(m[1])
   if(m=key.match(/^(.+) のモル分率（%）$/))return 'Mole fraction of '+m[1]+' (%)'
   if(m=key.match(/^(.+?) ペア ([\d,]+) 本（理想ランダム ([\d.]+) 本）$/))return m[1]+' pairs: '+m[2]+' (random: '+m[3]+')'
   if(m=key.match(/^(\S+) の第(\d+)近接に (\S+) がある確率 (.+)$/))return 'P('+m[3]+' | '+m[1]+', shell '+m[2]+') = '+m[4]
   if(m=key.match(/^シード値を指定（現在 (.+)）$/))return 'Set seed (current: '+m[1]+')'
   if(m=key.match(/^(.+) の大きい順$/))return translate(m[1])+' (descending)'
   if(m=key.match(/^(.+) の散布図。?$/))return 'Scatter plot: '+translate(m[1])
   if(m=key.match(/^(.+) と (.+)$/))return translate(m[1])+' and '+translate(m[2])
   if(m=key.match(/^(.+?) ・ ([A-Za-z][\w.%-]+)$/))return translate(m[1])+' · '+m[2]
   if(m=key.match(/^説明変数と (.+) の相関を確認$/))return 'Feature correlations with '+m[1]
   if(m=key.match(/^説明変数を選ぶ ([\d,]+) 列$/))return 'Select features ('+m[1]+') '
   if(m=key.match(/^全 ([\d,]+) 行 有効 ([\d,]+) 行 除外 ([\d,]+) 行$/))return m[1]+' rows · '+m[2]+' valid · '+m[3]+' excluded'
   if(m=key.match(/^主成分得点 ([\d,]+) 件$/))return 'PCA scores ('+m[1]+')'
   if(m=key.match(/^第(\d+)主成分までの累積寄与率は ([\d.]+)% です。$/))return 'The first '+m[1]+' components explain '+m[2]+'% of the variance.'
   if(m=key.match(/^出典 (.+)$/))return 'Source: '+translate(m[1])
   if(m=key.match(/^(.+) ほか$/))return m[1].replaceAll('、',', ')+', …'
   if(m=key.match(/^座標（(.+)）$/))return 'Coordinates ('+m[1]+')'
   if(m=key.match(/^(.+?) 座標（(.+)）$/))return m[1]+' · Coordinates ('+m[2]+')'
   if((m=key.match(/^(.+?) \((eV|GPa|K|Pa|T|A\/m)\)$/))&&japanese.test(m[1]))return translate(m[1])+' ('+m[2]+')'
   if(m=key.match(/^([A-Za-z0-9-]+) (\d+)件$/))return m[1]+' ('+m[2]+')'
   if(m=key.match(/^計算中(.*)$/))return 'Calculating'+m[1]
   if(m=key.match(/^選んだ元素で次元削減（(\d+)件）$/))return 'Analyze selected spectra ('+m[1]+')'
   if(m=key.match(/^下の解析対象は現在 ([\d,]+) 件です。$/))return m[1]+' spectra selected.'
   if(m=key.match(/^Permalink to "(.+)"$/))return 'Permalink to "'+translate(m[1])+'"'
   if(m=key.match(/^(\d{4})年(\d+)月(\d+)日(更新)?$/))return (m[4]?'Updated ':'')+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+m[2]-1]+' '+Number(m[3])+', '+m[1]
   if(m=key.match(/^([\d,]+(?:\s*\/\s*[\d,]+)?)\s*件$/))return m[1]+(m[1]==='1'?' result':' results')
   if(m=key.match(/^(.+?)\s*([→↗])$/))return translate(m[1])+' '+m[2]
   if(m=key.match(/^(.+?)\s+\|\s+([^ぁ-ヶ一-龯]*Bussei[^ぁ-ヶ一-龯]*)$/))return translate(m[1])+' | '+m[2]
   if(m=key.match(/^(.+?)（(Materials Project [\d.]+)）$/))return translate(m[1])+' ('+m[2]+')'
   if(m=key.match(/^(.+?)から ([,\d]+) 行を引き継ぎました。$/))return 'Imported '+m[2]+' rows from '+translate(m[1])+'.'
   if(m=key.match(/^(.+?) ・ 選択した ([,\d]+) 行$/))return translate(m[1])+' · '+m[2]+' selected rows'
   if(m=key.match(/^(.+?) — (.+)$/))return translate(m[1])+' — '+translate(m[2])
   missing(key)
   return key
 }
 function translate(s){
   if(!japanese.test(s)&&!['Favorite','DOI：'].includes(s.trim()))return s
   let key=normalize(s)
   let value=Object.hasOwn(dict,key)||key.startsWith('/ ')?phrase(key):pieces(key).map(phrase).join(' ')
   value=value.replace(/\s+([.,;])/g,'$1')
   return s.match(/^\s*/)[0]+value+s.match(/\s*$/)[0]
 }
 return translate
}
let articleLists={}
let currentOrigin=''
function configureArticles(lists,host){articleLists=lists;currentOrigin=host}
function hasEnglish(url){
 const list=articleLists[url.origin]
 return !list||!/^\/(?:focus|topic|calc|sys|data|elem|lab|exp|other)\//.test(url.pathname)||list.includes(url.pathname.replace(/\/$/,''))
}
function localizeLink(href){
 if(!href||!/^\/(?!\/)|^https:\/\/(?:(?:notes|review|tools|ai|llm|jobs|statics|features)\.)?bussei\.jp(?:\/|$)/i.test(href))return href
 const url=new URL(href,currentOrigin||'https://bussei.jp')
 if(!hasEnglish(url))return href
 if(/^\/(?:en|images|assets|thermo|downloads|figures)(\/|$)|\.[a-z0-9]{1,8}$/i.test(url.pathname))return href
 return (href.startsWith('/')?'':url.origin)+'/en'+url.pathname+url.search+url.hash
}

// exports
export {configureArticles,hasEnglish,makeEnglish,localizeLink,japanese,normalize}
