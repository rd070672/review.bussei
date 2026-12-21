import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import published from './published.json' with {type:'json'}
import titles from './resource-titles.json' with {type:'json'}
// Only classify the featured work. Related studies and references are excluded.
const methods=[
 ['中性子散乱',/中性子(?:散乱|回折|非弾性散乱|分光)|neutron (?:diffraction|scattering)/i],
 ['ARPES',/ARPES|角度分解光電子/],['μSR',/[μµ]SR|ミュオン(?:スピン|測定)/],
 ['DFT',/密度汎関数|\bDFT\b/i],['分子動力学',/分子動力学|molecular dynamics/i],
 ['機械学習ポテンシャル',/機械学習(?:原子間)?ポテンシャル|MLIP|ニューラルネットワークポテンシャル|MACE\b/],
 ['X線回折',/X線回折|XRD|X-ray diffraction/i],['電子顕微鏡',/電子顕微鏡|\b(?:STEM|TEM)\b/],
 ['モンテカルロ法',/モンテカルロ|Monte Carlo/i],['強磁性共鳴',/強磁性共鳴|\bFMR\b/],
 ['光電子分光',/光電子分光|XPS\b/],['ヘリウムスピンエコー',/ヘリウムスピンエコー/],
 ['放射光',/放射光|synchrotron/i],['X線吸収',/X線吸収|XAFS|XANES/],
 ['機械学習',/機械学習|machine learning|ニューラルネットワーク|グラフニューラル|深層学習/i],
 ['マイクロ磁気学',/マイクロ磁気|マイクロマグネ|micromagnetic/i],
 ['磁気光学',/磁気光学|カー効果|MOKE/],['ラマン分光',/ラマン散乱|ラマン分光|Raman/i],
 ['核磁気共鳴',/核磁気共鳴|NMR\b/],['走査トンネル顕微鏡',/走査トンネル|STM\b/]
]
const quantities=['磁化','保磁力','磁気異方性','磁気抵抗','電気抵抗率','電気伝導度','光学伝導度','磁化率','比熱','熱容量','熱伝導率','熱抵抗','誘電率','拡散係数','活性化エネルギー','バンドギャップ','転移温度','臨界温度','キュリー温度','磁歪','弾性率','ヤング率','光電流','格子定数','仕事関数','緩和時間','エネルギーギャップ','分散関係','二次電子収率','応力','粘度']
const materials=['グラフェン','六方晶窒化ホウ素','黒鉛','ベンゼン','シリコン','シリカ','カーボンナノチューブ','炭素ナノチューブ','ペロブスカイト','ホイスラー合金','ニッケル','銅酸化物','高エントロピー合金','アモルファス合金','スピンアイス','カゴメ格子','二次元材料','超伝導体','水素','タングステン','ダイヤモンド','鉄硫黄クラスター','半導体','強誘電体','反強磁性体','強磁性体','窒化物','酸化物','磁性薄膜','コバルト','リチウム','リン化ホウ素']
const rules=[
 [/分子動力学/,'/calc/md','/tools/trajectory'],
 [/反磁場/,null,'/tools/demag'],
 [/表皮効果|渦電流/,null,'/tools/skin-depth'],
 [/格子不整合|エピタキシャル|格子ミスマッチ/,null,'/tools/interface'],
 [/逆格子|フェルミ面|波数空間|バンド分散|ARPES/,null,'/tools/brillouin'],
 [/結晶方位|集合組織/,null,'/tools/pole-figure'],
 [/平均自由行程/,null,'/tools/mean-free-path'],
 [/スピン軌道結合|角運動量結合|スピン射影/,null,'/tools/clebsch-gordan'],
 [/ホイスラー合金/,null,null,'/heusler'],
 [/単層|二次元材料|グラフェン|六方晶窒化ホウ素|モアレ|層状物質|ツイスト/,null,'/tools/crystal/','/layered'],
 [/遷移金属ダイカルコゲナイド|\bTMDs?\b/i,null,'/tools/crystal/','/tmd'],
 [/圧電/,null,null,'/piezo'],
 [/ガラス形成|非晶質合金|アモルファス合金/,null,'/tools/mixing','/glass'],
 [/金属ガラス/,null,null,'/glassmd'],
 [/磁気抵抗|ホール効果/,null,null,'/transport'],
 [/強誘電体|誘電応答/,null,null,'/dielectric'],
 [/中性子散乱|中性子回折/,'/exp/neutron-diff-scat'],
 [/ARPES|角度分解/,'/exp/sr-sarpes'],
 [/X線回折|回折パターン/,'/exp/xrd','/tools/xrd','/phase'],
 [/X線吸収|XAFS/,'/exp/sr-xafs','/tools/xafs','/xanes'],
 [/光電子分光/,'/exp/xps','/tools/xps'],
 [/電子顕微鏡/,'/exp/tem','/tools/tem'],
 [/機械学習ポテンシャル/,'/data/ml-potential','/tools/crystal/','/mlip'],
 [/DFT|密度汎関数/,'/calc/dft'],
 [/強磁性共鳴|磁化ダイナミクス/,'/calc/llg','/tools/fmr','/magnetic-order'],
 [/磁歪/,'/calc/magneto-elasticity','/tools/magnetostriction','/magnetostriction'],
 [/磁区|磁壁|マイクロ磁気/,'/calc/llg','/tools/domain-wall','/magnets'],
 [/磁気光学/,'/exp/moke','/tools/micromagnetics'],
 [/磁化(?!率)|保磁力|磁気異方性/,'/exp/vsm','/tools/magnetic-units'],
 [/保磁力|永久磁石/,null,null,'/magnets'],
 [/スピン(?!エコー)|反強磁性|マグノン/,'/calc/spin'],
 [/反強磁性|強磁性|磁気秩序/,null,null,'/magnetic-order'],
 [/高エントロピー合金|固溶体/,'/calc/calphad','/tools/sqs','/properties'],
 [/相平衡|状態図|相分離|析出/,'/calc/phase-diagram','/tools/phase-field','/equilibrium'],
 [/超伝導/ ,null,null,'/supercon'],[/電気伝導|電気抵抗|磁気抵抗/ ,null,null,'/transport'],
 [/誘電率/,null,null,'/dielectric'],[/熱伝導|熱電効果/,null,null,'/thermoelectric'],
 [/弾性率|弾性波|ヤング率/,'/calc/elastic-constant',null,'/elastic'],
 [/薄膜応力|基板の反り/,null,'/tools/film-stress'],
 [/結晶構造|単位胞/ ,null,'/tools/crystal/','/generation'],
 [/回帰|機械学習/,'/data/materials-informatics',null,'/ml'],
 [/表面拡散|活性化エネルギー/,'/calc/md'],[/結晶化速度|結晶化動力学/,null,'/tools/kinetics'],
 [/相安定性|形成エネルギー|安定相/,'/calc/dft','/tools/crystal/','/stability'],
 [/スピン波|スピン励起|マグノン/,null,'/tools/brillouin'],
 [/比熱|熱容量/,'/exp/specific-heat'],[/電子状態|バンド構造/,'/calc/dft-basis'],[/バンド構造|ブリルアン/,null,'/tools/brillouin'],
 [/格子定数|空間群|結晶対称性|結晶多形/,null,'/tools/crystal/'],
 [/バンドギャップ|バンド構造|半導体/,null,null,'/properties']
]
const sites=['notes','tools','ai']
export function classify(source){
 const header=source.split(/^## /m)[0]
 const result=source.split(/^## 4[.．].*$/m)[1]?.split(/^## /m)[0]||''
 const text=(header.replace(/^[-*] (?:著者|ライセンス|DOI).*$/gm,'')+'\n'+result.slice(0,2300)).normalize('NFKC')
 const method=methods.filter(([,pattern])=>pattern.test(text)).map(([name])=>name)
 const quantity=quantities.filter(name=>text.includes(name))
 const candidates=(header.split('\n')[0]+' '+(header.match(/^[-*] (?:\*\*)?タグ.*$/m)?.[0]||'')).normalize('NFKC')
 const formula=[...candidates.matchAll(/(?<![A-Za-z])(?:[A-Z][a-z]?\d*){2,}(?![A-Za-z])/g)].map(m=>m[0]).filter(s=>/\d/.test(s)&&!/^([A-Z]{3,}|[A-Z]\d+$)/.test(s))
 const material=[...new Set([...materials.filter(name=>name==='強磁性体'?/(?<!反)強磁性体/.test(text):text.includes(name)),...formula].map(name=>name==='炭素ナノチューブ'?'カーボンナノチューブ':name))]
 const links={}
 const evidence=[...method,...material,...quantity,header.split('\n')[0],header.match(/^[-*] (?:\*\*)?タグ.*$/m)?.[0]||''].join(' ')
 for(const [pattern,...paths] of rules)if(pattern.test(evidence))paths.forEach((path,i)=>{
  const site=sites[i]
  if(path&&titles[site][path]&&!links[site])links[site]=path
 })
 return {material,method,quantity,links}
}
const records=new Map()
export function exploreArticle(source,slug){
 const data=classify(source)
 const title=source.match(/^# (.*)$/m)?.[1]
 if(title&&published[slug])records.set(slug,{slug,title,date:published[slug],...data})
 if(!Object.keys(data.links).length)return source
 const items=sites.filter(site=>data.links[site]).map(site=>{
  const path=data.links[site]
  return '<a href="https://'+site+'.bussei.jp'+path+'"><b>'+({notes:'Notes',tools:'Tools',ai:'Data &amp; AI'})[site]+'</b> '+titles[site][path].replaceAll('&','&amp;').replaceAll('<','&lt;')+'</a>'
 })
 const panel='<aside class="research-links"><strong>この記事を理解・再現するには</strong>'+items.join('')+'</aside>\n\n'
 const match=source.match(/^## (?:7[.．]|8[.．]|参考文献)/m)
 return match?source.slice(0,match.index)+panel+source.slice(match.index):source+'\n\n'+panel
}
export function saveResearch(site){
 writeFileSync(join(site.outDir,'research-index.json'),JSON.stringify([...records.values()].sort((a,b)=>b.date.localeCompare(a.date))))
}
