import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Dynamic import lets the missing implementation fail inside an executed test.
const load = () => import('./energy-map.mjs');
test('충청 업로드 사용량은 시군구와 지번을 정확히 대조하고 두 달을 보존한다',async()=>{
  const {applyUploadedMonthlyUsage}=await load();
  const b=[{sigunguCd:'43111',bjdongCd:'10100',platGbCd:'0',bun:'0001',ji:'0000'}, {sigunguCd:'43112',bjdongCd:'10100',platGbCd:'0',bun:'0001',ji:'0000'}];
  const payload={months:['202605','202606'],rows:[['43111','10100','0','0001','0000',0,null,120,3]]};
  applyUploadedMonthlyUsage(b,payload,'202606');
  assert.equal(b[0].elec,120); assert.equal(b[0].gas,3);
  assert.equal(b[0].history[0].elec,0); assert.equal(b[0].history[0].gas,null);
  assert.equal(b[1].elec,null); assert.equal(b[1].energyStatus,'no-data');
  applyUploadedMonthlyUsage(b,payload,'202605');
  assert.equal(b[0].elec,0); assert.equal(b[0].gas,null); assert.equal(b[0].history[0].elec,120);
  assert.throws(()=>applyUploadedMonthlyUsage(b,{months:['202606'],rows:[]},'202606'),/형식/);
});
test('충청·세종 지역 목록과 월별 원본은 지역코드 및 지번이 유일하다',()=>{
  const regions=JSON.parse(readFileSync(new URL('./data/energy/chungcheong/regions.json',import.meta.url),'utf8'));
  assert.equal(Object.keys(regions).length,31);
  for(const r of Object.values(regions)){
    const file=JSON.parse(readFileSync(new URL('./'+r.lookup,import.meta.url),'utf8'));
    assert.deepEqual(file.months,['202605','202606']);
    assert.ok(file.rows.length>0);
    assert.ok(file.rows.every(row=>row.length===9 && row[0]===r.sigunguCd));
    assert.equal(new Set(file.rows.map(row=>row.slice(0,5).join('|'))).size,file.rows.length);
  }
});
const feature = (id='1130510300101920058009155', lng=127.02) => ({
  properties:{bd_mgt_sn:id, sido:'서울특별시', sigungu:'강북구', rd_nm:'도봉로87길', buld_no:'26-11'},
  geometry:{type:'MultiPolygon',coordinates:[[[[lng,37.63],[lng+.001,37.63],[lng+.001,37.631],[lng,37.63]]]]}
});
test('three requested regions include all three Yongin districts', async () => {
  const { LIVE_REGIONS } = await load();
  assert.deepEqual(LIVE_REGIONS['남양주시'], ['41360']);
  assert.deepEqual(LIVE_REGIONS['강북구'], ['11305']);
  assert.deepEqual(LIVE_REGIONS['용인시'], ['41461','41463','41465']);
});
for (const [name,code] of [['강동구','11740'],['중랑구','11260'],['구로구','11530'],['금천구','11545'],['강서구','11500'],['관악구','11620'],['광진구','11215'],['도봉구','11320'],['동대문구','11230'],['동작구','11590'],['마포구','11440'],['서대문구','11410'],['서초구','11650'],['성동구','11200'],['성북구','11290'],['송파구','11710'],['양천구','11470'],['영등포구','11560'],['용산구','11170'],['은평구','11380']]) {
  test(`${name} connects its official district code to building and energy lookup`,async()=>{
    const {LIVE_REGIONS,buildingPageUrl,buildingsFromFeatures}=await load();
    const centers=JSON.parse(readFileSync(new URL('./data/region_centers.json',import.meta.url),'utf8'));
    assert.deepEqual(LIVE_REGIONS[name],[code]);
    assert.equal(centers[name].sigunguCd,code);
    const u=new URL(buildingPageUrl({bounds:[126.88,37.49,126.89,37.50],codes:LIVE_REGIONS[name],page:1,key:'test-only'}));
    assert.equal(u.searchParams.get('attrFilter'),`bd_mgt_sn:like:${code}`);
    const converted=buildingsFromFeatures([feature(code+'10100100010000000001')],LIVE_REGIONS[name]);
    assert.equal(converted.buildings[0].sigunguCd,code);
  });
}
for (const [name,code] of [['종로구','11110'],['중구','11140']]) {
  test(`${name} connects the final Seoul district to building and energy lookup`,async()=>{
    const {LIVE_REGIONS,buildingPageUrl,buildingsFromFeatures}=await load();
    assert.deepEqual(LIVE_REGIONS[name],[code]);
    const u=new URL(buildingPageUrl({bounds:[126.97,37.56,126.98,37.57],codes:LIVE_REGIONS[name],key:'test-only'}));
    assert.equal(u.searchParams.get('attrFilter'),`bd_mgt_sn:like:${code}`);
    assert.equal(buildingsFromFeatures([feature(code+'10100100010000000001')],LIVE_REGIONS[name]).buildings[0].sigunguCd,code);
  });
}
test('all 25 Seoul districts have matching official district codes',async()=>{
  const {LIVE_REGIONS}=await load();
  const centers=JSON.parse(readFileSync(new URL('./data/region_centers.json',import.meta.url),'utf8'));
  const names=Object.keys(centers).filter(n=>centers[n].province==='서울'&&n.endsWith('구'));
  assert.equal(names.length,25);
  assert.deepEqual(names.filter(n=>!LIVE_REGIONS[n]),[]);
  for (const n of names) assert.deepEqual(LIVE_REGIONS[n],[centers[n].sigunguCd]);
});

