"""Join uploaded May and June EAIS usage to existing Seoul building tiles."""
import json
import sys
from collections import defaultdict
from pathlib import Path
from build_energy_from_seoul_tiles import points, parcel_from_pnu

districts = [('강서구','11500'),('관악구','11620'),('광진구','11215'),('구로구','11530'),('금천구','11545'),('도봉구','11320'),('동대문구','11230'),('동작구','11590'),('마포구','11440'),('서대문구','11410'),('서초구','11650'),('성동구','11200'),('성북구','11290'),('송파구','11710'),('양천구','11470'),('영등포구','11560'),('용산구','11170'),('은평구','11380'),('종로구','11110'),('중구','11140'),('중랑구','11260')]
names = dict((code, name) for name, code in districts)
totals = {}
dong_names = {}
for month, kind, path in [('202606','elec',sys.argv[1]),('202606','gas',sys.argv[2]),('202605','elec',sys.argv[3]),('202605','gas',sys.argv[4])]:
    values = defaultdict(int)
    with open(path, encoding='utf-8-sig') as source:
        for line in source:
            a = line.rstrip('\r\n').split('|')
            if len(a) < 17 or a[0] != month or a[2] not in names:
                continue
            if a[7] not in ('0','1') or not a[8].isdigit() or not a[9].isdigit() or not a[16].isdigit():
                continue
            k = (a[2],a[3].zfill(5),a[7],a[8].zfill(4),a[9].zfill(4))
            values[k] += int(a[16])
            if len(a) > 6 and a[6]: dong_names[(a[2],a[3].zfill(5))] = a[6]
    if not values: raise ValueError(f'No {month} {kind} records')
    totals[(month,kind)] = values

wanted = set(totals[('202606','elec')]) | set(totals[('202606','gas')])
matched = defaultdict(dict)
tiles = Path('solar/data/seoul-buildings-20260715')
for name in json.loads((tiles/'index.json').read_text(encoding='utf8')):
    for b in json.loads((tiles/(name+'.json')).read_text(encoding='utf8')):
        if len(b) < 15 or b[12] not in names: continue
        parcel = parcel_from_pnu(b[1])
        if not parcel: continue
        k = (b[12],*parcel)
        if k not in wanted or b[0] in matched[k]: continue
        coords = list(points(b[14]))
        if coords: matched[k][b[0]] = (b,coords)

coverage = {}
for name,code in districts:
    rows = []
    for k, buildings in sorted(matched.items()):
        if k[0] != code: continue
        coords = [point for _,cs in buildings.values() for point in cs]
        lng = sum(p[0] for p in coords)/len(coords)
        lat = sum(p[1] for p in coords)/len(coords)
        if not (126.7 < lng < 127.2 and 37.4 < lat < 37.8): continue
        records = [b for b,_ in buildings.values()]
        types = {b[4] for b in records if b[4]}
        number = ('산' if k[2]=='1' else '')+str(int(k[3]))+('-'+str(int(k[4])) if int(k[4]) else '')
        rows.append(dict(addr=f'서울특별시 {name} {dong_names.get((code,k[1]),"")} {number}',
            lat=lat,lng=lng,type=next(iter(types)) if len(types)==1 else '',
            etc='',elec=totals[('202606','elec')].get(k),gas=totals[('202606','gas')].get(k),
            ym='202606',sigunguCd=code,bjdongCd=k[1],platGbCd=k[2],bun=k[3],ji=k[4],
            history=[dict(ym='202605',elec=totals[('202605','elec')].get(k),gas=totals[('202605','gas')].get(k))],
            register=[b[2:12] for b in records]))
    source_count = sum(k[0]==code for k in wanted)
    if not rows: raise ValueError(f'No mapped parcels for {name}')
    Path(f'data/energy/{code}.json').write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':')),encoding='utf8')
    coverage[code]=dict(name=name,source=source_count,mapped=len(rows),unmapped=source_count-len(rows))
    print(name,source_count,len(rows),source_count-len(rows),flush=True)
Path('data/energy/seoul-june-coverage.json').write_text(json.dumps(coverage,ensure_ascii=False),encoding='utf8')
