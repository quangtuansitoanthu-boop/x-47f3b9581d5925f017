# Engineering & Coding Standards — Quy tắc Lập Trình TuTam Mobile (Antigravity & Gemini)

Tài liệu này là **nguồn sự thật tối thượng (Single Source of Truth)** về quy chuẩn kỹ thuật, kỷ luật lập trình, ranh giới kiến trúc và quy trình làm việc cho trợ lý AI (Antigravity / Gemini) và lập trình viên trong dự án **TuTam Mobile**.
Bộ quy tắc này đồng bộ trực tiếp với `AGENTS.md` và `docs/code-standards.md` cho codebase hợp nhất duy nhất **tutam-mobile** (Svelte 5 Runes, Capacitor 7, Cloudflare Workers/D1/R2 — chạy toàn bộ Web `quangtu.vn`, Android và iOS).

---

## 0. NGUYÊN TẮC VÀNG & ĐIỀU RĂN TỐI THƯỢNG (THE IRON LAWS)

1. **Đọc trước, sửa sau — Bắt buộc đọc `docs/APP_LOG.md` đầu tiên:**
   - Trước khi bắt tay vào bất kỳ tác vụ nào, mọi AI (`Codex`, `Gemini`, `Claude`, `Cursor`) **bắt buộc đọc `docs/APP_LOG.md` đầu tiên** để nắm rõ toàn bộ kiến trúc, vị trí file, chức năng từng màn hình/module và các thay đổi gần nhất mà **không cần quét lại toàn bộ app** (chỉ mở tiếp đúng file liên quan tới yêu cầu). Nếu `docs/APP_LOG.md` chưa có hoặc bị mất, phải tạo lại đầy đủ trước khi làm việc.
   - Trước khi sửa bất kỳ file nào, bắt buộc đọc file liên quan và tất cả file import/sử dụng nó. Không bao giờ đoán mò cấu trúc.
2. **Phương pháp gỡ lỗi có hệ thống (`systematic-debugging`):**
   - *NO FIXES WITHOUT ROOT CAUSE INVESTIGATION FIRST* (Không sửa code khi chưa tìm ra nguyên nhân gốc).
   - Tuyệt đối không thử hú họa, đoán mò hoặc fix tạm ở phần ngọn (symptom fix).
   - Quy trình: (1) Thu thập log & stack trace -> (2) Cô lập phạm vi -> (3) Đặt giả thuyết & Kiểm chứng -> (4) Sửa tối giản, đúng bản chất.
3. **Phát triển theo hướng kiểm thử (`test-driven-development`):**
   - *NO PRODUCTION CODE WITHOUT A FAILING TEST FIRST* (Không viết code tính năng nếu chưa có test thất bại).
   - Chu trình Red-Green-Refactor: (1) Red: viết test định nghĩa hành vi và xác nhận test FAIL -> (2) Green: viết code tối thiểu để PASS -> (3) Refactor: tối ưu, dọn sạch code nhưng test vẫn pass.
4. **Xác minh thực tế trước khi khẳng định (`verification-before-completion`):**
   - *EVIDENCE BEFORE ASSERTIONS ALWAYS* (Bằng chứng thực tế luôn đi trước lời khẳng định).
   - Tuyệt đối không khẳng định "đã xong", "code chạy tốt" nếu chỉ dựa trên phỏng đoán. Phải chạy lệnh kiểm tra thực tế trong terminal và kiểm tra kết quả pass thành công.
5. **Thay đổi nhỏ nhất đủ giải quyết vấn đề (Minimal Diff):**
   - Không tự ý refactor, đổi tên, format lại code ngoài phạm vi yêu cầu.
6. **Không tự thêm dependency:**
   - Cần thư viện mới → dừng lại, giải trình lý do + các giải pháp thay thế, chờ người dùng phê duyệt rõ ràng.
7. **Không bịa API:**
   - Khi không chắc chắn về API của Svelte 5, Capacitor 7, Cloudflare D1/R2 hay thư viện khác: đọc `node_modules`, đọc tài liệu trong repo hoặc hỏi người dùng. Không viết theo trí nhớ.
8. **Chống hồi quy là điều kiện hoàn tất (Anti-Regression):**
   - Mọi thay đổi phải bảo toàn contract, dữ liệu và hành vi cũ của bản app đã phát hành trên thiết bị người dùng.
9. **Tối ưu request D1 & Backend Cloudflare:**
   - Tính toán số request HTTP, số lần gọi D1, số câu SQL và rows đọc/ghi trước khi viết code.
10. **Không lãng phí tài nguyên & ngữ cảnh:**
    - Tận dụng component, helper, API có sẵn trước khi viết mới. Chỉ tìm kiếm có mục tiêu, không nạp toàn bộ repo vào context.
    - **Chỉ chạy test phần mới hoặc phần vừa có chỉnh sửa/điều chỉnh (Cấm test tràn lan phần cũ không đụng tới):** Khi kiểm thử và rà lỗi app (Web / Android / iOS), chỉ chạy test tập trung vào các chức năng mới, các file/module/màn hình vừa có chỉnh sửa, điều chỉnh và các luồng trực tiếp import/phụ thuộc vào chúng. Các phần trước đây đã pass ổn định mà đợt code hiện tại không động đến thì **không cần chạy lại** để tránh lãng phí thời gian và tài nguyên (trừ khi người dùng yêu cầu rõ chạy full release gate).
