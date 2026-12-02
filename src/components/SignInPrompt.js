import React, { useState } from 'react'
import { Alert, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { colors } from '../theme/tokens'

// The one sign-in prompt for signed-out users (docs/UI_PATTERNS.md): a bottom
// sheet with a title, one line, "Create account", "I already have an account"
// and "Not now". Both account buttons go to the email-code Login screen (it
// creates the account if needed), after `prompt.save()` has stored what the
// person was doing (a guest intent or a pending enquiry), so they come back
// to it once signed in.
//
// save() may return false to stop without opening Login (the screen has
// already told the person what to fix).
//
// A screen keeps `const [signIn, setSignIn] = useState(null)`, opens it with
// setSignIn({ title, message, save }) and renders
// <SignInPrompt prompt={signIn} navigation={navigation} onClose={() => setSignIn(null)} />.
export default function SignInPrompt({ prompt, navigation, onClose }) {
  const [busy, setBusy] = useState(false)

  async function go(intent) {
    if (busy) return
    setBusy(true)
    try {
      const ok = await prompt?.save?.()
      onClose()
      if (ok === false) return
      navigation.navigate('Login', { intent })
    } catch {
      Alert.alert('Could not continue', 'Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal visible={!!prompt} transparent animationType="slide" onRequestClose={onClose}>
      <View style={StyleSheet.absoluteFill}>
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose}
          accessibilityRole="button" accessibilityLabel="Close" />
        <View style={styles.sheet} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">{prompt?.title || 'Sign in to continue'}</Text>
          {!!prompt?.message && <Text style={styles.message}>{prompt.message}</Text>}
          <TouchableOpacity style={styles.primary} onPress={() => go('register')} disabled={busy}
            accessibilityRole="button" accessibilityLabel="Create account">
            <Text style={styles.primaryText}>Create account</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondary} onPress={() => go('login')} disabled={busy}
            accessibilityRole="button" accessibilityLabel="Sign in">
            <Text style={styles.secondaryText}>I already have an account</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.notNow} onPress={onClose}
            accessibilityRole="button" accessibilityLabel="Not now">
            <Text style={styles.notNowText}>Not now</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.overlay },
  sheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 28,
    paddingBottom: 40,
  },
  title:         { fontSize: 22, fontWeight: 'bold', color: colors.primary, textAlign: 'center', marginBottom: 10 },
  message:       { fontSize: 15, color: colors.textSecondary, textAlign: 'center', marginBottom: 24, lineHeight: 22 },
  primary:       { backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 16, alignItems: 'center', marginBottom: 12, minHeight: 52, justifyContent: 'center' },
  primaryText:   { color: colors.white, fontSize: 16, fontWeight: 'bold' },
  secondary:     { borderRadius: 10, paddingVertical: 16, alignItems: 'center', borderWidth: 2, borderColor: colors.primary, minHeight: 52, justifyContent: 'center' },
  secondaryText: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  notNow:        { alignItems: 'center', justifyContent: 'center', minHeight: 44, marginTop: 8 },
  notNowText:    { color: colors.textSecondary, fontSize: 15, fontWeight: '600' },
})