test('second Seoul batch is the first five previously unconnected districts in Korean order',()=>{
  const prior=new Set(['강남구','강동구','강북구','강서구','구로구','금천구','노원구','중랑구']);
  const centers=JSON.parse(readFileSync(new URL('./data/region_centers.json',import.meta.url),'utf8'));
  const next=Object.keys(centers).filter(n=>centers[n].province==='서울'&&n.endsWith('구')&&!prior.has(n)).sort((a,b)=>a.localeCompare(b,'ko')).slice(0,5);
  assert.deepEqual(next,['관악구','광진구','도봉구','동대문구','동작구']);
});
test('third Seoul batch is the next five previously unconnected districts in Korean order',()=>{
  const prior=new Set(['강남구','강동구','강북구','강서구','구로구','금천구','노원구','중랑구','관악구','광진구','도봉구','동대문구','동작구']);
  const centers=JSON.parse(readFileSync(new URL('./data/region_centers.json',import.meta.url),'utf8'));
  const next=Object.keys(centers).filter(n=>centers[n].province==='서울'&&n.endsWith('구')&&!prior.has(n)).sort((a,b)=>a.localeCompare(b,'ko')).slice(0,5);
  assert.deepEqual(next,['마포구','서대문구','서초구','성동구','성북구']);
});
test('fourth Seoul batch follows the same alphabetical selection rule',()=>{
  const prior=new Set(['강남구','강동구','강북구','강서구','구로구','금천구','노원구','중랑구','관악구','광진구','도봉구','동대문구','동작구','마포구','서대문구','서초구','성동구','성북구']);
  const centers=JSON.parse(readFileSync(new URL('./data/region_centers.json',import.meta.url),'utf8'));
  const next=Object.keys(centers).filter(n=>centers[n].province==='서울'&&n.endsWith('구')&&!prior.has(n)).sort((a,b)=>a.localeCompare(b,'ko')).slice(0,5);
  assert.deepEqual(next,['송파구','양천구','영등포구','용산구','은평구']);
});
test('official building ID maps to exact API parcel without inventing usage', async () => {
  const { buildingsFromFeatures } = await load();
  const r=buildingsFromFeatures([feature()],['11305']);
  assert.equal(r.buildings[0].bjdongCd,'10300');
  assert.equal(r.buildings[0].bun,'0192');
  assert.equal(r.buildings[0].ji,'0058');
  assert.equal(r.buildings[0].platGbCd,'0');
  assert.equal(r.buildings[0].elec,null);
  assert.equal(r.buildings[0].energyStatus,'pending');
});
test('parcel duplicates, invalid identifiers, and other cities are counted explicitly',async()=>{
  const { buildingsFromFeatures }=await load();
  const r=buildingsFromFeatures([feature(),feature(),feature('bad'),feature('1168010100100010000000001')],['11305']);
  assert.equal(r.buildings.length,1);
  assert.equal(r.duplicates,1);
  assert.equal(r.rejected,1);
  assert.equal(r.outside,1);
});
test('mountain parcels retain their land category', async()=>{
  const { buildingsFromFeatures }=await load();
  assert.equal(buildingsFromFeatures([feature('1130510300201920058009155')],['11305']).buildings[0].platGbCd,'1');
});
test('invalid geometry is counted instead of mapped to fake coordinates',async()=>{
  const { buildingsFromFeatures }=await load();
  const f=feature(); f.geometry=null;
  assert.equal(buildingsFromFeatures([f],['11305']).rejected,1);
});
test('bbox request uses official layer, selected districts, month-independent pagination',async()=>{
  const { buildingPageUrl }=await load();
  const u=new URL(buildingPageUrl({bounds:[127.02,37.63,127.03,37.64],codes:['41461','41463','41465'],page:2,key:'fake',domain:'https://example.test',callback:'callback1'}));
  assert.equal(u.searchParams.get('data'),'LT_C_SPBD');
  assert.equal(u.searchParams.get('page'),'2');
  assert.equal(u.searchParams.get('geomFilter'),'BOX(127.02,37.63,127.03,37.64)');
  assert.equal(u.searchParams.get('callback'),'callback1');
});
test('over-wide view is rejected before burning an API request',async()=>{
  const { buildingPageUrl }=await load();
  assert.throws(()=>buildingPageUrl({bounds:[126,36,128,38],codes:['11305'],page:1,key:'fake'}),/확대/);
});
test('API response counts and next-page state are retained',async()=>{
  const { parseBuildingPage }=await load();
  const r=parseBuildingPage({response:{status:'OK',record:{total:'121'},page:{total:'3',current:'1'},result:{featureCollection:{features:[feature()]}}}});
  assert.equal(r.total,121); assert.equal(r.hasNext,true);
});
test('service error and empty area are different outcomes',async()=>{
  const { parseBuildingPage }=await load();
  assert.throws(()=>parseBuildingPage({response:{status:'ERROR',error:{code:'INVALID_KEY'}}}),/건물 위치/);
  assert.equal(parseBuildingPage({response:{status:'NOT_FOUND'}}).total,0);
});
test('electricity batch preserves zero, missing data, failures, and limits concurrency',async()=>{
  const { hydrateElectricity }=await load();
  const rows=[0,1,2].map(i=>({bun:String(i),elec:null,energyStatus:'pending'}));
  let active=0,max=0;
  await hydrateElectricity(rows,async b=>{
    active++; max=Math.max(max,active);
    await new Promise(r=>setTimeout(r,2));active--;
    return b.bun==='0'?{found:true,useQty:0}:b.bun==='1'?{found:false}:{found:false,error:'API 오류'};
  },{concurrency:2});
  assert.equal(max,2);
  assert.deepEqual(rows.map(b=>b.energyStatus),['available','no-data','error']);
  assert.equal(rows[0].elec,0); assert.equal(rows[1].elec,null);
});
test('stale selection does not start new API calls',async()=>{
  const { hydrateElectricity }=await load();
  let calls=0;
  await hydrateElectricity([{energyStatus:'pending'}],async()=>{calls++;},{isCurrent:()=>false});
  assert.equal(calls,0);
});
test('stored electricity and gas usage join to exact parcel keys without treating missing as zero',async()=>{
  const { applyUsageLookup }=await load();
  const buildings=[
    {bjdongCd:'10200',platGbCd:'0',bun:'0123',ji:'0004'},
    {bjdongCd:'10200',platGbCd:'1',bun:'0123',ji:'0004'}
  ];
  applyUsageLookup(buildings,{sigunguCd:'41360',ym:'202606',rows:[['10200','0','0123','0004',1200,340]]},'41360');
  assert.deepEqual([buildings[0].elec,buildings[0].gas,buildings[0].energyStatus,buildings[0].gasStatus],[1200,340,'available','available']);
  assert.deepEqual([buildings[1].elec,buildings[1].gas,buildings[1].energyStatus,buildings[1].gasStatus],[null,null,'no-data','no-data']);
  assert.equal(buildings[0].ym,'202606');
  assert.throws(()=>applyUsageLookup(buildings,{sigunguCd:'11350',ym:'202606',rows:[]},'41360'),/형식/);
});
test('page and API coverage are not conflated with complete district coverage',async()=>{
  const { coverageText }=await load();
  const text=coverageText({total:200,loaded:50,duplicates:2,rejected:1,outside:3,buildings:[{energyStatus:'available',gasStatus:'available'},{energyStatus:'no-data',gasStatus:'no-data'},{energyStatus:'error',gasStatus:'unqueried'},{energyStatus:'pending',gasStatus:'unqueried'}],month:'202604'});
  for(const expected of ['200','50','미제공 1','실패 1','미조회 1','가스자료 있음 1','미조회 2','지역 전체','2026.04']) assert.ok(text.includes(expected),expected);
});
test('main page wires visible-area loading and does not claim full building coverage',()=>{
  const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
  assert.ok(html.includes('id="mapLoadBuildings"'));
  assert.ok(html.includes('id="mapEnergyCoverage"'));
  assert.ok(html.includes("import('./energy-map.mjs?v=202612-chungcheong')"));
});
test('map layout places legend over the map and exposes a closable detail panel',()=>{
  const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
  assert.ok(!html.includes('#tMap #mapLiveControls { display:none !important; }'));
  assert.ok(html.indexOf('id="kakaoMap"') < html.indexOf('id="mapLegendBox"'));
  assert.ok(html.includes('id="mapInfoPanel" hidden'));
  assert.ok(html.includes("document.getElementById('mapInfoPanel').hidden=!on"));
  assert.ok(html.includes("document.getElementById('mapInfoClose').onclick"));
});
test('Nowon stored map uses the full June usage coordinate match instead of the old sample',()=>{
  const rows=JSON.parse(readFileSync(new URL('./data/energy/11350.json',import.meta.url),'utf8'));
  assert.equal(rows.length,3553);
  assert.equal(rows.filter(row=>row.elec!=null).length,3456);
  assert.equal(rows.filter(row=>row.gas!=null).length,2563);
  assert.equal(new Set(rows.map(row=>`${row.bjdongCd}|${row.platGbCd}|${row.bun}|${row.ji}`)).size,3553);
});
test('Gangdong stored map joins June usage to unique official building parcels',()=>{
  const rows=JSON.parse(readFileSync(new URL('./data/energy/11740.json',import.meta.url),'utf8'));
  assert.equal(rows.length,2851);
  assert.equal(rows.filter(row=>row.elec!=null).length,2816);
  assert.equal(rows.filter(row=>row.gas!=null).length,2151);
  assert.equal(new Set(rows.map(row=>`${row.bjdongCd}|${row.platGbCd}|${row.bun}|${row.ji}`)).size,2851);
  assert.ok(rows.every(row=>row.sigunguCd==='11740' && row.lng>=127.09 && row.lng<=127.19 && row.lat>=37.49 && row.lat<=37.60));
});
test('Gangbuk map links June usage to unique building parcels',()=>{
  const rows=JSON.parse(readFileSync(new URL('./data/energy/11305.json',import.meta.url),'utf8'));
  assert.equal(rows.length,3234);
  assert.equal(rows.filter(row=>row.elec!=null).length,3204);
  assert.equal(rows.filter(row=>row.gas!=null).length,2467);
  assert.equal(new Set(rows.map(row=>`${row.bjdongCd}|${row.platGbCd}|${row.bun}|${row.ji}`)).size,3234);
});
test('Namyangju map joins June usage to unique valid GIS parcels',()=>{
  const rows=JSON.parse(readFileSync(new URL('./data/energy/41360.json',import.meta.url),'utf8'));
  assert.equal(rows.length,10732);
  assert.equal(rows.filter(r=>r.elec!=null).length,10556);
  assert.equal(rows.filter(r=>r.gas!=null).length,2798);
  assert.equal(new Set(rows.map(r=>`${r.bjdongCd}|${r.platGbCd}|${r.bun}|${r.ji}`)).size,rows.length);
  assert.ok(rows.every(r=>r.sigunguCd==='41360' && r.lat>37.45 && r.lat<37.90 && r.lng>126.95 && r.lng<127.55));
});
test('Yongin map joins June usage and uploaded building data across all three districts',()=>{
  const rows=JSON.parse(readFileSync(new URL('./data/energy/41460.json',import.meta.url),'utf8'));
  assert.equal(rows.length,11386);
  assert.equal(rows.filter(r=>r.elec!=null).length,11175);
  assert.equal(rows.filter(r=>r.gas!=null).length,2984);
  assert.deepEqual([...new Set(rows.map(r=>r.sigunguCd))].sort(),['41461','41463','41465']);
  assert.equal(new Set(rows.map(r=>`${r.sigunguCd}|${r.bjdongCd}|${r.platGbCd}|${r.bun}|${r.ji}`)).size,rows.length);
  assert.ok(rows.every(r=>r.lat>37.05 && r.lat<37.40 && r.lng>127.00 && r.lng<127.45));
  assert.ok(rows.every(r=>r.elec!=null || r.gas!=null));
});
test('new Gyeonggi city datasets retain unique parcels and both month slots',()=>{
  const coverage=JSON.parse(readFileSync(new URL('./data/energy/gyeonggi-june-coverage.json',import.meta.url),'utf8'));
  assert.equal(Object.keys(coverage).length,28);
  for(const [code,summary] of Object.entries(coverage)){
    const rows=JSON.parse(readFileSync(new URL(`./data/energy/${code}.json`,import.meta.url),'utf8'));
    assert.equal(rows.length,summary.mapped);
    assert.equal(summary.source,summary.mapped+summary.unmapped);
    assert.equal(new Set(rows.map(r=>[r.sigunguCd,r.bjdongCd,r.platGbCd,r.bun,r.ji].join('|'))).size,rows.length);
    assert.ok(rows.every(r=>r.ym==='202606' && r.history?.[0]?.ym==='202605' && (r.elec!=null || r.gas!=null) && Number.isFinite(r.lat) && Number.isFinite(r.lng)));
  }
});
