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
    page.screenshot(path=work/'desktop.png',full_page=True)
    print('Viewer',page.locator('#loading').is_visible(),bad)
    assert not page.locator('#loading').is_visible()
    assert page.locator('#markers button').count()==4
    page.locator('#samplePins button').first.click()
    assert '顶点' in page.inner_text('#detail')
    before=page.locator('#pairList button').first.inner_text()
    page.click('#flip')
    assert before!=page.locator('#pairList button').first.inner_text()
    page.click('#flip')
    with page.expect_download() as export:
        page.click('#savePairs')
    pairs=json.loads(export.value.path().read_text(encoding='utf-8'))['pairs']
    assert len({(a['name'],a['vertex']) for a in pairs})==4
    assert all(a['ref']!=a['xyz'] and a['depthPct']>0 for a in pairs)
    page.click('#ref')
    assert page.locator('#strength').is_disabled()
    assert page.locator('#pairList').inner_text().count('0.0%')==4
    page.click('#mapped')
    for k in ('wire','cut','plus','minus','reset','cut','wire','about'):
        page.click('#'+k)
    assert 'AUROC' in page.inner_text('#metrics')
    page.keyboard.press('Escape')
    page.set_viewport_size(dict(width=390,height=844))
    page.click('#reset')
    page.wait_for_timeout(350)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.screenshot(path=work/'mobile.png',full_page=True)
    if args.photo:
        page.set_input_files('#file',str(args.photo))
        page.locator('#preview:not([hidden]),.error').first.wait_for(timeout=60000)
        print('Analysis',page.inner_text('#status'),page.inner_text('.results'))
        assert page.locator('#preview').is_visible()
        count=page.locator('#photoPins button').count()
        print('Detected',count)
        if 'positive' in args.photo.name:
            assert count>0
        page.click('#add')
        page.locator('#photo').click(position={'x':6,'y':4})
        assert page.locator('#photoPins button').count()==count+1
        page.click('#remove')
        assert page.locator('#photoPins button').count()==count
        page.click('#overlay')
    with page.expect_download(timeout=30000) as download:
        page.click('#download')
    obj=download.value.path().read_text()
    assert obj.count('\nv ')==82066 and obj.count('\nf ')==164119 and 'NaN' not in obj, (obj.count('\nv '),obj.count('\nf '))
    if args.photo:
        page.click('#clear')
        assert page.locator('#preview').is_hidden()
        page.set_input_files('#file',dict(name="invalid.png",mimeType="image/png",buffer=b"invalid"))
        page.locator('.error').wait_for()
    print('Checks completed',bad)
    assert not bad
    browser.close()
