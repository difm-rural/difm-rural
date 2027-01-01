import {offeringDraftKey,readOffering,draftReminder} from '../../shared/offeringDraft'
import {publicationUnknown,uploadInterrupted,listingCheck,listingSaved,listingConflict,listingStep,loadListing,recoverListing,useListingDraft} from '../../shared/listingDraft'
import {formatMoney as nzMoney,formatDate as nzDate} from '../../shared/formatting.js'
import {POSTING_TITLE_MAX,POSTING_DESCRIPTION_MAX,postingTextError} from '../../shared/postingText'
import {publicAreaError} from '../../shared/publicArea'
import {runSubmission} from '../../shared/submission'
import {travelRangeError,travelRangeValue} from '../../shared/travelRange'
import {listingAmountError,listingMoneyError} from '../../shared/postingMoney'
import {listingDateError,nzCalendarDay} from '../../shared/postingDates'
import {baseTownError,serviceTowns,availabilityDraft, availableUntilError, AVAILABLE_UNTIL_HELP, workingHoursError, WORKING_HOURS_HELP, WORKING_HOURS_MAX, AVAILABILITY_OPT_IN_HELP, DISABLE_PAUSED_AVAILABILITY_MESSAGE, listingAvailabilityEditPatch, listingAvailabilityEnabled, listingBookingsPaused} from '../../shared/listingAvailability'
import {ListingAvailabilityFields} from '../components/ManageListingAvailability'
import {cleanPaymentMethods,normaliseListingWebsite,PAYMENT_METHOD_OPTIONS,WEBSITE_ERROR,WEBSITE_STILL_MESSAGE} from '../../shared/listingWebsite'
// Card messages from a website draft: one copy shared with provider-web.
import {buildWebsiteCardOptions, websiteDraftImages} from '../../shared/websiteDraft'
import {websitePriceLabel, WEBSITE_LISTING_PRICING} from '../../shared/listingWebsite'
import {confirmPublishingLocation} from '../lib/publishingLocation'
import AsyncStorage from '@react-native-async-storage/async-storage'
import React, { useEffect, useRef, useState } from 'react'
import {
  Alert,
  AppState,
  Animated,
  ActivityIndicator,
  Dimensions,
  Image,
  InputAccessoryView,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import DateChips from '../components/DateChips'
import NativeDateTimePicker, { openDateTimePicker } from '../components/NativeDateTimePicker'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import * as ImagePicker from 'expo-image-picker'
import { supabase } from '../lib/supabase'
import { colors } from '../theme/tokens'
import { modeTheme } from '../theme/modeTheme'
// Work-only screen: it wears the My Work palette (whatever the current mode),
// like the Work tabs; screens used in both modes stay brand green.
const WORK = modeTheme('work')
import Icon from '../components/Icon'
import WizardHeader from '../components/WizardHeader'
import Button from '../components/Button'
import AddressAutocomplete from '../components/AddressAutocomplete'
import { existingListingPin, listingLocationFields } from '../lib/listingLocation'
import { lookUpListingPin } from '../lib/listingPin'
import { PHOTO_MAX, shrinkPhoto } from '../lib/shrinkPhoto'
import { removeThumbnails, uploadPhoto } from '../lib/photoThumbs'
import { removedThumbPaths, storagePathFromPublicUrl } from '../../shared/photos'
import { newJobId } from '../lib/draftId'
import { CATEGORIES, LISTING_CATEGORIES } from '../lib/categories'
import { categoryImage } from '../lib/categoryImages'
import {
  PRICING_TYPES, PAYMENT_OPTIONS, MATERIALS_OPTIONS, materialsLabel,
  ADDON_BASES, addOnDisplay, VARIANT_PRICING_TYPES, variantRateToken,
  variantDisplay, isValidVariant, LISTING_KINDS, KIND_IS_RESOURCE,
  KIND_PRICING_DEFAULTS, KIND_PRICING, pricingTypeLabel,
  KIND_COPY, step1Heading, normalizePricingType,
  formatRate as formatRateShared,
  servicePricingUnits, pricingUnitId, applyPricingUnit, withMaterials,
} from '../../shared/listingPricing'

const { width: SCREEN_WIDTH } = Dimensions.get('window')

const STEP_LABELS = ['Offering', 'Details', 'Price', 'Location', 'Review']
const CARD_TREATMENTS = [
  { id: 'bold', label: 'Bold overlay' },
  { id: 'bottom', label: 'Bottom band' },
  { id: 'clean', label: 'Clean panel' },
]
const AI_FUNCTION_NAME = 'create-service-draft-from-photo'
const BUSINESS_PROMPT_DISMISSED = 'listingBusinessNamePromptDismissed'

function getPhotoUri(photo) {
  return typeof photo === 'string' ? photo : photo?.uri
}

async function encodeListingPhoto(asset){
  if(asset.fromWebsite)return asset.uri
  if(asset.uri.startsWith('data:image/jpeg;base64,')&&asset.base64)return asset.base64
  const jpeg=await shrinkPhoto(asset,1024,{jpeg:true})
  if(jpeg===asset||!jpeg.base64)throw Error('Could not prepare photo')
  return jpeg.base64
}
function restoredPhoto(value){
  if(/^https?:/.test(value))return {uri:value,fromWebsite:true}
  return {uri:'data:image/jpeg;base64,'+value,base64:value,mimeType:'image/jpeg'}
}

function normalizePickedAsset(asset) {
  return {
    uri: asset.uri,
    base64: asset.base64 || null,
    mimeType: asset.mimeType || 'image/jpeg',
    fileName: asset.fileName || `service-photo-${Date.now()}.jpg`,
    width: asset.width || null,
    height: asset.height || null,
  }
}

function toDateValue(value) {
  if (!value) return null
  if (Array.isArray(value)) {
    for (const item of value) {
      const parsed = toDateValue(item)
      if (parsed) return parsed
    }
    return null
  }
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value
  if (typeof value === 'number' || typeof value === 'string') {
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  if (value?.nativeEvent?.timestamp) {
    const parsed = new Date(value.nativeEvent.timestamp)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  return null
}

function formatDisplayDate(value) {
  const date = toDateValue(value)
  if (!date) return ''
  return nzDate(date)
}

function formatAvailabilityPayload(value) {
  const date = toDateValue(value)
  return date ? [nzCalendarDay(date)] : null
}

function formatMissingField(field) {
  const value = String(field || '').replace(/_/g, ' ').trim().toLowerCase()
  if (!value) return null
  if (value.includes('service area') || value === 'location') return 'Add service area'
  if (value.includes('pricing') || value.includes('rate')) return 'Confirm pricing'
  if (value.includes('availability')) return 'Add availability'
  if (value.includes('title')) return 'Add a title'
  if (value.includes('category')) return 'Choose category'
  return value.charAt(0).toUpperCase() + value.slice(1)
}


async function edgeFunctionErrorMessage(error, fallback) {
  try {
    const body = await error?.context?.clone?.().json()
    return body?.error || error?.message || fallback
  } catch {
    return error?.message || fallback
  }
}

export default function CreateServiceScreen({ navigation, route }) {
  const publishingRef = useRef(false)
  // A new listing is inserted under its own id, so a retried publish (the first
  // attempt landed but its response was lost) can't create a duplicate.
  const draftIdRef = useRef(newJobId())
  const insets = useSafeAreaInsets()
  const [keyboardVisible, setKeyboardVisible] = useState(false)
  const formScrollRef = useRef(null)
  const descriptionTopRef = useRef(0)
  const descriptionFocusedRef = useRef(false)
  const editingWithKeyboard = keyboardVisible

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardVisible(true))
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      if (descriptionFocusedRef.current) {
        formScrollRef.current?.scrollTo({ y: Math.max(0, descriptionTopRef.current - 12), animated: true })
      }
    })
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false))
    return () => { show.remove(); shown.remove(); hide.remove() }
  }, [])
  const editingService = route?.params?.service || null
  const isEditing = !!editingService?.id
  const flowName = isEditing ? 'Edit offering' : 'Add an offering'
  const [creationMode, setCreationMode] = useState(isEditing ? 'manual' : (route?.params?.startMode || 'kind'))
  const [kind, setKind] = useState(editingService?.kind || 'service')
  const [websiteInput, setWebsiteInput] = useState('')
  const [websiteError, setWebsiteError] = useState('')
  const [websiteDraftPreview, setWebsiteDraftPreview] = useState(null)
  // Photos found on the website: the ones the provider keeps (all to start),
  // and any that failed to load.
  const [websiteImages, setWebsiteImages] = useState([])
  const [brokenWebsiteImages, setBrokenWebsiteImages] = useState([])
  const [showBusiness,setShowBusiness]=useState(false)
  const [showCard,setShowCard]=useState(!!editingService?.card_headline || !!editingService?.card_supporting_text)
  const [askBusinessName, setAskBusinessName] = useState(false)
  const [websiteCardOptions, setWebsiteCardOptions] = useState([])
  const [selectedWebsiteCard, setSelectedWebsiteCard] = useState(0)
  const [draftSource, setDraftSource] = useState(isEditing ? 'manual' : null)
  const [draftMissingFields, setDraftMissingFields] = useState([])
  const [draftConfidenceNotes, setDraftConfidenceNotes] = useState([])
  const [creatingDraft, setCreatingDraft] = useState(false)
  const [step, setStep] = useState(1)

  const [title, setTitle] = useState(editingService?.title || '')
  const [category, setCategory] = useState(editingService?.category || '')
  const [description, setDescription] = useState(editingService?.description || '')
  const [photos, setPhotos] = useState(Array.isArray(editingService?.photos) ? editingService.photos : [])
  const [cardHeadline, setCardHeadline] = useState(editingService?.card_headline || '')
  const [cardSupportingText, setCardSupportingText] = useState(editingService?.card_supporting_text || '')
  const [cardStyle, setCardStyle] = useState(editingService?.card_style || null)

  const [pricingType, setPricingType] = useState(normalizePricingType(editingService?.pricing_type))
  const [rate, setRate] = useState(editingService?.rate != null ? String(editingService.rate) : '')
  const [unitLabel, setUnitLabel] = useState(editingService?.unit_label || '')
  const [minimumUnits, setMinimumUnits] = useState(
    editingService?.minimum_units != null && Number(editingService.minimum_units) !== 1
      ? String(editingService.minimum_units)
      : ''
  )
  const [minCharge, setMinCharge] = useState(
    editingService?.min_charge != null ? String(editingService.min_charge) : ''
  )
  const [maxUnits, setMaxUnits] = useState(
    editingService?.max_units != null ? String(editingService.max_units) : ''
  )
  const [pricingAddOns, setPricingAddOns] = useState(
    Array.isArray(editingService?.pricing_add_ons)
      ? editingService.pricing_add_ons.map(a => ({
          label: a.label || '',
          amount: a.amount != null ? String(a.amount) : '',
          basis: a.basis || 'flat',
          unit_label: a.unit_label || '',
          optional: !!a.optional,
        }))
      : []
  )
  const [pricingTerms, setPricingTerms] = useState(editingService?.pricing_terms || '')
  // Advanced pricing levers collapse behind a toggle. Auto-expand when editing a
  // listing that already has any of them set, so existing values are never hidden.
  const [advancedOpen, setAdvancedOpen] = useState(
    isEditing && (
      (Array.isArray(editingService?.pricing_variants) && editingService.pricing_variants.length > 0) ||
      (Array.isArray(editingService?.pricing_add_ons) && editingService.pricing_add_ons.length > 0) ||
      !!editingService?.pricing_terms ||
      editingService?.min_charge != null
    )
  )
  const [pricingVariants, setPricingVariants] = useState(
    Array.isArray(editingService?.pricing_variants)
      ? editingService.pricing_variants.map(v => ({
          label: v.label || '',
          pricing_type: v.pricing_type || 'fixed',
          rate: v.rate != null ? String(v.rate) : '',
          unit_label: v.unit_label || '',
          min_units: v.min_units != null ? String(v.min_units) : '',
          min_charge: v.min_charge != null ? String(v.min_charge) : '',
        }))
      : []
  )
  const [paymentTiming, setPaymentTiming] = useState(editingService?.payment_timing || 'on_completion')
  // How the provider takes payment (display only) and an optional handoff to
  // their own website to book and pay (shared/listingWebsite.ts).
  const [paymentMethods, setPaymentMethods] = useState(() => cleanPaymentMethods(editingService?.payment_methods))
  const [websiteHandoff, setWebsiteHandoff] = useState(!!editingService?.website_url)
  const [listingWebsite, setListingWebsite] = useState(editingService?.website_url || '')
  const [materials, setMaterials] = useState(editingService?.materials || 'included')
  const [otherTowns,setOtherTowns]=useState(editingService?.service_towns||'')
  const [locationName, setLocationName] = useState(editingService?.location_name || '')
  const [locationPin, setLocationPin] = useState(() => existingListingPin(editingService))
  const [locationSelecting, setLocationSelecting] = useState(false)
  const towns=serviceTowns(kind==='service'?otherTowns:'',locationName)
  const townIssue=publicAreaError(locationName)||(kind==='service'?baseTownError(locationName,!!locationPin):'')
  const [workingHours, setWorkingHours] = useState(editingService?.working_hours || '')
  const [availableUntil, setAvailableUntil] = useState(editingService?.available_until || null)
  const [moreDetailsOpen, setMoreDetailsOpen] = useState(!!(editingService?.working_hours || editingService?.available_until))
  const [travelRange, setTravelRange] = useState(editingService?.travel_range_km != null ? String(editingService.travel_range_km) : '')
  const [availableFrom,   setAvailableFrom]   = useState(toDateValue(editingService?.availability))
  const [availabilityEnabled, setAvailabilityEnabled] = useState(() => !!editingService && listingAvailabilityEnabled(editingService))
  const [listingAvailabilityDraft, setListingAvailabilityDraft] = useState(() => availabilityDraft(editingService || {}))
  const [showDatePicker, setShowDatePicker] = useState(false)
  const [serviceActive, setServiceActive] = useState(editingService?.is_active !== false)

  function availabilityPickerOptions() {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    return { value: availableFrom || today, minimumDate: today, onSelect: setAvailableFrom }
  }

  function openAvailabilityDatePicker() {
    openDateTimePicker({ ...availabilityPickerOptions(), onShow: () => setShowDatePicker(true) })
  }

  function changeAvailabilityEnabled(enabled) {
    if (!enabled && editingService && listingBookingsPaused(editingService)) {
      Alert.alert('Turn off availability management?', DISABLE_PAUSED_AVAILABILITY_MESSAGE, [
        {text: 'Keep enabled', style: 'cancel'},
        {text: 'Turn off', onPress: () => setAvailabilityEnabled(false)},
      ])
      return
    }
    setAvailabilityEnabled(enabled)
  }

  function websiteIssue() {
    const showPayment = (KIND_PRICING[kind] || KIND_PRICING.service).showPayment
    if (!showPayment || !websiteHandoff) return ''
    return normaliseListingWebsite(listingWebsite).url ? '' : WEBSITE_ERROR
  }

  function togglePaymentMethod(id) {
    setPaymentMethods(prev => cleanPaymentMethods(prev.includes(id) ? prev.filter(m => m !== id) : [...prev, id]))
  }

  // Season end (YYYY-MM-DD). An unchanged saved value is not re-checked, like Available from.
  function seasonEndDay() {
    const date = toDateValue(availableUntil)
    return date ? nzCalendarDay(date) : null
  }
  function seasonEndIssue() {
    const until = seasonEndDay()
    if (isEditing && until === (editingService?.available_until || null)) return ''
    const start = !availabilityEnabled ? (toDateValue(availableFrom) ? nzCalendarDay(toDateValue(availableFrom)) : null)
      : listingAvailabilityDraft?.type === 'earliest_date' ? listingAvailabilityDraft.date || null : null
    return availableUntilError(until, start)
  }

  function availabilityIssue() {
    if (!availabilityEnabled) return listingDateError(availableFrom, toDateValue(editingService?.availability))
    try {
      listingAvailabilityEditPatch(true, listingAvailabilityDraft, editingService)
      return ''
    } catch (error) { return error.message }
  }

  const [progress,setProgress]=useState('')
  const [interrupted,setInterrupted]=useState(false)
  const [submitting, setSubmitting] = useState(false)
  const stepTranslateX = useRef(new Animated.Value(0)).current

  // Re-initialise a NEW listing to a fresh draft. Never touches the editing path.
  function resetDraft() {
    draftIdRef.current = newJobId()
    setCreationMode('kind')
    setKind('service')
    setStep(1)
    setTitle('')
    setCategory('')
    setDescription('')
    setPhotos([])
    setShowCard(false)
    setShowBusiness(false)
    setCardHeadline('')
    setCardSupportingText('')
    setCardStyle(null)
    setPricingType('')
    setRate('')
    setUnitLabel('')
    setMinimumUnits('')
    setMinCharge('')
    setMaxUnits('')
    setPricingAddOns([])
    setPricingVariants([])
    setPricingTerms('')
    setAdvancedOpen(false)
    setPaymentTiming('on_completion')
    setPaymentMethods([])
    setWebsiteHandoff(false)
    setListingWebsite('')
    setWorkingHours('')
    setAvailableUntil(null)
    setMoreDetailsOpen(false)
    setMaterials('included')
    setLocationName('')
    setOtherTowns('')
    setLocationPin(null)
    setTravelRange('')
    setAvailableFrom(null)
    setAvailabilityEnabled(false)
    setListingAvailabilityDraft(availabilityDraft({}))
    setShowDatePicker(false)
    setServiceActive(true)
    setWebsiteInput('')
    setWebsiteError('')
    setWebsiteDraftPreview(null)
    setWebsiteImages([])
    setBrokenWebsiteImages([])
    setWebsiteCardOptions([])
    setSelectedWebsiteCard(0)
    setDraftSource(null)
    setDraftMissingFields([])
    setDraftConfidenceNotes([])
    setCreatingDraft(false)
  }

  const [draftOwner,setDraftOwner]=useState('')
  const [checkingDraft,setCheckingDraft]=useState(!isEditing)
  const [pending,setPending]=useState(null)
  const [storageError,setStorageError]=useState(false)
  const [resumed,setResumed]=useState(false)
  const [revision,setRevision]=useState(0)
  const [loadFailed,setLoadFailed]=useState(false)
  const recoveryId=route.params?.listingDraftId
  const snapshot={id:draftIdRef.current,step,cardStyle:cardStyle||'',kind,title,description,locationName,travelRange,pricingType,rate,unitLabel,minimumUnits,minCharge,maxUnits,pricingTerms,materials,paymentTiming,paymentMethods,pricingVariants,pricingAddOns,advancedOpen,cardHeadline,cardSupportingText,workingHours,listingWebsite,websiteHandoff,category}
  const editable=!isEditing&&creationMode==='manual'&&!pending&&!checkingDraft&&!!draftOwner
  const cloud=useListingDraft({useState,useRef,useEffect},editable?draftOwner:'',snapshot.id,revision,
    {...snapshot,otherTowns,locationPin,availableFrom:nzCalendarDay(availableFrom)||'',availableUntil:seasonEndDay()||'',
      availabilityEnabled,listingAvailabilityDraft},listingStep('app',step),photos,()=>supabase,newJobId,encodeListingPhoto)
  useEffect(()=>{
    if(!editable)return
    const listener=AppState.addEventListener('change',()=>cloud.flush())
    return ()=>listener.remove()
  },[cloud,editable])
  async function finishLater(){
    if(!submitting&&!cloud.busy&&await cloud.write('save')){
      discardDraft()
      navigation.popTo('MyServices')
    }
  }
  function restore(saved){
    draftIdRef.current=saved.id
    setKind(saved.kind)
    setTitle(saved.title)
    setDescription(saved.description)
    setLocationName(saved.locationName)
    setTravelRange(saved.travelRange)
    setPricingType(saved.pricingType)
    setRate(saved.rate)
    setUnitLabel(saved.unitLabel)
    setMinimumUnits(saved.minimumUnits)
    setMinCharge(saved.minCharge)
    setMaxUnits(saved.maxUnits)
    setPricingTerms(saved.pricingTerms)
    setMaterials(saved.materials)
    setPaymentTiming(saved.paymentTiming)
    setPaymentMethods(saved.paymentMethods)
    setPricingVariants(saved.pricingVariants)
    setPricingAddOns(saved.pricingAddOns)
    setAdvancedOpen(saved.advancedOpen)
    setCardHeadline(saved.cardHeadline)
    setCardSupportingText(saved.cardSupportingText)
    setWorkingHours(saved.workingHours)
    setListingWebsite(saved.listingWebsite)
    setWebsiteHandoff(saved.websiteHandoff)
    setCategory(saved.category)
    setCardStyle(saved.cardStyle||null)
    setShowCard(!!(saved.cardHeadline||saved.cardSupportingText))
    setMoreDetailsOpen(!!saved.workingHours)
    setStep(saved.step)
    setCreationMode('manual')
    setResumed(true)
    setPending(null)
  }
  function discardDraft(){
    if(draftOwner&&!recoveryId)void AsyncStorage.removeItem(offeringDraftKey(draftOwner)).catch(()=>setStorageError(true))
  }
  useEffect(()=>{
    if(isEditing)return
    let active=true, account=null
    resetDraft()
    setCheckingDraft(true);setPending(null);setDraftOwner('');setResumed(false);setStorageError(false)
    setRevision(0);setLoadFailed(false)
    async function check(){
      try{
        const {data:{session}}=await supabase.auth.getSession()
        const owner=session?.user?.id
        if(!active)return
        if(!owner){setLoadFailed(true);return}
        account=owner
        setDraftOwner(owner)
        if(recoveryId){
          const row=await loadListing(supabase,owner,recoveryId)
          if(!active)return
          const {saved,extras,photos:images}=recoverListing(row,owner,snapshot,'app')
          restore(saved)
          setRevision(row.revision);setPhotos(images.map(restoredPhoto))
          setOtherTowns(extras.otherTowns||'')
          setLocationPin(extras.locationPin)
          setAvailableFrom(toDateValue(extras.availableFrom));setAvailableUntil(toDateValue(extras.availableUntil))
          setAvailabilityEnabled(extras.availabilityEnabled);setListingAvailabilityDraft(extras.listingAvailabilityDraft)
          setMoreDetailsOpen(!!(saved.workingHours||extras.availableUntil))
          return
        }
        const key=offeringDraftKey(owner)
        const raw=await AsyncStorage.getItem(key)
        if(!active)return
        const saved=readOffering(raw,owner,snapshot)
        if(saved&&saved.step>=1&&LISTING_KINDS.some(k=>k.id===saved.kind))setPending(saved)
        else if(raw)await AsyncStorage.removeItem(key)

      }catch{if(active){if(recoveryId||!account)setLoadFailed(true);else setStorageError(true)}}finally{if(active)setCheckingDraft(false)}
    }
    void check()
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_OUT'||(event==='SIGNED_IN'&&account&&account!==session?.user.id)){
        active=false;setCheckingDraft(false);resetDraft();setDraftOwner('');setPending(null);setResumed(false)
      }
    })
    return ()=>{active=false;subscription.unsubscribe()}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[route.params?.newListing,isEditing,recoveryId])

  useEffect(()=>{
    if(!resumed||!draftOwner||recoveryId||cloud.status!==listingSaved)return
    void AsyncStorage.removeItem(offeringDraftKey(draftOwner)).catch(()=>setStorageError(true))
  },[draftOwner,resumed,recoveryId,cloud.status])

  function animateStep(newStep, direction) {
    const outTo = direction === 'forward' ? -SCREEN_WIDTH : SCREEN_WIDTH
    const inFrom = direction === 'forward' ? SCREEN_WIDTH : -SCREEN_WIDTH
    Animated.timing(stepTranslateX, { toValue: outTo, duration: 180, useNativeDriver: true }).start(({ finished }) => {
      if (!finished) return
      setStep(newStep)
      stepTranslateX.setValue(inFrom)
      Animated.timing(stepTranslateX, { toValue: 0, duration: 180, useNativeDriver: true }).start()
    })
  }

  const [attempted,setAttempted]=useState(false)
  // Sending customers to the provider's website replaces pricing altogether.
  const onWebsite=(KIND_PRICING[kind] || KIND_PRICING.service).showPayment && websiteHandoff
  const mainRateError=pricingType==='quote_required'||onWebsite?'':listingAmountError(rate,'Rate',true)
  const rateError=attempted || rate.trim() ? mainRateError : ''
  const advancedMoneyError=onWebsite?'':listingMoneyError({pricingType:'quote_required',minCharge,addOns:pricingAddOns,variants:pricingVariants})
  const moneyError=mainRateError || advancedMoneyError
  function canProceed() {
    if (locationSelecting) return false
    if (step === 1) return !postingTextError(title,'title') && !!(title.trim() && category)
    if (step === 2) return !postingTextError(description,'description')
    if (step === 3) return !moneyError && !websiteIssue() && (onWebsite || !!(pricingType && (pricingType === 'quote_required' || rate.trim())))
    if (step === 4) return !travelRangeError(travelRange) && !availabilityIssue() && !townIssue && !towns.error && !workingHoursError(workingHours) && !seasonEndIssue()
    if (step === 5) return !travelRangeError(travelRange) && !moneyError && !websiteIssue() && !!(title.trim() && category && (onWebsite || (pricingType && (pricingType === 'quote_required' || rate.trim()))) && !townIssue && !towns.error)
    return true
  }

  function nextWithValidation(skipOptional=false){
    setAttempted(true)
    if(!canProceed()){formScrollRef.current?.scrollTo({y:0,animated:true});return}
    setAttempted(false)
    animateStep(skipOptional===true&&step===1&&!postingTextError(description,'description')?3:step+1,'forward')
  }

  // Thin wrapper over the shared pure formatRate — passes this component's state
  // so web and RN share one rate-display rule (see /shared/listingPricing.ts).
  function formatRate() {
    const price = formatRateShared(pricingType, rate, unitLabel,minCharge,onWebsite?normaliseListingWebsite(listingWebsite).url||listingWebsite:null)
    return kind === 'service' && !onWebsite ? withMaterials(price, materials) : price
  }

  function normalizeCategory(value) {
    if (!value) return ''
    // Only a category that exists for this kind of listing. An unrecognised one
    // falls back to the catch-all for services, or is left for the provider to
    // choose — never a name that no browse filter matches.
    const allowed = LISTING_CATEGORIES[kind] || CATEGORIES
    const found = allowed.find(cat => cat.toLowerCase() === String(value).toLowerCase())
    return found || (allowed.includes('General Rural Help') ? 'General Rural Help' : '')
  }

  function addAddOn() {
    setPricingAddOns(prev => [...prev, { label: '', amount: '', basis: 'flat', unit_label: '', optional: false }])
  }
  function updateAddOn(index, field, value) {
    setPricingAddOns(prev => prev.map((a, i) => (i === index ? { ...a, [field]: value } : a)))
  }
  function removeAddOn(index) {
    setPricingAddOns(prev => prev.filter((_, i) => i !== index))
  }

  function addVariant() {
    setPricingVariants(prev => [...prev, { label: '', pricing_type: 'fixed', rate: '', unit_label: '', min_units: '', min_charge: '' }])
  }
  function updateVariant(index, field, value) {
    setPricingVariants(prev => prev.map((v, i) => (i === index ? { ...v, [field]: value } : v)))
  }
  function removeVariant(index) {
    setPricingVariants(prev => prev.filter((_, i) => i !== index))
  }

  function applyAiDraft(draft, source = 'website') {
    const nextTitle = draft?.title || ''
    const nextCategory = normalizeCategory(draft?.category)
    const nextDescription = draft?.full_description || draft?.description || draft?.short_description || ''
    const nextPricingType = normalizePricingType(draft?.pricing_type)
    const nextRate = draft?.price_amount != null ? String(draft.price_amount) : ''
    const nextLocation = draft?.service_area || draft?.location_name || ''

    setTitle(nextTitle)
    setCategory(nextCategory)
    setDescription(nextDescription)
    setPricingType(nextPricingType)
    setRate(nextPricingType === 'quote_required' ? '' : nextRate)
    setUnitLabel(nextPricingType === 'per_unit' ? (draft?.unit_label || 'job') : '')
    setLocationName(nextLocation)
    setLocationPin(null)
    setTravelRange(draft?.travel_range_km != null ? String(draft.travel_range_km) : '')
    setDraftMissingFields(Array.isArray(draft?.missing_fields)
      ? draft.missing_fields.map(formatMissingField).filter(item => item && !/equipment/i.test(item))
      : [])
    setDraftConfidenceNotes(Array.isArray(draft?.confidence_notes) ? draft.confidence_notes : [])
    setCardHeadline(draft?.card_headline || '')
    setCardSupportingText(draft?.card_supporting_text || '')
    setCardStyle(draft?.card_style || null)
    setDraftSource(source)
    setCreationMode('manual')
    setStep(1)
  }

  function cancelCreation() {
    if(submitting||cloud.busy)return
    if(editable){
      if(cloud.status===listingConflict){
        Alert.alert('Leave this copy?',listingConflict,[{text:'Keep editing',style:'cancel'},{text:'Leave',onPress:()=>navigation.goBack()}])
        return
      }
      Alert.alert('Leave this offering?','Your draft is private until you publish.',[
        {text:'Keep editing',style:'cancel'},
        {text:'Save draft',onPress:finishLater},
        {text:'Discard draft',style:'destructive',onPress:async()=>{
          if(await cloud.write('discard')){discardDraft();navigation.goBack()}
        }},
      ])
      return
    }
    const hasChanges = isEditing || !!(
      title.trim() || category || description.trim() || photos.length ||
      websiteInput.trim() || pricingType || locationName.trim() || draftSource
    )
    if (!hasChanges) {
      if(!isEditing)discardDraft()
      navigation.goBack()
      return
    }
    Alert.alert(
      isEditing ? 'Discard your changes?' : 'Discard this offering?',
      isEditing
        ? 'Any changes made on this screen will be lost.'
        : 'Your offering is unpublished. Leaving discards your changes.',

      [
        { text: 'Keep editing', style: 'cancel' },

        { text: 'Discard', style: 'destructive', onPress: () => {if(!isEditing)discardDraft();navigation.goBack()} },
      ]
    )
  }

  async function createDraftFromWebsite() {
    const websiteUrl = websiteInput.trim()
    if (!websiteUrl || !websiteUrl.includes('.')) {
      setWebsiteError('Enter a complete public website address, such as example.co.nz.')
      return
    }

    setCreatingDraft(true)
    setWebsiteError('')
    setWebsiteDraftPreview(null)
    setWebsiteImages([])
    setBrokenWebsiteImages([])
    const { data, error } = await supabase.functions.invoke(AI_FUNCTION_NAME, {
      body: {
        website_url: websiteUrl,
        allow_website_scan: true,
        current_draft: {},
      },
    })
    setCreatingDraft(false)

    if (error) {
      setWebsiteError(await edgeFunctionErrorMessage(error, 'The website could not be read. Check the address or create the service manually.'))
      return
    }

    const draft = data?.draft || data
    setWebsiteDraftPreview(draft)
    setWebsiteCardOptions(buildWebsiteCardOptions(draft))
    setSelectedWebsiteCard(0)
    setWebsiteImages(websiteDraftImages(draft))
  }

  // Keep the website's order when a photo is ticked again.
  function toggleWebsiteImage(url) {
    setWebsiteImages(list => list.includes(url)
      ? list.filter(u => u !== url)
      : websiteDraftImages(websiteDraftPreview).filter(u => u === url || list.includes(u)))
  }
  function dropBrokenWebsiteImage(url) {
    setBrokenWebsiteImages(list => list.includes(url) ? list : [...list, url])
    setWebsiteImages(list => list.filter(u => u !== url))
  }

  // New listings: a one-line nudge to add a business name (profiles.business_name),
  // shown until they add one or dismiss it. Checked again when the screen
  // regains focus, so it goes away after they've added it in Account.
  useEffect(() => {
    if (isEditing) return undefined
    let live = true
    async function check() {
      try {
        if (await AsyncStorage.getItem(BUSINESS_PROMPT_DISMISSED)) { if (live) setAskBusinessName(false); return }
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return
        const { data } = await supabase.from('profiles').select('business_name').eq('id', user.id).maybeSingle()
        if (live) setAskBusinessName(!!data && !data.business_name)
      } catch {
        // Only a suggestion: say nothing if it can't be checked.
      }
    }
    check()
    const unsubscribe = navigation.addListener?.('focus', check)
    return () => { live = false; unsubscribe?.() }
  }, [isEditing])
  function dismissBusinessPrompt() {
    setAskBusinessName(false)
    AsyncStorage.setItem(BUSINESS_PROMPT_DISMISSED, '1').catch(() => {})
  }
  // Opens Account with the Business name editor. Pushed when this wizard is in
  // the Account stack, so Back returns to the draft instead of discarding it.
  function openBusinessNameEditor() {
    if ((navigation.getState?.()?.routeNames || []).includes('AccountMain')) navigation.push('AccountMain', { editBusinessName: true })
    else navigation.getParent()?.navigate('Account', { screen: 'AccountMain', params: { editBusinessName: true } })
  }

  function continueWebsiteDraft() {
    if (!websiteDraftPreview) return
    const selectedOption = websiteCardOptions[selectedWebsiteCard]
    // Kept website photos go into Photos, in the website's order, up to 4.
    const kept = websiteDraftImages(websiteDraftPreview).filter(url => websiteImages.includes(url))
    if (kept.length) {
      setPhotos(prev => [...prev, ...kept
        .filter(url => !prev.some(photo => getPhotoUri(photo) === url))
        .slice(0, Math.max(0, 4 - prev.length))
        .map((url, i) => ({ uri: url, mimeType: null, fileName: `website-service-${Date.now()}-${i}.jpg`, fromWebsite: true }))])
    }
    applyAiDraft({
      ...websiteDraftPreview,
      card_headline: selectedOption?.headline || '',
      card_supporting_text: selectedOption?.supporting_text || '',
      card_style: selectedOption?.style || null,
    }, 'website')
    // Built from their website: send customers there to book and pay by default
    // (pricing is then hidden; turning it off brings back the drafted price).
    if (!listingWebsite.trim()) setListingWebsite(normaliseListingWebsite(websiteInput).url || websiteInput.trim())
    setWebsiteHandoff(true)
    setWebsiteDraftPreview(null)
  }

  function selectKind(k) {
    setKind(k)
    if (!isEditing) {
      const d = KIND_PRICING_DEFAULTS[k] || { pricingType: '', unitLabel: '' }
      setPricingType(d.pricingType)   // per-kind default (NEW listings only)
      setUnitLabel(d.unitLabel)
      setCategory('')                 // a prior-kind category is invalid for the new kind
    }
  }

  function renderKindChoice() {
    return (
      <View style={styles.screen}>
        <WizardHeader mode="work" flow={flowName} title="What are you offering?" onCancel={cancelCreation} />
        <ScrollView style={styles.scroll} contentContainerStyle={styles.startContent}>
          <Text style={styles.startIntro}>Choose what you would like to offer to your local rural community.</Text>
          {LISTING_KINDS.map(k => (
            <TouchableOpacity
              key={k.id}
              style={styles.startOption}
              onPress={() => selectKind(k.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: kind === k.id }}
              accessibilityLabel={k.label}>
              <View style={styles.startCopy}><Text style={styles.startTitle}>{k.label}</Text></View>
              <Icon name={kind === k.id ? 'radio-button-on' : 'radio-button-off'} size={20} color={kind === k.id ? colors.primary : colors.textMuted} />
            </TouchableOpacity>
          ))}

          <Button theme={WORK}
            title="Continue"
            onPress={() => setCreationMode(KIND_IS_RESOURCE[kind] ? 'manual' : 'choose')}
            style={{ marginTop: 16 }}
            accessibilityLabel="Continue"
          />
        </ScrollView>
      </View>
    )
  }

  function renderStartChoice() {
    return (
      <View style={styles.screen}>
        <WizardHeader mode="work" flow={flowName} title="Advertise a service" onCancel={cancelCreation}
          cancelLabel="Cancel adding offering" />

        <ScrollView style={styles.scroll} contentContainerStyle={styles.startContent}>
          <Text style={styles.startIntro}>How would you like to start?</Text>
          <TouchableOpacity
            style={styles.startOption}
            onPress={() => setCreationMode('manual')}
            accessibilityRole="button"
            accessibilityLabel="Create service manually">
            <View style={styles.startIconWrap}>
              <Icon name="create-outline" size={23} color={colors.primary} />
            </View>
            <View style={styles.startCopy}>
              <Text style={styles.startTitle}>Create manually</Text>
              <Text style={styles.startBody}>Add your details, photo and card message step by step.</Text>
            </View>
            <Text style={styles.startArrow}>{'>'}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.startOption}
            onPress={() => { setWebsiteError(''); setCreationMode('website') }}
            accessibilityRole="button"
            accessibilityLabel="Create service from website">
            <View style={styles.startIconWrap}>
              <Icon name="globe-outline" size={23} color={colors.primary} />
            </View>
            <View style={styles.startCopy}>
              <Text style={styles.startTitle}>Create from website</Text>
              <Text style={styles.startBody}>Enter your public website and review the service details we find.</Text>
            </View>
            <Text style={styles.startArrow}>{'>'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    )
  }

  function renderWebsiteDraft() {
    return (
      <View style={styles.screen}>
        <WizardHeader mode="work" flow={flowName} title="Create from website"
          onBack={() => {
            setWebsiteDraftPreview(null)
            setWebsiteImages([])
            setBrokenWebsiteImages([])
            setCreationMode('choose')
          }}
          onCancel={cancelCreation} cancelLabel="Cancel adding offering" />

        <ScrollView style={styles.scroll} contentContainerStyle={styles.startContent} keyboardShouldPersistTaps="handled">
          <Text style={styles.startIntro}>Use your existing public website to create a service draft.</Text>
          <Text style={styles.fieldLabel}>Website address</Text>
          <TextInput
            style={styles.input}
            placeholder="example.co.nz"
            placeholderTextColor={colors.textMuted}
            value={websiteInput}
            onChangeText={value => {
              setWebsiteInput(value)
              setWebsiteError('')
              setWebsiteDraftPreview(null)
              setWebsiteImages([])
              setBrokenWebsiteImages([])
            }}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            accessibilityLabel="Public website address"
          />

          <View style={styles.helpBox}>
            <Text style={styles.helpBoxTitle}>You stay in control</Text>
            <Text style={styles.helpBoxText}>We will read public service information only. Contact details and instructions to book outside Rural Connections will not be added to your offering.</Text>
          </View>

          {!!websiteError && (
            <View style={styles.warningBox}>
              <Text style={styles.warningTitle}>Website unavailable</Text>
              <Text style={styles.warningText}>{websiteError}</Text>
            </View>
          )}

          {!!websiteDraftPreview && (
            <View style={styles.websiteImageCard}>
              <Text style={styles.websiteImageTitle}>Choose your card message</Text>
              <Text style={styles.websiteChoiceIntro}>We found three ways to present your service. Choose the one that suits you best.</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.websiteOptionRow}>
                {websiteCardOptions.map((option, index) => {
                  const selected = selectedWebsiteCard === index
                  const clean = option.style === 'clean'
                  return (
                    <TouchableOpacity
                      key={`${option.style}-${index}`}
                      style={[styles.creativeOption, selected && styles.creativeOptionSelected]}
                      onPress={() => setSelectedWebsiteCard(index)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`${option.label}: ${option.headline}`}>
                      <View style={styles.creativeImageWrap}>
                        {!!websiteImages[0] ? (
                          <Image
                            source={{ uri: websiteImages[0] }}
                            style={styles.creativeImage}
                            resizeMode="cover"
                            onError={() => dropBrokenWebsiteImage(websiteImages[0])}
                          />
                        ) : (
                          <View style={[styles.creativeImage, styles.creativeFallback]} />
                        )}
                        <View style={[
                          styles.creativeOverlay,
                          option.style === 'bold' && styles.creativeOverlayBold,
                          option.style === 'bottom' && styles.creativeOverlayBottom,
                          clean && styles.creativeOverlayClean,
                        ]}>
                          <Text style={[styles.creativeHeadline, clean && styles.creativeTextClean]} numberOfLines={3}>{option.headline}</Text>
                          {!!option.supporting_text && (
                            <Text style={[styles.creativeSupporting, clean && styles.creativeTextClean]} numberOfLines={3}>{option.supporting_text}</Text>
                          )}
                        </View>
                      </View>
                      <View style={styles.creativeOptionFooter}>
                        <Text style={styles.creativeOptionLabel}>{option.label}</Text>
                        <Icon name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={selected ? colors.primary : colors.textMuted} />
                      </View>
                    </TouchableOpacity>
                  )
                })}
              </ScrollView>

              {websiteDraftImages(websiteDraftPreview).some(url => !brokenWebsiteImages.includes(url)) && (
                <View style={styles.websiteImageOption}>
                  <Text style={styles.websiteImageTitle}>Photos from your website</Text>
                  <Text style={styles.websiteChoiceIntro}>Ticked photos go into your offering's Photos (up to 4); the first is your card image. Keep only photos you own or have permission to publish. We will copy them into Rural Connections.</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.websitePhotoRow}>
                    {websiteDraftImages(websiteDraftPreview).filter(url => !brokenWebsiteImages.includes(url)).map((url, index) => {
                      const kept = websiteImages.includes(url)
                      return (
                        <TouchableOpacity
                          key={url}
                          style={[styles.websitePhoto, kept && styles.websitePhotoKept]}
                          onPress={() => toggleWebsiteImage(url)}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: kept }}
                          accessibilityLabel={`Website photo ${index + 1}`}>
                          <Image source={{ uri: url }} style={[styles.websitePhotoImage, !kept && styles.websitePhotoLeftOut]} resizeMode="cover"
                            onError={() => dropBrokenWebsiteImage(url)} />
                          <View style={[styles.websitePhotoTick, kept && styles.websitePhotoTickOn]}>
                            {kept && <Icon name="checkmark" size={14} color={colors.white} />}
                          </View>
                        </TouchableOpacity>
                      )
                    })}
                  </ScrollView>
                </View>
              )}
              <Button theme={WORK}
                title="Continue with draft"
                onPress={continueWebsiteDraft}
                accessibilityLabel="Continue with website service draft"
              />
            </View>
          )}

          {creatingDraft && (
            <View style={styles.draftProgress}>
              <ActivityIndicator color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.draftProgressTitle}>Reading your website...</Text>
                <Text style={styles.draftProgressBody}>Finding service, pricing and coverage details.</Text>
              </View>
            </View>
          )}

          {!websiteDraftPreview && (
            <Button theme={WORK}
              title="Scan website"
              onPress={createDraftFromWebsite}
              loading={creatingDraft}
              disabled={!websiteInput.trim()}
              accessibilityLabel="Scan website and create service draft"
            />
          )}
        </ScrollView>
      </View>
    )
  }

  async function pickPhoto(fromCamera = false) {
    if (photos.length >= 4) return
    const permission = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync()
    const { status } = permission
    if (status !== 'granted') {
      Alert.alert('Permission needed', `Please allow ${fromCamera ? 'camera' : 'photo'} access to add service photos.`)
      return
    }
    try {
      const result = fromCamera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], base64: true, quality: 0.7, allowsEditing: true })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.7 })
      if (!result.canceled) {
        const picked = await shrinkPhoto(result.assets[0], PHOTO_MAX)
        setPhotos(prev => [...prev, normalizePickedAsset(picked)])
      }
    } catch (error) {
      Alert.alert('Photo unavailable', error?.message || `Could not open the ${fromCamera ? 'camera' : 'photo library'}.`)
    }
  }

  async function uploadPhotos(serviceId) {
    const urls = []
    const uploaded = []

    for (let i = 0; i < photos.length; i++) {
      try {
        const photo = photos[i]
        if (typeof photo === 'string') {
          urls.push(photo)
          continue
        }
        setProgress(`Uploading photo ${i+1} of ${photos.length}…`)
        let source = photo
        let copied = null
        if (photo.fromWebsite) {
          const { data, error } = await supabase.functions.invoke(AI_FUNCTION_NAME, {
            body: {
              copy_website_image: true,
              service_id: serviceId,
              website_image_url: photo.uri,
            },
          })
          if (error) throw new Error(await edgeFunctionErrorMessage(error, 'Could not copy the website image.'))
          if (!data?.photo_url) throw new Error('The website image copy did not return a stored photo.')
          // The function stores the website's file as it is: resize it and add
          // a thumbnail like any other photo, then remove that copy.
          copied = storagePathFromPublicUrl(data.photo_url, 'service-photos')
          source = { uri: data.photo_url }
        }
        // 1600px JPEG + 400px thumbnail, a new name each time (shared/photos.ts).
        const path = `${serviceId}/publish_${newJobId()}.jpg`
        uploaded.push(path,path.replace('.jpg','_thumb.jpg'))
        const { publicUrl, error } = await uploadPhoto(supabase, 'service-photos', path, source)
        if (copied) await removeThumbnails(supabase, 'service-photos', [copied])
        if (error || !publicUrl) throw Error('Upload interrupted')
        urls.push(publicUrl)
      } catch {
        await removeThumbnails(supabase,'service-photos',uploaded)
        return null
      }
    }
    return urls
  }

  async function handlePublish() {
    if(resumed){
      Alert.alert('Ready to publish?',listingCheck,[{text:'Keep editing',style:'cancel'},{text:'Publish',onPress:saveOffering}])
      return
    }
    return saveOffering()
  }
  async function saveOffering() {
    if (locationSelecting || publishingRef.current) return
    await runSubmission(publishingRef,publishListing,()=>{setSubmitting(true);setProgress('Preparing offering…')},()=>{cloud.reopen();setSubmitting(false);setProgress('')},()=>Alert.alert('Check My offerings',isEditing?'Check your changes before retrying.':publicationUnknown))
  }
  async function publishListing() {
    const textError=postingTextError(title,'title')||postingTextError(description,'description')
    if(textError){Alert.alert('Check your wording',textError);setStep(postingTextError(title,'title')?1:2);return}
    setAttempted(true)
    if(!title.trim()||!category){setStep(1);return}
    const areaError=townIssue||towns.error
    if(areaError){Alert.alert('Check public town or area',areaError);setStep(4);return}

    const rangeError=travelRangeError(travelRange)
    if(rangeError){Alert.alert('Check travel range',rangeError);setStep(4);return}
    const pricingError=onWebsite?'':listingMoneyError({pricingType,rate,minCharge,addOns:pricingAddOns,variants:pricingVariants})
    if(pricingError){Alert.alert('Check pricing',pricingError);setStep(3);return}
    const siteError=websiteIssue()
    if(siteError){Alert.alert('Check your website',siteError);setStep(3);return}
    const dateError=availabilityIssue()
    if(dateError){Alert.alert('Check availability',dateError);setStep(4);return}
    const detailsError=workingHoursError(workingHours)||seasonEndIssue()
    if(detailsError){Alert.alert('Check more details',detailsError);setMoreDetailsOpen(true);setStep(4);return}
    const { data: { user } } = await supabase.auth.getUser()
    if (!user || (draftOwner&&user.id!==draftOwner)) {
      Alert.alert('Sign in required', 'Please sign in to publish your offering.')
      return
    }

    setSubmitting(true)
    // No pin (the location was typed, not picked): find one from the text, so the
    // listing can appear in nearby searches.
    const publishPin = locationPin || await lookUpListingPin(locationName)
    if (!await confirmPublishingLocation({ ...publishPin, area: locationName, kind: 'listing' }, user.id, () => setStep(4))) { setSubmitting(false); return }
    const publishRate = pricingType === 'quote_required' ? 0 : parseFloat(rate)
    const supportsMinimum = pricingType !== 'quote_required' && pricingType !== 'fixed'
    const parsedMin = parseFloat(minimumUnits)
    const publishMinUnits = supportsMinimum && Number.isFinite(parsedMin) && parsedMin > 0 ? parsedMin : 1
    const parsedMinCharge = parseFloat(minCharge)
    const publishMinCharge = supportsMinimum && Number.isFinite(parsedMinCharge) && parsedMinCharge >= 0
      ? parsedMinCharge
      : null
    // Grazing per-head capacity → max_units; grazing has no minimum in the UI → 1.
    const isGrazingHeadCapacity = kind === 'grazing' && (unitLabel === 'head/week' || unitLabel === 'head/month')
    const parsedMaxUnits = parseFloat(maxUnits)
    const publishMaxUnits = isGrazingHeadCapacity && Number.isFinite(parsedMaxUnits) && parsedMaxUnits > 0
      ? parsedMaxUnits
      : null
    // Drop rows missing a label OR an amount; keep add-ons display-only.
    const cleanAddOns = pricingAddOns
      .filter(a => a.label.trim() && String(a.amount).trim())
      .map(a => {
        const amt = parseFloat(a.amount)
        return {
          label: a.label.trim(),
          amount: Number.isFinite(amt) ? amt : 0,
          basis: a.basis || 'flat',
          optional: !!a.optional,
          ...(a.basis === 'per_unit' ? { unit_label: a.unit_label.trim() || null } : {}),
        }
      })
    // Only publish variants with a label and a finite positive rate; never store rate: 0.
    const cleanVariants = pricingVariants
      .filter(isValidVariant)
      .map(v => {
        const mu = parseFloat(v.min_units)
        const mc = parseFloat(v.min_charge)
        return {
          label: v.label.trim(),
          pricing_type: v.pricing_type || 'fixed',
          rate: parseFloat(v.rate),
          ...(v.pricing_type === 'per_unit' ? { unit_label: v.unit_label.trim() || null } : {}),
          ...(Number.isFinite(mu) && mu > 0 ? { min_units: mu } : {}),
          ...(Number.isFinite(mc) && mc >= 0 ? { min_charge: mc } : {}),
        }
      })
    const payload = {
      provider_id: user.id,
      title: title.trim(),
      description: description.trim() || null,
      category,
      location_name: locationName.trim(),
      ...(kind==='service'?{service_towns:towns.value}:{}),
      ...listingLocationFields(publishPin),
      travel_range_km: travelRangeValue(travelRange),
      kind,
      direction: 'offering',
      pricing_type: pricingType,
      rate: publishRate,
      unit_label: pricingType === 'per_unit' ? unitLabel.trim() || null : null,
      minimum_units: kind === 'grazing' ? 1 : publishMinUnits,
      min_charge: publishMinCharge,
      max_units: publishMaxUnits,
      pricing_add_ons: cleanAddOns,
      pricing_terms: pricingTerms.trim() || null,
      pricing_variants: cleanVariants,
      card_headline: cardHeadline.trim() || null,
      card_supporting_text: cardSupportingText.trim() || null,
      card_style: cardStyle || null,
      payment_timing: paymentTiming,
      payment_methods: (KIND_PRICING[kind] || KIND_PRICING.service).showPayment ? cleanPaymentMethods(paymentMethods) : [],
      website_url: (KIND_PRICING[kind] || KIND_PRICING.service).showPayment && websiteHandoff ? normaliseListingWebsite(listingWebsite).url : null,
      // No price, payment timing or methods on a website listing (they're on the website).
      ...(onWebsite ? { ...WEBSITE_LISTING_PRICING, payment_methods: [] } : {}),
      materials,
      working_hours: workingHours.trim() || null,
      available_until: seasonEndDay(),
      ...(!isEditing || (!availabilityEnabled &&
        nzCalendarDay(availableFrom) !== nzCalendarDay(toDateValue(editingService?.availability)))
        ? {availability: formatAvailabilityPayload(availableFrom)} : {}),
      ...listingAvailabilityEditPatch(availabilityEnabled, listingAvailabilityDraft, editingService),
      is_active: isEditing ? serviceActive : true,
      ...(isEditing && photos.length === 0 ? { photos: [] } : {}),
    }

    if(!isEditing&&(draftOwner!==user.id||!await cloud.write('post'))){
      Alert.alert('Offering not published','Check your account and draft status before trying again.')
      return
    }
    const savedPhotos=await uploadPhotos(isEditing?editingService.id:draftIdRef.current)
    if(!savedPhotos){
      if(!isEditing)await cloud.release()
      setInterrupted(!isEditing)
      Alert.alert('Upload interrupted',isEditing?'Your existing offering is unchanged. Retry saving.':uploadInterrupted)
      return
    }
    setProgress(isEditing?'Saving changes…':'Publishing offering…')
    payload.photos=savedPhotos
    const query = isEditing
      ? supabase
        .from('services')
        .update(payload)
        .eq('id', editingService.id)
        .eq('provider_id', user.id)
      : supabase.from('services').insert({ ...payload, id: draftIdRef.current })

    let { data: createdService, error } = await query.select().single()
    if (!isEditing && (error || !createdService)) {
      setProgress('Checking whether your offering is live…')
      const { data: existing, error: lookupError } = await supabase
        .from('services').select().eq('id', draftIdRef.current).eq('provider_id', user.id).maybeSingle()
      if (!existing || lookupError) {
        if (!lookupError) await cloud.release()
        Alert.alert('Check My offerings',publicationUnknown)
        return
      }
      createdService = existing
      error = null
    }
    if (error || !createdService) {
      Alert.alert('Check your offering','Check your changes in My offerings before retrying.')
      return
    }
    if(!isEditing)discardDraft()
    else await removeThumbnails(supabase, 'service-photos', removedThumbPaths(editingService.photos, savedPhotos, 'service-photos'))
    const serviceForRoute = createdService
    setProgress(isEditing?'Saved':'Published')

    function leavePublishScreen() {
      if (isEditing) {
        navigation.goBack()
        return
      }

      resetDraft() // next new listing starts clean even if this instance persists

      const routeNames = navigation.getState()?.routeNames || []
      if (routeNames.includes('MyServices') && typeof navigation.replace === 'function') {
        navigation.replace('MyServices', { createdService: serviceForRoute })
        return
      }

      if (routeNames.includes('MyServices')) {
        navigation.navigate('MyServices', { createdService: serviceForRoute })
        return
      }

      navigation.getParent()?.navigate('Account', {
        screen: 'MyServices',
        params: { createdService: serviceForRoute },
      })
    }

    Alert.alert(isEditing ? 'Offering updated' : 'Published', (isEditing ? 'Your offering has been updated.' : 'Your offering is now live.'), [
      { text: 'OK', onPress: leavePublishScreen },
    ])
    return true
  }

  async function handleDeleteService() {
    if (!isEditing || !editingService?.id) return

    const { data: bookingsData, error: bookingError } = await supabase
      .from('bookings')
      .select('id')
      .eq('service_id', editingService.id)
      .limit(1)

    if (bookingError) {
      Alert.alert('Could not check bookings', bookingError.message)
      return
    }

    if (bookingsData?.length > 0) {
      Alert.alert(
        'Cannot delete this offering',
        'This offering has booking history. Pause advertising instead so it stops showing to requesters while existing jobs and records remain available.'
      )
      return
    }

    Alert.alert(
      'Delete offering',
      `Delete "${title || 'this offering'}"? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) {
              Alert.alert('Sign in required', 'Please sign in again to delete this offering.')
              return
            }

            const { error } = await supabase
              .from('services')
              .delete()
              .eq('id', editingService.id)
              .eq('provider_id', user.id)

            if (error) {
              Alert.alert('Could not delete offering', error.message)
              return
            }

            Alert.alert('Offering deleted', 'Your offering has been removed.', [
              { text: 'OK', onPress: () => navigation.goBack() },
            ])
          },
        },
      ]
    )
  }

  function renderStep1() {
    return (
      <>
        <Text style={styles.stepHeading}>{step1Heading(kind)}</Text>

        <Text style={styles.fieldHelp}>You can advertise in your own name. No business setup is required.</Text>
        {askBusinessName && !showBusiness && <TouchableOpacity style={styles.advancedToggle}
          accessibilityRole="button" onPress={()=>setShowBusiness(true)}>
          <Text style={styles.advancedToggleText}>Business details (optional) ▸</Text>
        </TouchableOpacity>}
        {askBusinessName && showBusiness && (
          <View style={styles.businessPrompt}>
            <TouchableOpacity style={{ flex: 1 }} onPress={openBusinessNameEditor} accessibilityRole="link"
              accessibilityLabel="Advertising as a business? Add your business name">
              <Text style={styles.businessPromptText}>Advertising as a business? <Text style={styles.businessPromptLink}>Add your business name</Text></Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={dismissBusinessPrompt} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityRole="button" accessibilityLabel="Dismiss business name suggestion">
              <Icon name="close" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        )}

        {!!draftSource && (
          <View style={styles.sourceNote}>
            <Text style={styles.sourceNoteTitle}>Draft created from your {draftSource === 'website' ? 'website' : 'photo'}</Text>
            <Text style={styles.sourceNoteText}>Start here and check each pre-filled step before publishing.</Text>
          </View>
        )}

        <Text style={styles.fieldLabel}>Title</Text>
        <TextInput
          style={[styles.input, styles.titleInput, (attempted && !title.trim() || !!postingTextError(title,'title')) && {borderColor:colors.danger,borderWidth:2}]}
          placeholder={KIND_COPY[kind]?.titlePlaceholder || 'e.g. Tractor topping with operator'}
          placeholderTextColor={colors.textMuted}
          maxLength={POSTING_TITLE_MAX}
          value={title}
          onChangeText={setTitle}
          multiline
          numberOfLines={2}
          textAlignVertical="top"
          autoCapitalize="sentences"
          accessibilityLabel="Title"
        />
        <Text style={styles.locationHelp}>{title.length} / {POSTING_TITLE_MAX} characters</Text>
        {!!postingTextError(title,'title') && <Text accessibilityRole="alert" style={{color:colors.danger}}>{postingTextError(title,'title')}</Text>}

        {attempted && !title.trim() && <Text accessibilityRole="alert" style={{color:colors.danger}}>Enter a title.</Text>}
        <Text style={styles.fieldLabel}>Category</Text>
        {attempted && !category && <Text accessibilityRole="alert" style={{color:colors.danger}}>Choose a category.</Text>}
        <View style={[styles.chipWrap, attempted && !category && {borderColor:colors.danger,borderWidth:2}]}>
          {(LISTING_CATEGORIES[kind] || CATEGORIES).map(cat => (
            <TouchableOpacity
              key={cat}
              style={[styles.chip, category === cat && styles.chipActive]}
              onPress={() => setCategory(cat)}
              accessibilityRole="button"
              accessibilityState={{ selected: category === cat }}>
              <Text style={[styles.chipText, category === cat && styles.chipTextActive]}>{cat}</Text>
            </TouchableOpacity>
          ))}
        </View>

      </>
    )
  }

  function renderStep2() {
    const manualPreviewImage = photos.length > 0
      ? { uri: getPhotoUri(photos[0]) }
      : categoryImage(category)
    const selectedTreatment = cardStyle || 'bottom'

    return (
      <>
        <Text style={styles.stepHeading}>Describe what you offer</Text>

        <Text style={styles.fieldLabel}>Description <Text style={styles.optional}>(optional)</Text></Text>
        <TextInput
          style={[styles.input, styles.descriptionInput, !!postingTextError(description,'description') && {borderColor:colors.danger,borderWidth:2}]}
          placeholder={KIND_COPY[kind]?.descriptionPlaceholder || KIND_COPY.service.descriptionPlaceholder}
          placeholderTextColor={colors.textMuted}
          maxLength={POSTING_DESCRIPTION_MAX}
          value={description}
          onChangeText={setDescription}
          multiline
          numberOfLines={8}
          textAlignVertical="top"
          autoCapitalize="sentences"
          accessibilityLabel="Description"
          inputAccessoryViewID={Platform.OS === 'ios' ? 'listing-description-done' : undefined}
          onLayout={event => { descriptionTopRef.current = event.nativeEvent.layout.y }}
          onFocus={() => { descriptionFocusedRef.current = true }}
          onBlur={() => { descriptionFocusedRef.current = false }}
        />
        <Text style={styles.locationHelp}>{description.length} / {POSTING_DESCRIPTION_MAX} characters</Text>
        {!!postingTextError(description,'description') && <Text accessibilityRole="alert" style={{color:colors.danger}}>{postingTextError(description,'description')}</Text>}

        <Text style={styles.fieldLabel}>Photo <Text style={styles.optional}>(optional)</Text></Text>
        <Text style={styles.fieldHelp}>Add a photo to make your card more recognisable. You can take one now or choose one from your phone.</Text>
        <View style={styles.photoGrid}>
          {photos.map((photo, idx) => (
            <View key={`${getPhotoUri(photo)}-${idx}`} style={styles.photoThumb}>
              <Image source={{ uri: getPhotoUri(photo) }} style={styles.photoImg} resizeMode="cover" />
              <TouchableOpacity
                style={styles.photoRemove}
                onPress={() => setPhotos(prev => prev.filter((_, i) => i !== idx))}
                accessibilityRole="button"
                accessibilityLabel={`Remove photo ${idx + 1}`}>
                <Text style={styles.photoRemoveText}>x</Text>
              </TouchableOpacity>
            </View>
          ))}
          {photos.length < 4 && (
            <View style={styles.photoActionWrap}>
              <TouchableOpacity
                style={styles.photoAdd}
                onPress={() => pickPhoto(true)}
                accessibilityRole="button"
                accessibilityLabel="Take service photo">
                <Icon name="camera-outline" size={21} color={colors.primary} />
                <Text style={styles.photoAddText}>Take photo</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.photoAdd}
                onPress={() => pickPhoto(false)}
                accessibilityRole="button"
                accessibilityLabel="Choose service photo">
                <Icon name="images-outline" size={21} color={colors.primary} />
                <Text style={styles.photoAddText}>Choose photo</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <TouchableOpacity style={styles.advancedToggle} accessibilityRole="button"
          accessibilityState={{expanded:showCard}} onPress={()=>setShowCard(v=>!v)}>
          <Text style={styles.advancedToggleText}>Customise your card (optional) {showCard?'▾':'▸'}</Text>
        </TouchableOpacity>
        {showCard&&<>
        <Text style={styles.fieldLabel}>Tagline / card headline <Text style={styles.optional}>(optional)</Text></Text>
        <TextInput
          style={[styles.input, styles.cardHeadlineInput]}
          placeholder="e.g. Too much garden, not enough time?"
          placeholderTextColor={colors.textMuted}
          value={cardHeadline}
          onChangeText={value => {
            const nextValue = value.slice(0, 55)
            setCardHeadline(nextValue)
            if (nextValue.trim() && !cardStyle) setCardStyle('bottom')
          }}
          maxLength={55}
          multiline
          numberOfLines={2}
          textAlignVertical="top"
          accessibilityLabel="Service card headline"
        />

        <Text style={styles.fieldLabel}>Supporting line <Text style={styles.optional}>(optional)</Text></Text>
        <TextInput
          style={[styles.input, styles.supportingInput]}
          placeholder="Tell customers how you can help in one concise sentence"
          placeholderTextColor={colors.textMuted}
          value={cardSupportingText}
          onChangeText={value => setCardSupportingText(value.slice(0, 125))}
          maxLength={125}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
          accessibilityLabel="Service card supporting line"
        />

        {!!cardHeadline && (
          <>
            <Text style={styles.fieldLabel}>Choose how your message appears</Text>
            <Text style={styles.fieldHelp}>Select the card treatment that best suits your offering.</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.websiteOptionRow}>
              {CARD_TREATMENTS.map(option => {
                const selected = selectedTreatment === option.id
                const clean = option.id === 'clean'
                return (
                <TouchableOpacity
                  key={option.id}
                  style={[styles.creativeOption, selected && styles.creativeOptionSelected]}
                  onPress={() => setCardStyle(option.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${option.label}: ${cardHeadline}`}>
                  <View style={styles.creativeImageWrap}>
                    {manualPreviewImage ? (
                      <Image source={manualPreviewImage} style={styles.creativeImage} resizeMode="cover" />
                    ) : (
                      <View style={[styles.creativeImage, styles.creativeFallback]} />
                    )}
                    <View style={[
                      styles.creativeOverlay,
                      option.id === 'bold' && styles.creativeOverlayBold,
                      option.id === 'bottom' && styles.creativeOverlayBottom,
                      clean && styles.creativeOverlayClean,
                    ]}>
                      <Text style={[styles.creativeHeadline, clean && styles.creativeTextClean]} numberOfLines={3}>{cardHeadline}</Text>
                      {!!cardSupportingText && (
                        <Text style={[styles.creativeSupporting, clean && styles.creativeTextClean]} numberOfLines={3}>{cardSupportingText}</Text>
                      )}
                    </View>
                  </View>
                  <View style={styles.creativeOptionFooter}>
                    <Text style={styles.creativeOptionLabel}>{option.label}</Text>
                    <Icon name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={selected ? colors.primary : colors.textMuted} />
                  </View>
                </TouchableOpacity>
                )
              })}
            </ScrollView>
          </>
        )}
        </>}
      </>
    )
  }

  function renderFloatingCardPreview() {
    const previewImage = photos.length > 0
      ? { uri: getPhotoUri(photos[0]) }
      : categoryImage(category)
    const previewStyle = cardStyle || 'bottom'
    const clean = previewStyle === 'clean'
    const previewHeadline = cardHeadline.trim() || 'Your tagline will appear here'

    return (
      <View style={styles.floatingPreviewLayer} pointerEvents="none">
        <Text style={styles.floatingPreviewLabel}>Live card preview</Text>
        <View style={styles.floatingPreviewCard}>
          {previewImage ? (
            <Image source={previewImage} style={styles.floatingPreviewImage} resizeMode="cover" />
          ) : (
            <View style={[styles.floatingPreviewImage, styles.creativeFallback]} />
          )}
          <View style={[
            styles.creativeOverlay,
            previewStyle === 'bold' && styles.creativeOverlayBold,
            previewStyle === 'bottom' && styles.creativeOverlayBottom,
            clean && styles.creativeOverlayClean,
          ]}>
            <Text
              style={[
                styles.floatingPreviewHeadline,
                clean && styles.creativeTextClean,
                !cardHeadline.trim() && styles.floatingPreviewPlaceholder,
              ]}
              numberOfLines={2}>
              {previewHeadline}
            </Text>
            {!!cardSupportingText.trim() && (
              <Text style={[styles.floatingPreviewSupporting, clean && styles.creativeTextClean]} numberOfLines={2}>
                {cardSupportingText}
              </Text>
            )}
          </View>
        </View>
      </View>
    )
  }

  function renderStep3() {
    const cfg = KIND_PRICING[kind] || KIND_PRICING.service
    const isGrazingHeadCapacity = cfg.capacity && (unitLabel === 'head/week' || unitLabel === 'head/month')
    const isGrazingHa = cfg.capacity && unitLabel === 'ha'
    const isOtherUnit = cfg.unitAllowOther && Array.isArray(cfg.unitOptions) && !cfg.unitOptions.includes(unitLabel)
    return (
      <>
        <Text style={styles.stepHeading}>How is it priced?</Text>
        {!!advancedMoneyError && <Text accessibilityRole="alert" style={{ color: colors.danger, marginBottom: 12 }}>{advancedMoneyError}</Text>}

        {/* On first: a listing that books on the provider's website has no price
            here, so everything about pricing and payment is hidden. */}
        {cfg.showPayment && (
          <>
            <View style={styles.availabilityToggle}>
              <Text style={styles.availabilityToggleLabel}>Send customers to your website to book and pay</Text>
              <Switch accessibilityLabel="Send customers to your website to book and pay" value={websiteHandoff}
                onValueChange={setWebsiteHandoff} disabled={submitting} />
            </View>
            {websiteHandoff && (
              <>
                <TextInput
                  style={[styles.input, attempted && !!websiteIssue() && { borderColor: colors.danger, borderWidth: 2 }]}
                  placeholder="smithwater.co.nz"
                  placeholderTextColor={colors.textMuted}
                  value={listingWebsite}
                  onChangeText={setListingWebsite}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  accessibilityLabel="Your website address"
                />
                {attempted && !!websiteIssue() && <Text accessibilityRole="alert" style={{ color: colors.danger }}>{websiteIssue()}</Text>}
                <Text style={styles.locationHelp}>{WEBSITE_STILL_MESSAGE}</Text>
              </>
            )}
            {onWebsite && (
              <View style={styles.helpBox}>
                <Text style={styles.helpBoxTitle}>Customers book and pay on your website</Text>
                <Text style={styles.helpBoxText}>Your offering shows "{websitePriceLabel(normaliseListingWebsite(listingWebsite).url)}" instead of a price. Turn this off to set a price here.</Text>
              </View>
            )}
          </>
        )}

        {!onWebsite && (
          <>
        <Text style={styles.fieldLabel}>{kind === 'service' ? 'Pricing unit' : 'Pricing type'}</Text>
        <View style={styles.segmentGrid}>
          {kind === 'service' ? servicePricingUnits(pricingUnitId(editingService?.pricing_type, editingService?.unit_label)).map(unit => {
            const selected = pricingUnitId(pricingType, unitLabel) === unit.id
            return (
              <TouchableOpacity
                key={unit.id}
                style={[styles.segmentBtn, selected && styles.segmentBtnActive]}
                onPress={() => { const next = applyPricingUnit(unit.id, unitLabel); setPricingType(next.pricingType); setUnitLabel(next.unitLabel) }}
                accessibilityRole="button"
                accessibilityState={{ selected }}>
                <Text style={[styles.segmentText, selected && styles.segmentTextActive]}>{unit.label}</Text>
              </TouchableOpacity>
            )
          }) : cfg.types.map(id => (
            <TouchableOpacity
              key={id}
              style={[styles.segmentBtn, pricingType === id && styles.segmentBtnActive]}
              onPress={() => setPricingType(id)}
              accessibilityRole="button"
              accessibilityState={{ selected: pricingType === id }}>
              <Text style={[styles.segmentText, pricingType === id && styles.segmentTextActive]}>{pricingTypeLabel(cfg, id)}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {pricingType === 'quote_required' ? (
          <View style={styles.helpBox}>
            <Text style={styles.helpBoxTitle}>Requester will ask for a quote</Text>
            <Text style={styles.helpBoxText}>Use this when price depends on distance, job size, materials, or conditions.</Text>
          </View>
        ) : (
          <>
            <View style={styles.inlineRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>Rate</Text>
                <TextInput
                  style={[styles.input, !!rateError && {borderColor:colors.danger,borderWidth:2}]}
                  placeholder="120"
                  placeholderTextColor={colors.textMuted}
                  value={rate}
                  onChangeText={setRate}
                  keyboardType="numeric"
                  accessibilityLabel="Rate in dollars"
                />
                {!!rateError && <Text accessibilityRole="alert" style={{color:colors.danger,marginTop:6}}>{rateError}</Text>}
                <Text style={styles.locationHelp}>Enter 0 if there is no base rate. Any minimum or extra charges still apply. Choose {kind === 'service' ? 'Quote on request' : 'Quote required'} if the price needs to be agreed.</Text>
              </View>
              {pricingType === 'per_unit' && cfg.unit === 'free' && pricingUnitId(pricingType, unitLabel) === 'per_unit' && (
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Unit</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="trough"
                    placeholderTextColor={colors.textMuted}
                    value={unitLabel}
                    onChangeText={setUnitLabel}
                    autoCapitalize="none"
                    accessibilityLabel="Unit label"
                  />
                </View>
              )}
            </View>
            {pricingType === 'per_unit' && Array.isArray(cfg.unitOptions) && (
              <>
                <Text style={styles.fieldLabel}>Unit</Text>
                <View style={styles.segmentGrid}>
                  {cfg.unitOptions.map(u => (
                    <TouchableOpacity
                      key={u}
                      style={[styles.segmentBtn, unitLabel === u && styles.segmentBtnActive]}
                      onPress={() => setUnitLabel(u)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: unitLabel === u }}>
                      <Text style={[styles.segmentText, unitLabel === u && styles.segmentTextActive]}>{u}</Text>
                    </TouchableOpacity>
                  ))}
                  {cfg.unitAllowOther && (
                    <TouchableOpacity
                      key="__other"
                      style={[styles.segmentBtn, isOtherUnit && styles.segmentBtnActive]}
                      onPress={() => setUnitLabel('')}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isOtherUnit }}>
                      <Text style={[styles.segmentText, isOtherUnit && styles.segmentTextActive]}>Other</Text>
                    </TouchableOpacity>
                  )}
                </View>
                {cfg.unitAllowOther && isOtherUnit && (
                  <TextInput
                    style={styles.input}
                    placeholder="Unit (e.g. crate)"
                    placeholderTextColor={colors.textMuted}
                    value={unitLabel}
                    onChangeText={setUnitLabel}
                    autoCapitalize="none"
                    accessibilityLabel="Custom unit label"
                  />
                )}
              </>
            )}
          </>
        )}

        {kind==='grazing'&&<Text style={styles.fieldHelp}>Mention the grazing period in your description or availability. For a per-head rate, add how many animals you can take.</Text>}
        {isGrazingHeadCapacity ? (
          <>
            <Text style={styles.fieldLabel}>Capacity <Text style={styles.optional}>(optional)</Text></Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. 200"
              placeholderTextColor={colors.textMuted}
              value={maxUnits}
              onChangeText={setMaxUnits}
              keyboardType="numeric"
              accessibilityLabel="Grazing capacity in head"
            />
            <Text style={styles.fieldHelp}>Grazing for up to {maxUnits.trim() || 'N'} head</Text>
          </>
        ) : isGrazingHa ? (
          <Text style={styles.fieldHelp}>For the full term — usually 12+ months</Text>
        ) : (pricingType !== 'quote_required' && pricingType !== 'fixed') ? (
          <>
            <Text style={styles.fieldLabel}>
              {cfg.minLabel || `Minimum ${pricingType === 'hourly' ? 'hours' : pricingType === 'day_rate' ? 'days' : (unitLabel.trim() || 'units')}`}
              {' '}<Text style={styles.optional}>(optional)</Text>
            </Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. 4"
              placeholderTextColor={colors.textMuted}
              value={minimumUnits}
              onChangeText={setMinimumUnits}
              keyboardType="numeric"
              accessibilityLabel="Minimum quantity"
            />
          </>
        ) : null}

        {cfg.showPayment && (
          <>
            <Text style={styles.fieldLabel}>When is payment due?</Text>
            <View style={styles.segmentGrid}>
              {PAYMENT_OPTIONS.map(o => (
                <TouchableOpacity
                  key={o.id}
                  style={[styles.segmentBtn, paymentTiming === o.id && styles.segmentBtnActive]}
                  onPress={() => setPaymentTiming(o.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: paymentTiming === o.id }}>
                  <Text style={[styles.segmentText, paymentTiming === o.id && styles.segmentTextActive]}>{o.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.fieldLabel}>How do you take payment? <Text style={styles.optional}>(optional)</Text></Text>
            <View style={styles.chipWrap}>
              {PAYMENT_METHOD_OPTIONS.map(o => {
                const on = paymentMethods.includes(o.id)
                return (
                  <TouchableOpacity
                    key={o.id}
                    style={[styles.chip, on && styles.chipActive]}
                    onPress={() => togglePaymentMethod(o.id)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}>
                    <Text style={[styles.chipText, on && styles.chipTextActive]}>{o.label}</Text>
                  </TouchableOpacity>
                )
              })}
            </View>

          </>
        )}
          </>
        )}

        {cfg.showMaterials && (
          <>
            <Text style={styles.fieldLabel}>Are materials included?</Text>
            <View style={styles.segmentGrid}>
              {MATERIALS_OPTIONS.map(o => (
                <TouchableOpacity
                  key={o.id}
                  style={[styles.segmentBtn, materials === o.id && styles.segmentBtnActive]}
                  onPress={() => setMaterials(o.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: materials === o.id }}>
                  <Text style={[styles.segmentText, materials === o.id && styles.segmentTextActive]}>{o.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        {!onWebsite && (
          <>
        <TouchableOpacity
          style={styles.advancedToggle}
          onPress={() => setAdvancedOpen(v => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: advancedOpen }}
          accessibilityLabel="Add more pricing options">
          <Text style={styles.advancedToggleText}>Add more pricing options</Text>
          <Text style={styles.advancedToggleChevron}>{advancedOpen ? '▾' : '▸'}</Text>
        </TouchableOpacity>

        {advancedOpen && (
          <>
            {pricingType !== 'quote_required' && pricingType !== 'fixed' && (
              <>
                <Text style={styles.fieldLabel}>Minimum charge <Text style={styles.optional}>(optional)</Text></Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. 150"
                  placeholderTextColor={colors.textMuted}
                  value={minCharge}
                  onChangeText={setMinCharge}
                  keyboardType="numeric"
                  accessibilityLabel="Minimum charge in dollars"
                />
              </>
            )}

        <Text style={styles.fieldLabel}>More rate options <Text style={styles.optional}>(optional)</Text></Text>
        <Text style={styles.fieldHelp}>Add alternative rates under this offering — e.g. round vs square baleage. Your base rate above stays the main price.</Text>
        {pricingVariants.map((v, idx) => (
          <View key={idx} style={styles.addOnCard}>
            <View style={styles.addOnTopRow}>
              <TextInput
                style={[styles.input, styles.addOnLabel]}
                placeholder="Label (e.g. Round baleage)"
                placeholderTextColor={colors.textMuted}
                value={v.label}
                onChangeText={t => updateVariant(idx, 'label', t)}
                accessibilityLabel={`Rate option ${idx + 1} label`}
              />
              <TouchableOpacity onPress={() => removeVariant(idx)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel={`Remove rate option ${idx + 1}`}>
                <Icon name="close" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
            <View style={styles.segmentGrid}>
              {VARIANT_PRICING_TYPES.map(pt => (
                <TouchableOpacity
                  key={pt.id}
                  style={[styles.segmentBtn, v.pricing_type === pt.id && styles.segmentBtnActive]}
                  onPress={() => updateVariant(idx, 'pricing_type', pt.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: v.pricing_type === pt.id }}>
                  <Text style={[styles.segmentText, v.pricing_type === pt.id && styles.segmentTextActive]}>{pt.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.addOnTopRow}>
              <TextInput style={[styles.input, styles.addOnLabel]} placeholder="Rate" placeholderTextColor={colors.textMuted} value={v.rate} onChangeText={t => updateVariant(idx, 'rate', t)} keyboardType="numeric" accessibilityLabel={`Rate option ${idx + 1} rate`} />
              {v.pricing_type === 'per_unit' && (
                <TextInput style={[styles.input, styles.addOnLabel]} placeholder="Unit (e.g. bale)" placeholderTextColor={colors.textMuted} value={v.unit_label} onChangeText={t => updateVariant(idx, 'unit_label', t)} autoCapitalize="none" accessibilityLabel={`Rate option ${idx + 1} unit`} />
              )}
            </View>
            <View style={styles.addOnTopRow}>
              <TextInput style={[styles.input, styles.addOnLabel]} placeholder="Min quantity (optional)" placeholderTextColor={colors.textMuted} value={v.min_units} onChangeText={t => updateVariant(idx, 'min_units', t)} keyboardType="numeric" accessibilityLabel={`Rate option ${idx + 1} minimum quantity`} />
              <TextInput style={[styles.input, styles.addOnLabel]} placeholder="Min charge (optional)" placeholderTextColor={colors.textMuted} value={v.min_charge} onChangeText={t => updateVariant(idx, 'min_charge', t)} keyboardType="numeric" accessibilityLabel={`Rate option ${idx + 1} minimum charge`} />
            </View>
          </View>
        ))}
        <TouchableOpacity onPress={addVariant} style={styles.addAddOnBtn} accessibilityRole="button" accessibilityLabel="Add another rate option">
          <Text style={styles.addAddOnText}>+ Add another rate option</Text>
        </TouchableOpacity>

        <Text style={styles.fieldLabel}>Extra charges <Text style={styles.optional}>(optional)</Text></Text>
        <Text style={styles.fieldHelp}>Delivery, float, call-out, bond, chemical. Shown on your offering so requesters know what to expect — not added to any total.</Text>
        {pricingAddOns.map((addOn, idx) => (
          <View key={idx} style={styles.addOnCard}>
            <View style={styles.addOnTopRow}>
              <TextInput
                style={[styles.input, styles.addOnLabel]}
                placeholder="e.g. Delivery"
                placeholderTextColor={colors.textMuted}
                value={addOn.label}
                onChangeText={v => updateAddOn(idx, 'label', v)}
                accessibilityLabel={`Extra charge ${idx + 1} label`}
              />
              <TextInput
                style={[styles.input, styles.addOnAmount]}
                placeholder="$0"
                placeholderTextColor={colors.textMuted}
                value={addOn.amount}
                onChangeText={v => updateAddOn(idx, 'amount', v)}
                keyboardType="numeric"
                accessibilityLabel={`Extra charge ${idx + 1} amount`}
              />
              <TouchableOpacity
                onPress={() => removeAddOn(idx)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel={`Remove extra charge ${idx + 1}`}>
                <Icon name="close" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
            <View style={styles.segmentGrid}>
              {ADDON_BASES.map(b => (
                <TouchableOpacity
                  key={b.id}
                  style={[styles.segmentBtn, addOn.basis === b.id && styles.segmentBtnActive]}
                  onPress={() => updateAddOn(idx, 'basis', b.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: addOn.basis === b.id }}>
                  <Text style={[styles.segmentText, addOn.basis === b.id && styles.segmentTextActive]}>{b.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {addOn.basis === 'per_unit' && (
              <TextInput
                style={styles.input}
                placeholder="Unit (e.g. bale, load, m)"
                placeholderTextColor={colors.textMuted}
                value={addOn.unit_label}
                onChangeText={v => updateAddOn(idx, 'unit_label', v)}
                autoCapitalize="none"
                accessibilityLabel={`Extra charge ${idx + 1} unit`}
              />
            )}
            <TouchableOpacity
              style={styles.addOnOptionalRow}
              onPress={() => updateAddOn(idx, 'optional', !addOn.optional)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: addOn.optional }}>
              <Icon name={addOn.optional ? 'checkbox' : 'square-outline'} size={20} color={colors.primary} />
              <Text style={styles.addOnOptionalText}>Optional for the requester (they can decline it)</Text>
            </TouchableOpacity>
          </View>
        ))}
        <TouchableOpacity onPress={addAddOn} style={styles.addAddOnBtn} accessibilityRole="button" accessibilityLabel="Add an extra charge">
          <Text style={styles.addAddOnText}>+ Add extra charge</Text>
        </TouchableOpacity>

        <Text style={styles.fieldLabel}>Terms &amp; conditions <Text style={styles.optional}>(optional)</Text></Text>
        <TextInput
          style={[styles.input, styles.termsInput]}
          placeholder="Fuel policy? Pickup or delivered? Deposit? Lease term? Weather-dependent?"
          placeholderTextColor={colors.textMuted}
          value={pricingTerms}
          onChangeText={setPricingTerms}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
          accessibilityLabel="Pricing terms and conditions"
        />
          </>
        )}

          </>
        )}
      </>
    )
  }

  function renderStep4() {
    return (
      <>
        <Text style={styles.stepHeading}>Where is it available?</Text>

        <Text style={styles.fieldLabel}>{kind==='service'?'Base town':'Town or area'}</Text>
        <View style={attempted && townIssue ? {borderColor:colors.danger,borderWidth:2,borderRadius:8} : undefined}>
        <AddressAutocomplete
          inline
          placeholder="Search for a town…"
          value={locationName}
          onChangeText={text => { setLocationName(text); setLocationPin(null) }}
          onSelect={selected => { setLocationName(selected.address); setLocationPin(existingListingPin(selected)) }}
          onSelectingChange={setLocationSelecting}
        />
        </View>
        {attempted && !!townIssue && <Text accessibilityRole="alert" style={{color:colors.danger}}>{townIssue}</Text>}
        <Text style={styles.locationHelp}>Choose one town for the map and nearby searches. Leave out your street address.</Text>
        {kind==='service'&&<>
          <Text style={styles.fieldLabel}>Other towns served (optional)</Text>
          <TextInput style={styles.input} accessibilityLabel="Other towns served, optional" value={otherTowns}
            onChangeText={setOtherTowns} placeholder="e.g. Kaukapakapa, Wainui" placeholderTextColor={colors.textMuted}/>
          {attempted&&!!towns.error&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{towns.error}</Text>}
          <Text style={styles.locationHelp}>Separate up to 10 towns with commas. People can search these names. Your travel radius stays centred on your base town.</Text>
        </>}

        <Text style={styles.fieldLabel}>Radius (km) <Text style={styles.optional}>(optional)</Text></Text>
        <TextInput
          style={[styles.input, !!travelRangeError(travelRange) && {borderColor:colors.danger,borderWidth:2}]}
          placeholder="e.g. 50"
          placeholderTextColor={colors.textMuted}
          value={travelRange}
          onChangeText={setTravelRange}
          keyboardType="numeric"
          accessibilityLabel="Service radius in kilometres"
        />
        <Text style={styles.locationHelp}>How far from the town you'll travel. Optional; a whole number from 0 to 2,000 km.</Text>
        {!!travelRangeError(travelRange) && <Text accessibilityRole="alert" style={{ color: colors.danger }}>{travelRangeError(travelRange)}</Text>}

        <View style={styles.availabilityToggle}>
          <Text style={styles.availabilityToggleLabel}>Enable availability management</Text>
          <Switch accessibilityLabel="Enable availability management" value={availabilityEnabled}
            onValueChange={changeAvailabilityEnabled} disabled={submitting} />
        </View>
        <Text style={styles.locationHelp}>{AVAILABILITY_OPT_IN_HELP}</Text>
        {availabilityEnabled ? <>
          <ListingAvailabilityFields draft={listingAvailabilityDraft} setDraft={setListingAvailabilityDraft} disabled={submitting} />
          {attempted && !!availabilityIssue() && <Text accessibilityRole="alert" style={{color: colors.danger}}>{availabilityIssue()}</Text>}
        </> : <>
        <Text style={styles.fieldLabel}>Available from <Text style={styles.optional}>(optional)</Text></Text>
        <DateChips value={availableFrom} onSelect={setAvailableFrom} onOpen={openAvailabilityDatePicker} />
        <TouchableOpacity
          style={[styles.datePickerBtn, !!listingDateError(availableFrom,isEditing?toDateValue(editingService?.availability):null) && {borderColor:colors.danger,borderWidth:2}]}
          onPress={openAvailabilityDatePicker}
          accessibilityRole="button"
          accessibilityLabel="Select available from date">
          <Text style={availableFrom ? styles.datePickerValue : styles.datePickerPlaceholder}>
            {formatDisplayDate(availableFrom) || 'Available now'}
          </Text>
          <Icon name="calendar-outline" size={18} color={colors.textMuted} />
        </TouchableOpacity>
        {!!listingDateError(availableFrom,isEditing?toDateValue(editingService?.availability):null) && <Text accessibilityRole="alert" style={{ color: colors.danger }}>{listingDateError(availableFrom,isEditing?toDateValue(editingService?.availability):null)}</Text>}
        {availableFrom && (
          <TouchableOpacity accessibilityRole="button" onPress={() => setAvailableFrom(null)} style={styles.clearDateBtn}>
            <Text style={styles.clearDateText}>Clear date</Text>
          </TouchableOpacity>
        )}
        <NativeDateTimePicker
          visible={showDatePicker}
          {...availabilityPickerOptions()}
          onDone={() => setShowDatePicker(false)}
        />
        </>}

        <TouchableOpacity style={styles.moreDetailsToggle} onPress={() => setMoreDetailsOpen(open => !open)}
          accessibilityRole="button" accessibilityState={{ expanded: moreDetailsOpen }} accessibilityLabel="Working hours and season, optional">
          <Text style={styles.moreDetailsText}>Working hours and season <Text style={styles.optional}>(optional)</Text></Text>
          <Icon name={moreDetailsOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
        </TouchableOpacity>
        {moreDetailsOpen && <>
          <Text style={styles.fieldLabel}>Usual working hours</Text>
          <TextInput
            style={[styles.input, !!workingHoursError(workingHours) && {borderColor:colors.danger,borderWidth:2}]}
            placeholder="e.g. Mon–Fri 7am–5pm"
            placeholderTextColor={colors.textMuted}
            value={workingHours}
            onChangeText={setWorkingHours}
            maxLength={WORKING_HOURS_MAX}
            accessibilityLabel="Usual working hours, optional"
          />
          <Text style={styles.locationHelp}>{WORKING_HOURS_HELP}</Text>
          {!!workingHoursError(workingHours) && <Text accessibilityRole="alert" style={{ color: colors.danger }}>{workingHoursError(workingHours)}</Text>}
          <Text style={styles.fieldLabel}>Available until (season end)</Text>
          <TouchableOpacity
            style={[styles.datePickerBtn, !!seasonEndIssue() && {borderColor:colors.danger,borderWidth:2}]}
            onPress={() => openDateTimePicker({ value: toDateValue(availableUntil) || toDateValue(availableFrom) || new Date(), minimumDate: new Date(), onSelect: setAvailableUntil })}
            accessibilityRole="button"
            accessibilityLabel="Select the last day of your season">
            <Text style={availableUntil ? styles.datePickerValue : styles.datePickerPlaceholder}>
              {formatDisplayDate(availableUntil) || 'All year'}
            </Text>
            <Icon name="calendar-outline" size={18} color={colors.textMuted} />
          </TouchableOpacity>
          <Text style={styles.locationHelp}>{AVAILABLE_UNTIL_HELP}{availableFrom && !availabilityEnabled ? ' Your season starts on the "Available from" date above.' : ''}</Text>
          {!!seasonEndIssue() && <Text accessibilityRole="alert" style={{ color: colors.danger }}>{seasonEndIssue()}</Text>}
          {!!availableUntil && (
            <TouchableOpacity accessibilityRole="button" onPress={() => setAvailableUntil(null)} style={styles.clearDateBtn}>
              <Text style={styles.clearDateText}>Clear season end</Text>
            </TouchableOpacity>
          )}
        </>}
      </>
    )
  }

  function renderStep5() {
    const reviewAddOns = onWebsite ? [] : pricingAddOns.filter(a => a.label.trim() && String(a.amount).trim())
    const reviewVariants = onWebsite ? [] : pricingVariants.filter(isValidVariant)
    const missingItems = [
      !title.trim() && 'Add a title',
      !category && 'Choose category',
      !onWebsite && !pricingType && 'Choose pricing type',
      !onWebsite && pricingType !== 'quote_required' && !rate.trim() && 'Add rate',
      townIssue, towns.error,
      ...draftMissingFields,
    ].filter(Boolean)
    const uniqueMissingItems = [...new Set(missingItems)]
    const previewImage = photos.length > 0
      ? { uri: getPhotoUri(photos[0]) }
      : categoryImage(category)
    const previewCardStyle = cardStyle || 'bottom'

    return (
      <>
        <Text style={styles.stepHeading}>Review your offering</Text>
        {!!draftSource && (
          <View style={styles.sourceNote}>
            <Text style={styles.sourceNoteTitle}>Draft created from your {draftSource === 'website' ? 'website' : 'photo'}</Text>
            <Text style={styles.sourceNoteText}>This is how your card will appear. Use Back to change anything before publishing.</Text>
          </View>
        )}
        {uniqueMissingItems.length > 0 && (
          <View style={styles.missingCard}>
            <Text style={styles.missingTitle}>Needs your review</Text>
            {uniqueMissingItems.map(item => (
              <Text key={item} style={styles.missingItem}>- {item}</Text>
            ))}
            <View style={styles.reviewActions}>
              <TouchableOpacity accessibilityRole="button" style={styles.reviewActionBtn} onPress={() => setStep(1)}>
                <Text style={styles.reviewActionText}>Edit basics</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" style={styles.reviewActionBtn} onPress={() => setStep(2)}>
                <Text style={styles.reviewActionText}>Edit details</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" style={styles.reviewActionBtn} onPress={() => setStep(3)}>
                <Text style={styles.reviewActionText}>Edit pricing</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" style={styles.reviewActionBtn} onPress={() => setStep(4)}>
                <Text style={styles.reviewActionText}>Edit area</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
        {uniqueMissingItems.length === 0 && (
          <View style={styles.reviewActionsTop}>
            <TouchableOpacity accessibilityRole="button" style={styles.reviewActionBtn} onPress={() => setStep(1)}>
              <Text style={styles.reviewActionText}>Edit basics</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={styles.reviewActionBtn} onPress={() => setStep(2)}>
              <Text style={styles.reviewActionText}>Edit details</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={styles.reviewActionBtn} onPress={() => setStep(3)}>
              <Text style={styles.reviewActionText}>Edit pricing</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={styles.reviewActionBtn} onPress={() => setStep(4)}>
              <Text style={styles.reviewActionText}>Edit area</Text>
            </TouchableOpacity>
          </View>
        )}
        <View style={styles.finalCard}>
          <View style={styles.finalCardImageWrap}>
            {previewImage ? (
              <Image source={previewImage} style={styles.finalCardImage} resizeMode="cover" />
            ) : (
              <View style={styles.finalCardPlaceholder}>
                <Icon name="construct-outline" size={38} color={colors.primary} />
              </View>
            )}
            {!!cardHeadline && (
              <View style={[
                styles.finalCardMessage,
                previewCardStyle === 'bold' && styles.finalCardMessageBold,
                previewCardStyle === 'clean' && styles.finalCardMessageClean,
              ]}>
                <Text style={[
                  styles.finalCardHeadline,
                  previewCardStyle === 'clean' && styles.finalCardTextClean,
                ]}>{cardHeadline}</Text>
                {!!cardSupportingText && (
                  <Text
                    style={[
                      styles.finalCardSupporting,
                      previewCardStyle === 'clean' && styles.finalCardSupportingClean,
                    ]}
                    numberOfLines={3}>
                    {cardSupportingText}
                  </Text>
                )}
              </View>
            )}
          </View>
          <View style={styles.finalCardBody}>
            <Text style={styles.finalCardTitle}>{title || 'Your title'}</Text>
            <View style={styles.finalCardPriceBadge}>
              <Text style={styles.finalCardPriceText}>{formatRate()}</Text>
            </View>
            {reviewVariants.length > 0 && (
              <View style={styles.finalCardAddOns}>
                {reviewVariants.map((v, i) => (
                  <Text key={i} style={styles.finalCardAddOn}>{variantDisplay(v)}</Text>
                ))}
              </View>
            )}
            {!!minCharge.trim() && pricingType !== 'quote_required' && pricingType !== 'fixed' && (
              <Text style={styles.finalCardMinCharge}>Minimum charge {nzMoney(minCharge.trim())}</Text>
            )}
            {reviewAddOns.length > 0 && (
              <View style={styles.finalCardAddOns}>
                {reviewAddOns.map((a, i) => (
                  <Text key={i} style={styles.finalCardAddOn}>
                    {addOnDisplay(a)}{a.optional ? ' (optional)' : ''}
                  </Text>
                ))}
              </View>
            )}
            {!!pricingTerms.trim() && (
              <Text style={styles.finalCardTerms}>{pricingTerms.trim()}</Text>
            )}
            <Text style={styles.finalCardStatus}>{serviceActive ? 'Advertising live' : 'Advertising paused'}</Text>
            <Text style={styles.finalCardMeta}>{category}{locationName ? `  ·  ${locationName}` : ''}</Text>
            {!!towns.value&&<Text style={styles.finalCardMeta}>Other towns served · {towns.value}</Text>}
            {!!workingHours.trim()&&<Text style={styles.finalCardMeta}>Usual hours · {workingHours.trim()}</Text>}
            {!!description && <Text style={styles.finalCardDescription}>{description}</Text>}
            <Text style={styles.finalCardPublishNote}>{isEditing ? 'Ready to save' : 'Ready to publish'}</Text>
          </View>
        </View>
        {isEditing && (
          <View style={styles.managementCard}>
            <Text style={styles.managementTitle}>Advertising</Text>
            <Text style={styles.managementBody}>
              {serviceActive
                ? 'This service is visible to requesters. Pause advertising while you make adjustments.'
                : 'This service is hidden from requesters. Existing bookings and chats are not cancelled.'}
            </Text>
            <Button theme={WORK}
              variant={serviceActive ? 'secondary' : 'primary'}
              title={serviceActive ? 'Pause advertising' : 'Resume advertising'}
              onPress={() => setServiceActive(prev => !prev)}
              style={{ marginBottom: 10 }}
              accessibilityLabel={serviceActive ? 'Pause advertising' : 'Resume advertising'}
            />
            <Button theme={WORK}
              variant="destructive"
              title="Delete offering"
              onPress={handleDeleteService}
              accessibilityLabel="Delete offering"
            />
          </View>
        )}
        {draftConfidenceNotes.length > 0 && (
          <View style={styles.descCard}>
            <Text style={styles.reviewLabel}>Notes</Text>
            {draftConfidenceNotes.map(note => (
              <Text key={note} style={styles.descText}>- {note}</Text>
            ))}
          </View>
        )}
      </>
    )
  }

  const RENDERERS = [renderStep1, renderStep2, renderStep3, renderStep4, renderStep5]

  if(checkingDraft&&!isEditing)return <SafeAreaView style={styles.screen}><Text accessibilityLiveRegion="polite">Checking for a saved offering…</Text></SafeAreaView>
  if(loadFailed&&!isEditing)return <SafeAreaView style={styles.screen}>
    <Text accessibilityRole="alert">Could not open this offering. Check your connection and My offerings.</Text>
    <Button theme={WORK} title="Back" onPress={()=>navigation.goBack()}/>
  </SafeAreaView>
  if(pending&&!isEditing)return <SafeAreaView style={styles.screen}>
    <ScrollView contentContainerStyle={{padding:20,gap:16}}>
      <Text accessibilityRole="header" style={styles.stepHeading}>Resume your offering?</Text>
      <Text>{pending.title||pending.kind} · Step {pending.step} of 5</Text>
      <Text>{draftReminder}</Text>
      <Button theme={WORK} title="Resume draft" onPress={()=>restore(pending)}/>
      <Button theme={WORK} title="Discard draft" variant="secondary" onPress={()=>{discardDraft();setPending(null)}}/>
    </ScrollView>
  </SafeAreaView>
  if (creationMode === 'kind') return renderKindChoice()
  if (creationMode === 'choose') return renderStartChoice()
  if (creationMode === 'website') return renderWebsiteDraft()

  const stepActions = (
    <SafeAreaView edges={editingWithKeyboard ? [] : ['bottom']} style={styles.footer}>
        {submitting&&!!progress&&<Text accessibilityLiveRegion="polite">{progress}</Text>}
        {step === 1 ? (<>
          {!isEditing&&!description&&!photos.length&&!cardHeadline&&<Button theme={WORK} variant="secondary"
            title="Skip photos and description" onPress={()=>nextWithValidation(true)} disabled={submitting}/>}
          <Button theme={WORK}
            title="Next"
            onPress={nextWithValidation}
            disabled={locationSelecting||submitting||cloud.busy}
            accessibilityLabel="Next step"
          />
        </>) : (
          <View style={styles.footerRow}>
            {step===5 && editable ? <Button theme={WORK} variant="secondary" title="Save draft"
              accessibilityLabel="Save draft" onPress={finishLater} disabled={cloud.busy||submitting}
              style={{flex:1}}/> : <Button theme={WORK}
              variant="secondary"
              title="Back"
              onPress={() => animateStep(step - 1, 'backward')}
              accessibilityLabel="Previous step"
            />}
            {step < 5 ? (
              <Button theme={WORK}
                title={step === 4 ? 'Review' : 'Next'}
                onPress={nextWithValidation}
                disabled={locationSelecting||submitting||cloud.busy}
                style={{ flex: 1 }}
                accessibilityLabel={step === 4 ? 'Review your offering' : 'Next step'}
              />
            ) : (
              <Button theme={WORK}
                title={submitting ? (isEditing ? 'Saving…' : 'Publishing…') : isEditing ? 'Save changes' : interrupted ? 'Retry publishing' : 'Publish'}
                onPress={handlePublish}
                loading={submitting}
                disabled={locationSelecting||submitting||cloud.busy}
                style={{ flex: 1 }}
                accessibilityLabel={isEditing?'Save changes':interrupted?'Retry publishing':'Publish'}
              />
            )}
          </View>
        )}
    </SafeAreaView>
  )

  return (
    <View style={styles.screen}>
      <WizardHeader
        mode="work"
        flow={flowName}
        title={isEditing ? 'Edit offering' : (KIND_COPY[kind]?.header || 'Advertise what you offer')}
        step={step}
        steps={STEP_LABELS}
        onCancel={cancelCreation}
        onStepPress={i => { setAttempted(false); animateStep(i + 1, 'backward') }}
        busy={submitting||cloud.busy}
        onBack={step===5&&editable&&!submitting&&!cloud.busy?()=>animateStep(4,'backward'):undefined}
        draftStatus={!submitting&&editable?cloud.warning:null}
        onRetryDraft={()=>cloud.write('save')}
        onSaveExit={finishLater}
        cancelLabel={isEditing ? 'Cancel editing service' : 'Cancel creating service'}
      />
      {storageError&&<Text accessibilityRole="alert">Could not access older device drafts.</Text>}
      {resumed&&<Text style={styles.locationHelp}>{listingCheck}</Text>}

      <KeyboardAvoidingView
        pointerEvents={submitting?'none':'auto'}
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}>
        <Animated.View style={[{ flex: 1 }, { transform: [{ translateX: stepTranslateX }] }]}>
          {step === 2 && showCard && !editingWithKeyboard && renderFloatingCardPreview()}
          <ScrollView
            ref={formScrollRef}
            style={styles.scroll}
            contentContainerStyle={[
              styles.scrollContent,
              step === 2 && showCard && !editingWithKeyboard && styles.scrollContentWithFloatingPreview,
              { paddingBottom: insets.bottom + (editingWithKeyboard ? 24 : 150) },
            ]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="none"
            // KeyboardAvoidingView handles iOS sizing; adding automatic keyboard
            // insets here as well would compensate for the keyboard twice.
            automaticallyAdjustKeyboardInsets={false}>
            {RENDERERS[step - 1]()}
            {editingWithKeyboard && stepActions}
          </ScrollView>
        </Animated.View>

        {!editingWithKeyboard && stepActions}
      </KeyboardAvoidingView>
      {Platform.OS === 'ios' && <InputAccessoryView nativeID="listing-description-done">
        <View style={styles.keyboardToolbar}>
          <TouchableOpacity onPress={Keyboard.dismiss} style={styles.keyboardDone}
            accessibilityRole="button" accessibilityLabel="Done editing description">
            <Text style={styles.keyboardDoneText}>Done</Text>
          </TouchableOpacity>
        </View>
      </InputAccessoryView>}
    </View>
  )
}

const styles = StyleSheet.create({
  availabilityToggle: {flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16},
  availabilityToggleLabel: {flex: 1, fontSize: 16, fontWeight: '700', color: colors.textPrimary},
  locationHelp: { fontSize: 12, lineHeight: 18, color: colors.textSecondary, marginTop: 8, marginBottom: 12 },
  keyboardToolbar: { backgroundColor: colors.background, borderTopWidth: 1, borderTopColor: colors.border, alignItems: 'flex-end' },
  keyboardDone: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 20 },
  keyboardDoneText: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  screen: { flex: 1, backgroundColor: colors.background },
  // The start screens' one-line intro, under the WizardHeader.
  startIntro: { fontSize: 15, lineHeight: 22, color: colors.textSecondary },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 28 },
  scrollContentWithFloatingPreview: { paddingTop: 164 },
  floatingPreviewLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    elevation: 8,
    paddingHorizontal: 20,
    paddingBottom: 9,
    backgroundColor: colors.background,
  },
  floatingPreviewLabel: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  floatingPreviewCard: {
    height: 132,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: colors.primaryLight,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 8,
    elevation: 5,
  },
  floatingPreviewImage: { ...StyleSheet.absoluteFillObject },
  floatingPreviewHeadline: { color: colors.white, fontSize: 18, lineHeight: 21, fontWeight: '800' },
  floatingPreviewSupporting: { color: colors.white, fontSize: 11, lineHeight: 15, marginTop: 4 },
  floatingPreviewPlaceholder: { opacity: 0.72 },
  stepHeading: { fontSize: 24, lineHeight: 30, fontWeight: '700', color: colors.textPrimary, marginBottom: 16, letterSpacing: 0 },
  fieldLabel: { fontSize: 14, fontWeight: '700', color: colors.textPrimary, marginBottom: 8, marginTop: 14 },
  fieldHelp: { fontSize: 13, lineHeight: 19, color: colors.textSecondary, marginTop: -2, marginBottom: 10 },
  optional: { fontSize: 13, fontWeight: '400', color: colors.textMuted },
  input: {
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: 15,
    fontSize: 16,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.textPrimary,
  },
  titleInput: { minHeight: 76, textAlignVertical: 'top' },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  descriptionInput: { minHeight: 180, textAlignVertical: 'top' },
  cardHeadlineInput: { minHeight: 76, textAlignVertical: 'top' },
  supportingInput: { minHeight: 112, textAlignVertical: 'top' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    minHeight: 44,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: WORK.primary, borderColor: WORK.primary },
  chipText: { color: colors.textSecondary, fontSize: 13, fontWeight: '700' },
  chipTextActive: { color: WORK.onPrimary },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  photoActionWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, flex: 1, minWidth: 180 },
  photoThumb: { width: 82, height: 82, borderRadius: 12, position: 'relative' },
  photoImg: { width: 82, height: 82, borderRadius: 12, backgroundColor: colors.border },
  photoRemove: {
    position: 'absolute',
    top: -7,
    right: -7,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoRemoveText: { color: colors.white, fontSize: 14, fontWeight: '700', lineHeight: 16 },
  photoAdd: {
    width: 116,
    height: 82,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  photoAddText: { fontSize: 13, color: colors.primary, fontWeight: '700', textAlign: 'center' },
  segmentGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  segmentBtn: {
    flexGrow: 1,
    minWidth: '47%',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: { backgroundColor: WORK.primary, borderColor: WORK.primary },
  segmentText: { color: colors.textSecondary, fontSize: 13, fontWeight: '700' },
  segmentTextActive: { color: WORK.onPrimary },
  inlineRow: { flexDirection: 'row', gap: 10 },
  reviewCard: { backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  reviewRow: { flexDirection: 'row', paddingVertical: 14, paddingHorizontal: 16, alignItems: 'flex-start' },
  reviewRowBorder: { borderBottomWidth: 1, borderBottomColor: '#f2f2f2' },
  reviewLabel: { fontSize: 13, color: colors.textMuted, fontWeight: '700', width: 88, flexShrink: 0 },
  reviewValue: { fontSize: 14, color: colors.textPrimary, flex: 1, fontWeight: '600', textAlign: 'right' },
  finalCard: {
    backgroundColor: colors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  finalCardImageWrap: { height: 224, backgroundColor: colors.primaryLight, position: 'relative' },
  finalCardImage: { width: '100%', height: '100%' },
  finalCardPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryLight },
  finalCardMessage: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(8, 80, 65, 0.92)',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  finalCardMessageBold: {
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 0,
    backgroundColor: 'rgba(8, 80, 65, 0.66)',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  finalCardMessageClean: { backgroundColor: 'rgba(255, 255, 255, 0.92)' },
  finalCardHeadline: { color: colors.white, fontSize: 20, lineHeight: 24, fontWeight: '800' },
  finalCardSupporting: { color: 'rgba(255, 255, 255, 0.9)', fontSize: 13, lineHeight: 18, marginTop: 5 },
  finalCardTextClean: { color: colors.primaryDark },
  finalCardSupportingClean: { color: colors.textSecondary },
  finalCardBody: { padding: 16 },
  finalCardTitle: { color: colors.textPrimary, fontSize: 19, lineHeight: 24, fontWeight: '800' },
  finalCardPriceBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primaryLight,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginTop: 10,
  },
  finalCardPriceText: { color: colors.primary, fontSize: 13, fontWeight: '800' },
  finalCardStatus: { color: colors.primary, fontSize: 13, fontWeight: '800', marginTop: 10 },
  finalCardMeta: { color: colors.textMuted, fontSize: 13, lineHeight: 19, marginTop: 5 },
  finalCardDescription: { color: colors.textSecondary, fontSize: 14, lineHeight: 21, marginTop: 12 },
  finalCardPublishNote: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  addOnCard:        { borderWidth: 1, borderColor: '#e8e8e8', borderRadius: 10, padding: 12, marginBottom: 10 },
  addOnTopRow:      { flexDirection: 'row', alignItems: 'center', gap: 8 },
  addOnLabel:       { flex: 1, marginBottom: 8 },
  addOnAmount:      { width: 90, marginBottom: 8 },
  addOnOptionalRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  addOnOptionalText:{ flex: 1, fontSize: 13, color: colors.textSecondary },
  addAddOnBtn:      { paddingVertical: 6, marginBottom: 12 },
  addAddOnText:     { color: colors.primary, fontSize: 14, fontWeight: '600' },
  advancedToggle:        { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, marginTop: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  advancedToggleText:    { fontSize: 15, fontWeight: '600', color: colors.primary },
  advancedToggleChevron: { fontSize: 14, color: colors.primary },
  termsInput:       { minHeight: 90 },
  finalCardMinCharge: { fontSize: 13, color: colors.textSecondary, marginTop: 4 },
  finalCardAddOns:    { marginTop: 6 },
  finalCardAddOn:     { fontSize: 13, color: colors.textSecondary },
  finalCardTerms:     { fontSize: 13, color: colors.textMuted, marginTop: 6, fontStyle: 'italic' },
  managementCard: {
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    marginTop: 12,
    gap: 10,
  },
  managementTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  managementBody: { fontSize: 13, lineHeight: 20, color: colors.textSecondary },
  descCard: { backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 16, marginTop: 12 },
  descText: { fontSize: 14, color: colors.textSecondary, lineHeight: 22, marginTop: 8 },
  footer: { backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.border, padding: 16 },
  footerRow: { flexDirection: 'row', gap: 12 },
  datePickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.border,
    minHeight: 52,
  },
  datePickerValue:       { fontSize: 16, color: colors.textPrimary, flex: 1 },
  datePickerPlaceholder: { fontSize: 16, color: colors.textMuted, flex: 1 },
  datePickerIcon:        { fontSize: 18, marginLeft: 8 },
  clearDateBtn:          { minHeight:44, justifyContent:'center', marginTop: 6, paddingVertical: 4 },
  moreDetailsToggle:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 20, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border },
  moreDetailsText:       { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  clearDateText:         { fontSize: 13, color: colors.textMuted, textDecorationLine: 'underline' },
  startContent: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 28, gap: 12 },
  startOption: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    minHeight: 92,
    gap: 12,
  },
  startIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  startIcon: { color: colors.primary, fontSize: 24, fontWeight: '700', lineHeight: 28 },
  startCopy: { flex: 1 },
  startTitle: { fontSize: 17, fontWeight: '700', color: colors.textPrimary, marginBottom: 4 },
  startBody: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  startArrow: { fontSize: 22, color: colors.textMuted, fontWeight: '700' },
  sourcePhotoOption: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.white,
  },
  sourcePhotoOptionTitle: { fontSize: 14, fontWeight: '700', color: colors.textPrimary, marginBottom: 3 },
  sourcePhotoOptionBody: { fontSize: 12, lineHeight: 18, color: colors.textSecondary },
  websiteImageCard: {
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 12,
  },
  websiteImageTitle: { fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  websiteImagePreview: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 10,
    backgroundColor: colors.background,
  },
  websiteImageOption: { marginBottom: 0 },
  websitePhotoRow: { gap: 10, paddingVertical: 10 },
  websitePhoto: { width: 96, height: 72, borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: colors.border, backgroundColor: colors.background },
  websitePhotoKept: { borderColor: colors.primary },
  websitePhotoImage: { width: '100%', height: '100%' },
  websitePhotoLeftOut: { opacity: 0.45 },
  websitePhotoTick: { position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  websitePhotoTickOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  websiteChoiceIntro: { fontSize: 13, lineHeight: 19, color: colors.textSecondary },
  websiteOptionRow: { gap: 12, paddingVertical: 2 },
  creativeOption: {
    width: 252,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.white,
  },
  creativeOptionSelected: { borderColor: colors.primary },
  creativeImageWrap: { width: '100%', height: 168, position: 'relative', backgroundColor: colors.primaryLight },
  creativeImage: { ...StyleSheet.absoluteFillObject },
  creativeFallback: { backgroundColor: colors.primaryDark },
  creativeOverlay: { position: 'absolute', left: 0, right: 0, padding: 14 },
  creativeOverlayBold: { top: 0, bottom: 0, justifyContent: 'center', backgroundColor: 'rgba(15,45,33,0.62)' },
  creativeOverlayBottom: { bottom: 0, backgroundColor: 'rgba(15,45,33,0.78)' },
  creativeOverlayClean: { left: 10, right: 10, bottom: 10, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.90)' },
  creativeHeadline: { color: colors.white, fontSize: 18, lineHeight: 22, fontWeight: '800' },
  creativeSupporting: { color: colors.white, fontSize: 11, lineHeight: 15, marginTop: 6 },
  creativeTextClean: { color: colors.primaryDark },
  creativeOptionFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 10 },
  creativeOptionLabel: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  draftProgress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.primaryLight,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  draftProgressTitle: { fontSize: 14, fontWeight: '700', color: colors.primaryDark, marginBottom: 2 },
  draftProgressBody: { fontSize: 13, lineHeight: 18, color: colors.textSecondary },
  warningBox: {
    backgroundColor: colors.warningLight,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#f2d2a2',
    padding: 14,
    marginBottom: 12,
  },
  warningTitle: { fontSize: 14, fontWeight: '700', color: colors.warning, marginBottom: 6 },
  warningText: { fontSize: 13, lineHeight: 19, color: colors.textSecondary, marginBottom: 4 },
  sourceNote: {
    backgroundColor: colors.infoLight,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  sourceNoteTitle: { fontSize: 14, fontWeight: '700', color: colors.info, marginBottom: 4 },
  businessPrompt: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, marginBottom: 14 },
  businessPromptText: { fontSize: 13, lineHeight: 19, color: colors.textSecondary },
  businessPromptLink: { color: colors.primary, fontWeight: '700' },
  sourceNoteText: { fontSize: 13, lineHeight: 19, color: colors.textSecondary },
  missingCard: {
    backgroundColor: colors.warningLight,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  missingTitle: { fontSize: 14, fontWeight: '700', color: colors.warning, marginBottom: 8 },
  missingItem: { fontSize: 13, lineHeight: 20, color: colors.textSecondary },
  helpBox: {
    backgroundColor: colors.primaryLight,
    borderRadius: 12,
    padding: 14,
    marginTop: 14,
  },
  helpBoxTitle: { fontSize: 14, fontWeight: '700', color: colors.primaryDark, marginBottom: 5 },
  helpBoxText: { fontSize: 13, lineHeight: 19, color: colors.textSecondary },
  reviewActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  reviewActionsTop: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  reviewActionBtn: {
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 9,
    minHeight: 44,
    justifyContent: 'center',
  },
  reviewActionText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
})
