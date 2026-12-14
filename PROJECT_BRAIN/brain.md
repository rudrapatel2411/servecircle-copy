# ServeCircle — Project Brain

## Current State
- **Frontend**: `client/` (React 19 + Vite 6 + `socket.io-client`, `/api` and `/socket.io` with `ws: true` proxied to `http://localhost:5000`). Connected end-to-end to PostgreSQL & Socket.IO for Auth, Worker Onboarding/Assessments, Customer Subscriptions (`FREE`/`PLUS`/`PRO`/`ULTRA`), Unified `FAST`/`ADVANCE` Booking Engine, Real-Time Popups & Alert Sound/Vibration, Execution/OTP/Quotation/Demo Payment Lifecycle, and Admin Operations/Diagnostics Hub.
- **Backend**: `server/` (Node.js + Express 4 + TypeScript + Socket.IO + Prisma + PostgreSQL 14.24 + Zod).
- **Database**: PostgreSQL 14.24 (`servecircle` DB on `localhost:5432`, PostGIS unavailable so bounding-box + Haversine geo-queries are used). Migrations applied: `20261129044625_init_worker_onboarding` + `20261129110829_add_booking_matching_subscriptions_realtime` (including partial unique indexes `uniq_worker_active_fast_booking` and `uniq_customer_active_subscription`).

## Project Map (Booking, Matching, Subscriptions & Real-Time System)
- **Schema & Seed**:
  - `server/prisma/schema.prisma`: extended `User`, `WorkerProfile` (presence/coords/heartbeat/`socketConnected`/`isOccupied`/`activeFastBookingId`/`notificationPrefs`), `Notification`, plus `PlatformConfig`, `ServiceCatalogItem`, `SubscriptionPlan`, `PlanServiceEntitlement`, `CustomerSubscription`, `Booking`, `BookingStatusHistory`, `MatchingSession`, `WorkerBookingRequest`, `NotificationOutbox`, `WorkerAvailabilitySlot`, `WorkerLeave`, `BookingOtpRecord`, `BookingProof`, `BookingQuotation`, `DemoPayment`, `WorkerEarningLedger`, `WorkerPayoutAccount`, `BookingReview`, `BookingCancellation`, `SupportComplaint`.
  - `server/prisma/seedCatalogData.ts` & `server/prisma/seed.ts`: seeds `[DEMO DEFAULT]` matching/commercial configs, 4 plans (`FREE`/`PLUS`/`PRO`/`ULTRA`), 114 `ServiceCatalogItem` mappings (from `servicesCatalog.json` + 4 hub slugs) to canonical `ServiceCategory`/`ServiceSkill`, plan-wise entitlements (including Ultra FAST overrides on selected ADVANCE-oriented services while keeping strictly ADVANCE-only services blocked), and Ahmedabad test/demo accounts (`customer@servecircle.in`, `ultra.customer@servecircle.in`, `ramesh.worker@servecircle.in`, `suresh.worker@servecircle.in`, `vijay.worker@servecircle.in`, `karan.worker@servecircle.in`, `admin@servecircle.in`).
- **Backend Services (`server/src/services/`)**:
  - `configService.ts`: reads/caches/updates `PlatformConfig` defaults (`matching_config`, `commercial_config`, `workflow_archetypes`).
  - `geoService.ts`: bounding-box helper, Haversine distance, arrival distance range label, customer area masking before unlock.
  - `subscriptionService.ts`: plan resolution + expiry auto-downgrade to `FREE`, `SERVICE_PLAN_RESTRICTED` & `MODE_NOT_ELIGIBLE` / `SUBSCRIPTION_EXPIRED_MODE_DENIED` enforcement, Ultra FAST unlock evaluation, immutable `subscriptionSnapshot` construction.
  - `presenceService.ts`: backend-controlled `dutyStatus`/`isReadyToGo`, heartbeat freshness (`presenceExpiresAt`), Socket.IO reachability, `evaluateWorkerFastEligibility`, `queryBoundingBoxSeniorWorkers`, `findEligibleAdvanceWorkers` (enforcing weekly slots, leaves, and overlapping `assignedBookings` + pending ADVANCE `bookingRequests`).
  - `realtime.ts` & `outboxService.ts`: JWT-authenticated Socket.IO rooms (`user:*`, `worker:*`, `admin:ops`), reconnect sync (`booking:requests:sync`), durable `NotificationOutbox` with `dedupeKey` & retry flushing.
  - `matchingService.ts`: durable `MatchingSession` progressive stages (`4 km -> 8 km -> 15 km` max over ~150s demo defaults), non-duplicate dispatch (`@@unique([bookingId, workerProfileId])`), deadline expiry (`NO_WORKER_FOUND` without automatic conversion), non-penalizing request expiry, background scheduler.
  - `bookingService.ts`: unified `createBooking` (`FAST` & `ADVANCE`), transactional atomic acceptance (`Booking -> WorkerProfile -> WorkerBookingRequest` lock order + `409 ALREADY_ASSIGNED` / `WORKER_OCCUPIED` / `uniq_worker_active_fast_booking`), ADVANCE accept/reject & reassignment/reschedule, cancellation stopping matching immediately.
  - `executionService.ts` & `paymentService.ts`: `EN_ROUTE -> ARRIVED` (encrypted 4-digit OTP generation), OTP verify with 5-attempt lock & customer regenerate, proof requirements (`BEFORE_SERVICE`/`AFTER_SERVICE`), versioned immutable extra-work quotations, completion (releasing occupancy + incrementing supervised Junior jobs), demo payment (`ONLINE_DEMO` / `CASH_DEMO` with simulated FAIL/SUCCESS guards + contact unlock after ADVANCE payment), `WorkerEarningLedger` & COD cash collection, reviews, complaints.
- **Backend Routes (`server/src/routes/`)**:
  - `catalogRoutes.ts`, `subscriptionRoutes.ts`, `bookingRoutes.ts`, `workerRoutes.ts`, `adminRoutes.ts`, `authRoutes.ts`, `app.ts`, `index.ts`.
- **Frontend (`client/src/`)**:
  - Infra & Auth: `vite.config.js` (`/socket.io` ws proxy), `pages/auth/RegisterPage.jsx` (real `/api/auth/register`), `utils/realtimeClient.js` (Socket.IO singleton + Web Audio chime + autoplay unlock + vibration + browser notifications + cooldown), `utils/bookingApi.js`, `pages/worker/workerApi.js`.
  - Customer: `pages/customer/CustomerSubscriptions.jsx`, `ServiceDetail.jsx`, `ServiceBookingPage.jsx` (`/customer/book`), `BookingHistory.jsx`, `CustomerDashboard.jsx`, `CustomerReviews.jsx`, `App.jsx`.
  - Worker & Realtime Nav: `components/WorkerFastPopupOverlay.jsx`, `components/DashboardLayout.jsx`, `components/WorkerDutySwitch.jsx`, `components/DashboardNavbar.jsx`, `pages/worker/WorkerJobs.jsx`, `WorkerSchedule.jsx`, `WorkerEarnings.jsx`, `WorkerDashboard.jsx`.
  - Admin: `pages/admin/AdminBookings.jsx` (bookings + live per-worker matching diagnostics + Junior supervised pairing + service/plan entitlements + matching/commercial configs + demo payments/refunds & review moderation), `AdminDashboard.jsx`, `AdminComplaints.jsx`, `AdminNotifications.jsx`.

## Verification Results (Verified on Latest Edits)
- `npm --prefix server run build`: `tsc` exited 0 (0 errors).
- `npm --prefix client run build`: `vite build` transformed 634 modules and exited 0.
- `npm --prefix server test`: 2 test files passed (`tests/workerOnboarding.test.ts`: 9 tests, `tests/bookingMatchingSystem.test.ts`: 10 integration/concurrency/real-time tests covering all 23+ scenarios) — **19/19 passed**.
- Live Headless Chromium E2E (`verify_e2e.mjs` against `http://localhost:5173` + live Express/PostgreSQL on `http://localhost:5000`):
  - Verified Customer Subscriptions (`FREE`/`PLUS`/`PRO`/`ULTRA`), Ultra FAST unlock on `deep-clean` vs lock on `office-shifting`, `ServiceDetail -> /customer/book`, multi-tab Worker online presence + real-time Socket.IO `URGENT FAST REQUEST` popup dispatch, atomic accept, `EN_ROUTE -> ARRIVED -> OTP -> IN_PROGRESS -> Extra-Work Quotation Approve -> Before/After Proofs -> COMPLETED -> Demo Payment -> Review`, and Admin Diagnostics + Entitlements/Config/Payments tabs.
  - Responsive viewport checks on `390x844` mobile & `1440x900` desktop passed with `0px` horizontal overflow across `/customer/book`, `/customer/bookings`, `/worker/jobs`, and `/admin/bookings`.
  - **Console errors: 0 | Page errors: 0 | Server 5xx errors: 0**.

## Handoff Journal
- All 8 implementation steps completed and verified cleanly.
- Synthetic E2E verification bookings removed and demo seed restored cleanly after tests (`workerCode: SC-W-1003` restored offline with original stats).
- Existing background `tsx watch` dev server on port 5000 remains running cleanly (`PID 15000` user environment process from before session edits, confirmed serving new API + Socket.IO endpoints).

## Working Plan — Customer Address & Worker Live GPS Location System
1. **Schema & Config (`server/prisma/schema.prisma`, `configService.ts`)**:
   - Add `locationPermissionState` on `WorkerProfile`, `addressComponents` (`Json?`) & `locationConfirmed` (`Boolean`) on `Booking`, plus `CustomerSavedAddress` model (never auto-selected without explicit confirmation).
   - Add `maxLocationAccuracyM` (e.g. `1000`m configurable demo default) & `workerMoveThresholdM` / `workerUpdateIntervalMs` to `MatchingConfig`.
2. **Backend Geocoding, Strict Validation & Live Worker Tracking (`server/src/`)**:
   - `geoService.ts` + `locationRoutes.ts` (`/api/location/reverse-geocode`, `/api/location/search`): real OpenStreetMap Nominatim proxy with proper `User-Agent`, timeout, and structured error responses (never inventing addresses or falling back to Ahmedabad).
   - `bookingService.ts` + `bookingRoutes.ts`: remove `resolveCityCoordinates` / `23.0225, 72.5714` defaults; require explicit `addressConfirmed === true`, structured `addressComponents`, and valid `latitude`/`longitude` (resolve via Nominatim if manual address lacks coords, or reject unresolved FAST addresses with `400 ADDRESS_COORDINATES_REQUIRED`). Also add `GET/POST/DELETE /api/bookings/addresses` for optional saved addresses.
   - `presenceService.ts` + `workerRoutes.ts` + `realtime.ts`: remove `resolveCityCoordinates` fallback when going online; require fresh actual coordinates + acceptable `locationAccuracyM` + `locationPermissionState === 'granted'`; enforce accuracy & location freshness in `evaluateWorkerFastEligibility` and `queryBoundingBoxSeniorWorkers`.
   - When worker updates location (`worker:heartbeat` or `POST /api/worker/presence/heartbeat`) while assigned to an active booking (`ACCEPTED`, `CONFIRMED`, `EN_ROUTE`, `ARRIVED`, `OTP_VERIFIED`, `IN_PROGRESS`), emit `booking:worker_location` (coords, accuracy, distanceKm, arrivalNote, timestamp — never private home address) to `user:${customerId}`. Also include sanitized live worker coords + `locationStatus` (`LIVE` / `STALE`) in `GET /api/bookings/:id` only during active assignment.
3. **Frontend Customer Address & Map Pin (`client/src/`)**:
   - Create reusable `LocationMapPicker.jsx` (Leaflet + OpenStreetMap tiles, click/drag pin to refine coordinates, graceful tile-error fallback).
   - Overhaul `ServiceBookingPage.jsx` & `RegisterPage.jsx`: zero hardcoded Ahmedabad/city defaults; empty initial address fields; Option A ("Use Current Location" with explicit permission/loading/denied/unavailable/timeout/inaccurate/reverse-geocode error states + editable structured fields + map pin correction); Option B ("Enter Address Manually" with structured fields, backend geocoding lookup + map pin selection); optional Saved Address picker (must still be explicitly clicked & confirmed); compulsory "Confirm Service Address" state before booking submission.
   - Enhance `BookingHistory.jsx` & `ServiceBookingPage.jsx` tracker: show live worker position, distance, and `"Location temporarily unavailable"` if worker location becomes stale/unavailable after assignment.
4. **Frontend Worker Live GPS (`client/src/`)**:
   - Update `WorkerDutySwitch.jsx` and `WorkerFastPopupOverlay.jsx` (plus `DashboardNavbar.jsx` duty toggle): check `navigator.permissions` + request high-accuracy GPS (`watchPosition`) when going online; block FAST availability if permission denied or GPS unavailable, with clear retry & explanation; throttle movement-based (`>= 25m`) + interval (`25s`) updates without spamming every second; keep tracking active while an assigned booking is active, and stop `watchPosition` when offline with no active booking; clearly surface GPS permission, accuracy, last-updated time, and stale/offline warnings.
5. **Testing & Verification**:
   - Add automated tests in `server/tests/locationSystem.test.ts` covering all 14 required scenarios (GPS vs manual, edit detected address, unconfirmed/missing coords rejection, zero Ahmedabad default, unresolved address rejection, worker GPS online/move updates, permission denied blocked from FAST, stale disconnect exclusion, reconnect requires fresh GPS, customer live worker location & unavailable state, stop tracking when offline with no active job).
   - Run `tsc`, `vite build`, `vitest run`, and Playwright headless Chromium verification across Customer & Worker location flows.

## Location System Verification & Handoff
- `npm --prefix server run build`: `tsc` exited 0.
- `npm --prefix client run build`: `vite build` transformed 640 modules and exited 0.
- `npm --prefix server test`: **3 test files passed (22/22 tests)** — `workerOnboarding.test.ts` (9), `bookingMatchingSystem.test.ts` (10), `locationSystem.test.ts` (3 tests covering all 14 Customer Address & Worker GPS scenarios).
- Live Headless Chromium (`verify_location_ui.mjs`): verified zero hardcoded Ahmedabad/city defaults, compulsory address confirmation gate, GPS denied fallback + Leaflet map-pin selection, worker GPS permission block + `Retry GPS`, and live GPS lock + `Go Offline` stop.
- Browser limitation: `navigator.geolocation.watchPosition` runs while the worker portal tab stays active; browsers suspend or throttle background tabs without a native mobile wrapper.

## Working Plan — Full-Stack `npm run dev` Setup
1. Update root `package.json` so `npm run dev` runs both `dev:server` and `dev:client` concurrently via `concurrently`, and ensure `install:all` installs root, `client`, and `server` dependencies plus generates Prisma Client.
2. Install all workspace dependencies (`root`, `client`, `server`) and run `prisma generate`.
3. Verify `npm run dev` launches both the Express/Socket.IO backend (port 5000) and Vite frontend (port 5173), and check PostgreSQL / `server/.env` readiness (noting PostgreSQL 18 on localhost:8887).
4. Update `PROJECT_BRAIN/brain.md` journal with exact verification results and any remaining DB credential/migration steps needed.

## Full-Stack `npm run dev` Verification & Handoff
- Updated root `package.json`: added `concurrently` (`^8.2.2`) to `devDependencies`, updated `dev` to `node scripts/dev.mjs`, and updated `install:all` to `npm install && cd client && npm install && cd ../server && npm install && npm run prisma:generate`.
- Added `scripts/dev.mjs` and `.pgdata/` (gitignored in `.gitignore`): initialized self-contained PostgreSQL 18.6 cluster in `d:\copy\.pgdata` (port `5432`, database `servecircle`) and created gitignored `server/.env` pointing to `postgresql://postgres:postgres@localhost:5432/servecircle?schema=public`. `scripts/dev.mjs` automatically starts `.pgdata` if port `5432` is closed, launches `SERVER` + `CLIENT` via `concurrently`, and stops `.pgdata` on exit if it started it.
- Added `import 'dotenv/config';` to `server/prisma/seed.ts` so `npm --prefix server run prisma:seed` loads `server/.env` directly under `tsx`.
- Ran `npx prisma migrate deploy` (all 3 migrations applied) and `npm --prefix server run prisma:seed` (seeded 114 service catalog items and 4 subscription plans).
- Ran `npm run build`: `vite build` (641 modules) and `tsc` both exited 0.
- Smoke-tested `npm run dev`: `[DB]` started `.pgdata` on `5432`, `[SERVER]` listened on `5000` (`/api/health` returned `ok: true`), `[CLIENT]` listened on `5173` (UI HTTP 200 and proxied `/api/catalog/categories` returned HTTP 200 with 63,489 bytes) with zero Prisma/scheduler errors.
- Note: `npm --prefix server test` (`vitest run`) is currently blocked by Windows Application Control (`ERR_DLOPEN_FAILED`) on `server/node_modules/@rollup/rollup-win32-x64-msvc/rollup.win32-x64-msvc.node`.
- Fixed `WorkerRegister.jsx` (`Next: Select Skills ->` button): removed silent `disabled={!canProceedToStep2}` block (which made the button appear clickable with no feedback when e.g. password < 8 chars), added `validateStep1()` / `handleNextStep()` error feedback, inline password length hint (`< 8` chars), Step 1 Enter-key handling, Step 2 skill selection error feedback, and `.btn:disabled` styling in `client/src/index.css`.
- Removed hardcoded demo login credentials (`demoEmail`/`demoPass`, `fillDemoCredentials`, and Quick-Fill test account buttons) from `client/src/pages/auth/LoginPage.jsx`.
- Restored screenshot-aligned `LoginPage.jsx` with 4 role tabs (`Customer`, `Worker`, `Admin`, `B2B`), 1-Click Customer Profiles (5 accounts), 19 Worker Service Domain selector, Admin (`admin2@gmail.com`) & B2B (`b2b@gmail.com`) autofill, and right-side role/demo profile cards wired to real `POST /api/auth/login` JWT sessions (no fake `demo-token-*` fallback).
- Seeded all 26 accounts in `server/prisma/seed.ts` (`admin2@gmail.com`, `b2b@gmail.com`, 5 customers with `customer123`, and 19 verified Senior workers across all 19 service categories with `worker123`) and verified `26/26` live logins via `/api/auth/login`.
- Enhanced `WorkerRegister.jsx` with the full 2-column onboarding layout: Step progress indicator (`1 Basic Info` -> `2 Skills & Experience`), right-side 5-step `How the Process Works` panel + `100% Secure` badge, searchable skill registry across all 19 live catalog categories with icons & selected counts, clickable Experience Level cards, Step 3 `What Happens Next?` + Hub details, and full real backend `/api/auth/register/worker` integration.

