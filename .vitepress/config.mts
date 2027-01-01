import { withEnglish } from './theme/english/build.mjs'
import { analyticsScript } from './theme/analytics.mjs'
import { verifiedArticle } from './theme/verified-article.mjs'
import { execFileSync } from 'node:child_process'
// 移行コミットの日付で旧記事の更新日が上書きされるのを防ぐ。
const first = new Set(execFileSync('git', ['log','--format=%ct','--grep=^Migrate Bussei ','-1'], {encoding:'utf8'}).trim().split('\n').map(s => Number(s)*1000))
function originalUpdate(page, date) {
  if (date && (!page.lastUpdated || first.has(page.lastUpdated))) page.lastUpdated = Date.parse(date + 'T00:00:00+09:00')
}
import dates from './theme/dates.json'
import published from './published.json'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitepress'
import { articleFields, fields, renderArticle, siteOrigin } from './fields.mjs'
import { addResearchLinks } from './research.mjs'
import { groupHomeArticles } from './home-articles.mjs'
import { addRelated, relatedArticles } from './related.mjs'
import { articleEmphasis, flagAmazonLinks } from './markdown-display.mjs'
import { mathRendering } from './math-cache.mjs'

const math = mathRendering()

// https://vitepress.dev/reference/site-config
export default defineConfig(withEnglish({

  base: '/',
  sitemap: {
    hostname: siteOrigin,
    transformItems: items => items.filter(item => !/^\/?favorites(?:\.html|\/)?$/.test(item.url))
  },
  srcDir: 'src',
  srcExclude: ['ARTICLE_GUIDE.md', 'index_old.md', '**/CLAUDE*.md', '**/README.md', 'review/**', 'survey/**', 'summary/**'],
  title: 'Review | Bussei.jp',
  description: "物性・材料科学の論文レビュー",
    
  lang: 'ja-JP',

  lastUpdated: true,

  cleanUrls: true,

  markdown: {
    math: true,
    config(md) {
      math.config?.(md)
      articleEmphasis(md)
      flagAmazonLinks(md)
      md.core.ruler.before('block', 'home-articles', (state) => {
        if (state.env.relativePath === 'index.md' && state.env.frontmatter?.layout === 'home') {
          state.src = groupHomeArticles(state.src, published).replace(/^### (\d+)年(\d+)月(\d+)日更新$/gm,
            (_, y, m, d) => '### 記事公開日 ' + y + '-' + m.padStart(2,'0') + '-' + d.padStart(2,'0'))
        } else if (/^(topic|focus)\//.test(state.env.relativePath ?? '')) {
          const slug = state.env.relativePath.replace(/\.md$/, '')
          state.src = addRelated(renderArticle(addResearchLinks(state.src), slug), relatedArticles().get(slug))
        }
      })
    },
    lineNumbers: true,
    image: {
      lazyLoading: true
    }
  },

  transformPageData(page) {
    page.editorialReview = verifiedArticle(fileURLToPath(new URL('../', import.meta.url)), page.relativePath)
    originalUpdate(page, dates.updated[page.relativePath])
    if (/^(topic|focus)\//.test(page.relativePath)) {
      page.frontmatter.lastUpdated = false
      const slug = page.relativePath.replace(/\.md$/, '')
      const [field] = articleFields(slug)
      page.frontmatter.parents = [{ text: field.name, link: '/fields/' + field.id }]
      const first = published[slug]
      if (page.lastUpdated) {
        const updated = new Date(page.lastUpdated + 9 * 3600000).toISOString().slice(0,10)
        if (!first || updated > first) page.frontmatter.reviewUpdated = updated
      }
    }
  },
  transformHead({ pageData }) {
    if (pageData.isNotFound || pageData.relativePath === '404.md') return []
    const path = pageData.relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '')
    const url = new URL('/' + path, siteOrigin).href
    return [
      ['link', { rel: 'canonical', href: url }],
      ['meta', { property: 'og:url', content: url }],
      ['meta', { property: 'og:title', content: pageData.title || 'Review | Bussei.jp' }],
      ['meta', { property: 'og:description', content: pageData.description || pageData.title || '物性物理と材料科学' }]
    ]
  },

  buildEnd() {
    math.buildEnd()
  },

  head: [
    ['script', {}, analyticsScript(siteOrigin)],

    ["link", { rel: "icon", type: "image/svg+xml", href: "/bussei.svg" }],
    ['link', { 
      rel: 'stylesheet', 
      href: 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css'
    }],

    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: 'Review | Bussei.jp' }],
    ["meta", { property: "og:image", content: siteOrigin + '/images/back.jpg' }],
    ['meta', { property: 'og:locale', content: 'ja_JP' }],
  ],

  // https://vitepress.dev/reference/default-theme-config
  themeConfig: {
    siteTitle: 'Review',

    search: {
      provider: 'local',
      options: {
        translations: {
          button: { buttonText: '記事を検索', buttonAriaLabel: '記事を検索' },
          modal: {
            noResultsText: '該当する記事がありません',
            resetButtonTitle: '検索をクリア',
            footer: { selectText: '選択', navigateText: '移動', closeText: '閉じる' }
          }
        }
      }
    },
    outline: { label: '目次' },
    docFooter: { prev: '前の記事', next: '次の記事' },
    lastUpdated: { text: '最終更新日', formatOptions: {year:'numeric', month:'2-digit', day:'2-digit', timeZone:'Asia/Tokyo'} },
    sidebarMenuLabel: '記事一覧',
    returnToTopLabel: 'ページ上部へ',
    darkModeSwitchLabel: '表示モード',
    nav: [
      { text: 'ホーム', link: '/' },
      { text: '最新記事', link: '/#recent' },
      {
        text: '分野別記事',
        activeMatch: '^/fields/',
        items: fields.map(({ id, name }) => ({ text: name, link: '/fields/' + id }))
      },
      { text: 'お気に入り', link: '/favorites' },
      { text: '人気記事', link: '/ranking' },
      {
        text: 'その他',
        items: [
          { text: 'LLM のよくある質問', link: 'https://llm.bussei.jp/faq/' },
          { text: 'このサイトについて', link: '/about' },
          { text: 'プライバシーポリシー', link: '/privacy' },
          { text: 'お問い合わせ', link: 'https://bussei.jp/contact' }
        ]
      },
    ],

    sidebar: [

      { text: '2027年1月', collapsed: false, items: [
        { text: '2027-01-01', collapsed: false, items: [
          { text: "鉄系超伝導接合で界面磁化はなぜ超電流に方向性を生むのか", link: '/topic/2701/2027-01-01_interfacial-magnetization-josephson-diode' },
          { text: "量子ドットでマヨラナ交換の測定結果を補正する", link: '/topic/2701/2027-01-01_majorana-braiding-quantum-dot-feedback' },
          { text: "リチウムイオン電池の充電波形は、表し方で最適な条件の見つけやすさが変わる", link: '/topic/2701/2027-01-01_battery-charging-waveform-search' },
          { text: "二層の量子磁石から純粋なフィボナッチ位相を探す", link: '/topic/2701/2027-01-01_bilayer-spins-fibonacci-topological-order' },
        ]},
      ]},

      { text: '2026年12月', collapsed: false, items: [
        { text: '2026-12-31', collapsed: false, items: [
          { text: "結晶の単位胞を変えても電子密度を予測できるのはなぜか", link: '/topic/2612/2026-12-31_electron-density-reciprocal-space-learning' },
          { text: "分極渦の形がほとんど変わらなくても振動はなぜ遅くなるのか", link: '/topic/2612/2026-12-31_polar-vortex-gradient-energy-dynamics' },
          { text: "大規模言語モデルはなぜ似た結晶ばかり提案するのか―固体電解質の探索と改良を切り替える", link: '/topic/2612/2026-12-31_exploration-exploitation-solid-electrolyte-discovery' },
          { text: "アモルファスシリコンはなぜ加圧で軟らかくなるのか――四面体の乱れがつながるまで", link: '/topic/2612/2026-12-31_amorphous-silicon-pressure-percolation' },
          { text: "乱れた平坦バンドで電子対の流れを決める最小量子計量", link: '/topic/2612/2026-12-31_minimal-quantum-metric-disordered-flat-bands' },
        ]},
        { text: '2026-12-30', collapsed: false, items: [
          { text: "長距離相互作用はなぜスピングラス秩序を支えられるのか", link: '/topic/2612/2026-12-30_long-range-ising-spin-glass-order' },
          { text: "位相を保存する雑音のもとでも二次元XY模型の長距離秩序はなぜ消えるのか", link: '/topic/2612/2026-12-30_phase-slips-destroy-xy-order' },
          { text: "層状強誘電体In₂Se₃の巨大な圧電せん断が電流を減らす仕組み", link: '/topic/2612/2026-12-30_piezoelectric-shear-in2se3-electronic-instability' },
          { text: "スピン波の分散から読み解く多体量子もつれの深さ", link: '/topic/2612/2026-12-30_magnon-dispersion-and-entanglement-depth' },
          { text: "粉末X線回折から未知の結晶構造をどこまで復元できるか", link: '/topic/2612/2026-12-30_crystal-structure-recovery-powder-diffraction' },
        ]},
        { text: '2026-12-29', collapsed: false, items: [
          { text: "量子アニーリングで遠くのスピン相関を小領域から復元する", link: '/topic/2612/2026-12-29_quantum-annealing-coherent-core-correlations' },
          { text: "百万原子の交替磁性体を計算する機械学習とスピン回転対称性", link: '/topic/2612/2026-12-29_equivariant-hamiltonians-million-atom-magnets' },
          { text: "伸ばした編み布はなぜ待ち時間を記憶するのか――力が回復するコバックス効果の仕組み", link: '/topic/2612/2026-12-29_mechanical-memory-kovacs-effect' },
          { text: "二層ニッケル酸化物La₃Ni₂O₆で電子は原子と層間軌道にどう局在するか", link: '/topic/2612/2026-12-29_bilayer-nickelate-orbital-mott-localization' },
          { text: "異種材料を重ねて平坦バンドをつくる幾何学的魔法角と電場制御", link: '/topic/2612/2026-12-29_geometric-magic-angles-in-heterobilayers' },
        ]},
        { text: '2026-12-28', collapsed: false, items: [
          { text: "二層MoTe₂で光が結ぶ二つの電子と六体励起の正体", link: '/topic/2612/2026-12-28_bilayer-mote2-coherent-hexcitons' },
          { text: "電子配置を広く集めて少数に絞る相似変換でハバード模型の量子対角化を高精度化", link: '/topic/2612/2026-12-28_transcorrelated-hubbard-quantum-diagonalization' },
          { text: "五層グラフェンの光学ギャップが電場で二つに分かれる理由", link: '/topic/2612/2026-12-28_rhombohedral-graphene-spin-gap-splitting' },
        ]},
        { text: '2026-12-27', collapsed: false, items: [
          { text: "鎖状超伝導体K₂Cr₃As₃の渦に現れるゼロエネルギー状態の起源", link: '/topic/2612/2026-12-27_majorana-vortex-states-in-k2cr3as3' },
          { text: "二次元磁性体のスピン配列を結晶の対称性から予測する", link: '/topic/2612/2026-12-27_symmetry-guided-two-dimensional-magnetic-structures' },
          { text: "鎖の向きで変わる超伝導の位相を探る K₂Cr₃As₃のスピン三重項p波を支持する分光実験", link: '/topic/2612/2026-12-27_spin-triplet-pz-wave-chain-superconductor' },
          { text: "原子間ポテンシャルの学習に最適な計算量配分を探る", link: '/topic/2612/2026-12-27_scaling-laws-for-atomistic-modeling' },
          { text: "量子磁石から一つの励起を送り出す――臨界イジング鎖のマヨラナ波束と遠距離相関", link: '/topic/2612/2026-12-27_majorana-pulses-critical-ising-chain' },
        ]},
        { text: '2026-12-26', collapsed: false, items: [
          { text: "自己推進粒子はなぜ探針を溶媒より低温に保てるのか", link: '/topic/2612/2026-12-26_nonlinear-active-bath-cooling' },
          { text: "Ni置換で超伝導が消えても温度に比例する抵抗率が残る理由をCeCoIn₅の電子構造から探る", link: '/topic/2612/2026-12-26_hybridization-planckian-metallicity-cecoin5' },
        ]},
        { text: '2026-12-25', collapsed: false, items: [
          { text: "柱の上を細くして粒子の詰まりを防ぐ――微小流路で粒径分離を保つ条件", link: '/topic/2612/2026-12-25_clogging-free-lateral-particle-separation' },
        ]},
        { text: '2026-12-24', collapsed: false, items: [
          { text: "分極と層のずれが決めるNbOCl₂のフォノンの回転", link: '/topic/2612/2026-12-24_polarization-stacking-chiral-phonons-nbocl2' },
          { text: "量子渦はどれほどの確率で不安定になるか――音波との共鳴をランダム行列で読む", link: '/topic/2612/2026-12-24_quantum-vortex-instability-random-matrices' },
        ]},
        { text: '2026-12-23', collapsed: false, items: [
          { text: "乱れた超伝導体で光子の信号が急速に減衰する理由", link: '/topic/2612/2026-12-23_quasiparticle-recombination-disordered-superconductors' },
        ]},
        { text: '2026-12-22', collapsed: false, items: [
          { text: "必ず元に戻る古典多体系のカオスを周期軌道から読み解く", link: '/topic/2612/2026-12-22_spectral-chaos-classical-permutation-circuits' },
          { text: "原子間のスピン軌道結合がバンドのトポロジーを変える条件", link: '/topic/2612/2026-12-22_intersite-spin-orbit-band-topology' },
        ]},
        { text: '2026-12-21', collapsed: false, items: [
          { text: "極低温ジスプロシウムの複雑な共鳴からハロー分子を読み解く", link: '/topic/2612/2026-12-21_dysprosium-halo-states-feshbach-resonances' },
          { text: "静電極で電子の位相空間を描く――量子ホール転移を一電子から検証する", link: '/topic/2612/2026-12-21_quantum-phase-space-lithography' },
          { text: "単一電子の交換磁場は電荷が揺らぐとどう変わるか", link: '/topic/2612/2026-12-21_exchange-field-and-charge-fluctuations' },
          { text: "単電子を強磁場へ運ぶと量子数を保ったまま位置の揺らぎが縮む", link: '/topic/2612/2026-12-21_single-electron-squeezing-and-upconversion' },
          { text: "キラルな粒状梁で弾性波の伝わる速さが逆転する仕組み", link: '/topic/2612/2026-12-21_chiral-granular-beam-wave-dispersion' },
        ]},
        { text: '2026-12-20', collapsed: false, items: [
          { text: "高エントロピー合金の原子配置は電子の散乱と二次電子放出をどこまで変えるか", link: '/topic/2612/2026-12-20_disorder-electron-transport-high-entropy-alloys' },
          { text: "一次元フェルミ気体の強結合を対の揺らぎでどこまで記述できるか", link: '/topic/2612/2026-12-20_gaussian-pair-fluctuations-fermi-gas' },
          { text: "ベンゼンは原子一層の表面をどう移動するか――ほぼ同じ活性化エネルギーの背後にある跳躍経路の違い", link: '/topic/2612/2026-12-20_benzene-diffusion-on-supported-monolayers' },
          { text: "金属Ce₂Zn₁₇の隠れた反強磁性と蜂の巣格子に残る量子揺らぎの環", link: '/topic/2612/2026-12-20_hidden-order-honeycomb-lifshitz-magnet' },
        ]},
        { text: '2026-12-19', collapsed: false, items: [
          { text: "鉄硫黄クラスターの電子状態計算を変えるスピン射影と軌道最適化", link: '/topic/2612/2026-12-19_spin-projected-orbital-optimized-configuration-interaction' },
          { text: "析出物の界面はなぜ特定の向きを選ぶのか", link: '/topic/2612/2026-12-19_precipitate-interface-orientation-selection' },
          { text: "スピンを傾けずにマグノンを閉じ込める実空間の量子幾何", link: '/topic/2612/2026-12-19_magnon-trapping-real-space-quantum-geometry' },
          { text: "ソフトガラスの塑性なだれを時系列から読み解く――予測できる確率方程式は一つに決まるか", link: '/topic/2612/2026-12-19_soft-glass-stochastic-equation-recovery' },
          { text: "柔らかい障害物が生む平均流と異常拡散", link: '/topic/2612/2026-12-19_active-particle-transport-through-soft-obstacles' },
        ]},
        { text: '2026-12-18', collapsed: false, items: [
          { text: "水素で覆われたタングステンでは水素原子はどこで跳ね返るか", link: '/topic/2612/2026-12-18_hydrogen-scattering-from-tungsten-surfaces' },
          { text: "まれに長く続く外力がつくる定常分布のピーク・端・裾", link: '/topic/2612/2026-12-18_heavy-tailed-forcing-shapes-stationary-distributions' },
          { text: "スピンアイスの緩和のばらつきから磁気単極子を読む", link: '/topic/2612/2026-12-18_spin-ice-monopole-fluctuation-spectroscopy' },
          { text: "粒子を減らしても縮まない渦格子――高速回転する分子凝縮体の自己束縛", link: '/topic/2612/2026-12-18_self-bound-rotating-molecular-condensates' },
          { text: "力の予測を改善しても結晶構造がずれるのはなぜか", link: '/topic/2612/2026-12-18_force-errors-and-crystal-relaxation' },
        ]},
        { text: '2026-12-17', collapsed: false, items: [
          { text: "温度応答から熱の通り道は何段まで分かるか", link: '/topic/2612/2026-12-17_identifying-layers-in-thermal-networks' },
          { text: "MatterGen2は高誘電率材料をどこまで設計できたか――260の候補と79の結晶構造型", link: '/topic/2612/2026-12-17_mattergen2-high-k-dielectrics' },
          { text: "単層ヨウ化ニッケルの磁区を選ぶテラヘルツ格子振動", link: '/topic/2612/2026-12-17_resonant-phonons-select-spiral-domains' },
          { text: "炭素ナノチューブ569種で調べる巻き方と電気の流れ", link: '/topic/2612/2026-12-17_carbon-nanotube-chirality-and-transport' },
          { text: "二次元p波磁性体のZak位相と同じ向きに進む逆スピン端状態", link: '/topic/2612/2026-12-17_zak-topology-in-p-wave-magnets' },
        ]},
        { text: '2026-12-16', collapsed: false, items: [
          { text: "五角形を積む順序が光電流を変える――極性を持たないリン化ホウ素の結晶対称性", link: '/topic/2612/2026-12-16_chiral-boron-phosphide-nonlinear-optics' },
          { text: "交替磁性の多極子は引力模型でどのような電荷秩序と対秩序になるか", link: '/topic/2612/2026-12-16_altermagnetic-multipoles-charge-and-pairing' },
          { text: "結晶生成モデルは未知の原子配列をどれだけ見つけられるか", link: '/topic/2612/2026-12-16_benchmarking-new-crystal-prototype-discovery' },
          { text: "平坦バンド超伝導体のギャップ内光吸収を生む位相振動", link: '/topic/2612/2026-12-16_flat-band-superconductors-subgap-phase-absorption' },
        ]},
        { text: '2026-12-15', collapsed: false, items: [
          { text: "金電極上の分子膜で励起子はどう消えるか―励起子同士の消滅と界面への拡散", link: '/topic/2612/2026-12-15_exciton-decay-at-organic-metal-interfaces' },
        ]},
        { text: '2026-12-14', collapsed: false, items: [
          { text: "平衡データなしで磁化の揺らぎを再現できるか――くりこみ群で学ぶ格子場の生成", link: '/topic/2612/2026-12-14_generative-sampling-with-functional-renormalization' },
          { text: "軽水素を吸蔵したNi–Cu多層膜の異常発熱をどう読むか", link: '/topic/2612/2026-12-14_NiCu-hydrogen-excess-heat' },
        ]},
      ]},

      { text: '2026年6月', collapsed: true, items: [
        { text: '2026-06-09', collapsed: true, items: [
          { text: "機械学習原子間ポテンシャル（MLIP）の基盤モデルに残る6つの課題", link: '/topic/2606/2026-06-09_MLIP-foundation-models-open-questions' },
        ]},
        { text: '2026-06-03', collapsed: true, items: [
          { text: "BiMat-ML：積層2次元材料のマルチモーダル学習", link: '/topic/2606/2026-06-03_BiMat-ML' },
          { text: "固相合成の速度論的選択性をAIで解く", link: '/topic/2606/2026-06-03_KaranNatMat_solid-state-synthesis' },
        ]},
        { text: '2026-06-02', collapsed: true, items: [
          { text: "HedgeNet：電子-フォノン相互作用の機械学習解析", link: '/topic/2606/2026-06-02_MLEPI' },
          { text: "材料科学におけるニューラルスケーリング則の破綻", link: '/topic/2606/2026-06-02_broken-scaling-laws-materials' },
        ]},
        { text: '2026-06-01', collapsed: true, items: [
          { text: "機械学習ポテンシャルによる分子結晶の構造予測はDFTの精度にどこまで迫れるか", link: '/topic/2606/2026-06-01_CSP-MACE' },
          { text: "リチウム拡散の機械学習ポテンシャル", link: '/topic/2606/2026-06-01_NMC-MACE' },
        ]},
      ]},

      { text: '2026年5月', collapsed: true, items: [
        { text: '2026-05-30', collapsed: true, items: [
          { text: "粉末X線回折による第一原理的結晶構造の決定", link: '/topic/2605/2026-05-30_ab-initio-PXRD-crystal-structure' },
          { text: "スピンと格子をつなぐ第一原理動力学", link: '/topic/2605/2026-05-30_ab-initio-sld-magnetic-mlip' },
          { text: "LLMエージェントによる交換相関汎関数の探索", link: '/topic/2605/2026-05-30_agentic-XC-functional-discovery' },
          { text: "AI研究エージェントは科学探索を狭める", link: '/topic/2605/2026-05-30_AI-agents-narrow-science-exploration' },
          { text: "構造材料のための自律実験室：AIMD-L", link: '/topic/2605/2026-05-30_AIMD-L-structural-materials-SDL' },
          { text: "LLMエージェントによる支配方程式の自律的探索", link: '/topic/2605/2026-05-30_autonomous-LLM-theory-discovery' },
          { text: "化学的無秩序のモデリング", link: '/topic/2605/2026-05-30_chemical-disorder-bridging-classical-AI' },
          { text: "量子気体実験の機械学習", link: '/topic/2605/2026-05-30_explainable-ML-quantum-gas-experiments' },
          { text: "ヘッセ行列マッチングによる粗視化分子動力学の精密化", link: '/topic/2605/2026-05-30_Hessian-matching-CGMD-proteins' },
          { text: "二段階機械学習による自由エネルギー地形解析", link: '/topic/2605/2026-05-30_hybrid-perovskite-alloy-stability-ML' },
          { text: "新規相変化メモリ材料の多装置自律探索", link: '/topic/2605/2026-05-30_MAD-PCM-multiinstrument' },
          { text: "エネルギー散逸ダイナミクスの高速化", link: '/topic/2605/2026-05-30_PFNet-physics-informed-microstructure-operator' },
          { text: "プロトタイプ誘導型潜在空間アライメント", link: '/topic/2605/2026-05-30_prototype-guided-MLIP-finetuning' },
          { text: "スケーラブルな変分モンテカルロ", link: '/topic/2605/2026-05-30_PSR-NQS-scalable-variational-Monte-Carlo' },
          { text: "ハイブリッド量子古典AIに基づく量子プロセッサと変換器", link: '/topic/2605/2026-05-30_QiankunNet-QSCI-hybrid-quantum-AI' },
          { text: "多階層学習を活用した高精度量子モンテカルロ（QMC）法", link: '/topic/2605/2026-05-30_QMC-accuracy-MLIP-multifidelity-MoS2' },
          { text: "強化学習エージェントによる原子スケールの反応経路探索", link: '/topic/2605/2026-05-30_RL-goal-directed-atomistic-timescale' },
          { text: "フォトニクス向け相変化材料の異方的結晶化", link: '/topic/2605/2026-05-30_Sb2S3-PCM-crystallization-MLFF' },
          { text: "確率的機械学習ポテンシャルと不確かさ定量化", link: '/topic/2605/2026-05-30_uncertainty-aware-MLIP-CRPS' },
          { text: "量子多体問題のスケーリング則", link: '/topic/2605/2026-05-30_WF-Bench-NQS-scaling-laws' },
        ]},
        { text: '2026-05-29', collapsed: true, items: [
          { text: "ElementsClawを用いた自律型超伝導体発見", link: '/topic/2605/2026-05-29_ElementsClaw-autonomous-superconductor-discovery' },
          { text: "Ising-Pottsマシン", link: '/topic/2605/2026-05-29_ising-potts-machines' },
          { text: "統計物理学とニューラルネットワーク", link: '/topic/2605/2026-05-29_stat-phys-neural-networks' },
        ]},
        { text: '2026-05-28', collapsed: true, items: [
          { text: "CrI3におけるディラックマグノン", link: '/topic/2605/2026-05-28_CrI3-dirac-magnons' },
          { text: "フォノン駆動型交換ダイナミクス", link: '/topic/2605/2026-05-28_phonon-driven-exchange-dynamics' },
          { text: "カゴメ超伝導体における電荷密度波とラマン散乱", link: '/topic/2605/2026-05-28_AV3Sb5-CDW-Raman' },
          { text: "モアレ超格子と2Dペロブスカイト強誘電体", link: '/topic/2605/2026-05-28_moire-exciton-2D-perovskite' },
        ]},
        { text: '2026-05-27', collapsed: true, items: [
          { text: "電子スピン共鳴走査型トンネル顕微鏡とスピンポンピング", link: '/topic/2605/2026-05-27_ESR-STM-spin-pumping' },
          { text: "GaAs-表面弾性共振器における低温特性", link: '/topic/2605/2026-05-27_GaAs-SAW-resonator-cryogenic' },
          { text: "無限層ニッケル酸化物超伝導体", link: '/topic/2605/2026-05-27_nickelate-pressure-Tc' },
          { text: "準周期構造におけるスピンアイス", link: '/topic/2605/2026-05-27_quasicrystal-octahedral-spin-ice' },
          { text: "遷移金属ダイカルコゲナイドにおける量子特性", link: '/topic/2605/2026-05-27_TMD-growth-quantum' },
        ]},
        { text: '2026-05-26', collapsed: true, items: [
          { text: "Floquet系のトポロジカル輸送と伝導度の量子化", link: '/topic/2605/2026-05-26_floquet-topological-transport' },
          { text: "フォノン時間結晶", link: '/topic/2605/2026-05-26_photonic-time-crystal' },
          { text: "マグノン-ポラロン-スピン結合", link: '/focus/magnon/2026-05-26_magnon-polaron-spin-coupling' },
        ]},
        { text: '2026-05-24', collapsed: true, items: [
          { text: "CHGNetを用いた磁気モーメントの予測", link: '/topic/2605/2026-05-24_DRX-cathode-CHGNet-magmom' },
          { text: "非アーベルエニオンの熱力学的同定", link: '/topic/2605/2026-05-24_fractional-entropy-multichannel-kondo' },
          { text: "フェーズフィールド法を用いた亀裂成長のサロゲートモデル", link: '/topic/2605/2026-05-24_phasefield-fracture-surrogate' },
          { text: "量子電子と準周期構造", link: '/topic/2605/2026-05-24_quantum-electron-quasicrystal' },
          { text: "テレジスタ（telesistor）量子計算アーキテクチャ", link: '/topic/2605/2026-05-24_telesistor-quantum-computing' },
          { text: "MetaDNSを用いたメタダイナミクス", link: '/topic/2605/2026-05-24_MetaDNS-discrete-neural-sampler-metadynamics' },
          { text: "フォノン流体力学", link: '/topic/2605/2026-05-24_phonon-hydrodynamics' },
          { text: "交替磁性体と配位子スピン分裂", link: '/topic/2605/2026-05-24_altermagnet-ligand-spin-split' },
        ]},
        { text: '2026-05-23', collapsed: true, items: [
          { text: "電荷密度波カスケードとフォノン不安定性", link: '/topic/2605/2026-05-23_VSe2-CDW-cascade' },
        ]},
        { text: '2026-05-22', collapsed: true, items: [
          { text: "絶縁体における熱分極効果", link: '/topic/2605/2026-05-22_thermopolarization-flexoelectric' },
        ]},
        { text: '2026-05-20', collapsed: true, items: [
          { text: "タスク適応型物理リザバーコンピューティング", link: '/focus/reservoir/2024-01_task-adaptive-RC' },
          { text: "ニッケレートにおける常圧超伝導", link: '/topic/2605/2026-05-20_nickelate-ambientpressure-SC' },
        ]},
        { text: '2026-05-19', collapsed: true, items: [
          { text: "CALPHADとGATを用いた相図予測", link: '/topic/2605/2026-05-19_calphad-gat-phase-diagram' },
          { text: "積層造形における粒界エンベロープのフェーズフィールド法", link: '/topic/2605/2026-05-19_grain-envelope-phasefield-AM' },
          { text: "電子密度の機械学習予測", link: '/topic/2605/2026-05-19_charge-density-ml-prediction' },
          { text: "WGANを用いたスピン再構築", link: '/topic/2605/2026-05-19_wgan-spin-reconstruction-bkt' },
          { text: "La3Ni2O7の磁気特性と中性子散乱", link: '/topic/2605/2026-05-19_La3Ni2O7-magnetism-neutron' },
          { text: "磁気秩序を示さないギャップレス量子スピン液体", link: '/topic/2605/2026-05-19_3d-bipartite-qsl-trimer' },
        ]},
        { text: '2026-05-18', collapsed: true, items: [
          { text: "ドメイン固有のMLIPによる金属材料の設計", link: '/topic/2605/2026-05-18_domain-specific-MLIP-metals' },
          { text: "分散型マルチエージェント材料科学", link: '/topic/2605/2026-05-18_openaaas-distributed-multiagent-materials' },
          { text: "合成プロトコルを主要設計変数としたAI材料探索", link: '/topic/2605/2026-05-18_beyond-structure' },
        ]},
        { text: '2026-05-17', collapsed: true, items: [
          { text: "LLMによる中性子回折データのリートベルト精密化", link: '/topic/2605/2026-05-17_rongzai-rietveld-llm' },
          { text: "高エントロピー合金における電子密度多様体", link: '/topic/2605/2026-05-17_hea-electron-density-ml' },
          { text: "BCCナノ結晶の塑性を支配する変態媒介双晶", link: '/topic/2605/2026-05-17_bcc-nanocrystal-transformation-twinning' },
          { text: "鉄鋼粒界における軽元素偏析", link: '/topic/2605/2026-05-17_grain-boundary-segregation-DFT-ML' },
          { text: "高エントロピー合金のエネルギー予測におけるグラフ学習", link: '/topic/2605/2026-05-17_HEA-CrysFracGNN' },
          { text: "軟磁性金属二層膜における非相反スピン波", link: '/topic/2605/2026-05-17_nonreciprocal-spinwave-bilayer' },
        ]},
        { text: '2026-05-16', collapsed: true, items: [
          { text: "アモルファス軟磁性合金の高靭性の起源", link: '/focus/FePC/2026-05_FePCCu-ductility' },
          { text: "AIエージェントによる材料記述子の自動設計", link: '/topic/2605/2026-05-16_automat-agentic-descriptor' },
          { text: "二重原子触媒の機械学習予測", link: '/topic/2605/2026-05-16_dual-atom-catalyst-ML' },
          { text: "言語モデルを用いたMLIPの自律開発", link: '/topic/2605/2026-05-16_lang2mlip-autonomous-mlip' },
        ]},
        { text: '2026-05-15', collapsed: true, items: [
          { text: "大規模言語モデルと自律型走査プローブ顕微鏡による仮説検証", link: '/topic/2605/2026-05-15_autonomous-SPM-LLM-hypothesis' },
          { text: "kappa-latによるサロゲートモデルのベンチマーク", link: '/topic/2605/2026-05-15_kappa-lat-surrogate-benchmark' },
        ]},
        { text: '2026-05-14', collapsed: true, items: [
          { text: "GNNによる交替磁性体の自動発見", link: '/topic/2605/2026-05-14_altermagnet-equivariant-gnn' },
          { text: "結晶生成AIの安定性問題", link: '/topic/2605/2026-05-14_CrystalREPA' },
          { text: "非共線性反強磁性体の超高速ダイナミクス", link: '/topic/2605/2026-05-14_noncollinear_afm_ultrafast' },
        ]},
        { text: '2026-05-10', collapsed: true, items: [
          { text: "磁歪と磁気ダンピングの第一原理的解明", link: '/focus/miura/2026-05_magnetostriction-damping' },
          { text: "触媒設計のためのメタ学習", link: '/topic/2605/2026-05-10_meta-legnet-interpretable-catalysis' },
          { text: "原子多極子表現による電気応答と分光スペクトル", link: '/topic/2605/2026-05-10_polarizable-multipole-mlip-spectroscopy' },
          { text: "β-Ga₂O₃/SiC界面の熱境界コンダクタンス", link: '/topic/2605/2026-05-10_NNP-TBC-Ga2O3-SiC' },
          { text: "固体電解質Li₃YCl₆におけるひずみ依存イオン輸送", link: '/topic/2605/2026-05-10_Li3YCl6-strain-ionic-transport' },
        ]},
        { text: '2026-05-09', collapsed: true, items: [
          { text: "多目的ベイズ最適化による電池フォーメーション", link: '/topic/2605/2026-05-09_battery-formation-bayesian' },
          { text: "LLMを用いた材料科学", link: '/topic/2605/2026-05-09_LLM-materials-science' },
          { text: "熱電材料のGNNによる輸送特性予測", link: '/topic/2605/2026-05-09_thermoelectric-GNN-transport' },
          { text: "結晶GNNを用いた共有再帰畳み込みによる材料設計", link: '/topic/2605/2026-05-09_SR-CGCNN' },
          { text: "自己駆動型実験室", link: '/topic/2605/2026-05-09_born-qualified-autonomous-materials' },
          { text: "スピン緩和時間のAI的予測", link: '/topic/2605/2026-05-09_NV-center-spin-dynamics-ML' },
        ]},
        { text: '2026-05-07', collapsed: true, items: [
          { text: "高エントロピー酸化物における軌道・磁気・構造連成相転移", link: '/topic/2605/2026-05-07_HEO-coupled-phase-transitions' },
          { text: "メタダイナミクスを用いた空孔拡散", link: '/topic/2605/2026-05-07_metadynamics-vacancy-diffusion' },
          { text: "シンボリック回帰による材料設計式の発見", link: '/topic/2605/2026-05-07_symbolic-regression-materials' },
        ]},
        { text: '2026-05-06', collapsed: true, items: [
          { text: "LLG方程式のサロゲートモデル", link: '/topic/2605/2026-05-06_llg-surrogate-model' },
          { text: "非相反カーン・ヒリアード方程式", link: '/topic/2605/2026-05-06_nonreciprocal-active-phase' },
          { text: "SrTiO3におけるトポロジカル欠陥と回位", link: '/topic/2605/2026-05-06_dislocation-defects' },
          { text: "アモルファス材料の破壊エネルギー", link: '/topic/2605/2026-05-06_amorphous-fracture-energy-velocity' },
          { text: "ニューラル演算子による磁性コアの鉄損予測", link: '/topic/2605/2026-05-06_magnetic-hysteresis-ml' },
          { text: "MLポテンシャルSevenNetを用いた材料設計", link: '/topic/2605/2026-05-06_sevennet-nano' },
          { text: "拡散モデルによる結晶の逆設計", link: '/topic/2605/2026-05-06_joint-crystal-edesc-diffusion' },
        ]},
        { text: '2026-05-04', collapsed: true, items: [
          { text: "スピン量子ビットの自動調整", link: '/topic/2605/2026-05_spin-qubit-autotuning' },
          { text: "バンドギャップ予測のGNNベンチマーク", link: '/topic/2605/2026-05_bandgap-GNN-benchmark' },
          { text: "強化学習による等価回路モデル自動生成", link: '/topic/2605/2026-05_EIS-RL-AutoREC' },
          { text: "多体電子モデルの新基盤モデル", link: '/topic/2605/2026-05-04_QERNEL-large-electron-model' },
          { text: "ナノインデンテーション押し込みサイズ効果補正", link: '/topic/2605/2026-05-04_nanoindentation-size-correction' },
          { text: "磁壁ダイナミクスと過剰損失", link: '/focus/mbn/2026-05_MBN-DomainWall' },
        ]},
        { text: '2026-05-03', collapsed: true, items: [
          { text: "金属有機構造体(MOF)の多形予測", link: '/topic/2605/2026-05_ZIF-polymorph-ML' },
          { text: "MAX相のLLMによる予測", link: '/topic/2605/2026-05_MAX-phase-LLM' },
          { text: "Transformerを用いたスピンサンプリング", link: '/topic/2605/2026-05_transformer-spin-sampler' },
          { text: "Vicsekモデルを用いたMLによる相転移予測", link: '/topic/2605/2026-05_vicsek-ml-phase' },
        ]},
        { text: '2026-05-02', collapsed: true, items: [
          { text: "交替磁性における量子幾何学", link: '/topic/2605/2026-05_altermagnet-quantum-geometry' },
          { text: "FeSe超伝導体ダイオード", link: '/topic/2605/2026-05_FeSe-superconducting-diode' },
          { text: "モアレ超格子における弾道的エキシトン輸送", link: '/topic/2605/2026-05_moire-ballistic-exciton-transport' },
          { text: "二次元強誘電体の超高速分極スイッチング", link: '/topic/2605/2026-05_sliding-ferroelectric-hBN' },
          { text: "遷移金属ダイカルコゲナイド二層膜の格子熱伝導", link: '/topic/2605/2026-05_TMD-thermal-transport' },
          { text: "光誘起フォノン電流", link: '/topic/2605/2026-05_optical-phonoelectric' },
        ]},
      ]},

      { text: '2026年4月', collapsed: true, items: [
        { text: '2026-04-30', collapsed: true, items: [
          { text: "イットリア安定化正方晶ジルコニアの自己治癒機能", link: '/topic/2604/2026-04_self-healing-ceramic' },
        ]},
        { text: '2026-04-29', collapsed: true, items: [
          { text: "欠陥を含む高エントロピー合金の原子配置", link: '/topic/2604/2026-04_HEA-defect-configuration' },
          { text: "X線光電子回折で見るIrTe₂表面の対称性の破れ", link: '/topic/2604/2026-04_photoelectron-diffraction-IrTe2' },
        ]},
        { text: '2026-04-28', collapsed: true, items: [
          { text: "巨大圧電効果に対する量子イオン揺らぎ", link: '/topic/2604/2026-04_quantum-piezoelectricity' },
          { text: "スピン-格子結合の微視的起源", link: '/topic/2604/2026-04_spin-lattice-coupling' },
          { text: "鉄系化合物への軽元素侵入型添加", link: '/topic/2604/2026-04_LaFeSiH_light_element' },
          { text: "強誘電トポロジカル絶縁体", link: '/topic/2604/2026-04_ferroelectric-topological-insulator' },
        ]},
        { text: '2026-04-27', collapsed: true, items: [
          { text: "アモルファス金属の深層緩和", link: '/topic/2604/2026-04_metallic-glass-deep-relaxation' },
          { text: "シリカガラスの中距離秩序", link: '/topic/2604/2026-04_SRO-MRO-MLIP-glass' },
          { text: "アダプティブ動的モンテカルロ法", link: '/topic/2604/2026-04_adaptive-KMC' },
          { text: "線形応答TDDFTによるFe・Ni・Coのマグノンの分類", link: '/topic/2604/2026-04_first-principles-spin-monte-carlo' },
        ]},
        { text: '2026-04-26', collapsed: true, items: [
          { text: "スライディング強誘電体における2次元分極反転", link: '/topic/2604/2026-04_sliding-ferroelectric-moire-pinning' },
          { text: "長距離相互作用に基づく量子相転移", link: '/topic/2604/2026-04_LR-spin1-nonconformal-criticality' },
        ]},
        { text: '2026-04-25', collapsed: true, items: [
          { text: "アモルファス金属の構造不均一性とせん断バンド制御", link: '/topic/2604/2026-04_metallic-glass-ductility-thermal-history' },
          { text: "Ge-rich GeSbTe相変化合金の微視的メカニズム", link: '/topic/2604/2026-04_GeSbTe-crystallization' },
          { text: "アモルファス粒界コンプレキシオン（偏析層）", link: '/topic/2604/2026-04_amorphous-GB-complexion' },
          { text: "顕微鏡データにおける因果推論", link: '/topic/2604/2026-04_causal-MI' },
        ]},
        { text: '2026-04-24', collapsed: true, items: [
          { text: "水素拡散の第一原理マルチスケール解析", link: '/topic/2604/2026-04_H-diffusion-kMC-Ni' },
        ]},
        { text: '2026-04-22', collapsed: true, items: [
          { text: "オプトメカニカル発信器ネットワーク", link: '/topic/2604/2026-04_optomechanical-neuromorphic-RC' },
        ]},
        { text: '2026-04-20', collapsed: true, items: [
          { text: "マグノン–フォノン結合の第一原理計算", link: '/topic/2604/2026-04_magnon-phonon-coupling' },
          { text: "Ga2O3/SiCヘテロ構造の熱伝導特性", link: '/topic/2604/2026-04_TBC-Ga2O3-SiC' },
          { text: "2次元強誘電体の多状態強誘電相とフォノンモード", link: '/topic/2604/2026-04_NbOI2-multistate-ferroelectric-phonon' },
          { text: "反強磁性体におけるバルクハウゼンジャンプ", link: '/topic/2604/2026-04_AFM-Barkhausen-noise' },
        ]},
        { text: '2026-04-19', collapsed: true, items: [
          { text: "HfO2の強誘電相の第一原理的起源", link: '/topic/2604/2026-04_hafnia-ferroelectric-phases' },
          { text: "アモルファス金属のトポロジカル欠陥", link: '/topic/2604/2026-04_amorphous-metal-topological-defects' },
        ]},
        { text: '2026-04-14', collapsed: true, items: [
          { text: "ツイストvdW磁性体のマジックアングル", link: '/topic/2604/2026-04_twisted-Fe3GeTe2-magic-angle' },
          { text: "スピン-フォノン結合のモード選択性と異常輸送", link: '/topic/2604/2026-04_magnon-phonon-magnetothermal' },
          { text: "鉄系軟磁性材料の粒界と磁気交換相互作用", link: '/topic/2604/2026-04_GB-exchange-soft-magnet' },
          { text: "FeCo超低減衰材料", link: '/topic/2604/2026-04_FeCo-ultralow-damping' },
        ]},
        { text: '2026-04-13', collapsed: true, items: [
          { text: "結晶生成AIとCrystalite", link: '/topic/2604/2026-04_crystal-gen-diffusion-transformer' },
          { text: "粘弾性応答を学習した再帰型ニューラルオペレータ", link: '/topic/2604/2026-04_multiscale-RNO-viscoelastic' },
          { text: "準結晶のナノメカニカル共鳴器", link: '/topic/2604/2026-04_quasicrystal-nanomechanical-resonator' },
          { text: "メモリスタのマルチスケール設計", link: '/topic/2604/2026-04_memristor-multiscale-simulation' },
        ]},
        { text: '2026-04-12', collapsed: true, items: [
          { text: "mMACEを用いた磁性材料のMLIP", link: '/topic/2604/2026-04_mMACE-magnetic-MLIP' },
          { text: "因果推論を用いた強誘電体のスイッチング", link: '/topic/2604/2026-04_causal-ML-ferroelectric-switching' },
          { text: "機械学習ポテンシャルによるアモルファスGSTシミュレーション", link: '/topic/2604/2026-04_amorphous-GST-in-gap-states' },
          { text: "PiNNsによるフェーズフィールドシミュレーションの加速", link: '/topic/2604/2026-04_PF-PINO-phase-field-neural-operator' },
        ]},
        { text: '2026-04-11', collapsed: true, items: [
          { text: "スピン波物理リザバーコンピューティング", link: '/topic/2604/2026-04_spinwave-reservoir-computing-SAF' },
          { text: "行列式量子モンテカルロ法とフェルミオン符号問題", link: '/topic/2604/2026-04_dqmc-dwave-hubbard' },
          { text: "ErTe3における電荷密度波とRaman散乱", link: '/topic/2604/2026-04_ErTe3-CDW-Raman-strain' },
          { text: "ナノグラフェンにおける強磁性近藤効果の実験的発見", link: '/topic/2604/2026-04_ferromagnetic-kondo-nanographene' },
          { text: "二層ニッケル酸化物超伝導体のARPES実験", link: '/topic/2604/2026-04_nickelate-bilayer-arpes' },
          { text: "反転分布なき励起子モット転移", link: '/topic/2604/2026-04_excitonic-mott-transition' },
          { text: "強誘電体の光歪み効果", link: '/topic/2604/2026-04_photostriction-BaTiO3-thermalized-carriers' },
        ]},
        { text: '2026-04-08', collapsed: true, items: [
          { text: "準結晶の電子構造への第一原理アプローチ", link: '/topic/2604/2026-04_quasicrystal-cutproject-DFT' },
          { text: "アモルファス金属の動的非一様性とアバランシェ", link: '/topic/2604/2026-04_amorphous-metal-dynamical-heterogeneity-avalanche' },
        ]},
        { text: '2026-04-06', collapsed: true, items: [
          { text: "弾性カロリック効果を持つホイスラー合金", link: '/topic/2604/2026-04_elastocaloric-Heusler-record' },
          { text: "スピンアイスにおける温度ゼロKエントロピー", link: '/topic/2604/2026-04_spin-ice-zero-point-entropy' },
          { text: "電気熱量材料の極性フラストレーション", link: '/topic/2604/2026-04_electrocaloric-polar-frustration' },
          { text: "MACEを用いた電気静力学設計空間", link: '/topic/2604/2026-04_MACE-electrostatics-design-space' },
        ]},
        { text: '2026-04-04', collapsed: true, items: [
          { text: "量子モンテカルロで迫るもつれの物理", link: '/topic/2604/2026-04_QMC-symmetry-resolved-entanglement' },
          { text: "生成AIが非晶質構造解析の逆問題に挑む", link: '/topic/2604/2026-04_PDF-amorphous-GLASS' },
        ]},
        { text: '2026-04-02', collapsed: true, items: [
          { text: "多主元素合金における空孔媒介拡散の第一原理的計算", link: '/topic/2604/2026-04_MPEA-vacancy-diffusion-eLCE-KMC' },
        ]},
        { text: '2026-04-01', collapsed: true, items: [
          { text: "MLアシスト格子モンテカルロ計算", link: '/topic/2604/2026-04_HEA-lattice-MC-chemical-order' },
          { text: "粒界における自己ピンニングのKMCシミュレーション", link: '/topic/2604/2026-04_grain-boundary-self-pinning-KMC' },
          { text: "GST系相変化材料のアモルファス緩和と結晶化機構", link: '/topic/2604/2026-04_GST-beta-relaxation-percolation' },
          { text: "DMFTとサロゲートモデルを用いた電子構造の予測", link: '/topic/2604/2026-04_DMFT-NN-surrogate' },
          { text: "PINNsによるナノスケール熱輸送", link: '/topic/2604/2026-04_PINNs-phonon-BTE' },
          { text: "NEB法を用いた結晶相転移解析", link: '/topic/2604/2026-04_NEB-crystal-phase-transition' },
        ]},
      ]},

      { text: '2026年3月', collapsed: true, items: [
        { text: '2026-03-31', collapsed: true, items: [
          { text: "XMCDによる交替磁性体の研究", link: '/topic/2603/2026-03_XMCD-altermagnetism' },
          { text: "円偏光RIXSによるカイラルフォノン", link: '/topic/2603/2026-03_RIXS-chiral-phonon-BaTiO3' },
          { text: "超強束縛励起子の時間分解ARPES", link: '/topic/2603/2026-03_CrSBr-trARPES-exciton' },
          { text: "スピン超固体相における巨大磁気熱量効果", link: '/topic/2603/2026-03_metallic-spin-supersolid-MCE' },
          { text: "自己修復ビトリマー", link: '/topic/2603/2026-03_self-healing-vitrimer' },
        ]},
        { text: '2026-03-29', collapsed: true, items: [
          { text: "フォノン熱ホール効果と電荷プール", link: '/topic/2603/2026-03_phonon-thermal-Hall-charge-puddle' },
          { text: "超伝導ダイオード効果", link: '/topic/2603/2026-03_superconducting-diode-effect' },
          { text: "カゴメ強磁性体Fe3Sn2における圧力下磁気相図", link: '/topic/2603/2026-03_kagome-Fe3Sn2-pressure' },
          { text: "クラスターモット絶縁体における次元依存性", link: '/topic/2603/2026-03_Nb3Cl8-Mott-exciton-dimension' },
          { text: "ナノ結晶のゆらぎダイナミクス", link: '/topic/2603/2026-03_liquid-cell-TEM-nanocrystal-dynamics' },
          { text: "軌道交替磁性体の電子構造", link: '/topic/2603/2026-03_orbital-order-altermagnet-2D' },
          { text: "反転対称性の工学的破れと非線形光誘起電流", link: '/topic/2603/2026-03_nonlinear-photocurrent-Bi2Se3' },
        ]},
        { text: '2026-03-28', collapsed: true, items: [
          { text: "交替磁性体CrSbの平坦バンドとスピン・フォノン結合", link: '/topic/2603/2026-03_altermagnet-CrSb-flatband' },
          { text: "強誘電体の高速光応答", link: '/topic/2603/2026-03_BaTiO3-ultrafast-carrier' },
          { text: "La₃Ni₂O₇における電荷秩序", link: '/topic/2603/2026-03_La3Ni2O7-charge-order' },
          { text: "酸化物異質構造における電荷移転", link: '/topic/2603/2026-03_oxide-heterostructure-charge-transfer' },
        ]},
      ]},
    ],

    busseiLinks: [
      { icon: 'x', link: 'https://x.com/antimeron' },
      { icon: 'github', link: 'https://github.com/rd070672/review.bussei' }
    ],
  },

  // https://vitepress.dev/guide/extending-default-theme#overriding-internal-components
  vite: {
    resolve: {
      alias: [
        {
          find: /^.*\/VPHome\.vue$/,
          replacement: fileURLToPath(
            new URL('./theme/components/VPHome.vue', import.meta.url)
          )
        },
        {
          find: /^.*\/VPNavBarHamburger\.vue$/,
          replacement: fileURLToPath(
            new URL('./theme/components/VPNavBarHamburger.vue', import.meta.url)
          )
        }

      ]
    },
    ssr: {
      noExternal: ['katex']
    }
  }
}))
