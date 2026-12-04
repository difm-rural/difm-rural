// The job owner's "Recommended (n)" section on JobDetailScreen. Each card uses
// the same layout as the owner's offer cards on that screen, with "Invite to
// quote" going through the existing job invitation flow.
import React, { useEffect, useRef, useState } from 'react'
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import PressableCard from '../PressableCard'
import Button from '../Button'
import { ConnectionAvatar } from '../ConnectionAvatar'
import { colors } from '../../theme/tokens'
import { fetchJobRecommendations } from '../../lib/referrals'
import { sendJobInvitation } from '../../lib/invites'
import { currentlyPaused, firstName } from '../../../shared/referrals'
import { nzToday } from '../../../shared/postingDates'
import { invitationLabel } from '../../../shared/jobInvitations'

export default function JobRecommendations({ job, ownerId, navigation, sectionStyle, titleStyle, focused }) {
  const [data, setData] = useState({ cards: [], pendingInvites: 0 })
  const [inviting, setInviting] = useState(null)
  const invitingRef = useRef(false)

  async function load() {
    try { setData(await fetchJobRecommendations(job.id, ownerId)) } catch { /* section stays as it was */ }
  }
  useEffect(() => { if (focused && job?.id && ownerId) load() }, [job?.id, ownerId, focused])

  async function invite(card) {
    if (invitingRef.current) return
    invitingRef.current = true; setInviting(card.referred_user_id)
    try {
      const { error } = await sendJobInvitation(job.id, card.referred_user_id)
      if (error) throw error
      Alert.alert('Invitation sent', `${firstName(card.person?.display_name || card.person?.full_name, 'They')} can view the job and make an offer.`)
      await load()
    } catch {
      Alert.alert('Invitation could not be sent', 'Check that the job is still open and try again.')
    } finally { invitingRef.current = false; setInviting(null) }
  }

  const { cards, pendingInvites } = data
  if (!cards.length && !pendingInvites) return null
  const today = nzToday()
  return (
    <View style={sectionStyle}>
      <Text style={titleStyle}>Recommended ({cards.length})</Text>
      {cards.map(card => {
        const name = card.person?.display_name || card.person?.full_name || 'Member'
        const referrer = card.referrer?.display_name || card.referrer?.full_name || 'A member'
        return (
          <PressableCard key={card.id} style={styles.card}>
            <TouchableOpacity style={styles.header}
              onPress={() => navigation.navigate('ProviderProfile', { providerId: card.referred_user_id })}
              accessibilityRole="button" accessibilityLabel={`View ${name}'s profile`}>
              <ConnectionAvatar name={name} avatarUrl={card.person?.avatar_url} size={38} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>{name}</Text>
                <Text style={styles.meta} numberOfLines={1}>Recommended by {referrer}</Text>
              </View>
            </TouchableOpacity>
            {!!card.note && <Text style={styles.note}>“{card.note}”</Text>}
            {(card.inMyPeople || currentlyPaused(card.person, today) || card.status === 'hired') && (
              <View style={styles.badges}>
                {card.inMyPeople && <Text style={styles.badge}>In your My People</Text>}
                {currentlyPaused(card.person, today) && <Text style={styles.badge}>Currently paused</Text>}
                {card.status === 'hired' && <Text style={styles.badge}>Hired</Text>}
              </View>
            )}
            {job.status === 'open' && (card.inviteStatus
              ? <Text style={styles.invited}>{invitationLabel(card.inviteStatus)}</Text>
              : <Button variant="secondary" size="sm" icon="mail-outline" title="Invite to quote"
                  onPress={() => invite(card)} loading={inviting === card.referred_user_id} disabled={!!inviting}
                  style={{ marginTop: 10 }} accessibilityLabel={`Invite ${name} to quote`} />)}
          </PressableCard>
        )
      })}
      {pendingInvites > 0 && (
        <Text style={styles.pending}>
          {pendingInvites} invite{pendingInvites === 1 ? '' : 's'} sent — waiting for them to join
        </Text>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.background, borderRadius: 10, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: colors.border },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { fontWeight: 'bold', fontSize: 16, color: colors.textPrimary },
  meta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  note: { fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginTop: 10, fontStyle: 'italic' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  badge: { fontSize: 12, fontWeight: '600', color: colors.textSecondary, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, overflow: 'hidden' },
  invited: { fontSize: 13, fontWeight: '600', color: colors.primary, marginTop: 10 },
  pending: { fontSize: 13, color: colors.textMuted, marginTop: 4 },
})