## Working Plan — End-to-End 10-Step Workflow Integration (Preserving Existing GPS/Matching Engine)
1. **Schema & Commercial Config (`schema.prisma`, `configService.ts`, `seedCatalogData.ts`, `seed.ts`)**:
   - Add `CustomerWallet` (`balance`, `pendingDue`, `servePoints`) & `WalletTransaction` models; extend `DemoPaymentPurpose` (`VISITING_FEE`, `TIP`) and `DemoPaymentMethod` (`WALLET_DEMO`, `UPI_DEMO`, `CARD_DEMO`); add `preferredPaymentMode`, `subStatus`, `visitingFeeAmount`, `tipAmount` on `Booking`; add `tipAmount`, `workerToCustomerRating`, `workerToCustomerNote`, `workerRatedAt` on `BookingReview`.
   - Set flat `defaultCommissionPct: 25` (`25%` platform commission -> `75%` worker payout on service jobs; `85%` = `₹169` worker credit on `₹199` visiting fee).
   - Seed real wallet balances (`₹2,450`, `₹1,800`, `₹3,200`, `₹950`, `₹4,100`) for the 5 demo customers and add `process.exit(1)` in `seed.ts` error handler.
2. **Backend Wallet, Visiting Fee & Execution APIs (`walletService.ts`, `walletRoutes.ts`, `bookingService.ts`, `executionService.ts`, `paymentService.ts`, `workerRoutes.ts`, `bookingRoutes.ts`)**:
   - Keep `geoService.ts`, `presenceService.ts`, and `matchingService.ts` intact (progressive `4 -> 8 -> 15 km` GPS matching).
   - Add `/api/wallet` endpoints (`GET /`, `POST /topup`, `POST /redeem`, `POST /settle-due`) and block new bookings with `402 VISITING_FEE_DUE` if customer has unpaid `pendingDue > 0`.
   - Keep Start OTP generation & customer reveal strictly on `ARRIVED`; combine `verify-otp` to transition `ARRIVED -> IN_PROGRESS` (Verify & Start); on quotation `REJECTED`, cancel booking (`cancelled_visiting_fee`), mandatorily charge `₹199` (wallet auto-debit or `pendingDue` payable via UPI/Card/Wallet/Cash), and credit `₹169` (`85%`) to `WorkerEarningLedger`.
   - Support completion without End OTP, optional `tipAmount` in customer review, worker-to-customer rating (`POST /api/worker/bookings/:id/rate-customer`), and printable invoice data (`GET /api/bookings/:id/invoice`).
3. **Frontend Customer Workflow (`ServiceBookingPage.jsx`, `LiveTracking.jsx`, `PostServiceReview.jsx`, `CustomerWallet.jsx`, `BookingHistory.jsx`, `App.jsx`)**:
   - Add Payment Mode selector (`Wallet`, `UPI`, `Card`, `Cash`) to `ServiceBookingPage.jsx` + redirect to `/customer/live-tracking/:bookingId`.
   - Create `LiveTracking.jsx` with Standby Radar map, live animated worker marker + route polyline + ETA countdown, `ARRIVED`-only Start OTP card, Before/After proof gallery, Quotation Approve/Decline + mandatory `₹199` settlement prompt, and Review/Invoice CTA.
   - Create `PostServiceReview.jsx` (`/customer/review/:bookingId`) with rating, optional tip, and printable Tax Invoice; wire `CustomerWallet.jsx` to `/api/wallet`.
4. **Frontend Worker Workflow (`WorkerJobRouteMap.jsx`, `WorkerJobs.jsx`, `useSpecializedJobs.js`)**:
   - Create `<WorkerJobRouteMap />` (Leaflet route polyline, Haversine distance, ETA, Google Maps navigation link) and embed in `WorkerJobs.jsx`.
   - Streamline `WorkerJobs.jsx` single-card flow (`Accept/Decline -> En Route -> Arrived -> Verify & Start + Before/After Photo + Revise Estimate -> Complete & Settle -> Confirm Cash -> Rate Customer`) and sync `useSpecializedJobs.js` with real `workerApi.js` category jobs.
5. **Migration, Seed & Verification**:
   - Run `prisma migrate dev`, `prisma:seed`, `npm run build`, and verify end-to-end API + UI lifecycle.

## 10-Step Workflow Verification & Handoff
- Applied Prisma migration `20261129210013_add_wallet_visiting_fee_workflow` (`CustomerWallet`, `WalletTransaction`, `DemoPaymentPurpose.VISITING_FEE`/`TIP`, `DemoPaymentMethod.WALLET_DEMO`/`UPI_DEMO`/`CARD_DEMO`, `Booking` payment mode/subStatus/visitingFee/tip, `BookingReview` tip + worker-to-customer rating).
- Ran `npm --prefix server run prisma:seed`: seeded `defaultCommissionPct: 25` (`25%` flat commission), 114 catalog items, 4 plans, 26 portal accounts, and live DB wallet balances (`₹2,450`, `₹1,800`, `₹3,200`, `₹950`, `₹4,100`) for the 5 demo customers.
- Ran `npm run build`: `vite build` (644 modules) and `tsc` both exited 0.
- Ran live E2E verification (`verify_workflow_e2e.mjs` against live PostgreSQL + Express + Socket.IO):
  - Verified `₹2,450` seeded wallet, `FAST` GPS booking creation (`WALLET_DEMO`), worker GPS online & Socket.IO request delivery, `ACCEPTED` (OTP still locked), `EN_ROUTE -> ARRIVED` (4-digit Start OTP generated & unlocked), wrong OTP rejected (`400`), `Verify & Start` (`autoStart: true` -> `IN_PROGRESS`), `BEFORE_SERVICE`/`AFTER_SERVICE` proofs, quotation `APPROVED`, completion without End OTP, `WALLET_DEMO` settlement with **25% flat commission**, `₹50` Tip + Review, GST Tax Invoice (`/api/bookings/:id/invoice`), and Worker-to-Customer rating.
  - Verified quotation `REJECTED` flow: booking cancelled (`cancelled_visiting_fee`), `₹199` deducted from customer wallet, `₹169` (`85%`) credited to worker ledger, and mandatory `pendingDue` enforcement (`402 VISITING_FEE_DUE` blocking new bookings until settled via `/api/wallet/settle-due`).
  - Synthetic E2E test rows cleaned up and demo seed state restored cleanly.
- Added work-related parts & extra-work quotation presets (`client/src/utils/quotationPresets.js`) in `WorkerJobs.jsx` so service-relevant parts/labour pills appear automatically for 1-click multi-item selection, editable amounts, or custom additions.
- Split the `Worker` portal tab in `client/src/pages/auth/LoginPage.jsx` into 2 selectable parts (**Senior Workers (19)** and **Junior Workers (12)**) in both the left quick-fill dropdown and right sidecard list, synced with `server/prisma/seed.ts` (commit `923795e0`), and verified `prisma:seed` + `12/12` `/api/auth/login` calls (`worker123`) and `client` Vite build.
- Fixed dual-panel Customer + Worker map visibility during `EN_ROUTE` and `ARRIVED`:
  - `LocationMapPicker.jsx` & `WorkerJobRouteMap.jsx`: added labeled pin markers (`Your House` / `Customer Location` vs `Worker (Live)` / `You (Worker)`), slight visual offset + z-index layering when pins are co-located (`< 25m` on arrival or single-device testing) so both markers always stay visible, bottom map legend, `ResizeObserver` + `invalidateSize()`, and safe numeric coordinate parsing.
  - `WorkerJobs.jsx` & `WorkerFastPopupOverlay.jsx`: wired real-time `servecircle:worker-gps-updated` + `servecircle:worker-job-updated` sync, `"Share My GPS on Map"` / `"Refresh My GPS"` action, fresh GPS transmission on `Start Journey` (`EN_ROUTE`) & `Mark Arrived` (`ARRIVED`), and prevented transient browser geolocation timeouts from wiping `locationPermissionState: 'unavailable'` in DB.
  - `workerRoutes.ts`, `executionService.ts`, `bookingService.ts`, `bookingRoutes.ts`: accepted optional GPS coordinates in `/en-route` & `/arrived`, broadcasted `booking:worker_location` immediately on acceptance + arrival stage transitions, extended active-booking location staleness window (`15m`), and preserved fresher socket coordinates in `LiveTracking.jsx`.
- Overhauled `client/src/utils/quotationPresets.js` from substring keyword matching (which leaked AC parts into `"1-on-1 Spoken English & Accent Coach"` via `"coach"` matching `"ac"`) to an explicit `SERVICE_SLUG_PRESETS` map covering all 114 services (`110` catalog + `4` hub services) with category-slug fallback so every service displays strictly domain-relevant parts and add-on work options.
- Added synchronized stage-aware route movement & doorstep lock (`client/src/utils/trackingProgress.js`, `LocationMapPicker.jsx`, `WorkerJobRouteMap.jsx`, `LiveTracking.jsx`, `BookingHistory.jsx`, `ServiceBookingPage.jsx`, `bookingRoutes.ts`, `presenceService.ts`, `executionService.ts`): `EN_ROUTE` smoothly advances the worker pin along the route based on `enRouteAt` (without camera jitter), while `ARRIVED`/`OTP_VERIFIED`/`IN_PROGRESS` anchor the worker right beside Customer's house (`0.00 km · At Doorstep`) even when testing on a stationary laptop whose Wi-Fi GPS stays at another address.

## Verification & Handoff — Emergency Admin-Direct Dispatch
- Implemented end-to-end **Emergency Admin-Direct Dispatch**:
  - `server/src/services/subscriptionService.ts` & `subscriptionRoutes.ts`: added `isEmergency` plan/mode bypass so customers on any plan can dispatch emergencies immediately.
  - `server/src/services/bookingService.ts` & `bookingRoutes.ts`: when `isEmergency: true`, skips automatic `FAST` matching/visiting-fee block, routes booking (`subStatus: 'emergency_admin_dispatch'`, `workflowState.isEmergency: true`) straight to `admin:ops` via `booking:emergency_request`, and adds `adminDispatchEmergencyWorker()` (unlocks customer + worker phone/contacts, sets `ACCEPTED`, notifies Worker via `booking:emergency_assigned`, Customer via `booking:status_updated` + `booking:worker_location`).
  - `server/src/routes/adminRoutes.ts` & `workerRoutes.ts`: added `?isEmergency=true` filter, full live worker details (`phone`, `dutyStatus`, `isOccupied`, `socketConnected`, `distanceKm`, `etaMin`, exact/category skill match) in `GET /api/admin/bookings/:id`, and `POST /api/admin/bookings/:id/dispatch-worker`.
  - Frontend (`EmergencyHub.jsx`, `ServiceBookingPage.jsx`, `LiveTracking.jsx`, `AdminBookings.jsx`, `WorkerJobs.jsx`, `WorkerFastPopupOverlay.jsx`, `bookingApi.js`, `realtimeClient.js`): mapped all 8 emergency scenarios to real catalog slugs, wired `?emergency=1` checkout + Customer Admin-Queue tracker, built Admin live Emergency Dispatch Queue + related worker cards with 1-click Dispatch/Force Dispatch + call links, and Worker instant emergency alert/refresh.
- Verified `npm --prefix server run build` (`tsc`), `npm --prefix client run build` (`vite build`, 646 modules), and live PostgreSQL + Express + Socket.IO E2E (`verify_emergency_dispatch.mjs`) covering Customer Emergency -> Admin alert + live worker details -> Direct Dispatch -> Worker `EN_ROUTE` & `ARRIVED`.
- Simplified Customer Emergency UX into a 1-step Express Emergency Dispatch modal directly inside `client/src/pages/customer/EmergencyHub.jsx` (auto-GPS + 1-click Saved Addresses + `Dial 112` + `Confirm & Send Directly to Admin Now` -> `/customer/live-tracking/:id`) and stripped long service/tier/workflow/FAST-vs-ADVANCE clutter from `ServiceBookingPage.jsx` when `isEmergencyMode === true`.
- Added live 🚨 **Incoming Emergency Orders** banner on `client/src/pages/admin/AdminDashboard.jsx` (linking directly to `/admin/bookings?bookingId=<id>`) and auto-expanded pending emergency orders + related workers dispatch roster inside `AdminBookings.jsx` (verified with `vite build`).

## Handoff Journal — 2 Junior Workers Per Skill Across All 19 Categories (164 Juniors)
- Updated `server/prisma/seed.ts` to seed 2 approved `JUNIOR` worker accounts per skill across all **19 categories** and **82 skills** (`12` preserved Home Repairs Juniors + `152` Juniors across the other `18` categories = **164 total Juniors**, `SC-W-2101..SC-W-2264`, password `worker123`).
- Raised `workerProfile.findMany` limit in `server/src/routes/adminRoutes.ts` (`GET /api/admin/bookings/:id`) from `150` to `500` so all Seniors and all 164 Juniors load in Admin rosters.
- Exported `client/src/data/juniorWorkers.json` (164 accounts) and upgraded `client/src/pages/auth/LoginPage.jsx` with a **19-category Filter** inside the Worker -> Junior tab for 1-click autofill across every category.

## Working Plan — B2B Service Photos & Price Engine
1. Create `server/src/services/b2bCatalog.ts` (`35` canonical B2B SKUs across `8` categories + `calculateB2BPriceQuote` factoring Base Rate, Extra Crew, Engagement Tenure/AMC savings, Urgency, Night/Full-Day Shift, Active AMC 5% member discount, and 18% GST) and wire `/api/b2b/catalog`, `/api/b2b/price-quote`, and server-authoritative `createB2BWorkOrder` + `getCommercialConfig()` payout split in `b2bService.ts` / `b2bRoutes.ts`.
2. Add B2B category + all 35 service photos in `client/src/utils/serviceImages.js`, add shared B2B pricing helper `client/src/utils/b2bPricing.js` + `b2bApi.js` helpers, and render service photos + live itemized Price Engine breakdowns in `B2BClientServices.jsx`, `B2BBooking.jsx`, and `B2BClientContracts.jsx`.
3. Verify `tsc`, `vite build`, and live B2B Price Engine / Work Order API tests against PostgreSQL + Express.

## Verification — Responsive Mobile & Tablet Implementation
- `npm --prefix client run build`: `vite build` transformed 650 modules (`207.99 kB` CSS, `2,841.49 kB` JS) and exited `0`.
- Implemented shared `<DashboardLayout>` / `<DashboardNavbar>` / `<Sidebar>` drawer shell (`0–639px` slim 56px top bar + 5-item bottom nav with 11px labels + red Emergency accent + full-width search overlay + bottom-sheet notifications/profile + accessible off-canvas drawer with Esc/route/swipe/focus-trap/scroll-lock; `640–1023px` top nav + drawer; `1024–1279px` 240px sidebar; `>=1280px` desktop untouched), shared `CardGrid` + `ServiceCard` (2 cols phone, 3 cols tablet), `styles/responsive.css`, `100dvh`, `viewport-fit=cover`, z-index scale, `.sc-table-scroll` wrappers, and bottom-sheet modals.
- Live headless Chrome DevTools verification via `browser` subagent failed to connect (`DevToolsActivePort` missing; Chrome remote debugging at `chrome://inspect/#remote-debugging` not enabled), so runtime layout across viewports requires manual DevTools device-toolbar verification by the user.

## Working Plan — Phone & Tablet UI Polish (Zero Overflow, Single-Line Buttons, Proper Scale)
1. **Public Navbar & Auth Top Bar (`Navbar.jsx`, `Navbar.css`, `AuthPages.css`, `LoginPage.jsx`, `RegisterPage.jsx`, `WorkerRegister.jsx`)**:
   - Remove `.navbar-actions .btn { display: none !important; }` from `ui-improvements.css` and `.navbar-create-btn { display: none !important; }` from `responsive.css` so both `Create Account` and `Login` remain visible on phone (`375px`) and tablet (`768px`) without overflowing off-screen.
   - Compact mobile header spacing, logo scale, `LanguageToggle`, and auth top-bar action links (`white-space: nowrap`, `<span className="sc-hide-phone">` where needed) so buttons never wrap to 3 lines or clip off-screen.
   - Tighten `.auth-panel`, role tabs, and auth submit buttons on phone (`< 640px`).
2. **Global Mobile & Tablet Scale (`ui-improvements.css`, `responsive.css`, `LandingPage.css`)**:
   - Remove `white-space: normal !important` on `.btn` in `ui-improvements.css` so buttons stay single-line by default.
   - Scale phone (`<= 639px`) buttons, inputs, cards, and typography to crisp, compact proportions (`.btn` `38px` min-height, `0.8125rem` font, `8px 14px` padding; `.btn-sm` `32px`; `.input-field` `40px` min-height; tighter card radii & padding).
   - Polish `LandingPage.css` mobile/tablet hero, CTA buttons, and relationship diagram nodes.
3. **Page-Level Overflow & Button Fixes (`CustomerDashboard.jsx`, `ServiceBookingPage.jsx`, `CustomerWallet.jsx`, `WorkerEarnings.jsx`, `WorkerSchedule.jsx`, `AdminDashboard.jsx`, `AdminBookings.jsx`)**:
   - Fix `CustomerDashboard.jsx` Smart Home Cockpit pills (`flexWrap: 'wrap'`, `minWidth: 0`) so it never overflows `375px`.
   - Ensure tier/action/tab buttons across Customer, Worker, and Admin pages stay single-line and inside viewport bounds, and all tables/tabs scroll cleanly inside `.data-table-container` / `.tabs-bar`.
4. **Verification**:
   - Re-run headless Chrome (`360x800` phone and `768x1024` tablet) across all 18 routes to confirm `0px` horizontal overflow, visible Login & Create Account buttons, zero unintended multi-line buttons, and clean `npm --prefix client run build`.

## Verification & Handoff — Phone & Tablet UI Polish
- `npm --prefix client run build`: `vite build` transformed 650 modules (`211.08 kB` CSS, `2,843.02 kB` JS) and exited `0`.
- Live Headless Chrome CDP audit (`360x800` phone & `768x1024` tablet) across all 18 routes (`/`, `/login`, `/register`, `/worker-register`, `/customer`, `/customer/services`, `/customer/book`, `/customer/bookings`, `/customer/wallet`, `/customer/subscriptions`, `/customer/emergency`, `/worker`, `/worker/jobs`, `/worker/schedule`, `/worker/earnings`, `/admin`, `/admin/bookings`, `/b2b`): **18/18 OK on phone-360** and **18/18 OK on tablet-768** (`overflowPx=0`, `overflowEls=0`, `multiLineBtns=0`).
- Upgraded `LocationMapPicker.jsx` to Google Maps (`lyrs=m` & `lyrs=y` Satellite toggle + OSM fallback + tap-to-move-pin confirmation), added auto-detect live GPS + Quick Area/City Search in `CustomerAddressSelector.jsx`, and enforced compulsory Contact Name, Contact Phone (10-15 digits), House/Flat/Building, Street/Area, and City across `CustomerAddressSelector.jsx`, `ServiceBookingPage.jsx`, `bookingRoutes.ts`, `bookingService.ts`, `workerRoutes.ts`, and `WorkerJobs.jsx`.
- Implemented real Encrypted Worker ID Card & Live Camera QR Scanner: AES-256-GCM ServeCircle-only QR tokens (`server/src/lib/idCardCrypto.ts`, `GET /api/worker/id-card`, `POST /api/auth/verify-worker-qr`), mandatory post-test worker photo upload (`POST /api/worker/profile/photo` stored in `User.avatarUrl` and shown across `WorkerProfile.jsx`, `WorkerIDCardModal.jsx`, `DashboardNavbar.jsx`, and `bookingRoutes.ts`), and `WorkerVerifyModal.jsx` with live camera `QrScanner`, strict 15-second auto-expiring view window, early Close wipe, and zero demo/mock data.

