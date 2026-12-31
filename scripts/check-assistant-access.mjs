// Replay migrations against a disposable, offline PostgreSQL 17 instance.
// The historical digest prevents older timestamps from bypassing the check.
import {createHash,randomUUID} from 'node:crypto'
import {readdirSync,readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'

const read=file=>readFileSync(file,'utf8').replaceAll('\r\n','\n')
const directory='supabase/migrations/'
const tests='tests/assistant-access/'
const files=readdirSync(directory).filter(f=>f.endsWith('.sql')).sort()
const legacy=createHash('sha256')
let input=read(tests+'bootstrap.sql')+'\n'
let snapshot=false
for(const file of files){
 if(!/^\d{14}_[\w.-]+\.sql$/.test(file))throw Error('Unexpected migration name: '+file)
 const sql=read(directory+file)
 if(file<'20270102'){
  legacy.update(file+'\0'+sql+'\0')
 }else if(!snapshot){
  snapshot=true
  input+=read(tests+'catalog.sql')+'\n'
 }
 // The historical schedules use no-op stubs instead of external services.
 const replay=file<'20270102'?sql.replace(/^create extension if not exists pg_(cron|net);/gim,''):sql
 input+='\\echo '+file+'\n'+replay+'\nRESET ALL;\n'
 // Check each release boundary, even when a later migration would repair it.
 if(file>'20270103090000_private_maintenance_assistant_guard.sql'){
  input+=read(tests+'assert.sql')+'\nRESET ALL;\n'
 }
}
if(!snapshot||legacy.digest('hex')!=='df6b82f98674dea40a89219bd2bde33358ae1662b76cc27168509fcc4d036322'){
 throw Error('Historical migrations changed. Add a new timestamped migration instead.')
}
const done=randomUUID()
for(const file of ['assert.sql','fixtures.sql'])input+=read(tests+file)+'\n'
input+=read('tests/private-job-drafts.sql')+'\n'
input+=read('tests/private-offer-drafts.sql')+'\n'
input+=read('tests/private-listing-drafts.sql')+'\n'
input+=read('tests/offer-period.sql')+'\n'+read('tests/patch-local-matches.sql')+'\n'+read('tests/finish-booking.sql')+'\n'+read('tests/business-inbox.sql')+'\n'+read('tests/my-business.sql')+'\n'+read('tests/home-workspaces.sql')+'\n'+read('tests/job-withdrawal.sql')+'\n'+read('tests/maintenance-assistant.sql')+'\n'+read('tests/property-inbox.sql')+'\n'+read('tests/property-week.sql')+'\n\\echo '+done+'\n'
const args=['-X','-q','-v','ON_ERROR_STOP=1','-o','/dev/null']
const docker=['run','--rm','-i','--network','none','--user','postgres','--entrypoint','bash','postgres:17',
 '-ec',`initdb -D /tmp/check -U postgres -A trust --locale=C --encoding=UTF8 >/dev/null
 pg_ctl -D /tmp/check -l /tmp/log -o "-c listen_addresses='' -k /tmp" -w start
 exec psql -h /tmp -U postgres "$@"`,'bash',...args]
const run=spawnSync('docker',docker,{input,encoding:'utf8',maxBuffer:8*1024*1024})
if(run.error)throw run.error
if(run.status!==0||!run.stdout.trimEnd().endsWith(done)){
 console.error(run.stdout.trim().split('\n').slice(-5).join('\n'))
 console.error(run.stderr.slice(-3500))
 throw Error('Assistant access check did not complete successfully')
}
console.log('Assistant access checks passed across '+files.length+' migrations, including regression fixtures.')
