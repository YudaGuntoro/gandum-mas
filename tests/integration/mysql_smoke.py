"""Run from any directory after a Release build. Requires Python + PyMySQL and MySQL 8 binaries.
Uses loopback ports 33318/5242, a new .verify-mysql-* directory, and only synthetic data.
Stops only its own child processes on exit. It never connects to an existing application database.
"""
import atexit, tempfile, os
processes=[]
def stop_children():
 for process in reversed(processes):
  if process.poll() is None:
   # mysqld on Windows can spawn a server child; terminate only our process tree.
   subprocess.run(['taskkill','/PID',str(process.pid),'/T','/F'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=subprocess.CREATE_NO_WINDOW)
   try: process.wait(timeout=10)
   except Exception: process.kill()
atexit.register(stop_children)
from pathlib import Path
import subprocess, time, socket, json
root=Path(__file__).resolve().parents[2]; area=Path(tempfile.mkdtemp(prefix='.verify-mysql-',dir=root)); data=area/'mysql-data'; data.mkdir()
bin=Path(os.environ.get('MYSQL_BIN_DIRECTORY','C:/Program Files/MySQL/MySQL Server 8.0/bin')); flags=subprocess.CREATE_NO_WINDOW|subprocess.CREATE_NEW_PROCESS_GROUP
for port in (33318,5242):
 with socket.socket() as probe:
  probe.bind(('127.0.0.1',port))
with (area/'mysql-init.log').open('wb') as log:
 subprocess.run([str(bin/'mysqld.exe'),'--no-defaults','--initialize-insecure',f'--basedir={bin.parent}',f'--datadir={data}'],stdout=log,stderr=log,check=True,creationflags=flags)
with (area/'mysql.log').open('ab',buffering=0) as log:
 p=subprocess.Popen([str(bin/'mysqld.exe'),'--no-defaults','--console',f'--basedir={bin.parent}',f'--datadir={data}','--bind-address=127.0.0.1','--port=33318','--mysqlx=0'],stdout=log,stderr=log,creationflags=flags)
processes.append(p)
(area/'mysql.pid').write_text(str(p.pid))
for _ in range(50):
 try:
  with socket.create_connection(('127.0.0.1',33318),timeout=1):break
 except OSError: time.sleep(.5)
else: raise RuntimeError('Isolated database did not start')
with (area/'schema.log').open('wb') as log:
 subprocess.run([str(bin/'mysql.exe'),'--no-defaults','--host=127.0.0.1','--port=33318','--user=root'],input=(root/'database/gandum_mas_oee.sql').read_bytes(),stdout=log,stderr=log,check=True,creationflags=flags)
print('Isolated MySQL test instance initialized on loopback port 33318. Existing databases unchanged.')

from pathlib import Path
import os, subprocess, json, secrets, hashlib, base64, time, urllib.request, urllib.error, http.cookiejar, concurrent.futures
import pymysql
api='http://localhost:5242'
password=secrets.token_urlsafe(24); key=secrets.token_urlsafe(64)
c=pymysql.connect(host='127.0.0.1',port=33318,user='root',database='db_gandum_mas_oee',autocommit=True)
with c.cursor() as q:
 salt=secrets.token_bytes(16); verifier='pbkdf2-sha256$600000$'+base64.b64encode(hashlib.pbkdf2_hmac('sha256',password.encode(),salt,600000,32)).decode()
 for user,role in [('audit-admin','ADMIN'),('audit-operator','OPERATOR'),('audit-viewer','VIEWER')]:
  q.execute('INSERT INTO users(username,full_name,role,status,password_hash,password_salt) VALUES(%s,%s,%s,%s,%s,%s)',(user,user,role,'ACTIVE',verifier,base64.b64encode(salt).decode()))
env=os.environ.copy(); env.update({'ASPNETCORE_ENVIRONMENT':'Development','ConnectionStrings__DefaultConnection':'Server=127.0.0.1;Port=33318;User ID=root;Database=db_gandum_mas_oee;SslMode=None;AllowPublicKeyRetrieval=True;', 'Jwt__SigningKey':key,'Cors__AllowedOrigins__0':'http://localhost:3000','ASPNETCORE_URLS':api})
env['RepairGuides__StoragePath']=str(area/'repair-guides')
with (area/'isolated-api.log').open('ab',buffering=0) as log:
 proc=subprocess.Popen(['dotnet',str(root/'GandumMasOee.WebAPI/bin/Release/net8.0/GandumMasOee.WebAPI.dll')],cwd=root/'GandumMasOee.WebAPI',env=env,stdout=log,stderr=log,creationflags=subprocess.CREATE_NO_WINDOW|subprocess.CREATE_NEW_PROCESS_GROUP)
processes.append(proc)
(area/'isolated-api.pid').write_text(str(proc.pid))
for _ in range(40):
 try:
  if urllib.request.urlopen(api+'/health/ready',timeout=2).status==200:break
 except Exception: time.sleep(.5)
else:raise RuntimeError('Isolated API unavailable')
jar=http.cookiejar.CookieJar();opener=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar));checks=[]
def req(method,path,body=None,expected=200):
 data=None if body is None else json.dumps(body).encode()
 r=urllib.request.Request(api+path,data=data,method=method,headers={'Content-Type':'application/json','Origin':'http://localhost:3000','X-Requested-With':'XMLHttpRequest'})
 try:
  with opener.open(r,timeout=30) as response: status=response.status; raw=response.read()
 except urllib.error.HTTPError as e:status=e.code;raw=e.read()
 if status!=expected:raise AssertionError(f'{method} {path}: expected {expected}, got {status}; '+raw[:500].decode(errors='replace'))
 checks.append({'method':method,'path':path,'status':status})
 try:return json.loads(raw)
 except Exception:return raw