## Working Plan — Anti-Bypass Trust & Cancellation Safeguards (3 Gaps)
1. **Schema & Config (`server/prisma/schema.prisma`, `configService.ts`)**:
   - Add `arrivedCancelStrikes`, `matchingPriorityPenalty`, `cooldownUntil`, `lastStrikeAt` on `WorkerProfile`, plus `WorkerStrikeLog` model.
   - Add `ServiceWarranty` & `WarrantyClaim` models (reusing `SubscriptionPlan.warrantyDays` / `subscriptionSnapshot.warrantyDays` with `7`–`15` day defaults), `WalletTransactionType.CASHBACK_EARNED`, and `WalletTransaction.pointsDelta`.
   - Extend `MatchingConfig` (strike threshold, window days, cooldown minutes, priority penalty) and `CommercialConfig` (arrival cancel fee `199`, worker share `85%`, warranty default days `7`, damage cover limit `10000`, ServePoints cashback `5%`).
2. **Arrival Cancel Fee & Shared Visiting Fee Helper (`walletService.ts`, `executionService.ts`, `bookingService.ts`, `paymentService.ts`)**:
   - Extract `VISITING_FEE_CANCEL_SUBSTATUSES = ['cancelled_visiting_fee', 'cancelled_arrival_fee']` and reusable `chargeCompulsoryVisitingFee(tx, ...)` helper.
   - Update `cancelBooking`: enforce `WORKER` ownership check, block `IN_PROGRESS` direct cancel for non-Admin, and charge compulsory ₹199 arrival fee (`cancelled_arrival_fee`) when `CUSTOMER` cancels `ARRIVED` booking (offsetting any `paidTotal` first, then wallet balance, then `pendingDue`, crediting 85% = ₹169 to `WorkerEarningLedger`).
   - Update `walletService.ts`, `paymentService.ts`, `executionService.ts` invoice, and `LiveTracking.jsx` to handle both `cancelled_visiting_fee` and `cancelled_arrival_fee`.
3. **Worker ARRIVED-Stage Strike & Cooldown (`bookingService.ts`, `presenceService.ts`, `matchingService.ts`, `adminRoutes.ts`)**:
   - Record `WorkerStrikeLog` (`ARRIVED_CANCEL_NO_OTP`) when `WORKER` cancels in `ARRIVED` state without `otpVerifiedAt`; increment `arrivedCancelStrikes` & `matchingPriorityPenalty`, and apply `cooldownUntil` + `isReadyToGo: false` once threshold is reached.
   - Block FAST/ADVANCE eligibility and `online` duty toggle during active `cooldownUntil`; sort FAST candidates by `(distanceKm + penaltyWeight, -ratingAvg)`.
   - Add Admin strike waive / cooldown clear endpoint.
4. **Warranty, Damage Cover & ServePoints Hook (`warrantyService.ts`, `paymentService.ts`, `bookingRoutes.ts`, `adminRoutes.ts`)**:
   - Idempotently activate `ServiceWarranty` (7–15 days + ₹10,000 Damage Cover) and credit `ServePoints` (5% cashback, `CASHBACK_EARNED`) ONLY when a booking reaches `CLOSED` via in-app `FINAL_SETTLEMENT` or worker-confirmed `CASH_DEMO` with `otpVerifiedAt !== null`.
   - Add `GET /api/bookings/:id/warranty`, `POST /api/bookings/:id/warranty-claim` (free ₹0 `REWORK` or `DAMAGE_COVER`), and Admin claim resolution.
5. **Frontend UI & Verification (`LiveTracking.jsx`, `BookingHistory.jsx`, `CustomerWallet.jsx`, `WorkerJobs.jsx`, `WorkerDashboard.jsx`, `AdminBookings.jsx`)**:
   - Customer: `ARRIVED` cancel ₹199 fee warning modal + `cancelled_arrival_fee` due settlement, in-app Warranty/Damage Cover/ServePoints trust banner, Warranty badge + Claim Rework/Damage modal, `CASHBACK_EARNED` wallet log.
   - Worker: `ARRIVED` cancel strike/cooldown warning modal, live cooldown countdown banner on Dashboard, ₹169 arrival credit visibility.
   - Admin: Worker strike/cooldown diagnostics & Waive button, Warranty Claims management.
   - Verify `tsc`, `vite build`, `prisma migrate dev`, `prisma:seed`, and live API/E2E regression tests.

## Verification & Handoff — Anti-Bypass Trust & Cancellation Safeguards
- Synced PostgreSQL schema with `npx prisma db push` & `npx prisma generate` (`WorkerProfile` strike/cooldown fields, `WorkerStrikeLog`, `ServiceWarranty`, `WarrantyClaim`, `WalletTransactionType.CASHBACK_EARNED`, `WalletTransaction.pointsDelta`).
- Verified `npm --prefix server run build` (`tsc` exited `0`) and `npm --prefix client run build` (`vite build` transformed 699 modules, exited `0`).
- Verified live DB/service execution (`verify_safeguards.ts`, cleaned up synthetic rows afterward):
  - Customer `ARRIVED` cancellation -> `₹199` compulsory arrival fee (`cancelled_arrival_fee`), `₹169` (`85%`) worker ledger credit, and `settlePendingVisitingFeeDue` clearance.
  - Worker `ARRIVED` cancellation without OTP -> `WorkerStrikeLog` + priority penalty + `cooldownUntil` after threshold (`2` strikes) blocking `updateWorkerDutyStatus(..., 'online')` with `403 WORKER_ON_COOLDOWN`, plus `waiveWorkerStrikesAndCooldown`.
  - In-app `CLOSED` booking (`otpVerifiedAt !== null`) -> idempotent `ServiceWarranty` (`15` days + `₹10,000` Damage Cover) + `5%` `ServePoints` (`50` pts `CASHBACK_EARNED`) + `WarrantyClaim` (`REWORK`, `OPEN`).
- Redesigned `client/src/pages/customer/CustomerDashboard.jsx`: removed `Express Booking` and `Quick Book`, placed compact `Service Overview` ("Here's what's happening with your services") and `Upcoming Bookings` side-by-side, and added an Express-Booking-card-sized `Service Categories` grid backed by live `/api/catalog/services` with an inline expandable services panel on category click (`vite build`: 699 modules, exited 0).
- Updated all 110 + 4 services in `servicesCatalog.json`, `services_en.json`, `services_hi.json`, `services_gu.json`, and `seedCatalogData.ts` to natural everyday Indian English/Hindi/Gujarati names and re-seeded PostgreSQL (`114` catalog items).
- Overhauled `client/src/pages/customer/BrowseServices.jsx` + `client/src/utils/serviceSearch.js`: removed Category Directories and AI branding, kept `Custom Diagnostic & Smart Features` + `Super Saver Combo Bundles`, and added a forgiving EN/HI/GU + Hinglish/Gujarati synonym search returning live clickable service cards (`vite build`: 700 modules, `tsc`: 0 errors).
- Fixed `.dash-hamburger-btn` visibility in `client/src/components/DashboardNavbar.css` (`display: none` was overridden by `.dash-icon-btn` `display: flex` on desktop `>= 1024px`); added `.dash-icon-btn.dash-hamburger-btn` specificity so the menu button is hidden on desktop/laptop (`>= 1024px`) where the sidebar is visible and shown only on phone & tablet (`<= 1023px`) (`vite build`: 701 modules, exited 0).

---

## Working Plan — Enterprise UI/UX Harmonization, Skeletons & 3-Device Responsive Mastery

### 1. Complete Role, Menu & Page Inventory (Zero Feature Loss)

1. **Public & Auth (`Public`, unauthenticated / entry)**
   - **Navigation (`Navbar.jsx`)**: ServeCircle Brand Logo (`/`), `LanguageToggle` (`EN / HI / GU`), Sign Up / Create Account (`/register`), Login (`/login`), Worker Onboarding CTA (`/worker-register`).
   - **Pages (`App.jsx`)**:
     - `/` (`LandingPage`)
     - `/login` (`LoginPage`), `/register` (`RegisterPage`), `/worker-register` (`WorkerRegister`)
     - `/verify-worker` & `/verify/worker/:workerIdCode` (`SecureWorkerVerification` public QR shield check)
2. **Customer Panel (`/customer/*`)**
   - **Top Bar (`customerTopNavLinks` in `DashboardNavbar.jsx`)**: Home (`/customer`), Browse (`/customer/browse`), General Services (`/customer/general-services` + sub-hubs), Emergency SOS (`/customer/emergency`), Events (`/customer/events`), Relocation (`/customer/relocation`), Food & Kitchen (`/customer/food-kitchen`), Travel & Commute (`/customer/travel`), Pet Services (`/customer/pets`), Society Management (`/customer/society`), Health & Wellness (`/customer/health`). Plus Global Search (`GlobalServiceSearch` / `MobileSearchOverlay`), Address Selector (`CustomerAddressSelector`), Language Toggle, Notifications Dropdown/Sheet, and Profile Avatar Menu (`My Home`, `Bookings`, `Wallet`, `Subscriptions`, `Reviews`, `HomeFixr Warranty`, `Video Consultation`, `Group Booking`, `Trust & Safety`, `Logout`).
   - **Contextual Desktop Category Sidebar (`GeneralServicesSidebar` on `GENERAL_SERVICES_ROUTES`)**: General Services category & sub-hub filter links on `>= 1024px`.
   - **Phone Bottom Nav (`CustomerBottomNav` <= 639px)**: Primary 5-slot thumb bar (`Home`, `Browse`, `General`, `Bookings`/`Track`, `Menu` drawer access to all categories + secondary customer pages).
   - **All Pages**:
     - Core: `/customer` (`CustomerDashboard`), `/customer/browse` (`BrowseServices`), `/customer/service/:id` (`ServiceDetail`), `/customer/book` (`ServiceBookingPage`), `/customer/tracking/:bookingId` (`LiveTracking`), `/customer/history` (`BookingHistory`), `/customer/review/:bookingId` (`PostServiceReview`)
     - Account & Protection: `/customer/wallet` (`CustomerWallet`), `/customer/subscriptions` (`CustomerSubscriptions`), `/customer/reviews` (`CustomerReviews`), `/customer/my-home` (`MyHomeDashboard`), `/customer/warranty` (`HomeFixrWarranty`), `/customer/video-consult` (`VideoConsultation`), `/customer/group-booking` (`GroupBooking`), `/customer/trust-safety` (`TrustSafety`)
     - Category Hubs (`GENERAL_SERVICES_ROUTES` + Specialty Hubs): `/customer/general-services` (`GeneralServicesPage`), `/customer/category/:slug` (`CategoryHub`), `/customer/home-repairs` (`HomeRepairsHub`), `/customer/cleaning-hygiene` (`CleaningHygieneHub`), `/customer/vehicle-services` (`VehicleServicesHub`), `/customer/emergency` (`EmergencyHub`), `/customer/events` (`EventsHub`), `/customer/relocation` (`RelocationHub`), `/customer/food-kitchen` (`FoodKitchenHub`), `/customer/travel` (`TravelCommuteHub`), `/customer/pets` (`PetHub`), `/customer/society` (`SocietyManagementHub`), `/customer/health` (`HealthWellnessHub`) + Premium Flow routes where linked.
3. **Worker Panel (`/worker/*`)**
   - **Desktop Persistent Sidebar (`sidebarConfig.worker` + `SPECIALIZED_NAV_MAP`)**: Overview (`/worker`), Live Jobs & Radar (`/worker/jobs`), Schedule (`/worker/schedule`), Earnings & Ledger (`/worker/earnings`), Profile & Verification (`/worker/profile`), Training Academy (`/worker/training`), Become a Pro Hub (`/worker/become-a-pro`), plus dynamic Specialized Cockpit links unlocked per pro badge (Events, Food & Kitchen, Health & Wellness, Pet Services, Relocation, Society Management, Travel).
   - **Top Bar**: Duty Online/Offline Toggle, Notifications, Profile & Account Controls.
   - **All Pages**: `/worker` (`WorkerDashboard`), `/worker/jobs` (`WorkerJobs`), `/worker/schedule` (`WorkerSchedule`), `/worker/earnings` (`WorkerEarnings`), `/worker/profile` (`WorkerProfile`), `/worker/training` (`WorkerTraining`), `/worker/become-a-pro` (`BecomeAProHub`), and specialized cockpits (`/worker/events`, `/worker/food-kitchen`, `/worker/health-wellness`, `/worker/pet-services`, `/worker/relocation`, `/worker/society-management`, `/worker/travel`) guarded by `WorkerAccessGuard`.
4. **Admin Panel (`/admin/*`)**
   - **Desktop Persistent Sidebar (`sidebarConfig.admin`)**: Control Overview (`/admin`), Bookings & Dispatch (`/admin/bookings`), Worker Verification (`/admin/workers`), Analytics (`/admin/analytics`), Coupons & Promos (`/admin/coupons`), Complaints & Disputes (`/admin/complaints`), Partners & Operations (`/admin/partners`), Push Notifications (`/admin/notifications`), B2B Overview (`/admin/b2b`).
   - **All Pages**: `/admin` (`AdminDashboard`), `/admin/bookings` (`AdminBookings`), `/admin/workers` (`WorkerVerification`), `/admin/analytics` (`AdminAnalytics`), `/admin/coupons` (`AdminCoupons`), `/admin/complaints` (`AdminComplaints`), `/admin/partners` (`AdminPartners`), `/admin/notifications` (`AdminNotifications`), `/admin/b2b` (`B2BDashboard`).
5. **B2B Client Panel (`/b2b/*`)**
   - **Desktop Persistent Sidebar (`sidebarConfig.b2b`)**: Overview (`/b2b`), Active Services (`/b2b/services`), Contracts & SLAs (`/b2b/contracts`), Service History (`/b2b/history`), Locations & Sites (`/b2b/locations`), Invoices & Billing (`/b2b/invoices`), Dedicated Support (`/b2b/support`).
   - **All Pages**: `/b2b` (`B2BClientDashboard`), `/b2b/services` (`B2BClientServices`), `/b2b/contracts` (`B2BClientContracts`), `/b2b/history` (`B2BClientHistory`), `/b2b/locations` (`B2BClientLocations`), `/b2b/invoices` (`B2BClientInvoices`), `/b2b/support` (`B2BClientSupport`).

---

### 2. Three-Device Ergonomic & Layout Architecture

| Layer / Element | Phone (`360px - 639px`) | Tablet (`640px - 1023px`) | Laptop / Desktop (`>= 1024px`) — **Unchanged Placements** |
| :--- | :--- | :--- | :--- |
| **Top Navbar (`60-64px`)** | Single-row compact header: Hamburger menu button, clean ServeCircle mark + wordmark, quick Search trigger (`.dash-search-trigger` -> `MobileSearchOverlay`), Notifications badge, Profile avatar. No cramped horizontal pill overflow. | Compact header with Hamburger/Rail expand, crisp horizontal nav pills using short labels (`.customer-top-nav-label-short`) at `640-859px` and full labels at `>= 860px`, Search bar/trigger, Address chip, Notifications & Profile. | Exact existing placement: ServeCircle Logo, Customer Top Nav Pills / Search Bar / Address Selector / Language / Notifications / Profile Dropdown. |
| **Sidebar / Navigation Rail** | Full-height off-canvas accessible Drawer (`#sc-sidebar-drawer`) opened via Hamburger or Bottom Nav "Menu". On Customer, holds **all** Account & Service pages + General Categories so zero pages are buried. | **Customer**: Slim scrollable top nav + accessible Drawer for all Account & Category links. **Worker / Admin / B2B**: Slim `76px` **Navigation Rail** (icon + centered micro-label + tooltip/active indicator) + expandable Drawer for full text labels & specialized cockpits. | Exact existing persistent sidebar (`248px`) for `worker`/`admin`/`b2b`, and contextual `GeneralServicesSidebar` on `GENERAL_SERVICES_ROUTES` for `customer`. |
| **Phone Thumb Bottom Nav** | Fixed frosted-glass 5-slot Bottom Nav (`>= 44px` targets, safe-area inset aware): **Customer** (`Home`, `Browse`, `General`, `Bookings`, `Menu`), **Worker** (`Overview`, `Jobs`, `Schedule`, `Earnings`, `Menu`), **Admin** (`Overview`, `Bookings`, `Workers`, `Analytics`, `Menu`), **B2B** (`Overview`, `Services`, `Contracts`, `Invoices`, `Menu`). `.dashboard-content` always reserves bottom-nav + FAB clearance (`calc(var(--bottom-nav-height) + var(--safe-bottom) + 84px)`). | Hidden (Navigation Rail / Top Bar handles navigation cleanly without eating vertical viewport). | Hidden. |
| **Cards, KPIs & Specialty Hubs** | `2-column` compact grid (`grid-template-columns: repeat(2, minmax(0, 1fr))`) for service catalog cards & KPI stats; `1-column` stacked cards for wide detail forms, worker cockpits (`380px 1fr` -> `1fr`), booking split panes, and B2B contracts. Zero text clipping or squished buttons. | `3-column` service catalog & hub cards (`repeat(3, minmax(0, 1fr))`), `2-column` KPI stats & form pairs, vertical stack (`1fr`) for dense side-by-side cockpits (`< 960px` collapses `380px 1fr` cleanly). | Exact balanced multi-column grids (`3-4` cols on catalog cards, sticky summary/cart sidebars, `380px 1fr` worker cockpits, capped container width). |
| **Tables & Modals** | `.sc-table-scroll` horizontal wrapper with subtle scroll edge + card-style stacked/scrollable expansion panels (replacing wide `<td colSpan={9}>` overflow in `AdminBookings`). Modals & drawers render as ergonomic **bottom sheets** (`border-radius: 20px 20px 0 0`). | `.sc-table-scroll` smooth horizontal table container + centered crisp dialogs (`max-width: min(680px, 94vw)`). | Full spacious enterprise tables & centered glass modals with backdrop blur. |

---

### 3. Design System, Animations, Skeletons & Clutter Cleanup

1. **Token & CSS Cascade Harmonization (`design-system.css`, `index.css`, `ui-improvements.css`, `responsive.css`, `CustomerPages.css`)**
   - Standardize spacing (`4px / 8px` rhythm), card border radius (`20px` desktop, `16px` mobile), single cohesive `.glass` vs `.card` border/shadow hierarchy, `font-variant-numeric: tabular-nums` on prices/KPIs/timers, and `$44\times44\text{px}$` mobile interactive targets.
   - Replace conflicting minified `!important` rules in `ui-improvements.css` and remove `CustomerPages.css` `.dashboard-content { padding: 16px !important; }` & `.services-grid { 1fr }` overrides that break mobile bottom-nav clearance and 2-column service grids.
   - Add crisp GPU-composited hover micro-interactions (`transform: translateY(-2px)` + refined shadow/border elevation with `cubic-bezier(0.22, 1, 0.36, 1)`) and smooth staggered entry (`@media (prefers-reduced-motion: reduce)` compliant).
