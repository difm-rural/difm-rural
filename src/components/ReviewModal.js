import {reviewVisibility} from '../../shared/jobReviewStatus'
import React, { useEffect, useState } from 'react'
import {
  Keyboard,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native'
import { colors } from '../theme/tokens'
import Button from './Button'

export default function ReviewModal({
  visible,
  title,
  subtitle,
  forTitle,
  initialRating = 0,
  initialComment = '',
  saving,
  onClose,
  onSubmit,
  onSkip,
}) {
  const [skipping, setSkipping] = useState(false)
  const [rating, setRating] = useState(initialRating || 0)
  const [comment, setComment] = useState(initialComment || '')
  const [kbHeight, setKbHeight] = useState(0)

  useEffect(() => {
    if (!visible) return
    setRating(initialRating || 0)
    setComment(initialComment || '')
  }, [visible, initialRating, initialComment])

  // Lift the sheet above the keyboard. KeyboardAvoidingView is unreliable for a
  // bottom-anchored sheet inside a Modal (esp. iOS), so track height directly.
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow'
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide'
    const showSub = Keyboard.addListener(showEvt, e => setKbHeight(e.endCoordinates?.height || 0))
    const hideSub = Keyboard.addListener(hideEvt, () => setKbHeight(0))
    return () => { showSub.remove(); hideSub.remove() }
  }, [])

  function handleSubmit() {
    if (!rating || saving) return
    onSubmit({ rating, comment })
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <View style={StyleSheet.absoluteFill} />
        </TouchableWithoutFeedback>
        <ScrollView style={[styles.sheet, { marginBottom: kbHeight }]} contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled" accessibilityViewIsModal>
          <Text style={styles.title}>{title}</Text>
          {forTitle ? <Text style={styles.forLine}>For: {forTitle}</Text> : null}
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}

          <Text style={styles.subtitle}>{reviewVisibility}</Text>
          <View style={styles.starsRow}>
            {[1, 2, 3, 4, 5].map(value => {
              const selected = value <= rating
              return (
                <TouchableOpacity
                  key={value}
                  style={styles.starButton}
                  onPress={() => setRating(value)}
                  disabled={saving}
                  accessibilityRole="radio"
                  accessibilityLabel={`${value} star${value === 1 ? '' : 's'}`}
                  accessibilityState={{ checked: value === rating, disabled: !!saving }}>
                  <Text style={[styles.star, selected && styles.starSelected]}>
                    {selected ? '★' : '☆'}
                  </Text>
                </TouchableOpacity>
              )
            })}
          </View>
          <Text style={styles.ratingValue} accessibilityLiveRegion="polite">
            {rating ? `${rating} of 5 stars` : 'No rating selected'}
          </Text>

          <TextInput
            style={styles.commentInput}
            value={comment}
            onChangeText={setComment}
            placeholder="Add comments (optional)"
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={4}
            textAlignVertical="top"
            maxLength={800}
            accessibilityLabel="Review comments"
          />

          <View style={styles.actions}>
            <Button
              variant="secondary"
              title="Cancel"
              onPress={onClose}
              disabled={saving}
              style={{ flex: 1 }}
              accessibilityLabel="Cancel review"
            />
            <Button
              title="Submit review"
              onPress={handleSubmit}
            disabled={!rating || saving}
              loading={saving}
              style={{ flex: 1 }}
              accessibilityLabel="Submit review"
            />
          </View>
          {/* Only for a review not written yet: stop being asked about it. */}
          {onSkip ? (
            <TouchableOpacity style={styles.skip} disabled={saving || skipping} accessibilityRole="button"
              accessibilityLabel="Skip this review" accessibilityState={{ disabled: !!(saving || skipping) }}
              onPress={async () => { setSkipping(true); try { await onSkip() } finally { setSkipping(false) } }}>
              <Text style={styles.skipText}>Skip this review</Text>
            </TouchableOpacity>
          ) : null}
          {saving ? <Text accessibilityLiveRegion="polite">Saving your review. Please wait.</Text> : null}
        </ScrollView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    flexGrow: 0,
  },
  content: {
    padding: 22,
    paddingBottom: 34,
  },
  title: { fontSize: 20, fontWeight: '700', color: colors.textPrimary, marginBottom: 6 },
  subtitle: { fontSize: 14, color: colors.textSecondary, lineHeight: 20, marginBottom: 18 },
  forLine: { fontSize: 13, fontWeight: '600', color: colors.textPrimary, marginBottom: 6 },
  starsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 4,
  },
  ratingValue: { color: colors.textSecondary, textAlign: 'center', marginBottom: 14 },
  starButton: {
    flex: 1,
    maxWidth: 52,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  star: { fontSize: 36, color: colors.border, lineHeight: 40 },
  starSelected: { color: colors.amber },
  commentInput: {
    minHeight: 110,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.background,
    padding: 14,
    fontSize: 15,
    color: colors.textPrimary,
    marginBottom: 16,
  },
  actions: { flexDirection: 'row', gap: 10 },
  skip: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, marginTop: 6 },
  skipText: { fontSize: 14, color: colors.textSecondary, textDecorationLine: 'underline' },
})
