#!/usr/bin/env python3
"""Rebuild shared/gvPortfolio.js from the GV portfolio spreadsheet (the visible project sheets, not the "old" ones).

    python3 tools/import-gv-portfolio.py "GV portfolio.xlsx"

Each project sheet: name in a "| name" cell, SDG target, description, impact scope, role, stakeholders, hard skills,
impact measures, expected outcomes and outputs, persona, then "project activities - N weeks" blocks with two columns
of weeks (week title, activities, a resources link)."""
import json, re, sys, openpyxl

SRC = sys.argv[1]
OUT = 'shared/gvPortfolio.js'
COL = lambda c: openpyxl.utils.column_index_from_string(c)

def txt(v):
    return re.sub(r'[ \t]+', ' ', str(v)).strip() if v not in (None, '') else ''

def slug(n):
    return re.sub(r'[^a-z0-9]+', '-', n.lower().replace('!', '')).strip('-')

def parse(ws):
    cells = {}
    for row in ws.iter_rows():
        for c in row:
            if c.value not in (None, ''):
                cells[(c.row, c.column)] = c
    def find(pred):
        return sorted(k for k, c in cells.items() if isinstance(c.value, str) and pred(c.value.strip().lower()))
    def first(label):
        f = find(lambda v: v.startswith(label))
        return f[0] if f else None
    def texts(r0, r1, cols):
        return [txt(cells[(r, c)].value) for r in range(r0 + 1, r1) for c in cols if (r, c) in cells and txt(cells[(r, c)].value) not in ('☑️', '✅', '✔️', '☐', '☑', '%')]
    name = next(txt(c.value).lstrip('|').strip() for c in cells.values() if isinstance(c.value, str) and c.value.strip().startswith('|'))
    sdg = re.search(r'([\d.]+)', cells[first('sdg target')].value).group(1)
    R = lambda label: (first(label) or (10**6, 0))[0]
    r_desc, r_scope, r_role, r_stake, r_skill = R('project description'), R('project impact scope'), R('role description'), R('stakeholders'), R('hard skills')
    r_meas, r_outc, r_pers, r_outp = R('impact measurement'), R('expected outcomes'), R('new global persona'), R('expected outputs')
    plans_at = find(lambda v: v.startswith('project activities'))
    r_act = plans_at[0][0] if plans_at else 10**6
    left, right = range(COL('B'), COL('J')), range(COL('K'), COL('S'))
    p = {
        'id': slug(name), 'name': name.title() if name.islower() else name, 'sdg': sdg,
        'target': ' '.join(texts(R('sdg target'), r_scope, left)),
        'desc': '\n\n'.join(texts(r_desc, r_role, right)),
        'scope': '\n\n'.join(texts(r_scope, r_stake, left)),
        'role': '\n\n'.join(texts(r_role, r_skill, right)),
        'stakeholders': [], 'skills': texts(r_skill, r_outc, right), 'measures': texts(r_meas, r_pers, left),
        'outcomes': texts(r_outc, r_outp, right), 'persona': [], 'outputs': texts(r_outp, r_act, right), 'plans': [],
    }
    for r in range(r_stake + 1, r_meas):
        who, what = txt(cells.get((r, COL('E'))).value if (r, COL('E')) in cells else ''), txt(cells.get((r, COL('F'))).value if (r, COL('F')) in cells else '')
        if who and what: p['stakeholders'].append({'who': who, 'what': what})
    pers = texts(r_pers, r_act, left)
    for i in range(0, len(pers) - 1, 2):
        p['persona'].append({'kind': pers[i], 'what': pers[i + 1]})
    # the plans
    bounds = [r for r, _ in plans_at] + [ws.max_row + 1]
    for (r0, c0), r1 in zip(plans_at, bounds[1:]):
        head = cells[(r0, c0)].value.strip()
        weeks = int(re.search(r'(\d+)\s*week', head, re.I).group(1))
        variant = re.search(r'activities\s*:\s*(.+?)\s*-\s*\d+\s*week', head, re.I)
        intro = ''
        for r in range(r0 + 1, r0 + 4):
            if (r, COL('D')) in cells and not re.match(r'week', str(cells[(r, COL('D'))].value), re.I): intro = txt(cells[(r, COL('D'))].value); break
        weeks_list = []
        for side, (tc, ac, lc) in (('L', ('C', 'E', 'I')), ('R', ('L', 'N', 'R'))):
            hdrs = [r for r in range(r0 + 1, r1) if (r, COL(tc)) in cells and re.match(r'\s*week', str(cells[(r, COL(tc))].value), re.I)]
            for i, hr in enumerate(hdrs):
                end = hdrs[i + 1] if i + 1 < len(hdrs) else r1
                acts = []
                span = range(COL(tc) - (1 if side == 'L' else 0), COL(lc))  # the side's columns, without the resources column
                for r in range(hr + 1, end):
                    # the activity is the first real text on the row (sheets put it in the title, checkbox+1 or checkbox+2 column)
                    t = next((txt(cells[(r, c)].value) for c in span if (r, c) in cells and txt(cells[(r, c)].value) not in ('', '☐', '☑', '☑️', '✅', '✔️')), '')
                    if not t: continue
                    a = {'text': t}
                    lk = cells.get((r, COL(lc)))
                    if lk is not None and lk.hyperlink and lk.hyperlink.target: a['link'] = lk.hyperlink.target
                    acts.append(a)
                weeks_list.append((hr, side, {'title': txt(cells[(hr, COL(tc))].value), 'activities': acts}))
        weeks_list.sort(key=lambda t: (t[0], t[1]))
        last = 0
        for _, _, w in weeks_list:
            m = re.match(r'(week\s*)(\d+)(\s*:.*)$', w['title'], re.I)
            if m and int(m.group(2)) <= last:
                w['title'] = f"{m.group(1)}{last + 1}{m.group(3)}"
            nums = [int(x) for x in re.findall(r'\d+', w['title'].split(':')[0])]
            last = max(nums) if nums else last + 1
        label = f'{weeks} weeks' + (f' ({variant.group(1)})' if variant else '')
        p['plans'].append({'weeks': weeks, 'label': label, 'intro': intro, 'plan': [w for _, _, w in weeks_list]})
    return p