2. **Structural Loading Skeletons & Fixed Keyframes (`LoadingScreen.jsx`, `components/ui/Skeleton.jsx`, `design-system.css`)**
   - Define missing `@keyframes scSpin` and refined subtle shimmer `@keyframes scShimmer` in CSS so `LoadingScreen.jsx` and skeletons animate smoothly with zero layout shift.
   - Build reusable structural skeleton presets in `Skeleton.jsx`: `SkeletonStatRow`, `SkeletonCardGrid`, `SkeletonList`, `SkeletonTable`, `SkeletonDashboard`, `SkeletonSplitView` — replacing raw `"Loading..."` strings across Customer, Worker, Admin, and B2B views.
3. **Remove Unnecessary Text & Flashing Noise (Preserving 100% Real Functionality)**
   - Calm infinite pulsing/blinking widgets (`CallMeBackWidget.jsx`, `WorkerCallWidget.jsx`, `.cs-hero-pulse`) to tasteful static status dots or gentle hover elevation (and fix `WorkerCallWidget` z-index alignment).
   - Remove internal developer/demo boilerplate strings from user UI (`DEMO SUBSCRIPTION CONFIG (PostgreSQL Backed)`, `Live PostgreSQL`, `Loading ... from PostgreSQL...`, `(Demo)`, `Try AI Concierge Search`, etc.) while retaining every functional control, subscription plan, wallet balance, and diagnostic action.
   - Add clean `EmptyState` cards where lists render blank (e.g., `B2BClientDashboard.jsx`).

---

### 4. Verification Plan
1. Run `npm --prefix client run build` and server/type checks (`npx tsc --noEmit` where configured) verifying zero errors.
2. Execute automated headless Chrome CDP viewport & interaction audit against live `http://localhost:5173` across **Phone (`360x800`)**, **Tablet (`768x1024`)**, and **Laptop/Desktop (`1280x800` / `1440x900`)** covering Public, Customer, Worker, Admin, and B2B routes: verify `0px` horizontal scroll overflow, zero overlapping/occluded controls above bottom nav, crisp nav labels & drawers/rails, >= 44px phone tap targets, working search overlay, and zero console/runtime errors.
3. Append verified outcomes to the Handoff Journal in `PROJECT_BRAIN/brain.md`.

### Handoff Journal — 3-Device Responsive UI/UX Overhaul, Skeletons & Shell Polish
- **Design System & CSS Architecture (`client/src/styles/design-system.css`, `ui-improvements.css`, `responsive.css`, `CustomerPages.css`, `WorkerPages.css`, `B2BPages.css`)**:
  - Replaced minified `!important` band-aid overrides in `ui-improvements.css` with unified v4.2 tokens (`4px/8px` rhythm, `18px/12px/8px` radii, calm spring hover elevation `cubic-bezier(0.22, 1, 0.36, 1)`), defined `@keyframes scSpin` / `scPulse` / `modalPop` / shimmer `.skeleton`, and preserved icon-padded search inputs & glass cards.
  - Fixed `CustomerPages.css` mobile padding conflict that had overridden bottom-nav clearance in `DashboardLayout.css` and `.services-grid` 2-col phone cards, calmed `.cs-hero-pulse`, and added sky-blue gradient fallback background on `.sc-cat-card-img`.
  - Fixed `WorkerPages.css` `[style*="rgb(255, 255, 255)"]` attribute selector bug (which matched white text inside hero cards/active buttons) and added white contrast enforcement on `.worker-page .worker-hero-card h1..h3`.
  - Added 2x2 phone KPI grid styling in `B2BPages.css` and universal `.sc-cockpit-grid`, `.sc-split-aside`, `.sc-responsive-2col`, `.sc-responsive-3col`, `.sc-stats-4`, `.sc-auto-grid-wide`, `.sc-overview-mini-stats`, `.sc-pay-modes`, `.sc-tracking-stepper`, `.sc-video-stage`, and `.sc-detail-expansion` primitives in `responsive.css`.
- **3-Device Shell & Navigation (`DashboardLayout.jsx`, `DashboardLayout.css`, `DashboardNavbar.jsx`, `DashboardNavbar.css`, `Sidebar.jsx`, `Sidebar.css`, `WorkerDutySwitch.jsx`, `CallMeBackWidget.jsx`, `WorkerCallWidget.jsx`)**:
  - Preserved exact Laptop/Desktop (`>= 1024px`) persistent sidebars and top bars across Customer, Worker, Admin, and B2B.
  - Added `84px` wrapped-label **Tablet Navigation Rail (`640–1023px`)** for Worker, Admin, and B2B + expandable full drawer; fixed Customer tablet short top-nav labels (`640–959px`) with compact `[Avatar]` profile trigger (`640–859px`) so all 5 primary customer navigation pills fit cleanly without clipping.
  - Enabled universal Customer off-canvas Drawer (`< 1024px`) containing all 10 Customer Account pages, 8 Specialty Hubs, and General Services categories; wired `.dash-search-trigger` (`onOpenSearch`) in `DashboardNavbar.jsx` to `MobileSearchOverlay`; compact `360px` phone navbar & 5-slot thumb `PanelBottomNav` for Worker/Admin/B2B; fixed `WorkerCallWidget` & `CallMeBackWidget` floating clearances above bottom nav across all panels and removed distracting infinite pulse rings.
- **Structural Skeletons, Page Grid Refactors & Clutter Cleanup**:
  - Added `SkeletonStatRow`, `SkeletonCardGrid`, `SkeletonList`, `SkeletonTable`, `SkeletonDashboard`, and `SkeletonDetail` in `client/src/components/ui/Skeleton.jsx` and replaced plain `"Loading..."` strings across Customer, Worker, Admin, and `WorkerRegister` pages.
  - Refactored fixed inline split grids (`'380px 1fr'` across all 7 Worker Cockpits, `BecomeAProHub`, `EventsHub`, `GroupBooking`, `HomeFixrWarranty`, `MyHomeDashboard`, `TrustSafety`, `VideoConsultation`, `LiveTracking`, `ServiceBookingPage`, `SecureWorkerVerification`, `Food/Pet/TravelPremiumFlow`, wide `minmax(3xxpx, 1fr)` hubs/B2B views, sticky `AdminBookings` diagnostic expansion row) and added clean `EmptyState` cards in `B2BClientDashboard.jsx` while removing internal PostgreSQL/Demo/AI Concierge developer strings.
- **Verification**:
  - `npm --prefix server run build` (`tsc`) exited `0`.
  - `npm --prefix client run build` (`vite build`, 701 modules) exited `0`.
  - Headless Chrome CDP multi-viewport verification across `360x800` (Phone), `768x1024` (Tablet), and `1280x800` (Laptop/Desktop) covering all 49 routes (Public/Auth, Customer, Worker, Admin, B2B) passed **147 / 147 checks** with **0 failed routes**, **0px horizontal/navbar overflow**, verified interactive Phone Customer Drawer & Search Overlay, verified 84px Tablet Rail + Worker Duty Switch contrast/wrapping, and **0 runtime console exceptions**.
- **Smooth Card & Zoom Hover Polish (`CustomerDashboard.jsx`, `design-system.css`, `ui-improvements.css`)**:
  - Updated `Service Overview` and `Upcoming Bookings` outer (`24px` frosted glass) and inner cards (`16px` smooth tiles without dashed borders) with `.sc-smooth-zoom` matching the rest of the Customer Dashboard.
  - Replaced hover border/color darkening across cards, buttons, pagination, and sidebar links with pure smooth `transform: scale(...)` zoom-in/zoom-out (`0.35s–0.4s cubic-bezier(0.22, 1, 0.36, 1)`) keeping text and surface colors unchanged.
  - Re-verified with `npm --prefix client run build` (`vite build` 701 modules, exited 0) and full CDP audit (**147 / 147 passed**, **0 failed routes**, **0 console errors**).

---

## Working Plan — Full-Stack B2B System, Market-Ready Booking Form & Admin Dispatch
1. **Database Schema & Seed (`server/prisma/schema.prisma`, `server/prisma/seed.ts`)**:
   - Add `B2BOrganization`, `B2BLocation`, `B2BContract`, `B2BWorkOrder`, `B2BWorkOrderAssignment`, `B2BInvoice`, `B2BSupportTicket`, and `B2BTeamMember` models linked to `User` and `WorkerProfile`.
   - Seed initial organization (`Green Valley Cooperative Housing Society`), towers/blocks, sample active AMC, and initial data for `b2b@gmail.com` and `b2b@servecircle.in`.
   - Run `npx prisma db push` (or `prisma migrate`) & `prisma generate`.
2. **Backend B2B APIs & Realtime (`server/src/services/b2bService.ts`, `server/src/routes/b2bRoutes.ts`, `server/src/routes/adminRoutes.ts`, `server/src/routes/workerRoutes.ts`, `server/src/app.ts`)**:
   - **B2B Client (`/api/b2b/*`, authenticated `UserRole.B2B`)**:
     - `GET /api/b2b/overview` (org profile, KPIs, recent orders/contracts)
     - `GET/POST/PATCH/DELETE /api/b2b/locations` & `/api/b2b/team`
     - `GET/POST /api/b2b/contracts` (creates `PENDING_APPROVAL` contract request + notifies `admin:ops`)
     - `GET/POST /api/b2b/work-orders` (validates real-market fields: org name, contact name, 10-digit phone, optional alternate phone, site address/pincode, GSTIN, engagement type, crew size, date, shift, urgency, access instructions; computes subtotal + 18% GST; notifies `admin:ops` in DB + Socket.IO!)
     - `GET /api/b2b/invoices` & `POST /api/b2b/invoices/:id/pay`
     - `GET/POST /api/b2b/support`
   - **Admin B2B Hub (`/api/admin/b2b/*`, authenticated `UserRole.ADMIN`)**:
     - `GET /api/admin/b2b/overview` (all orgs, work orders with full client phone/address/GSTIN/instructions, contracts, support tickets, invoices, eligible verified workers)
     - `PATCH /api/admin/b2b/contracts/:id` (approve/activate/pause/reject with SLA & monthly rate)
     - `POST /api/admin/b2b/work-orders/:id/assign` (assign 1 or more verified `WorkerProfile` records, emit `b2b:job_assigned` via Socket.IO + DB notification to workers & B2B client)
     - `PATCH /api/admin/b2b/support/:id` (reply & resolve B2B tickets)
     - `PATCH /api/admin/b2b/invoices/:id` (mark paid/verified)
   - **Worker Panel B2B Integration (`/api/worker/b2b-jobs` & `PATCH /api/worker/b2b-jobs/:assignmentId/status`)**:
     - Workers view assigned B2B site jobs (with Society/Org name, full site address, POC name & clickable phone, shift, crew count, access notes) and update status (`ACCEPTED -> EN_ROUTE -> ARRIVED -> IN_PROGRESS -> COMPLETED`), triggering automatic `B2BInvoice` generation + `WorkerEarningLedger` credit on completion!
3. **Market-Ready B2B Booking Form UI & All Frontend Pages (`client/src/utils/b2bApi.js`, `B2BPages.css`, `B2BClientServices.jsx`, `B2BBooking.jsx`, `B2BClientDashboard.jsx`, `B2BClientContracts.jsx`, `B2BClientHistory.jsx`, `B2BClientLocations.jsx`, `B2BClientInvoices.jsx`, `B2BClientSupport.jsx`, `B2BDashboard.jsx`, `B2BContracts.jsx`, `B2BLocations.jsx`, `B2BTeam.jsx`, `B2BInvoices.jsx`, `WorkerJobs.jsx`)**:
   - Fix `.b2b-modal-overlay` / `.b2b-modal-content` in `B2BPages.css` so the booking modal locks cleanly inside the viewport (`max-height: 90dvh`, scrollable body, fixed header/footer CTA bar, responsive 2-col on laptop/tablet and 1-col on phone) with zero clipping or overflow.
   - Add full real-market B2B intake fields (Organization Name, GSTIN, Site Location/Tower + Full Street Address & Pincode, Site Contact Person Name, `+91` Primary Phone & Alternate Phone, Engagement Type, Crew Size stepper, Date, Shift Timing, Urgency, Gate/PPE Instructions, Live Base + 18% GST breakdown) in both `B2BClientServices.jsx` and `B2BBooking.jsx`.
   - Connect all `/b2b/*` client pages, `/admin/b2b/*` admin pages (showing full client contact & phone details + worker assignment UI), and `/worker/jobs` B2B jobs section to live PostgreSQL + Socket.IO!
4. **Verification**:
   - Run `tsc`, `vite build`, and live end-to-end verification (B2B Client books with real details & phone -> Admin receives request & assigns Worker -> Worker executes & completes -> Invoice generated & visible across B2B/Admin -> Phone/Tablet/Desktop UI check of B2B booking modal & Admin view).

### Handoff Journal — Full-Stack B2B System Verification
- Added 8 B2B PostgreSQL models (`B2BOrganization`, `B2BLocation`, `B2BContract`, `B2BWorkOrder`, `B2BWorkOrderAssignment`, `B2BInvoice`, `B2BSupportTicket`, `B2BTeamMember`) in `server/prisma/schema.prisma`, synced DB with `npx prisma db push`, generated Prisma client, and seeded `Green Valley Cooperative Housing Society` + 4 towers + team + sample AMC in `server/prisma/seed.ts`.
- Built `server/src/services/b2bService.ts`, `server/src/routes/b2bRoutes.ts` (`/api/b2b/*`), Admin B2B routes in `server/src/routes/adminRoutes.ts` (`/api/admin/b2b/*`), and Worker B2B assignment endpoints in `server/src/routes/workerRoutes.ts` (`/api/worker/b2b-jobs/*`) with real-time Socket.IO & DB notifications.
- Fixed B2B booking modal viewport fitting (`max-height: 90dvh/92dvh`, sticky header/footer, scrollable form body, portaled to `document.body`, high-contrast inputs) in `B2BPages.css` and `B2BClientServices.jsx` with market-ready fields (Organization Name, GSTIN, POC Name, 10-digit Phone, Alternate Phone, Tower/Site Address/Pincode, Engagement Type, Workers Headcount, Date/Shift/Urgency, Gate/PPE Notes, and Base + 18% GST breakdown).
- Connected all B2B Client (`/b2b/*`), Admin B2B (`/admin/b2b/*`), and Worker (`/worker/jobs`) pages to live PostgreSQL + Socket.IO APIs via `client/src/utils/b2bApi.js`.
- Verified `npm --prefix server run build` (`tsc` exited `0`), `npm --prefix client run build` (`vite build` 701 modules, exited `0`), and live E2E + multi-viewport CDP suite (`verify_b2b_e2e.mjs`): B2B Work Order (`WO-593743`, `₹5,310` incl. 18% GST, POC `9898123456`) -> Admin visible + worker assignment -> Worker `ACCEPTED -> EN_ROUTE -> ARRIVED -> IN_PROGRESS -> COMPLETED` -> Auto GST invoice (`INV-B2B-662006`) settled (`PAID`), plus `0px` overflow & viewport-fit modal verified on Phone (`360x800`) and Desktop (`1280x800`).

### Handoff Journal — Platform Rules, Hygiene, Safety & Privacy Policy Page
- Created `client/src/pages/PoliciesPage.jsx` covering Indian-market Rules, Junior 5-Job Mandatory Mentorship Rule (with Senior), Worker Hygiene & Conduct, Customer Etiquette & ₹199 Visiting Fee Policy, Accident/Injury & ₹10,000 HomeFixr Damage Cover, B2B Society Gate/GST norms, and India DPDP-aligned Privacy Policy.
- Registered `/policies` and `/privacy-policy` in `client/src/App.jsx`, added footer link on `LoginPage.jsx`, added `Rules, Hygiene & Privacy` across all roles in `DashboardNavbar.jsx` profile menu, and linked in `WorkerProfile.jsx`.

---

### Handoff Journal — B2B Service Photos & Authoritative Price Engine
- **Canonical Backend B2B Catalog & Price Engine (`server/src/services/b2bCatalog.ts`, `b2bService.ts`, `b2bRoutes.ts`)**:
  - Added canonical catalog of all 8 B2B categories (`cleaning`, `pest`, `maintenance`, `ac`, `security`, `garden`, `common`, `waste`) and all 35 B2B rate-card SKUs (`c1..w3`) with explicit `baseRateInr`, `includedWorkers`, `perExtraWorkerInr`, `rateUnit` (`VISIT | MONTHLY | ANNUAL`), `durationLabel`, and `defaultCrewLabel`.
  - Implemented `calculateB2BPriceQuote` accounting for base crew package, per-extra-worker increments, smaller-crew proportional floor (`>= 75%`), engagement tenure bundles (`MONTHLY_AMC` 4 visits w/ 15% savings, `QUARTERLY_AMC` 12 visits w/ 20% savings, monthly retainers w/ 10% quarterly savings), urgency surcharge (`HIGH_PRIORITY +15%`, `EMERGENCY +25%`), shift surcharge (`Night Shift +15%`, `Full Day +20%` on visit SKUs), 5% active org AMC member discount (`hasActiveAmc`), taxable floor (`>= ₹500`), and 18% GST.
  - Added `GET /api/b2b/catalog` and `POST /api/b2b/price-quote` in `b2bRoutes.ts`; updated `createB2BWorkOrder` to ignore client-tampered `basePriceInr` and persist authoritative server-computed totals + `priceBreakdown`; updated `assignWorkersToWorkOrder` to read commission config via `getCommercialConfig()` instead of hardcoded `0.75`.
- **Service Photos, Shared Client Utility & B2B Portal UI (`serviceImages.js`, `b2bPricing.js`, `b2bApi.js`, `B2BPages.css`, `B2BClientServices.jsx`, `B2BBooking.jsx`, `B2BClientContracts.jsx`)**:
  - Added `B2B_CATEGORY_IMAGES` (all 8 categories) and `B2B_SERVICE_IMAGES` (all 35 `c1..w3` items) with `getB2BCategoryImage`, `getB2BServiceImage`, and `B2B_IMAGE_FALLBACK` in `client/src/utils/serviceImages.js`.
  - Created shared `client/src/utils/b2bPricing.js` mirroring server formulas (`calculateB2BPriceQuote`, `calculateB2BContractQuote`) and added `fetchB2BCatalogApi` / `quoteB2BWorkOrderApi` in `client/src/utils/b2bApi.js`.
  - Upgraded `B2BClientServices.jsx` with 16:9 photos + rate-unit/duration badges on all 8 category cards and 35 service cards, thumbnail header & live itemized breakdown synced with `/api/b2b/price-quote` inside the booking modal, and confirmation card photo + GST breakdown.
  - Upgraded `B2BBooking.jsx` with grouped catalog service picker + custom scope mode (min ₹1,200 floor), live preview photo, urgency/engagement/shift selectors, and full itemized price breakdown, removing the raw editable price bypass.
  - Upgraded `B2BClientContracts.jsx` contract request modal with live crew/category benchmark rate & monthly + GST commercial estimator.
- **Verification**:
  - `npm --prefix server run build` (`tsc`) exited `0`.
  - `npm --prefix client run build` (`vite build`, 704 modules) exited `0`.
  - Live HTTP E2E verification against `dist/app.js` + PostgreSQL (`b2b@gmail.com`) confirmed `8` categories, `35` services, `8` category photos, `35` service photos, exact client-server quote parity (`₹29,729` incl. 18% GST & 5% active AMC discount), tamper rejection when sending `basePriceInr: 1` (persisted authoritative `₹6,235` + `₹1,122` GST = `₹7,357`, cleaned up test record afterward), and live dev server on port `5000` returned `200` on `GET /api/b2b/catalog`.
