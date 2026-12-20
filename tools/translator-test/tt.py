#!/usr/bin/env python3
"""Accuracy test for the Hy-MT translators (run by .github/workflows/translator-test.yml, not part of the app).

  tt.py prep  out/                 FLEURS sentences (text test) and the Japanese clips for the full chain
  tt.py asr   out/                 Japanese clips: Whisper Large-v3 Turbo writes them down, Whisper Small translates them itself
  tt.py mt    out/ hymt3|hymt2     the translator on the text test, the songs and the chain (Turbo's words)
  tt.py score out/                 COMET (wmt22-comet-da) and chrF++ for everything, summary.json + summary.md

Prompts and batching copy the app (src/vocal-separator/06, hyTranslate): one sentence per conversation for the text test;
for songs and captions, batches of up to 8 lines (under 480 characters) with a line-count check and a one-line-at-a-time fallback.
"""
import csv
import io
import json
import os
import re
import sys
import tarfile
import time

FLEURS = {'ja': 'ja_jp', 'es': 'es_419', 'fr': 'fr_fr', 'ko': 'ko_kr', 'zh': 'cmn_hans_cn', 'de': 'de_de'}
COUNT = {'ja': 120, 'es': 30, 'fr': 30, 'ko': 30, 'zh': 30, 'de': 30}
CHAIN_N = 60
HERE = os.path.dirname(os.path.abspath(__file__))


def tsv(lang_dir, split):
    from huggingface_hub import hf_hub_download
    p = hf_hub_download('google/fleurs', 'data/%s/%s.tsv' % (lang_dir, split), repo_type='dataset')
    rows = []
    with open(p, encoding='utf-8') as f:
        for r in csv.reader(f, delimiter='\t', quoting=csv.QUOTE_NONE):
            if len(r) >= 3:
                rows.append({'id': r[0], 'file': r[1], 'text': r[2]})
    return rows