11. **Quy tắc Build & Sync (Không build bừa, luôn luôn sync):**
    - **Test Android mặc định trên máy ảo Android Studio — Tự tạo APK test không cần hỏi nhưng test xong bắt buộc tự xóa:** Các bản test Android **mặc định tự động tạo `.apk` (không cần hỏi trước)** để cài và chạy trực tiếp lên máy ảo Android Studio `Pixel_7` (cửa sổ GUI hiển thị rõ ràng, `installDebug` / `adb install -r`) cho người dùng dễ kiểm tra, và **ngay sau khi test xong bắt buộc phải tự xóa sạch các file `.apk` vừa sinh ra** (`android/app/build/outputs/apk/**/*.apk` và file `.apk` tạm của lần test). Chỉ giữ file cài đặt hoặc chạy đóng gói phát hành (`bundleRelease` sinh AAB, `assembleRelease` xuất APK phát hành, hoặc build IPA) khi người dùng yêu cầu rõ ràng.
    - **Luôn rà soát tiêu chuẩn Google Play / Apple App Store mới nhất khi build AAB hoặc đẩy GitHub build IPA (bắt buộc):** Mỗi khi người dùng yêu cầu build AAB hoặc đẩy GitHub để build app lên Apple, bắt buộc tra cứu chính sách & yêu cầu kỹ thuật mới nhất của Google/Apple tại thời điểm đó (`targetSdkVersion`, `16 KB page size`, Edge-to-Edge, Foreground Service, Xcode/iOS SDK tối thiểu, `PrivacyInfo.xcprivacy`, Sign in with Apple, xóa tài khoản trong app, liên kết ngoài...) đối chiếu với dự án, rồi **báo cáo rõ cho người dùng** có cần nâng cấp hay điều chỉnh tính năng/cấu hình nào để được duyệt lên cửa hàng hay không (chờ người dùng đồng ý trước khi nâng cấp/sửa tính năng).
    - **Luôn dùng Xcode mới nhất khi GitHub Actions build đẩy lên Apple (bắt buộc):** Khi dùng GitHub Actions để build IPA tải lên TestFlight / App Store Connect (`.github/workflows/ios-testflight.yml`), bắt buộc kiểm tra và luôn cấu hình sử dụng phiên bản **Xcode ổn định mới nhất** có sẵn trên runner (cập nhật đồng bộ `runs-on`, `DEVELOPER_DIR` và kiểm tra iOS SDK tương ứng) để đáp ứng yêu cầu SDK của Apple.
    - **Key App Store Connect cục bộ & luồng tải IPA lên Apple:** File key `.p8` lưu cục bộ tại `cer/appstore-connect/AuthKey_N4753PL59C.p8` kèm metadata tại `cer/appstore-connect/asc-config.json` (bản gốc dự phòng: `.artifacts/ios-handoff/signing-20261031/AuthKey_N4753PL59C.p8`). `cer/` và `*.p8`/`*.p12`/`*.cer`/`*.mobileprovision` đã chặn trong `.gitignore`; cấm commit lên Git/GitHub (đặc biệt repo `x-47f3b9581d5925f017`), cấm đưa vào `static/`/`build/`/`android/`/`ios/`, cấm in nội dung khóa riêng ra chat/log/prompt. Đẩy snapshot sạch bằng `GIT_INDEX_FILE` riêng, build IPA ký số bằng `.github/workflows/ios-device-ipa.yml`, tải artifact `tutap-device-ipa` và upload lên Apple bằng Node.js (`node --use-system-ca`) đọc trực tiếp file `.p8` từ đĩa.
    - **Key S3 Archive.org cục bộ (`@t_quang531`):** Bộ khóa S3 dùng để upload/cập nhật audio/video pháp thoại lên Archive.org được lưu cục bộ tại `cer/archive-org/s3-keys.json` (thư mục `cer/` đã chặn trong `.gitignore`). Khi cần tải lên Archive.org, đọc trực tiếp file JSON này từ đĩa bằng Node.js (`https://s3.us.archive.org`, header `Authorization: LOW <access_key>:<secret_key>`) để upload tự động không cần hỏi lại người dùng. Cấm commit lên Git/GitHub, cấm đưa vào `static/`/`build/`/`android/`/`ios/`, và cấm in `access_key`/`secret_key` ra chat, log hoặc tài liệu.
    - **Đẩy nhánh test lên GitHub qua `push-github-test.cmd` (bắt buộc):** Khi cần đẩy snapshot sạch (tạo bằng `GIT_INDEX_FILE` riêng, nối cha từ nhánh QA sạch trên `ios-test` như `0d392cb2` — **không** nối cha từ `master` vì lịch sử `master` chứa `tu-tap-android.apk` > 100 MB gây lỗi `GH001`; chỉ stage mã nguồn sạch và loại bỏ `cer/`, khóa bí mật, `*.apk`/`*.aab`/`*.ipa`, `docs/previews/*.html`, `output/`, `build/`, `.artifacts/`, `tests/e2e/.wrangler/`, `ios/App/App/public/`) lên repo công khai `ios-test` (`tutam-ios-test`) để chạy test Android/iOS trên GitHub Actions, cập nhật `REMOTE=` và `BRANCH=` trong file `push-github-test.cmd` tại thư mục gốc dự án (dùng `git -c credential.username=quangtuansitoanthu-boop push -f` để tự chọn đúng tài khoản đã lưu trong Git Credential Manager khi máy có nhiều tài khoản GitHub) rồi **tự mở chạy trực tiếp bằng `Start-Process cmd.exe /c ...`** (hoặc chạy trực tiếp lệnh `git -c credential.username=quangtuansitoanthu-boop push -f`) để hiện cửa sổ CMD tương tác (Git Credential Manager bật đăng nhập được ngay nếu cần), không bắt người dùng tự gõ lệnh tay. File `push-github-test.cmd` chỉ dùng cục bộ (chặn trong `.gitignore`).
    - **Nhắc cập nhật phiên bản Cloudflare (bắt buộc):** Mỗi khi build AAB hoặc đẩy mã lên GitHub để build IPA tải lên Apple Store, phải nhắc trực tiếp người dùng nhớ cập nhật `NATIVE_APP_UPDATES` để app cũ hiện khung nhắc cập nhật. Cập nhật riêng Android/iOS khi bản mới đã thực sự có trên Store; nếu đang chờ duyệt, nhắc thực hiện sau khi lên Store. Theo mục 5 và 5d của [AGENTS.md](AGENTS.md); lời nhắc không tự cấp quyền thay đổi production.
    - **Luôn luôn sync Android & iOS bằng `npm run build:mobile` sau khi sửa xong bất kỳ lỗi nào (CẤM chạy trần `npx cap sync`):** Sau khi hoàn thành sửa bất kỳ lỗi nào (bugfix, UI, tính năng), BẮT BUỘC phải chạy `npm run build:mobile` (hoặc `--platform ios` / `--platform android`) để build đúng bundle lọc riêng từng nền tảng vào `android/app/src/main/assets/public/` và `ios/App/App/public/`. Tuyệt đối không chạy trần `npx cap sync` / `npx cap copy` để đồng bộ web bundle vì sẽ chép nhầm bundle Android sang iOS.
