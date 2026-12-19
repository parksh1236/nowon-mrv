"""Join existing Gyeonggi building polygons to uploaded parcel usage."""
import json
import struct
import sys
from collections import defaultdict
from pathlib import Path
import shapefile
from pyproj import Transformer

root=Path(sys.argv[1])
centers=json.loads(Path('data/region_centers.json').read_text(encoding='utf8'))
names={name:obj for name,obj in centers.items() if obj.get('province')=='경기' and name not in {'용인시','구리시','남양주시'}}
names.update({'고양시':{'sigunguCd':'41281'},'가평군':{'sigunguCd':'41820'}})
values={}
districts={}
dong={}
for month,kind,path in [('202606','elec',sys.argv[2]),('202606','gas',sys.argv[3]),('202605','elec',sys.argv[4]),('202605','gas',sys.argv[5])]:
    totals=defaultdict(int)
    with open(path,encoding='utf-8-sig') as source:
        for line in source:
            a=line.rstrip('\r\n').split('|')
            if len(a)<17 or a[0]!=month or a[4]!='경기도': continue
            city=a[5].split()[0] if a[5] else ''
            if city not in names or a[7] not in ('0','1') or not (a[2].isdigit() and a[3].isdigit() and a[8].isdigit() and a[9].isdigit() and a[16].isdigit()): continue
            key=a[2]+a[3].zfill(5)+str(int(a[7])+1)+a[8].zfill(4)+a[9].zfill(4)
            totals[key]+=int(a[16])
            districts[key]=city
            dong[key]=a[6]
    if not totals: raise ValueError('No data: '+month+' '+kind)
    values[(month,kind)]=totals
wanted=set(values[('202606','elec')])|set(values[('202606','gas')])
transformer=Transformer.from_crs('EPSG:5186','EPSG:4326',always_xy=True)
matches=defaultdict(list)
for dbf in sorted(root.glob('*.dbf')):
    stem=dbf.with_suffix('')
    with dbf.open('rb') as f, shapefile.Reader(shp=str(stem)+'.shp',shx=str(stem)+'.shx') as reader:
        header=f.read(32)
        count=struct.unpack_from('<I',header,4)[0]
        header_size,row_size=struct.unpack_from('<HH',header,8)
        desc=f.read(header_size-32)
        fields={}; pos=1
        for i in range(0,len(desc)-32,32):
            field=desc[i:i+11].split(b'\0')[0].decode('ascii'); width=desc[i+16]
            fields[field]=(pos,pos+width); pos+=width
        for index in range(count):
            row=f.read(row_size)
            a,b=fields['A2']; key=row[a:b].strip().decode('ascii','ignore')
            if key not in wanted or row[:1]==b'*': continue
            shape=reader.shape(index)
            if not hasattr(shape,'bbox'): continue
            x1,y1,x2,y2=shape.bbox; lng,lat=transformer.transform((x1+x2)/2,(y1+y2)/2)
            if not (125.9<lng<127.9 and 36.8<lat<38.4): continue
            def val(field):
                a,b=fields[field]; return row[a:b].strip(b' \0').decode('euc-kr','replace').strip()
            matches[key].append((lat,lng,val('A9'),val('A24'),val('A25')))
    print(dbf.name,'matched',len(matches),flush=True)
coverage={}
for city,center in names.items():
    keys=sorted(k for k in wanted if districts.get(k)==city)
    rows=[]
    for k in keys:
        buildings=matches.get(k)
        if not buildings: continue
        lat,lng,_,_,_=buildings[0]
        purposes={b[2] for b in buildings if b[2] and '�' not in b[2]}
        num=('산' if k[10]=='2' else '')+str(int(k[11:15]))+('-'+str(int(k[15:])) if int(k[15:]) else '')
        rows.append(dict(addr=f'경기도 {city} {dong.get(k,"")} {num}',lat=lat,lng=lng,
            type=next(iter(purposes)) if len(purposes)==1 else '',etc='',
            elec=values[('202606','elec')].get(k),gas=values[('202606','gas')].get(k),ym='202606',
            sigunguCd=k[:5],bjdongCd=k[5:10],platGbCd=str(int(k[10])-1),bun=k[11:15],ji=k[15:],
            history=[dict(ym='202605',elec=values[('202605','elec')].get(k),gas=values[('202605','gas')].get(k))]))
    if not rows:
        print('SKIPPED',city,'no mapped records',flush=True); continue
    code=center['sigunguCd']
    if city not in centers:
        centers[city]=dict(province='경기',lat=sum(r['lat'] for r in rows)/len(rows),lng=sum(r['lng'] for r in rows)/len(rows),sigunguCd=code)
    Path(f'data/energy/{code}.json').write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':')),encoding='utf8')
    coverage[code]=dict(name=city,source=len(keys),mapped=len(rows),unmapped=len(keys)-len(rows))
    print(city,len(keys),len(rows),flush=True)
Path('data/energy/gyeonggi-june-coverage.json').write_text(json.dumps(coverage,ensure_ascii=False),encoding='utf8')
Path('data/region_centers.json').write_text(json.dumps(centers,ensure_ascii=False,indent=1),encoding='utf8')
