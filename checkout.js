// Dropfit 결제창 (Paddle Billing, 오버레이 한 페이지)
// - Paddle.js는 가격 칸이 화면 가까이 올 때만 불러옵니다. 첫 화면은 지금처럼 가볍게 둡니다.
// - 금액은 Paddle이 돌려주는 formattedTotals만 그대로 씁니다. 계산·다시 꾸미기를 하지 않습니다.
// - 판매 중(stage 'open')일 때만 window.DropfitCheckout.open({ locale, from })·ready()를 만들고 'dropfit:checkout' 이벤트를 보냅니다.
// - 결제가 끝나면 document에 'dropfit:paid' 이벤트를 보냅니다. 받는 쪽이 preventDefault()하면 결제창을 닫습니다.
(function () {
  'use strict';
  var C = window.DROPFIT_PADDLE || {};
  if (!C.environment || !C.token || !C.priceId) {
    console.error('[Dropfit] paddle-config.js의 environment·token·priceId가 비어 있어 결제를 켜지 않습니다.');
    return;
  }
  if (C.environment !== 'sandbox' && C.environment !== 'production') {
    console.error('[Dropfit] paddle-config.js의 environment는 sandbox 또는 production이어야 합니다.');
    return;
  }

  // 친구 소개 결제 혜택(11/30 정훈): ?from=p-<8자>로 들어오면 이 브라우저에 그 태그만 7일 기억한다(개인정보 없음).
  // 친구가 Dropfit을 받아 써 본 뒤 앱의 'Pro 구입'(?from=app)으로 와도 개인 결제창에 소개 태그를 넘긴다. 팀 결제에는 붙이지 않는다
  var REF_KEY = 'dropfit-ref', REF_DAYS = 7;
  try {
    var ref0 = (new URLSearchParams(location.search).get('from') || '').toLowerCase();
    if (/^p-[a-z0-9]{8}$/.test(ref0)) localStorage.setItem(REF_KEY, ref0 + ' ' + Date.now());
  } catch (e) {}
  // 앰배서더 리워드(12/3 정훈): ?from=uni-…/amb-…(12자)로 들어오면 이 브라우저에 그 태그만 14일 기억한다(개인정보 없음).
  // 친구가 링크로 들어와 내려받고 7일 체험 뒤 앱의 'Pro 구입'(?from=app)으로 사도 앰배서더 태그를 넘긴다. 친구 소개(p-) 태그가 있으면 그쪽이 먼저
  var AMB_KEY = 'dropfit-amb', AMB_DAYS = 14, AMB_RE = /^(uni|amb)-[a-z0-9-]{2,8}$/;
  try {
    var amb0 = (new URLSearchParams(location.search).get('from') || '').toLowerCase();
    if (AMB_RE.test(amb0)) localStorage.setItem(AMB_KEY, amb0 + ' ' + Date.now());
  } catch (e) {}
  function ambTag() {
    try {
      var v = (localStorage.getItem(AMB_KEY) || '').split(' ');
      if (AMB_RE.test(v[0]) && Date.now() - Number(v[1]) < AMB_DAYS * 864e5) return v[0];
    } catch (e) {}
    return '';
  }
  function refTag() {
    try {
      var v = (localStorage.getItem(REF_KEY) || '').split(' ');
      if (/^p-[a-z0-9]{8}$/.test(v[0]) && Date.now() - Number(v[1]) < REF_DAYS * 864e5) return v[0];
    } catch (e) {}
    return '';
  }

  var SRC = 'https://cdn.paddle.com/paddle/v2/paddle.js';
  var loading = null;

  function discountOn() {
    var end = Date.parse(C.discountEnds || '');
    return !!C.discountId && !isNaN(end) && Date.now() < end;
  }

  // 나라별 기념가(11/25 정훈): 정액 할인은 통화마다 따로 있다(Paddle은 할인 통화와 결제 통화가 같아야 붙음).
  // 방문자 통화는 첫 가격 미리보기가 알려 준다. 표(discountByCurrency)에 없는 통화는 기존 정률 할인(discountId)을 쓴다.
  var currency = '';
  function discountFor() { return ((C.discountByCurrency || {})[currency]) || C.discountId; }

  function load() {
    if (loading) return loading;
    loading = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = SRC; s.async = true;
      s.onload = function () {
        try {
          if (C.environment === 'sandbox') window.Paddle.Environment.set('sandbox');
          window.Paddle.Initialize({ token: C.token, eventCallback: onEvent });
          resolve(window.Paddle);
        } catch (e) { reject(e); }
      };
      s.onerror = function () { reject(new Error('Paddle.js를 불러올 수 없습니다.')); };
      document.head.appendChild(s);
    });
    loading.catch(function (e) { console.error('[Dropfit]', e); loading = null; });
    return loading;
  }

  // plan: 'pro'(기본, 1석) 또는 C.plans에 있는 팀 요금제('team5'·'team10'). 출시 기념 할인은 'pro'에만 붙습니다.
  function priceOf(plan) { return plan && plan !== 'pro' ? (C.plans || {})[plan] : C.priceId; }
  function items(plan) { return [{ priceId: priceOf(plan), quantity: 1 }]; }

  function totalOf(r) {
    var li = r && r.data && r.data.details && r.data.details.lineItems && r.data.details.lineItems[0];
    return li && li.formattedTotals ? li.formattedTotals.total : '';
  }

  // 정가 줄(pro-regular)은 할인 없이 한 번 더 물어본 total(부가세 포함)입니다. subtotal은 세금을 뺀 값(₩13,545)이라 쓰지 않습니다.
  // 할인 없는 미리보기로 정가와 방문자 통화를 먼저 받고, 그 통화의 할인으로 한 번 더 묻는다.
  function regular() {
    return window.Paddle.PricePreview({ items: items() }).then(function (r) {
      if (r && r.data && r.data.currencyCode) currency = r.data.currencyCode;
      return r;
    });
  }
  function showPrice() {
    var on = discountOn();
    // 한국 등 표에 없는 통화는 지금처럼 두 번을 함께 묻는다. 표에 있는 통화(USD·JPY)만 그 통화 할인으로 한 번 더 묻는다.
    return Promise.all([
      on ? window.Paddle.PricePreview({ items: items(), discountId: C.discountId }) : null,
      regular()
    ]).then(function (rs) {
      if (!on) return [rs[1], null];
      if (discountFor() === C.discountId) return rs;
      return window.Paddle.PricePreview({ items: items(), discountId: discountFor() }).then(function (r) { return [r, rs[1]]; });
    }).then(function (rs) {
      var now = totalOf(rs[0]);
      if (!now) return;
      fill('pro', now);
      if (on) fill('pro-regular', totalOf(rs[1]));
      document.documentElement.setAttribute('data-price-ready', '');
    }).catch(function (e) { console.error('[Dropfit] 가격을 불러올 수 없습니다.', e); })
      .then(function () {
        Object.keys(C.plans || {}).forEach(function (k) {
          if (!C.plans[k] || !document.querySelector('[data-price="' + k + '"]')) return;
          window.Paddle.PricePreview({ items: items(k) }).then(function (r) {
            var li = r && r.data && r.data.details && r.data.details.lineItems && r.data.details.lineItems[0];
            if (li && li.formattedTotals) fill(k, li.formattedTotals.total);
          }).catch(function (e) { console.error('[Dropfit] ' + k + ' 가격을 불러올 수 없습니다.', e); });
        });
      });
  }

  function fill(key, text) {
    if (!text) return;
    document.querySelectorAll('[data-price="' + key + '"]').forEach(function (el) { el.textContent = text; });
  }

  function onEvent(ev) {
    if (!ev || ev.name !== 'checkout.completed') return;
    var detail = { transactionId: ev.data && ev.data.transaction_id, email: ev.data && ev.data.customer && ev.data.customer.email };
    var e = new CustomEvent('dropfit:paid', { detail: detail, cancelable: true });
    if (!document.dispatchEvent(e)) { try { window.Paddle.Checkout.close(); } catch (x) {} }
  }

  // 가격 칸이 화면 600px 안으로 들어오면 불러옵니다.
  function watch() {
    // 가격 칸을 모두 지켜본다(2027-01-01): 기념가가 끝나 첫 칸(기념가)이 숨자 화면에 들어오지 않아 가격을 못 불러왔다.
    var targets = document.querySelectorAll('[data-price]');
    if (!targets.length) return;
    if (!('IntersectionObserver' in window)) { load().then(showPrice); return; }
    var io = new IntersectionObserver(function (es) {
      if (es.some(function (x) { return x.isIntersecting; })) { io.disconnect(); load().then(showPrice); }
    }, { rootMargin: '600px 0px' });
    Array.prototype.forEach.call(targets, function (t) { io.observe(t); });
  }

  if (C.stage === 'open') {
    window.DropfitCheckout = {
      open: function (opts) {
        opts = opts || {};
        var plan = opts.plan || 'pro';
        if (!priceOf(plan)) return Promise.reject(new Error('[Dropfit] ' + plan + ' 가격 ID가 paddle-config.js에 없습니다.'));
        return load().then(function (P) {
          return plan === 'pro' && discountOn() && !currency ? regular().then(function () { return P; }, function () { return P; }) : P;
        }).then(function (P) {
          var from = String(opts.from || ''), ref = plan === 'pro' ? refTag() : '';
          if (ref && from.indexOf(ref) < 0) from = (opts.locale === 'en' ? 'en-' : opts.locale === 'ja' ? 'ja-' : '') + ref;
          var amb = plan === 'pro' && !ref ? ambTag() : '';
          if (amb && from.indexOf(amb) < 0) from = (opts.locale === 'en' ? 'en-' : opts.locale === 'ja' ? 'ja-' : '') + amb;
          var o = {
            items: items(plan),
            customData: { from: from.slice(0, 20) },
            settings: { displayMode: 'overlay', variant: 'one-page', locale: opts.locale || 'ko' }
          };
          if (plan === 'pro' && discountOn()) o.discountId = discountFor();
          // 팀 기념가(11/30): 원화 결제창일 때만 팀 할인을 붙인다(정액 할인은 통화가 같아야 붙음). 통화는 그 팀 가격 미리보기로 확인
          var td = plan !== 'pro' && discountOn() && (C.teamDiscount || {})[plan];
          if (!td) { P.Checkout.open(o); return; }
          return P.PricePreview({ items: o.items }).then(function (r) {
            if (r && r.data && r.data.currencyCode === 'KRW') o.discountId = td;
          }, function () {}).then(function () { P.Checkout.open(o); });
        });
      },
      // Paddle.js를 불러 결제창을 열 준비가 되면 풀립니다(/pro처럼 들어오자마자 여는 페이지용)
      ready: function () { return load().then(function () {}); }
    };
    document.dispatchEvent(new CustomEvent('dropfit:checkout'));
  }

  // 구매 버튼([data-buy])에 마우스·손가락·키보드가 닿으면 바로 불러 둡니다. 누르는 순간 창이 뜨도록.
  function warm(e) {
    var t = e.target;
    if (t && t.closest && t.closest('[data-buy]')) load();
  }
  if (C.stage === 'open') {
    ['pointerover', 'touchstart', 'focusin'].forEach(function (n) { document.addEventListener(n, warm, { passive: true }); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
})();