12. **Bảo toàn code đã ổn định, sửa đúng phần được yêu cầu & báo cáo trước khi sửa code cũ:**
    - Mọi phần chức năng có code đã chạy ổn định tuyệt đối không được tự ý sửa, refactor hay làm ảnh hưởng trong các tác vụ không liên quan.
    - Khi có yêu cầu, chỉ làm đúng phần được yêu cầu và **ưu tiên chỉ thêm code mới, không động đến code cũ đang chạy ổn định**; **trường hợp bắt buộc phải sửa code cũ thì phải báo cáo rõ lý do, phạm vi ảnh hưởng và chờ người dùng đồng ý trước khi sửa**.
    - Nếu nhận thấy việc sửa phần này phát sinh nhiều nhược điểm, rủi ro hoặc tác dụng phụ đáng kể, phải báo cáo rõ lại cho người dùng trước khi thực hiện hoặc mở rộng phạm vi.
13. **Một codebase hợp nhất — Tính năng App có thể đẩy lên Web, nhưng giao diện giữ nguyên hiện trạng App riêng — Web riêng:**
    - Web (`quangtu.vn`), Android và iOS dùng chung duy nhất một thư mục `tutam-mobile`. Sau mỗi lần App có tính năng/nội dung/API mới, **có thể đẩy lên Web**, nhưng **giao diện hiện trạng của App và giao diện hiện trạng của Web phải giữ tách biệt độc lập** trừ khi người dùng yêu cầu rõ sửa giao diện bên kia.
    - Mặc định mọi chỉnh sửa giao diện cho App phải cô lập bằng `isNativeApp()` / `nativePlatform()` hoặc `:root[data-native-app='true']` để khi đẩy code lên `quangtu.vn` không làm đổi giao diện hiện có của Web (`:root:not([data-native-app='true'])`). Khi đưa tính năng mới của App lên Web, gắn đúng vào khung giao diện hiện hữu của Web mà không làm xáo trộn bố cục Web đang có.
    - **Trước khi đẩy (deploy) lên Web `quangtu.vn`, bắt buộc luôn phải hỏi người dùng và chờ xác nhận đồng ý rõ ràng** (tuyệt đối không tự ý deploy, kể cả khi có tính năng mới hay thay đổi đụng tới **API server, D1/R2, dữ liệu đối chiếu phía máy chủ** mà App gọi về); các chỉnh sửa riêng App/native chưa cần lên Web chỉ chạy `npm run build:mobile`.
14. **Cấm tự ý động đến phần thông báo trừ khi người dùng yêu cầu rõ ràng (và phải kiểm tra cực kỳ kỹ khi sửa thông báo):**
    - Tuyệt đối không sửa, refactor hay làm thay đổi hành vi phần thông báo (`ReminderScheduler`, `ReminderReceiver`, `practice-reminder-service`, `native-notifications`, `NotificationPromptModal`, `PracticeReminderCard`, patch iOS `LocalNotificationsPlugin`) khi xử lý các tác vụ khác ngoài phạm vi thông báo.
    - Chỉ khi người dùng yêu cầu rõ ràng sửa/cập nhật phần thông báo mới được động vào, và khi đó **bắt buộc phải kiểm tra thật kỹ**: đối chiếu đủ Android (lập lịch nền, quyền, **không** tự dùng `AlarmManager.setAlarmClock`), iOS (giới hạn 64 slot `UNUserNotificationCenter`, vòng đời mở lại app) và Web, chạy đủ test tự động liên quan và test thực tế trên máy ảo `Pixel_7` ở trạng thái **đóng app (kill process) & qua đêm / Deep Doze** trước khi báo hoàn thành.
15. **Cấm tự ý động đến phần Chép kinh trừ khi người dùng yêu cầu rõ ràng:**
    - Phần Chép kinh (`src/routes/tu-tap/chep-kinh/*`, `RichCopyEditor.svelte`, `src/lib/browser/scripture-copying-*`, `copying-caret.ts`, `copying-rich-text.ts`, `copying-layout.ts`, `copying-completion.ts`, `src/lib/server/services/scripture-copying.ts`, `src/lib/styles/copying-fonts.css` và ngoại lệ chọn chữ / IME tiếng Việt Telex/VNI) đã hoạt động ổn định — tuyệt đối không sửa, refactor hay làm ảnh hưởng trong các tác vụ khác.
    - Nếu người dùng yêu cầu làm thêm ở phần Chép kinh: **ưu tiên chỉ thêm phần code mới, không động đến code cũ đang chạy ổn định**; **trường hợp bắt buộc phải sửa code cũ thì phải báo cáo rõ lý do, phạm vi ảnh hưởng và chờ người dùng đồng ý trước khi sửa**.

---

## 1. TECH STACK CHUẨN (CẤM TỰ Ý ĐỔI)

- **Frontend Framework:** Svelte 5 (sử dụng 100% cú pháp Runes) + SvelteKit 2.
  - Web: `@sveltejs/adapter-cloudflare` (giữ SSR trên Web).
  - Mobile: `@sveltejs/adapter-static` khi `CAPACITOR_BUILD=1` (SPA tĩnh xuất vào thư mục `build/`).
  - Không đặt `ssr = false` trên toàn dự án.
