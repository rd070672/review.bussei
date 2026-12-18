// 5サイト共通。GA4 の送信先は GTM で一元管理し、gtag.js は別途挿入しない。
// ページ遷移の計測は GA4 拡張計測の履歴変更を使用する。
export function analyticsScript(origin) {
  return `(function(w,d){
    if (w.location.origin !== ${JSON.stringify(new URL(origin).origin)} || d.getElementById('bussei-gtm')) return;
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});
    var tag = d.createElement('script');
    tag.id = 'bussei-gtm';
    tag.async = true;
    tag.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-M9BP5Z66';
    d.head.appendChild(tag);
  })(window,document);`
}
