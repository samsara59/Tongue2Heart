"""Check the bundled app and the served module graph without sending user data."""
from pathlib import Path
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright
import json

out=Path('models/generated/herbs')
offline=(out/'herb-lab.html').resolve().as_uri()
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory='web'))
Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:%d/'%server.server_port
with sync_playwright() as pw:
    edge=Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
    browser=pw.chromium.launch(executable_path=str(edge) if edge.exists() else None,headless=True,args=['--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    page=browser.new_page(viewport={'width':1460,'height':1030})
    page.set_default_timeout(8500)
    errors=[]
    page.on('pageerror',lambda exc:errors.append(str(exc)[:250]))
    page.on('request',lambda r:errors.append(r.url[:160]) if not r.url.startswith((offline,url,'blob:','data:')) else None)
    for src in [offline,url+'herbs.html']:
        page.goto(src,wait_until='networkidle')
        print('loaded',src,errors,flush=True)
        page.locator('#wave .graph:first-of-type').wait_for()
        assert page.is_hidden('#meshError') and page.locator('#index tr').count()==13
        assert page.locator('#works tr').count()==6
        assert '升浮上达' in page.inner_text('#entry')
        assert '上达、外散记载' in page.inner_text('#entry .refs')
        assert page.locator('input[type=range]').count()==0
        assert page.locator('#wave .graph').count()==2
        assert page.locator('#response .graph').count()==1
        assert page.locator('#cellbars .measurement').count()==6
        assert page.locator('#profiles .measurement').count()==4
        assert page.locator('#pairBars .measurement').count()==5
        assert page.locator('#compareWorld tr').count()==5
        assert '联合模型' in page.inner_text('#wave')
        assert '未知' in page.inner_text('#localStatus')
        assert '1.237' in page.inner_text('#pairValues')
        page.select_option('#pairCompound','2')
        assert '留出组织浓度预测' in page.inner_text('#pairValues')
        page.select_option('#pairCompound','0')
        page.select_option('#pairTime','1')
        assert '1.237' not in page.inner_text('#pairValues')
        page.select_option('#pairTime','0')
        page.click('#exposures summary')
        assert page.locator('#exposure .graph').count()==1
        page.click('#exposures summary')
        assert 'ADRB1' in page.inner_text('#overlap')
        page.evaluate('window.scrollTo(0,0)')
        page.wait_for_timeout(200)
        page.screenshot(path='.work/herbs-test.png')
        if src==offline:
            page.screenshot(path=out/'lab.png')
        page.select_option('#trial','1')
        page.select_option('#signal','2')
        assert 'QRS' in page.inner_text('#accuracy')
        page.select_option('#case','2')
        page.select_option('#compound','1')
        page.select_option('#tissueOrgan','3')
        page.select_option('#compoundTarget','DOFETILIDE')
        assert '无交集' in page.inner_text('#overlap')
        page.select_option('#organ','LA')
        page.check('#isolate')
        page.click('#lookUp')
        assert page.locator('#papers article').count()==1
        page.select_option('#region','IVC')
        assert page.locator('#papers .empty').count()==1
        page.fill('#search','牛膝')
        page.locator('#family [data-id=wineNx]').click()
        assert '酒炙' in page.inner_text('#entry')
        page.fill('#search','葱')
        page.locator('#entries [data-id=white]').click()
        assert '方向为文献线索' in page.inner_text('#entry')
        page.select_option('#organ','MYO')
        assert '没有独立' in page.inner_text('#wave')
        page.locator('#heart').click()
        with page.expect_download() as lib:
            page.click('#allSources summary')
            page.click('#saveLibrary')
        data=json.loads(lib.value.path().read_text(encoding='utf8'))
        assert len(data['herbs'])==13
        assert set(data['support'])==set(data['sources'])
        if src==offline:
            lib.value.save_as(out/'sources.json')
            with page.expect_download() as exp:
                page.click('#export')
            exp.value.save_as(out/'evaluation.json')
            assert json.loads(exp.value.path().read_text(encoding='utf8'))['version']==4
        # Ephemeral layout fixture only. No fake observation enters results.js.
        axis=[[[[0,0],[0,0],[0,0]],[[1,1],[1,1],[1,1]]]]*3
        control=dict(materials=['ds','schisandra','white'],structure='MYO',vertex=2309,
                     observed=axis,forecast=axis)
        fixture=dict(version=1,streams=dict(assay=dict(times=[1,2],axes=['B','C','interaction'],controls=[control])))
        def load_fixture():
            page.set_input_files('#siteFile',dict(name='fixture.json',mimeType='application/json',
                                 buffer=json.dumps(fixture).encode()))
        load_fixture()
        page.locator('#localChart .graph').wait_for()
        assert '2309' in page.inner_text('#pickInfo')
        assert page.input_value('#organ')=='MYO'
        page.select_option('#contrast','2')
        assert '交互' in page.inner_text('#localStatus')
        with page.expect_download() as public:
            page.click('#export')
        assert 'assay' not in json.loads(public.value.path().read_text(encoding='utf8'))['world']['streams']
        page.click('#forget')
        assert page.is_hidden('#localControls')
        control['structure']='LA'
        load_fixture()
        page.wait_for_function("document.querySelector('#localNote').innerText.includes('未读取')")
        page.select_option('#organ','LV')
        page.set_viewport_size({'width':390,'height':844})
        page.evaluate('window.scrollTo(0,0)')
        page.wait_for_timeout(200)
        page.screenshot(path='.work/herbs-mobile.png')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.set_viewport_size({'width':1460,'height':1030})
    page.goto(url+'#demo',wait_until='networkidle',timeout=45000)
    page.locator('#loading[hidden]').wait_for(state='attached',timeout=45000)
    assert page.locator('#surfaceInk').is_visible()
    page.click('.herbLink')
    page.locator('#wave .graph:first-of-type').wait_for()
    assert not errors, errors
    print('offline, online modules, original 3D page and mobile OK')
    browser.close()
server.shutdown()