req('POST','/api/auth/login',{'username':'audit-admin','password':password})
req('GET','/swagger/v1/swagger.json')
loc=req('POST','/api/oee/locations',{'name':'Audit location'})['id']
m=req('POST','/api/oee/machines',{'name':'Audit machine','locationId':loc})['id']
part=req('POST',f'/api/oee/machine-parts/{m}',{'name':'Audit bearing','installedDate':'2025-01-01','serviceLife':1,'lifeUnit':'MONTHS'})['id']
def submit_part_work(completed, include_photo, expected):
 boundary='audit-part-work-boundary'
 chunks=[]
 for name,value in [('workDate','2025-02-01'),('notes','Replacement completed'),('completed',str(completed).lower())]:
  chunks.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode())
 if include_photo:
  chunks.append(f'--{boundary}\r\nContent-Disposition: form-data; name="photo"; filename="evidence.png"\r\nContent-Type: image/png\r\n\r\n'.encode()+b'\x89PNG\r\n\x1a\nexample\r\n')
 chunks.append(f'--{boundary}--\r\n'.encode())
 request=urllib.request.Request(api+f'/api/oee/part-work/{m}/{part}',data=b''.join(chunks),method='POST',headers={'Content-Type':f'multipart/form-data; boundary={boundary}','Origin':'http://localhost:3000','X-Requested-With':'XMLHttpRequest'})
 try:
  with opener.open(request,timeout=30) as response: status=response.status; raw=response.read()
 except urllib.error.HTTPError as error: status=error.code; raw=error.read()
 assert status==expected,(status,raw)
 return json.loads(raw) if status==200 else None
submit_part_work(False,True,400)
submit_part_work(True,False,400)
with c.cursor() as q:
 q.execute('SELECT LastReplacedDate FROM oee_machine_parts WHERE Id=%s',(part,)); assert q.fetchone()[0] is None
entry=submit_part_work(True,True,200)
with c.cursor() as q:
 q.execute('SELECT LastReplacedDate FROM oee_machine_parts WHERE Id=%s',(part,)); assert q.fetchone()[0].isoformat()=='2025-02-01'
