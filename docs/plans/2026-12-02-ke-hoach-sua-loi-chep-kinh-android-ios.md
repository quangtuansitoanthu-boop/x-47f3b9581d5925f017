# Kế hoạch tổng hợp & sửa toàn bộ lỗi Chép kinh (Android, iOS & Web)

> **Trạng thái:** Đã chốt Lựa chọn 1 cho mặt giấy Chữ thường (1 tờ giấy cuộn liền mạch trọn Phẩm). Đã dựng Bản xem trước UI/UX (Giai đoạn 1) — chờ người dùng duyệt giao diện để bắt đầu code.  
> **Ngày lập:** 02/12/2026 (`Asia/Ho_Chi_Minh`)  
> **Phạm vi:** Module Chép kinh (`src/routes/tu-tap/chep-kinh/`, `src/lib/components/RichCopyEditor.svelte`, `src/lib/browser/copying-*`, `src/lib/domain/practice/copying-*`, `src/lib/domain/practice/scripture-copying*`, `src/lib/i18n/copying-interface-en.json`, `src/lib/styles/master-shell.css`) — chỉ trong `tutam-mobile`, **không** động tới `tutam-main`.

---

## 1. Tổng quan & Bằng chứng kiểm tra thực tế

Trong lượt rà soát này, toàn bộ luồng Chép kinh đã được kiểm tra chéo từ lớp giao diện, DOM `contenteditable`, bộ gõ IME tiếng Việt, logic đối chiếu/hoàn thành, dữ liệu 8 bộ kinh cho đến cơ chế lưu trữ và hành vi trên Android WebView & iOS WKWebView:

- **Các file đã đọc & đối chiếu trực tiếp:**
  - Giao diện & điều phối: [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte), [RichCopyEditor.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/components/RichCopyEditor.svelte), [CopyingPreparation.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/components/practice/copying/CopyingPreparation.svelte)
  - Lớp trình duyệt & lưu trữ: [copying-layout.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/copying-layout.ts), [copying-rich-text.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/copying-rich-text.ts), [scripture-copying-sources.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/scripture-copying-sources.ts), [scripture-copying-storage.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/scripture-copying-storage.ts), [scripture-copying-book-runs.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/scripture-copying-book-runs.ts), [scripture-copying-workspace.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/scripture-copying-workspace.ts), [scroll-lock.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/scroll-lock.ts)
  - Domain & dữ liệu: [copying-ghost-format.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/domain/practice/copying-ghost-format.ts), [copying-typed-format.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/domain/practice/copying-typed-format.ts), [copying-follow.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/domain/practice/copying-follow.ts), [copying-reference.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/domain/practice/copying-reference.ts), [copying-completion-progress.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/domain/practice/copying-completion-progress.ts), [scripture-copying.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/domain/practice/scripture-copying.ts)
  - CSS, i18n & Native: [master-shell.css](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/styles/master-shell.css), [copying-interface-en.json](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/i18n/copying-interface-en.json), [MainActivity.java](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/android/app/src/main/java/vn/quangtu/tutam/MainActivity.java), [TuTapBridgeViewController.swift](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/ios/App/App/TuTapBridgeViewController.swift)
- **Bằng chứng thực nghiệm đã chạy (chỉ đọc, chưa sửa code):**
  1. Quét tự động toàn bộ **8 bộ dữ liệu kinh** (`dia-tang`, `phap-hoa`, `lang-nghiem`, `duoc-su` bản Việt & Anh — tổng cộng 2.889 `blocks` qua các phẩm/quyển).
  2. Dựng DOM thực tế trên **Chromium (Android WebView)** và **WebKit (iOS WKWebView)** bằng Playwright để kiểm chứng hành vi `insertParagraph` (`Enter`), `deleteContentBackward`, `caretRect()`, `richCopyText()` và đo tọa độ dòng.
  3. Chạy bộ test hiện có: `65/65` unit tests (`copying-ghost-format`, `copying-ghost-trace`, `copying-mobile-fixes`) và `134/134` component browser tests (`copying-editor`, `copying-editor-fixed-ghost`) đều PASS — cho thấy lỗ hổng nằm ở các kịch bản thực tế trên di động (IME `composing` + `Enter`, giãn giấy ở đáy, chép liên tục 2–3 phẩm, đoạn chỉ có chú thích, `---o0o---`, và bố cục khi mở bàn phím).

---

## 2. Danh mục chi tiết 18 lỗi phát hiện (chia 4 nhóm)

### Nhóm A — Chế độ Chép chữ thường (`Normal Mode`): Soạn thảo văn bản & Giãn giấy (6 lỗi)

