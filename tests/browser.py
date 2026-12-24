"""Offline UI check. Only allow local files in the loopback test."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import argparse
import json
from playwright.sync_api import sync_playwright

p=argparse.ArgumentParser()
p.add_argument('--photo',type=Path)
p.add_argument('--url')
args=p.parse_args()
if args.url and args.photo:
    raise ValueError("Photo tests only run on loopback")
if not args.url:
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory='web'))
    Thread(target=server.serve_forever,daemon=True).start()
url=args.url or 'http://127.0.0.1:%d/' % server.server_port
work=Path('.work')
work.mkdir(exist_ok=True)
with sync_playwright() as pw:
    edge=Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
    browser=pw.chromium.launch(executable_path=str(edge) if edge.exists() else None,headless=True,
        args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    page=browser.new_page(viewport=dict(width=1440,height=900))
    bad=[]
    page.on('pageerror',lambda e:bad.append(str(e)))
    page.on('console',lambda msg:print(msg.type,msg.text[:300]) if msg.type in ['error','warning'] else None)
    page.on('request',lambda r:bad.append(r.url) if r.method!='GET' or not r.url.startswith((url,'blob:','data:')) else None)
    page.goto(url,wait_until='networkidle',timeout=90000)
    page.locator('#loading[hidden]').wait_for(state='attached',timeout=60000)
    page.screenshot(path=work/'desktop.png',full_page=True)
    def surface_snap(name):
        box=page.locator('#surfacePanel').bounding_box()
        page.screenshot(path=work/name,full_page=True,clip=dict(x=70,y=75,width=1300,height=box['y']+box['height']-54))
    assert page.is_visible('#bendMap') and not page.is_visible('#toothMap')
    surface_snap('surface-public.png')
    page.click('#best')
    def overview(name):
        bounds=page.locator('.comparePanel').bounding_box()
        page.screenshot(path=work/name,clip=dict(x=70,y=80,width=1300,height=bounds['y']+bounds['height']-56))
    assert page.is_visible('#stackLegend')
    assert page.locator('#traces circle').count()>0
    assert '保留点' in page.inner_text('#pairHead')
    page.click('[data-measure="distance"]')
    assert '距均值' in page.inner_text('#pairHead')
    page.click('[data-measure="normal"]')
    assert '法线' in page.inner_text('#metricHint')
    page.click('[data-measure="local"]')
    assert page.locator('#rankingParts button').count()==3
    page.screenshot(path=work/'best.png',full_page=True,clip=dict(x=70,y=75,width=1300,height=865))
    def export_mesh():
        with page.expect_download() as export:
            page.click('#download')
        return export.value.path().read_bytes()
    actual_mesh=export_mesh()
    page.click('#amplify')
    assert '×5' in page.inner_text('#stackZoom')
    assert actual_mesh==export_mesh()
    page.screenshot(path=work/'zoom-overlay.png',full_page=True,clip=dict(x=70,y=75,width=1300,height=865))
    page.click('#mapped')
    assert not page.is_visible('#stackLegend')
    assert not page.is_visible('#refScale')
    page.click('#deviation')
    assert page.is_visible('#refScale')
    page.locator('#rankingParts button').first.click()
    assert page.input_value('#structure')!='all'
    page.click('#best')
    assert page.input_value('#structure')=='all'
    page.click('#viewFour')
    page.evaluate('window.scrollTo(0,0)')
    overview('overview.png')
    assert page.locator('#directions canvas').count()==4
    assert len(set(page.locator('#directions canvas').evaluate_all('xs=>xs.map(c=>c.toDataURL())')))==4
    page.click('#heatToggle')
    assert page.is_visible('#heatLegend')
    overview('comparison.png')
    page.click('#heatToggle')
    print('Viewer',page.locator('#loading').is_visible(),bad)
    assert not page.locator('#loading').is_visible()
    assert page.is_visible('#credit')
    assert page.locator('#markers button').count()>0
    page.locator('#pairList button').first.click()
    assert '顶点' in page.inner_text('#detail')
    def payload():
        with page.expect_download() as export:
            page.click('#savePairs')
        return json.loads(export.value.path().read_text(encoding='utf-8'))
    first=payload()
    def verify_points(record):
        import math
        for p in record['pairs']:
            if p['channel']=='cracks':
                assert p['sourceCell']%6 in (2,3) and p['targetCell']%6 in (2,3)
            if p['vertex'] is None:
                continue
            assert abs(math.dist(p['ref'],p['xyz'])-p['meanDistanceMM'])<.00001
            assert abs(math.dist(p['maskedXYZ'],p['xyz'])-p['peakMM'])<.00001
            assert all(x==-y for x,y in zip(p['delta'],p['afterMaskDelta']))
            signed=p['signed']
            if signed['outward'] is not None:
                assert abs(math.hypot(*signed['outward'])-1)<1e-6
                for key,v in [('meanNormalMM',p['meanDelta']),('featureNormalMM',p['delta'])]:
                    assert abs(sum(x*y for x,y in zip(signed['outward'],v))-signed[key])<1e-6
                assert signed['ringSize']>=3
            surface=p['surface']
            assert surface['faces']>=1
            assert abs(100*(surface['generatedMM2']/surface['meanMM2']-1)-surface['vsMeanPct'])<1e-6
            assert abs(100*(surface['maskedMM2']/surface['generatedMM2']-1)-surface['afterMaskPct'])<1e-6
    verify_points(first)
    assert len(first['weights'])==24*32 and first['seed']==0
    assert all(p['peakMM']>0 and p['ref']!=p['xyz'] for p in first['pairs'])
    print('First',first['weights'][:5],[(p['region'],p['vertex'],p['peakMM']) for p in first['pairs']])
    assert first['source']=='public example'
    assert first['direction']==first['zeroNoiseChoice']==min(first['zeroNoiseRMSE'],key=first['zeroNoiseRMSE'].get)
    assert len(first['reference']['stats'])==11
    assert first['reference']['above']==sum(p['above'] for p in first['reference']['stats'])
    assert first['reference']['vertices']==11571
    assert page.is_visible('#stackLegend') and '遮挡' in page.inner_text('#stackSolid')
    assert page.is_visible('#signedKey')
    assert all(len(p['structures'])==11 for p in first['pairs'])
    assert page.locator('#structure option').count()==12
    assert not page.is_checked('#prior') and first['scallopFullAndHalfRmsMM'] is None
    assert len(first['selectedPointPeaks'])==4
    assert page.is_visible('#heatLegend')
    assert len(first['differences'])==6 and all(d['meanMM']>0 for d in first['differences'])
    assert all(len(d['structures'])==11 for d in first['differences'])
    for direction in 'ABCD':
        page.click('#dir'+direction)
        changed=payload()
        assert changed['seed']==0 and changed['direction']==direction
        assert changed['weights']==first['allWeights'][direction]
        assert changed['differences']==first['differences']
        assert changed['selectedPointPeaks']==first['selectedPointPeaks']
        assert changed['pairs'][0]['targetCell']==first['selectedPointPeaks']['ABCD'.index(direction)]['cell']
    page.click('#dir'+first['direction'])
    page.locator('#pairList button').nth(min(2,len(first['pairs'])-1)).click()
    page.evaluate('window.scrollTo(0,0)')
    overview('center.png')
    page.click('#heatToggle')
    assert not page.is_visible('#heatLegend')
    page.locator('#pairList button').first.click()
    page.select_option('#structure','LA')
    page.select_option('#structure','RA')
    page.select_option('#structure','all')
    (work/'public.json').write_text(json.dumps(first,indent=2))
    page.click('#prior')
    neutral=payload()
    assert len(neutral['scallopFullAndHalfRmsMM'])==2
    assert neutral['weights']==first['weights']
    page.click('#prior')
    assert payload()['weights']==first['weights']
    page.screenshot(path=work/'heat.png',full_page=True)
    page.click('#flip')
    second=payload()
    assert first['weights']!=second['weights'] and second['seed']==42
    assert second['zeroNoiseChoice']==first['zeroNoiseChoice']
    page.click('[data-kind="regions"]')
    assert page.locator('#photoPins button').count()==5
    page.click('[data-kind="cracks"]')
    assert page.locator('#photoPins button').count()>=1
    page.click('[data-kind="probe"]')
    page.locator('#photo').click()
    assert page.locator('#photoPins button').count()==1
    with page.expect_download() as dense:
        page.click('#saveField')
    out=json.loads(dense.value.path().read_text(encoding='utf-8'))
    assert len(out['distance'])==11571
    assert abs(max(out['distance'])-out['point']['peakMM'])<.0001
    peak=out['point']['vertex']
    assert len(out['featureNormalMM'])==len(out['featureLocalMM'])==11571
    for key in ('featureNormalMM','featureLocalMM'):
        if out[key][peak] is not None:
            assert abs(out[key][peak]-out['point']['signed'][key])<.00001
    assert payload()['weights']==second['weights']
    page.click('#best')
    assert payload()['weights']==first['weights']
    assert page.is_visible('#stackLegend')
    page.click('#viewFour')
    page.click('[data-kind="regions"]')
    page.click('#ref')
    assert page.locator('#strength').is_disabled()
    assert not page.locator('#scale').is_visible()
    page.click('#mapped')
    for k in ('wire','cut','plus','minus','reset','cut','wire','about'):
        page.click('#'+k)
    assert 'AUROC' in page.inner_text('#metrics')
    assert '1505' in page.inner_text('#generationMetrics')
    assert '383' in page.inner_text('#heartMetrics')
    page.keyboard.press('Escape')
    page.click('#best')
    page.click('[data-kind="joint"]')
    page.click('#jointDemo')
    page.locator('#sample:not([hidden])').wait_for()
    page.wait_for_function("document.querySelectorAll('#pairList button').length===8")
    page.evaluate('window.scrollTo(0,0)')
    assert page.is_visible('#toothMap') and page.is_visible('#bendMap')
    assert page.locator('#profileGraph svg').count()==1
    surface_snap('surface-demo.png')
    assert '°' in page.get_attribute('#bendMap','aria-label')
    page.set_viewport_size(dict(width=390,height=844))
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.locator('#surfacePanel').screenshot(path=work/'surface-mobile.png')
    page.set_viewport_size(dict(width=1440,height=900))
    page.evaluate('window.scrollTo(0,0)')
    page.click('#best')
    page.evaluate('window.scrollTo(0,0)')
    page.screenshot(path=work/'demo-overlay.png',full_page=True,clip=dict(x=70,y=75,width=1300,height=950))
    demo=payload()
    assert demo['source']=='demo' and len(demo['pairs'])==8
    verify_points(demo)
    page.set_viewport_size(dict(width=390,height=844))
    page.click('#reset')
    page.wait_for_timeout(350)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.screenshot(path=work/'mobile.png',full_page=True)
    page.locator('.stage').screenshot(path=work/'stack-mobile.png')
    assert page.evaluate('''() => {
      const r=Array.from(document.querySelectorAll('#markers .pin:not([hidden])'),el=>el.getBoundingClientRect());
      return r.length>1 && r.every((a,i)=>r.slice(i+1).every(b=>a.left>=b.right||a.right<=b.left||a.top>=b.bottom||a.bottom<=b.top));
    }''')
    page.click('#restore')
    page.locator('#credit').wait_for()
    if args.photo:
        page.click('#clear')
        page.set_input_files('#file',str(args.photo))
        page.locator('#preview:not([hidden]),.error').first.wait_for(timeout=60000)
        print('Analysis',page.inner_text('#status'),page.inner_text('.results'))
        assert page.locator('#preview').is_visible()
        assert payload()['weights']!=first['weights']
        both=payload()
        verify_points(both)
        if 'both' in args.photo.name:
            page.set_viewport_size(dict(width=1440,height=960))
            page.click('#surfaceTab')
            page.evaluate('window.scrollTo(0,0)')
            surface_snap('surface-local.png')
            page.locator('#preview').screenshot(path=work/'surface-input.png')
            page.locator('#centerCard').screenshot(path=work/'surface-all.png')
            assert len(both['withoutCentralCracks'])==24*32
            print('Smoothness',both['centralSmoothness'])
            for p in both['pairs']:
                if p['channel']=='cracks':
                    s=p['smoothness']
                    assert s['edges']>0 and abs(s['keptDeg']-s['maskedDeg']-s['changeDeg'])<1e-8
                    print(p['tag'],s['changeDeg'])
                else:
                    assert next(v for v in p['profile'] if v['x']==0)['vertex']==p['vertex']
            page.locator('#toothChoices button').first.click()
            assert 'T1' in page.inner_text('#toothStat')
            page.locator('#crackChoices button').nth(1).click()
            assert 'C1' in page.inner_text('#bendStat')
            surface_snap('surface-one.png')
            page.locator('#crackChoices button').first.click()
            assert 'T1' in page.inner_text('#toothStat')
            for point in both['pairs']:
                tag=point['tag']
                card='tooth' if point['channel']=='marks' else 'center'
                picker='tooth' if card=='tooth' else 'crack'
                page.locator('#'+picker+'Choices').get_by_text(tag,exact=True).click()
                page.locator('#'+card+'Card').screenshot(path=work/('surface-'+tag+'.png'))
            page.click('#best')
            page.evaluate('window.scrollTo(0,0)')
            page.wait_for_timeout(300)
            page.screenshot(path=work/'both-overlay.png',full_page=True,clip=dict(x=70,y=75,width=1300,height=1185))
            print('Signed',[(p['tag'],p['signed']['featureNormalMM'],p['signed']['featureLocalMM']) for p in both['pairs']])
            page.click('[data-measure="normal"]')
            page.screenshot(path=work/'both-normal.png',full_page=True,clip=dict(x=70,y=75,width=1300,height=1185))
            page.click('[data-measure="distance"]')
            page.screenshot(path=work/'both-distance.png',full_page=True,clip=dict(x=70,y=75,width=1300,height=1185))
            page.click('[data-measure="local"]')
            print('BOTH',[(p['tag'],p['region'],round(p.get('meanDistanceMM',0),3),round(p['peakMM'],3)) for p in both['pairs']])
            (work/'both.json').write_text(json.dumps(both,indent=2))
            assert {p['channel'] for p in both['pairs']}=={'marks','cracks'}
            page.click('#amplify')
            page.screenshot(path=work/'both-magnified.png',full_page=True,clip=dict(x=70,y=75,width=1300,height=986))
            page.click('#amplify')
            with page.expect_download() as table:
                page.click('#savePoints')
            csv=table.value.path().read_bytes()
            assert len(csv.decode('utf-8-sig').splitlines())==1+len(both['pairs'])
            (work/'both.csv').write_bytes(csv)
            for idx,p in enumerate(both['pairs']):
                page.locator('#pairList button').nth(idx).click()
                page.click('#seePart')
                assert page.input_value('#structure')==p['code']
                assert page.is_visible('#signedKey')
                page.locator('.stage').screenshot(path=work/('single-'+p['tag']+'.png'))
                page.click('#allPoints')
            page.click('#viewFour')
        page.click('[data-kind="marks"]')
        count=page.locator('#photoPins button').count()
        print('Detected',count)
        if 'positive' in args.photo.name:
            assert count>0
            page.set_viewport_size(dict(width=1440,height=960))
            page.click('#reset')
            page.wait_for_timeout(300)
            actual=payload()
            page.evaluate('window.scrollTo(0,0)')
            overview('local-comparison.png')
            print('LOCAL',[(p['zone'],p['region'],p['vertex'],round(p['peakMM'],3)) for p in actual['pairs']])
            (work/'tooth.json').write_text(json.dumps(actual,indent=2))
            page.screenshot(path=work/'tooth.png',full_page=True)
            page.locator('#pairList button').first.click()
            page.wait_for_timeout(300)
            page.screenshot(path=work/'tooth-heat.png',full_page=True)
            page.click('#reset')
        page.click('#add')
        frame=page.locator('#photo')
        size=frame.bounding_box()
        # Interior is reserved for fissures, and must reject a tooth label.
        frame.click()
        assert page.locator('#photoPins button').count()==count
        for x,y in [(.18,.26),(.12,.39),(.19,.73),(.80,.26),(.14,.57),(.73,.81),(.21,.35),(.75,.45)]:
            frame.click(position=dict(x=x*size['width'],y=y*size['height']),force=True)
            page.wait_for_timeout(220)
            if page.locator('#photoPins button').count()==count+1:
                break
        assert page.locator('#photoPins button').count()==count+1
        page.click('#remove')
        assert page.locator('#photoPins button').count()==count
        page.click('#overlay')
    with page.expect_download(timeout=30000) as download:
        page.click('#download')
    obj=download.value.path().read_text()
    groups=[line[2:] for line in obj.splitlines() if line.startswith('o ')]
    assert groups==['LV','MYO','RV','LA','RA','AO','PA','LAA','PV','SVC','IVC']
    if args.photo and 'positive' in args.photo.name:
        (work/'tooth.obj').write_text(obj,encoding='utf-8')
    assert obj.count('\nv ')==11571 and obj.count('\nf ')==23080 and 'NaN' not in obj, (obj.count('\nv '),obj.count('\nf '))
    if args.photo:
        page.click('#clear')
        assert page.locator('#preview').is_hidden()
        page.set_input_files('#file',dict(name="invalid.png",mimeType="image/png",buffer=b"invalid"))
        page.locator('.error').wait_for()
    page.goto('about:blank')
    page.goto(url+'#demo',wait_until='networkidle',timeout=90000)
    page.locator('#loading[hidden]').wait_for(state='attached',timeout=60000)
    assert page.is_visible('#toothMap') and page.is_visible('#bendMap') and page.is_visible('#sample')
    assert '手绘示意' in page.inner_text('#surfOrigin')
    print('Checks completed',bad)
    assert not bad
    browser.close()
