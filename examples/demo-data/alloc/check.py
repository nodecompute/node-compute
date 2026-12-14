import json,hashlib
a=json.load(open('plan.json'))
assert sum(x['count'] for x in a['rows'])==a['tasks']==4096
for i,r in enumerate(a['rows']):
 p=json.load(open('proof-%s.json'%(i+1)))
 assert p==r['proof']
 h=hashlib.sha256(('BIFOLD/1|'+p['key']+'|'+p['value']).encode()).digest()
 for s in p['siblings']:
  b=bytes.fromhex(s['hash'])
  h=hashlib.sha256(b'\1'+(b+h if s['left'] else h+b)).digest()
 assert h.hex()==p['root']==a['root']
print('Verified',a['slot'],[r['count'] for r in a['rows']])
