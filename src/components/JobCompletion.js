import {onBadgeRefresh} from '../lib/badgeEvents'
import React, { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import { supabase } from '../lib/supabase'
import { formatMoney } from '../../shared/formatting.js'
import { colors } from '../theme/tokens'

export function useJobCompletion(job, viewer) {
  const [result, setResult] = useState(null)
  const id = job.status === 'completed' && viewer ? job.id : null
  useEffect(() => {
    if (!id) return
    let active = true
    const load=()=>supabase.from('job_completions').select('note,final_total').eq('job_id', id).maybeSingle()
      .then(({data,error}) => {
        if (active) setResult({id,viewer,...data,error})
      })
    load()
    const stop=onBadgeRefresh(load)
    return () => { active = false;stop() }
  }, [id, viewer])
  return id && result?.id === id && result.viewer === viewer ? result : null
}

export function JobCompletion({record}) {
  if (record?.error) return <Text accessibilityRole="alert">Could not load final details. Reopen this job before settling payment.</Text>
  if (!record?.note && record?.final_total == null) return null
  return <View style={{padding:16,backgroundColor:colors.white,borderRadius:12,marginBottom:12,gap:8}}>
    <Text style={{fontWeight:'700'}}>Completion details</Text>
    {!!record.note && <Text>{record.note}</Text>}
    {record.final_total != null && <Text>Agreed final total · {formatMoney(record.final_total)}</Text>}
  </View>
}
