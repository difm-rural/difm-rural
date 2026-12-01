# UI patterns (app)

Three cards and one scroll rule. Use these; flag and ask before adding a new
card style. Reference: Claude canvas "Rural Connections — card layout
options", page "Card patterns".

## 1. Browse card: things you browse

The job board, Listings, search results, guest/landing, "more from this provider".

- Jobs: `src/components/JobCard.js`
- Listings: `src/components/ServiceListCard.js`
- Layout A: a full-height image strip on the left (`cardMedia` in
  `src/theme/tokens.js`). The image sits in a fixed-width frame and fills it
  with `mediaFill` (explicit width/height 100%), so bundled category art
  can't set the card's height.
- Vertical list. Never a horizontal rail.
- Guests: no bookmark (no `onWatchToggle`).

## 2. Work card: your own work in progress

Your open jobs, offers, bookings: where things stand, not browse info.

- Jobs: `<JobServiceCard fullWidth showStatusBadge status=… nextMove={jobNextMove(…)} />`
- Bookings: `<BookingWorkCard fullWidth … />` (in `ActivityTabScreen.js`)
- Vertical stack: `<View style={{ paddingHorizontal: 16, gap: 12 }}>`, each
  card wrapped in `<View style={{ width: '100%' }}>`.
- Teaser sections (e.g. the Jobs tab) show at most 2, then "See all N" →
  Activity.

## 3. Row: short summaries that link elsewhere

"On the go", settings lists.

- 48 high, optional accent dot, one line of text, chevron.
- Inside a `goCard`-style container (white, 12 radius, border).

## Scroll rule

- On every tab only `<SideHeader>` (the label strip and its right action) is
  fixed. Title, search, chips and links scroll with the content.
- `useScrollToTop(ref)` on the main ScrollView / FlatList, so tapping the
  active tab goes back to the search.
- A header inside a FlatList goes in `ListHeaderComponent` as an element
  (`const listHeader = (<View>…</View>)`), not a component, or its TextInput
  remounts on every keystroke and the keyboard closes.

## Don't

- Add new card variants.
- Use the narrow 155 pt `JobServiceCard` (no `fullWidth`) or horizontal card
  rails in new UI. Horizontal scrolling is fine only for filter chips and
  photo strips.
- Inline raw colours or sizes: use `src/theme/tokens.js`.
- Use light green (`primaryLight`) on anything that can't be pressed: it means
  "tap me". Display-only chips and tiles are white with a border.
