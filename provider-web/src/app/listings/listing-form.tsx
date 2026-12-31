'use client'
import {offeringDraftKey,readOffering,draftReminder} from '@shared/offeringDraft'
import {listingCheck,listingConflict,listingSaved,listingStep,loadListing,recoverListing,useListingDraft} from '@shared/listingDraft'
import {resizePhoto} from '@/lib/resize-photo'
import {DateInput} from '@/components/date-input'
import {formatDate as nzDate,formatMoney as nzMoney} from '@shared/formatting'
import {POSTING_TITLE_MAX,POSTING_DESCRIPTION_MAX,postingTextError} from '@shared/postingText'
import {publicAreaError} from '@shared/publicArea'
import {FieldFeedback,invalidField} from '@/components/field-feedback'
import {listingAmountError} from '@shared/postingMoney'
import {runSubmission} from '@shared/submission'
import {travelRangeError,travelRangeValue} from '@shared/travelRange'
import {listingMoneyError} from '@shared/postingMoney'
import {listingDateError,nzToday} from '@shared/postingDates'
import {cleanPaymentMethods, normaliseListingWebsite, paymentMethodsLabel, PAYMENT_METHOD_OPTIONS, websiteDomain, websitePriceLabel, WEBSITE_LISTING_PRICING, WEBSITE_STILL_MESSAGE} from '@shared/listingWebsite'
import {availabilityDraft, availableUntilError, AVAILABLE_UNTIL_HELP, workingHoursError, WORKING_HOURS_HELP, WORKING_HOURS_MAX, AVAILABILITY_OPT_IN_HELP, DISABLE_PAUSED_AVAILABILITY_MESSAGE, listingAvailabilityEditPatch, listingAvailabilityEnabled, listingBookingsPaused, type ListingAvailability} from '@shared/listingAvailability'
import {createPublicAreaCache,lookupPublicArea} from '@shared/publicJobArea'
import {removeThumbnails,uploadPhoto} from '@/lib/photo-thumbs'
import {removedThumbPaths,storagePathFromPublicUrl} from '@shared/photos'
import {usePublishingLocationWarning} from '@/components/publishing-location-warning'
import {buildWebsiteCardOptions,functionErrorMessage,websiteDraftCategory,websiteDraftFields,websiteDraftImages,WEBSITE_ADDRESS_ERROR,WEBSITE_DRAFT_FUNCTION,WEBSITE_READ_ERROR,type WebsiteCardOption,type WebsiteDraft} from '@shared/websiteDraft'