- **Mobile Container:** Capacitor 7 (`@capacitor/core`, `@capacitor/android`, `@capacitor/ios`).
- **Ngôn ngữ:** TypeScript 5 (Strict mode theo `tsconfig.json`). Giữ các module JS hiện có, không tự convert ngoài nhiệm vụ.
- **Package Manager:** `npm` + `package-lock.json`, Node.js 24. Chỉ dùng một loại, không tạo/cập nhật lockfile khác; không tự xóa lockfile có sẵn.
- **Backend / Cloud Services:** Cloudflare Workers (SvelteKit server endpoints) + D1 (SQLite serverless) + R2 (Storage); scheduled Worker riêng tại `src/jobs/`.
- **Styling:** CSS variables tại `src/lib/styles/tokens.css` và `docs/design-guidelines.md`.
- **State & Server Cache:** Svelte 5 Class Stores + `@tanstack/svelte-query` (query keys quản lý tập trung tại `src/lib/browser/server-state.ts`).
- **Testing:** Vitest (Unit/Integration) + Playwright (E2E).

---

## 2. CẤU TRÚC THƯ MỤC & RANH GIỚI TRÁCH NHIỆM

```
src/
├── routes/                  # SvelteKit routes (+page, +layout, +server API)
│   ├── api/                 # RESTful API endpoints (chạy trên Cloudflare Worker)
│   ├── auth/ & oauth/       # Luồng đăng nhập, xác thực OAuth
│   └── tu-tap/, kinh-sach/, phap-thoai/... # Các màn hình tính năng chính của ứng dụng
├── lib/
│   ├── components/          # UI Components tái sử dụng (không import Capacitor trực tiếp)
│   │   ├── layout/          # MasterShell, SiteHeader, SiteFooter, MobileBottomNav
│   │   └── admin/           # Shared editor, article editor
│   ├── stores/              # Global state dạng Svelte 5 runes (*.svelte.ts)
│   ├── browser/             # Lớp bọc Native/Browser API, lifecycle, query keys (luôn có web fallback)
│   ├── domain/              # Logic nghiệp vụ thuần (Pure functions, không dính UI/DB)
│   ├── server/              # Server-only: auth, db/migrations, repositories, services
│   ├── contracts/           # Zod schemas & TypeScript DTOs dùng chung Client-Server
│   ├── i18n/                # Ngôn ngữ, bản dịch và localization
│   ├── styles/              # tokens.css, global.css và CSS theo module
│   ├── utils/               # Helper thuần túy, không phụ thuộc UI
│   └── types/               # Kiểu dữ liệu TypeScript dùng chung
static/                      # Asset tĩnh (icon, splash, fonts)
android/ & ios/              # Native project do Capacitor sinh (hạn chế sửa tay)
src/jobs/                    # Scheduled Worker độc lập
docs/                        # Toàn bộ tài liệu kiến trúc, API contract, session logs
```

### Ranh giới nghiêm ngặt:
- **Client tuyệt đối không import `$lib/server/*`** hoặc chứa secret/credential Cloudflare.
- **UI Components không import trực tiếp `@capacitor/*`**: Luôn gọi qua lớp abstraction tại `$lib/browser/`.
- **Domain Logic là pure**: Logic nghiệp vụ nằm tại `$lib/domain/`, độc lập hoàn toàn với Svelte UI và D1 database.
- **MasterShell sở hữu shell**: `src/routes/+layout.svelte` sở hữu chrome dùng chung, session bootstrap, PWA registration; route con chỉ quản lý nội dung của riêng nó.

---

## 3. QUY TẮC SVELTE 5 (RUNES ONLY)

1. **Chỉ dùng cú pháp Runes:**
   - State: `$state(...)`, `$state.raw(...)` cho dữ liệu lớn không cần deep reactivity.
   - Derived: `$derived(...)`, `$derived.by(...)`. Luôn ưu tiên dùng `$derived` thay vì `$effect`.
   - Props: `let { prop1, prop2 = defaultValue }: Props = $props();`.
   - Effect: `$effect(...)` chỉ dùng khi tương tác với ngoại cảnh (DOM, timer, native listener). Bắt buộc phải có cleanup `return () => { ... }`.
2. **Cấm trộn cú pháp Svelte 4:** Tuyệt đối không dùng `export let`, không dùng reactive declarations `$:`.
3. **Kích thước component:** Giữ component nhỏ gọn (< 200 dòng). Vượt quá ngưỡng này cần chủ động đề xuất tách nhỏ.
4. **Tránh can thiệp DOM thủ công:** Ưu tiên dùng `bind:`, Svelte actions, hoặc cấu trúc điều kiện `{#if}`, `{#each}`.
5. **Danh sách phải có key:** Mọi vòng lặp `{#each}` đều phải có key định danh: `{#each items as item (item.id)}`.
6. **Môi trường trình duyệt an toàn:** Không truy cập `window`, `document`, `localStorage` trong lúc render SSR. Chỉ dùng trong `onMount` hoặc sau `if (browser)`.
7. **Bảo mật render:** Tuyệt đối không dùng `{@html}` với dữ liệu từ người dùng hoặc nguồn không đáng tin cậy.

---

## 4. QUY CHUẨN THIẾT KẾ UI/UX, DUYỆT THIẾT KẾ & TRÌNH BÀY NỘI DUNG

### 4.1 Duyệt UI/UX trước khi code (Bắt buộc)
- **Duyệt trước khi code mọi chức năng mới có giao diện, kể cả nhỏ:** Tạo bản xem trước trực quan (mockup hoặc prototype tách biệt) theo hệ thống thiết kế hiện có, thể hiện bố cục mobile/desktop, nội dung chính, luồng thao tác và các trạng thái (loading/error/empty).
- Trình người dùng duyệt và **chờ xác nhận rõ ràng** trước khi triển khai bất kỳ code nào vào ứng dụng (kể cả UI, API hay service liên quan). Không coi sự im lặng là đồng ý.
- **Bám sát bản duyệt:** Giữ đúng bố cục, tokens, nội dung, điều hướng, trạng thái responsive đã chốt; không tự ý "sáng tạo" hay đổi thiết kế ngoài bản duyệt.

