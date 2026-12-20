#!/usr/bin/env python3
"""Prints the translator test's summary and its segments to the log (the artifacts can't be fetched from where the report is written)."""
import json, sys
s = json.load(open(sys.argv[1], encoding='utf-8'))
for g in s:
    print('## %s | n=%d | COMET %.1f | >=0.80: %d%% | chrF++ %.1f' % (g['group'], g['n'], g['comet'], g['comet_80_plus'], g['chrf++']))
for g in s:
    if ' ja' in g['group'] or 'songs | other' in g['group']:
        print('\n### ' + g['group'])
        for i, x in enumerate(g['segments']):
            print('%d\t%.3f\tSRC %s\n\tMT  %s\n\tREF %s' % (i, x['comet'], x['src'], x['mt'], x['ref']))
