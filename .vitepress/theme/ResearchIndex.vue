<script setup>
import {computed,onMounted,ref} from 'vue'
const en=ref(false),tab=ref('reviews'),all=ref([]),daily=ref({items:[]}),q=ref(''),scope=ref(''),limit=ref(20)
const selected=ref({material:'',method:'',quantity:''}),failed=ref(false)
const labels={material:['物質・材料','Material'],method:['手法','Method'],quantity:['測定量・物性','Quantity']}
const kinds=[['新規','New'],['他分野からの重複掲載','Cross-listed'],['改訂','Revised']]
const label=pair=>pair[Number(en.value)]
const words={
 "アモルファス合金": "Amorphous alloy",
 "カゴメ格子": "Kagome lattice",
 "カーボンナノチューブ": "Carbon nanotube",
 "グラフェン": "Graphene",
 "シリカ": "Silica",
 "シリコン": "Silicon",
 "スピンアイス": "Spin ice",
 "タングステン": "Tungsten",
 "ダイヤモンド": "Diamond",
 "ニッケル": "Nickel",
 "ベンゼン": "Benzene",
 "ペロブスカイト": "Perovskite",
 "ホイスラー合金": "Heusler alloy",
 "リチウム": "Lithium",
 "リン化ホウ素": "Boron phosphide",
 "二次元材料": "Two-dimensional material",
 "六方晶窒化ホウ素": "Hexagonal boron nitride",
 "半導体": "Semiconductor",
 "反強磁性体": "Antiferromagnet",
 "強磁性体": "Ferromagnet",
 "強誘電体": "Ferroelectric",
 "水素": "Hydrogen",
 "炭素ナノチューブ": "Carbon nanotube",
 "磁性薄膜": "Magnetic thin film",
 "窒化物": "Nitride",
 "超伝導体": "Superconductor",
 "酸化物": "Oxide",
 "鉄硫黄クラスター": "Iron–sulfur cluster",
 "銅酸化物": "Cuprate",
 "高エントロピー合金": "High-entropy alloy",
 "黒鉛": "Graphite",
 "X線吸収": "X-ray absorption",
 "X線回折": "X-ray diffraction",
 "ヘリウムスピンエコー": "Helium spin echo",
 "マイクロ磁気学": "Micromagnetics",
 "モンテカルロ法": "Monte Carlo methods",
 "ラマン分光": "Raman spectroscopy",
 "中性子散乱": "Neutron scattering",
 "光電子分光": "Photoelectron spectroscopy",
 "分子動力学": "Molecular dynamics",
 "強磁性共鳴": "Ferromagnetic resonance",
 "放射光": "Synchrotron radiation",
 "核磁気共鳴": "Nuclear magnetic resonance",
 "機械学習": "Machine learning",
 "機械学習ポテンシャル": "Machine learning potential",
 "磁気光学": "Magneto-optics",
 "走査トンネル顕微鏡": "Scanning tunneling microscopy",
 "電子顕微鏡": "Electron microscopy",
 "エネルギーギャップ": "Energy gap",
 "キュリー温度": "Curie temperature",
 "バンドギャップ": "Band gap",
 "ヤング率": "Young’s modulus",
 "二次電子収率": "Secondary electron yield",
 "仕事関数": "Work function",
 "保磁力": "Coercivity",
 "光学伝導度": "Optical conductivity",
 "光電流": "Photocurrent",
 "分散関係": "Dispersion relation",
 "弾性率": "Elastic modulus",
 "応力": "Stress",
 "拡散係数": "Diffusion coefficient",
 "格子定数": "Lattice parameter",
 "比熱": "Specific heat",
 "活性化エネルギー": "Activation energy",
 "熱伝導率": "Thermal conductivity",
 "熱容量": "Heat capacity",
 "熱抵抗": "Thermal resistance",
 "磁化": "Magnetization",
 "磁化率": "Magnetic susceptibility",
 "磁歪": "Magnetostriction",
 "磁気抵抗": "Magnetoresistance",
 "磁気異方性": "Magnetic anisotropy",
 "粘度": "Viscosity",
 "緩和時間": "Relaxation time",
 "臨界温度": "Critical temperature",
 "誘電率": "Permittivity",
 "転移温度": "Transition temperature",
 "電気抵抗率": "Electrical resistivity"
}
const show=s=>en.value?words[s]||s:s
const keys=Object.keys(labels)
const options=computed(()=>Object.fromEntries(keys.map(key=>[key,[...new Set(all.value.flatMap(r=>r[key]))].sort((a,b)=>a.localeCompare(b,'ja'))])))
const result=computed(()=>{
 const query=q.value.normalize('NFKC').trim().toLowerCase().split(/\s+/)
 const entries=tab.value==='reviews'?all.value.filter(row=>keys.every(k=>!selected.value[k]||row[k].includes(selected.value[k]))):daily.value.items.filter(row=>scope.value===''||row.kind===Number(scope.value))
 return entries.filter(r=>query.every(w=>[r.title,r.ja,r.id,...keys.flatMap(k=>(r[k]||[]).flatMap(v=>[v,show(v)]))].join(' ').normalize('NFKC').toLowerCase().includes(w)))
})
function reset(){q.value='';scope.value='';keys.forEach(k=>selected.value[k]='');limit.value=20}
onMounted(async()=>{
 en.value=document.documentElement.lang==='en'
 if(location.hash==='#arxiv')tab.value='arxiv'
 try{
  const get=async url=>{const r=await fetch(url);if(!r.ok)throw Error();return r.json()}
  ;[all.value,daily.value]=await Promise.all([get('/research-index.json'),get('/cond-mat.json')])
 }catch{failed.value=true}
})
</script>
<template>
<section class="paper-index" translate="no">
 <div class="controls">
 <button v-for="k in ['reviews','arxiv']" :key="k" :aria-pressed="tab===k" @click="tab=k;reset()">{{k==='reviews'?(en?'Reviews (JP)':'Review 記事'):'arXiv cond-mat'}}</button>
 </div>
 <p v-if="tab==='reviews'">{{en?'Topics are inferred from titles, tags and results. Check the original paper for the exact method.':'題名・タグ・成果の記述から抽出した候補です。実際に用いた手法は原論文でご確認ください。'}}</p>
 <p v-else><a href="https://arxiv.org/list/cond-mat/new">arXiv cond-mat ↗</a> · {{daily.date}} {{en?'listing. Japanese titles are translations by Bussei.jp.':'掲載分。日本語タイトルはBussei.jpによる訳です。'}}</p>
 <input type="search" :placeholder="en?'Search titles or arXiv IDs':'タイトル・用語・arXiv番号で検索'" :aria-label="en?'Search':'検索'" v-model="q" @input="limit=20">
 <div class="controls">
 <template v-if="tab==='reviews'">
 <label v-for="key in keys" :key="key">{{label(labels[key])}}
 <select v-model="selected[key]" @change="limit=20"><option value="">{{en?'All':'すべて'}}</option><option v-for="s in options[key]" :key="s" :value="s">{{show(s)}}</option></select></label>
 </template>
 <select v-else v-model="scope" :aria-label="en?'Category':'掲載区分'" @change="limit=20"><option value="">{{en?'All':'全件'}}</option><option v-for="(name,i) in kinds" :key="i" :value="String(i)">{{label(name)}} ({{daily.items.filter(x=>x.kind===i).length}})</option></select>
 <button @click="reset">{{en?'Reset':'解除'}}</button>
 </div>
 <p role="status">{{failed?(en?'Unable to load papers.':'一覧を取得できませんでした。'):result.length+(en?' results':' 件')}}</p>
 <article v-for="r in result.slice(0,limit)" :key="r.id||r.slug">
  <small v-if="r.id">{{label(kinds[r.kind])}} · arXiv:{{r.id}}</small>
  <small v-else>{{en?'Published':'記事公開日'}} {{r.date}}</small>
  <a :lang="r.id&&en?'en':'ja'" :href="r.id?'https://arxiv.org/abs/'+r.id:'/'+r.slug">{{r.id&&!en?r.ja:r.title}}</a>
  <div v-if="r.id" :lang="en?'ja':'en'">{{en?r.ja:r.title}}</div>
  <div v-else>{{[...r.material,...r.method,...r.quantity].slice(0,8).map(show).join(' · ')}}</div>
 </article>
 <button v-if="result.length>limit" @click="limit+=30">{{en?'Show more':'さらに表示'}}</button>
</section>
</template>
<style scoped>
.paper-index{font-size:15px;line-height:1.65}
.controls{display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin:14px 0}
label{min-width:120px;flex:1;font-weight:500}
select,input,button{background:var(--vp-c-bg);color:inherit;padding:8px 11px;border:1px solid var(--vp-c-divider);border-radius:7px;max-width:100%}
select{appearance:auto}label select,input{display:block;width:100%;font-size:16px}
button[aria-pressed=true]{background:var(--vp-c-brand-1);color:var(--vp-c-bg)}
article{border-top:1px solid var(--vp-c-divider);padding:15px 0;overflow-wrap:anywhere}
article a{display:block;text-decoration:none;font-weight:600;font-size:16px;margin:4px 0}
article div,small{color:var(--vp-c-text-2)}
</style>