### 4.2 Tokens & Chống rập khuôn (Anti-AI Slop)
- **Nguồn sự thật thiết kế:** Đọc `getdesign.md` và dùng CSS variables tại `src/lib/styles/tokens.css` kết hợp `docs/design-guidelines.md`.
- **Cấm hardcode:** Mọi màu sắc, cỡ chữ, radius, shadow, khoảng cách phải dùng CSS variables (ví dụ: `var(--color-primary)`, `var(--radius-md)`). Font chữ giao diện dùng `var(--font-app)`.
- **Chống rập khuôn (Anti-AI Slop):** Tránh các giao diện tím gradient rập khuôn vô hồn, bo góc thiếu kiểm soát, căn giữa đơn điệu. Màu sắc và typography phải trang nhã, ấm áp, sâu sắc, đúng tinh thần Tu Tâm.

### 4.3 Chuẩn Mobile bắt buộc (Quy tắc Mobile luôn thắng)
- **Safe Area:** Tôn trọng notch, tai thỏ, thanh điều hướng với `env(safe-area-inset-top)`, `env(safe-area-inset-bottom)`.
- **Vùng chạm (Touch Target):** Tối thiểu **44×44px** cho mọi nút bấm, link hoặc icon tương tác.
- **Bàn phím ảo:** Input tự động cuộn hiển thị rõ ràng, không bị bàn phím che khuất.
- **Không phụ thuộc hover:** Mọi tương tác phải hoạt động hoàn hảo bằng thao tác chạm (tap/touch).
- Mọi màn hình phải hiển thị tốt ở cả Light Mode và Dark Mode (`data-theme="dark"`).
- **Fullscreen & xoay ngang trên iOS (`WKWebView`):** Các màn toàn màn hình/xoay ngang (`TalkVideoViewer`, reader modal...) phải tính đủ 4 cạnh `env(safe-area-inset-top/right/bottom/left)` (kể cả khi xoay ngang hoặc xoay CSS 90° vướng Dynamic Island), có fallback `100vh`/`100vw` trước `100cqh`/`100cqw` (iOS 15.0–15.3), và đồng bộ `nativeSystemBarsSurface` để không hở viền trắng.
- **Ngoại lệ chọn chữ & bộ gõ tiếng Việt (`Chép kinh`):** App chặn bôi đen chữ mặc định trên shell (`native-selection-guard` + `master-shell.css`), nhưng bắt buộc giữ ngoại lệ `user-select: text` cho khung soạn thảo `Chép kinh` (kể cả chế độ đồ chữ `.rich-copy-ghost`), `input`/`textarea` và `.reader-modal .reader-content`, không làm hỏng IME tiếng Việt (Telex/VNI).

### 4.4 Trình bày nội dung kinh, chú, nghi thức & Trích dẫn kinh điển
- **Khổ kệ, thơ, lời tán tụng:** Viết thành từng dòng: **căn giữa**, giữ đúng thứ tự dòng và cách chia khổ; không gộp thành văn xuôi.
- **Đoạn văn xuôi, hướng dẫn, giải thích:** **Căn đều hai bên**.
- **Tiêu đề:** **In đậm và căn giữa**, kế thừa font đọc `var(--font-app)`.
- **Không chèn link web** vào nội dung hiển thị của kinh, chú hoặc nghi thức.
- **Bỏ ký hiệu chuông `(C)`** khỏi nội dung hiển thị; giữ nguyên số lần thực hành khác trong ngoặc.
- **Nội dung trong ngoặc đơn phải in nghiêng cả dấu ngoặc:** `*(3 lần)*`, `*(1 lạy)*`.
- **Trích dẫn kinh điển Phật giáo:** Lời phát nguyện/đại nguyện của chư Phật, Bồ Tát phải chép nguyên văn từ bản kinh đối chiếu (ưu tiên bản Việt dịch của **HT Thích Trí Tịnh**). Không tự viết lại rồi trình bày như lời kinh. Không bịa lời kinh, không diễn ý thành nguyên văn.

---

## 5. CAPACITOR & NỀN TẢNG HYBRID (WEB, ANDROID, IOS)