| Mã | Mức độ | Mô tả lỗi & Nguyên nhân gốc | Vị trí code |
|---|---|---|---|
| **A1** | Nghiêm trọng | **Bấm `Enter` ngay sau khi gõ từ tiếng Việt (`composing`) bị mất xuống dòng hoặc dính liền chữ 2 dòng (`"Nam mô PhậtA Di Đà"`):** Khi từ vừa gõ còn gạch chân IME (`composing === true`, `compositionCommitTimer` đang chờ, hoặc `beforeinput` của Android Gboard có `cancelable === false`), `before()` thoát sớm và không `preventDefault()`. Cả Chromium và WebKit tự tách `<div data-copy-line="0">` thành 2 thẻ `<div data-copy-line="0">` (nhân bản thuộc tính `data-copy-line`). Hàm `richCopyText()` chỉ cộng `\n` cho `<div>` **không có** `data-copy-line`, nên nuốt sạch dấu `\n`: dừng tay thì con trỏ bị kéo ngược lên dòng 1, gõ tiếp thì nối dính vào cuối dòng 1. | [RichCopyEditor.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/components/RichCopyEditor.svelte#L497-L506), [copying-rich-text.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/copying-rich-text.ts#L8) |
| **A2** | Nghiêm trọng | **Bản chép KHÔNG tự giãn khoảng giấy trống dưới đáy & bấm `Enter` ở dòng cuối không tự cuộn xuống:** `#copy-text` chỉ có `padding-bottom: 10px` trên mobile (`14px` desktop) nên khi chạm đáy, `scrollHeight` chạm trần và `followCaret()` không đẩy được dòng đang gõ lên khỏi mép bàn phím. Đồng thời, khi `value` kết thúc bằng `\n`, `renderCopyRuns()` bỏ qua run rỗng và chỉ gắn `<br data-copy-placeholder>` ở cuối dòng cũ; cả Chromium và WebKit đều trả `caretRect()` ở dòng cũ (`89px` thay vì `118px`), làm `followCaret()` không cuộn xuống dòng mới. | [RichCopyEditor.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/components/RichCopyEditor.svelte#L136-L164), [RichCopyEditor.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/components/RichCopyEditor.svelte#L621-L628), [copying-layout.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/copying-layout.ts#L29-L44) |
| **A3** | Cao | **Toàn bộ nút trên màn hình bị khóa mờ (`disabled={composing}`) khi đang gõ tiếng Việt:** Android Gboard giữ gạch chân `composing = true` ngay cả khi gõ xong âm tiết (đến khi bấm Space hoặc hạ bàn phím). Vì `Lưu`, `Phông chữ`, `Cỡ chữ`, `B`, `I`, `Căn lề`, `Rà soát`, `Kết thúc`, `Mục lục` đều đặt `disabled={composing}` kèm `onpointerdown={preventDefault}`, người dùng bấm nút lần đầu không có tác dụng. | [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L1661), [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L1711-L1784) |
| **A4** | Trung bình | **Tắt tự động viết hoa đầu câu & đầu dòng kệ (`autocapitalize="off"`):** Hardcode `autocapitalize="off"` cho cả Chữ thường, khiến sau dấu `.` hoặc sau khi bấm `Enter` xuống dòng kệ mới, bàn phím iOS/Android không tự bật `Shift` viết hoa như trình soạn thảo chuẩn. | [RichCopyEditor.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/components/RichCopyEditor.svelte#L599) |
| **A5** | Cao | **Tự động xóa trắng tờ giấy sau mỗi ~120 chữ (`block`) trong cùng 1 Phẩm:** `Kinh mẫu` hiển thị liền mạch cả Phẩm (40–64 đoạn), nhưng ô `Bản chép` chỉ nạp từng `block` ~120 chữ. Gõ xong ~120 chữ (hoặc bấm `Enter` cuối đoạn), sau 600ms `triggerAutoAdvanceBlock()` gọi `goBlock(block + 1)` làm trắng tinh tờ giấy, gây đứt mạch gõ và không kéo lên xem lại đoạn vừa chép được. | [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L59-L107) |
| **A6** | Trung bình | **Định dạng Đậm (`B`) / Nghiêng (`I`) chỉ nằm trên RAM & dòng kẻ vở lệch dần:** `userFormatSpans` bị xóa sạch khi chuyển đoạn/phẩm hoặc đóng app; trên cảm ứng iOS chạm `B`/`I` có nguy cơ thu gọn vùng chọn trước `click`; nền kẻ vở `.rich-copy-container::before` dùng gradient cố định dễ lệch khỏi chân chữ khi chép dài với font viết tay / chữ đậm. | [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L1307-L1315), [RichCopyEditor.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/components/RichCopyEditor.svelte#L605) |

---

### Nhóm B — Chép liên tục 2–3 Phẩm ở Chữ thường: Nhảy Kinh mẫu & Chuyển Phẩm (5 lỗi)

| Mã | Mức độ | Mô tả lỗi & Nguyên nhân gốc | Vị trí code |
|---|---|---|---|
| **B1** | Nghiêm trọng | **Đoạn chỉ có lời hướng dẫn trong ngoặc (`dia-tang` `ch1:blk1` và `ch4:blk20`) có 0 từ bắt buộc làm LIỆT Kinh mẫu & kẹt đoạn:** Quét 8 bộ kinh phát hiện `dia-tang` có `ch1:blk1` (`"(Mỗi ngày tụng ít nhất 5 biến...)"`) và `ch4:blk20` (`"(3 lần)"`) nằm 100% trong ngoặc đơn → 0 từ bắt buộc (`NULL ANCHOR`). Vừa xong Đoạn 1 nhảy sang `ch1:blk1`, Kinh mẫu mất sạch vệt tô vàng và ngừng cuộn; người dùng gõ Chú Đại Bi (thuộc `blk 2`) vào `blk 1` làm `copyingBlockCompleted` trả `false` vĩnh viễn và `Rà soát` báo toàn bộ Chú Đại Bi là "Thừa chữ". Cuối Phẩm 4 (`ch4:blk20`), `copyingBlockCompleted("(3 lần)", "")` trả `false` nên kẹt không tự qua Phẩm 5. | [dia-tang.json](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/data/scripture-copying/dia-tang.json), [copying-completion-progress.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/domain/practice/copying-completion-progress.ts#L32-L44) |
| **B2** | Nghiêm trọng | **Chép thiếu dù chỉ 1 từ cũng chặn chuyển đoạn (`actual.length < expected.length`) → cắt đôi câu & lệch dây chuyền:** Sót 1/150 từ (99.3%) không tự qua đoạn; người dùng gõ tiếp câu đầu của đoạn sau vào đoạn cũ, vừa gõ 2 chữ của đoạn sau (`actual.length > expected.length`) thì timer 600ms nhảy đoạn đột ngột, cắt đôi câu đang gõ. Nếu bỏ sót > 10% (như bỏ tiêu đề), `annotateCopyReferenceProjection` chỉ gắn `data-copy-word` cho duy nhất `active.block` nên Kinh mẫu đứng chết hoàn toàn. | [copying-completion-progress.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/domain/practice/copying-completion-progress.ts#L36), [copying-reference.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/domain/practice/copying-reference.ts#L283-L317) |
| **B3** | Cao | **Mỗi lần chuyển đoạn trong cùng Phẩm, Kinh mẫu bị giật ngược lên đầu Phẩm (`scrollTop = 0`):** `goBlock()` và `handleAdvanceSpeech()` đặt `sourceElement.scrollTop = 0` trong khi `sourceElement` hiển thị toàn bộ Phẩm (40–64 đoạn), khiến mỗi ~120 chữ Kinh mẫu bị giật vọt lên đầu Phẩm rồi mới cuộn lại xuống đoạn mới. | [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L121), [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L896) |
| **B4** | Nghiêm trọng | **Chọn "Phẩm thứ nhất" Kinh Địa Tạng từ Mục lục bị bật ngược về "Lời nguyện mở đầu" & chép xong Phẩm 1 bị chặn không cho qua Phẩm 2:** `block 19` dùng chung giữa cuối *Lời nguyện mở đầu* (`0..464`) và đầu *Phẩm thứ nhất* (`464..659`). Khi `draft.texts[19]` rỗng, `sourceOffset = 0` và `preferredSectionId = undefined` làm `activeReferenceSection` nhảy ngược ngay về *Lời nguyện mở đầu*. Ngoài ra, nếu chỉ chép *Phẩm thứ nhất* (bỏ qua `blocks 0..18`), xong `block 41` tổng tiến độ Phẩm 1 chỉ ~52% (< 90%) → `chapterComplete = false` → chặn tự qua Phẩm 2 và ẩn nút `"Sang phẩm/quyển tiếp theo"`. | [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L66), [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L1242-L1249), [copying-reference.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/domain/practice/copying-reference.ts#L104-L142) |
| **B5** | Cao | **Chuyển Phẩm 2, Phẩm 3 làm sập bàn phím ảo (Android/iOS) & mở lại app bị kéo lùi về Phẩm 1 trên máy chủ:** Đổi `chapterNumber++` gọi `loadLocal()` bật `loading = true` gỡ `#copy-text` khỏi DOM → đóng sập bàn phím ảo; trên iOS WKWebView `editor?.focus()` sau `await` bị chặn. Ngoài ra, nếu đã Lưu Phẩm 1 lên máy chủ rồi chép tiếp Phẩm 2, Phẩm 3 trên máy (chưa bấm Lưu), lần mở lại có mạng `loadLocal()` thấy `latestCopy` là Phẩm 1 nên ép `chapterNumber = 1`. | [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L638), [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L658-L663) |

---

### Nhóm C — Chế độ Chép chữ mờ (`Ghost Mode`): Khớp chữ, IME & Tự nhảy trang/phẩm (4 cụm lỗi)

| Mã | Mức độ | Mô tả lỗi & Nguyên nhân gốc | Vị trí code |
|---|---|---|---|
| **C1** | Nghiêm trọng | **Kẹt cứng ở ký hiệu trang trí `---o0o---` đầu tất cả 13 Phẩm của Kinh Địa Tạng:** Cả 13 phẩm (`1:19`, `2:0`..`13:0`) đều có `---o0o---`. Vì `o0o` chứa chữ-số-chữ, Chữ mờ bắt chuyển sang bàn phím số gõ `o-0-o`; gõ thẳng tên Phẩm bị chặn báo đỏ `Cần gõ: o0o---` (Chữ thường bấm Rà soát cũng báo `Thiếu “o0o”`). | [dia-tang.json](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/data/scripture-copying/dia-tang.json), [scripture-copying.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/domain/practice/scripture-copying.ts#L37-L39) |
| **C2** | Nghiêm trọng | **Rơi vào trang giấy trắng tinh không chữ mờ ở Đoạn 2 Phẩm 1 (`ch1:blk1`) và kẹt cuối Phẩm 4 (`ch4:blk20`):** Với đoạn 100% trong ngoặc đơn, `canonicalGhostText = ""` → hiện trang giấy trắng trơn, `tracing` tự tắt; lỡ gõ 1 chữ làm mất nút `Sang đoạn tiếp theo →` và kẹt cứng tại chỗ. | [RichCopyEditor.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/components/RichCopyEditor.svelte#L180), [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L59-L107) |
| **C3** | Nghiêm trọng | **Gõ xong chữ cuối cùng của trang / phẩm trên Android Gboard KHÔNG tự nhảy qua trang mới / phẩm mới:** Từ cuối cùng trên Gboard vẫn giữ gạch chân (`composing === true`), trong khi `checkTypingAutoAdvance()` chặn `if (... || composing) return;` nên hết 600ms vẫn không tự chuyển trang/phẩm. | [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L91) |
| **C4** | Nghiêm trọng | **Lệch chữ mờ bóng đôi khi gõ IME + tự chốt từ sớm phá dấu Telex cuối âm tiết + báo lỗi đỏ khi gõ dấu câu `,` `.` `:` + Backspace nhiều lần:** (1) `syncComposingFutureRuns()` không được gọi khi `composing === true` làm độ rộng `#copy-text` dài hơn `.rich-copy-ghost`, gây giật lệch trên mọi dòng căn giữa/căn đều; (2) Trong lúc `composing === true`, mới gõ chữ gốc (`phap`, `tat`, `bon`) chưa kịp gõ dấu (`s/f/r/x/j`), `advanceGhostWord()` + `replaceChildren()` đã chạy hủy text node đang compose → phím dấu kế tiếp bị báo đỏ (vd `"Pháp Hoa"`) hoặc ăn nhầm sang chữ đầu từ sau (vd `"Pháp Sư"`); (3) Gõ dấu câu `,` `.` `:` `;` ngay sau từ vừa được `advanceGhostWord` tự điền dấu câu bị trả `mismatch: true` (nháy đỏ oan); (4) `traceTyping` bị xóa sau IME làm `ghostBackspace()` không xóa gọn cụm dấu câu + khoảng trắng trong 1 lần bấm. | [RichCopyEditor.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/components/RichCopyEditor.svelte#L3), [RichCopyEditor.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/components/RichCopyEditor.svelte#L50-L55), [RichCopyEditor.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/components/RichCopyEditor.svelte#L184), [RichCopyEditor.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/components/RichCopyEditor.svelte#L382-L403), [copying-layout.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/copying-layout.ts#L58-L94), [copying-ghost-format.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/domain/practice/copying-ghost-format.ts#L329-L391) |

---

### Nhóm D — Giao diện Mobile/Tablet (Android & iOS), CSS & Đa ngôn ngữ (3 cụm lỗi)

| Mã | Mức độ | Mô tả lỗi & Nguyên nhân gốc | Vị trí code |
|---|---|---|---|
| **D1** | Cao | **Chữ mờ thiếu `Mục lục`, thiếu nút bật `Đọc để chép` (TTS), khung giấy còn ~1–2 dòng khi bật bàn phím, và mất đổi Phông chữ/Cỡ chữ trên Tablet (`> 700px`):** Khung Kinh mẫu và nhóm nút nhanh `#copy-options` đều ẩn khi `ghostEnabled === true` (trong khi Cài đặt vẫn hiện dòng Giọng đọc/Tốc độ đọc mà không có nút phát); `.normal-keyboard` chỉ áp cho Chữ thường nên khi bật bàn phím ở Chữ mờ, các thanh trên/dưới vẫn chiếm ~220–250px; `@media(min-width:701px)` ẩn đổi phông/cỡ chữ trong Cài đặt. | [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L1680), [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L1703), [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L1867), [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L2079), [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L2430-L2447) |
| **D2** | Cao | **Thanh công cụ Chữ thường tràn ngang cắt khuất nút trên màn 360–390px, nhãn phông chữ `MT▾`/`Bo▾` trùng lặp, lặp 3 nút `Kết thúc`, và Kinh mẫu ép còn 1 dòng (`1.4em`) khi bật bàn phím:** 7 nút trên 1 hàng (`~384px`) bị `overflow-x: auto; scrollbar-width: none` cắt khuất `Rà soát` & `Kết thúc`; `.slice(0, 2)` khiến `MTD Autogate Stamp` và `MTD Brignola Script` đều hiện `MT▾`; nút `Kết thúc chép` lặp ở 3 nơi; `.normal-keyboard-short` ép `.source` xuống `max-height: 1.4em` (1 dòng). | [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L1664), [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L1706-L1794), [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L2269-L2271), [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L2442-L2443) |
| **D3** | Trung bình | **Xung đột `user-select` trên `.rich-copy-ghost`, chồng 5 khối `@media(max-width:700px)`, hardcode `lang="vi"`, thiếu legacy EN & nhãn dịch máy:** `[contenteditable="true"] { user-select: text !important }` trong `master-shell.css` ghi đè `user-select: none` của `.rich-copy-ghost`; CSS `+page.svelte` có 5 block `@media(max-width:700px)` và rule ngoài media query dòng 2149 ghi đè; `#copy-text` hardcode `lang="vi"` kể cả khi chép tiếng Anh; `copyBookEditionKeys` thiếu `legacyEnglishDiaTangVersion`; `copying-interface-en.json` có `"Phẩm": "Product"`, `"Nhiều phẩm": "Many products"`. | [master-shell.css](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/styles/master-shell.css#L101-L108), [RichCopyEditor.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/components/RichCopyEditor.svelte#L597-L599), [chep-kinh/+page.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/routes/tu-tap/chep-kinh/+page.svelte#L2148-L2149), [scripture-copying-sources.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/scripture-copying-sources.ts#L30-L35), [copying-interface-en.json](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/i18n/copying-interface-en.json#L196) |

---

## 3. Đề xuất giải pháp kỹ thuật & Bảo toàn tương thích ngược

### 3.1. Sửa triệt để chế độ Chữ thường (A1–A6)
- **A1 (Mất `Enter` khi `composing`):**
  - Trong `richCopyText()` ([copying-rich-text.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/browser/copying-rich-text.ts#L8)): tách rõ thẻ `[data-copy-line]` do app render với thẻ `<div>`/`<p>` do trình duyệt tự chèn khi bấm `Enter` (gắn thuộc tính nhận diện riêng hoặc nhận biết hai sibling cùng `data-copy-line` không kết thúc bằng `\n`) để không bao giờ nuốt mất `\n` khi WebView tự chia dòng.
  - Trong `before()` ([RichCopyEditor.svelte](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/components/RichCopyEditor.svelte#L497-L506)): khi ở Chữ thường và gặp `insertParagraph` / `insertLineBreak` lúc `composing === true` hoặc `compositionCommitTimer !== undefined`, chốt gọn phần đang compose trước rồi chèn `\n` chuẩn xác.
- **A2 (Giãn giấy đáy khung & `caretRect` sau `\n`):**
  - Thêm khoảng đệm đáy giấy (`padding-bottom: max(120px, 40%)` khi đang mở ở chế độ cuộn liên tục trên điện thoại, hoặc tối thiểu 3–4 dòng trống) và đồng bộ `background-position` đường kẻ vở theo `scrollTop`.
  - Khi `value` kết thúc bằng `\n` (hoặc dòng mới rỗng), render sẵn `<div data-copy-line="..."><br data-copy-placeholder></div>` riêng ở dòng mới thay vì nhét `<br>` vào cuối dòng cũ, giúp `caretRect()` trên cả Chromium & WebKit trả đúng tọa độ của dòng mới để `followCaret()` cuộn mượt.
- **A3 & A4 (Không khóa nút khi `composing` & `autocapitalize`):**
  - Bỏ `disabled={composing}` trên các nút thanh công cụ (`Lưu`, `Phông`, `Cỡ`, `B`, `I`, `Căn lề`, `Rà soát`, `Kết thúc`, `Mục lục`); thay vào đó, trong handler click của các nút này chủ động gọi `editor?.flushComposition?.()` để chốt từ đang gõ mượt mà trước khi thực thi hành động.
  - Đặt `autocapitalize={showGhost ? 'off' : 'sentences'}` trên `#copy-text`.
- **A5 & B2 — Đã chốt Lựa chọn 1: Mặt giấy cuộn liền mạch trọn Phẩm/Mục ở Chữ thường:**
  - **Ghép & tách không mất byte (`joinChapterCopyBlocks` ↔ `splitChapterCopyIntoBlocks`):**
    - Khi mở Phẩm ở Chữ thường, ghép mảng `draft.texts[0..N-1]` thành một văn bản liền mạch trên một tờ giấy duy nhất để người dùng gõ, `Enter`, sửa và kéo lên xem lại toàn bộ từ đầu Phẩm như trang soạn thảo văn bản chuẩn (không bao giờ tự xóa trắng tờ giấy mỗi ~120 chữ).
    - Khi lưu cục bộ / lưu máy chủ, hàm thuần `splitChapterCopyIntoBlocks(chapter.blocks, fullText)` căn chỉnh theo mốc từ của từng `chapter.blocks[i]` để chia ngược chuỗi về đúng `N` phần tử `draft.texts[0..N-1]` sao cho:
      1. Ghép lại (`joinChapterCopyBlocks(draft.texts)`) khớp **100% từng ký tự, dấu cách, dấu xuống dòng `\n` và ghi chú** người dùng đã gõ (lossless round-trip).
      2. Mỗi phần tử `draft.texts[i]` luôn nằm gọn trong giới hạn kiểm tra kích thước của server D1 (`texts[i].length <= source.blocks[i].length * 2 + 1000` tại [scripture-copying.ts](file:///d:/CA%20NHAN/A.WEB_HP/tutam-mobile/src/lib/server/services/scripture-copying.ts#L43)), tính đúng `completed_blocks`, `copyingChapterCompletion` và tương thích hoàn toàn với bản nháp cũ lẫn API `/api/practice/copying` (**0 thay đổi schema/API**).
  - **Dò vệt vàng Kinh mẫu & Rà soát xuyên suốt cả Phẩm:**
    - Ở Chữ thường, `sourceSentences` và `annotateCopyReferenceProjection` gắn mốc câu/từ (`data-copy-sentence`, `data-copy-word`) xuyên suốt **toàn bộ các `blocks` của `referenceSection` (cả Phẩm/Mục)** thay vì chỉ 1 `block` đơn lẻ → vệt vàng và tự động cuộn Kinh mẫu luôn bám sát vị trí con trỏ từ dòng đầu đến dòng cuối Phẩm kể cả khi người dùng chép sót câu hoặc bỏ tiêu đề.
    - Nút `Rà soát` ở Chữ thường đối chiếu trên toàn bộ phần đã gõ trong Phẩm/Mục hiện tại và nhảy con trỏ thẳng tới đúng vị trí từ cần sửa trên tờ giấy liền mạch.
- **A6 (Mặc định bật `Căn lề theo kinh mẫu`, tự đồng bộ Đậm/Nghiêng tiêu đề, bôi đen đoạn nào mới B/I đoạn đó & Lưu bền vững):**
  - **Mặc định bật sẵn `editorAutoAlign = true`** ngay khi mở chế độ Chữ thường (trừ khi người dùng chủ động tắt `≡`). Khi bật `≡`, ngoài căn lề (`center`/`justify`), logic dựng run (`buildTypedCopyRuns` / `RichCopyEditor`) tự động đồng bộ luôn định dạng **in đậm (`bold`)** và **in nghiêng (`italic`)** của các dòng tiêu đề, tiểu mục, chú thích trong ngoặc `(...)` giống hệt bản **Kinh mẫu**.
  - **Khi chưa bật `≡` (bố trí tự do):** Chỉ khi người dùng **bôi đen đoạn chữ nào rồi bấm `B` hoặc `I`** thì đúng đoạn được bôi đen đó mới chuyển sang in đậm / in nghiêng (tạo/gỡ span theo vùng chọn `[start, end]` trong `userFormatSpans`), tuyệt đối không biến toàn bộ trang sang in đậm/nghiêng; nếu chưa bôi đen thì chỉ bật chờ cho chữ gõ tiếp từ con trỏ.
  - Lưu `userFormatSpans` vào bộ nhớ cục bộ theo `draftKey` không phá contract server và giữ nguyên vùng chọn khi chạm nút `B`/`I` trên iOS/Android.

### 3.2. Sửa chép liên tục 2–3 Phẩm (B1–B5)
- **B1 & C2 (Đoạn chỉ có chú thích như `dia-tang` `ch1:blk1`, `ch4:blk20`):** Không xóa phần tử khỏi `blocks` JSON (để giữ nguyên chỉ số `texts[index]` của bản nháp cũ đang lưu trên máy/server). Thay vào đó, tạo helper `isOptionalCopyOnlyBlock(blockText)` (khi số từ bắt buộc `=== 0`):
  - Hàm `copyingBlockCompleted()` và `copyReferenceDraftBlock()` tự động coi các đoạn 0 từ bắt buộc là **đã hoàn thành / tự bỏ qua** khi tiến tới hoặc chuyển đoạn/chuyển phẩm.
  - Khi người dùng đang ở `blk 0` và hoàn thành, tự nhảy thẳng qua `blk 2`, không bao giờ rơi vào trang trắng `blk 1`. Cuối Phẩm 4 (`blk 19` xong) tự bỏ qua `blk 20 = "(3 lần)"` để chuyển thẳng sang Phẩm 5.
- **B3 (Giật Kinh mẫu về đầu Phẩm):** Xóa `sourceElement.scrollTop = 0` trong `goBlock()` và `handleAdvanceSpeech()`; để `$effect` theo dõi `currentSentence`/`currentWord` tự cuộn mượt đúng vị trí đoạn mới.
- **B4 (Mục lục Phẩm 1 Địa Tạng & chuyển sang Phẩm 2):**
  - Lưu `preferredSectionId` khi người dùng chọn mục từ Mục lục (`Phẩm thứ nhất` vs `Lời nguyện mở đầu`) để không bị bật ngược về mục mở đầu khi đang ở đầu `block 19`.
  - Khi đang chép *Phẩm thứ nhất* (từ `block 19` đến `41`) mà đạt ≥ 90% phần *Phẩm thứ nhất* và tới cuối `block 41`, luôn cho phép hiện nút `"Sang phẩm/quyển tiếp theo"` / tự chuyển sang Phẩm 2 (việc tính hoàn thành trọn bộ để cộng 1 lượt *Công phu của tôi* vẫn giữ nguyên điều kiện đủ 100% các phẩm theo quy tắc hiện hành).
- **B5 (Không sập bàn phím khi sang Phẩm mới & không kéo lùi về Phẩm 1):**
  - Khi chuyển Phẩm từ bên trong màn viết (`step === 'write'`), giữ `#copy-text` gắn trên DOM (dùng trạng thái chuyển nhẹ không gỡ editor khỏi cây DOM) để bàn phím Android/iOS không bị đóng sập.
  - Trong `loadLocal()`, chỉ tự điều hướng sang `latestCopy` từ server nếu trên thiết bị **chưa có** bản chép cục bộ nào mới hơn / đang dở ở phẩm khác (hoặc hiện hộp thoại hỏi người dùng thay vì tự ép `chapterNumber = 1`).

### 3.3. Sửa triệt để chế độ Chữ mờ (C1–C4)
- **C1 (`---o0o---` đầu 13 Phẩm Kinh Địa Tạng):** Xử lý các chuỗi phân cách trang trí dạng `-{2,}o0o-{2,}` (hoặc `---o0o---`) như ký tự phân cách/chú thích không bắt buộc gõ trong `tokens()` và `formatGhostRuns()` (vẫn hiển thị đẹp trên Kinh mẫu / dòng trang trí, nhưng Chữ mờ tự nhảy qua giống dấu câu và Chữ thường bấm Rà soát không báo `Thiếu “o0o”`).
- **C3 (Tự nhảy trang/phẩm khi gõ chữ cuối trên Gboard):** Khi văn bản sau `reconcileGhostTyping` (kể cả khi `composing === true` và đã khớp trọn `canonical`) đạt điều kiện hoàn thành đoạn cuối, tự chốt từ cuối cùng (`retireGhostComposition` / `flush`) và kích hoạt `checkTypingAutoAdvance()` sau 600ms không cần người dùng gõ thêm Space hoặc hạ bàn phím.
- **C4 (Chữ mờ IME khớp 0px, Telex cuối âm tiết, dấu câu & Backspace):**
  - Import và gọi `syncComposingFutureRuns()` trong `RichCopyEditor.svelte` khi `composing === true` để cắt đúng `[data-copy-future]` theo độ dài đang compose mà không chạm vào node đang giữ vùng chọn IME.
  - Khi `composing === true`, **không** gọi `advanceGhostWord()` + `compositionRenderRevision++` sớm ở bước mới gõ xong chữ cái gốc nếu âm tiết mục tiêu còn mang dấu thanh/mũ/móc hoặc người dùng vẫn đang compose trong cùng 1 từ; chỉ chốt sang từ tiếp theo khi hết composition hoặc nhận ký tự phân cách rõ ràng.
  - Khi vừa `autoAdvance` qua dấu câu + khoảng trắng (`, `, `. `, `: `) mà người dùng gõ chính ký tự dấu câu đó (hoặc khoảng trắng), bỏ qua êm ái (coi như đã nhập dấu câu đó) thay vì báo lỗi đỏ `mismatch`.
  - Giữ thông tin từ vừa tự chèn separator vào `lastAutoAdvanced` tách biệt với `traceTyping` để `ghostBackspace()` luôn xóa gọn cụm separator + ký tự cuối trong **1 lần bấm Backspace** kể cả ngay sau IME.

### 3.4. Giao diện Mobile/Tablet, CSS & Đa ngôn ngữ (D1–D3)
- **D1 & D2 (Bản xem trước UI/UX cần duyệt trước khi code):**
  - **Thanh công cụ trên chỉ đúng 1 hàng duy nhất (thu gọn/mở bằng nút `🛠` trên Header, giữ nguyên Kinh mẫu):**
    - Ở **Chữ thường**: 1 hàng gọn gồm `Phông chữ` (`Bookerly`/`Mali`/`Hipsteria`/`Autogate`/`Brignola`) | `Cỡ chữ` (`16▾`) | `B` | `I` | `≡` (**mặc định tự bật** khi vào viết: tự động căn lề & đồng bộ in đậm/in nghiêng các tiêu đề, tiểu mục và chú thích ngoặc đơn giống hệt Kinh mẫu; bấm tắt để về bố trí tự do) | `🔊 Đọc` | `Kết thúc` (**0 tràn ngang** trên màn `360–390px`, nút bo gọn `28px` với vùng chạm chuẩn `>= 44×44px`).
    - Ở **Chữ mờ**: 1 hàng gọn gồm `Phông chữ` | `Cỡ chữ` | `🔊 Đọc` | `Kết thúc` hoạt động trên cả Mobile lẫn Tablet `> 700px`; thu gọn `.copy-session-actions`, `.copy-chapter-location`, `.chapter-progress` khi `keyboardOpen` để giấy Chữ mờ luôn rộng rãi.
    - Nút `Kết thúc` ở cả 2 chế độ đều mở hộp thoại xác nhận `Kết thúc lượt chép?` **căn giữa màn hình**.
  - **Chuyển `Mục lục`, `Rà soát` & `Chuyển phẩm` xuống dải đáy ngay mép trên bàn phím (và đáy màn hình khi đóng bàn phím):**
    - Bỏ dải banner chuyển phẩm cao dưới đáy giấy; đặt dải nút đáy gọn 1 hàng dạng viên thuốc (`28px`, vùng chạm `44px`, **0 thanh trượt**) gồm `☰ Mục lục` | `Rà soát` | `Phẩm X →` | `⌨ Mở phím` (khi đóng bàn phím, nút `⌨ Mở phím` đặt ở góc phải thay vị trí của nút chuyển phẩm cho thuận tay cái), kèm dòng thông số mảnh phía trên; khi gắn bàn phím cứng/Bluetooth ngoài, hỗ trợ đóng bàn phím ảo gọn nhẹ (trong bản xem trước nút `⌨▾` nằm ngay góc dưới cùng cạnh phím `↵` Enter với phím Cách thu ngắn lại; trên app thật gọi `blur()`/`Keyboard.hide()` tương thích Android/iOS). (Lưu ý: nút phóng to phím trên bàn phím ảo chỉ mô phỏng trong bản xem trước; trên Android/iOS thật bàn phím do hệ điều hành Gboard/iOS quản lý).
  - **Kinh mẫu & Dải ngăn cách & Thanh trượt dọc mảnh:**
    - Cỡ chữ mặc định của cả **Kinh mẫu** và **Bản chép** là **`16px`** (nếu người dùng chưa tự lưu cỡ khác trên máy); khi mở bàn phím giữ `.source` tối thiểu 2.5–3 dòng (~4.2em), kèm cặp nút tăng/giảm cỡ chữ nhanh `A−` / `A+` **ghim cố định** ở góc trên khung `Kinh mẫu` (không trôi theo nội dung khi cuộn).
    - Mọi vùng cuộn dọc (`.source`, tờ giấy chép, Chữ mờ, bottom sheet) dùng thanh trượt dọc mảnh `4px` bo tròn, ẩn nút mũi tên hệ điều hành (`::-webkit-scrollbar-button { display: none }`, không để `scrollbar-width: thin` đè trên Chromium); bổ sung thanh ngăn cách gọn (`24px`) giữa `Kinh mẫu` và `Bản chép` (`✍ BẢN CHÉP CỦA BẠN` + viền nhấn vàng trên điện thoại, gáy ngăn dọc rõ ràng ở Tablet/Desktop).
- **D3 (CSS & i18n):**
  - Tách riêng `.rich-copy-ghost[contenteditable]` khỏi rule `[contenteditable="true"] { user-select: text !important }` trong `master-shell.css`.
  - Hợp nhất 5 block `@media(max-width:700px)` trong `+page.svelte` và sửa rule ghi đè ngoài media query dòng 2149.
  - Gắn `lang={locale.current === 'en' ? 'en' : 'vi'}` động cho `#copy-text` và `.rich-copy-ghost`.
  - Thêm `legacyEnglishDiaTangVersion` vào `copyBookEditionKeys` trong `scripture-copying-sources.ts` và sửa nhãn dịch máy trong `copying-interface-en.json` (`"Phẩm": "Chapter"`, `"Nhiều phẩm": "Multiple chapters"`).

---

## 4. Ngân sách Cloudflare Worker & D1 (`AGENTS.md` mục 5c)

| Hành động | API trước → sau | SQL trước → sau | Rows đọc/ghi | Cache / Invalidation | Bằng chứng |
|---|---|---|---|---|---|
| Mở trang Chép kinh (lần đầu, đã đăng nhập) | 1 GET `/api/practice/copying/latest` → **1 GET** (không đổi) | Giữ nguyên | Giữ nguyên | TanStack Query `staleTime: Infinity` | Kiểm tra `loadLocal()` |
| Gõ chữ thường / Chữ mờ / Enter / Backspace / Giãn giấy | 0 → **0** | 0 → **0** | 0 / 0 | Chỉ lưu cục bộ IndexedDB / Capacitor Filesystem | Client-only |
| Tự nhảy đoạn / nhảy Phẩm 1 → 2 → 3 / Mục lục / Đọc để chép | 0 → **0** | 0 → **0** | 0 / 0 | Đọc từ JSON bundle tĩnh & store cục bộ | Client-only |
| Mở cài đặt / đổi giao diện / thu gọn khi mở bàn phím | 0 → **0** | 0 → **0** | 0 / 0 | CSS + `localStorage` | UI thuần túy |
| Bấm nút `Lưu` lên máy chủ | 1 POST `/api/practice/copying` → **1 POST** (không đổi) | Giữ nguyên | Giữ nguyên | Invalidate query chapter `refetchType: 'none'` | Bảo toàn contract |

**Tổng chi phí tăng thêm:** **+0 HTTP API request, +0 lượt gọi D1, +0 câu SQL, +0 rows đọc/ghi.**

---

## 5. Lộ trình triển khai 4 Giai đoạn

1. **Giai đoạn 1 — Bản xem trước UI/UX (Đã chốt Lựa chọn 1, chờ duyệt giao diện):**
   - Dựng file HTML prototype tách biệt ([chep-kinh-ui-preview.html](file:///C:/Users/Admin/.gemini/antigravity/brain/dbf9314f-f6a6-4a93-9ad3-038df3e405b5/chep-kinh-ui-preview.html)) thể hiện mobile `375px` + tablet/desktop `1024px`, sáng & tối, trạng thái mở/đóng bàn phím cho cả Chữ thường (1 tờ liền mạch) và Chữ mờ.
   - Chờ người dùng duyệt Bản xem trước UI/UX để bắt đầu code.
2. **Giai đoạn 2 — Sửa lõi Domain & Bộ test TDD (`Red → Green`):**
   - Sửa `copying-ghost-format.ts`, `copying-completion-progress.ts`, `copying-reference.ts`, `copying-follow.ts`, `scripture-copying.ts`, `scripture-copying-sources.ts`, `copying-interface-en.json`.
   - Viết unit test tái hiện đủ các lỗi: `joinChapterCopyBlocks` / `splitChapterCopyIntoBlocks` (bảo toàn từng byte & giới hạn `413` của server), dò vệt vàng xuyên cả Phẩm, gõ dấu Telex cuối âm tiết (`phaps`/`tats`), gõ dấu câu sau `autoAdvance`, `---o0o---`, đoạn `ch1:blk1` & `ch4:blk20`, sót từ, chuyển liên tục 3 phẩm.
3. **Giai đoạn 3 — Sửa Editor, Điều phối trang & Giao diện đã duyệt:**
   - Sửa `copying-rich-text.ts`, `copying-layout.ts`, `RichCopyEditor.svelte`, `master-shell.css` và `src/routes/tu-tap/chep-kinh/+page.svelte` theo đúng bản duyệt UI/UX.
4. **Giai đoạn 4 — Kiểm tra hồi quy toàn diện & Đồng bộ Native:**
   - Chạy unit tests + browser component tests (Chromium & WebKit) + Playwright E2E kịch bản chép xuyên suốt 3 phẩm (cả Chữ thường & Chữ mờ).
   - Chạy `npm test` (core gate: `check` + `build` + unit + server + pwa + jobs + deployment).
   - Chạy `npm run build:mobile` đồng bộ đầy đủ sang cả `android/app/src/main/assets/public/` và `ios/App/App/public/`, xác minh SHA-256 manifest.
   - Lưu ý kiểm tra cuối cùng trên thiết bị Android (Gboard) và iPhone thật (bàn phím Tiếng Việt iOS).

---

## 6. Kế hoạch hoàn tác (Rollback)

- Toàn bộ sửa đổi chỉ nằm ở logic client/UI và các hàm helper domain trong `tutam-mobile`; **không** thay đổi schema D1, **không** đổi format/key lưu trữ cục bộ (`tt_copy_v1:...`, `tt_copy_book_v1:...`), **không** xóa hay đổi số lượng `blocks` trong các file kinh JSON.
- Nếu phát sinh vấn đề sau khi sửa, chỉ cần revert các commit/file trong phạm vi `tutam-mobile` và chạy lại `npm run build:mobile`; mọi bản nháp cũ và mới của người dùng đều được bảo toàn nguyên vẹn.

---

## 7. Trạng thái duyệt trước khi bắt tay code

- [x] **Phương án mặt giấy Chữ thường (Lỗi A5 + B2):** Đã chốt **Lựa chọn 1** (*1 tờ giấy cuộn liền mạch trọn Phẩm, lưu ngầm tương thích nháp cũ & API D1*).
- [x] **Duyệt Bản xem trước UI/UX (Giai đoạn 1):** Người dùng đã chốt giao diện & xác nhận `"triển khai luôn nhé"` ngày 02/12/2026 — đang tiến hành triển khai Giai đoạn 2–4.