def prep(out):
    os.makedirs(out, exist_ok=True)
    en = {}
    for split in ('dev', 'test', 'train'):
        for r in tsv('en_us', split):
            en.setdefault(r['id'], r['text'])
    items, chain = [], []
    for lang, d in FLEURS.items():
        seen = {}
        for r in tsv(d, 'dev'):
            if r['id'] in en and r['id'] not in seen:
                seen[r['id']] = r
        picked = sorted(seen.values(), key=lambda r: int(r['id']))[:COUNT[lang]]
        for r in picked:
            items.append({'set': 'fleurs', 'lang': lang, 'id': r['id'], 'src': r['text'], 'ref': en[r['id']]})
        if lang == 'ja':
            chain = [{'id': r['id'], 'file': r['file'], 'src': r['text'], 'ref': en[r['id']]} for r in picked[:CHAIN_N]]
    songs = json.load(open(os.path.join(HERE, 'songs.json'), encoding='utf-8'))['songs']
    for s in songs:
        for k, (a, b) in enumerate(s['lines']):
            items.append({'set': 'song', 'lang': s['lang'], 'id': '%s/%d' % (s['title'], k), 'song': s['title'], 'src': a, 'ref': b})
    json.dump(items, open(os.path.join(out, 'items.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    json.dump(chain, open(os.path.join(out, 'chain.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print(len(items), 'items,', len(chain), 'chain clips')


def asr(out):
    import numpy as np
    import soundfile as sf
    import torch
    from huggingface_hub import hf_hub_download
    from transformers import pipeline
    chain = json.load(open(os.path.join(out, 'chain.json'), encoding='utf-8'))
    want = {c['file'] for c in chain}
    tgz = hf_hub_download('google/fleurs', 'data/ja_jp/audio/dev.tar.gz', repo_type='dataset')
    audio = {}
    with tarfile.open(tgz) as t:
        for m in t:
            name = os.path.basename(m.name)
            if name in want:
                x, sr = sf.read(io.BytesIO(t.extractfile(m).read()), dtype='float32')
                if x.ndim > 1:
                    x = x.mean(axis=1)
                audio[name] = (x, sr)
    torch.set_num_threads(os.cpu_count() or 4)
    turbo = pipeline('automatic-speech-recognition', model='openai/whisper-large-v3-turbo', torch_dtype=torch.float32, device='cpu')
    small = pipeline('automatic-speech-recognition', model='openai/whisper-small', torch_dtype=torch.float32, device='cpu')
    for i, c in enumerate(chain):
        x, sr = audio[c['file']]
        # the pipeline takes the keys out of the dict it is given, so each call gets its own
        c['turbo_ja'] = turbo({'raw': x, 'sampling_rate': sr}, generate_kwargs={'language': 'japanese', 'task': 'transcribe'})['text'].strip()
        c['small_en'] = small({'raw': x, 'sampling_rate': sr}, generate_kwargs={'language': 'japanese', 'task': 'translate'})['text'].strip()
        print(i, c['turbo_ja'], '|', c['small_en'], flush=True)
    json.dump(chain, open(os.path.join(out, 'chain_asr.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)


# ---------- translator (prompts copied from the app) ----------
LANG_NAME = 'English'


def is_zh(txt):
    return bool(re.search(r'[\u4e00-\u9fff]', txt)) and not re.search(r'[\u3040-\u30ff\uac00-\ud7af]', txt)


def prompt(txt, many, v3, lyrics):
    zh = is_zh(txt)
    if many:
        if zh:
            return '请将以下文本准确翻译为英语。\n你必须在译文中保留等量的换行，每行对应原文的一行，不要合并或拆分行。\n\n' + txt
        return ('Please accurately translate the following text into English.\nYou must keep exactly the same number of lines: each line of '
                'the translation matches one line of the text. Do not merge or split lines.'
                + (' These are song lyrics: keep the meaning and the feeling of each line.' if lyrics and v3 else '') + '\n\n' + txt)
    if zh:
        return '将以下文本翻译为英语，注意只需要输出翻译后的结果，不要额外解释：\n\n' + txt
    if v3:
        return 'Translate the following text into English. Note that you should only output the translated result without any additional explanation:\n\n' + txt
    return 'Translate the following segment into English, without additional explanation.\n\n' + txt


def clean(s):
    return re.sub(r'</?(think|target|source)>', '', s or '').strip()


class MT:
    def __init__(self, path):
        import litert_lm
        self.lm = litert_lm
        self.engine = litert_lm.Engine(path, backend=litert_lm.Backend.CPU(thread_count=os.cpu_count() or 4))
        self.engine.__enter__()
        self.sampler = litert_lm.SamplerConfig(top_k=1, top_p=1.0, temperature=0.0, seed=0)
        self.calls = 0
        self.secs = 0.0

    def run(self, text):
        t0 = time.time()
        with self.engine.create_conversation(sampler_config=self.sampler) as conv:
            out = ''.join(str(c) for c in conv.send_message_async(text))
        self.calls += 1
        self.secs += time.time() - t0
        return clean(out)


def translate_lines(mt, lines, v3, lyrics):
    """The app's batch logic: up to 8 lines under 480 characters, line-count check, one line at a time if it does not match."""
    out, i, stats = [''] * len(lines), 0, {'batches': 0, 'fallbacks': 0}
    while i < len(lines):
        batch, chars = [], 0
        while i < len(lines) and len(batch) < 8 and (not batch or chars + len(lines[i]) < 480):
            batch.append(i)
            chars += len(lines[i]) + 1
            i += 1
        src = [re.sub(r'\s*\n\s*', ' ', lines[k]).strip() for k in batch]
        got = None
        if len(batch) > 1:
            stats['batches'] += 1
            r = [s.strip() for s in mt.run(prompt('\n'.join(src), True, v3, lyrics)).splitlines() if s.strip()]
            if len(r) == len(batch):
                got = r
            else:
                stats['fallbacks'] += 1
        if got is None:
            got = [re.sub(r'\s*\n\s*', ' ', mt.run(prompt(s, False, v3, lyrics))) for s in src]
        for k, g in zip(batch, got):
            out[k] = g
    return out, stats


def mt_cmd(out, key, part):
    from huggingface_hub import hf_hub_download
    files = {'hymt3': ('litert-community/Hy-MT3-1.8B', 'Hy-MT3-1.8B_int8.litertlm'), 'hymt2': ('litert-community/Hy-MT2-1.8B', 'Hy-MT2-1.8B_int8.litertlm')}
    path = hf_hub_download(*files[key])
    v3 = key == 'hymt3'
    mt = MT(path)
    items = json.load(open(os.path.join(out, 'items.json'), encoding='utf-8'))
    res = {'model': key, 'fleurs': {}, 'song': {}, 'chain': {}, 'stats': {}}
    if part == 'chain':
        chain = json.load(open(os.path.join(out, 'chain_asr.json'), encoding='utf-8'))
        tr, st = translate_lines(mt, [c['turbo_ja'] for c in chain], v3, True)
        res['stats']['chain'] = st
        res['chain'] = {c['id']: t for c, t in zip(chain, tr)}
        tr2, _ = translate_lines(mt, [c['src'] for c in chain], v3, True)   # the true Japanese text: what a perfect listener would give
        res['chain_perfect'] = {c['id']: t for c, t in zip(chain, tr2)}
        res['cpu_seconds'], res['calls'] = round(mt.secs, 1), mt.calls
        json.dump(res, open(os.path.join(out, 'chainmt_%s.json' % key), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
        print('chain done', key, mt.calls, 'calls', round(mt.secs), 's')
        return
    for it in items:                                   # text test: one sentence per conversation
        if it['set'] == 'fleurs':
            res['fleurs'][it['lang'] + ':' + it['id']] = mt.run(prompt(it['src'], False, v3, False))
    print('text test done', mt.calls, 'calls', round(mt.secs), 's', flush=True)
    songs = {}
    for it in items:
        if it['set'] == 'song':
            songs.setdefault(it['song'], []).append(it)
    for title, rows in songs.items():                  # songs: the app's lyrics batching
        tr, st = translate_lines(mt, [r['src'] for r in rows], v3, True)
        res['stats'][title] = st
        for r, t in zip(rows, tr):
            res['song'][r['id']] = t
    res['cpu_seconds'] = round(mt.secs, 1)
    res['calls'] = mt.calls
    json.dump(res, open(os.path.join(out, 'mt_%s.json' % key), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    print('done', key, mt.calls, 'calls', round(mt.secs), 's')


def score(out):
    import sacrebleu
    from comet import download_model, load_from_checkpoint
    items = json.load(open(os.path.join(out, 'items.json'), encoding='utf-8'))
    chain = json.load(open(os.path.join(out, 'chain_asr.json'), encoding='utf-8')) if os.path.exists(os.path.join(out, 'chain_asr.json')) else []
    mts = {k: json.load(open(os.path.join(out, 'mt_%s.json' % k), encoding='utf-8')) for k in ('hymt3', 'hymt2') if os.path.exists(os.path.join(out, 'mt_%s.json' % k))}
    for k, m in mts.items():
        cp = os.path.join(out, 'chainmt_%s.json' % k)
        if os.path.exists(cp):
            c = json.load(open(cp, encoding='utf-8'))
            m['chain'], m['chain_perfect'] = c['chain'], c['chain_perfect']
            m['stats']['chain'] = c['stats'].get('chain')
    groups = []                                        # (label, [src], [hyp], [ref])
    for k, m in mts.items():
        for lang in FLEURS:
            rows = [it for it in items if it['set'] == 'fleurs' and it['lang'] == lang]
            groups.append(('%s | standard sentences | %s' % (k, lang), [r['src'] for r in rows], [m['fleurs'][lang + ':' + r['id']] for r in rows], [r['ref'] for r in rows]))
        for lang in ('ja', 'other'):
            rows = [it for it in items if it['set'] == 'song' and ((it['lang'] == 'ja') == (lang == 'ja'))]
            groups.append(('%s | songs | %s' % (k, lang), [r['src'] for r in rows], [m['song'][r['id']] for r in rows], [r['ref'] for r in rows]))
        if chain and m.get('chain'):
            groups.append(('%s | chain: Turbo then translator | ja' % k, [c['src'] for c in chain], [m['chain'][c['id']] for c in chain], [c['ref'] for c in chain]))
            groups.append(('%s | chain: true text then translator | ja' % k, [c['src'] for c in chain], [m['chain_perfect'][c['id']] for c in chain], [c['ref'] for c in chain]))
    if chain:
        groups.append(('whisper-small | chain: its own translation | ja', [c['src'] for c in chain], [c['small_en'] for c in chain], [c['ref'] for c in chain]))
    model = load_from_checkpoint(download_model('Unbabel/wmt22-comet-da'))
    data = [{'src': s, 'mt': h, 'ref': r} for _, S, H, R in groups for s, h, r in zip(S, H, R)]
    seg = model.predict(data, batch_size=16, gpus=0, progress_bar=False).scores
    summary, pos = [], 0
    for label, S, H, R in groups:
        sc = seg[pos:pos + len(H)]
        pos += len(H)
        chrf = sacrebleu.corpus_chrf(H, [R], word_order=2).score
        summary.append({'group': label, 'n': len(H), 'comet': round(100 * sum(sc) / len(sc), 1), 'chrf++': round(chrf, 1),
                        'comet_80_plus': round(100 * sum(1 for x in sc if x >= 0.80) / len(sc)),
                        'segments': [{'src': s, 'mt': h, 'ref': r, 'comet': round(x, 3)} for s, h, r, x in zip(S, H, R, sc)]})
    json.dump(summary, open(os.path.join(out, 'summary.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    lines = ['| Group | n | COMET | share with COMET >= 0.80 | chrF++ |', '|---|---:|---:|---:|---:|']
    lines += ['| %s | %d | %.1f | %d%% | %.1f |' % (g['group'], g['n'], g['comet'], g['comet_80_plus'], g['chrf++']) for g in summary]
    for k, m in mts.items():
        lines.append('\n%s: %d model calls, %.0f s on the runner CPU. Batches/fallbacks: %s' % (k, m['calls'], m['cpu_seconds'], json.dumps(m['stats'])))
    open(os.path.join(out, 'summary.md'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
    print('\n'.join(lines))


if __name__ == '__main__':
    cmd, out = sys.argv[1], sys.argv[2]
    {'prep': lambda: prep(out), 'asr': lambda: asr(out), 'mt': lambda: mt_cmd(out, sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else 'text'), 'score': lambda: score(out)}[cmd]()
