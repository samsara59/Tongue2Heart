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
    def overview(name):
        bounds=page.locator('.comparePanel').bounding_box()
        page.screenshot(path=work/name,clip=dict(x=70,y=80,width=1300,height=bounds['y']+bounds['height']-56))
    assert page.is_visible('#refScale')
    assert page.locator('#rankingParts button').count()==3
    page.screenshot(path=work/'best.png',full_page=True,clip=dict(x=70,y=75,width=1300,height=865))
    page.click('#mapped')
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
    assert len(first['weights'])==24*32 and first['seed']==0
    assert all(p['peakMM']>0 and p['ref']!=p['xyz'] for p in first['pairs'])
    print('First',first['weights'][:5],[(p['region'],p['vertex'],p['peakMM']) for p in first['pairs']])
    assert first['source']=='public example'
    assert first['direction']==first['zeroNoiseChoice']==min(first['zeroNoiseRMSE'],key=first['zeroNoiseRMSE'].get)
    assert len(first['reference']['stats'])==11
    assert first['reference']['above']==sum(p['above'] for p in first['reference']['stats'])
    assert first['reference']['vertices']==11571
    assert page.is_visible('#scale')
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
    page.locator('#pairList button').nth(2).click()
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
    assert page.locator('#photoPins button').count()>=3
    page.click('[data-kind="probe"]')
    page.locator('#photo').click()
    assert page.locator('#photoPins button').count()==1
    with page.expect_download() as dense:
        page.click('#saveField')
    out=json.loads(dense.value.path().read_text(encoding='utf-8'))
    assert len(out['distance'])==11571
    assert abs(max(out['distance'])-out['point']['peakMM'])<.0001
    assert payload()['weights']==second['weights']
    page.click('#best')
    assert payload()['weights']==first['weights']
    assert page.is_visible('#refScale')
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
    page.set_viewport_size(dict(width=390,height=844))
    page.click('#reset')
    page.wait_for_timeout(350)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.screenshot(path=work/'mobile.png',full_page=True)
    if args.photo:
        page.click('#clear')
        page.set_input_files('#file',str(args.photo))
        page.locator('#preview:not([hidden]),.error').first.wait_for(timeout=60000)
        print('Analysis',page.inner_text('#status'),page.inner_text('.results'))
        assert page.locator('#preview').is_visible()
        assert payload()['weights']!=first['weights']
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
        page.locator('#photo').click()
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
    print('Checks completed',bad)
    assert not bad
    browser.close()
