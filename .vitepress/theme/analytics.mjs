// One copy per independent VitePress deployment. Use the existing GTM Google tag.
export function analyticsScript(origin) {
  return String.raw`(function(w,d){
    if (w.location.origin !== ` + JSON.stringify(new URL(origin).origin) + String.raw` || d.getElementById('bussei-gtm')) return;
    try { if (/(?:^|;\s*)bussei_analytics_exclude=1(?:;|$)/.test(d.cookie)) return; } catch {}
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});
    var tag = d.createElement('script');
    tag.id = 'bussei-gtm';
    tag.async = true;
    tag.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-M9BP5Z66';
    d.head.appendChild(tag);

    const sites={'bussei.jp':'portal','review.bussei.jp':'review','notes.bussei.jp':'notes',
                 'tools.bussei.jp':'tools','ai.bussei.jp':'ai','jobs.bussei.jp':'jobs',
                 'features.bussei.jp':'features','llm.bussei.jp':'llm','statics.bussei.jp':'statics'};
    const site=sites[location.hostname];
    function gtag(){w.dataLayer.push(arguments)}
    function emit(name){
      gtag('event',name.startsWith('event:')?name.slice(6):'bs_'+name,{send_to:'G-Z2W81MLMKJ',page_location:location.origin+location.pathname});
    }
    const actions=new Set(['simulation_start','simulation_complete','simulation_error','simulation_cancel','simulation_unconverged','file_upload','favorite_add','favorite_remove','preset_select','csv_download','image_download','data_download']);
    w.addEventListener('bussei:metric',e=>{
      if(actions.has(e.detail))emit('event:'+e.detail)
    });
    let searchTimer, input;
    function search(){
      clearTimeout(searchTimer);
      if(!input||!input.value.trim())return;
      emit('event:site_search');
      if(d.querySelector('.VPLocalSearchBox .no-results'))emit('event:search_no_result');
      input=null;
    }
    d.addEventListener('input',e=>{
      if(!e.isTrusted||e.isComposing||!e.target.matches('#localsearch-input'))return;
      input=e.target;clearTimeout(searchTimer);searchTimer=setTimeout(search,900)
    },true);
    d.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&e.target===input)search()},true);
    let path, seen;
    function checkRoute(){
      if(path!==location.pathname){path=location.pathname;seen=new Set();if(site)emit('view_'+site)}
    }
    checkRoute();
    w.addEventListener('popstate',checkRoute);
    if(w.navigation)w.navigation.addEventListener('currententrychange',checkRoute);
    else new MutationObserver(checkRoute).observe(d.head,{childList:true,subtree:true});
    function once(name){
      checkRoute();
      if(!seen.has(name)){seen.add(name);emit(name)}
    }
    function isTool(el){
      const slug=location.pathname.replace(/^\/en\//,'/').replace(/\.html$/,'').replace(/\/$/,'');
      return (site==='tools' && /^\/tools\/[^/]+/.test(slug) || site==='ai' && /^\/[\w-]+$/.test(slug) && !/^\/(index|privacy|about)$/.test(slug))
        && el.closest('main,.VPContent,#VPContent') && !el.closest('nav,header,footer,.VPNav,.VPSidebar,.VPLocalSearchBox');
    }
    d.addEventListener('click',function(e){
      if(!e.isTrusted || !(e.target instanceof Element)) return;
      const el=e.target.closest('a,button,[data-bs-run],[data-bs-export]');
      if(!el) return;
      if(el.closest('.bussei-language,.language')||el.matches('a[hreflang]'))emit('event:language_switch');
      if(el.matches('[data-bs-preset],.examples button'))emit('event:preset_select');
      if(el.hasAttribute('download') || el.hasAttribute('data-bs-export')){
        if(isTool(el))once('interact');
        if(el.hasAttribute('download'))emit('event:'+(/\.csv$/i.test(el.download)?'csv_download':/\.(png|svg|webp|jpg)$/i.test(el.download)?'image_download':'data_download'));
        emit('export');return
      }
      if(el.matches('a[href]')){
        let url;
        try{url=new URL(el.href,location.href)}catch{return}
        if(!/^https?:$/.test(url.protocol)) return;
        const dest=sites[url.hostname];
        if(dest) {
          if(dest!==site) emit('to_'+dest);
          else if(url.pathname!==location.pathname) emit('internal');
          else return;
        } else if(/(^|\.)(amazon\.co\.jp|amazon\.com|amzn\.to|a\.co)$/.test(url.hostname)) emit('event:affiliate_click');
        else if(/(^|\.)(doi\.org|arxiv\.org|pubmed\.ncbi\.nlm\.nih\.gov)$/.test(url.hostname)) emit('event:paper_click');
        else emit('external');
        emit('link');
      } else if(isTool(el)){
        once('interact');
        if(el.hasAttribute('data-bs-run')) emit('run');
      }
    },true);
    d.addEventListener('change',function(e){
      if(e.isTrusted && e.target instanceof Element && e.target.matches('input,select,textarea') && isTool(e.target)&&e.target.type!=='file'){once('interact');emit('event:parameter_change')}
    },true);
    let scheduled=false;
    w.addEventListener('scroll',function(){
      if(scheduled || scrollY<=0) return;
      scheduled=true;
      const current=location.pathname;
      requestAnimationFrame(function(){
        scheduled=false;
        if(current!==location.pathname || scrollY<=0) return;
        const percent=100*(scrollY+innerHeight)/d.documentElement.scrollHeight;
        for(const level of [25,50,75,90]) if(percent>=level) once('depth_'+level);
      });
    },{passive:true});
  })(window,document);`
}
