#!/usr/bin/env python3
"""랜딩 위쪽 시연(demo.js, 한·영·일)에 2.0 새 기능 세 장면을 기본 장면 뒤에 붙인다.
장면·글자는 앱 첫 실행 영상(Dropfit Support/intro/make_intro.py NEWS '2.0', 빌드 54)과 같다.
정훈 님 2026-12-02 22:53 KST '이거 넣어야지 랜딩 페이지도 최신으로'."""
import json, pathlib, sys

ROOT = pathlib.Path(sys.argv[1])

def news(ring, sub, wm, zp):
    return {'ring': ring, 'items': [
        dict(k='sub', slot=5, fmt='JPG', count=24, **sub),
        dict(k='wm', slot=2, fmt='HEIC', count=1, **wm),
        dict(k='zip', slot=3, fmt='JPG', count=1, **zp)]}

NEWS = {
    'ko': news(['PDF', 'PNG', '워터마크', '용량 줄이기', '자르기', 'JPG'],
               dict(t='하위 폴더까지 변환', pill='JPG로 변환 · 하위 폴더 3개',
                    a='행사<small>하위 폴더 3개</small>', b='행사 (JPG)<small>하위 폴더 3개 그대로</small>'),
               dict(t='워터마크', pill='워터마크 넣기', a='바다.heic', b='바다 (워터마크).heic'),
               dict(t='새 칸 배치', pill='1MB 이하로 줄이기', a='상품.heic<small>4.2MB</small>', b='상품.jpg<small>1MB 이하</small>')),
    'en': news(['PDF', 'PNG', 'Watermark', 'Compress', 'Crop', 'JPG'],
               dict(t='Subfolders too', pill='Convert to JPG · 3 subfolders',
                    a='Event<small>3 subfolders</small>', b='Event (JPG)<small>Same 3 subfolders</small>'),
               dict(t='Watermark', pill='Add watermark', a='Sea.heic', b='Sea (Watermark).heic'),
               dict(t='New slots', pill='Compress to under 1MB', a='Product.heic<small>4.2 MB</small>', b='Product.jpg<small>Under 1 MB</small>')),
    'ja': news(['PDF', 'PNG', '透かし', '圧縮', '切り抜き', 'JPG'],
               dict(t='サブフォルダまで変換', pill='JPGに変換・サブフォルダ3個',
                    a='イベント<small>サブフォルダ3個</small>', b='イベント (JPG)<small>サブフォルダ3個そのまま</small>'),
               dict(t='透かし', pill='透かしを入れる', a='海.heic', b='海 (透かし).heic'),
               dict(t='新しいスロット', pill='1MB以下に圧縮', a='商品.heic<small>4.2MB</small>', b='商品.jpg<small>1MB以下</small>')),
}
FILES = {'ko': 'demo.js', 'en': 'en/demo.js', 'ja': 'ja/demo.js'}

NEWS_JS = """
      // 2.0 새 기능 장면(빌드 54 첫 실행 영상과 같음): 기본 장면 뒤에 붙이고 마지막은 처음과 같은 빈 화면
      var FN = %s;
      var fps = FN.items.map(function (n, i) { var p = panel(6 + i, FN.ring, null, true); p.pill = n.pill; p.app.fmtName = n.fmt; return p; });
      panel(6 + fps.length);   // 처음과 같은 빈 화면"""

PLAY_JS = """      FN.items.forEach(function (n, i) {
        var pn = fps[i], L = { x: pn.c.x - X, y: pn.c.y + 30 }, R = { x: pn.c.x + X, y: pn.c.y + 30 };
        var a = n.k === 'sub' ? { name: n.a, folder: true, pos: L } : { name: n.a, photo: n.k === 'wm' ? 'p0' : 'p1', pos: L };
        var b = n.k === 'sub' ? { name: n.b, folder: true, pos: R } : { name: n.b, photo: n.k === 'wm' ? 'p0 wm' : 'p1', pos: R };
        scene(pn, [a], [b], n.slot, -1, n.count, n.k === 'sub', false, false, null, n.fmt);
        next();
      });
      sc.forEach(st.add, st);"""


def sub1(s, a, b, f):
    if s.count(a) != 1:
        sys.exit('✗ %s: 고칠 곳 %d곳 (%s)' % (f, s.count(a), a[:50]))
    return s.replace(a, b)


for lang, f in FILES.items():
    p = ROOT / f
    s = p.read_text()
    n = NEWS[lang]
    caps_line = next(l for l in s.splitlines() if l.strip().startswith('var CAPS = ['))
    s = sub1(s, caps_line, caps_line.rstrip(';') + '.concat(' + json.dumps([i['t'] for i in n['items']], ensure_ascii=False) + ');', f)
    s = sub1(s, '      function scene(pn, items, outs, fmt, disabled, count, folder, sub, crop, pre) {',
             '      function scene(pn, items, outs, fmt, disabled, count, folder, sub, crop, pre, fname) {', f)
    s = sub1(s, '    if (idx >= 0) o.hlText.to(t, FORMATS[idx][0]);',
             '    if (idx >= 0) o.hlText.to(t, this.fmtName || FORMATS[idx][0]);', f)
    s = sub1(s, 'app.drop(th + 0.65, FORMATS[fmt][0], count, outs.length);',
             'app.drop(th + 0.65, fname || FORMATS[fmt][0], count, outs.length);', f)
    s = sub1(s, '      panel(6);   // 처음과 같은 빈 화면', NEWS_JS.strip('\n') % json.dumps(n, ensure_ascii=False), f)
    s = sub1(s, '      sc.forEach(st.add, st);', PLAY_JS, f)
    p.write_text(s)
    print('✓', f)
