// One copy per independent VitePress deployment. Use the existing GTM Google tag.
export function analyticsScript(origin) {
  return String.raw`(function(w,d){
    if (w.location.origin !== ` + JSON.stringify(new URL(origin).origin) + String.raw` || d.getElementById('bussei-gtm')) return;
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});
    var tag = d.createElement('script');
    tag.id = 'bussei-gtm';
    tag.async = true;
    tag.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-M9BP5Z66';
    d.head.appendChild(tag);

    const sites={'bussei.jp':'portal','review.bussei.jp':'review','notes.bussei.jp':'notes',
                 'tools.bussei.jp':'tools','ai.bussei.jp':'ai','jobs.bussei.jp':'jobs',
                 'llm.bussei.jp':'llm','statics.bussei.jp':'statics'};
    const site=sites[location.hostname];
    function gtag(){w.dataLayer.push(arguments)}
    function emit(name){
      gtag('event','bs_'+name,{send_to:'G-Z2W81MLMKJ',page_location:location.origin+location.pathname});
    }
    let path, seen;
    function checkRoute(){
      if(path!==location.pathname){path=location.pathname;seen=new Set()}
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
      if(el.hasAttribute('download') || el.hasAttribute('data-bs-export')){
        if(isTool(el))once('interact');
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
        } else if(/(^|\.)(amazon\.co\.jp|amazon\.com|amzn\.to|a\.co)$/.test(url.hostname)) emit('book');
        else if(/(^|\.)(doi\.org|arxiv\.org|pubmed\.ncbi\.nlm\.nih\.gov)$/.test(url.hostname)) emit('paper');
        else emit('external');
        emit('link');
      } else if(isTool(el)){
        once('interact');
        if(el.hasAttribute('data-bs-run')) emit('run');
      }
    },true);
    d.addEventListener('change',function(e){
      if(e.isTrusted && e.target instanceof Element && e.target.matches('input,select,textarea') && isTool(e.target)) once('interact');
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
