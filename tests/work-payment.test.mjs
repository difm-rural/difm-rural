import test from 'node:test'
import assert from 'node:assert/strict'
import {bankDetails,receiptAmount} from '../shared/workPayment.ts'
import {chatEventText} from '../shared/chatEvents.ts'

test('saved transfer instructions keep leading zeros and reject malformed details',()=>{
 assert.deepEqual(bankDetails(' Pat ','01 0023 0000123 00'),{account_name:'Pat',account_number:'01-0023-0000123-00'})
 assert.equal(bankDetails('Pat','01-0023-0000123-000').account_number,'01-0023-0000123-000')
 assert.equal(bankDetails('Pat','123'),null)
 assert.equal(bankDetails('Pat\nOther','01-0023-0000123-000'),null)
})
test('receipt must match the full agreed amount and a real non-future date',()=>{
 const day='2026-12-30'
 assert.equal(receiptAmount('250.00',day,day,250),250)
 for(const invalid of ['0','320','250.001','2.5e2'])assert.equal(receiptAmount(invalid,day,day,250),null)
 for(const invalid of ['2026-02-30','2026-12-31',''])assert.equal(receiptAmount('250',invalid,day,250),null)
 assert.equal(chatEventText('Payment marked received ✓ · $1,250.50 NZD',false,'Pat'),'Pat confirmed receiving $1,250.50 NZD')
 assert.equal(chatEventText('Payment marked received ✓',true),'Payment marked received by you')
})
