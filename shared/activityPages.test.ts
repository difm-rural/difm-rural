import test from 'node:test'
import assert from 'node:assert/strict'
import {activityPages, activityRelated} from './activityPages.ts'

test('paged withdrawals tolerate overlap and fail visibly on a broken later page', async()=>{
  const rows=Array.from({length:201},(_,i)=>({job_id:i}))
  const first=rows.slice(0,200)
  const result=await activityPages({range:async from=>({data:from?rows.slice(199):first,error:null})},'job_id')
  assert.deepEqual(result.data,rows)
  const broken=await activityPages({range:async from=>{
    if(from)throw new Error('connection lost')
    return {data:first,error:null}
  }},'job_id')
  assert.ok(broken.error)
  assert.deepEqual(broken.data,[])
})

test('profile requests bound and deduplicate the UUID list',async()=>{
  const ids=Array.from({length:205},(_,i)=>String(i))
  const result=await activityRelated([...ids,...ids],batch=>({range:async()=>{
    assert.ok(batch.length<=100)
    return {data:batch.map(id=>({id})),error:null}
  }}))
  assert.deepEqual(result.data.map(row=>row.id),ids)
})
