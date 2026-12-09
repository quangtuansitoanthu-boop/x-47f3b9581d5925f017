# Kế hoạch rà soát & sửa lỗi toàn app Android/iOS — 04/12/2026

> **Phạm vi:** tutam-mobile (Web/Android/iOS, Capacitor 7). Không đụng `tutam-main`. Log rà main ngày 04/12 đã có (`docs/journals/tutam-main/2026-12-04.txt`), không có điểm liên quan.
> **Trạng thái:** Đã triển khai và kiểm thử tự động các hạng mục P0, P1, P2, P3 không cần mockup/dependency mới (ngày 04/12/2026). Các hạng mục cần thiết bị thật (Google Sign-In R8, Media3 khóa màn, bàn phím ảo, C3) và hạng mục chờ duyệt mockup/dependency (C4, C10, C12) giữ nguyên danh sách mở.
> **Ngân sách dữ liệu:** **0 HTTP API mới, 0 D1 mới, 0 SQL mới** (giảm `/api/phap-bao/claim` của khách từ 1 về **0 D1**; giảm request 404 thừa khi tải 10 kinh R2).
> Kế thừa: [kế hoạch 24/11](ke-hoach-ra-soat-sua-loi-toan-app-2026-11-24.md), [báo cáo Android 26/10](android-audit-bottlenecks-and-bugs.md).

## 1. Bằng chứng đã thu thập (04/12, 16:49–17:00)

| Bộ kiểm tra | Kết quả |
|---|---|
| `npm run check` | ❌ 1 lỗi: `src/routes/+layout.server.ts:8` — `Property 'env' does not exist on type 'Locals'` |
| `npm run test:unit` | ❌ 2 fail / 4358 pass — cả 2 trong `tests/unit/phap-bao-claim-security.test.ts` |
| `npm run test:copying-editor` | ✅ 35/35 file pass (14 fail ngày 24/11 đã hết) |
| `build:mobile`, `test:e2e`, thiết bị thật/simulator | **Chưa chạy** |
| Đọc code native Android, native iOS, lớp lifecycle `src/lib/browser`, UI mobile | 4 lượt rà song song, chỉ đọc |

> [!WARNING]
> Lúc rà, một phiên khác đang sửa Pháp bảo / Hành trình pháp (`phap-bao.ts`, `+layout.server.ts`, `feature-flags.svelte.ts`, `dharma-journey.ts`… sửa 16:46–16:49). `src/` có 333 file chưa commit. Chưa xác minh trên thiết bị: mọi mục "cần thiết bị" chỉ là kết luận từ code.

## 2. Danh sách lỗi theo ưu tiên

### 🔴 P0 — Lỗi nóng người dùng báo (ảnh chụp 04/12)

| # | Vấn đề | Vị trí | Nguyên nhân gốc (đã xác minh thực nghiệm) | Trạng thái |
|---|---|---|---|---|
| 0 | **Cập nhật ở trang chủ không tải được 10 bộ kinh mới** (`Đã cập nhật: 0 / Chưa tải hoàn tất: 10`: Tứ Thập Nhị Chương, Bát Đại Nhân Giác, Đại Thừa Trang Nghiêm Bảo Vương, Na-Tiên Tỳ-Khưu, Tăng Chi Bộ, Tăng Nhất A-Hàm, Tạp A-Hàm, Trung A-Hàm, Tương Ưng Bộ, Tỳ-Khưu Na-Tiên) + ảnh bìa 10 kinh này bị 404 trước khi tải | [remote-scripture-cache.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/remote-scripture-cache.ts), [remote-scriptures.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/remote-scriptures.ts), [content-update-client.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/content-update-client.ts), [ContentUpdateControl.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/components/home/ContentUpdateControl.svelte), [session-cover.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/session-cover.ts) | (1) Route `/api/public-media/scriptures/...` trong `public-media.ts` chưa được deploy lên Cloudflare Worker nên trả **HTTP 404**, trong khi R2 CDN `https://media.quangtu.vn/scriptures/...` trả **200 OK**, khớp 100% SHA-256 & kích thước và đã có CORS cho `capacitor://localhost`, `https://localhost`, `https://quangtu.vn`. (2) `ContentUpdateControl` truyền tường minh `fetch` làm iOS mất luồng streaming `remoteScriptureFetch` (`CapacitorWebFetch`). (3) `session-cover.ts` chưa map `/api/public-media/` sang `https://media.quangtu.vn/` | ✅ **Đã sửa:** fallback tự động sang `https://media.quangtu.vn/scriptures/...` khi `/api/public-media` trả 404/HTML và ghi nhớ ưu tiên CDN theo TTL (0 request 404 thừa cho 9 cuốn sau); bỏ truyền `fetch` tường minh để khôi phục streaming iOS; bổ sung fallback bìa `/api/public-media/` + `onerror` trong dialog tải kinh |

