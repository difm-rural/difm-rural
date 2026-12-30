import test from 'node:test'
import assert from 'node:assert/strict'
import {previousOfferChoice,previousTerms} from '../shared/pausedJob.ts'
import {jobNextMove} from '../shared/nextMove.ts'
import {isJobActive,jobStatusLabel} from '../src/lib/lifecycle.js'

test('paused jobs stay accessible and keeping one paused clears the Home action',()=>{
 assert.equal(isJobActive('paused'),true)
 assert.equal(jobStatusLabel('paused'),'Paused')
 assert.equal(jobNextMove({status:'paused'},'requester').needsAction,true)
 assert.equal(jobNextMove({status:'paused',pause_acknowledged:true},'requester').needsAction,false)
})

test('the previous provider decides availability before a requester may book them',()=>{
 assert.deepEqual(previousOfferChoice(true,null).actions,['ask'])
 assert.deepEqual(previousOfferChoice(true,'asked').actions,[])
 assert.deepEqual(previousOfferChoice(false,'asked').actions,['confirm','decline'])
 assert.deepEqual(previousOfferChoice(true,'confirmed').actions,['accept'])
 assert.deepEqual(previousOfferChoice(true,'declined').actions,[])
 assert.deepEqual(previousOfferChoice(false,'confirmed').actions,[])
 assert.match(previousTerms({type:'hourly',amount:35,duration:'3 hours'}),/35\/hr\n3 hours/)
})
