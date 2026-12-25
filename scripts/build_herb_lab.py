"""Build a self-contained local copy of the research page. No third-party installs."""
from pathlib import Path
import base64
import html
import json
import struct

base=Path(__file__).resolve().parents[1]
web=base/'web'
output=base/'models'/'generated'/'herbs'
output.mkdir(exist_ok=True,parents=True)

def read(rel):
    return (web/rel).read_text(encoding='utf-8')

raw=(web/'assets'/'whole-heart.bin').read_bytes()
n,t,d,v=struct.unpack_from('<4I',raw)
assert (n,t,d,v)==(11571,23080,32,3)
# The offline viewer needs only the reference XYZ, connectivity and labels.
mean=raw[:16+12*(n+t)]+raw[-n:]
payload=base64.b64encode(mean).decode()
modules={name:read(name) for name in ['vendor/three.js','vendor/OrbitControls.js','anatomy.js']+[str(p.relative_to(web).as_posix()) for p in sorted((web/'herbs').glob('*.js'))]}
code="""<script type="module">
const sources=MODULES;
const url=code=>URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
globalThis.meanBytes=Uint8Array.from(atob('PAYLOAD'),x=>x.charCodeAt(0)).buffer;
const loaded=new Map();
function build(name){
  if(loaded.has(name))return loaded.get(name);
  const code=sources[name].replace(/from '([.][^']+)'/g,(_,path)=>{
    const target=new URL(path,'https://local.invalid/'+name).pathname.slice(1);
    return "from '"+build(target)+"'";
  });
  const link=url(code);loaded.set(name,link);return link;
}
await import(build('herbs/app.js'));
</script>"""
code=code.replace('PAYLOAD',payload).replace('MODULES',json.dumps(modules,ensure_ascii=False).replace('<','\\u003c'))
doc=read('herbs.html').replace('<link rel="stylesheet" href="./herbs/layout.css">','<style>'+read('herbs/layout.css')+'</style>')
doc=doc.replace('class="brand" href="./"','class="brand" href="#lab"')
doc=doc.replace('href="./#experiment"','href="https://samsara59.github.io/Tongue2Heart/#experiment"')
doc=doc.replace('href="./vendor/cardioEM-4CH.LICENSE.txt"','href="#licenses"')
licenses='\n'.join(read('vendor/'+lib+'.LICENSE.txt') for lib in ['openheart-ssm','three','cardioEM-4CH'])
doc=doc.replace('<script type="module" src="./herbs/app.js"></script>',
                '<details id="licenses" class="wrap"><summary>OpenHeart-SSM / Three.js / cardioEM-4CH · MIT</summary><pre style="white-space:pre-wrap">'+html.escape(licenses)+'</pre></details>'+code)
target=output/'herb-lab.html'
target.write_text(doc,encoding='utf-8')
print(target,target.stat().st_size)