1. **Nhận diện nền tảng chuẩn:** Dùng `Capacitor.isNativePlatform()` và `Capacitor.getPlatform()`. Tuyệt đối cấm đoán qua `navigator.userAgent`.
2. **Lớp trừu tượng native (`src/lib/browser/`) & Plugin nội bộ đối xứng Android ↔ iOS:** Luôn có **fallback cho web** (ví dụ: Native Share -> Web Share API -> Copy Clipboard). Bọc mọi lệnh gọi plugin trong `try/catch`. Dự án có plugin nội bộ viết riêng gồm `DharmaAudioPlugin` (phát pháp thoại nền + chuông/mõ/khánh khi khóa màn hình) và `AppSystemBars` (thanh hệ thống), cùng `CapacitorHttp` bật sẵn trong `capacitor.config.ts` để vượt CORS `https://localhost`. Khi sửa âm thanh tu tập, pháp thoại hoặc thanh hệ thống, bắt buộc kiểm tra đối xứng cả Android (Java) lẫn iOS (Swift).
3. **Quyền hạn (Permissions):** Với quyền thông báo, xin quyền khi mở app lần đầu sau khi cài đặt hoặc khi nhận thấy quyền thông báo chưa kích hoạt; các quyền khác xin Just-in-Time (khi bắt đầu dùng). Cập nhật đủ `AndroidManifest.xml` và `Info.plist`.
4. **Điều hướng:** Bắt nút Back cứng của Android (`@capacitor/app` `backButton`). Dùng `goto()` của SvelteKit, cấm `window.location.href`.
5. **Cấu hình:** `capacitor.config.ts` là nguồn duy nhất. Cấm live reload (`server.url`) trên bản release. Không đổi `appId` (`vn.quangtu.tutam`).
6. **Quy tắc Build, Sync & Chính sách Dung lượng Offline:**
   - **Test Android mặc định trên máy ảo Android Studio — Tự tạo APK test & tự xóa sau khi test xong:** Các bản test Android **mặc định được tự động tạo `.apk` không cần hỏi** để cài và kiểm thử trực tiếp trên máy ảo Android Studio `Pixel_7` (hiển thị GUI, `installDebug` / `adb install -r`), nhưng **ngay sau khi test xong bắt buộc tự động xóa sạch các file `.apk` vừa sinh ra** (`android/app/build/outputs/apk/**/*.apk` và file `.apk` tạm). Chỉ giữ file APK xuất rời hoặc chạy `bundleRelease`/`assembleRelease` khi người dùng yêu cầu rõ tạo file cài đặt/phát hành.
   - **Luôn rà soát tiêu chuẩn Google Play / Apple App Store mới nhất khi build AAB hoặc đẩy GitHub build IPA (bắt buộc):** Mỗi khi người dùng yêu cầu build AAB hoặc đẩy GitHub để build app lên Apple, bắt buộc tra cứu chính sách & yêu cầu kỹ thuật mới nhất của Google/Apple tại thời điểm đó (`targetSdkVersion`, `16 KB page size`, Edge-to-Edge, Foreground Service, Xcode/iOS SDK tối thiểu, `PrivacyInfo.xcprivacy`, Sign in with Apple, xóa tài khoản trong app, liên kết ngoài...) đối chiếu với dự án, rồi **báo cáo rõ cho người dùng** có cần nâng cấp hay điều chỉnh tính năng/cấu hình nào để được duyệt lên cửa hàng hay không (chờ người dùng đồng ý trước khi nâng cấp/sửa tính năng).
   - **Luôn dùng Xcode mới nhất khi GitHub Actions build đẩy lên Apple:** Khi chạy workflow build IPA đẩy lên TestFlight / App Store Connect (`.github/workflows/ios-testflight.yml`), bắt buộc kiểm tra và sử dụng phiên bản **Xcode ổn định mới nhất** có sẵn trên runner (`runs-on`, `DEVELOPER_DIR` và iOS SDK tương ứng).
   - **Key App Store Connect cục bộ & luồng tải IPA lên Apple:** File key `.p8` lưu cục bộ tại `cer/appstore-connect/AuthKey_N4753PL59C.p8` kèm metadata tại `cer/appstore-connect/asc-config.json` (bản gốc dự phòng: `.artifacts/ios-handoff/signing-20261031/AuthKey_N4753PL59C.p8`). `cer/` và `*.p8`/`*.p12`/`*.cer`/`*.mobileprovision` đã chặn trong `.gitignore`; cấm commit lên Git/GitHub, cấm đưa vào `static/`/`build/`/`android/`/`ios/`, cấm in nội dung khóa riêng ra chat/log/prompt. Build IPA ký số qua `.github/workflows/ios-device-ipa.yml`, tải artifact `tutap-device-ipa` và upload trực tiếp lên App Store Connect bằng Node.js (`node --use-system-ca`) đọc `.p8` từ đĩa.
   - **Luôn luôn sync Android & iOS bằng `npm run build:mobile` (CẤM chạy trần `npx cap sync`):** Sau khi hoàn thành sửa bất kỳ lỗi nào (bugfix, UI, tính năng), BẮT BUỘC phải chạy `npm run build:mobile` (hoặc `--platform ios` / `--platform android`) để đồng bộ đúng bundle lọc riêng từng nền tảng vào `android/app/src/main/assets/public/` và `ios/App/App/public/`. Cấm chạy trần `npx cap sync` / `npx cap copy` cho web bundle vì sẽ chép nhầm bundle Android sang iOS.
   - **Nội dung & dung lượng bộ cài Offline (`On-Demand`):** Trước khi đóng gói bản phát hành Store, đối chiếu nội dung mới nhất trên `https://quangtu.vn`. Không tự ý đưa video (`static/videos` ~73MB), audio nặng, PDF lớn hay các bộ kinh remote vào gói cài mặc định (tuân thủ `scripts/lib/remote-scripture-bundle-policy.mjs`); bản tiếng Anh (`chapters-en`) chỉ đóng sẵn các nghi thức trong `src/lib/data/bundled-english-rituals.json`, phần còn lại tải On-Demand.
7. **Quy chuẩn tự động kiểm tra bản cập nhật Store (In-App Store Update Check):**
   - **Tự động kích hoạt:** Khi người dùng mở app native (cold start) hoặc đưa app từ nền lên foreground, app tự động kiểm tra phiên bản mới trên Store một cách âm thầm (background check).
   - **Ngân sách 0 D1 & Tối ưu Request:** Cơ chế kiểm tra cập nhật tuyệt đối không được truy vấn cơ sở dữ liệu D1 (**0 D1, 0 SQL, 0 row đọc/ghi**). Endpoint `/api/app-version` chạy hoàn toàn trên bộ nhớ Worker. Trên thiết bị native, chỉ gửi đúng **1 HTTP GET request (~200 bytes)** với timeout tối đa 4 giây; trên web tăng **0 request**.
   - **Không làm gián đoạn & không mở đè nhau:** Việc kiểm tra không chặn luồng khởi động app. Nếu mất mạng hoặc API lỗi, tự động bỏ qua trong im lặng. Khi bản đang cài thấp hơn bản mới nhất trên Store (Google Play / App Store), hộp thoại cập nhật sẽ hiện mỗi lần mở app kèm link trực tiếp đến Store; luôn xếp hàng tuần tự (ưu tiên hiện hộp thoại Cập nhật Store trước, đóng xong mới hiện hộp thoại Quyền thông báo nếu chưa cấp đủ quyền — tuyệt đối không mở đè nhau).
   - **Đồng bộ Cloudflare ngay khi phát hành Store (tách riêng phiên bản Android & iOS):** Mỗi khi đưa bản mới lên Google Play hoặc Apple App Store, bắt buộc cập nhật đồng thời cấu hình phiên bản trên Cloudflare (`NATIVE_APP_UPDATES` cho `/api/app-version`, gồm `version`, `build` cho Android và `storeUrl` chuẩn). **Đặc biệt lưu ý: số phiên bản Google Play (`android/app/build.gradle`: `versionName`/`versionCode`) và Apple App Store (`ios/App/App.xcodeproj/project.pbxproj`: `MARKETING_VERSION`) là ĐỘC LẬP và khác nhau** — chỉ cập nhật đúng nhánh nền tảng vừa phát hành theo đúng bản đang live trên từng cửa hàng, tuyệt đối không sao chép nhầm số phiên bản Android sang iOS hoặc ngược lại (tránh gây vòng lặp báo cập nhật sai). *(Mọi thao tác đụng production Cloudflare vẫn thực hiện có kiểm soát theo lệnh phát hành của người dùng.)*