assert req('GET',f'/api/oee/part-work/{m}/{part}/{entry["id"]}/photo').startswith(b'\x89PNG')
p=req('POST','/api/oee/products',{'name':'Audit product','unit':'unit','idealCycleSeconds':60})['id']
s=req('POST','/api/oee/shifts',{'name':'Audit shift','startTime':'08:00','endTime':'16:00','breakMinutes':0})['id']
t=req('POST','/api/oee/downtime-types',{'name':'Audit failure','category':'UNPLANNED','countsForOee':True})['id']
planbody={'date':'2026-12-18','machineId':m,'productId':p,'shiftId':s,'excludedMinutes':0,'offProduction':False,'usePlannedDowntime':True}
plan=req('POST','/api/oee/workflow/plans',planbody)['id']
req('POST',f'/api/oee/plans/{plan}/decision',{'action':'submit'},409)
eventbody={'planId':plan,'externalId':'audit-evt-1','startAt':'2026-12-18T09:00:00','endAt':'2026-12-18T09:30:00'}
event=req('POST','/api/oee/machine-downtime-events',eventbody)['id']
assert req('POST','/api/oee/machine-downtime-events',eventbody)['id']==event
req('POST','/api/oee/machine-downtime-events',{**eventbody,'endAt':'2026-12-18T09:40:00'},409)
req('PUT',f'/api/oee/workflow/plans/{plan}',{**planbody,'date':'2026-12-19'},409)
req('DELETE',f'/api/oee/workflow/plans/{plan}',expected=409)
downtime=req('POST',f'/api/oee/machine-downtime-events/{event}/confirm',{'downtimeTypeId':t,'reason':'Audit failure'})['id']
req('POST',f'/api/oee/machine-downtime-events/{event}/confirm',{'downtimeTypeId':t,'reason':'Again'},409)
repair={'repairStartAt':'2026-12-18T09:05:00','repairEndAt':'2026-12-18T09:25:00','cause':'Audit','actionTaken':'Audit repair'}
req('PUT',f'/api/oee/maintenance-repairs/{downtime}',repair)
req('DELETE',f'/api/oee/maintenance-repairs/{downtime}',expected=204)
with c.cursor() as q:
 q.execute('SELECT COUNT(*) FROM oee_downtimes WHERE Id=%s',(downtime,));assert q.fetchone()[0]==1
req('PUT',f'/api/oee/maintenance-repairs/{downtime}',repair)
workbody={'machineId':m,'startAt':'2026-12-18T10:00:00','endAt':'2026-12-18T10:30:00','problem':'Audit work','cause':'Audit','actionTaken':'Audit fix'}
work=req('POST','/api/oee/maintenance-repairs/work',workbody)['id']
req('PUT',f'/api/oee/maintenance-repairs/work/{work}',{**workbody,'cause':'Updated'})
req('DELETE',f'/api/oee/maintenance-repairs/work/{work}',expected=204)
req('POST','/api/oee/maintenance-repairs/work',workbody)
req('POST',f'/api/oee/plans/{plan}/finish-production',{})
req('PUT',f'/api/oee/workflow/quality/{plan}',{'totalCount':400,'rejects':[{'category':'Reject','quantity':20}]})
req('POST',f'/api/oee/plans/{plan}/decision',{'action':'submit'})
req('POST',f'/api/oee/plans/{plan}/decision',{'action':'approve'})
req('PUT',f'/api/oee/workflow/quality/{plan}',{'totalCount':400,'rejects':[{'category':'Reject','quantity':20}],'notes':'Updated after approval'})
with c.cursor() as q:
 q.execute('SELECT Status, ReviewedBy, ReviewedAt FROM oee_plans WHERE Id=%s',(plan,)); status, reviewed_by, reviewed_at=q.fetchone(); assert (status,reviewed_by,reviewed_at)==('PENDING',None,None)