- **Dedicated Rate Card & Price Simulator Page (`B2BRateCard.jsx`, `B2BBooking.jsx`, `Sidebar.jsx`, `App.jsx`, `i18n/*`)**:
  - Created `client/src/pages/b2b/B2BRateCard.jsx` (`/b2b/rate-card`) with interactive B2B Price Engine simulator (35 SKUs, crew stepper, engagement bundle pills, urgency/shift toggles, Active AMC `-5%` preview toggle synced with `/api/b2b/price-quote`) + searchable category-filtered 35-card photo catalog (`Simulate Price` / `Book Now`).
  - Wired `/b2b/rate-card` and `/b2b/booking` into `Sidebar.jsx` (with `en.js`, `gu.js`, `hi.js` translations) and `App.jsx`, and upgraded `B2BBooking.jsx` to accept `route.state` pre-fills from the Rate Card Simulator.
  - Re-verified `npm --prefix client run build` (`vite build`).

---

### Working Plan — Interactive All-Buttons Overhaul for 7 Specialized Worker Operation Pages
1. **Shared Hook & Toolbar (`client/src/pages/worker/useSpecializedJobs.js`, `SpecializedJobToolbar.jsx`)**:
   - Fix `advanceStage` off-by-one bug (Stage 1 -> Stage 2 -> Stage 3 active -> Complete), wire live backend stage lifecycle (`EN_ROUTE -> ARRIVED -> verify-otp -> IN_PROGRESS -> COMPLETED`) + `PATCH /api/worker/bookings/:id/workflow` persistence, add `localStorage` persistence for preview jobs + checklists + `resetDemoJobs` + clickable stage stepper pills.
   - Fix `toggleChecklist` so boolean `sent` flags (Pet daily video logs) and arrays (`students`, `passengers`, `timeline`, `transitWaypoints`, `menuItems`, `inventoryList`, `vehicleRoster`) update cleanly.
   - Add `SpecializedJobToolbar.jsx` for live Start OTP entry/verification, proof upload (`BEFORE_SERVICE`/`AFTER_SERVICE`), and Demo Reset/Reopen controls.
2. **Fix Checklist Double-Fire & Upgrade All 7 Pages**:
   - Remove duplicate `onClick` on `<label>` wrapping `<input type="checkbox">` across all 7 files (`WorkerTravel.jsx`, `WorkerFood.jsx`, `WorkerPetServices.jsx`, `WorkerHealthWellness.jsx`, `WorkerSocietyManagement.jsx`, `WorkerRelocation.jsx`, `WorkerEvents.jsx`) so every checkbox toggles reliably in 1 click.
   - Make every domain panel interactive (`School Commute` batch/individual student boarding, `Airport` placard highlight, `Outstation` editable odometer + halts, `Carpool` passenger boarding, `Food` menu batch ready + cake confirmation, `Pet` daily WhatsApp video log upload + care notes, `Health` editable BP/Pulse/SpO2/Temp vitals logger, `Society` MyGate Check-In + Parking bay wash batch toggle, `Relocation` clickable highway waypoints + editable scrap weights + UPI salvage confirmation, `Events` clickable Run-of-Show cue timeline progression).
3. **Verification**:
   - Verify `npm --prefix client run build`, `npm --prefix server run build`, live interactive DOM verification across all 7 routes, and update Handoff Journal.

### Handoff Journal — All 7 Specialized Worker Operation Pages Interactive
- **Core Hook & Live Sync (`client/src/pages/worker/useSpecializedJobs.js`, `SpecializedJobToolbar.jsx`)**:
  - Fixed `advanceStage` Stage 2 -> Stage 3 premature completion bug, wired live backend progression (`EN_ROUTE -> ARRIVED -> verify-otp -> COMPLETED`) and `PATCH /api/worker/bookings/:id/workflow` state sync, stabilized `categoryAliases` / `defaultJobs` / `normalizeIncomingBooking` refs so `syncJobs` never loops on state changes, and added `localStorage` persistence + `jumpToStage` + `reopenJob` + `resetDemoJobs`.
  - Fixed `toggleChecklist` so boolean `sent` flags (`dailyLogs`), `done` (`menuItems`), `packed` (`inventoryList`), `washed` (`vehicleRoster`), and status cycles (`students`, `passengers`, `transitWaypoints`, `timeline`) toggle properly.
  - Added `<SpecializedJobToolbar />` providing Start OTP input/verify, Before/After proof photo upload, and `Reopen Job` / `Reset Preview` actions.
- **All 7 Domain Pages (`WorkerTravel.jsx`, `WorkerFood.jsx`, `WorkerPetServices.jsx`, `WorkerHealthWellness.jsx`, `WorkerSocietyManagement.jsx`, `WorkerRelocation.jsx`, `WorkerEvents.jsx`)**:
  - Removed double-fire `onClick` on `<label>` wrapping checkboxes across all 7 pages, wired `onChange` directly on `<input type="checkbox">`, made all 3-stage stepper pills clickable, fixed empty-tab reset buttons, and added domain controls (`Advance All Students`, clickable airport placard/gate standby, editable odometer & clickable halts, luxury walk-around confirmation, clickable carpool riders, `Mark All Ready` menu dishes, cake cold-box seal, chimney airflow signoff, `Send Video` / `Send All Pending` + custom care log input, editable BP/Pulse/SpO2/Temp vitals & `Save Vitals Reading`, `Verify Gate Check-In` & `Mark All Cleaned`, `Mark All Packed`, clickable highway waypoints, +/- scrap weights, `Advance Next Cue` & clickable cues).
- **Verification**:
  - `npm --prefix client run build` (`vite build`) passed cleanly.
  - Headless Chrome CDP E2E interactive audit against `http://localhost:5173` + live API passed **7/7 pages** (`/worker/travel-commute`, `/worker/food-kitchen`, `/worker/pet-services`, `/worker/health-wellness`, `/worker/society-management`, `/worker/relocation`, `/worker/events`) verifying 1-click checkbox toggling, full 3-stage progression + completion + reopen, domain-specific button actions (`Send Video` -> `Sent ✓`, `Verify Gate Check-In`, `Save Vitals Reading`, etc.), `0px` horizontal overflow, and `0` runtime console exceptions.

---

### Working Plan — Senior-to-Junior Live Companion Selection & Dispatch Workflow
1. **Backend Discovery, Assignment & Junior Ack (`server/src/services/executionService.ts`, `server/src/routes/workerRoutes.ts`)**:
   - Add `listAvailableJuniorsForBooking(seniorUserId, bookingId)`: returns Juniors holding an `ACTIVE` `JUNIOR` approval for the booking's `requiredSkillId` (sorted: `ONLINE & Free` first, then `Busy`, then `OFFLINE`), including live distance, supervised job progress, phone, and current paired state.
   - Add `seniorPairJuniorToBooking({ seniorUserId, bookingId, juniorWorkerProfileId, mentorNote })` & `seniorUnpairJuniorFromBooking`: validates Senior ownership & booking status (`ACCEPTED..IN_PROGRESS`), verifies Junior holds `ACTIVE JUNIOR` for exact skill + is `ONLINE` and free (`!isOccupied` and no other active supervised booking), updates `Booking.supervisedJuniorId` & `workflowState.juniorCompanion`, and emits `booking:junior_assigned` Socket.IO + DB Notification with Senior details, address, work scope, schedule, and mentor note.
   - Add `acknowledgeSupervisedBooking({ juniorUserId, bookingId, ackStatus })`: lets assigned Junior mark `ACKNOWLEDGED` / `WITH_SENIOR` and notifies the Senior via Socket.IO (`booking:junior_acknowledged`) + DB Notification.
   - Enrich `GET /api/worker/jobs` so Seniors see `supervisedJunior` details on active bookings and Juniors see full Mentor Senior details, address/area, problem description, requirements, schedule, and mentor briefing in `supervisedJobs`.
2. **Frontend API, Alerts & Worker UI (`workerApi.js`, `realtimeClient.js`, `WorkerFastPopupOverlay.jsx`, `WorkerJobs.jsx`, `WorkerDashboard.jsx`)**:
   - Add Junior pairing/ack API helpers + Socket.IO notification triggers for `booking:junior_assigned` & `booking:junior_acknowledged`.
   - Senior `WorkerJobs.jsx`: On active bookings, add **"Junior Companion Pairing"** panel displaying **On-Duty & Free Juniors** (plus Busy/Offline status), editable Meetup/Scope Instructions (`mentorNote`), 1-click **"Assign & Send Briefing to Junior"**, and live acknowledgement badge + call link; also preview available free Juniors count on Incoming Requests.
   - Junior `WorkerJobs.jsx` (`supervised` default tab for Junior accounts) & `WorkerDashboard.jsx`: Display full Dispatch Briefing Card (Senior Mentor name & Call CTA, Service, Work Description & Requirements, Site Location/Area, Schedule, Mentor Instructions) + interactive `"Confirm & Ready to Accompany"` / `"Joined Senior on Site"` buttons.
3. **Verification**:
   - Run `npm --prefix server run build` (`tsc`), `npm --prefix client run build` (`vite build`), and a live Express + PostgreSQL + Socket.IO E2E verification script (Senior checks available On-Duty Juniors -> selects Online Free Junior with mentor note -> Junior receives `supervisedJobs` briefing & acknowledges -> Job completes -> Junior `supervisedJobsCompleted` increments cleanly -> restore seeded DB state).

### Handoff Journal — Senior-to-Junior Live Companion Selection & Dispatch Workflow
- **Backend Discovery, Assignment & Acknowledgment (`server/src/services/executionService.ts`, `server/src/routes/workerRoutes.ts`)**:
  - Added `listAvailableJuniorsForBooking`, `seniorPairJuniorToBooking`, `seniorRemoveJuniorFromBooking`, and `acknowledgeSupervisedBooking` wired to `GET /api/worker/bookings/:id/available-juniors`, `POST/DELETE /api/worker/bookings/:id/pair-junior`, and `POST /api/worker/supervised-jobs/:id/acknowledge`.
  - Sorted Juniors holding an `ACTIVE JUNIOR` approval for the job's exact skill by `ONLINE_FREE` (`dutyStatus === 'online'` & `!isOccupied` & no conflicting active supervised booking), then `ONLINE_BUSY`, then `OFFLINE`, enforcing `409 JUNIOR_OFFLINE` / `409 JUNIOR_BUSY` on stale selection.
  - Enriched `GET /api/worker/jobs` with `supervisedJunior` on Senior's active bookings and complete dispatch briefing (`assignedWorker`, phone, address/area, schedule, work scope, `workflowState.juniorCompanion.mentorNote` & `juniorAckStatus`) in Junior's `supervisedJobs`, plus real-time `booking:junior_assigned` and `booking:junior_acknowledged` Socket.IO + DB notifications.
- **Frontend API, Real-Time Alerts & Senior/Junior UI (`workerApi.js`, `realtimeClient.js`, `WorkerFastPopupOverlay.jsx`, `SeniorJuniorCompanionPanel.jsx`, `WorkerJobs.jsx`, `WorkerDashboard.jsx`)**:
  - Created `client/src/components/SeniorJuniorCompanionPanel.jsx` embedded on Senior's active bookings in `WorkerJobs.jsx` displaying On-Duty & Free Juniors, Busy/Off-Duty status transparency, editable meetup/work instructions (`mentorNote`), Assign/Remove controls, live Ack pill, and Junior Call link.
  - Updated Junior's default tab in `WorkerJobs.jsx` (`supervised` for Junior accounts) + `WorkerDashboard.jsx` quick shortcut (`Open Supervised Jobs`) and upgraded `Supervised Jobs` cards with Senior Mentor contact, site address, schedule, work scope, Senior instructions box, and `Confirm & Ready to Accompany` / `Mark Joined with Senior` buttons.
- **Verification**:
  - `npm --prefix server run build` (`tsc`) passed (`exit code 0`).
  - `npm --prefix client run build` (`vite build`, 707 modules) passed (`exit code 0`).
  - Live E2E test against `server/dist/app.js` + PostgreSQL (`homerepairs.worker@gmail.com` + seeded `AC Technician` Juniors) verified: `available-juniors` returned `ONLINE_FREE` + `OFFLINE`, pairing offline Junior rejected (`409`), pairing `SC-W-2106` stored `supervisedJuniorId` + `mentorNote`, Junior received full briefing in `/api/worker/jobs`, and `acknowledge` set `juniorAckStatus: 'ACKNOWLEDGED'` (synthetic booking & worker states restored cleanly).

---

### Working Plan — Rookie-to-Junior Training Academy, Attendance Calendar, Weekly/Final Tests & Admin Operations
1. **Schema & Seed (`server/prisma/schema.prisma`, `server/prisma/seed.ts`)**:
   - Extend `ServiceSkill` with `isTrainingAvailable`, `trainingDays`, `minAttendancePct`, and `trainingUnavailableReason`.
   - Add `TrainingEnrollmentStatus`, `DailyAttendanceStatus`, `TrainingTestType`, `TrainingTestResult`, plus `TrainingVideo`, `RookieTrainingEnrollment` (with PostgreSQL partial unique index for max 1 active training per Rookie), `RookieVideoView`, `TrainingAttendance` (`@@unique([enrollmentId, attendanceDate])`), and `TrainingTestRecord`.
   - Seed training availability & duration matrix across all 82 skills (excluding risky/licensed skills like Driving, Cooking, Medical/Nursing, Child/Elder Care, Tutoring, Pest Control, Lift Tech, Photography), seed 23 verified YouTube training videos with `hqdefault.jpg` poster thumbnails, and seed 3 Rookie demo accounts (`rookie.ac@gmail.com` in active training, `rookie.fresh@gmail.com` ready to request, `rookie.plumber@gmail.com` pending approval).
2. **Backend Service & APIs (`server/src/services/trainingService.ts`, `permissionService.ts`, `workerRoutes.ts`, `adminRoutes.ts`)**:
   - Update `permissionService.ts` so `ROOKIE` / onboarding workers access `/worker/training` while operational job menus stay locked until `JUNIOR`.
   - Implement `trainingService.ts` with: catalog & eligibility validation (`NO_TRAINING_AVAILABLE`, single active enrollment, 7-day dropout cooldown), YouTube video click/watch tracking, Admin approval (assigning Centre + Start Date + Daily Time Slot + auto-generated Weekly/Final test milestones), Daily Attendance roll-call & calendar (blocking future dates, excluding `CENTRE_HOLIDAY` & `weeklyOffDay` from attendance % denominator, tracking `consecutiveAbsences` with 3+ `AT_RISK` flag), Weekly/Final Test grading with `+3/+5/+7` extra-day extensions (capped at `+21` days), permanent `DROPPED_OUT` disable, and `promote-junior` hard gate (all required videos viewed, attendance >= `minAttendancePct`, `FINAL_TEST === PASS` -> promotes `WorkerApprovedSkill` to `JUNIOR` with `supervisedJobsRequired = 3`).
   - Wire `/api/worker/training/*` and `/api/admin/training/*` endpoints.
3. **Frontend Rookie & Admin UI (`WorkerTraining.jsx`, `AdminTraining.jsx`, `Sidebar.jsx`, `App.jsx`, `LoginPage.jsx`, `workerApi.js`)**:
   - Upgrade `WorkerTraining.jsx` with: Service Eligibility Selector (`Available` vs `No Training Available`), Active Training Header (Centre, Daily Slot, Day Progress, Attendance Gauge), YouTube Poster Card Grid (`hqdefault.jpg` opening YouTube in new tab + view sync), Start-to-End Monthly Attendance Calendar, Weekly/Final Test Score Timeline, and Disabled/Dropout Re-apply UI.
   - Create `AdminTraining.jsx` (`/admin/training` in `Sidebar.jsx` & `App.jsx`) with 4 clean tabs: Today's Attendance Roll-Call + Trainee Calendar Drawer, Requests Queue + Schedule Approval Modal, Weekly/Final Tests + Extra Days + Promote to Junior, and Curriculum & YouTube Video Manager (auto-extracting YouTube IDs & thumbnails).
   - Add `Rookie (3)` quick-login tab in `LoginPage.jsx` alongside `Senior` and `Junior`.
4. **Verification**:
   - Sync Prisma schema (`prisma db push` + `prisma generate`), run `prisma:seed`, build `server` (`tsc`) and `client` (`vite build`), run comprehensive API integration tests covering all rules/edge cases, verify UI in headless browser if available, and update Handoff Journal.

### Handoff Journal — Rookie-to-Junior Training Academy, Attendance Calendar, Tests & Admin Operations
- **Schema & Seed (`server/prisma/schema.prisma`, `server/prisma/seedTrainingData.ts`, `server/prisma/seed.ts`)**:
  - Added `isTrainingAvailable`, `trainingDays`, `minAttendancePct`, `trainingUnavailableReason` on `ServiceSkill`, plus `TrainingVideo`, `RookieTrainingEnrollment` (with PostgreSQL partial unique index `uniq_active_rookie_training` limiting Rookies to 1 active/pending enrollment), `RookieVideoView`, `TrainingAttendance` (`@@unique([enrollmentId, attendanceDate])`), and `TrainingTestRecord`.
  - Synced PostgreSQL (`npx prisma db push`) and ran `npm --prefix server run prisma:seed`, seeding all 82 skill training durations/exclusions, verified YouTube videos with `hqdefault.jpg` poster thumbnails, and 3 Rookie demo accounts (`rookie.ac@gmail.com` in `IN_TRAINING`, `rookie.plumber@gmail.com` in `REQUESTED`, `rookie.fresh@gmail.com` ready to request, password `worker123`).
- **Backend (`server/src/services/trainingService.ts`, `permissionService.ts`, `workerRoutes.ts`, `adminRoutes.ts`)**:
  - Updated `permissionService.ts` so Rookies & pre-Junior workers access `/worker/training` while operational job menus stay locked until promoted to `JUNIOR`.
  - Implemented `/api/worker/training/*` (`catalog`, `current`, `request`, `videos/:videoId/open`) and `/api/admin/training/*` (`overview`, `approve`, `reject`, `attendance`, `attendance/bulk`, `tests/:testId/grade`, `drop-out`, `promote-junior`, `skills/:skillId`, `videos`), enforcing `NO_TRAINING_AVAILABLE`, single active training, 7-day dropout cooldown, future-date attendance block, holiday exclusion from attendance %, max +21 extra days cap, permanent `DROPPED_OUT` disable, and strict `promote-junior` gates (all required videos viewed + attendance >= minimum + `FINAL_TEST === PASS`).
- **Frontend (`TrainingAttendanceCalendar.jsx`, `WorkerTraining.jsx`, `AdminTraining.jsx`, `Sidebar.jsx`, `App.jsx`, `LoginPage.jsx`, `workerApi.js`)**:
  - Built shared `<TrainingAttendanceCalendar />` (Start-to-End monthly color-coded grid, editable by Admin).
  - Upgraded `WorkerTraining.jsx` with Eligible vs `No Training Available` catalog, active schedule/centre summary, YouTube poster cards (`hqdefault.jpg` opening YouTube in new tab + backend tracking), attendance calendar, weekly/final test scorecards, and dropout re-apply UI.
  - Built `AdminTraining.jsx` (`/admin/training` in `Sidebar.jsx` & `App.jsx`) with Daily Roll-Call + Calendar Drawer, Requests Queue + Schedule Modal, Weekly/Final Test Grading + Extra Days + Promote to Junior + Drop-Out Disable, and Curriculum & YouTube Video Manager; added `Rookie (3)` quick-login tier in `LoginPage.jsx`.
