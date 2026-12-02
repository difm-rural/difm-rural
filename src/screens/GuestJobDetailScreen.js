import {saveGuestIntent} from '../lib/guestIntent'
import JobPrimaryImage, {showJobPrimaryMedia} from '../components/JobPrimaryImage'
import {formatMoney as nzMoney} from '../../shared/formatting.js'
import React, { useState } from 'react'
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors } from '../theme/tokens'
import { coarseSuburb, stripPlusCode } from '../lib/location'
import Icon from '../components/Icon'
import Button from '../components/Button'
import SideHeader from '../components/SideHeader'
import SignInPrompt from '../components/SignInPrompt'

export default function GuestJobDetailScreen({ route, navigation }) {
  const insets = useSafeAreaInsets()
  const { job } = route.params
  const [signIn, setSignIn] = useState(null)

  // Remember which job the guest wanted to act on, so they come back to it
  // once they've signed in (and finished onboarding, for new accounts).
  function askToSignIn() {
    setSignIn({
      title: 'Sign in to offer on this job',
      message: 'Create a free account or sign in to make an offer or contact the requester.',
      save: () => saveGuestIntent(AsyncStorage, 'job', job.id),
    })
  }

  return (
    <>
      {/* Only the JOBS · WANTED strip stays fixed; the rest scrolls (docs/UI_PATTERNS.md). */}
      <SideHeader kind="job" label="JOBS · WANTED" topInset={insets.top} />
      <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Go back">
          <Text style={styles.backBtnText}><Icon name="chevron-back" size={14} color={colors.primary} /> Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle} accessibilityRole="header">{job.title}</Text>
      </View>
        {showJobPrimaryMedia&&<JobPrimaryImage key={job.id} jobId={job.id} style={{width:'100%',height:200}}/>}
        <View style={styles.badgeRow}>
          <Text style={styles.category}>{job.category}</Text>
          <Text style={styles.price}>
            {job.price_type === 'fixed' ? `${nzMoney(job.price)}` : job.price_type === 'unpaid' ? 'Free / in-kind' : 'Open to Offers'}
          </Text>
        </View>

        <Text style={styles.location}><Icon name="location-outline" size={13} color={colors.textMuted} /> {job.hide_exact_location
          ? (coarseSuburb(job.location_area || job.location_name) || 'Area shared privately')
          : (stripPlusCode(job.location_name) || job.location_area || "Location shared once you're accepted")}</Text>
        <Text style={styles.description}>{job.description}</Text>

        <Button
          title="Offer on this job"
          onPress={askToSignIn}
          style={{ marginBottom: 12 }}
          accessibilityLabel="Offer on this job"
        />
        <Button
          variant="secondary"
          title="Contact requester"
          onPress={askToSignIn}
          accessibilityLabel="Contact requester"
        />
      </ScrollView>

      <SignInPrompt prompt={signIn} navigation={navigation} onClose={() => setSignIn(null)} />
    </>
  )
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.background,
    paddingBottom: 14,
  },
  backBtn: { marginBottom: 12, minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' },
  backBtnText: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  headerTitle: { fontSize: 34, lineHeight: 38, fontWeight: '700', color: colors.textPrimary },
  container: { flex: 1, backgroundColor: colors.background, padding: 20 },
  badgeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  // Job colours, not the light green used for things you can press.
  category: { backgroundColor: colors.jobFill, color: colors.jobInk, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, fontSize: 13, fontWeight: '600' },
  price: { fontWeight: 'bold', color: colors.primary, fontSize: 17 },
  location: { color: colors.textMuted, fontSize: 14, marginBottom: 16 },
  description: { color: colors.textSecondary, fontSize: 16, lineHeight: 26, marginBottom: 32 },
})
