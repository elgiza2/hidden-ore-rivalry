import os,json,base64,subprocess,hashlib,re
ROOT=os.path.expanduser('~/workspace/projects/boo-mine'); SLUG='elgizanewio-8265'
def call(name,body):
    return subprocess.run(['/opt/hatch/bin/vercel','call-tool','--name',name,'--arguments-json',json.dumps(body)],capture_output=True,text=True,timeout=300)
refs=set()
for dp,dirs,fs in os.walk(os.path.join(ROOT,'src')):
    for f in fs:
        if f.endswith(('.ts','.tsx','.css')):
            refs.update(re.findall(r'@/assets/([A-Za-z0-9_./-]+)',open(os.path.join(dp,f),errors='ignore').read()))
paths=[]
for root in ['src','public']:
    for dp,dirs,fs in os.walk(os.path.join(ROOT,root)):
        for f in sorted(fs):
            rel=os.path.relpath(os.path.join(dp,f),ROOT)
            if rel.startswith('src/assets/') and rel[11:] not in refs: continue
            if rel.endswith('.test.ts') or rel.endswith('.test.tsx'): continue
            paths.append(rel)
paths+=[f for f in ['package.json','bunfig.toml','tsconfig.json','vite.config.ts','tailwind.config.ts','components.json','vercel.json','.npmrc'] if os.path.exists(os.path.join(ROOT,f))]
# i18n split deploy-only
out=subprocess.run(['bun','-e',"import D from './src/lib/i18n-dict.ts'; console.log(JSON.stringify(D))"],cwd=ROOT,capture_output=True,text=True,timeout=120)
dict_obj=json.loads(out.stdout)
items=list(dict_obj.items()); chunks=[dict(items[i::3]) for i in range(3)]
virtual={}
for i,c in enumerate(chunks): virtual[f'src/lib/i18n-dict-{i}.json']=json.dumps(c,ensure_ascii=False).encode()
virtual['src/lib/i18n-dict.ts']=b'import a from "./i18n-dict-0.json";\nimport b from "./i18n-dict-1.json";\nimport c from "./i18n-dict-2.json";\nconst DICT: Record<string,{en:string;ru:string;fa:string}> = {...a,...b,...c} as any;\nexport default DICT;\n'
virtual['src/integrations/supabase/types.ts']=b'export type Json=any;\nexport type Database=any;\nexport type Tables<T=any>=any;\nexport type TablesInsert<T=any>=any;\nexport type TablesUpdate<T=any>=any;\nexport type Enums<T=any>=any;\nexport type CompositeTypes<T=any>=any;\nexport const Constants={} as const;\n'
files=[]; allpaths=paths+[p for p in virtual if p not in paths]
print('files',len(allpaths))
for rel in allpaths:
    data=virtual.get(rel) or open(os.path.join(ROOT,rel),'rb').read()
    if len(data)>45_000 and rel.lower().endswith(('.png','.jpg','.jpeg','.webp')):
        from PIL import Image; import io
        im=Image.open(io.BytesIO(data)); im.thumbnail((800,800)); buf=io.BytesIO()
        if rel.lower().endswith('.png'):
            im.save(buf,'PNG',optimize=True)
            if buf.tell()>45_000: buf=io.BytesIO(); im.convert('RGB').save(buf,'JPEG',quality=80,optimize=True)
        else: im.convert('RGB').save(buf,'JPEG',quality=80,optimize=True)
        if buf.tell()<len(data): data=buf.getvalue()
    if len(data)>90_000: print('BIG',rel,len(data))
    sha=hashlib.sha1(data).hexdigest()
    r=call('upload_file',{'slug':SLUG,'contentLength':len(data),'xVercelDigest':sha,'requestBody':base64.b64encode(data).decode()})
    if r.returncode!=0 or 'isError":true' in r.stdout: print('upload fail',rel,r.stdout[:300])
    files.append({'file':rel,'sha':sha,'size':len(data)})
body={'slug':SLUG,'requestBody':{'name':'boo-mine','target':'production','files':files,'projectSettings':{'framework':'nitro','installCommand':'bun install','buildCommand':'NITRO_PRESET=vercel bun run build'}}}
r=call('create_deployment',body)
print('create_deployment rc',r.returncode); open('/tmp/fero-err.json','w').write(r.stdout); print(r.stderr[:500])
