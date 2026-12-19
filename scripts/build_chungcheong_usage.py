"""Prepare two-month parcel lookups for VWorld viewport joins."""
import json,sys
from collections import defaultdict
from pathlib import Path

values=defaultdict(lambda:[None,None,None,None])
regions={}
for index,(month,kind,path) in enumerate([('202605','elec',sys.argv[1]),('202605','gas',sys.argv[2]),('202606','elec',sys.argv[3]),('202606','gas',sys.argv[4])]):
    seen=0
    with open(path,encoding='utf-8-sig') as f:
        for line in f:
            a=line.rstrip('\r\n').split('|')
            if len(a)<17 or a[0]!=month or a[4] not in ('충청북도','충청남도','세종특별자치시'): continue
            if not (a[2].isdigit() and len(a[2])==5 and a[3].isdigit() and a[7] in ('0','1') and a[8].isdigit() and a[9].isdigit() and a[16].isdigit()): continue
            code=a[2]; name='세종시' if a[4]=='세종특별자치시' else a[5]
            if not name: continue
            if code in regions and regions[code] != (a[4],name): raise ValueError('Conflicting district '+code)
            regions[code]=(a[4],name)
            k=(code,a[3].zfill(5),a[7],a[8].zfill(4),a[9].zfill(4))
            values[k][index]=(values[k][index] or 0)+int(a[16]); seen+=1
    if not seen: raise ValueError('No source records: '+path)
by_code=defaultdict(list)
for k,v in sorted(values.items()): by_code[k[0]].append([*k,*v])
output=Path('data/energy/chungcheong'); output.mkdir(parents=True,exist_ok=True)
for code,rows in by_code.items():
    (output/(code+'.json')).write_text(json.dumps({'months':['202605','202606'],'rows':rows},ensure_ascii=False,separators=(',',':')),encoding='utf8')
metadata={name:{'province':province,'sigunguCd':code,'lookup':f'data/energy/chungcheong/{code}.json','lat':None,'lng':None} for code,(province,name) in regions.items()}
if len(metadata)!=len(regions): raise ValueError('Duplicate region names')
(output/'regions.json').write_text(json.dumps(metadata,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print('regions',len(regions),'parcels',len(values))