import { useState, useEffect, useRef, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import { LoaderCircle, ImagePlus, X, Globe, Pencil, ChevronRight } from 'lucide-react'
import {
  LISTING_KINDS, KIND_PRICING, KIND_PRICING_DEFAULTS,
  PAYMENT_OPTIONS, MATERIALS_OPTIONS,
  ADDON_BASES, addOnDisplay, VARIANT_PRICING_TYPES, variantDisplay, isValidVariant,
  pricingTypeLabel, normalizePricingType, formatRate, KIND_COPY,
  type ListingKind,
  STANDARD_RATE_LABEL,
  servicePricingUnits, pricingUnitId, applyPricingUnit, withMaterials,
} from '@shared/listingPricing'
import {TownSuggestions} from '@/components/town-suggestions'
import { LISTING_CATEGORIES } from '@shared/categories'
import { suggestServiceCategory } from '@shared/categorySuggestion'
import { createClient } from '@/lib/supabase/client'
import { CardImage } from './listing-card'
import {ListingAvailabilityFields} from './manage-availability'

// B1 owns the non-pricing fields; B2a adds the DEFAULT pricing view (driven entirely
// by KIND_PRICING[kind] from @shared — no rules derived here). The advanced levers
// (add-ons, rate variants, terms, min charge) are B2b — the placeholder <section> below
// marks where they slot in. EDIT remains a PARTIAL update: it writes only the fields
// B1/B2a own and never touches B2b's advanced fields, closed_at or close_reason.

const KIND_LABEL: Record<string, string> = {
  service: 'Service', grazing: 'Grazing', hire: 'Hire', lease: 'Lease', for_sale: 'For sale',
}

// Stored (jsonb) shapes for the advanced levers — all fields optional on read.
type StoredAddOn = { label?: string; amount?: number | string; basis?: string; unit_label?: string; optional?: boolean }
type StoredVariant = { label?: string; pricing_type?: string; rate?: number | string; unit_label?: string; min_units?: number | string; min_charge?: number | string }

// A listing with no map pin is left out of nearby searches, so the form finds
// one from the location text when it saves.
const findPin = createPublicAreaCache(area => lookupPublicArea(process.env.NEXT_PUBLIC_SUPABASE_URL + '/functions/v1/maps-proxy', area))

export type EditListing = ListingAvailability & {
  id: string
  latitude?: number | string | null
  longitude?: number | string | null
  kind: string | null
  title: string | null
  category: string | null
  description: string | null
  location_name: string | null
  travel_range_km: number | null
  working_hours?: string | null
  available_until?: string | null
  pricing_type: string | null
  rate: number | null
  unit_label: string | null
  minimum_units: number | null
  max_units: number | null
  payment_timing: string | null
  payment_methods?: string[] | null
  website_url?: string | null
  materials: string | null
  pricing_add_ons: StoredAddOn[] | null
  pricing_variants: StoredVariant[] | null
  pricing_terms: string | null
  min_charge: number | null
  card_headline: string | null
  card_supporting_text: string | null
  card_style: string | null
  availability: string[] | null
  photos: string[] | null
}

const STEPS = ['Details', 'Pricing', 'Photos', 'Location & availability', 'Review']
const BUSINESS_PROMPT_DISMISSED = 'rc-listing-business-name-dismissed'
// Step 1 kept while the provider adds a business name on their profile.
const LEGACY_DRAFT = 'rc-listing-business-name-draft'
const BUSINESS_NAME_HREF = '/account/profile?return=new-listing#business_name'
const noStoreEvents = () => () => {}
function readBusinessPromptDismissed() {
  try { return !!localStorage.getItem(BUSINESS_PROMPT_DISMISSED) } catch { return false }
}
const MAX_PHOTOS = 4

// Extension for a picked File, mirroring RN's mime→ext map (uploadPhotos).
// A listing photo: an uploaded URL, a picked file with its preview URL, or the
// image found on the provider's website (copied into storage when saved).
type PhotoItem = string | { file: File; url: string } | { website: string }
async function encodeListingPhoto(item:PhotoItem){
 if(typeof item==='string')throw Error('Unexpected published photo')
 if('website' in item)return item.website
 const jpeg=await resizePhoto(item.file,1024,0.8,{reencode:true})
 if(jpeg===item.file||jpeg.type!=='image/jpeg'||jpeg.size>1048576)throw Error('Choose a smaller photo')
 return new Promise<string>((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>resolve(String(reader.result).split(',')[1])
  reader.onerror=()=>reject(reader.error)
  reader.readAsDataURL(jpeg)
 })
}
function restoredPhoto(value:string,index:number):PhotoItem{
 if(/^https?:/.test(value))return {website:value}
 const file=new File([Uint8Array.from(atob(value),c=>c.charCodeAt(0))],'photo-'+index+'.jpg',{type:'image/jpeg'})
 return {file,url:URL.createObjectURL(file)}
}
const photoSrc = (p: PhotoItem) => (typeof p === 'string' ? p : 'website' in p ? p.website : p.url)
function revokePreviews(items: PhotoItem[]) {
  for (const p of items) if (typeof p !== 'string' && 'file' in p) URL.revokeObjectURL(p.url)
}

// Listing-card appearance options — labels match the RN create flow. Bottom first:
// it's the default (RN renders null/'bottom' identically), so there's no "None".
const CARD_STYLE_OPTIONS: { id: 'bottom' | 'bold' | 'clean'; label: string }[] = [
  { id: 'bottom', label: 'Bottom band' },
  { id: 'bold', label: 'Bold overlay' },
  { id: 'clean', label: 'Clean panel' },
]

// Editable row state for the repeaters (all-string inputs; compatible with the
// @shared AddOnDraft / VariantDraft shapes consumed by addOnDisplay/isValidVariant).
type AddOnRow = { label: string; amount: string; basis: string; unit_label: string; optional: boolean }
type VariantRow = { label: string; pricing_type: string; rate: string; unit_label: string; min_units: string; min_charge: string }

export function ListingForm({
  mode,
  userId,
  listing,
  askBusinessName = false,
  resumeDraft = false,
  recoveryId,
}: {
  mode: 'new' | 'edit'
  userId: string
  listing?: EditListing
  askBusinessName?: boolean
  resumeDraft?: boolean
  recoveryId?: string
}) {
  const router = useRouter()
  const locationWarning=usePublishingLocationWarning(userId)
  const savingLocationRef=useRef(false)
  const [step, setStep] = useState(0)
  const [furthest,setFurthest]=useState(0),[attempted,setAttempted]=useState(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
    headingRef.current?.scrollIntoView({ block: 'start' })
  }, [step])
  function goToStep(next: number) { setError(''); setAttempted(false); setFurthest(value=>Math.max(value,next)); setStep(next) }
  function stepIssues(index:number):Record<string,string>{
    const issues:Record<string,string>={}
    if(index===0){
      if(!kind)issues.kind='Choose what you are offering.'
      if(!title.trim())issues.title='Enter a title.'
      if(kind&&!category)issues.category='Choose a category.'
      else if(postingTextError(title,'title'))issues.title=postingTextError(title,'title')
      if(postingTextError(description,'description'))issues.desc=postingTextError(description,'description')
    }
    if(index===1&&onWebsite){const site=normaliseListingWebsite(listingWebsite);if(!site.url)issues.website=site.error||'Enter your website address, such as smithwater.co.nz.'}
    else if(index===1){
      if(!pricingType)issues.pricing='Choose a pricing type.'
      if(pricingType!=='quote_required'){const message=listingAmountError(rate,'Rate',true);if(message)issues.rate=message}
      const minimum=listingAmountError(minCharge,'Minimum charge',true,true);if(minimum)issues.mincharge=minimum
      if(kind&&KIND_PRICING[kind].showPayment&&websiteHandoff){const site=normaliseListingWebsite(listingWebsite);if(!site.url)issues.website=site.error||'Enter your website address, such as smithwater.co.nz.'}
      pricingAddOns.forEach((row,i)=>{if(row.label.trim()||row.amount.trim()){const message=listingAmountError(row.amount,`Extra charge ${i+1}`,true);if(message)issues['extra-'+i]=message}})
      pricingVariants.forEach((row,i)=>{if(row.label.trim()||row.rate.trim()||row.min_charge.trim()){
        const rateIssue=listingAmountError(row.rate,`Alternate rate ${i+1}`),minIssue=listingAmountError(row.min_charge,`Alternate minimum charge ${i+1}`,true,true)
        if(rateIssue)issues['variant-'+i]=rateIssue
        if(minIssue)issues['variant-min-'+i]=minIssue
      }})
    }
    if(index===3){
      const areaError=publicAreaError(locationName)
      if(areaError)issues.location=areaError
      const travel=travelRangeError(travelRange);if(travel)issues.travel=travel
      const hours=workingHoursError(workingHours);if(hours)issues.hours=hours
      if(!(mode==='edit'&&availableUntil===(listing?.available_until??''))){
        const seasonStart=!availabilityEnabled?(availMode==='from'?availableFrom:''):(listingAvailabilityDraft.type==='earliest_date'?listingAvailabilityDraft.date:'')
        const until=availableUntilError(availableUntil,seasonStart||null);if(until)issues.until=until
      }
      if (availabilityEnabled) {
        try { listingAvailabilityEditPatch(true, listingAvailabilityDraft, listing) }
        catch (error) { issues.availabilityManagement = error instanceof Error ? error.message : 'Check availability settings.' }
      } else if(availMode==='from'){const date=!availableFrom?'Choose an available-from date.':listingDateError(availableFrom,mode==='edit'?initialAvailFrom:null);if(date)issues.available=date}
    }
    return issues
  }
  function nextStep(skipPhotos=false) {
    setAttempted(true)
    const message=Object.values(stepIssues(step))[0]
    if(message){setError(message);return}
    goToStep(skipPhotos&&step===1?3:step+1)
  }
  const [supabase] = useState(() => createClient())

  // On NEW the kind is chosen in-form (empty until picked); on EDIT it is fixed.
  const [kind, setKind] = useState<ListingKind | ''>(
    mode === 'edit' ? ((listing?.kind as ListingKind) ?? '') : '',
  )
  const [title, setTitle] = useState(listing?.title ?? '')
  // Category: chosen by the provider (it used to be fixed at General Rural Help
  // for every web service listing). Suggested from the title until they pick one.
  const [chosenCategory, setChosenCategory] = useState(listing?.category ?? '')
  const kindCategories = kind ? LISTING_CATEGORIES[kind] : []
  const suggested = kind === 'service' ? suggestServiceCategory(title) : null
  const category = kindCategories.includes(chosenCategory) ? chosenCategory
    : (suggested || (kind && kind !== 'service' ? kindCategories[0] : ''))
  const [description, setDescription] = useState(listing?.description ?? '')
  const [locationName, setLocationName] = useState(listing?.location_name ?? '')
  const [travelRange, setTravelRange] = useState(
    listing?.travel_range_km != null ? String(listing.travel_range_km) : '',
  )

  // Pricing (default view) — populated from the row on EDIT, mirroring RN.
  const [pricingType, setPricingType] = useState(
    mode === 'edit' ? normalizePricingType(listing?.pricing_type) : '',
  )
  const [rate, setRate] = useState(listing?.rate != null ? String(listing.rate) : '')
  const [unitLabel, setUnitLabel] = useState(listing?.unit_label ?? '')
  const [minimumUnits, setMinimumUnits] = useState(
    listing?.minimum_units != null && Number(listing.minimum_units) !== 1
      ? String(listing.minimum_units)
      : '',
  )
  const [maxUnits, setMaxUnits] = useState(listing?.max_units != null ? String(listing.max_units) : '')
  const [paymentTiming, setPaymentTiming] = useState(listing?.payment_timing ?? 'on_completion')
  // How the provider takes payment, and an optional handoff to their own website
  // to book and pay (shared/listingWebsite.ts). Messaging stays available.
  const [paymentMethods, setPaymentMethods] = useState<string[]>(() => cleanPaymentMethods(listing?.payment_methods))
  const [websiteHandoff, setWebsiteHandoff] = useState(!!listing?.website_url)
  const [listingWebsite, setListingWebsite] = useState(listing?.website_url ?? '')
  // Sending customers to the provider's website replaces pricing altogether:
  // no pricing type, rate, payment timing, methods or extra options.
  const onWebsite = !!kind && KIND_PRICING[kind].showPayment && websiteHandoff
  const [materials, setMaterials] = useState(listing?.materials ?? 'included')

  // Advanced levers (B2b) — populated from the row on EDIT, mirroring RN.
  const [minCharge, setMinCharge] = useState(listing?.min_charge != null ? String(listing.min_charge) : '')
  const [pricingTerms, setPricingTerms] = useState(listing?.pricing_terms ?? '')
  const [pricingAddOns, setPricingAddOns] = useState<AddOnRow[]>(
    (listing?.pricing_add_ons ?? []).map(a => ({
      label: a.label ?? '',
      amount: a.amount != null ? String(a.amount) : '',
      basis: a.basis ?? 'flat',
      unit_label: a.unit_label ?? '',
      optional: !!a.optional,
    })),
  )
  const [pricingVariants, setPricingVariants] = useState<VariantRow[]>(
    (listing?.pricing_variants ?? []).map(v => ({
      label: v.label ?? '',
      pricing_type: v.pricing_type ?? 'fixed',
      rate: v.rate != null ? String(v.rate) : '',
      unit_label: v.unit_label ?? '',
      min_units: v.min_units != null ? String(v.min_units) : '',
      min_charge: v.min_charge != null ? String(v.min_charge) : '',
    })),
  )
  // Auto-expand on edit when any advanced lever is already set, so existing values show.
  const [advancedOpen, setAdvancedOpen] = useState(
    mode === 'edit' && (
      (listing?.pricing_variants?.length ?? 0) > 0 ||
      (listing?.pricing_add_ons?.length ?? 0) > 0 ||
      !!listing?.pricing_terms ||
      listing?.min_charge != null
    ),
  )

  // Card creative (B3) — optional listing-card polish.
  const [cardHeadline, setCardHeadline] = useState(listing?.card_headline ?? '')
  const [cardSupportingText, setCardSupportingText] = useState(listing?.card_supporting_text ?? '')
  // Default 'bottom' (not null): RN renders null and 'bottom' identically, so legacy
  // null rows show as bottom and new/edited rows store 'bottom' — display-identical.
  const [cardStyle, setCardStyle] = useState<string>(listing?.card_style ?? 'bottom')

  // Availability (B3) — null = available now; else a single YYYY-MM-DD array.
  const initialAvailFrom = Array.isArray(listing?.availability) && listing!.availability![0]
    ? String(listing!.availability![0]).split('T')[0]
    : ''
  const [availMode, setAvailMode] = useState<'now' | 'from'>(initialAvailFrom ? 'from' : 'now')
  const [availableFrom, setAvailableFrom] = useState(initialAvailFrom)
  const [workingHours, setWorkingHours] = useState(listing?.working_hours ?? '')
  const [availableUntil, setAvailableUntil] = useState(listing?.available_until ?? '')
  const [availabilityEnabled, setAvailabilityEnabled] = useState(() => !!listing && listingAvailabilityEnabled(listing))
  const [listingAvailabilityDraft, setListingAvailabilityDraft] = useState(() => availabilityDraft(listing ?? {}))

  function changeAvailabilityEnabled(enabled: boolean) {
    if (!enabled && listing && listingBookingsPaused(listing) &&
      !window.confirm(DISABLE_PAUSED_AVAILABILITY_MESSAGE)) return
    setAvailabilityEnabled(enabled)
    setError('')
  }

  // Photos (C1) — existing URL strings (edit) and newly picked files. A picked
  // file carries its own blob: preview URL, made once when it is picked and
  // revoked only when that photo leaves the list (removed, replaced, unmount) —
  // never by a re-render, so a thumbnail on screen can't break.
  const [photos, setPhotos] = useState<PhotoItem[]>(
    Array.isArray(listing?.photos) ? [...listing!.photos!] : [],
  )

  const [busy, setBusy] = useState(false)
  const [saveStatus,setSaveStatus]=useState('')
  const [error, setError] = useState('')
  // Once a NEW listing's row exists (created below), hold its id so a re-save (e.g. after
  // a partial photo-upload failure keeps us on the form) UPDATEs it rather than inserting
  // a duplicate. On edit it starts as the existing id.
  const [savedId, setSavedId] = useState<string | null>(mode === 'edit' ? (listing?.id ?? null) : null)
  // The row id for a NEW listing is chosen client-side (like job drafts), so a
  // retry after a lost insert response finds the row it already created instead
  // of inserting a duplicate.
  const [draftId,setDraftId] = useState<string>(() => crypto.randomUUID())
  // A new Service starts as in the app: "Create manually" or "Create from website"
  // (the website is read by the same edge function and pre-fills the form).
  const [start, setStart] = useState<'choose' | 'manual' | 'website'>(mode === 'edit' ? 'manual' : 'choose')
  const [websiteInput, setWebsiteInput] = useState('')
  const [websiteError, setWebsiteError] = useState('')
  const [scanning, setScanning] = useState(false)
  const [websiteDraft, setWebsiteDraft] = useState<WebsiteDraft | null>(null)
  const [websiteCards, setWebsiteCards] = useState<WebsiteCardOption[]>([])
  const [websiteCard, setWebsiteCard] = useState(0)
  // Photos found on the website that the provider keeps (all of them to start).
  const [websiteImages, setWebsiteImages] = useState<string[]>([])
  const [draftNotes, setDraftNotes] = useState<{ missing: string[]; notes: string[] } | null>(null)
  const choosingStart = mode === 'new' && kind === 'service' && start !== 'manual'
  // "Advertising as a business?" nudge on a new listing, until dismissed (per browser).
  const dismissedBefore = useSyncExternalStore(noStoreEvents, readBusinessPromptDismissed, () => false)
  const [dismissedNow, setDismissedNow] = useState(false)
  const businessPrompt = mode === 'new' && askBusinessName && !dismissedBefore && !dismissedNow
  const key=offeringDraftKey(userId)
  const snapshot={id:draftId,step,kind,title,description,locationName,travelRange,pricingType,rate,unitLabel,minimumUnits,minCharge,maxUnits,pricingTerms,materials,paymentTiming,paymentMethods,pricingVariants,pricingAddOns,advancedOpen,cardHeadline,cardSupportingText,workingHours,listingWebsite,websiteHandoff,chosenCategory,cardStyle,start}
  const [pending,setPending]=useState<typeof snapshot|null>(null)
  const [ready,setReady]=useState(false)
  const [resumed,setResumed]=useState(false)
  const [storageError,setStorageError]=useState(false)
  const [returnId,setReturnId]=useState('')
  const [revision,setRevision]=useState(0)
  const [loadFailed,setLoadFailed]=useState(false)
  const [savedPin,setSavedPin]=useState<{name:string;latitude:number;longitude:number}|null>(null)
  const locationPin=savedPin&&savedPin.name===locationName?{latitude:savedPin.latitude,longitude:savedPin.longitude}:null
  const editable=ready&&mode==='new'&&!!kind&&!savedId
  const cloud=useListingDraft({useState,useRef,useEffect},editable?userId:'',draftId,revision,
    {...snapshot,category,locationPin,availableFrom:availMode==='from'?availableFrom:'',availableUntil,availabilityEnabled,listingAvailabilityDraft},
    listingStep('web',step),photos,()=>supabase,()=>crypto.randomUUID(),encodeListingPhoto)
  useEffect(()=>{
    if(!editable)return
    window.addEventListener('online',cloud.flush)
    document.addEventListener('visibilitychange',cloud.flush)
    return ()=>{window.removeEventListener('online',cloud.flush);document.removeEventListener('visibilitychange',cloud.flush)}
  },[editable,cloud])
  async function finishLater(){
    if(await cloud.write('save')){discard();router.push('/listings')}
  }
  async function cancelDraft(){
    if(cloud.status===listingConflict){router.push('/listings');return}
    if (!unsaved || window.confirm('Discard your unpublished changes? This removes the draft on all devices.')) {
      if(editable&&!await cloud.write('discard'))return
      if(mode==='new')discard()
      router.push('/listings')
    }
  }
  function discard(){
    if(recoveryId||returnId)return
    try{localStorage.removeItem(key)}catch{setStorageError(true)}
  }
  function restore(saved:typeof snapshot){
    setDraftId(saved.id)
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
    setChosenCategory(saved.chosenCategory)
    setCardStyle(saved.cardStyle)
    setStart(saved.start)
    setStep(saved.step)
    setFurthest(saved.step)
    setPending(null)
    setResumed(true)
    setReady(true)
  }
  useEffect(()=>{
    if(mode!=='new'||!userId)return
    let active=true
    void Promise.resolve().then(()=>{
      if(!active)return
      try{
        let id=recoveryId
        if(!id&&resumeDraft)id=sessionStorage.getItem(key+'.return')||undefined
        if(id){
          setReturnId(id)
          void loadListing(supabase,userId,id).then(row=>{
            if(!active)return
            const {saved,extras,photos:images}=recoverListing(row,userId,snapshot,'web')
            setPhotos(images.map(restoredPhoto))
            setRevision(row.revision)
            setSavedPin(extras.locationPin?{...extras.locationPin,name:saved.locationName}:null)
            setAvailableFrom(extras.availableFrom);setAvailMode(extras.availableFrom?'from':'now')
            setAvailableUntil(extras.availableUntil)
            setAvailabilityEnabled(extras.availabilityEnabled);setListingAvailabilityDraft(extras.listingAvailabilityDraft)
            restore(saved)
          }).catch(()=>{if(active)setLoadFailed(true)})
          return
        }
        sessionStorage.removeItem(LEGACY_DRAFT)
        const raw=localStorage.getItem(key)
        const saved=readOffering(raw,userId,snapshot)
        if(saved&&saved.step<5&&LISTING_KINDS.some(k=>k.id===saved.kind)){
          if(resumeDraft)restore(saved)
          else setPending(saved)
          return
        }
        if(raw)localStorage.removeItem(key)
      }catch{setStorageError(true)}
      setReady(true)
    })
    return ()=>{active=false}
    // Read once per signed-in editor. Subsequent changes only write the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[mode,userId,key,resumeDraft,recoveryId])
  // Older device-only drafts are retired once the account copy is safe.
  useEffect(()=>{
    if(!ready||!resumed||cloud.status!==listingSaved||recoveryId||returnId)return
    try{localStorage.removeItem(key)}
    catch{queueMicrotask(()=>setStorageError(true))}
  },[ready,resumed,cloud.status,recoveryId,returnId,key])
  async function openBusinessName(event: React.MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
    event.preventDefault()
    if(editable&&!await cloud.write('save'))return
    try{sessionStorage.setItem(key+'.return',editable?draftId:'')}catch{setStorageError(true);return}
    router.push(BUSINESS_NAME_HREF)
  }
  function dismissBusinessPrompt() {
    setDismissedNow(true)
    try { localStorage.setItem(BUSINESS_PROMPT_DISMISSED, '1') } catch { /* storage blocked */ }
  }

  const photoPreviews = photos.map(photoSrc)
  // Revoke what's left when the form goes away (read in cleanup, not render).
  const photosRef = useRef(photos)
  useEffect(() => { photosRef.current = photos }, [photos])
  // A new listing with anything entered: ask before leaving (Cancel, or closing the tab).
  const unsaved = mode !== 'edit' && !!(kind || title.trim() || description.trim() || photos.length)
  useEffect(() => {
    if (!unsaved || cloud.status===listingSaved || !!savedId) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved,cloud.status,savedId])
  useEffect(() => () => revokePreviews(photosRef.current), [])

  function addPhotoFiles(files: FileList | null) {
    // Copy now: the input's FileList is live and is emptied when the input is
    // cleared straight after this call — before a state updater would run.
    const picked = Array.from(files ?? []).slice(0, Math.max(0, MAX_PHOTOS - photos.length))
    if (!picked.length) return
    const added = picked.map(file => ({ file, url: URL.createObjectURL(file) }))
    setPhotos(ps => [...ps, ...added])
  }
  // Replace the whole list, releasing the previews of picked files that drop out.
  function replacePhotos(next: PhotoItem[]) {
    revokePreviews(photos.filter(p => !next.includes(p)))
    setPhotos(next)
  }
  const removePhoto = (i: number) => replacePhotos(photos.filter((_, idx) => idx !== i))

  const cfg = kind ? KIND_PRICING[kind] : null

  // Mirror RN selectKind: changing kind (NEW only) resets
  // applies the per-kind pricing defaults, resetting the rest of the pricing inputs.
  function selectKind(k: ListingKind) {
    if (mode === 'edit') return // kind is locked on an existing listing
    setKind(k)
    const d = KIND_PRICING_DEFAULTS[k] ?? { pricingType: '', unitLabel: '' }
    setPricingType(d.pricingType)
    setUnitLabel(d.unitLabel)
    setRate('')
    setMinimumUnits('')
    setMaxUnits('')
    setPaymentTiming('on_completion')
    setMaterials('included')
    setMinCharge('')
    setPricingTerms('')
    setPricingAddOns([])
    setPricingVariants([])
    setAdvancedOpen(false)
    setCardHeadline('')
    setCardSupportingText('')
    setCardStyle('bottom')
    setAvailMode('now')
    setAvailableFrom('')
    replacePhotos([])
    setStart('choose')
    setWebsiteDraft(null)
    setDraftNotes(null)
  }

  async function scanWebsite() {
    const address = websiteInput.trim()
    if (!address || !address.includes('.')) { setWebsiteError(WEBSITE_ADDRESS_ERROR); return }
    setScanning(true)
    setWebsiteError('')
    setWebsiteDraft(null)
    try {
      const { data, error: e } = await supabase.functions.invoke(WEBSITE_DRAFT_FUNCTION, {
        body: { website_url: address, allow_website_scan: true, current_draft: {} },
      })
      if (e) { setWebsiteError(await functionErrorMessage(e, WEBSITE_READ_ERROR)); return }
      const draft = (data?.draft || data) as WebsiteDraft
      setWebsiteDraft(draft)
      setWebsiteCards(buildWebsiteCardOptions(draft))
      setWebsiteCard(0)
      setWebsiteImages(websiteDraftImages(draft))
    } catch {
      setWebsiteError(WEBSITE_READ_ERROR)
    } finally {
      setScanning(false)
    }
  }

  // "Continue with draft": fill the form, then carry on from Listing details.
  function continueWithWebsiteDraft() {
    if (!websiteDraft) return
    const f = websiteDraftFields(websiteDraft, websiteCards[websiteCard], LISTING_CATEGORIES.service)
    setTitle(f.title)
    setChosenCategory(f.category)
    setDescription(f.description)
    if (KIND_PRICING.service.types.includes(f.pricingType)) {
      setPricingType(f.pricingType)
      setRate(f.rate)
      setUnitLabel(f.unitLabel)
    }
    setLocationName(f.locationName)
    setTravelRange(f.travelRange)
    setCardHeadline(f.cardHeadline)
    setCardSupportingText(f.cardSupportingText)
    setCardStyle(f.cardStyle || 'bottom')
    // Built from their website: send customers there to book and pay by default
    // (pricing is then hidden; turning it off brings back the drafted price).
    if (!listingWebsite.trim()) setListingWebsite(normaliseListingWebsite(websiteInput).url || websiteInput.trim())
    setWebsiteHandoff(true)
    // Kept website photos go into Photos, in the website's order, up to the limit.
    const kept = websiteDraftImages(websiteDraft).filter(url => websiteImages.includes(url) && !photos.some(p => photoSrc(p) === url))
    const room = Math.max(0, MAX_PHOTOS - photos.length)
    if (kept.length && room) setPhotos(ps => [...ps, ...kept.slice(0, room).map(url => ({ website: url }))])
    setDraftNotes({ missing: f.missing, notes: f.notes })
    setWebsiteDraft(null)
    setStart('manual')
  }

  // Add-on row handlers
  const addAddOn = () =>
    setPricingAddOns(rows => [...rows, { label: '', amount: '', basis: 'flat', unit_label: '', optional: false }])
  const updateAddOn = (i: number, patch: Partial<AddOnRow>) =>
    setPricingAddOns(rows => rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)))
  const removeAddOn = (i: number) =>
    setPricingAddOns(rows => rows.filter((_, idx) => idx !== i))

  // Variant row handlers
  // A new rate option starts with the listing's own pricing and unit (e.g. per
  // "load (10,000 L)"), so it doesn't read "/unit" until a unit is typed.
  const addVariant = () =>
    setPricingVariants(rows => [...rows, { label: '', pricing_type: pricingType && pricingType !== 'quote_required' ? pricingType : 'fixed', rate: '', unit_label: unitLabel, min_units: '', min_charge: '' }])
  const updateVariant = (i: number, patch: Partial<VariantRow>) =>
    setPricingVariants(rows => rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)))
  const removeVariant = (i: number) =>
    setPricingVariants(rows => rows.filter((_, idx) => idx !== i))

  // Grazing head-vs-ha branch — identical rule to RN renderStep3.
  const isGrazingHeadCapacity = !!cfg?.capacity && (unitLabel === 'head/week' || unitLabel === 'head/month')
  const isGrazingHa = !!cfg?.capacity && unitLabel === 'ha'
  const isOtherUnit = !!cfg?.unitAllowOther && Array.isArray(cfg?.unitOptions) && !cfg.unitOptions.includes(unitLabel)


  async function onSave() {
    if (savingLocationRef.current) return
    if(resumed&&!window.confirm(listingCheck+' Ready to publish?'))return
    await runSubmission(savingLocationRef,saveListing,
      ()=>{setBusy(true);setSaveStatus(mode==='edit'||savedId?'Saving changes…':'Publishing listing…');setError('')},
      ()=>{cloud.reopen();setBusy(false);setSaveStatus('')},
      ()=>setError('Could not save your offering. Your changes are kept. Check your connection and try again.'))
  }
  async function saveListing() {
    for(const index of [0,1,3]){
      const message=Object.values(stepIssues(index))[0]
      if(message){setAttempted(true);setError(message);setStep(index);return}
    }
    if (!cfg) return
    const rangeError=travelRangeError(travelRange)
    if(rangeError){setError(rangeError);setStep(3);return}
    const moneyError=onWebsite?'':listingMoneyError({pricingType,rate,minCharge,addOns:pricingAddOns,variants:pricingVariants})
    if(moneyError){setError(moneyError);setStep(1);return}
    const availabilityPatch = listingAvailabilityEditPatch(availabilityEnabled, listingAvailabilityDraft, listing)
    if(!await locationWarning.check({...locationPin,area:locationName,kind:'listing'})){setBusy(false);goToStep(3);return}

    // Map pin for nearby searches. Keep an existing pin while the location text is
    // unchanged; otherwise look one up. If the text changed and nothing is found,
    // clear the old pin rather than leave it pointing at the previous place.
    const locationChanged = locationName.trim() !== (listing?.location_name ?? '').trim()
    const hadPin = listing?.latitude != null && listing?.longitude != null
    let pinFields: Record<string, number | null> = {}
    if (locationChanged || !hadPin) {
      const point = locationPin ?? await findPin(locationName)
      if (point || locationChanged) pinFields = {
        latitude: point?.latitude ?? null, longitude: point?.longitude ?? null,
        service_latitude: point?.latitude ?? null, service_longitude: point?.longitude ?? null,
      }
    }

    // --- Non-pricing (B1) ---
    const parsedTravel = travelRangeValue(travelRange)

    // --- Pricing (B2a), matching RN handlePublish rules exactly ---
    const supportsMinimum = pricingType !== 'quote_required' && pricingType !== 'fixed'
    const parsedRate = parseFloat(rate)
    const publishRate = pricingType === 'quote_required'
      ? 0                                       // match RN byte-for-byte: quote stores 0
      : (Number.isFinite(parsedRate) ? parsedRate : null)
    const parsedMin = parseFloat(minimumUnits)
    const publishMinUnits = supportsMinimum && Number.isFinite(parsedMin) && parsedMin > 0 ? parsedMin : 1
    const parsedMax = parseFloat(maxUnits)
    const publishMaxUnits = isGrazingHeadCapacity && Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : null

    // --- Advanced levers (B2b), matching RN handlePublish sanitise rules exactly ---
    const parsedMinCharge = parseFloat(minCharge)
    const publishMinCharge = supportsMinimum && Number.isFinite(parsedMinCharge) && parsedMinCharge >= 0
      ? parsedMinCharge
      : null
    // Drop rows missing a label OR amount; keep add-ons display-only.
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

    const base = {
      // B1 fields
      title: title.trim(),
      category,
      description: description.trim() || null,
      location_name: locationName.trim(),
      ...pinFields,
      travel_range_km: parsedTravel,
      working_hours: workingHours.trim() || null,
      available_until: availableUntil || null,
      // B2a default-view pricing
      pricing_type: pricingType,
      rate: publishRate,
      unit_label: pricingType === 'per_unit' ? (unitLabel.trim() || null) : null,
      minimum_units: kind === 'grazing' ? 1 : publishMinUnits,
      max_units: publishMaxUnits,
      // B2b advanced levers — now owned by the form (written on both create and edit).
      pricing_add_ons: cleanAddOns,
      pricing_variants: cleanVariants,
      pricing_terms: pricingTerms.trim() || null,
      min_charge: publishMinCharge,
      // B3 card creative + availability.
      card_headline: cardHeadline.trim() || null,
      card_supporting_text: cardSupportingText.trim() || null,
      card_style: cardStyle || null, // only 'bold' | 'bottom' | 'clean' | null (check constraint)
      ...(mode === 'new' || (!availabilityEnabled && (availMode === 'from' ? availableFrom : '') !== initialAvailFrom)
        ? {availability: availMode === 'from' && availableFrom ? [availableFrom] : null} : {}),
      ...availabilityPatch,
    }

    // 1. Write the row first (mirrors RN: the id is needed for the photo storage path).
    let serviceId: string
    if (savedId) {
      // Existing row (edit, or a NEW row already created on a prior save attempt).
      // Partial update: payment/materials only when their control is shown, so a hidden
      // field keeps its existing value. B2b fields, closed_at, close_reason, kind and
      // direction are never included. Photos are handled separately below.
      const fields: Record<string, unknown> = { ...base }
      if (cfg.showPayment) {
        fields.payment_timing = paymentTiming
        fields.payment_methods = cleanPaymentMethods(paymentMethods)
        fields.website_url = websiteHandoff ? normaliseListingWebsite(listingWebsite).url : null
      }
      if (cfg.showMaterials) fields.materials = materials
      if (onWebsite) Object.assign(fields, WEBSITE_LISTING_PRICING, { payment_methods: [] })

      const { error: e } = await supabase
        .from('services')
        .update(fields)
        .eq('id', savedId)
        .eq('provider_id', userId)
      if (e) { setError('Couldn’t save — retry.'); return }
      serviceId = savedId
    } else {
      // Create mirrors an RN create: payment_timing/materials always written (control
      // value when shown, RN default otherwise). B2b advanced columns are omitted so
      // they take their DB defaults ([] / [] / null / null).
      if(!await cloud.write('post')){setError('Could not publish. Check the private draft status.');return}
      const { error: e } = await supabase.from('services').insert({
        id: draftId,
        provider_id: userId,
        kind,
        direction: 'offering',
        is_active: true,
        ...base,
        payment_timing: cfg.showPayment ? paymentTiming : 'on_completion',
        ...(cfg.showPayment ? {
          payment_methods: cleanPaymentMethods(paymentMethods),
          website_url: websiteHandoff ? normaliseListingWebsite(listingWebsite).url : null,
        } : {}),
        materials: cfg.showMaterials ? materials : 'included',
        ...(onWebsite ? { ...WEBSITE_LISTING_PRICING, payment_methods: [] } : {}),
      })
      if (e) {
        // The id can already exist when an earlier attempt's response was lost;
        // only a row we own makes that a success.
        if (e.code !== '23505') { setError('Couldn’t create — retry.'); return }
        const { data: created, error: lookupError } = await supabase
          .from('services').select('id').eq('id', draftId).eq('provider_id', userId).maybeSingle()
        if (lookupError || !created) { setError('Couldn’t create — retry.'); return }
      }
      serviceId = draftId
      discard()
      setSavedId(serviceId) // so a re-save (e.g. after partial photo failure) updates, not re-inserts
    }

    // 2. Photos (mirror RN uploadPhotos): iterate in order — existing URL strings pass
    // through unchanged; new Files upload to `${serviceId}/${Date.now()}_${i}.${ext}`.
    // Failed uploads are skipped (surfaced below), never block the save.
    if(photos.some(p=>typeof p!=='string'))setSaveStatus('Uploading photos…')
    const finalUrls: string[] = []
    let failed = 0
    for (let i = 0; i < photos.length; i++) {
      const item = photos[i]
      if (typeof item === 'string') { finalUrls.push(item); continue }
      if ('website' in item) {
        // The function checks the listing is ours, downloads the image and stores it.
        const { data, error: copyError } = await supabase.functions.invoke(WEBSITE_DRAFT_FUNCTION, {
          body: { copy_website_image: true, service_id: serviceId, website_image_url: item.website },
        })
        if (copyError || !data?.photo_url) { failed += 1; continue }
        // It stores the website's file as it is: resize it and add a thumbnail
        // like any other photo, then remove that copy.
        const copied = storagePathFromPublicUrl(data.photo_url, 'service-photos')
        const source = await fetch(data.photo_url).then(r => (r.ok ? r.blob() : null)).catch(() => null)
        const result = source ? await uploadPhoto(supabase, 'service-photos', `${serviceId}/${crypto.randomUUID()}_${i}.jpg`, source) : null
        if (copied) await removeThumbnails(supabase, 'service-photos', [copied])
        if (!result?.publicUrl) { failed += 1; continue }
        finalUrls.push(result.publicUrl)
        continue
      }
      // 1600px JPEG + 400px thumbnail, a new name each time (shared/photos.ts).
      const result = await uploadPhoto(supabase, 'service-photos', `${serviceId}/${crypto.randomUUID()}_${i}.jpg`, item.file)
      if (!result.publicUrl) { failed += 1; continue }
      finalUrls.push(result.publicUrl)
    }

    // 3. Write services.photos. For an existing row (edit, or a NEW row already created on
    // a prior save) always write — preserves untouched, applies adds/removals, clears to []
    // when emptied. For a first-time create only when non-empty (the row keeps its default
    // otherwise), matching RN's "update photos only if urls.length > 0". savedId is still the
    // pre-insert value in this call, so a brand-new create takes the length check.
    if (savedId || finalUrls.length > 0) {
      const { error: pErr } = await supabase
        .from('services')
        .update({ photos: finalUrls })
        .eq('id', serviceId)
        .eq('provider_id', userId)
      if (pErr) { setError('Saved, but couldn’t update photos — retry.'); return }
      // Edit: tidy the thumbnails of photos that were removed.
      if (mode === 'edit') await removeThumbnails(supabase, 'service-photos', removedThumbPaths(listing?.photos, finalUrls, 'service-photos'))
    }


    // Partial photo failure: the listing + successful photos are saved. Reflect the saved
    // set in state (so a retry re-uploads only what's re-added, not the already-saved ones)
    // and keep the provider on the form with a notice instead of silently dropping them.
    if (failed > 0) {
      replacePhotos(finalUrls)
      setError(`Offering saved, but ${failed} photo${failed === 1 ? '' : 's'} couldn’t upload. Add again to retry.`)
      return
    }

    setSaveStatus('Saved. Opening My listings…')
    router.push(mode === 'edit' ? '/listings?saved=1' : '/listings?published=1')
    router.refresh()
    return true
  }

  const issues=attempted?stepIssues(step):{}
  const field=(name:string)=>invalidField('lf-'+name,issues[name])
  const issue=(name:string)=><FieldFeedback name={'lf-'+name} message={issues[name]}/>
  useEffect(()=>{
    if(!error)return
    const target=document.querySelector<HTMLElement>('[aria-invalid="true"]')
    const details=target?.closest('details');if(details)details.open=true
    target?.focus()
  },[error,step])
  if(mode==='new'&&pending)return <section className="card">
    <h2>Resume your offering?</h2>
    <p>{pending.title||pending.kind} · Step {pending.step+1} of 5</p>
    <p>{draftReminder}</p>
    <div className="lform-actions">
      <button className="lform-save" onClick={()=>restore(pending)}>Resume draft</button>
      <button className="lform-cancel" onClick={()=>{discard();setPending(null);setReady(true)}}>Discard draft</button>
    </div>
  </section>
  if(loadFailed)return <p role="alert">This draft could not be opened. It may already be published or discarded. <button type="button" onClick={()=>router.push('/listings')}>Check My offerings</button></p>
  if(mode==='new'&&!ready)return <p role="status">Checking for a saved offering…</p>
  return (
    <div className="lform" aria-busy={busy}>
      {mode==='new'&&!savedId&&<p role="status">{storageError?'Device storage unavailable. ':''}{editable?cloud.status||'Saving privately…':'Only you can see this offering until you publish.'} {resumed&&listingCheck}</p>}
      {locationWarning.prompt}
      <fieldset disabled={busy||cloud.busy} className="listing-form-fields" aria-label="Offering editor">
      <nav className="lform-progress" aria-label="Offering progress">
        {STEPS.map((label, index) => <button type="button" disabled={busy||index>furthest} onClick={()=>goToStep(index)} key={label} aria-current={index === step ? 'step' : undefined} className={index === step ? 'active' : index < step ? 'complete' : ''}>
          <span>{index < step ? '✓' : index + 1}</span>{label}
        </button>)}
      </nav>
      <header className="lform-step-heading">
        <p className="muted">Step {step + 1} of {STEPS.length}</p>
        <h2 ref={headingRef} tabIndex={-1}>{STEPS[step]}</h2>
        <p className="muted">{[
          'Tell people what you are offering. Fields marked * are required.',
          'Set your main rate. Add extra charges or pricing options only if you need them.',
          'Help your offering stand out. Photos and card styling are optional.',
          'Tell people where your offering is based and when it is available.',
          'Check your offering before it goes live. You can go back and change anything.',
        ][step]}</p>
      </header>
      <div className="lform-step" hidden={step !== 0}>
      {/* Kind */}
      <div className="lform-field">
        <label>What are you offering?</label>
        {mode === 'edit' ? (
          <p className="lform-fixed">
            <span className="kind-tag">{KIND_LABEL[kind] ?? kind}</span>
            <span className="muted lform-fixed-note">Type can’t be changed on an existing offering.</span>
          </p>
        ) : (
          <div className="lform-kinds" role="group" aria-label="What are you offering?" tabIndex={-1} {...field('kind')}>
            {LISTING_KINDS.map(k => (
              <button
                type="button"
                key={k.id}
                className={kind === k.id ? 'lform-kind active' : 'lform-kind'}
                onClick={() => selectKind(k.id as ListingKind)}
              >
                {k.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {issue('kind')}
      {choosingStart && start === 'choose' && <div className="lform-start" role="group" aria-label="How would you like to start?">
        <p className="lform-start-q">How would you like to start?</p>
        <button type="button" className="lform-start-option" onClick={() => setStart('manual')}>
          <Pencil size={20} aria-hidden />
          <span><strong>Create manually</strong><small>Add your details, photo and card message step by step.</small></span>
          <ChevronRight size={18} aria-hidden />
        </button>
        <button type="button" className="lform-start-option" onClick={() => { setWebsiteError(''); setStart('website') }}>
          <Globe size={20} aria-hidden />
          <span><strong>Create from website</strong><small>Enter your public website and review the service details we find.</small></span>
          <ChevronRight size={18} aria-hidden />
        </button>
      </div>}
      {choosingStart && start === 'website' && <div className="lform-start">
        <div className="lform-field">
          <label htmlFor="lf-website-scan">Website address</label>
          <input id="lf-website-scan" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            value={websiteInput} placeholder="example.co.nz" disabled={scanning}
            onChange={e => { setWebsiteInput(e.target.value); setWebsiteError(''); setWebsiteDraft(null) }}
            onKeyDown={e => { if (e.key === 'Enter' && !websiteDraft) { e.preventDefault(); void scanWebsite() } }} />
        </div>
        <div className="lform-note">
          <strong>You stay in control</strong>
          <span>We read public service information only. Contact details and instructions to book outside Rural Connections are not added to your offering.</span>
        </div>
        {websiteError && <p className="form-error" role="alert"><strong>Website unavailable.</strong> {websiteError}</p>}
        {scanning && <p className="muted lform-scanning" role="status"><LoaderCircle className="spin" size={15} /> Reading your website… finding service, pricing and coverage details.</p>}
        {websiteDraft ? <>
          <div className="lform-field">
            <label>Choose your card message</label>
            <p className="lform-help">We found three ways to present your service. Choose the one that suits you best.</p>
            <div className="lform-cardchooser">
              {websiteCards.map((option, index) => (
                <button type="button" key={option.style} aria-pressed={websiteCard === index}
                  className={`lform-cardopt${websiteCard === index ? ' active' : ''}`} onClick={() => setWebsiteCard(index)}>
                  <CardImage photoUrl={websiteImages[0] || null}
                    category={websiteDraftCategory(websiteDraft.category, LISTING_CATEGORIES.service)}
                    headline={option.headline} supporting={option.supporting_text} cardStyle={option.style} />
                  <span className="lform-cardopt-label">{option.label}</span>
                </button>
              ))}
            </div>
          </div>
          {websiteDraftImages(websiteDraft).length > 0 && <div className="lform-field">
            <label>Photos from your website</label>
            <p className="lform-help">Ticked photos go into your offering&apos;s Photos (up to {MAX_PHOTOS}); the first is your card image. Keep only photos you own or have permission to publish. We copy them into Rural Connections.</p>
            <div className="lform-photos" role="group" aria-label="Photos from your website">
              {websiteDraftImages(websiteDraft).map((url, index) => {
                const kept = websiteImages.includes(url)
                return (
                  <button type="button" key={url} aria-pressed={kept} aria-label={`Website photo ${index + 1}${kept ? ', included' : ', left out'}`}
                    className={`lform-photo lform-photo-pick${kept ? ' active' : ''}`}
                    onClick={() => setWebsiteImages(list => kept ? list.filter(u => u !== url) : websiteDraftImages(websiteDraft).filter(u => u === url || list.includes(u)))}>
                    <img src={url} alt="" />
                    <span className="lform-photo-tick" aria-hidden>{kept ? '✓' : ''}</span>
                  </button>
                )
              })}
            </div>
          </div>}
          <div className="lform-actions">
            <button type="button" className="lform-cancel" onClick={() => setWebsiteDraft(null)}>Scan again</button>
            <button type="button" className="lform-save" onClick={continueWithWebsiteDraft}>Continue with draft</button>
          </div>
        </> : <div className="lform-actions">
          <button type="button" className="lform-cancel" onClick={() => setStart('choose')} disabled={scanning}>Back</button>
          <button type="button" className="lform-save" onClick={() => void scanWebsite()} disabled={scanning || !websiteInput.trim()}>Scan website</button>
        </div>}
      </div>}
      {!choosingStart && <>
      {mode!=='edit'&&<p className="muted">You can advertise in your own name. No business setup is required.</p>}
      {businessPrompt && <details className="lform-card-details"><summary>Business details (optional)</summary><div className="lform-business-prompt">
        <span>Advertising as a business? <a href={BUSINESS_NAME_HREF} onClick={openBusinessName}>Add your business name</a></span>
        <button type="button" className="lform-business-dismiss" onClick={dismissBusinessPrompt} aria-label="Dismiss business name suggestion"><X size={16} aria-hidden /></button>
      </div></details>}
      {draftNotes && <div className="lform-note" role="status">
        <strong>Draft created from your website</strong>
        <span>Check each pre-filled step before publishing.{draftNotes.missing.length ? ' Still to do: ' + draftNotes.missing.join(', ') + '.' : ''}</span>
        {draftNotes.notes.map(note => <span key={note}>{note}</span>)}
      </div>}
      {/* Title */}
      <div className="lform-field">
        <label htmlFor="lf-title">Title <span className="req">*</span></label>
        <input
          maxLength={POSTING_TITLE_MAX} {...field('title')}
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder={KIND_COPY[kind || 'service'].titlePlaceholder}
        />{issue('title')}<small className="muted">{title.length} / {POSTING_TITLE_MAX} characters</small>
      </div>

      {/* Category */}
      {!!kind && <div className="lform-field">
        <label htmlFor="lf-category">Category <span className="req">*</span></label>
        <select {...field('category')} value={category} onChange={e => setChosenCategory(e.target.value)}>
          {!category && <option value="" disabled>Choose a category</option>}
          {kindCategories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>{issue('category')}
        {!chosenCategory && !!suggested && <small className="muted">Suggested from your title. Change it if it doesn&apos;t fit.</small>}
      </div>}

      {/* Description */}
      <div className="lform-field">
        <label htmlFor="lf-desc">Description</label>
        <textarea
          maxLength={POSTING_DESCRIPTION_MAX} {...field('desc')}
          value={description}
          onChange={e => setDescription(e.target.value)}
          rows={4}
          placeholder={KIND_COPY[kind || 'service'].descriptionPlaceholder}
        />{issue('desc')}<small className="muted">{description.length} / {POSTING_DESCRIPTION_MAX} characters</small>
      </div>
      </>}

      </div>
      <div className="lform-step" hidden={step !== 1}>
      {/* Pricing — default view, driven by KIND_PRICING[kind] */}
      {cfg ? (
        <section className="lform-pricing">
          {/* First: a listing that books on the provider's website has no price here. */}
          {cfg.showPayment && (
            <div className="lform-field">
              <label className="listing-availability-toggle">
                <input type="checkbox" checked={websiteHandoff} onChange={event => setWebsiteHandoff(event.target.checked)} />
                Send customers to your website to book and pay
              </label>
              {websiteHandoff && <>
                <label htmlFor="lf-website">Your website</label>
                <input {...field('website')} type="text" inputMode="url" autoCapitalize="none" spellCheck={false}
                  placeholder="smithwater.co.nz" maxLength={300} value={listingWebsite} onChange={e => setListingWebsite(e.target.value)} />
                {issue('website')}
                <small className="muted">{WEBSITE_STILL_MESSAGE}</small>
              </>}
              {onWebsite && <div className="lform-note">
                <strong>Customers book and pay on your website</strong>
                <span>Your offering shows “{websitePriceLabel(normaliseListingWebsite(listingWebsite).url)}” instead of a price. Untick this to set a price here.</span>
              </div>}
            </div>
          )}

          {!onWebsite && <>
          {/* Pricing type */}
          <div className="lform-field">
            <label>{kind === 'service' ? 'Pricing unit' : 'Pricing type'}</label>
            <div className="lseg" role="group" aria-label={kind === 'service' ? 'Pricing unit' : 'Pricing type'} tabIndex={-1} {...field('pricing')}>
              {kind === 'service' ? servicePricingUnits(pricingUnitId(listing?.pricing_type, listing?.unit_label)).map(unit => (
                <button
                  type="button"
                  key={unit.id}
                  className={pricingUnitId(pricingType, unitLabel) === unit.id ? 'lseg-btn active' : 'lseg-btn'}
                  aria-pressed={pricingUnitId(pricingType, unitLabel) === unit.id}
                  onClick={() => { const next = applyPricingUnit(unit.id, unitLabel); setPricingType(next.pricingType); setUnitLabel(next.unitLabel) }}
                >
                  {unit.label}
                </button>
              )) : cfg.types.map(id => (
                <button
                  type="button"
                  key={id}
                  className={pricingType === id ? 'lseg-btn active' : 'lseg-btn'}
                  onClick={() => setPricingType(id)}
                >
                  {pricingTypeLabel(cfg, id)}
                </button>
              ))}
            </div>
          </div>

          {issue('pricing')}
          {pricingType === 'quote_required' ? (
            <div className="lform-note">
              <strong>Priced on enquiry</strong>
              <span>Use this when price depends on distance, job size, materials, or conditions.</span>
            </div>
          ) : (
            <>
              <div className="lform-row">
                <div className="lform-field">
                  <label htmlFor="lf-rate">Rate</label>
                  <input
                    {...field('rate')}
                    inputMode="decimal"
                    value={rate}
                    onChange={e => setRate(e.target.value)}
                    placeholder="120"
                  />{issue('rate')}<p className="lform-help">Enter 0 if there is no base rate. Any minimum or extra charges still apply. Choose {kind === 'service' ? 'Quote on request' : 'Quote required'} if the price needs to be agreed.</p>
                </div>
                {pricingType === 'per_unit' && cfg.unit === 'free' && pricingUnitId(pricingType, unitLabel) === 'per_unit' && (
                  <div className="lform-field">
                    <label htmlFor="lf-unit">Unit</label>
                    <input
                      id="lf-unit"
                      value={unitLabel}
                      onChange={e => setUnitLabel(e.target.value)}
                      placeholder="trough"
                    />
                  </div>
                )}
              </div>

              {pricingType === 'per_unit' && Array.isArray(cfg.unitOptions) && (
                <div className="lform-field">
                  <label>Unit</label>
                  <div className="lseg">
                    {cfg.unitOptions.map(u => (
                      <button
                        type="button"
                        key={u}
                        className={unitLabel === u ? 'lseg-btn active' : 'lseg-btn'}
                        onClick={() => setUnitLabel(u)}
                      >
                        {u}
                      </button>
                    ))}
                    {cfg.unitAllowOther && (
                      <button
                        type="button"
                        className={isOtherUnit ? 'lseg-btn active' : 'lseg-btn'}
                        onClick={() => setUnitLabel('')}
                      >
                        Other
                      </button>
                    )}
                  </div>
                  {cfg.unitAllowOther && isOtherUnit && (
                    <input
                      value={unitLabel}
                      onChange={e => setUnitLabel(e.target.value)}
                      placeholder="Unit (e.g. crate)"
                      style={{ marginTop: 8 }}
                    />
                  )}
                </div>
              )}
            </>
          )}

          {kind==='grazing'&&<p className="lform-help">Mention the grazing period in your description or availability. For a per-head rate, add how many animals you can take.</p>}
          {/* Minimum / capacity */}
          {isGrazingHeadCapacity ? (
            <div className="lform-field">
              <label htmlFor="lf-cap">Capacity <span className="optional">(optional)</span></label>
              <input
                id="lf-cap"
                inputMode="numeric"
                value={maxUnits}
                onChange={e => setMaxUnits(e.target.value)}
                placeholder="e.g. 200"
              />
              <p className="lform-help">Grazing for up to {maxUnits.trim() || 'N'} head</p>
            </div>
          ) : isGrazingHa ? (
            <p className="lform-help">For the full term — usually 12+ months</p>
          ) : (pricingType !== 'quote_required' && pricingType !== 'fixed') ? (
            <div className="lform-field">
              <label htmlFor="lf-min">
                {cfg.minLabel ||
                  `Minimum ${pricingType === 'hourly' ? 'hours' : pricingType === 'day_rate' ? 'days' : (unitLabel.trim() || 'units')}`}
                {' '}<span className="optional">(optional)</span>
              </label>
              <input
                id="lf-min"
                inputMode="numeric"
                value={minimumUnits}
                onChange={e => setMinimumUnits(e.target.value)}
                placeholder="e.g. 4"
              />
            </div>
          ) : null}

          {/* Payment timing */}
          {cfg.showPayment && (
            <div className="lform-field">
              <label>When is payment due?</label>
              <div className="lseg">
                {PAYMENT_OPTIONS.map(o => (
                  <button
                    type="button"
                    key={o.id}
                    className={paymentTiming === o.id ? 'lseg-btn active' : 'lseg-btn'}
                    onClick={() => setPaymentTiming(o.id)}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {cfg.showPayment && (
            <fieldset className="lform-field">
              <legend>How do you take payment? <span className="muted">(optional)</span></legend>
              <div className="lseg">
                {PAYMENT_METHOD_OPTIONS.map(o => {
                  const on = paymentMethods.includes(o.id)
                  return (
                    <button
                      type="button"
                      key={o.id}
                      aria-pressed={on}
                      className={on ? 'lseg-btn active' : 'lseg-btn'}
                      onClick={() => setPaymentMethods(prev => cleanPaymentMethods(on ? prev.filter(m => m !== o.id) : [...prev, o.id]))}
                    >
                      {o.label}
                    </button>
                  )
                })}
              </div>
            </fieldset>
          )}
          </>}

          {/* Materials */}
          {cfg.showMaterials && (
            <div className="lform-field">
              <label>Are materials included?</label>
              <div className="lseg">
                {MATERIALS_OPTIONS.map(o => (
                  <button
                    type="button"
                    key={o.id}
                    className={materials === o.id ? 'lseg-btn active' : 'lseg-btn'}
                    onClick={() => setMaterials(o.id)}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Live preview — same formatRate as RN, so web and app render identically */}
          {(onWebsite || (pricingType && (pricingType==='quote_required' || !listingAmountError(rate,'Rate',true)) && !listingAmountError(minCharge,'Minimum charge',true,true))) && (
            <div className="lform-preview">
              <span className="lform-preview-label">Displays as</span>
              <span className="lform-preview-val">{kind === 'service' && !onWebsite ? withMaterials(formatRate(pricingType, rate, unitLabel, minCharge, null), materials) : formatRate(pricingType, rate, unitLabel, minCharge, onWebsite ? normaliseListingWebsite(listingWebsite).url || listingWebsite : null)}</span>
            </div>
          )}

          {/* Advanced levers (B2b) */}
          {!onWebsite && <div className="lform-advanced">
            <button
              type="button"
              className="lform-advanced-toggle"
              onClick={() => setAdvancedOpen(v => !v)}
              aria-expanded={advancedOpen}
            >
              <span>More pricing options</span>
              <span className="lform-advanced-chevron">{advancedOpen ? '▾' : '▸'}</span>
            </button>

            {advancedOpen && (
              <div className="lform-advanced-body">
                {/* Minimum charge */}
                <div className="lform-field">
                  <label htmlFor="lf-mincharge">Minimum charge <span className="optional">(optional)</span></label>
                  <input
                    {...field('mincharge')}
                    inputMode="numeric"
                    value={minCharge}
                    onChange={e => setMinCharge(e.target.value)}
                    placeholder="e.g. 80"
                  />{issue('mincharge')}
                  <p className="lform-help">A floor regardless of quantity. Not stored on quote or fixed-price offerings.</p>
                </div>

                {/* Extra charges (add-ons) */}
                <div className="lform-field">
                  <label>Extra charges</label>
                  {pricingAddOns.length === 0 && (
                    <p className="lform-help">Optional add-ons shown on your offering (e.g. float fee, travel).</p>
                  )}
                  {pricingAddOns.map((a, i) => (
                    <div className="lform-repeat" key={i}>
                      <div className="lform-repeat-grid">
                        <input
                          placeholder="Label (e.g. Float fee)"
                          value={a.label}
                          onChange={e => updateAddOn(i, { label: e.target.value })}
                        />
                        <input
                          inputMode="numeric"
                          placeholder="Amount"
                          {...field('extra-'+i)} value={a.amount}
                          onChange={e => updateAddOn(i, { amount: e.target.value })}
                        />{issue('extra-'+i)}
                      </div>
                      <div className="lseg">
                        {ADDON_BASES.map(b => (
                          <button
                            type="button"
                            key={b.id}
                            className={a.basis === b.id ? 'lseg-btn active' : 'lseg-btn'}
                            onClick={() => updateAddOn(i, { basis: b.id })}
                          >
                            {b.label}
                          </button>
                        ))}
                      </div>
                      {a.basis === 'per_unit' && (
                        <input
                          placeholder="Unit (e.g. bale)"
                          value={a.unit_label}
                          onChange={e => updateAddOn(i, { unit_label: e.target.value })}
                        />
                      )}
                      <label className="lform-check">
                        <input
                          type="checkbox"
                          checked={a.optional}
                          onChange={e => updateAddOn(i, { optional: e.target.checked })}
                        />
                        Optional for the requester
                      </label>
                      <div className="lform-repeat-foot">
                        <span className="lform-repeat-preview">{addOnDisplay(a)}</span>
                        <button type="button" className="lform-repeat-remove" onClick={() => removeAddOn(i)}>Remove</button>
                      </div>
                    </div>
                  ))}
                  <button type="button" className="lform-add" onClick={addAddOn}>+ Add a charge</button>
                </div>

                {/* More rate options (variants) */}
                <div className="lform-field">
                  <label>More rate options</label>
                  {pricingVariants.length === 0 && (
                    <p className="lform-help">Alternative rates buyers can pick (e.g. half-day, weekend). Blank or zero-rate rows are dropped.</p>
                  )}
                  {pricingVariants.map((v, i) => (
                    <div className="lform-repeat" key={i}>
                      <input
                        placeholder="Label (e.g. Half day)"
                        value={v.label}
                        onChange={e => updateVariant(i, { label: e.target.value })}
                      />
                      <div className="lseg">
                        {VARIANT_PRICING_TYPES.map(pt => (
                          <button
                            type="button"
                            key={pt.id}
                            className={v.pricing_type === pt.id ? 'lseg-btn active' : 'lseg-btn'}
                            onClick={() => updateVariant(i, { pricing_type: pt.id })}
                          >
                            {pt.label}
                          </button>
                        ))}
                      </div>
                      <div className="lform-repeat-grid">
                        <input
                          inputMode="numeric"
                          placeholder="Rate"
                          {...field('variant-'+i)} value={v.rate}
                          onChange={e => updateVariant(i, { rate: e.target.value })}
                        />{issue('variant-'+i)}
                        {v.pricing_type === 'per_unit' && (
                          <input
                            placeholder="Unit (e.g. bale)"
                            value={v.unit_label}
                            onChange={e => updateVariant(i, { unit_label: e.target.value })}
                          />
                        )}
                      </div>
                      <div className="lform-repeat-grid">
                        <input
                          inputMode="numeric"
                          placeholder="Min units (optional)"
                          value={v.min_units}
                          onChange={e => updateVariant(i, { min_units: e.target.value })}
                        />
                        <input
                          inputMode="numeric"
                          placeholder="Min charge (optional)"
                          {...field('variant-min-'+i)} value={v.min_charge}
                          onChange={e => updateVariant(i, { min_charge: e.target.value })}
                        />{issue('variant-min-'+i)}
                      </div>
                      <div className="lform-repeat-foot">
                        <span className="lform-repeat-preview">{variantDisplay({ ...v, unit_label: v.unit_label || unitLabel })}</span>
                        <button type="button" className="lform-repeat-remove" onClick={() => removeVariant(i)}>Remove</button>
                      </div>
                    </div>
                  ))}
                  <button type="button" className="lform-add" onClick={addVariant}>+ Add a rate option</button>
                </div>

                {/* Terms */}
                <div className="lform-field">
                  <label htmlFor="lf-terms">Terms</label>
                  <textarea
                    id="lf-terms"
                    value={pricingTerms}
                    onChange={e => setPricingTerms(e.target.value)}
                    rows={3}
                    placeholder="Anything else about pricing — deposits, cancellation, what's not included."
                  />
                </div>
              </div>
            )}
          </div>}
        </section>
      ) : (
        <section className="lform-pricing-placeholder">

          <p className="muted">Choose what you are offering to set pricing.</p>
        </section>
      )}

      </div>
      <div className="lform-step" hidden={step !== 2}>
      {/* Photos (C1) — optional, up to 4 */}
      <section className="lform-pricing">
        <h2>Photos <span className="optional">(optional, up to {MAX_PHOTOS})</span></h2>
        <p className="muted">Add up to {MAX_PHOTOS} photos. The first photo appears on your card.</p>

        {photos.length > 0 && (
          <div className="lform-photos">
            {photos.map((p, i) => (
              <div className="lform-photo" key={photoPreviews[i] + ':' + i}>
                <img src={photoPreviews[i]} alt={`Photo ${i + 1}`} />
                {i === 0 && <span className="lform-photo-badge">Card image</span>}
                <button
                  type="button"
                  className="lform-photo-remove"
                  onClick={() => removePhoto(i)}
                  aria-label={`Remove photo ${i + 1}`}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}

        {photos.length < MAX_PHOTOS ? (
          <label className="lform-photo-add">
            <ImagePlus size={16} /> Add photo{photos.length > 0 ? 's' : ''}
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={e => { addPhotoFiles(e.target.files); e.target.value = '' }}
              hidden
            />
          </label>
        ) : (
          <p className="lform-help">Maximum {MAX_PHOTOS} photos. Remove one to add another.</p>
        )}
      </section>

      <details className="lform-card-details"><summary>Customise your card (optional)</summary>
      {/* Listing card (B3) — optional polish */}
      <section className="lform-pricing">
        <h2>Card <span className="optional">(optional)</span></h2>
        <p className="muted">How your offering appears on the browse cards. Optional — leave blank for a plain card.</p>

        <div className="lform-field">
          <label htmlFor="lf-headline">Tagline / card headline</label>
          <input
            id="lf-headline"
            value={cardHeadline}
            onChange={e => setCardHeadline(e.target.value.slice(0, 55))}
            maxLength={55}
            placeholder="e.g. Too much garden, not enough time?"
          />
        </div>

        <div className="lform-field">
          <label htmlFor="lf-supporting">Supporting line</label>
          <input
            id="lf-supporting"
            value={cardSupportingText}
            onChange={e => setCardSupportingText(e.target.value.slice(0, 125))}
            maxLength={125}
            placeholder="Tell customers how you can help in one concise sentence"
          />
        </div>

        <div className="lform-field">
          <label>Card appearance</label>
          {photoPreviews.length > 0 ? (
            <>
              <div className="lform-cardchooser">
                {CARD_STYLE_OPTIONS.map(opt => (
                  <button
                    type="button"
                    key={opt.id}
                    className={`lform-cardopt${cardStyle === opt.id ? ' active' : ''}`}
                    onClick={() => setCardStyle(opt.id)}
                    aria-pressed={cardStyle === opt.id}
                  >
                    <CardImage
                      photoUrl={photoPreviews[0]}
                      category={category}
                      headline={cardHeadline}
                      supporting={cardSupportingText}
                      cardStyle={opt.id}
                    />
                    <span className="lform-cardopt-label">{opt.label}</span>
                  </button>
                ))}
              </div>
              {!cardHeadline.trim() && (
                <p className="lform-help">Type a card headline above to see the message styles.</p>
              )}
            </>
          ) : (
            <p className="lform-help">Add a photo and a card headline to preview your card.</p>
          )}
        </div>
      </section>

      </details>
      </div>
      <div className="lform-step" hidden={step !== 3}>
      {/* Location */}
      <div className="lform-field">
        <label htmlFor="lf-location">Service area (town) <span className="req">*</span></label>
        <input
          {...field('location')}
          value={locationName}
          maxLength={150}
          autoComplete="off"
          onChange={e => setLocationName(e.target.value)}
          placeholder="Start typing a town, e.g. Cambridge"
        /><TownSuggestions query={locationName} onPick={setLocationName}/>{issue('location')}
        <small className="muted">Pick your town from the suggestions. We put it on the map when you save, so people searching nearby can see your offering.</small>
      </div>

      {/* Travel range */}
      <div className="lform-field">
        <label htmlFor="lf-travel">Radius (km)</label>
        <input
          {...field('travel')}
          inputMode="numeric"
          value={travelRange}
          onChange={e => setTravelRange(e.target.value)}
          placeholder="Optional — how far you’ll travel"
        />{issue('travel')}
        <p className="muted">How far from the town you’ll travel. Optional; a whole number from 0 to 2,000 km.</p>
      </div>

      <section className="lform-pricing">
        <label className="listing-availability-toggle">
          <input type="checkbox" checked={availabilityEnabled} disabled={busy}
            aria-describedby="listing-availability-help" onChange={event => changeAvailabilityEnabled(event.target.checked)} />
          Enable availability management
        </label>
        <p id="listing-availability-help" className="muted">{AVAILABILITY_OPT_IN_HELP}</p>
        {availabilityEnabled && <ListingAvailabilityFields draft={listingAvailabilityDraft} setDraft={setListingAvailabilityDraft} />}
      </section>

      {!availabilityEnabled && <section className="lform-pricing">
        <h2>Available from <span className="optional">(optional)</span></h2>
        <div className="lform-field">
          <div className="lseg">
            <button
              type="button"
              className={availMode === 'now' ? 'lseg-btn active' : 'lseg-btn'}
              onClick={() => { setAvailMode('now'); setAvailableFrom('') }}
            >
              Available now
            </button>
            <button
              type="button"
              className={availMode === 'from' ? 'lseg-btn active' : 'lseg-btn'}
              onClick={() => setAvailMode('from')}
            >
              From a date
            </button>
          </div>
          {availMode === 'from' && (<>
            <DateInput
              type="date"
              min={mode==='edit'&&availableFrom===initialAvailFrom?undefined:nzToday()}
              {...field('available')} value={availableFrom}
              onChange={e => setAvailableFrom(e.target.value)}
              style={{ marginTop: 10, maxWidth: 220 }}
            />{issue('available')}</>
          )}
        </div>
      </section>}

      <details className="lform-pricing lform-more" open={!!(listing?.working_hours || listing?.available_until) || !!issues.hours || !!issues.until}>
        <summary>More details <span className="optional">(optional)</span></summary>
        <div className="lform-more-body">
        <div className="lform-field">
          <label htmlFor="lf-hours">Usual working hours</label>
          <input {...field('hours')} value={workingHours} maxLength={WORKING_HOURS_MAX} onChange={e => setWorkingHours(e.target.value)} placeholder="e.g. Mon–Fri 7am–5pm"/>{issue('hours')}
          <small className="muted">{WORKING_HOURS_HELP}</small>
        </div>
        <div className="lform-field">
          <label htmlFor="lf-until">Available until (season end)</label>
          <DateInput type="date" {...field('until')} value={availableUntil} min={nzToday()} onChange={e => setAvailableUntil(e.target.value)} style={{ maxWidth: 220 }}/>{issue('until')}
          <small className="muted">{AVAILABLE_UNTIL_HELP}{!availabilityEnabled && availMode === 'from' ? ' Your season starts on the “Available from” date.' : ''}</small>
        </div>
        </div>
      </details>

      </div>
      {step === 4 && <section className="lform-review">
        <section className="lform-pricing">
          <div className="lform-review-heading"><h3>Offering details</h3><button type="button" className="lform-review-edit" onClick={() => goToStep(0)}>Edit details</button></div>
          <dl><dt>Type</dt><dd>{KIND_LABEL[kind]}</dd><dt>Title</dt><dd>{title}</dd><dt>Category</dt><dd>{category}</dd><dt>Description</dt><dd className="lform-review-description">{description || 'No description added'}</dd></dl>
        </section>
        <section className="lform-pricing">
          <div className="lform-review-heading"><h3>Pricing</h3><button type="button" className="lform-review-edit" onClick={() => goToStep(1)}>Edit pricing</button></div>
          {onWebsite ? <dl>
          <dt>Price</dt><dd>{websitePriceLabel(normaliseListingWebsite(listingWebsite).url)}</dd>
          <dt>Booking</dt><dd>Book and pay on {websiteDomain(normaliseListingWebsite(listingWebsite).url)}</dd>
          {cfg?.showMaterials && <><dt>Materials</dt><dd>{MATERIALS_OPTIONS.find(option => option.id === materials)?.label || materials}</dd></>}
          </dl> : <dl><dt>Main rate</dt><dd>{pricingType === 'quote_required' ? 'Quote required' : formatRate(pricingType,rate,unitLabel,minCharge)}</dd>
          {minimumUnits && <><dt>Minimum quantity</dt><dd>{minimumUnits}</dd></>}
          {maxUnits && <><dt>Capacity</dt><dd>{maxUnits} head</dd></>}
          {minCharge && <><dt>Minimum charge</dt><dd>{""+nzMoney(minCharge)}</dd></>}
          {cfg?.showPayment && <><dt>Payment</dt><dd>{paymentTiming === 'upfront' ? 'Upfront' : 'On completion'}</dd></>}
          {cfg?.showPayment && paymentMethods.length > 0 && <><dt>Takes</dt><dd>{paymentMethodsLabel(paymentMethods)}</dd></>}
          {cfg?.showPayment && websiteHandoff && normaliseListingWebsite(listingWebsite).url && <><dt>Booking</dt><dd>Book and pay on {websiteDomain(normaliseListingWebsite(listingWebsite).url)}</dd></>}
          {cfg?.showMaterials && <><dt>Materials</dt><dd>{MATERIALS_OPTIONS.find(option => option.id === materials)?.label || materials}</dd></>}
          {pricingAddOns.some(a => a.label.trim() && a.amount.trim()) && <><dt>Extra charges</dt><dd>{pricingAddOns.filter(a => a.label.trim() && a.amount.trim()).map((a,i) => <p key={i}>{a.label}: {addOnDisplay(a)}</p>)}</dd></>}
          {pricingVariants.some(isValidVariant) && <><dt>Rate options</dt><dd><p>{STANDARD_RATE_LABEL}: {pricingType === 'quote_required' ? 'Quote required' : formatRate(pricingType,rate,unitLabel,minCharge)}</p>{pricingVariants.filter(isValidVariant).map((v,i) => <p key={i}>{variantDisplay({ ...v, unit_label: v.unit_label || unitLabel })}</p>)}</dd></>}
          {pricingTerms.trim() && <><dt>Pricing terms</dt><dd className="lform-review-description">{pricingTerms}</dd></>}
          </dl>}<p className="muted">Customers arrange payment directly with you. Rural Connections does not handle payments.</p>
        </section>
        <section className="lform-pricing">
          <div className="lform-review-heading"><h3>Photos & appearance</h3><button type="button" className="lform-review-edit" onClick={() => goToStep(2)}>Edit photos</button></div>
          <div className="lform-photos">{photoPreviews.map((src,i) => <div className="lform-photo" key={src}><img src={src} alt={'Photo ' + (i+1)} /></div>)}</div>
          {!photos.length && <p className="muted">No photos added. You can add them later.</p>}
          {cardHeadline && <p>{cardHeadline}</p>}{cardSupportingText && <p>{cardSupportingText}</p>}
        </section>
        <section className="lform-pricing">
          <div className="lform-review-heading"><h3>Location & availability</h3><button type="button" className="lform-review-edit" onClick={() => goToStep(3)}>Edit location</button></div>
          <dl><dt>Location</dt><dd>{locationName}</dd>{travelRange && <><dt>Radius</dt><dd>{travelRange} km</dd></>}{workingHours.trim() && <><dt>Usual hours</dt><dd>{workingHours.trim()}</dd></>}{availableUntil && <><dt>Available until</dt><dd>{nzDate(new Date(availableUntil + 'T12:00:00'))}</dd></>}{availabilityEnabled ? <><dt>Availability management</dt><dd>Enabled</dd></> : <><dt>Available</dt><dd>{availMode === 'now' ? 'Now' : nzDate(new Date(availableFrom + 'T12:00:00'))}</dd></>}</dl>
        </section>
      </section>}
      {busy && <p className="muted" role="status">{saveStatus}</p>}
      {editable&&cloud.status&&<p className="muted">{cloud.status}</p>}
      {locationPin&&(step===3||step===4)&&<p className="muted">Publishing will include the map pin you chose in the App for {locationName}. Change the town to replace it.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="lform-actions lform-wizard-actions">
        {editable&&<button type="button" className="lform-cancel" disabled={busy||cloud.busy} onClick={finishLater}>Save &amp; exit</button>}
        <button type="button" className="lform-cancel" onClick={cancelDraft} disabled={busy||cloud.busy}>{cloud.status===listingConflict?'Back to My offerings':'Cancel'}</button>
        {step > 0 && <button type="button" className="lform-cancel" onClick={() => goToStep(step - 1)} disabled={busy}>Back</button>}
        {step===1&&mode!=='edit'&&!cardHeadline&&!photos.length&&<button type="button" className="lform-cancel" disabled={busy} onClick={()=>nextStep(true)}>Skip photos and card</button>}
        {step < 4 ? !choosingStart && <button type="button" className="lform-save" onClick={()=>nextStep()} disabled={busy}>{step === 3 ? 'Review' : 'Next'}</button>
        : <button type="button" className="lform-save" onClick={onSave} disabled={busy}>
          {busy && <LoaderCircle className="spin" size={15} />}{busy?saveStatus:mode === 'edit' || savedId ? 'Save changes' : 'Publish'}
        </button>}
      </div>
      </fieldset>
    </div>
  )
}
