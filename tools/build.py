#!/usr/bin/env python3
"""把 recipes/*.json 整理標點、檢查格式，打包成 data/recipes.js。新增或修改食譜後執行。"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CJK = '[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]'
FULL = {',': '，', ';': '；', ':': '：', '?': '？', '!': '！', '(': '（', ')': '）'}
rep = lambda m: FULL[m.group(0)]


def punct(s):
    for _ in range(3):
        s = re.sub('(?<=%s)[,;:?!()]' % CJK, rep, s)
        s = re.sub('[,;:?!(](?=%s)' % CJK, rep, s)
    return s


def walk(v):
    if isinstance(v, str):
        return punct(v)
    if isinstance(v, list):
        return [walk(x) for x in v]
    if isinstance(v, dict):
        return {k: (x if k in ('image', 'source') else walk(x)) for k, x in v.items()}
    return v


def main():
    cats = re.findall(r"'([^']+)'", re.search(r'categories:\s*\[(.*?)\]', (ROOT / 'data/site.js').read_text('utf-8'), re.S).group(1))
    site = (ROOT / 'data/site.js').read_text('utf-8')
    subs = {k: re.findall(r"'([^']+)'", v) for k, v in re.findall(r"'([^']+)':\s*\[(.*?)\]", re.search(r'subs:\s*\{(.*?)\}', site, re.S).group(1))}
    out, errors = [], []
    for f in sorted((ROOT / 'recipes').glob('*.json')):
        try:
            raw = json.loads(f.read_text('utf-8'))
        except json.JSONDecodeError as e:
            errors.append(f'{f.name}: JSON 格式錯誤 {e}')
            continue
        r = walk(raw)
        if r != raw:
            f.write_text(json.dumps(r, ensure_ascii=False, indent=2) + '\n', 'utf-8')
        err = lambda msg: errors.append(f'{f.name}: {msg}')
        if not re.fullmatch(r'[a-z0-9-]+', f.stem):
            err('檔名只能用小寫英文、數字、連字號')
        for k in ('title', 'category') if r.get('draft') else ('title', 'category', 'ingredients', 'steps'):
            if not r.get(k):
                err(f'缺少 {k}')
        if r.get('category') and r['category'] not in cats:
            err(f"分類「{r['category']}」不在 data/site.js 的 categories 裡")
        if r.get('sub') and r['sub'] not in subs.get(r.get('category'), []):
            err(f"細項「{r['sub']}」不在 data/site.js 的 subs 裡")
        for g in r.get('ingredients') or []:
            for it in g.get('items') or []:
                if not it.get('name'):
                    err('有食材缺少 name')
        for k in ('image', 'source'):
            if r.get(k) and not (ROOT / r[k]).exists():
                err(f'找不到圖片 {r[k]}')
        out.append({'id': f.stem, **r})
    if errors:
        print('\n'.join(errors))
        sys.exit(1)
    out.sort(key=lambda r: (cats.index(r['category']), r['id']))
    (ROOT / 'data/recipes.js').write_text(
        '// 自動產生，請勿手改。來源是 recipes/*.json，用 python3 tools/build.py 重建\n'
        'window.RECIPES = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n', 'utf-8')
    print(f'OK：{len(out)} 道食譜')


main()