### 🔴 P1 — Lỗi chức năng thật

| # | Vấn đề | Vị trí | Nguyên nhân gốc (đã xác minh bằng đọc code) | Trạng thái | Nền tảng |
|---|---|---|---|---|---|
| 1 | Bộ chặn fetch hỏng trên **iOS 15–16** | [hooks.client.ts:126](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/hooks.client.ts#L126) | `Response.json()` tĩnh chỉ có từ Safari/iOS 17 | ✅ **Đã sửa** (`new Response('null', ...)`) | iOS 15–16 |
| 1b | Offline tiếng Anh âm thầm rơi về bản tiếng Việt trên iOS 15–16 | [offline-bundled-resolver.ts:294](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/offline-bundled-resolver.ts#L294) | Cùng nguyên nhân `Response.json(english)` | ✅ **Đã sửa** (`new Response(JSON.stringify(...))`) | iOS 15–16 |
| 2 | **Giữ màn hình sáng không hoạt động** khi Lễ Phật / Thanh Tịnh / hẹn giờ tu tập | [wake-lock.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/wake-lock.ts) | Chưa gọi `registerPlugin('ScreenWakeLock')` | ✅ **Đã sửa** (đăng ký `registerPlugin('ScreenWakeLock')` và ưu tiên native trước Web Wake Lock) | Android + iOS |
| 3 | Lỗi kiểu + 2 unit test fail do Pháp bảo đang làm dở | `+layout.server.ts`, `api-handler.ts:509-526`, `phap-bao-claim-security.test.ts` | `+layout.server.ts` đã được phiên khác sửa dùng `platform?.env`; `/api/phap-bao/claim` trước đây gọi D1 cho cả khách | ✅ **Đã sửa** (khách 0 D1, user đăng nhập kiểm cờ + ghi 1 lượt) | Web/API |
| 4 | Có thể **phát hành iOS sai phiên bản** | `ios/App/App.xcodeproj/project.pbxproj`, `.github/workflows/ios-testflight.yml`, `TuTapBridgeViewController.swift` | `BUILD_NUMBER` cố định 1404; có bước QA overlay; bản nâng 1.1.0/1404 chưa stage | ✅ **Đã sửa CI** (`BUILD_NUMBER: ${{ 1404 + github.run_number }}`, bỏ QA overlay, loại RC Xcode). *Lưu ý: vẫn cần stage đủ file trước khi đẩy snapshot phát hành* | iOS release |

### 🟠 P2 — Trải nghiệm / rủi ro Store / cần thiết bị

| # | Vấn đề | Vị trí | Ghi chú & đề xuất |
|---|---|---|---|
| 5 | iOS: hộp xin quyền thông báo hiện lại sau mỗi lần app "active" (kéo Control Center, sheet đăng nhập Google/Apple, chính hộp quyền hệ thống), bỏ qua "Để sau"; người đã từ chối gặp modal vô dụng | [NotificationPromptModal.svelte:182-187, 225-231](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/components/notifications/NotificationPromptModal.svelte#L182) | `handleResumeCheck` reset `dismissedInSession` trên `appStateChange`. Mức hoãn 14 ngày (`startup-notification-prompt.ts:40-52`) không được đọc. Chỉ reset khi thật sự nền→trước (như `native-app-update.ts:111-113`), tôn trọng snooze khi `denied`. Tần suất cần thử máy |
| 6 | iOS: khóa màn hình thì **không có chuông giữa giờ/xả thiền** | `practice-sound-native.ts:39-41`, `practice-audio.ts:299-305` | Âm thanh tu tập native chỉ có Android; iOS rơi về WebAudio, bị bỏ khi `hidden`. Xem cải tiến C3 |
| 7 | Android: Back ở trang chủ gọi `App.exitApp()` → mỗi lần mở lại là cold start + màn chào 3 s; toast viết cứng tiếng Việt | `native-back-button.ts:187-193` | Xem cải tiến C2 (cần anh/chị quyết) |
| 8 | Android: failsafe màn khởi động tăng 15 → 30 s (diff đã stage) | `MainActivity.java:24,75` | Nếu JS lỗi, người dùng nhìn ảnh tĩnh 30 s. Đề xuất quay về ≤ 15 s |
| 9 | Bộ chặn fetch không có deadline → mạng chập chờn (captive portal, sóng yếu) treo thay vì dùng offline | `hooks.client.ts:75-118` | Bọc `run()` bằng `requestDeadline(init?.signal, ~12_000)` từ `network-deadline.ts`. Cần thử máy |
| 10 | Chạm ra ngoài hộp tải kinh khi đang tải sẽ **hủy tải** | `practice/dialog/RemoteScriptureDownloadDialog.svelte:25` → `tu-tap/+page.svelte:2385` | `if (e.target===e.currentTarget && !busy) onClose();` |
| 11 | Nút đóng xem ảnh phóng to nằm dưới tai thỏ/thanh trạng thái | `reader/ReaderImageLightbox.svelte:68,76` | Padding `max(12px, env(safe-area-inset-*))`, trừ inset khỏi `max-height` ảnh. Cần xem trên máy |
| 12 | Tắt viền focus trên mọi thiết bị cảm ứng → người dùng bàn phím rời (iPad/tablet, Full Keyboard Access) không thấy focus | `src/lib/styles/global.css:79-87` | Giữ bỏ `:focus/:active`, bỏ selector `:focus-visible` khỏi 2 rule |
| 13 | Hộp góp ý `max-height:90vh`, bàn phím có thể che nút Gửi | `feedback/FeedbackEmailModal.svelte:268` | `calc(100dvh - 32px - env(safe-area-inset-top) - env(safe-area-inset-bottom))`. Cần xem trên máy |
| 14 | `PrivacyInfo.xcprivacy` khai báo không thu thập dữ liệu, nhưng app lấy email/tên/user ID khi đăng nhập và đồng bộ nội dung | `ios/App/App/PrivacyInfo.xcprivacy` | Khai báo EmailAddress, Name, UserID, OtherUserContent (linked, không tracking, AppFunctionality); đối chiếu nhãn App Store |
| 15 | Thiếu `NSCameraUsageDescription` trong khi admin mở được ô chọn ảnh (`accept="image/*"`) trong app | `ChapterImageInsertDialog.svelte:101`, `ArticleAdminModal.svelte:582` | Nghi vấn: thêm khóa (vi + en) hoặc xác nhận trên máy là không có "Chụp ảnh" |
| 16 | Lời giải thích quyền Thư viện ảnh không khớp chức năng ("Lưu hình ảnh" thật ra lưu vào Files), chỉ có tiếng Việt | `Info.plist`, `TuTapBridgeViewController.swift:873` | Đổi lời hoặc lưu thật vào Photos; bổ sung bản địa hoá |
| 17 | Cần thử trên bản release: Google Sign-In `play-services-auth` 18.1.0 → 20.7.0 (chưa commit) | `android/build.gradle:27` | Thử đăng nhập Google native trên bản R8 trước khi phát hành |
| 18 | Media3: wake mode mới chỉ xét bài hiện tại; bài kế stream có thể khựng khi tắt màn hình; SHA-256 + stat trên main thread | `DharmaPlaybackService.java:54,309-328` (chưa commit) | Dùng `WAKE_MODE_NETWORK` khi có bài http(s) chưa cache trong hàng đợi. Cần thử máy |
| 19 | Widget Tu tập Android không làm mới lúc nửa đêm | `AndroidManifest.xml:81,93,105`, `PracticeWidgetProvider.java:296` | Receiver khai báo trong manifest không còn nhận `DATE_CHANGED` từ API 26. Xem C6 |
| 20 | Trạng thái "Để sau" của notice bị reset khi đổi ngôn ngữ | `shared/ContentExperienceNotice.svelte:15-30` | Effect chạy lại khi `notice` đổi; chỉ reset khi đổi trang/nội dung |

### 🟢 P3 — Dọn dẹp

- `ReaderToolbar.svelte:259,264,274-275`: nhãn `'TẢI VIDEO'`, `'Đã tải đủ'`, `title` chưa i18n → `localeStore.t.readerToolbar`.
- `ca-nhan/+page.svelte` (khối `.cn-admin-feature-toggle`, thông báo góp ý/xoá tài khoản): chuỗi VI/EN viết inline → `t.settings.*`.
- Màu viết cứng mới: `library/ReaderBoundary.svelte:2557,2562` (`#e6b868…`), `practice/reader/PracticePreview.svelte:1030` → token `--gold*`, `--reading-paper-*`.
- `tu-tap/chep-kinh/+page.svelte:2694–2865`: cỡ chữ px cố định, highlight `#ffe58f` (:2959-2961) → xem C10.
- `{#each}` thiếu key: `ReaderToolbar.svelte:187`, `audio/AudioMiniPlayer.svelte:1044`, `audio/AudioCatalog.svelte:1068`.
- `audio/AudioCatalog.svelte:1191` `font-size:small` → `var(--font-size-label)`.
- `MindfulCommunity.svelte:510` `.policy-info-btn{min-height:40px}` → `var(--touch-target-size)`.
- `NotificationBell.svelte:731-733`: trạng thái chưa đọc chỉ là chấm `aria-hidden` → thêm chữ sr-only.
- `PdfCanvasReader.svelte:2078-2080`: `role="list"` không có `listitem`.
- `styles/ui-refresh.css` (~675): bỏ `select` khỏi rule 16px — cần kiểm iOS web có zoom khi focus.
- Tên kinh chưa chắc viết hoa toàn bộ: `RemoteScriptureDownloadDialog.svelte:36`, `PracticeCatalog.svelte:265/921` (dữ liệu nguồn lẫn hoa/thường) — kiểm dữ liệu rồi thêm `text-transform: uppercase`.
- iOS 15.0–15.3: `Object.hasOwn` (`divination-audio.ts:46`), `.at(-1)` (`copying-layout.ts:300`) → cú pháp cũ.
- `import()` thiếu `.catch`: `+layout.svelte:405`, `NotificationPromptModal.svelte:227`.
- Thông báo không có `extra.target` mở `/tu-tap` (`native-app-links.ts:144`).
- `NativeStartupNotificationPrompt.svelte` không được dùng ở đâu.
- iOS: `StatusBar.setBackgroundColor` với màu không hợp lệ treo chuỗi cập nhật (`native-system-bars.ts:121-124`) → kiểm hex trước hoặc bỏ trên iOS.
- iOS: thử Web Wake Lock trước native (`wake-lock.ts:59-73`) — gộp vào P1 #2.
- Android: GoogleAuth đăng ký 2 lần (`MainActivity.java:186`); `res/raw/keep.xml` giữ ~1,25 MB ảnh không dùng; `res/xml/file_paths.xml` `<external-path path=".">` quá rộng.
- CI: `ios-verify.yml` dùng Xcode 26.2 cũ hơn bản phát hành; bước "QA overlay" trong workflow phát hành; thiếu `Podfile.lock`; runner `xcode-27` cần xác nhận.
- Tài liệu: `GEMINI.md` nhắc `ios-device-ipa.yml` / artifact `tutap-device-ipa` không còn tồn tại (workflow thật: `ios-testflight.yml`).

## 3. Đã sửa so với kế hoạch 24/11

| Mục 24/11 | Trạng thái 04/12 |
|---|---|
| #1 Notice "Lưu ý nội dung" không tự ẩn | ✅ `ContentExperienceNotice.svelte:33` kiểm `remainingSeconds > 0 && !dismissed`; có nút đóng, chạm 44px |
| #2 Deep link khởi động phát lại | ✅ Test đã thống nhất contract `_v2`; cold/warm đúng (vẫn cần thử máy) |
| #3 Chuông: đánh dấu đã đọc | ✅ `class:unread` / `class:mindful-item` |
| #4 a11y bộ lọc Cộng đồng | ✅ Đổi sang nhóm pill `role="group"` + `aria-pressed` |
| #5 Toolbar 36px | ⏳ Mobile/native đã 44px; web > 768px vẫn 36px — chờ quyết |
| #7 Màu giấy toolbar | ✅ Dùng `--reading-paper-*` |
| #8 Cỡ chữ đồng hồ notice | ✅ `var(--font-size-meta)` |
| #9 Nhãn media toolbar | ⏳ Còn mở (P3) |
| 14 fail `test:copying-editor` | ✅ 35/35 pass |

Giữ tốt: hộp cập nhật Store và hộp quyền thông báo không mở đè nhau; plugin JS đều có đăng ký iOS hoặc được chặn riêng Android; không lưu token trong `localStorage`; không dò `userAgent` trong `src/lib/browser`; listener trong root layout đều được dọn.

## 4. Cải tiến đề xuất cho app

Các cải tiến dưới đây rút từ đợt rà (không phải ý tưởng chung chung). Không tự triển khai; mỗi mục cần anh/chị chọn.

| # | Cải tiến | Lợi ích cho người dùng | Nền tảng | Công sức | Duyệt UI? | Dependency | Ngân sách |
|---|---|---|---|---|---|---|---|
| C1 | Bật lại giữ sáng màn hình native khi tu tập (gắn với P1 #2) | Không tắt màn giữa lúc lạy/niệm/thiền | Android + iOS | Nhỏ | Không | Không | 0 |
| C2 | Back ở trang chủ → **thu nhỏ app** (`App.minimizeApp()` có sẵn trong `@capacitor/app` 7) thay vì đóng hẳn; i18n toast | Mở lại tức thì, giữ trang đang đọc/nghe, khớp hành vi Android 12+ | Android | Nhỏ | Không (đổi hành vi — cần đồng ý) | Không | 0 |
| C3 | Chuông thiền iOS khi khóa màn: thêm `practiceSound` vào DharmaAudio iOS (AVAudioPlayer), hoặc tối thiểu lên lịch chuông xả thiền bằng `@capacitor/local-notifications` có sẵn | Thiền có chuông đúng giờ như Android | iOS | Vừa (native Swift) / Nhỏ (notification) | Không | Không | 0 |
| C4 | Hỏi quyền thông báo "lịch sự": tôn trọng "Để sau" 14 ngày, chỉ hỏi lại khi thật sự mở lại app; người đã từ chối → nút mở Cài đặt thay vì modal lặp | Bớt phiền, tăng tỷ lệ bật nhắc nhở | iOS (chính), Android | Nhỏ | **Có** (đổi nội dung modal) | Không | 0 |
| C5 | Deadline ~12 s cho GET qua bộ chặn → tự dùng cache/offline khi mạng chập chờn | App không treo ở vùng sóng yếu | Android + iOS | Nhỏ | Không | Không | 0 (không thêm request) |
| C6 | Widget Tu tập tự làm mới lúc nửa đêm (dùng alarm TICK sẵn có của widget lịch) | Widget không hiện số liệu hôm qua | Android | Nhỏ | Không | Không | 0 |
| C7 | Gọn APK & khởi động: bỏ ảnh thừa trong `keep.xml` (~1,25 MB), bỏ đăng ký GoogleAuth trùng, failsafe màn chào ≤ 15 s | Tải/cài nhẹ hơn, khởi động gọn hơn, không kẹt màn chào | Android | Nhỏ | Không | Không | 0 |
| C8 | CI phát hành iOS an toàn: build number tự tăng (`github.run_number`), cùng Xcode cho verify & release, bỏ bước QA overlay, commit `Podfile.lock` | Tránh upload hỏng / sai phiên bản | iOS CI | Nhỏ | Không | Không | 0 |
| C9 | Hoàn thiện nhãn quyền riêng tư Apple (privacy manifest, camera, thư viện ảnh vi/en) | Giảm rủi ro bị từ chối duyệt | iOS | Nhỏ | Không | Không | 0 |
| C10 | Chép kinh theo cài đặt "chữ lớn": đổi cỡ chữ px sang token theo `--ui-font-scale` | Người lớn tuổi đọc/chép dễ hơn | Cả 3 | Vừa | **Có** (mockup 375px + desktop, sáng/tối) | Không | 0 |
| C11 | Hiện viền focus cho bàn phím rời / Switch Control | Truy cập tốt hơn trên iPad/tablet | Cả 3 | Nhỏ | Nhẹ (chỉ khi dùng bàn phím) | Không | 0 |
| C12 | *(Tuỳ chọn)* Lời mời đánh giá app trong ứng dụng sau vài phiên tu tập hoàn tất | Tăng đánh giá Store | iOS (SKStoreReviewController, không thư viện); Android cần `com.google.android.play:review` | Vừa | **Có** | **Android cần dependency mới — phải duyệt** | 0 |

Còn mở ở kế hoạch cũ, không lặp lại ở đây: F05–F08 trong [app-ux-mobile-improvement-plan-2026-10-26.md](app-ux-mobile-improvement-plan-2026-10-26.md) (thẻ "Tiếp tục đọc", trạng thái trống, đưa hành động tu tập lên đầu); widget hiện tiến độ từng công cụ trong [ke-hoach-cai-tien-giao-dien-toan-dien-2026-11-06.md](ke-hoach-cai-tien-giao-dien-toan-dien-2026-11-06.md) (Đợt 3).

## 5. Thứ tự thực hiện đề xuất

```mermaid
flowchart LR
  A["P1 #1 iOS Response.json"] --> B["P1 #2 + C1 Wake lock"]
  B --> C["P1 #3 Pháp bảo (phiên đang làm)"]
  C --> D["P1 #4 + C8 Stage & CI iOS"]
  D --> E["P2 không đổi UI: #8 #9 #10 #19 + C2 C5 C6 C7"]
  E --> F{"Duyệt mockup C4 C10 C11"}
  F --> G["P2 UI #11 #12 #13 + P3"]
  G --> H["npm test + build:mobile"]
  H --> I["Thử thiết bị thật Android + iOS"]
```

Mỗi bước theo TDD: viết test RED → sửa tối thiểu → test đúng owner + `npm run check` → `npm run build:mobile`.

## 6. Trạng thái sau đợt triển khai 04/12/2026

- **Đã sửa & xác minh tự động:** P0 (#0 cập nhật 10 kinh R2 + streaming iOS + bìa kinh), P1 (#1, #1b, #2/C1, #3, #4/C8 CI), P2 (#5 iOS resume prompt + `onActiveChange`, #7/C2 Android `minimizeApp` + toast i18n, #8 failsafe 15 s, #9/C5 deadline 12 s, #10 chặn chạm nhầm khi đang tải, #11 safe-area lightbox, #12/C11 giữ `:focus-visible`, #13 `100dvh` + safe-area hộp góp ý, #14/C9 `PrivacyInfo.xcprivacy`, #15 `NSCameraUsageDescription`, #18 Media3 wake mode toàn queue, #19/C6 midnight tick widget Tu tập, #20 `untrack` notice), và các mục P3 chính (i18n `ReaderToolbar`, `Object.hasOwn`/`.at(-1)`, `.catch` dynamic import, `StatusBar.setBackgroundColor` hex guard, bỏ trùng `GoogleAuth`, gọn `file_paths.xml`, token màu `PracticePreview`, 44px `.policy-info-btn`, `sr-only` chuông thông báo, `role="listitem"` PDF bookmark, key `{#each}` + chữ hoa tên kinh).
- **Giữ nguyên theo contract test:** `ReaderToolbar` desktop giữ 36px (mobile ≤768px và native đã 44px — theo `reader-phase5.test.ts:100`); `.reader-resume-btn` giữ màu cố định theo `reader-resume-button-contrast.test.ts`; `keep.xml` giữ nguyên theo `android-r8.test.ts:26-28`; `NSPhotoLibraryAddUsageDescription` giữ đúng mục đích Share Sheet theo `ios-native-plugins.test.ts:32`.
- **Còn cần kiểm trên thiết bị thật:** Google Sign-In bản release R8 (#17), Media3 chuyển bài khi khóa màn hình (#18), bàn phím ảo, chuông khóa màn iOS (C3).
- **Chờ duyệt riêng trước khi code (nếu anh/chị muốn làm tiếp):** C4 (đổi UI modal thông báo + nút mở Cài đặt — cần mockup), C10 (tỷ lệ chữ lớn màn Chép kinh — cần mockup), C12 (lời mời đánh giá Store — cần mockup + duyệt thêm dependency Android).

## 7. Giới hạn

- Chưa chạy `build:mobile`, e2e, Android emulator hay iOS simulator/thiết bị (Windows không có Xcode).
- Các mục native, bàn phím ảo, âm thanh khi khóa màn, widget, deep link cần thử trên máy thật trước khi kết luận.
- Working tree đang thay đổi bởi phiên khác; số dòng có thể lệch nhẹ khi mở file.
