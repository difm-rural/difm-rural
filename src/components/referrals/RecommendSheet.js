// "Know someone?": recommend a member for an open job, or share a link with
// someone not on Rural Connections. One screen: My People, member search, an
// optional note, and the share-link option. No phone numbers are read or kept;
// the link goes out through the phone's own share sheet.
import React, { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import FullScreenSheet from '../FullScreenSheet'
import Button from '../Button'
import Icon from '../Icon'
import { ConnectionAvatar } from '../ConnectionAvatar'
import { colors } from '../../theme/tokens'
import { createReferral, createReferralInvite, loadRecommendablePeople, searchRecommendableMembers } from '../../lib/referrals'
import { firstName, referralErrorMessage, referralShareText, REFERRAL_NOTE_MAX, REFERRAL_NOTE_PLACEHOLDER } from '../../../shared/referrals'

export default function RecommendSheet({ visible, job, viewerId, onClose, onSent }) {
  const [people, setPeople] = useState(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [chosen, setChosen] = useState(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const searchId = useRef(0)

  useEffect(() => {
    if (!visible || !viewerId) return
    setChosen(null); setNote(''); setQuery(''); setResults([]); setError('')
    let live = true
    loadRecommendablePeople(viewerId, job.requester_id)
      .then(rows => { if (live) setPeople(rows) })
      .catch(() => { if (live) setPeople([]) })
    return () => { live = false }
  }, [visible, viewerId, job?.id])

  useEffect(() => {
    const text = query.trim()
    const id = ++searchId.current
    if (text.length < 2) { setResults([]); setSearching(false); return undefined }
    setSearching(true)
    const timer = setTimeout(() => {
      searchRecommendableMembers(job.id, text)
        .then(rows => { if (id === searchId.current) setResults(rows) })
        .catch(() => { if (id === searchId.current) setResults([]) })
        .finally(() => { if (id === searchId.current) setSearching(false) })
    }, 300)
    return () => clearTimeout(timer)
  }, [query, job?.id])

  async function run(task) {
    if (busyRef.current) return
    busyRef.current = true; setBusy(true); setError('')
    try { await task() } finally { busyRef.current = false; setBusy(false) }
  }

  const recommend = () => run(async () => {
    const { error: failure } = await createReferral(job.id, chosen.id, note)
    if (failure) { setError(referralErrorMessage(failure)); return }
    onSent('Recommendation sent')
  })

  const shareLink = () => run(async () => {
    const { data, error: failure } = await createReferralInvite(job.id, note)
    if (failure || !data?.token) { setError(referralErrorMessage(failure)); return }
    try {
      const result = await Share.share({ message: referralShareText(data.job_title || job.title, data.area, data.token) })
      onSent(result?.action === Share.dismissedAction ? 'Link made. You can share it later from here.' : 'Recommendation sent')
    } catch {
      onSent('Link made, but sharing didn’t open. Try again.')
    }
  })

  const searchingMembers = query.trim().length >= 2
  const list = searchingMembers ? results : (people || [])
  const footer = (
    <Button title={chosen ? `Recommend ${firstName(chosen.full_name, 'them')}` : 'Choose someone to recommend'}
      onPress={recommend} disabled={!chosen || busy} loading={busy && !!chosen}
      accessibilityLabel={chosen ? `Recommend ${chosen.full_name || 'this member'}` : 'Choose someone to recommend'} />
  )

  return (
    <FullScreenSheet visible={visible} title="Know someone?" onClose={onClose} footer={footer}>
      <Text style={styles.intro}>Recommend someone for “{job?.title}”. The person who posted it will see who you suggested.</Text>

      <TextInput style={styles.search} value={query} onChangeText={setQuery}
        placeholder="Search members by name" placeholderTextColor={colors.textMuted}
        autoCorrect={false} accessibilityLabel="Search members by name" />

      <Text style={styles.label}>{searchingMembers ? 'Members' : 'My People'}</Text>
      {(searchingMembers ? searching : people === null)
        ? <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />
        : list.length === 0
          ? <Text style={styles.empty}>{searchingMembers ? 'No members found with that name.' : 'No one in My People yet. Search for a member above.'}</Text>
          : <View style={styles.rows}>
              {list.map(person => {
                const selected = chosen?.id === person.id
                return (
                  <TouchableOpacity key={person.id} style={[styles.row, selected && styles.rowSelected]}
                    onPress={() => setChosen(selected ? null : person)}
                    accessibilityRole="radio" accessibilityState={{ checked: selected }}
                    accessibilityLabel={person.full_name || 'Member'}>
                    <ConnectionAvatar name={person.full_name} avatarUrl={person.avatar_url} size={36} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name} numberOfLines={1}>{person.full_name || 'Member'}</Text>
                      {!!person.region && <Text style={styles.region} numberOfLines={1}>{person.region}</Text>}
                    </View>
                    <Icon name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={selected ? colors.primary : colors.textMuted} />
                  </TouchableOpacity>
                )
              })}
            </View>}

      <Text style={styles.label}>Note <Text style={styles.optional}>(optional)</Text></Text>
      <TextInput style={styles.note} value={note} onChangeText={setNote} maxLength={REFERRAL_NOTE_MAX}
        placeholder={REFERRAL_NOTE_PLACEHOLDER} placeholderTextColor={colors.textMuted} multiline
        accessibilityLabel="Note for the recommendation" />
      <Text style={styles.count}>{note.length} / {REFERRAL_NOTE_MAX}</Text>

      {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}

      <TouchableOpacity style={styles.inviteRow} onPress={shareLink} disabled={busy}
        accessibilityRole="button" accessibilityLabel="They're not on Rural Connections. Share a link">
        <Icon name="share-outline" size={20} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.inviteTitle}>They’re not on Rural Connections</Text>
          <Text style={styles.inviteSub}>Send them a link from your phone. Only the job and general area are shared.</Text>
        </View>
        <Icon name="chevron-forward" size={18} color={colors.textMuted} />
      </TouchableOpacity>
    </FullScreenSheet>
  )
}

const styles = StyleSheet.create({
  intro: { fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginTop: 8, marginBottom: 14 },
  search: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.textPrimary, backgroundColor: colors.white },
  label: { fontSize: 13, fontWeight: '700', color: colors.textPrimary, marginTop: 18, marginBottom: 8 },
  optional: { fontWeight: '400', color: colors.textMuted },
  empty: { fontSize: 13, color: colors.textMuted, marginVertical: 8 },
  rows: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.white },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  rowSelected: { backgroundColor: colors.primaryLight },
  name: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  region: { fontSize: 12, color: colors.textMuted, marginTop: 1 },
  note: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, minHeight: 72, textAlignVertical: 'top', color: colors.textPrimary },
  count: { fontSize: 12, color: colors.textMuted, marginTop: 4, textAlign: 'right' },
  error: { fontSize: 13, color: colors.danger, marginTop: 10 },
  inviteRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  inviteTitle: { fontSize: 15, fontWeight: '700', color: colors.primary },
  inviteSub: { fontSize: 12.5, lineHeight: 18, color: colors.textSecondary, marginTop: 2 },
})