8. **Ranh giới giao diện & deploy Web vs App trong cùng codebase `tutam-mobile`:**
   - **Tính năng mới đẩy được lên Web, giao diện mặc định giữ tách biệt App riêng — Web riêng:** Web (`!isNativeApp()` / `:root:not([data-native-app='true'])`) giữ nguyên hiện trạng giao diện Web (Sidebar PC `>= 1100px`, nút `[VI/EN]`, `[Đăng nhập]` trên header, bố cục Trang chủ 2 cột, thẻ mời tải Store, tự động ngôn ngữ theo `CF-IPCountry`); App Native (`isNativeApp()` / `:root[data-native-app='true']`) giữ nguyên hiện trạng giao diện App (5 tab đáy, safe-area, âm thanh nền native, gói offline, nhắc cập nhật Store, ẩn phần riêng của Web). Mọi chỉnh sửa giao diện App mặc định khóa trong phạm vi App; chỉ sửa giao diện Web khi người dùng yêu cầu rõ ràng. Khi đưa tính năng mới của App lên Web, chỉ tích hợp vào đúng khung giao diện hiện hữu của Web mà không làm đổi các màn hình Web đang có.
   - **Quy tắc deploy Web (`quangtu-web`):** **Luôn hỏi người dùng và chờ xác nhận đồng ý rõ ràng trước mọi lần đẩy lên `quangtu.vn`** (tuyệt đối không tự ý deploy; nêu rõ lý do cần đẩy — như đưa tính năng/nội dung mới lên Web hoặc cập nhật API server, D1/R2, dữ liệu đối chiếu máy chủ — và xác nhận giao diện Web không bị ảnh hưởng). Khi đã được đồng ý, luôn dùng `wrangler versions upload` để xác minh bảo toàn đủ toàn bộ bindings trên Cloudflare (D1, R2, 10 rate limiters, secrets và đặc biệt KV `NATIVE_APP_UPDATES`) trước khi kích hoạt `100%`, kiểm tra live `/api/app-version`, và trên Windows chạy Node/Wrangler HTTPS kèm `--use-system-ca`. Chỉnh riêng native (`android/`, `ios/`) hoặc UI khóa riêng cho App chỉ cần `npm run build:mobile`.
9. **Mặc định kiểm thử Android trên máy ảo Android Studio (`Pixel_7`), tự xóa APK test & khôi phục sau test:**
   - **Mọi bản test Android mặc định đều tự động tạo `.apk` (không cần hỏi trước)** để cài và chạy trực tiếp trên máy ảo ở Android Studio (`Pixel_7` tại `C:\Users\Admin\.android\avd\Pixel_7.avd`) ở chế độ có cửa sổ hiển thị (GUI, không `-no-window`) cho người dùng dễ kiểm tra ngay (`gradlew installDebug` / `adb install -r` giữ nguyên dữ liệu cũ, mở sẵn `vn.quangtu.tutam`).
   - **Bắt buộc tự xóa file `.apk` sau khi test xong:** Sau khi kiểm thử xong, tự động xóa sạch các file `.apk` vừa tạo cho lần test đó (`android/app/build/outputs/apk/**/*.apk` và file `.apk` tạm do phiên test tạo) để giải phóng ổ đĩa.
   - Dự án dùng duy nhất AVD `Pixel_7`; tuyệt đối không tự tạo/clone AVD mới hay wipe dữ liệu máy dùng chung.
   - Mọi thay đổi tạm thời khi kiểm thử (`adb shell wm density`, `wm size`, `font_scale`, chế độ mạng...) **bắt buộc phải `reset` về mặc định ngay sau khi test xong** trước khi kết thúc phiên.

---

## 6. BACKEND CLOUDFLARE (D1, R2, WORKERS) & NGÂN SÁCH TRUY VẤN

### 6.1 Ngân sách D1 bắt buộc
- **UI thuần túy tăng 0 request API và 0 câu SQL D1:** Đổi màu, đổi layout, mở tab/modal không kích hoạt fetch mới.
- **Lập ngân sách trước khi code:** Xác định: HTTP Requests, Lượt gọi D1, Số SQL queries, Rows đọc/ghi, Cache/Invalidation.

### 6.2 Chuẩn mực SQL & D1
- **100% Prepared Statements** với `.bind()` chống SQL Injection.
- **Cấm `SELECT *` mới:** Chỉ lấy đúng các cột cần thiết.
- **Chống N+1:** Tuyệt đối không query trong vòng lặp. Dùng `JOIN`, `IN (...)`, hoặc `db.batch()`.
- **Bắt buộc phân trang:** Mọi danh sách phải có `limit` và pagination/cursor. Không bao giờ quét toàn bảng (`COUNT(*)` không giới hạn).
- **Cache có TTL:** Cache dữ liệu ít thay đổi ở tầng phù hợp kèm chiến lược invalidation rõ ràng.

### 6.3 State & Storage Client
- **Single Source of Truth:** QueryClient duy nhất do root sở hữu. Query keys tập trung tại `src/lib/browser/server-state.ts`.
- **Tránh refetch lúc Hydrate:** Dùng `initialData` từ route data để hydrate TanStack Query.
- **Debounce & Cancel:** Tìm kiếm/lọc server phải debounce và cancel request cũ (`AbortController`).
- **Offline & Storage:** Không lưu token/secret vào `localStorage`. Dùng HttpOnly Session Cookies. Dữ liệu offline qua wrapper tại `$lib/browser/storage.ts`.

---

## 7. BẢO MẬT HỆ THỐNG & QUẢN LÝ LỖI

