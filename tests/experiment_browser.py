"""Trace a public sample from its generator output through a local roll-out."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import argparse
import json
import math
from playwright.sync_api import sync_playwright

parser=argparse.ArgumentParser()
parser.add_argument('--url')
args=parser.parse_args()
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
    page=browser.new_page(viewport={'width':1440,'height':980})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda r:errors.append(r.url) if r.method!='GET' or not r.url.startswith((url,'blob:','data:')) else None)
    page.on('console',lambda m:print(m.text[:180]) if m.type=='error' else None)
    def export(selector):
        with page.expect_download() as dl:
            page.click(selector)
        return json.loads(dl.value.path().read_text(encoding='utf8'))
    def load(link):
        page.goto(link,wait_until='networkidle',timeout=90000)
        page.locator('#loading[hidden]').wait_for(state='attached',timeout=60000)
        page.locator('#expReady').wait_for()
    load(url)
    assert '公开舌照' in page.inner_text('#expOrigin')
    sample=export('#savePairs')
    page.click('#toExperiment')
    page.click('#expRun')
    page.locator('#expResult').wait_for()
    page.locator('#experiment').screenshot(path=work/'experiment.png')
    assert page.locator('#expBars button').count()==8
    assert page.locator('#expTable div').count()==45
    point=sample['pairs'][int(page.input_value('#expPoint'))]
    rec=export('#expSave')
    assert point['vertex']==rec['vertex'] and point['code']==rec['part']
    assert math.dist(point['xyz'],rec['xyzMM'])<0.0001
    assert abs(rec['balance']-1)<1e-9 and len(rec['frames'])==25
    page.locator('#expRoles button').last.click()
    assert page.locator('#expHerb a').count()>0
    page.click('#expEvidence summary')
    assert str(rec['vertex']) in page.inner_text('#localStatus')
    assert page.locator('#compareWorld tr').count()==5
    if not args.url:
        observations=[[[[1,2],[3,4],[5,6]]]*2]*3
        fixture=dict(version=1,streams=dict(assay=dict(times=[1,2],axes=['B','C','interaction'],
            controls=[dict(materials=['ds','schisandra','white'],structure=point['code'],
                           vertex=rec['vertex'],observed=observations,forecast=observations)])))
        page.set_input_files('#siteFile',dict(name='test.json',mimeType='application/json',
            buffer=json.dumps(fixture).encode()))
        page.locator('#localChart .graph').wait_for()
        assert page.is_hidden('#expResult')
        page.click('#forget')
        assert page.is_hidden('#localControls')
        page.click('#expRun')
    print('public',rec['vertex'],rec['part'],rec['mark'],len(rec['patch']),rec['ranking'][0]['action']['key'],rec['ranking'][0]['hold'])
    page.click('#expBars [data-arm=""]')
    assert page.inner_text('#expScore')=='0.0%'
    page.click('#expBars [data-arm="ABC"]')
    page.click('[data-map="arrival"]')
    assert '到达' in page.inner_text('#expLimit')
    page.click('#expAnimate')
    page.locator('#expAnimate',has_text='暂停').wait_for()
    assert int(page.input_value('#expTime'))<24
    page.click('#expAnimate')
    page.select_option('#expEffect','none')
    assert page.is_hidden('#expResult')
    page.click('#expBegin')
    assert '并列' in page.inner_text('#expChoice')
    assert page.inner_text('#expScore')=='0.0%'
    page.select_option('#expEffect','unit')
    page.select_option('#expPart','MYO')
    page.select_option('#expZone','3')
    assert page.is_hidden('#expResult')
    page.click('#expRun')
    page.locator('#expCanvas').click()
    assert page.is_hidden('#expResult') and page.input_value('#expPoint')=='manual'
    page.click('[data-ui="isolate"]')
    page.click('#expRun')
    page.click('#viewFour')
    page.locator('#directions button[aria-pressed="false"]').first.click()
    assert page.is_hidden('#expResult')
    page.click('#surfaceTab')
    page.click('#expRun')
    if not args.url:
        page.set_input_files('#file','web/assets/example.jpg')
        page.locator('#expOrigin',has_text='本地舌照').wait_for()
        assert page.is_hidden('#expResult')
    page.goto('about:blank')
    load(url+'#demo')
    assert '手绘' in page.inner_text('#expOrigin')
    page.locator('#pairList button').nth(1).click()
    assert page.input_value('#expPoint')=='1'
    page.click('#expRun')
    page.set_viewport_size({'width':390,'height':844})
    page.locator('#experiment').screenshot(path=work/'experiment-phone.png')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    assert not errors,errors
    print('same mesh, paired vertex, rules, controls, replay, changes, mobile and GET-only OK')
    browser.close()
if not args.url:
    server.shutdown()