req('PUT',f'/api/oee/workflow/quality/{plan}',{'totalCount':400,'rejects':[{'category':'Reject','quantity':20}],'notes':'Updated while pending'})
req('POST',f'/api/oee/plans/{plan}/decision',{'action':'approve'})
report=req('GET','/api/oee/report?from=2026-12-18&to=2026-12-18&status=APPROVED')
assert abs(report['summary']['oee']-(380/480))<.000001
for kind in ['performance','calculation','downtime','quality','approval','analytics','reliability']:
 data=req('GET',f'/api/oee/export/{kind}?from=2026-12-18&to=2026-12-18&status=APPROVED');assert data.startswith(b'PK')
req('GET','/api/oee/workflow/logs')
# Concurrent creation on the unique machine/date/shift must not create two plans.
other={**planbody,'date':'2026-12-19'}
import threading
cookie='; '.join(x.name+'='+x.value for x in jar)
def race(_):
 request=urllib.request.Request(api+'/api/oee/workflow/plans',data=json.dumps(other).encode(),method='POST',headers={'Content-Type':'application/json','Origin':'http://localhost:3000','X-Requested-With':'XMLHttpRequest','Cookie':cookie})
 try:
  with urllib.request.urlopen(request,timeout=30) as r:return r.status
 except urllib.error.HTTPError as e:return e.code
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool: outcomes=list(pool.map(race,range(2)))
assert sorted(outcomes)==[200,409],outcomes
import importlib.util, datetime
spec=importlib.util.spec_from_file_location('oee_demo_seed',root/'scripts/seed_demo.py'); demo=importlib.util.module_from_spec(spec); spec.loader.exec_module(demo)
seed_api=demo.Api(api,'http://localhost:3000',opener)
seed_counts=demo.seed(seed_api,datetime.date(2026,12,19)); assert seed_counts=={'created':28,'skipped':0,'approved':12,'pending':2,'draft':14},seed_counts
repeat_counts=demo.seed(seed_api,datetime.date(2026,12,19)); assert repeat_counts['created']==0 and repeat_counts['skipped']==28,repeat_counts
with c.cursor() as q:
 q.execute('SELECT COUNT(*) FROM oee_plans WHERE Date=%s AND MachineId=%s AND ShiftId=%s',('2026-12-19',m,s));assert q.fetchone()[0]==1
 q.execute('SELECT Id FROM access_roles WHERE BaseRole=%s AND IsBuiltIn=TRUE',('VIEWER',));role=q.fetchone()[0]
 q.execute('INSERT IGNORE INTO access_role_pages(RoleId,PageKey,CanUpdate,CanDelete) VALUES(%s,%s,0,0)',(role,'maintenance_mttr'))
 q.execute('UPDATE access_role_pages SET CanUpdate=0,CanDelete=0 WHERE RoleId=%s AND PageKey=%s',(role,'maintenance_mttr'))
req('POST','/api/auth/logout',{})
req('GET','/api/oee/masters',expected=401)
req('POST','/api/auth/login',{'username':'audit-viewer','password':password})
req('GET','/api/oee/maintenance-repairs/work')
req('POST','/api/oee/maintenance-repairs/work',workbody,403)
req('DELETE',f'/api/oee/maintenance-repairs/{downtime}',expected=403)
# Exercise an actual dependency outage on this script's disposable database.
c.close()
subprocess.run([str(bin/'mysqladmin.exe'),'--no-defaults','--host=127.0.0.1','--port=33318','--user=root','shutdown'],check=True,creationflags=flags)
processes[0].wait(timeout=20)
req('GET','/health/live')
req('GET','/health/ready',expected=503)
failure=req('POST','/api/auth/login',{'username':'audit-admin','password':password},503)
assert failure['status']==503 and failure['traceId']
assert password not in json.dumps(failure) and 'Server=' not in json.dumps(failure)
# No reusable credentials are written to the report.
(area/'integration-results.json').write_text(json.dumps({'checks':checks,'concurrent_plan_creation':outcomes,'oee':report['summary']['oee'],'database':'isolated MySQL 33318'},indent=2))
print(f'PASS: {len(checks)} real-MySQL HTTP checks, 7 XLSX exports, independent grants, session revocation, database outage and concurrent duplicate protection. OEE matches 380/480.')