1. **Bảo mật Secret:** Tuyệt đối không đưa API Key, Secret, Private Key vào code client hay biến môi trường `PUBLIC_*`.
2. **Xác thực & Phân quyền:**
   - Cookie HttpOnly, Secure, SameSite=Lax.
   - Server phải kiểm tra ownership trên từng tài nguyên, không tin tưởng client ID.
   - Bắt buộc kiểm tra token CSRF đối với mọi mutation request (POST, PUT, DELETE, PATCH).
3. **Validate đầu vào:** Dùng Zod schema trong `src/lib/contracts/` kiểm tra toàn bộ body, query param và route param.
4. **Quản lý lỗi & Log:**
   - Phân biệt lỗi 4xx (người dùng) và 5xx (hệ thống). Thông báo thân thiện cho người dùng.
   - Không nuốt lỗi im lặng trong `try/catch`.
   - Tuyệt đối không log token, mật khẩu, PII. Dọn sạch `console.log` thử nghiệm.

---

## 8. MA TRẬN KIỂM TRA THEO PHẠM VI & RỦI RO (VERIFICATION MATRIX)

> **Nguyên tắc kiểm thử có mục tiêu (Bắt buộc):** Chỉ chạy test cho **phần mới, phần vừa có chỉnh sửa/điều chỉnh và các luồng trực tiếp phụ thuộc**. Các phần trước đây đã chạy ổn định mà đợt code không đụng tới thì **không chạy lại tràn lan** (chỉ chạy full `test:core`/`test:release` khi sửa shared shell/auth/schema ảnh hưởng toàn cục hoặc khi người dùng yêu cầu phát hành).

Trước khi báo hoàn tất, bắt buộc chạy kiểm tra tương xứng theo ma trận:

| Phạm vi thay đổi | Kiểm tra tối thiểu |
|---|---|
| **Tài liệu / comment** (không đổi hành vi) | Kiểm tra nội dung, diff và khoảng trắng; không chạy test/build app. |
| **CSS / chữ / bố cục cục bộ** (không đổi dữ liệu/lifecycle) | Trực quan trên mobile/desktop và light/dark; chạy `npm run check` nếu sửa Svelte/TS; không bắt buộc test core/build. |
| **Logic domain cục bộ** (API, service nội bộ) | Chạy test đúng owner và caller bị ảnh hưởng + `npm run check`; chạy `npm run build` nếu ảnh hưởng bundle/SSR. |
| **Rủi ro cao** (auth, session, storage, shared shell, schema/migration, contract) | Test hồi quy đúng rủi ro + `npm test` (toàn bộ core gate: check + build + unit + server + pwa + jobs); test E2E journey liên quan. |
| **Chuẩn bị phát hành** | `npm run test:release` (toàn bộ core + Playwright E2E). |

---

## 9. QUY TRÌNH PHỐI HỢP, PHÂN LUỒNG & NHẬT KÝ PHIÊN

### 9.1 Phân luồng công việc (Sub-agents)
- Mặc định sử dụng 1 luồng chính điều phối. Khi có nhiều đầu việc độc lập, chủ động phân chia cho các luồng phụ (tối đa 20 luồng).
- Mỗi file hoặc owner chỉ có 1 luồng chịu trách nhiệm ghi tại một thời điểm.
- **Chỉ duy nhất 1 luồng điều phối được chạy build, sync hoặc gate toàn dự án**, tránh tranh chấp output và runtime.

### 9.2 Sổ cái Tổng quan App (`docs/APP_LOG.md`) & Nhật ký bàn giao phiên (`docs/session-logs/`)
- **Sổ cái toàn dự án (`docs/APP_LOG.md`) — bắt buộc cho mọi AI (`Codex`/`Gemini`/`Claude`/`Cursor`):**
  - Đọc `docs/APP_LOG.md` đầu tiên khi vào dự án để nắm trọn bộ cấu trúc, đường dẫn file, chức năng và lịch sử thay đổi mà không phải phân tích lại toàn bộ app (nếu chưa có thì phải tạo lại).
  - **Mỗi khi sửa app hoặc thêm/điều chỉnh chức năng mới**, bắt buộc ghi ngay vào `docs/APP_LOG.md`: cập nhật Phần I (Bản đồ file & chức năng nếu có thêm/đổi) và thêm mục mới lên đầu Phần II nêu rõ vị trí file cụ thể, chức năng gì, tác động Web/Android/iOS và ngân sách D1.
- **Nhật ký từng phiên (`docs/session-logs/`):** Mọi phiên làm việc đều phải tạo hoặc cập nhật log `.txt` tại `docs/session-logs/YYYY-MM-DD_HH-mm-ss_<chu-de>.txt` theo giờ Việt Nam (`Asia/Ho_Chi_Minh`). Ghi nhận thời gian, phạm vi, quyết định đã chốt, file đã sửa, kết quả lệnh kiểm tra thực tế (pass/fail), blocker và bước tiếp theo cụ thể; không lưu secret/token vào log và dẫn link file log ở cuối báo cáo.

---

## 10. NHỮNG ĐIỀU TUYỆT ĐỐI KHÔNG TỰ Ý LÀM

1. Không nâng cấp major version của Svelte, SvelteKit, Capacitor hoặc plugin cốt lõi.
2. Không thay đổi cấu trúc thư mục dự án, package manager (`npm`), hoặc bundler (`Vite`).
3. Không tự ý xóa file, xóa tính năng hoặc xóa test có sẵn.
4. Không thay đổi cấu trúc bảng D1 (migration/schema) khi chưa được duyệt kế hoạch tương thích ngược.
5. Không thay đổi `appId` (`vn.quangtu.tutam`) hoặc signing keys.
6. Không tự ý đẩy (deploy) lên Web `quangtu.vn` (`quangtu-web`) hoặc chạy `wrangler` với cờ `--remote` / đụng production — trước khi đẩy Web bắt buộc luôn phải hỏi người dùng và chờ xác nhận đồng ý.
7. Không tự ý thêm thư viện bên ngoài (dependencies).
