// Referrals ("Know someone?"), Phase 1. All writes go through database RPCs
// (supabase/migrations/20261204120000_referrals.sql); reads are RLS-limited to
// the referrer, the referred person and the job owner.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { supabase } from './supabase'
import { fetchConnections } from './connections'
import { loadSavedProviders, mergeMyPeople } from '../../shared/trustedLocals'
import { cleanReferralNote, PENDING_REFERRAL_KEY } from '../../shared/referrals'

export function createReferral(jobId, referredUserId, note) {
  return supabase.rpc('create_referral', { p_job_id: jobId, p_referred_user_id: referredUserId, p_note: cleanReferralNote(note) })
}

// Returns { data: { token, job_title, area } } for the share text.
export function createReferralInvite(jobId, note) {
  return supabase.rpc('create_referral_invite', { p_job_id: jobId, p_note: cleanReferralNote(note) })
}

// Returns { data: jobId } to open.
export function claimReferralInvite(token) {
  return supabase.rpc('claim_referral_invite', { p_token: token })
}

export function updateReferralStatus(id, status) {
  return supabase.rpc('update_referral_status', { p_id: id, p_status: status })
}

export async function searchRecommendableMembers(jobId, query) {
  const { data, error } = await supabase.rpc('search_recommendable_members', { p_job_id: jobId, p_query: query })
  if (error) throw error
  return data || []
}

// My People (saved + worked with) for the Recommend sheet, minus you, the job
// owner and anyone who has opted out of recommendations.
export async function loadRecommendablePeople(uid, ownerId) {
  const [saved, worked] = await Promise.all([
    loadSavedProviders(supabase, uid).catch(() => []),
    fetchConnections(uid, 'locals').catch(() => []),
  ])
  const people = mergeMyPeople(saved, worked).filter(entry => entry.id !== uid && entry.id !== ownerId)
  if (!people.length) return []
  const { data, error } = await supabase.rpc('recommendable_member_ids', { p_ids: people.map(entry => entry.id) })
  if (error) throw error
  const allowed = new Set(data || [])
  return people.filter(entry => allowed.has(entry.id)).map(entry => ({
    id: entry.id,
    full_name: entry.person.display_name || entry.person.full_name,
    avatar_url: entry.person.avatar_url,
    region: entry.person.region,
  }))
}

// The job owner's "Recommended (n)": one card per person (newest
// recommendation first), plus how many share links are still unclaimed.
export async function fetchJobRecommendations(jobId, ownerId) {
  const [{ data: rows, error }, { data: pending }] = await Promise.all([
    supabase.from('referrals')
      .select('id, referrer_id, referred_user_id, note, status, created_at')
      .eq('job_id', jobId).not('referred_user_id', 'is', null)
      .neq('status', 'dismissed')
      .order('created_at', { ascending: false }),
    supabase.rpc('pending_referral_invites', { p_job_id: jobId }),
  ])
  if (error) throw error
  const seen = new Set()
  const latest = (rows || []).filter(row => !seen.has(row.referred_user_id) && seen.add(row.referred_user_id))
  if (!latest.length) return { cards: [], pendingInvites: pending || 0 }

  const ids = [...new Set(latest.flatMap(row => [row.referrer_id, row.referred_user_id]))]
  const [{ data: people }, { data: invites }, myPeopleIds] = await Promise.all([
    supabase.from('profiles_public').select('id, full_name, display_name, avatar_url, availability_status, availability_until').in('id', ids),
    supabase.from('job_invites').select('provider_id, status').eq('job_id', jobId).in('provider_id', latest.map(row => row.referred_user_id)),
    loadMyPeopleIds(ownerId),
  ])
  const byId = new Map((people || []).map(person => [person.id, person]))
  const invited = new Map((invites || []).map(invite => [invite.provider_id, invite.status]))
  return {
    pendingInvites: pending || 0,
    cards: latest.map(row => ({
      ...row,
      person: byId.get(row.referred_user_id) || null,
      referrer: byId.get(row.referrer_id) || null,
      inMyPeople: myPeopleIds.has(row.referred_user_id) || myPeopleIds.has(row.referrer_id),
      inviteStatus: invited.get(row.referred_user_id) || null,
    })),
  }
}

async function loadMyPeopleIds(uid) {
  const [saved, worked] = await Promise.all([
    loadSavedProviders(supabase, uid).catch(() => []),
    fetchConnections(uid, 'locals').catch(() => []),
  ])
  return new Set(mergeMyPeople(saved, worked).map(entry => entry.id))
}

// The viewer's own recommendation for this job (the "Jane recommended you" banner).
export async function fetchMyReferral(jobId, uid) {
  const { data } = await supabase.from('referrals')
    .select('id, referrer_id, note, status')
    .eq('job_id', jobId).eq('referred_user_id', uid)
    .in('status', ['suggested', 'viewed'])
    .order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (!data) return null
  const { data: referrer } = await supabase.from('profiles_public')
    .select('full_name, display_name').eq('id', data.referrer_id).maybeSingle()
  return { ...data, referrerName: referrer?.display_name || referrer?.full_name || null }
}

// A share link opened while signed out: kept until they sign in.
export const savePendingReferral = token => AsyncStorage.setItem(PENDING_REFERRAL_KEY, token)
export const readPendingReferral = () => AsyncStorage.getItem(PENDING_REFERRAL_KEY)
export const clearPendingReferral = () => AsyncStorage.removeItem(PENDING_REFERRAL_KEY)