wb = openpyxl.load_workbook(SRC)
out = []
for ws in wb:
    t = ws.title
    if ws.sheet_state != 'visible' or 'old' in t.lower() or any(x in t for x in ('Introduction', 'Welcome', 'Entity', 'Template')): continue
    out.append(parse(ws))
# the spreadsheet export drops the resource links, so keep each link the old file had for the same activity text
import os
def norm(t): return re.sub(r'[^a-z0-9]+', ' ', t.lower()).strip()
old_links, old_by_proj = {}, {}
if os.path.exists(OUT):
    m = re.search(r'export const GV_PORTFOLIO = (.*);\s*$', open(OUT).read(), re.S)
    if m:
        for op in json.loads(m.group(1)):
            for pl in op['plans']:
                for w in pl['plan']:
                    for a in w['activities']:
                        if a.get('link'):
                            old_by_proj.setdefault(op['id'], {})[norm(a['text'])] = a['link']
                            old_links.setdefault(norm(a['text']), a['link'])
kept = 0
for p in out:
    mine = old_by_proj.get(p['id'], {})
    for pl in p['plans']:
        for w in pl['plan']:
            for a in w['activities']:
                k = norm(a['text'])
                lk = a.get('link') or mine.get(k) or old_links.get(k)
                if lk: a['link'] = lk; kept += 1
print('links kept', kept)
ids = {'skill-up': 'skill-up', 'scale-up': 'scale-up', 'my-self-my-world': 'my-self-my-world'}
for p in out: p['id'] = ids.get(p['id'], p['id'])
head = ('// AIESEC Global Volunteer project portfolio (aies.ec/gv-projects-portfolio): each project\'s SDG target, description and week-by-week activities.\n'
        '// Generated from the portfolio spreadsheet by tools/import-gv-portfolio.py; used to connect a partner\'s program to a specific iGV activity.\n')
open(OUT, 'w').write(head + 'export const GV_PORTFOLIO = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
print(len(out), 'projects:', ', '.join(f"{p['id']} ({'/'.join(str(x['weeks']) for x in p['plans'])})" for p in out))