- **Verification**:
  - `npm --prefix server run build` (`tsc`) passed (`exit code 0`).
  - `npm --prefix client run build` (`vite build`, 709 modules) passed (`exit code 0`).
  - Live E2E verification (`verify_training_e2e.mjs` against `server/dist/app.js` + PostgreSQL, synthetic records cleaned up afterward) passed **10/10 scenarios**, and live port `5000` dev server returned `Code=TRN-3001 Status=IN_TRAINING Videos=4` for `rookie.ac@gmail.com`.
- **Rookie Duty ON/OFF Restriction (`DashboardNavbar.jsx`, `WorkerDutySwitch.jsx`, `useWorkerAuth.js`, `presenceService.ts`)**:
  - Hid the header Duty ON/OFF toggle in `DashboardNavbar.jsx` and `<WorkerDutySwitch />` whenever `!workerAccess?.canAccessJobRequests` (i.e. Rookies & pre-Junior applicants), fixed default header `dutyStatus` from `'online'` to `'offline'`, synced `servecircle:worker-profile-refreshed` in `useWorkerAuth.js` so Duty unlocks automatically once promoted to `JUNIOR`, and enforced `JUNIOR_OR_SENIOR_REQUIRED` (`403`) in `updateWorkerDutyStatus` (`presenceService.ts`). Verified live `rookie.ac@gmail.com` has `canAccessJobRequests=False` and `PATCH /api/worker/duty-status` returns `403`.
- **Profile-First Admin & Rookie Training UI Redesign (`TrainingAcademy.css`, `AdminTraining.jsx`, `WorkerTraining.jsx`, `WorkerDashboard.jsx`, `trainingService.ts`, `adminRoutes.ts`, `workerRoutes.ts`)**:
  - Enriched `getAdminTrainingOverview` to return all `enrollments` (with `videoProgressList`), `unassignedRookies` (Rookies with no batch yet), and added `updateEnrollmentSchedule` (`PATCH /api/admin/training/enrollments/:id/schedule`) + `directScheduleRookie` (`POST /api/admin/training/enrollments/direct-schedule`), plus included `rookieTraining` in `GET /api/worker/dashboard`.
  - Created `client/src/styles/TrainingAcademy.css` (KPI grid, segmented mode tabs, filter toolbar, Rookie profile cards, dark navy Hero Schedule banner, two-column workspace, YouTube poster cards).
  - Rebuilt `AdminTraining.jsx` as a **Master-Detail Rookie Profiles Workspace** with Search, Service/Skill, Status (`In Training`, `Pending Approval`, `Scheduled`, `At Risk`, `No Request Yet`, `Promoted`, `Dropped Out`, `Closed`), and Centre filters — clicking any Rookie opens their full profile to manage daily batch slot/centre, interactive attendance calendar + remarks, weekly/final tests + extra days, videos watched, dropout disable, and Junior promotion.
  - Rebuilt `WorkerTraining.jsx` & added the **Rookie Active Training & Daily Slot Summary Card** on `WorkerDashboard.jsx` so Rookies immediately see their Admin-assigned daily going time, centre address, Start-to-End attendance calendar, weekly/final test marks, and YouTube poster cards.
  - Verified `tsc` (`exit code 0`), `vite build` (`710` modules, `exit code 0`), and live port `5000` API responses (`AdminEnrollments`, `UnassignedRookies`, `videoProgressList`, and `RookieDashSlot` + `RookieDashAtt`).
- **Date-Based Weekly & Final Test Unlock Lock (`trainingService.ts`, `AdminTraining.jsx`, `WorkerTraining.jsx`)**:
  - Added `enrichTestsWithLockState()` in `trainingService.ts` returning `scheduledDateIso`, `isUnlocked`, `unlocksInDays`, and `lockReason` on every test (Weekly Tests unlock only once `today >= scheduledDate`, i.e. after 1 full week from `startDate`; Final Test unlocks only on/after `expectedEndDate` with no pending Weekly Tests).
  - Enforced `400 TEST_LOCKED` in `gradeTrainingTest()`, shifted pending Weekly Test dates too when `startDate` changes in `updateEnrollmentSchedule()`, and disabled `"Grade / Extend"` with `"Locked · Xd left"` pills in both `AdminTraining.jsx` and `WorkerTraining.jsx`. Verified live on port `5000` (`Week3 unlocked=False`, grading returns `400`).
- **Zero Mock Data Audit & Assessment Auto-Enrollment (`adminRoutes.ts`)**:
  - Audited all training UIs and services to confirm 100% live PostgreSQL persistence with zero frontend mock arrays or hardcoded overrides.
  - Wired `POST /api/admin/assessments` in `adminRoutes.ts` so assigning `ROOKIE` during practical assessment also auto-creates a real `RookieTrainingEnrollment` (`REQUESTED`) if the skill is training-eligible and no active enrollment exists.
  - Re-ran `tsc`, `vite build`, and updated `verify_training_e2e.mjs` (verifying `400 TEST_LOCKED` on early Weekly Test + full 11-step promotion & dropout lifecycle).
- **Private Social-Media Coupons System (`schema.prisma`, `couponService.ts`, `paymentService.ts`, `adminRoutes.ts`, `bookingRoutes.ts`, `AdminCoupons.jsx`, `LiveTracking.jsx`, `bookingApi.js`)**:
  - Added `CouponDiscountType`, `Coupon`, `CouponRedemption`, and `Booking.couponCode` in `schema.prisma` (`prisma db push` synced to PostgreSQL).
  - Implemented `couponService.ts` with Admin CRUD (`/api/admin/coupons`) and Customer-only code validation (`POST /api/bookings/:id/validate-coupon` — never exposes or lists any coupons publicly) + race-safe `redeemCouponInTx()` inside `processDemoPayment` (`FINAL_SETTLEMENT`).
  - Replaced `mockCoupons` in `AdminCoupons.jsx` with real PostgreSQL CRUD (Create, Edit, Active Toggle, Delete, Per-User Limit, Usage Bar) and added a clean `"Promo / Coupon Code"` + `Apply` box in `LiveTracking.jsx` payment settlement.
  - Verified `tsc` (`exit code 0`), `vite build` (`710` modules, `exit code 0`), and live E2E `verify_coupons_e2e.mjs` (hidden from customer list, 25% capped discount applied to `UPI_DEMO` settlement, `usedCount` incremented, `perUserLimit` enforced, synthetic rows cleaned up).

### Working Plan — Junior ➔ Senior 20-Service Progression, Senior Roster View, Direct Dispatch & Compulsory Review
1. **Standardize 20-Service Threshold & Maintain 5–10+ Juniors per Main Service**:
   - Keep `8–12` seeded Juniors across all `19` categories (`164` total in `client/src/data/juniorWorkers.json` & `server/prisma/seed.ts`), and update `supervisedJobsRequired = 20` on both `create` and `update` in `seed.ts` (including Vijay's initial Electrician junior skill), `adminRoutes.ts` (`3 -> 20`), `trainingService.ts` (`3 -> 20`), and `PoliciesPage.jsx` (`5-Job` -> `20-Job`).
2. **Backend Roster, Detailed History, Direct Briefing & Compulsory Review Gate (`executionService.ts`, `workerRoutes.ts`)**:
   - Add `listSeniorCategoryJuniors(seniorUserId)` & `GET /api/worker/my-juniors` so any Senior sees all Juniors in their service categories (`ONLINE_FREE`, `ONLINE_BUSY` with occupying Senior's name, `OFFLINE`, `supervisedJobsCompleted / 20`, pending reviews).
   - Add `getJuniorWorkerDetailAndHistory(seniorUserId, juniorProfileId)` & `GET /api/worker/juniors/:juniorProfileId/history` returning full Junior profile, all skills, `X / 20` progress, and full chronological supervised service log (service, skill, bookingCode, exact Day/Date/Time, site/location, Senior mentor name & code, booking status, review rating/tags/note/decision).
   - Upgrade `listAvailableJuniorsForBooking` & `seniorPairJuniorToBooking` to include exact-skill and same-category related Juniors (`EXACT_SKILL` / `RELATED_CATEGORY`), rich profile details (`yearsOfExperience`, `bio`, `completedBookingsCount`, `allSkills`, `busyWithSeniorName`), and save `directAddress` + `workScope` into `workflowState.juniorCompanion` so assigned Juniors immediately receive direct service & customer address details (`GET /api/worker/jobs` returns `directAddress` & `supervisedProgress` on `supervisedJobs`).
   - Add compulsory Senior review workflow in `completeBookingExecution` (accepting optional `juniorReview` or marking `workflowState.juniorReviewPending = true` when paired without a review) and `submitSeniorReviewForJunior` (`POST /api/worker/bookings/:id/junior-review`), sharing `applySupervisedCreditAndGate()`: credits supervised work (`+1` up to actual count on the Junior's category/primary Junior skill), promotes `JUNIOR -> SENIOR` (writing `WorkerLevelHistory` + `worker:promoted_senior` notification) ONLY once `supervisedJobsCompleted >= required (>= 20)` AND Senior selects `APPROVE`; or holds Junior (`HOLD_EXTENSION`, `+5` extra required services, saving preset tags + manual `customNote` in `mentorNotes`, `WorkerLevelHistory`, and `worker:junior_review_hold` notification) if Senior deems work quality/behaviour not ready at the 20th/last service.
3. **Frontend Upgrades (`workerApi.js`, `realtimeClient.js`, `WorkerFastPopupOverlay.jsx`, `SeniorJuniorCompanionPanel.jsx`, `WorkerJobs.jsx`)**:
   - Add `fetchSeniorMyJuniors`, `fetchJuniorHistoryDetail`, and `submitJuniorMentorshipReview` in `workerApi.js` plus `'worker:promoted_senior'` & `'worker:junior_review_hold'` events in `realtimeClient.js` & `WorkerFastPopupOverlay.jsx`.
   - Upgrade `SeniorJuniorCompanionPanel.jsx` to show exact + category Juniors (`On Duty · Free`, `Busy with <Senior>`, `Off Duty`), add a `View` button on every card opening a Junior Profile & Supervised History modal, and support direct customer address + work-scope dispatch.
   - Upgrade `WorkerJobs.jsx` with a Senior **"My Category Juniors (20-Service Team)"** tab/drawer, **Compulsory Junior Review** controls on both `IN_PROGRESS` completion (`Complete Service & Settle Payment`) and pending `COMPLETED` jobs (`Approve` vs `Hold +5 Services` with option chips + manual note textarea), and clear `X / 20` Senior Promotion tracker + direct job address & Senior review feedback on the Junior `Supervised Jobs` tab.
4. **Verification**:
   - Sync `prisma db push` + `prisma:seed`, run `npm --prefix server run build` and `npm --prefix client run build`, run a comprehensive Node E2E test verifying roster/history/direct dispatch/`HOLD_EXTENSION` at job 20/`APPROVE` auto-promotion to `SENIOR` (cleaning synthetic rows afterward), and update Handoff Journal.

### Handoff Journal — Junior ➔ Senior 20-Service Progression, Senior Roster View, Direct Dispatch & Compulsory Review
- **20-Service Threshold & Seed (`server/prisma/seed.ts`, `adminRoutes.ts`, `trainingService.ts`, `PoliciesPage.jsx`)**:
  - Updated `supervisedJobsRequired = 20` across `seed.ts` (Vijay + all `164` category Juniors across `19` categories, `8–12` Juniors per category, plus `updateMany` upgrading any `JUNIOR` skill `< 20`), `adminRoutes.ts`, `trainingService.ts`, and `PoliciesPage.jsx` (`Junior 20-Job Rule`).
- **Backend Roster, Direct Dispatch, History & Compulsory Review Gate (`server/src/services/executionService.ts`, `server/src/routes/workerRoutes.ts`)**:
  - Added `listSeniorCategoryJuniors` (`GET /api/worker/my-juniors`) and `getJuniorWorkerDetailAndHistory` (`GET /api/worker/juniors/:juniorProfileId/history`) so Senior workers can inspect every Junior under their approved service categories (`On Duty · Free`, `Busy with Senior <Name>`, `Off Duty`), `X / 20` progression, and chronological history (service, skill, Senior mentor, Day/Date/Time, address, review rating/tags/notes, and level hold/promotion trail).
  - Expanded `listAvailableJuniorsForBooking` & `seniorPairJuniorToBooking` across same-category Junior workers with direct full customer address + service details (`directAddress`, `workScope`, `customerName`, instructions) delivered straight to Junior (`GET /api/worker/jobs` returns `directAddress` & `supervisedProgress`).
  - Added compulsory Senior review workflow in `completeBookingExecution` + `submitSeniorReviewForJunior` (`POST /api/worker/bookings/:id/junior-review`) sharing `applySupervisedCreditAndGate()`: credits supervised jobs once (`workflowState.supervisedCreditApplied`), blocks auto-promotion if review is pending, supports Senior rating + option chips + manual feedback (`customNote`) + `APPROVE` vs `HOLD_EXTENSION` (`+3/+5/+10` extra services at job 20 or any service), and auto-promotes `JUNIOR -> SENIOR` with `WorkerLevelHistory` & `worker:promoted_senior` notification once `>= 20` approved services complete.
- **Frontend UI (`workerApi.js`, `realtimeClient.js`, `WorkerFastPopupOverlay.jsx`, `SeniorJuniorCompanionPanel.jsx`, `WorkerJobs.jsx`)**:
  - Added `<JuniorHistoryModal />` (`View` button on Junior cards, paired banners, completed cards, and Senior's new **`My Juniors Team`** tab), `<SeniorJuniorReviewBox />` inside `IN_PROGRESS` job completion & `Completed` pending reviews, plus Junior **`Supervised Jobs`** 20-service progression tracker, direct customer address banner, and Senior review feedback badges.
- **Verification**:
  - `npm --prefix server run prisma:seed` updated all 19 categories (`8–12` Juniors each, `>= 20` rule).
  - Node E2E (`verify_junior_senior_20_e2e.mjs` against `createHttpServer()` + PostgreSQL, synthetic rows cleaned up afterward) passed **7/7** scenarios (`seed counts`, `seeded Senior roster`, `direct address dispatch & offline block`, `View history date/day/time/Senior`, `HOLD_EXTENSION +5 at 20th job`, `auto-promotion to SENIOR after 25/25`, and full audit trail).

### Working Plan — Login Page Live Junior Roster & Junior Self-View (Mentor, Work, History & All Reviews)
1. **Live Worker Login Directory (`server/src/routes/authRoutes.ts`, `client/src/pages/auth/LoginPage.jsx`)**:
   - Add `GET /api/auth/demo-workers` returning live PostgreSQL Senior (`21+`), Junior (`166+`, including `vijay.worker@servecircle.in` & `karan.worker@servecircle.in` & promoted Rookies), and Rookie workers with exact category, skill, `workerCode`, `dutyStatus`, `supervisedJobsCompleted/Required`, and accurate password hint (`Worker@123` for `@servecircle.in`, `worker123` for `@gmail.com`).
   - Upgrade `LoginPage.jsx` to consume `/api/auth/demo-workers` (with static fallback), add a live Junior search input + category filter, and display the selected worker's live metadata badge (`workerCode`, skill/category, `X/20` progress, duty status, and password).
2. **Junior Self-View Summary (`executionService.ts`, `workerRoutes.ts`, `WorkerDashboard.jsx`, `WorkerProfile.jsx`, `WorkerIDCardModal.jsx`)**:
   - Add `getJuniorSelfMentorshipOverview(juniorUserId)` in `executionService.ts` and attach `juniorMentorship` onto `GET /api/worker/dashboard`, `GET /api/worker/profile`, and `juniorMentorshipSummary` onto `GET /api/worker/id-card`.
   - Include: assigned category **Senior Mentor(s)** (`fullName`, `workerCode`, `phone`, `city`, `yearsOfExperience`, `dutyStatus`, `skills`), Junior's own **skills & `X/20` progression**, stats (`avgMentorRating`, `reviewedCount`, `holdCount`), full **supervised services log** (service, booking code, Senior mentor, exact day/date/time, address, rating, option tags, manual notes, Approved/Hold), and `levelHistory`.
   - Render Mentor + Work + 20-Service Tracker + All Senior Reviews cleanly inside `WorkerDashboard.jsx`, `WorkerProfile.jsx` (also fixing `5-Job` -> `20-Job Policy` link), and `WorkerIDCardModal.jsx`.
3. **Verification**:
   - Build server (`tsc`) and client (`vite build`), verify `GET /api/auth/demo-workers` returns all `166` Juniors & `21` Seniors (plus test login for Vijay & category Junior), verify `GET /api/worker/dashboard`, `/profile`, `/id-card` return full mentor/work/review data, and update Handoff Journal.

### Handoff Journal — Live Login Worker Directory & Junior Self-View Mentorship
- **Live Worker Login Directory (`server/src/routes/authRoutes.ts`, `client/src/pages/auth/LoginPage.jsx`)**:
  - Added `GET /api/auth/demo-workers` returning active Seniors (`21`), Juniors (`166` including `vijay.worker@servecircle.in` with password `Worker@123`, plus `karan.worker@servecircle.in` and all `164` category Juniors), and Rookies (`3+`), automatically keeping the Login page synced 1-to-1 with Senior workers' category Junior lists and moving promoted Juniors into Seniors automatically.
  - Upgraded `LoginPage.jsx` to load `/api/auth/demo-workers`, show category filter + live search input (`name / code / skill / email`), accurate password hint per account, and selected Junior progress (`X/20`) & duty status badge.
- **Junior Self-View Mentorship (`executionService.ts`, `workerRoutes.ts`, `JuniorSelfMentorshipCard.jsx`, `WorkerDashboard.jsx`, `WorkerProfile.jsx`, `WorkerIDCardModal.jsx`)**:
  - Added `getJuniorSelfMentorshipOverview` (`juniorMentorship`) attached to `GET /api/worker/dashboard`, `GET /api/worker/profile`, and `juniorMentorshipSummary` on `GET /api/worker/id-card`.
  - Created reusable `<JuniorSelfMentorshipCard />` rendered inside both `WorkerDashboard.jsx` and `WorkerProfile.jsx`, showing assigned category **Senior Mentor(s)** (Name, Worker Code, Phone call link, City, Skills, On/Off Duty), **20-Service Progression Bar**, average Senior Mentor rating, and complete **Supervised Services & Senior Reviews** log (service, booking code, exact day/date/time, site address, rating stars, feedback option tags, manual notes, and Hold/Approve/Promotion decisions). Updated `WorkerIDCardModal.jsx` to show `VERIFIED JUNIOR`/`SENIOR`, `X/20` progress, and primary Senior Mentor.
- **Verification**:
  - `npm --prefix server run build` (`tsc`) and `npm --prefix client run build` (`vite build`, `711` modules) exited `0`.
  - `verify_login_and_junior_selfview.mjs` passed **3/3**: `GET /api/auth/demo-workers` matched `homerepairs.worker@gmail.com` roster `1:1` (`21` Seniors, `166` Juniors, `14` Home Repairs), verified Vijay & category Junior logins + Dashboard/Profile/ID Card payload, and verified live Senior mentorship reviews appearing inside Junior Dashboard & Profile (synthetic test rows cleaned up).

### Handoff Journal — Cross-Panel Connectivity Audit & Fixes
- **Live Promotion & Sidebar Sync (`useWorkerAuth.js`, `Sidebar.jsx`, `WorkerDashboard.jsx`, `WorkerJobs.jsx`)**:
  - Wired `useWorkerAuth.js` to listen for `servecircle:worker-profile-refreshed` and realtime `worker:promoted_senior` so newly promoted Seniors immediately unlock Senior tabs and independent job access without logging out.
  - Updated `Sidebar.jsx` to react to `servecircle:worker-profile-refreshed` & `servecircle:duty-changed`, preserve `/worker/jobs` + add `My Juniors Team` (`/worker/jobs?tab=myJuniors`) for Seniors (or route Juniors to `/worker/jobs?tab=supervised`) across all `19` categories (including the `8` specialized categories like Travel, Food, Pet, Health, Society, Packers, Events instead of overwriting `/worker/jobs`), with exact query-aware active pill highlighting.
  - Added `My Juniors Team →` & `Open Jobs Cockpit` quick buttons in `WorkerDashboard.jsx` plus live `worker:promoted_senior` / `worker:junior_review_hold` reloads in both `WorkerDashboard.jsx` and `WorkerJobs.jsx`.
- **Customer & Admin Panel Connectivity (`LiveTracking.jsx`, `AdminBookings.jsx`, `WorkerVerification.jsx`, `adminRoutes.ts`, `executionService.ts`)**:
  - `LiveTracking.jsx` now displays the assigned `supervisedJunior` companion card beneath `Assigned Specialist` when a Senior brings a Junior to the customer's site.
  - `AdminBookings.jsx` displays `workflowState.juniorReview` (rating, Hold/Approve decision, note, or Pending Review state) inside Admin Booking Detail.
  - Fixed `<WorkerIDCardModal idCard={...} />` prop bug in `WorkerVerification.jsx` (was passing `worker=...` instead of `idCard=...`), added `avatarUrl` in `GET /api/admin/workers`, displayed `as.mentorNotes` on worker skill cards, and upgraded `pairSupervisedJunior` in `executionService.ts` so Admin pairing matches same-category Juniors and populates `juniorCompanion` direct address & details.
- **Verification**:
  - `npm --prefix server run build` (`tsc`) and `npm --prefix client run build` (`vite build`, `711` modules) exited `0`.
  - Both E2E suites passed cleanly after final edits: `verify_junior_senior_20_e2e.mjs` (**7/7**) and `verify_login_and_junior_selfview.mjs` (**4/4**, verifying Customer `/api/bookings/:id` + Admin `/api/admin/bookings/:id` & `/api/admin/workers` connectivity; synthetic rows cleaned up).

### Handoff Journal — Code Review, Additional Fixes & Permanent Test Suite
- **Code Review Fixes Applied**:
  - `LoginPage.jsx`: Migrated right-side worker directory panel from removed `JUNIOR_CATEGORIES` / static arrays to live `seniorList`, `juniorList`, `rookieList`, `juniorCategories`, `filteredJuniorWorkers`, plus added empty-search `<option>` fallback (`ReferenceError: JUNIOR_CATEGORIES is not defined` fixed).
  - `executionService.ts`: Fixed `applySupervisedCreditAndGate` `HOLD_EXTENSION` formula to `Math.max(MIN_SUPERVISED_SERVICES_FOR_SENIOR, currentRequired + extraJobsAdded, currentCompleted + extraJobsAdded)` so early holds also strictly honor `+3/+5/+10` extra services.
  - `workerRoutes.ts` & `WorkerJobs.jsx`: Included `supervisedJunior.approvedSkills` directly in `GET /api/worker/jobs` so `SeniorJuniorReviewBox` always displays accurate `completed / required` counts immediately.
  - `WorkerIDCardModal.jsx`: Synced printable HTML card layout with `VERIFIED ${levelLabel}` and supervised progress + mentor line.
- **Permanent Automated Suite (`server/tests/juniorSeniorWorkflow.test.mjs`, `npm --prefix server run test:workflow`)**:
  - Registered `test:workflow` (`node --test tests/juniorSeniorWorkflow.test.mjs`) in `server/package.json` covering seed invariants across `19` categories, `GET /api/auth/demo-workers` `1:1` sync & passwords, `403`/`409` AuthZ & busy/offline isolation, direct address dispatch & Junior acknowledgement, Junior Dashboard/Profile/ID Card self-view, compulsory review & duplicate block, early hold & `20th`-job hold keeping `JUNIOR`, `25/25` auto-promotion to `SENIOR`, and Customer/Admin booking/worker visibility.
- **Verification**:
  - `npm --prefix server run build` (`tsc`) exited `0`.
  - `npm --prefix server run test:workflow` expanded to **7/7** passing test cases (`fail 0`, `12.1s`, covering seed invariants, `1:1` demo-workers directory, 20-service lifecycle/hold/promotion, Zod validation & `403`/`409` boundaries, un-pairing & re-dispatch, live `socket.io-client` events `booking:junior_assigned` / `booking:junior_acknowledged` / `worker:junior_review_hold` / `worker:promoted_senior`, and 4 specialized categories; synthetic rows cleaned up).
  - Live `127.0.0.1:5000/api/auth/demo-workers` returned `seniors=21 juniors=166 rookies=3` and all `12/12` live Vite dev transforms on `127.0.0.1:5173` returned `200 OK` (`tsc` & `vite build` exit `0`).
  - Live Chrome DevTools UI verification (`browser` subagent against `http://localhost:5173`) passed **5/5** interactive flows with **0 console/React errors and 0 failed API requests**: `/login` (`Senior (21)` / `Junior (166)` / `Rookie (3)`, `Home Repairs (14 Juniors)`, `vijay` search + `zzzzz` empty fallback), Junior Dashboard/Profile/Supervised Jobs (`Your Category Senior Mentor(s) (3)`, `0/20`, `20-Job Policy`), Senior `My Juniors Team (14)` filters & `View Full History` modal (`Vijay Chauhan 1/20`), and Admin `/admin/workers` (`Workers & Progression (190)`) `<WorkerIDCardModal>` (`VERIFIED JUNIOR` + encrypted QR).

### Working Plan — Supabase Pooler 500 Fix & Full Worker ID Card (Download PNG + Instant Photo Sync)
1. **Fix `500 Internal server error` (`EMAXCONNSESSION` & Prisma Error Handling)**:
   - Update `server/src/lib/prisma.ts` to enforce a safe `connection_limit=4&pool_timeout=20` when `DATABASE_URL` uses `pooler.supabase.com` (and add `pgbouncer=true` on port `6543`) if not already specified, preventing Prisma from exceeding Supabase's `pool_size: 15` session-pool limit.
   - Update `server/src/lib/errors.ts` to map `PrismaClientKnownRequestError` (`P2002` -> `409 Conflict`, `P2025` -> `404 Not Found`, `P2024` / `P1001` -> `503 Service Temporarily Unavailable`) instead of falling back to opaque `500`.
   - Batch queries cleanly in `GET /api/worker/dashboard` (`workerRoutes.ts`) so a single dashboard load never opens excessive parallel DB connections.
2. **Backend Worker ID Card & Photo Sync (`workerRoutes.ts`, `adminRoutes.ts`)**:
   - Extract shared `buildWorkerIdCardPayload(userId)` helper in `workerRoutes.ts`: generate `encryptedQrPayload` whenever `passedTest && profile.qrActive` (don't hide the card/QR when `avatarUrl` is empty; keep `requiresPhoto` as UI indicator).
   - Update `POST /api/worker/profile/photo` so saving/changing photo ensures `qrActive: true` for approved workers and immediately returns `{ ok: true, avatarUrl, idCard }` with the refreshed ID card.
   - Update `GET /api/admin/workers` (`adminRoutes.ts`) to emit real `encryptedQrPayload` via `encryptWorkerIdQr` and pass it in `WorkerVerification.jsx`.
3. **Frontend ID Card PNG Download & Photo Sync (`WorkerIDCardModal.jsx`, `WorkerProfile.jsx`, `WorkerDashboard.jsx`, `workerApi.js`)**:
   - Upgrade `WorkerIDCardModal.jsx` with 1-click **Download ID Card (PNG)** via HTML5 `<canvas>` rendering (high-res card, photo/monogram, verified level badge, worker code, skills, Junior mentor/progress info, and scannable QR image compatible with `WorkerVerifyModal` photo upload), **`Print / Save PDF`**, and inline **`Change / Upload Photo`** button.
   - Expose `View / Download ID Card` directly on `WorkerDashboard.jsx` & `WorkerProfile.jsx` whenever `idCard?.eligible`, syncing photo updates across DB, `idCard`, `profile`, `localStorage`, and `DashboardNavbar`.
4. **Verification**:
   - Build `server` (`tsc`) and `client` (`vite build`), run `npm --prefix server run test:workflow`, verify zero `500` errors under concurrent requests to `/api/worker/dashboard` on port `5000`, verify photo change -> `idCard.avatarUrl` + PNG download QR roundtrip (`POST /api/auth/verify-worker-qr`), and update Handoff Journal.

### Handoff Journal — Supabase Pooler 500 Fix & Full Worker ID Card (PNG Download + Photo Sync)
- **Root-Cause Fixes for `500 Internal server error` (`server/src/lib/prisma.ts`, `errors.ts`, `workerRoutes.ts`)**:
  - Loaded `import 'dotenv/config'` at line 1 of `prisma.ts` so `buildPoolSafeDatabaseUrl()` sees `DATABASE_URL` before Prisma initializes, capping `connection_limit=3&pool_timeout=30` on `pooler.supabase.com` and adding global `transactionOptions: { maxWait: 10000, timeout: 25000 }` (eliminating `EMAXCONNSESSION` pool_size=15 errors and `P2028` 5000ms transaction timeout errors on remote Supabase).
  - Mapped `PrismaClientKnownRequestError` (`P2002`->`409`, `P2025`->`404`, `P2024`->`503`), `PrismaClientInitializationError` (`503`), and `entity.too.large` (`413`) cleanly in `errors.ts`.
  - Batched `/api/worker/dashboard` queries in `workerRoutes.ts` to reduce simultaneous connection bursts.
- **Full Worker ID Card, PNG Download & Instant Photo Sync (`workerRoutes.ts`, `adminRoutes.ts`, `WorkerIDCardModal.jsx`, `WorkerProfile.jsx`, `WorkerDashboard.jsx`, `WorkerVerification.jsx`, `workerApi.js`)**:
  - Extracted `buildWorkerIdCardPayload(userId)` in `workerRoutes.ts` so every approved worker gets `encryptedQrPayload` regardless of whether a photo was uploaded yet, and `POST /api/worker/profile/photo` ensures `qrActive: true` for approved workers and returns `{ ok, avatarUrl, idCard }`.
  - Added real `encryptedQrPayload` generation to `GET /api/admin/workers` and wired it into `WorkerVerification.jsx`.
  - Upgraded `WorkerIDCardModal.jsx` with high-res HTML5 Canvas **Download PNG** (`ServeCircle-ID-<workerCode>.png`, scannable by `WorkerVerifyModal`), **Print / PDF** (with initial monogram fallback), and inline **Add / Change Photo** controls (`onPhotoSelect`).
  - Enabled **View / Download ID Card** directly from both `WorkerDashboard.jsx` and `WorkerProfile.jsx` with live photo sync across DB, ID Card, Profile, `localStorage`, and `DashboardNavbar`.
- **Verification**:
  - `npm --prefix server run build` (`tsc`) and `npm --prefix client run build` (`vite build`, `711` modules) exited `0`.
  - `repro_500.mjs` concurrent stress check (`/api/worker/dashboard`, `/profile`, `/id-card`, `/jobs`, `/auth/me`) returned **5/5 `200 OK`** against Supabase.
  - Test 8 in `juniorSeniorWorkflow.test.mjs` (`node --test --test-name-pattern="8\." server/tests/juniorSeniorWorkflow.test.mjs`) passed (`30.5s`): pre-photo & post-photo ID Card generation, instant `avatarUrl` sync, and `POST /api/auth/verify-worker-qr` roundtrip.
  - `verify_unique_worker_ids.mjs` confirmed **190/190 workers** in Supabase have unique `workerCode` and `qrToken` values (`Duplicates: []`).

### Working Plan — Before & After Proof Photos (Live Camera + Gallery + Strict Execution Workflow)
1. **Backend Workflow Enforcement, Delete/Retake & Realtime Sync (`executionService.ts`, `workerRoutes.ts`)**:
   - Upgrade `uploadBookingProof` (`POST /api/worker/bookings/:id/proofs`): validate `imageUrl` up to `2,200,000` chars (`data:image/(jpeg|jpg|png|webp);base64,...` or `https?://...`), enforce stage rules (`BEFORE_SERVICE` allowed in `OTP_VERIFIED` or `IN_PROGRESS`; `AFTER_SERVICE` allowed only in `IN_PROGRESS`/`COMPLETED` and requires `BEFORE_SERVICE` first when `wfCfg.requiresBeforePhoto` is true), and broadcast realtime `booking:status_updated` (`emitToRoom`) so Customer `LiveTracking` refreshes proof thumbnails instantly.
   - Add `deleteBookingProof` & `DELETE /api/worker/bookings/:id/proofs/:proofId` so workers can delete/retake blurry photos while job is active (`OTP_VERIFIED` / `IN_PROGRESS`).
2. **Frontend Live Camera + Gallery Capture Component (`ServiceProofPhotoCapture.jsx`, `workerApi.js`, `WorkerJobs.jsx`, `AdminBookings.jsx`)**:
   - Export `deleteBookingProof` in `workerApi.js` and reuse `compressImageToDataUrl(file, 960)`.
   - Create `client/src/components/ServiceProofPhotoCapture.jsx` supporting both **Before Service (`BEFORE_SERVICE`)** and **After Service (`AFTER_SERVICE`)** slots with:
     - **📷 Camera button**: Live in-app WebRTC camera viewfinder modal (`getUserMedia` with front/rear toggle & `Capture Snapshot`), with seamless fallback to `<input type="file" accept="image/*" capture="environment">` when camera stream isn't available.
     - **🖼️ Gallery button**: `<input type="file" accept="image/*">` (opens device gallery/file explorer without forcing camera) + optional caption & URL paste toggle.
     - **Thumbnails, Zoom Preview & Retake/Delete** on uploaded Before/After photos + workflow gate indicator (`After Photo` guides `"Take Before Photo first"` when `requiresBeforePhoto` is true).
   - Mount `<ServiceProofPhotoCapture />` in `WorkerJobs.jsx` at both `OTP_VERIFIED` (capture Before Photo right before clicking `Start Doorstep Service`) and `IN_PROGRESS` (capture Before & After photos, gating `Complete Service` button with clear inline notice when required Before/After photo is missing).
   - Render `detailBundle.booking.proofs` thumbnails inside `AdminBookings.jsx` alongside Customer `LiveTracking.jsx`.
3. **Verification**:
   - Build `server` (`tsc`) and `client` (`vite build`), add Before/After workflow E2E check (`BEFORE_SERVICE` -> `START` -> `AFTER_SERVICE` ordering guard + delete/retake + base64 gallery/camera upload + Customer/Admin visibility + `completeBookingExecution` enforcement), run against live server, and update Handoff Journal.

### Handoff Journal — Before & After Proof Photos (Camera + Gallery + Workflow)
- **Backend Proof Stage Enforcement, Retake & Realtime Broadcast (`server/src/services/executionService.ts`, `server/src/routes/workerRoutes.ts`)**:
  - Updated `uploadBookingProof` (`POST /api/worker/bookings/:id/proofs`) to validate base64 `data:image/(jpeg|jpg|png|webp);base64,...` (up to `2,200,000` chars) and `https?://` URLs, allow `BEFORE_SERVICE` starting at `OTP_VERIFIED` as well as `IN_PROGRESS`, reject `AFTER_SERVICE` at `OTP_VERIFIED` (`400 START_SERVICE_FIRST`) and before `BEFORE_SERVICE` when `requiresBeforePhoto` is true (`400 BEFORE_PHOTO_REQUIRED_FIRST`), and emit realtime `booking:status_updated` to `booking:${booking.id}` and `user:${booking.customerId}` rooms.
  - Added `deleteBookingProof` & `DELETE /api/worker/bookings/:id/proofs/:proofId` so workers can remove and retake photos while the booking is `OTP_VERIFIED` or `IN_PROGRESS`.
- **Frontend Camera & Gallery Proof Component + Admin/Worker UI (`client/src/components/ServiceProofPhotoCapture.jsx`, `client/src/pages/worker/workerApi.js`, `client/src/pages/worker/WorkerJobs.jsx`, `client/src/pages/admin/AdminBookings.jsx`)**:
  - Created `ServiceProofPhotoCapture.jsx` with **Camera** (live `getUserMedia` viewfinder modal + snapshot, falling back to `<input accept="image/*" capture="environment">`) and **Gallery** (`<input type="file" accept="image/*">`, compressed via `compressImageToDataUrl(file, 960)`), caption input, thumbnail grid, zoom preview, delete/retake button, and workflow stage gate notices.
  - Exported `deleteBookingProof` in `workerApi.js`, mounted `<ServiceProofPhotoCapture />` inside `WorkerJobs.jsx` at both `OTP_VERIFIED` (`allowAfter={false}`) and `IN_PROGRESS` (disabling `Complete Service` with inline notice until required Before/After proofs exist), and added `Before & After Proof Photos` gallery rendering in `AdminBookings.jsx` alongside Customer `LiveTracking.jsx`.
- **Verification**:
  - `npm --prefix server run build` (`tsc`) and `npm --prefix client run build` (`vite build`, `712` modules transformed, `5.48s`) exited `0`.
  - Extended `server/tests/juniorSeniorWorkflow.test.mjs` with **Test 9** (Before & After stage guards, base64 camera/gallery upload, delete/retake, `START_SERVICE_FIRST` / `BEFORE_PHOTO_REQUIRED_FIRST` / `AFTER_PHOTO_REQUIRED`, realtime `booking:status_updated` Socket.IO event, Customer `GET /api/bookings/:id` & Admin `GET /api/admin/bookings/:id` proof visibility, and completion `200`).
  - `node --test --test-name-pattern="(8\.|9\.)" server/tests/juniorSeniorWorkflow.test.mjs` passed (`pass 2, fail 0, skipped 7` — Tests 8 & 9 passed in `32.5s` and `67.3s`).
  - Verified live Vite dev server on `http://127.0.0.1:5173` returned `200 OK` for `/src/components/ServiceProofPhotoCapture.jsx`, `/src/pages/worker/WorkerJobs.jsx`, and `/src/pages/admin/AdminBookings.jsx`.

### Handoff Journal — System-Wide Processing & Latency Optimization
- **Root Causes Diagnosed**:
  - `server/.env` points `DATABASE_URL` to remote Seoul Supabase session pooler (`aws-0-ap-northeast-2.pooler.supabase.com:5432`, ~`350-400ms` RTT per SQL query, `pool_size=15`).
  - Every authenticated API request ran uncached `userSession.findUnique({ include: { user: true } })`, and every `/api/worker/*` request ran deep uncached 4-level `computeWorkerAccess` (`~3.08s` cold) + duplicate `getWorkerProfileOrThrow` / `getWorkerTrainingState` / `getJuniorSelfMentorshipOverview` calls.
  - Frontend mounted multiple `useWorkerAuth()` hooks triggering parallel `/api/auth/me` calls, `WorkerJobs.jsx` double-fired `loadMyJuniors()` + `loadJobs()` (`servecircle:worker-job-updated` + Socket.IO bursts), and `DashboardNavbar.jsx` pulled full Customer/Admin bookings on every navigation.
- **Backend Caching & Query Consolidation (`ttlCache.ts`, `catalogLookup.ts`, `auth.ts`, `permissionService.ts`, `authRoutes.ts`, `catalogRoutes.ts`, `workerRoutes.ts`, `bookingRoutes.ts`, `adminRoutes.ts`, `executionService.ts`, `errors.ts`, `prisma.ts`)**:
  - Added singleflight `TtlCache` (`server/src/lib/ttlCache.ts`) + cached catalog lookup maps (`server/src/lib/catalogLookup.ts`).
  - Added `15s` `getValidatedAuthSession` cache in `auth.ts` (invalidated on `/logout`) and `20s` `computeWorkerAccess` cache in `permissionService.ts` (with `invalidateWorkerAccessCache` on promotions/reviews/state changes, flattening `approvedSkills -> skill -> category` via `getCatalogMaps`).
  - Cached `/api/catalog/*` (`60s`) and `/api/auth/demo-workers` (`20s`), parallelized `/api/auth/login` and `/api/auth/me`.
  - Consolidated `GET /api/worker/dashboard` into 1 parallel batch (skipping rookie training & junior mentorship queries for Senior workers), skipped unneeded supervised/solo branches & hydrated static catalog joins from `getCatalogMaps` in `GET /api/worker/jobs`, and parallelized `GET /api/worker/profile`.
  - Added `?limit=` & lightweight `?summary=1` modes to `GET /api/bookings` and `GET /api/admin/bookings`.
  - Kept safe `connection_limit=3` in `prisma.ts` for shared session pool (`pool_size=15`) and mapped `EMAXCONNSESSION` `PrismaClientUnknownRequestError` to `503 DB_POOL_BUSY` in `errors.ts`.
- **Frontend Request Deduplication (`useWorkerAuth.js`, `WorkerJobs.jsx`, `bookingApi.js`, `DashboardNavbar.jsx`)**:
  - Added module-level in-flight + `8s` dedup on `refreshProfile()` in `useWorkerAuth.js`.
  - Added single-flight + `250ms` debounce for `loadJobs()`, stopped `loadMyJuniors()` from re-fetching on every job update, and removed redundant post-action event dispatches in `WorkerJobs.jsx`.
  - Updated `DashboardNavbar.jsx` to request `{ limit: 6/8, summary: true }` lightweight payloads.
- **Verification (Post-Final Edit)**:
  - `npm --prefix server run build` (`tsc`) and `npm --prefix client run build` (`vite build`, `712` modules, `5.27s`) exited `0`.
  - Live `http://127.0.0.1:5000` benchmark: `/api/catalog/categories` (`1386ms` -> `12ms` cached), `/api/catalog/services` (`1751ms` -> `10ms` cached), `/api/auth/demo-workers` (`2929ms` -> `5ms` cached), `/api/worker/notifications` (`966ms` -> `354ms`), `/api/worker/profile` (`2980ms` -> `919ms`), `/api/worker/dashboard` (`7190ms` -> `2883ms`), `/api/worker/jobs` (`8855ms` -> `5485ms`).
  - `node --test --test-name-pattern="(8\.|9\.)" server/tests/juniorSeniorWorkflow.test.mjs`: `pass 2, fail 0, skipped 7` (`76.3s` total vs `105.5s` prior).

### Handoff Journal — City / Assessment Centre `MANAGER` Role & Dedicated Panel
- **Schema, Seed & Auth (`server/prisma/schema.prisma`, `server/prisma/seed.ts`, `server/src/routes/authRoutes.ts`, `server/src/services/realtime.ts`)**:
  - Added `MANAGER` to `enum UserRole`, `managedCentreId` + `managedCentre` relation on `User`, and synced schema to Supabase via `npx prisma db push`.
  - Seeded 4 demo City/Hub Managers (password `Manager@123`): `manager@gmail.com` (Ahmedabad · ServeCircle Ahmedabad Hub), `manager.surat@gmail.com` (Surat), `manager.vadodara@gmail.com` (Vadodara), `manager.mumbai@gmail.com` (Mumbai).
  - Updated `POST /api/auth/login` & `GET /api/auth/me` to return `managedCentreId` and `managedCentre`, added `GET /api/auth/demo-managers`, and joined `manager:${userId}` room in `realtime.ts`.
- **Manager Backend API (`server/src/routes/managerRoutes.ts`, `server/src/app.ts`)**:
  - Mounted `/api/manager` guarded by `requireAuth, requireRole(UserRole.MANAGER, UserRole.ADMIN)` with territory scope resolution (`scope.city` & optional `scope.centreId`): `GET /overview`, `GET /bookings`, `GET /workers`, `GET /centre`, and `GET /complaints`.
- **Frontend Panel & Login Integration (`client/src/`)**:
  - Added `manager: '/manager'` in `utils/authSession.js`, `/manager/*` routes in `App.jsx`, `manager` menu & bottom nav in `Sidebar.jsx` and `DashboardNavbar.jsx`, and built `pages/manager/managerApi.js` & `pages/manager/ManagerDashboard.jsx` (Overview, City Bookings, City Workers, Centre & Training, Complaints).
  - Added **Manager** role tab, 1-click city/hub profile pills, and right-side demo accounts card to `pages/auth/LoginPage.jsx`.
- **Verification**:
  - `npm --prefix server run build` (`tsc`) and `npm --prefix client run build` (`vite build`, `714` modules, `13.27s`) exited `0`.
  - Live API & isolation check: `/api/auth/demo-managers` (`4` managers `200`), Ahmedabad & Surat manager logins (`200`), `/api/manager/overview|bookings|workers|centre|complaints` (`200`, Ahmedabad `187` workers / Surat `0` workers), cross-role blocks (`Manager -> /api/admin/bookings` `403`, `Customer -> /api/manager/overview` `403`), and Vite `200 OK` on `ManagerDashboard.jsx`, `LoginPage.jsx`, `App.jsx`, and `Sidebar.jsx`.

### Handoff Journal — Admin City/Hub Manager Management (`/admin/managers`)
- **Backend Admin APIs (`server/src/routes/adminRoutes.ts`)**:
  - Added `GET /api/admin/managers` (returns Managers, active `AssessmentCentre` hubs, and preset + live cities list), `POST /api/admin/managers` (creates Manager with city + optional `managedCentreId`, hashes password, audits `MANAGER_CREATED`, invalidates `/api/auth/demo-managers` cache), `PATCH /api/admin/managers/:id` (edit details, reassign city/hub, suspend/activate with session revocation, reset password), `DELETE /api/admin/managers/:id`, and `POST /api/admin/centres` (add new city hub/centre).
- **Admin UI & Navigation (`client/src/pages/admin/AdminManagers.jsx`, `Sidebar.jsx`, `App.jsx`)**:
  - Built `AdminManagers.jsx` at `/admin/managers` with **City Managers** sidebar menu item: Create Manager form (name, email, phone, password + `Manager@123` quick-fill, City selector + Custom City option, Hub/Centre selector matching city or Full City Territory), Edit/Reassign City modal/form, Suspend/Activate toggle, Delete, City/search filters, and `+ New City Hub` creator.
- **Verification**:
  - `npm --prefix server run build` (`tsc`) and `npm --prefix client run build` (`vite build`, `715` modules, `5.51s`) exited `0`.
  - Live E2E check: `GET /api/admin/managers` (`4` managers, `4` centres, `11` cities), `POST` created synthetic Rajkot Manager (`201`), verified immediate `POST /api/auth/login` (`role: 'manager'`, `city: 'Rajkot'`) + `GET /api/manager/overview` (`scope.city: 'Rajkot'`) + `/api/auth/demo-managers` refresh, reassigned city to `Surat` via `PATCH` (`200`), deleted synthetic row (`200`), and confirmed Vite `200 OK` on `AdminManagers.jsx`, `Sidebar.jsx`, and `App.jsx`.

### Handoff Journal — Rookie Training Academy Migrated from Admin -> Manager
- **Backend Migration & Territory Connectivity (`server/src/routes/managerRoutes.ts`, `adminRoutes.ts`, `services/trainingService.ts`)**:
  - Removed all 13 `/api/admin/training/*` routes from `adminRoutes.ts` (`404`) and moved them cleanly to `managerRoutes.ts` (`/api/manager/training/*`) under `UserRole.MANAGER` with strict city & hub checks (`assertCentreInManagerScope`, `assertEnrollmentInManagerScope`, `invalidateDemoWorkersCache`).
  - Added `scope?: { city, centreId }` filtering to `getAdminTrainingOverview` / `getManagerTrainingOverview` so Managers only see Rookies, enrollments, and hubs in their assigned territory (while still seeing unscheduled `centreId: null` Rookies in their city).
  - Wired full bidirectional Rookie <-> Manager connectivity: added `notifyCityManagersForRookie` (in-app + live `manager:${id}` Socket.IO `notification:new`) when a Rookie requests training or gets placed at `ROOKIE` during assessment; added `invalidateWorkerAccessCache` + live `user:${id}` Socket.IO push on schedule, attendance, test grading, dropout, and Junior promotion; added `GET /api/manager/notifications` & `PATCH /api/manager/notifications/read-all`.
- **Frontend Migration (`client/src/pages/manager/ManagerTraining.jsx`, `ManagerDashboard.jsx`, `WorkerTraining.jsx`, `WorkerDashboard.jsx`, `DashboardNavbar.jsx`, `Sidebar.jsx`, `App.jsx`)**:
  - Migrated `AdminTraining.jsx` to `ManagerTraining.jsx` (`/manager/training` with territory header & live Socket.IO refresh), deleted `AdminTraining.jsx`, and removed `/admin/training` from `App.jsx` & `Sidebar.jsx`.
  - Updated `WorkerTraining.jsx` & `WorkerDashboard.jsx` copy (`Admin` -> `Manager / Centre Manager`) + added live `notification:new` auto-reload in `WorkerTraining.jsx` and persisted manager notifications in `DashboardNavbar.jsx`.
- **Verification**:
  - `npm --prefix server run build` (`tsc`) and `npm --prefix client run build` (`vite build`, `715` modules, `6.16s`) exited `0`.
  - Live Rookie <-> Manager E2E passed (`100%`): `/api/admin/training/overview` (`404`), Customer blocked (`403`), Ahmedabad/Surat Manager overviews (`200`), Surat Rookie request (`TRN-3046`) notified Surat Manager (`ROOKIE_TRAINING_REQUEST`), Ahmedabad Manager blocked cross-territory (`403 OUT_OF_CENTRE_SCOPE`), Surat Manager scheduled (`IN_TRAINING`) & marked `PRESENT` (`presentDays: 1`), Rookie confirmed schedule + `TRAINING_SCHEDULED` notification, Vite `ManagerTraining.jsx` (`200`), and synthetic data cleaned up cleanly.

### Working Plan — Selective Integration from `servecircle.git/main` (`101d3aa4`)
1. **Deploy CI, Env & Health Endpoints**: pull `.github/workflows/*`, `render.yaml`, `client/vercel.json`, `.vercelignore`, `.env.example`, merge `.gitignore`, `server/src/config/env.ts`, `server/src/app.ts` (`allowedOrigins`, `/api/health/db`, `/api/ai` + keep `/api/manager`), `client/src/utils/authSession.js` (`resolveApiUrl` + keep `manager`), and `client/src/utils/realtimeClient.js`.
2. **Gemini AI Assistant (`e4aa047d`)**: pull `server/src/routes/aiRoutes.ts`, `aiKnowledgeService.ts`, `aiService.ts`, `aiToolsService.ts`, `aiUsageService.ts`, `server/tests/aiIntegration.test.ts`, migration `20261214060000_add_ai_usage_logs`, add `@google/genai` to `server/package.json` (keep `test:workflow`), add `AiUsageLog` to `schema.prisma` (keep `MANAGER` & `managedCentreId`), install packages, and push DB schema (`npx prisma db push`).
3. **PaymentCheckout, InvoiceReceipt & Glass UI v4**: pull `PaymentCheckout.jsx/.css`, `InvoiceReceipt.jsx/.css`, `AiChatbotModal.jsx/.css`, `aiChatbotEngine.js`, `MovingAiAvatar.jsx`, `client/src/components/ui/*`, `client/src/styles/*`, `LandingPage.*`, `PoliciesPage.jsx`, `Customer*`, `B2B*`, `AdminCoupons/Dashboard/Notifications/Verification`, `Worker*` styles/shared components, plus `paymentService.ts` completion notification upgrades.
4. **Preserve & Merge Local Features**: merge `App.jsx` (`/customer/pay/:bookingId` + `/customer/policies` + keep `/manager/*` & `/admin/managers`, no `/admin/training`), `DashboardLayout.jsx` (`AiChatbotModal` + `isGeneralServicesPath`), `DashboardNavbar.jsx` (AI button + Glass UI v4 + keep `manager` nav/bell + `HiOutlineBuildingOffice2` + summary optimization), `Sidebar.jsx` (Glass UI v4 + keep `manager` & `/admin/managers`, no `/admin/training`), `LoginPage.jsx` (animated tabs + Glass UI v4 + keep 5 tabs incl. `Manager` & lazy demo fetch), `AdminBookings.jsx` (Glass UI v4 + keep Proof Photos gallery), `WorkerJobs.jsx` (keep `ServiceProofPhotoCapture` Camera/Gallery + Junior-Senior pairing + debounced `loadJobs`), and keep `WorkerTraining.jsx` & `WorkerDashboard.jsx` Manager connectivity.
5. **Verify**: `npm --prefix server run build` (`tsc`), `npm --prefix client run build` (`vite build`), verify AI route + PaymentCheckout + Manager + LoginPage live in headless browser & API checks, and update Handoff Journal.

### Handoff Journal — Selective Pull & Integration from `servecircle.git/main` (`101d3aa4`)
- **Incoming Features Pulled from `https://github.com/rudrapatel2411/servecircle.git` (`aniket/main` `101d3aa4`)**:
  - **Deploy CI, Health & Config**: `.github/workflows/deploy-main.yml` & `keep-alive.yml`, `render.yaml`, `client/vercel.json`, `.vercelignore`, `client/.env.example`, `server/.env.example`, `server/src/config/env.ts` (`allowedOrigins` + `GEMINI_*` env vars), `GET /api/health/db` in `server/src/app.ts`, `resolveApiUrl` in `client/src/utils/authSession.js`, and `realtimeClient.js`.
  - **Gemini AI Assistant**: `server/src/routes/aiRoutes.ts`, `aiKnowledgeService.ts`, `aiService.ts`, `aiToolsService.ts`, `aiUsageService.ts`, `server/tests/aiIntegration.test.ts`, `@google/genai@^3.9.0` installed, `AiUsageLog` synced to Supabase (`prisma db push --skip-generate` + `prisma generate`), plus `AiChatbotModal.*`, `MovingAiAvatar.jsx`, `aiChatbotEngine.js`, and `DashboardLayout.jsx` integration.
  - **PaymentCheckout, InvoiceReceipt & Glass UI v4**: `PaymentCheckout.jsx/.css`, `InvoiceReceipt.jsx/.css`, `paymentService.ts`, `client/src/components/ui/*`, `client/src/styles/*`, `LandingPage.*`, `PoliciesPage.jsx`, Glass UI v4 customer/B2B/admin/worker layouts, `DashboardNavbar.jsx`, `Sidebar.jsx`, and `LoginPage.jsx` animated pill tabs.
- **Preserved & Merged Local Features**:
  - **Manager Role, Panel & Rookie Training Migration**: kept `UserRole.MANAGER`, `User.managedCentreId`, `server/src/routes/managerRoutes.ts`, `adminRoutes.ts` (`/api/admin/managers` with zero `/api/admin/training/*`), `ManagerDashboard.jsx`, `ManagerTraining.jsx`, `AdminManagers.jsx`, `WorkerTraining.jsx`, `WorkerDashboard.jsx`; merged Manager bottom nav, `Manager Command Center` header label, `GET /api/manager/notifications` + `PATCH /api/manager/notifications/read-all`, and `summary: true` navbar optimization into `DashboardNavbar.jsx`; merged `/admin/managers` and `/manager/*` into `Sidebar.jsx` & `App.jsx` (keeping `/admin/training` removed); merged 5th animated `Manager` role tab + live `/api/auth/demo-workers` & `/api/auth/demo-managers` deduplicated fetches into `LoginPage.jsx` + `AuthPages.css`.
  - **Junior-Senior Progression, Camera/Gallery Proofs, Worker ID Card & Speed Fixes**: preserved `executionService.ts`, `workerRoutes.ts`, `trainingService.ts`, `matchingService.ts`, `AdminBookings.jsx`, `WorkerJobs.jsx`, `ServiceProofPhotoCapture.jsx`, `SeniorJuniorCompanionPanel.jsx`, `WorkerIDCardModal.jsx`, and `WorkerProfile.jsx`.
- **Verification**:
  - `npm --prefix server run build` (`tsc`) and `npm --prefix client run build` (`vite build`, `727` modules, `5.34s`) exited `0`.
  - Live API checks against `http://127.0.0.1:5000`: `GET /api/health/db` (`200`, `db: connected`), `GET /api/auth/demo-managers` (`200`, 4 cities), `GET /api/auth/demo-workers` (`200`, 24 seniors / 166 juniors / 3 rookies), Customer `GET /api/ai/status` (`200`, `persistentStore: true`) & `POST /api/ai/chat` (`200`, returns `replyText` + 4 live catalog recommendations), Manager `/api/manager/overview` & `/api/manager/training/overview` (`200`), Admin `/api/admin/managers` (`200`) & `/api/admin/training/overview` (`404`).
  - Headless Microsoft Edge CDP UI verification against `http://localhost:5173`: `EXCEPTIONS: []` and `hasErrorBoundary: false` across `/` (Landing), `/login` (5 tabs: Customer, Worker, Admin, Manager, B2B -> `manager@gmail.com` login), `/manager` (`Manager Command Center`), `/manager/training`, `/admin` (`City Managers` sidebar, no `Rookie Training`), `/admin/managers`, `/admin/bookings`, `/customer` (+ AI Chatbot Modal open & `/customer/policies`), and `/worker/jobs`.
  - **Pending**: Local git working tree holds all merged files uncommitted (`origin` points to `rudrapatel2411/servecircle-copy`). Ready to commit/push when requested.
