export type GuideEditorialStatus = 'verified-software' | 'verified' | 'pending-doctrinal-review';

export interface GuideItem {
  title: string;
  text: string;
}

export type GuideBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'steps'; items: GuideItem[] }
  | { type: 'cards'; items: GuideItem[] }
  | { type: 'bullets'; title?: string; items: string[] }
  | { type: 'callout'; tone: 'note' | 'warning'; title: string; text: string }
  | { type: 'quote'; title: string; lines: string[] }
  | { type: 'link'; href: string; label: string; text: string; buttonLabel?: string; externalActions?: boolean };

export interface GuideTopic {
  id: string;
  title: string;
  keywords: string[];
  blocks: GuideBlock[];
}

export interface GuideFaq {
  id: string;
  question: string;
  keywords: string[];
  answer: string[];
  editorialStatus: GuideEditorialStatus;
}

export interface GuideSection {
  id: string;
  icon: string;
  title: string;
  shortTitle: string;
  keywords: string[];
  editorialStatus: GuideEditorialStatus;
  introduction: string[];
  topics: GuideTopic[];
  faqs?: GuideFaq[];
}

export interface GuideSearchTarget {
  id: string;
  sectionId: string;
  kind: 'section' | 'topic' | 'faq';
  title: string;
  context: string;
  keywords: string[];
}

export const guideInstallTarget: GuideSearchTarget = {
  id: 'cai-app',
  sectionId: 'cai-app',
  kind: 'section',
  title: 'Cài đặt ứng dụng lên màn hình',
  context: 'Cài App',
  keywords: ['cài app', 'pwa', 'màn hình chính', 'offline', 'quên cài app', 'ios', 'android'],
};

export const softwareGuideSections: GuideSection[] = [
  {
    "id": "dung-web",
    "icon": "📱",
    "title": "Hướng dẫn chung",
    "shortTitle": "Hướng dẫn chung",
    "keywords": [
      "trang chủ",
      "kinh sách",
      "tu tập",
      "pháp thoại",
      "cá nhân",
      "offline",
      "ngoại tuyến",
      "công phu",
      "đại tạng kinh",
      "nghi thức",
      "sách nhân quả",
      "dark mode",
      "chế độ tối",
      "widget",
      "chuông mõ",
      "tìm hiểu phật pháp",
      "pháp cú"
    ],
    "editorialStatus": "verified-software",
    "introduction": [
      "Ứng dụng Tu Tập Phật Pháp được sắp xếp gọn gàng thành năm khu vực chính ở thanh điều hướng: Trang chủ, Kinh sách, Tu tập, Pháp thoại và Cá nhân. Phần hướng dẫn dưới đây mô tả đúng giao diện và các tính năng hiện có để quý đạo hữu dễ dàng thao tác mỗi ngày."
    ],
    "topics": [
      {
        "id": "trang-chu-va-tim-kiem",
        "title": "Trang chủ và tìm kinh sách",
        "keywords": [
          "trang chủ",
          "kinh sách",
          "tìm kiếm",
          "đọc tiếp",
          "mục lục",
          "đại tạng kinh",
          "kinh điển",
          "nhân quả",
          "tổ sư",
          "chương hồi",
          "pháp cú mỗi ngày",
          "lịch âm dương",
          "Trang chủ và tìm kinh sách",
          "Home and the reading library"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Nắm nhanh các tiện ích tại Trang chủ",
                "text": "Trang chủ quy tụ những nội dung cần dùng hằng ngày: hành trình Tìm hiểu Phật pháp (70 chương), Lịch âm dương cùng các ngày trai – ngày vía, lời nhắc thực hành trong ngày, Pháp Cú mỗi ngày, ngày lễ cá nhân, lối mở nhanh Lịch ăn chay đủ dinh dưỡng, Bài quy y & phóng sinh ngắn và mục Cảm ứng tâm linh."
              },
              {
                "title": "Tìm và mở sách trong Kinh sách",
                "text": "Chuyển sang mục Kinh sách, nhập tên tác phẩm vào ô tìm kiếm hoặc dùng nút Lọc theo chủ đề (kinh điển, sách nhân quả, khai thị chư Tổ, nghi thức...). Khi mở sách, quý vị dùng Mục lục để chọn chương, hoặc vào Thư viện của bạn để mở lại sách đang đọc dở và các dấu trang đã lưu."
              },
              {
                "title": "Đọc tiếp liền mạch",
                "text": "Mở mục sách đang đọc hoặc dấu trang để trở về đúng chương và vị trí cũ. Lưu ý rằng danh mục hiển thị có thể khác nhau đôi chút giữa iOS, Android và web; một số tác phẩm hiện chỉ có bản tiếng Việt."
              }
            ]
          }
        ]
      },
      {
        "id": "tu-tap-tren-web",
        "title": "Tìm công cụ trong trang Tu tập",
        "keywords": [
          "bắt đầu công phu",
          "lễ phật",
          "thiền định",
          "lần hạt",
          "khóa tụng",
          "chép kinh",
          "chép danh hiệu",
          "mõ",
          "nhạc thiền",
          "tự động cuộn",
          "hồi hướng",
          "tìm hiểu phật pháp",
          "Tìm công cụ trong trang Tu tập",
          "Find a practice tool"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Bắt đầu từ khu vực Đồng Hành Tu Tập",
                "text": "Đầu trang Tu tập nổi bật với lối vào Tìm hiểu Phật pháp (70 chương theo bước Đức Phật), Tiếp tục công phu, Lịch ăn chay đủ dinh dưỡng, Thời khóa tu tập, Công phu của tôi, Quán chiếu việc thiện ác trong ngày và Cộng đồng cùng nhau tinh tấn."
              },
              {
                "title": "Chọn công cụ trong Chế Độ Hành Trì",
                "text": "Cuộn xuống để mở các công cụ hành trì chuyên sâu: Thiền định, Lần tràng hạt, Lễ Phật & Sám Hối, Chép kinh, Chép danh hiệu Phật – Bồ Tát, Giữ giới thanh tịnh, Thọ Bát quan trai giới, Tiết dục bảo thân, cùng các danh mục Tụng – đọc kinh, Trì chú và Nghi thức khác."
              },
              {
                "title": "Chọn đúng bài kinh, thần chú hoặc nghi thức",
                "text": "Trong từng danh mục tụng đọc, chọn bài và phẩm phù hợp rồi xem kỹ phần lưu ý (nếu có) trước khi bắt đầu. Khi vào màn hành trì, quý vị có thể dùng chuông mõ, tự động cuộn chữ hoặc chế độ toàn màn hình tùy nội dung hỗ trợ."
              }
            ]
          }
        ]
      },
      {
        "id": "giao-dien-va-chuyen-dong",
        "title": "Giao diện, ngôn ngữ và cỡ chữ",
        "keywords": [
          "giao diện",
          "dark mode",
          "chế độ tối",
          "cỡ chữ",
          "phông chữ",
          "hiệu ứng chuyển động",
          "giảm chuyển động",
          "thị lực",
          "Giao diện, ngôn ngữ và cỡ chữ",
          "Appearance, language and text size"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Tùy chỉnh màu nền và cỡ chữ giao diện",
                "text": "Vào Cá nhân → Cài đặt ứng dụng → Giao diện & ngôn ngữ. Chọn chủ đề Tự động, Trắng, Be nhạt, Xám, Tím nhạt hoặc Tối (Dark Mode), đồng thời điều chỉnh cỡ chữ giao diện cho vừa mắt."
              },
              {
                "title": "Chuyển đổi Tiếng Việt và English",
                "text": "Chọn Tiếng Việt hoặc English ngay trong mục ngôn ngữ. Khi chuyển sang English, chờ gói sách tiếng Anh tải hoàn tất; nếu mạng gián đoạn, kiểm tra kết nối và bộ nhớ rồi bấm Retry. Một số bản thu âm, bìa sách hoặc món ăn chay vẫn giữ nguyên tên tiếng Việt."
              },
              {
                "title": "Phân biệt cỡ chữ giao diện và cỡ chữ khi đọc",
                "text": "Cỡ chữ giao diện chỉ ảnh hưởng tới nút bấm và tiêu đề. Để phóng to chữ kinh sách, hãy mở Công cụ đọc ngay trong màn hình đọc để chọn phông chữ, cỡ chữ, độ đậm và màu nền giấy. Quý vị cũng có thể tắt hiệu ứng chuyển động; ứng dụng luôn tôn trọng tùy chọn giảm chuyển động của hệ điều hành."
              }
            ]
          }
        ]
      },
      {
        "id": "widget-man-hinh-chinh",
        "title": "Thêm widget lên màn hình chính",
        "keywords": [
          "widget",
          "tiện ích",
          "màn hình chính",
          "lịch âm",
          "thập trai",
          "ngày chay",
          "pháp thoại",
          "tu tập",
          "android",
          "ios",
          "Thêm widget lên màn hình chính",
          "Add a home-screen widget"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Thêm tiện ích trên Android hoặc iOS",
                "text": "Trên Android, nhấn giữ vùng trống màn hình chính rồi chọn Widget. Trên iPhone/iPad, nhấn giữ màn hình chính để vào chế độ sửa và bấm nút thêm tiện ích. Tìm Tu Tập Phật Pháp rồi chọn widget Lịch âm – ngày trai, Tu tập hoặc Pháp thoại theo kích cỡ mong muốn."
              },
              {
                "title": "Mở nhanh vào đúng công cụ",
                "text": "Chạm vào nội dung trên widget để mở thẳng màn hình tương ứng trong ứng dụng. Nếu widget chưa hiển thị dữ liệu, hãy mở ứng dụng một lần để khởi tạo hoặc cập nhật thông tin. Chạm mở công cụ từ widget chỉ đưa tới màn hình thực hành, không tự ghi nhận hoàn thành."
              },
              {
                "title": "Lưu ý về nhịp làm mới của hệ điều hành",
                "text": "Thời điểm làm mới widget do Android hoặc iOS điều phối để tiết kiệm pin. Vì vậy, widget có thể cập nhật chậm hơn vài phút khi ứng dụng đóng và không nên dùng thay cho báo thức."
              }
            ]
          }
        ]
      },
      {
        "id": "dong-bo-nut-quay-lai-android",
        "title": "Quay lại và đóng bảng đang mở",
        "keywords": [
          "nút quay lại",
          "nút back",
          "cử chỉ vuốt",
          "android",
          "ios",
          "bảo vệ công phu",
          "chốt sổ",
          "thoát an toàn",
          "Quay lại và đóng bảng đang mở",
          "Back navigation and closing panels"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Đóng bảng chọn trước khi rời màn hình",
                "text": "Khi đang mở mục lục, hộp công cụ đọc hoặc hộp thoại xác nhận, hãy đóng lớp đang mở trước khi quay về trang trước. Trên Android, nút Back cứng hoặc cử chỉ vuốt cạnh được hỗ trợ đồng bộ theo luồng này; trên iOS, dùng nút quay lại trong ứng dụng."
              },
              {
                "title": "Kết thúc thời khóa an toàn để bảo toàn công phu",
                "text": "Khi đang lần tràng hạt, tọa thiền, lễ Phật hoặc chạy thời khóa, hãy phân biệt rõ thao tác Tạm dừng với Kết thúc. Đọc kỹ hộp thoại xác nhận và trạng thái đã lưu trước khi thoát để không làm thất lạc phiên công phu vừa thực hành."
              }
            ]
          }
        ]
      },
      {
        "id": "doc-offline-khong-can-mang",
        "title": "Nội dung nào dùng được khi ngoại tuyến?",
        "keywords": [
          "offline",
          "ngoại tuyến",
          "không cần mạng",
          "không có internet",
          "đóng gói sẵn",
          "tải pdf",
          "tải audio",
          "chế độ máy bay",
          "Nội dung nào dùng được khi ngoại tuyến?",
          "What works offline?"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Kinh sách, nghi thức và hành trình đóng gói sẵn",
                "text": "Các bài kinh, thần chú, nghi thức hành trì, hành trình Tìm hiểu Phật pháp và nhiều sách văn bản được đóng gói sẵn để mở ngay cả khi không có Internet. Danh mục cụ thể tùy theo nền tảng và phiên bản ứng dụng."
              },
              {
                "title": "Chủ động tải trước PDF, âm thanh và gói sách mở rộng",
                "text": "Khi có Wi-Fi hoặc mạng ổn định, bấm nút tải ở tài liệu PDF, bài pháp thoại hoặc gói kinh chép được hỗ trợ, chờ báo hoàn tất rồi mở thử lại. Các tệp chưa tải xong hoặc video trực tuyến vẫn cần kết nối mạng."
              },
              {
                "title": "Bảo vệ dữ liệu lưu cục bộ trên máy",
                "text": "Tránh xóa dữ liệu ứng dụng khi gặp lỗi tải; hãy thử tải lại khi mạng ổn định. Các bản nháp chép kinh, nhật ký riêng tư hoặc công phu chưa kịp đồng bộ có thể chỉ nằm trên thiết bị và sẽ mất nếu gỡ app."
              }
            ]
          }
        ]
      },
      {
        "id": "cap-nhat-noi-dung",
        "title": "Kiểm tra và tải cập nhật nội dung",
        "keywords": [
          "cập nhật nội dung",
          "sách mới",
          "hiệu đính",
          "bản in mới",
          "đồng bộ kinh sách",
          "dung lượng tải",
          "Kiểm tra và tải cập nhật nội dung",
          "Check and download content updates"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Kiểm tra ngay từ Trang chủ",
                "text": "Khi có kết nối mạng, mở mục Cập nhật nội dung tại Trang chủ (hoặc trong Cài đặt) để kiểm tra các cuốn sách mới, bản hiệu đính và thực đơn mới. Ứng dụng luôn hiển thị rõ danh mục và dung lượng dự kiến trước khi tải."
              },
              {
                "title": "Chờ tải hoàn tất trước khi dùng ngoại tuyến",
                "text": "Chọn gói nội dung muốn cập nhật và đợi thông báo hoàn tất. Nếu quá trình tải bị ngắt do mạng yếu hoặc thiếu bộ nhớ, hãy khắc phục rồi bấm thử lại."
              },
              {
                "title": "Phân biệt cập nhật nội dung với cập nhật ứng dụng",
                "text": "Cập nhật nội dung chỉ bổ sung sách, kinh và dữ liệu mới, không thay thế việc cập nhật phiên bản ứng dụng trên Google Play hoặc App Store. Để có tính năng mới và bản sửa lỗi, quý vị cần cập nhật app từ cửa hàng ứng dụng."
              }
            ]
          }
        ]
      }
    ]
  },
  {
    "id": "doc-sach",
    "icon": "📖",
    "title": "Đọc sách, PDF và trích dẫn",
    "shortTitle": "Đọc Sách",
    "keywords": [
      "pdf",
      "hai trang",
      "thumbnail",
      "mục lục",
      "sepia",
      "highlight",
      "ghi chú",
      "tts",
      "offline",
      "cỡ chữ",
      "phông chữ",
      "nền giấy",
      "dấu trang",
      "epub",
      "trích dẫn"
    ],
    "editorialStatus": "verified-software",
    "introduction": [
      "Kho Kinh sách bao gồm sách văn bản, tài liệu PDF và phần liên kết nghe pháp thoại. Nắm rõ công cụ của từng định dạng sẽ giúp việc đọc, đánh dấu và lưu trích dẫn thuận tiện hơn."
    ],
    "topics": [
      {
        "id": "doc-pdf",
        "title": "Mở sách văn bản và PDF",
        "keywords": [
          "two page",
          "hai trang song song",
          "outline",
          "thumbnail",
          "zoom",
          "vừa màn hình",
          "sepia",
          "pdf",
          "mục lục",
          "thanh công cụ",
          "dấu trang",
          "đọc sách",
          "Mở sách văn bản và PDF",
          "Open text books and PDFs"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Đọc sách văn bản linh hoạt",
                "text": "Chọn sách trong mục Kinh sách, mở Mục lục để đi thẳng tới chương cần đọc và dùng thanh Công cụ đọc để chỉnh cỡ chữ, nền giấy. Khi quay lại từ Sách đang đọc hoặc Dấu trang, ứng dụng tự đưa về vị trí đã lưu."
              },
              {
                "title": "Đọc tài liệu định dạng PDF",
                "text": "Với sách có nhãn PDF, chờ tài liệu nạp xong rồi dùng thanh chuyển trang, thu/phóng hoặc xem mục lục PDF. Do PDF giữ nguyên bố cục bản in, các nút đổi phông và cỡ chữ của sách văn bản sẽ không áp dụng lên trang PDF."
              }
            ]
          }
        ]
      },
      {
        "id": "chi-tiet-thanh-cong-cu-doc",
        "title": "Tùy chỉnh công cụ đọc",
        "keywords": [
          "công cụ đọc",
          "cỡ chữ",
          "phông chữ",
          "chữ đậm",
          "khoảng cách dòng",
          "nền giấy",
          "đánh dấu",
          "nghe bài",
          "chia sẻ",
          "tải về",
          "cuộn tự động",
          "tts",
          "epub",
          "bookerly",
          "merriweather",
          "literata",
          "san francisco",
          "Tùy chỉnh công cụ đọc",
          "Use the reading tools"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Điều chỉnh phông chữ, cỡ chữ và nền giấy",
                "text": "Mở Công cụ đọc để tăng giảm cỡ chữ (A−/A+), chọn phông chữ êm mắt, bật chữ đậm, giãn dòng và đổi màu nền giấy (trắng, vàng dịu sepia, nền tối) cho phù hợp với ánh sáng xung quanh."
              },
              {
                "title": "Đánh dấu vị trí và di chuyển nhanh",
                "text": "Dùng Mục lục để chuyển chương và nút Dấu trang để lưu những đoạn quan trọng cần xem lại. Trong màn hình hành trì kinh/chú có menu nổi, hai nút ↑ Đầu và ↓ Cuối giúp di chuyển nhanh về đầu hoặc cuối bài."
              },
              {
                "title": "Đọc thành tiếng, cuộn tự động và xuất EPUB",
                "text": "Khi nội dung có hỗ trợ, quý vị có thể bật Đọc thành tiếng (TTS) hoặc Cuộn tự động để rảnh tay khi đọc tụng. Giọng đọc thành tiếng phụ thuộc bộ giọng của thiết bị và khác với bản thu âm trong mục Pháp thoại. Ngoài ra, một số sách còn có nút chia sẻ liên kết hoặc xuất tệp EPUB."
              }
            ]
          }
        ]
      },
      {
        "id": "ghi-chu-va-trich-dan",
        "title": "Ghi chú và trích dẫn đã lưu",
        "keywords": [
          "highlight",
          "annotation",
          "ghi chú cá nhân",
          "my quotes",
          "trích dẫn của tôi",
          "trích dẫn đã lưu",
          "bôi đen",
          "tô sáng",
          "lời phật dạy",
          "Ghi chú và trích dẫn đã lưu",
          "Notes and saved quotes"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Tô sáng và lưu câu Phật dạy tâm đắc",
                "text": "Trong sách văn bản cho phép chọn chữ, hãy bôi đen đoạn văn muốn giữ rồi chọn Tô sáng, Ghi chú hoặc Lưu trích dẫn. Kiểm tra lại nội dung đã lưu trước khi rời trang."
              },
              {
                "title": "Xem lại và tạo ảnh trích dẫn chia sẻ",
                "text": "Mở Cá nhân → Trích dẫn đã lưu để đọc lại toàn bộ câu hay đã sưu tầm. Quý vị có thể tạo ảnh trích dẫn trang nhã để lưu về máy hoặc chia sẻ thiện duyên. Lưu ý phân biệt dữ liệu lưu trên máy và dữ liệu đã đồng bộ lên tài khoản."
              }
            ]
          }
        ]
      },
      {
        "id": "pdf-nghe-va-offline",
        "title": "Tải PDF và dùng đọc thành tiếng",
        "keywords": [
          "tts",
          "đọc thành tiếng",
          "nghe trang này",
          "indexeddb",
          "mất mạng",
          "lưu offline",
          "80 mb",
          "pdf offline",
          "tài liệu scan",
          "không cần mạng",
          "Tải PDF và dùng đọc thành tiếng",
          "PDF downloads and text-to-speech"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Tải tệp PDF để đọc khi không có mạng",
                "text": "Với tài liệu PDF có nút tải về, bấm tải khi đang có Wi-Fi và chờ thông báo hoàn tất, sau đó mở lại ở chế độ ngoại tuyến để kiểm tra. Nếu tải bị gián đoạn, bấm thử lại thay vì xóa dữ liệu app."
              },
              {
                "title": "Lưu ý giới hạn của tính năng đọc thành tiếng",
                "text": "Đọc thành tiếng chỉ hoạt động với tài liệu có lớp văn bản chữ và thiết bị đã cài giọng đọc tiếng Việt phù hợp. Các bản PDF dạng ảnh chụp (scan) có thể không đọc được bằng giọng máy; để nghe giọng giảng sư tự nhiên, hãy mở mục Pháp thoại."
              }
            ]
          }
        ]
      }
    ]
  },
  {
    "id": "cong-cu-tu-tap",
    "icon": "📿",
    "title": "Công cụ và tiến độ tu tập",
    "shortTitle": "Tu Tập",
    "keywords": [
      "lễ phật",
      "sám hối",
      "lạy phật",
      "chiêm bái",
      "chư phật",
      "đếm lạy",
      "108 lạy",
      "tràng hạt",
      "rosary",
      "tọa thiền",
      "timer",
      "mục tiêu",
      "gợi ý",
      "heatmap",
      "cộng tu",
      "tìm hiểu phật pháp",
      "70 ngày",
      "quy y",
      "phóng sinh",
      "cảm ứng tâm linh"
    ],
    "editorialStatus": "verified-software",
    "introduction": [
      "Mục Tu tập tổng hợp trọn bộ công cụ trợ duyên hành trì mỗi ngày: từ hành trình Tìm hiểu Phật pháp 70 chương, lễ Phật, lần tràng hạt, tọa thiền, chép kinh, chép danh hiệu, giữ giới cho đến lập thời khóa và thực đơn ăn chay đủ dinh dưỡng."
    ],
    "topics": [
      {
        "id": "tim-hieu-phat-phap-hanh-trinh",
        "title": "Hành trình Tìm hiểu Phật pháp (70 chương theo bước Đức Phật)",
        "keywords": [
          "tìm hiểu phật pháp",
          "hành trình 70 chương",
          "hành trình 70 ngày",
          "70 chương",
          "cuộc đời đức phật",
          "người mới",
          "tranh minh họa",
          "bài học mỗi ngày",
          "thích ca mâu ni",
          "Hành trình Tìm hiểu Phật pháp",
          "70-chapter Buddhist learning journey"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Mở hành trình từ Trang chủ hoặc trang Tu tập",
                "text": "Chạm vào biểu ngữ Tìm hiểu Phật pháp (có ánh sao vàng) ngay trên Trang chủ hoặc ở đầu trang Tu tập. Hành trình gồm 70 chương ngắn gọn, mỗi chương mở lần lượt từng ngày một đi qua một giai đoạn cuộc đời và giáo pháp căn bản của Đức Phật kèm tranh minh họa trực quan."
              },
              {
                "title": "Đọc từng cảnh, suy ngẫm và lưu tiến độ",
                "text": "Mỗi chương chia thành nhiều cảnh đọc vừa sức để dễ theo dõi trên điện thoại. Cuối chương có câu hỏi tự suy ngẫm giúp đọng lại điều vừa học; ứng dụng tự lưu chương đang đọc để quý vị tiếp tục bất cứ lúc nào, kể cả khi ngoại tuyến."
              },
              {
                "title": "Hoàn tất 70 chương và ôn lại dễ dàng",
                "text": "Quý vị có thể mở Mục lục 70 chương để xem lại bất kỳ chương học nào đã qua. Khi hoàn thành trọn vẹn hành trình đến chương cuối cùng, ứng dụng mở Đoạn kết chúc mừng đầy ấm áp để tiếp thêm đạo lực cho bước đường tu học."
              }
            ]
          },
          {
            "type": "link",
            "href": "/tu-tap/tim-hieu-phat-phap",
            "label": "Mở hành trình Tìm hiểu Phật pháp 70 chương",
            "text": "Bắt đầu hoặc đọc tiếp hành trình 70 chương theo bước chân Đức Phật kèm tranh minh họa và lời quán chiếu sau mỗi chương.",
            "buttonLabel": "Vào hành trình"
          }
        ]
      },
      {
        "id": "che-do-le-phat",
        "title": "Chế độ Lễ Phật & Sám Hối (Chiêm bái & Đếm lạy thông minh)",
        "keywords": [
          "lễ phật",
          "sám hối",
          "lạy phật",
          "đếm lạy",
          "chiêm bái",
          "chư phật",
          "bồ tát",
          "chuông lễ phật",
          "mõ gõ",
          "nhạc thiền",
          "wake lock",
          "sổ công phu",
          "108 lạy",
          "21 lạy",
          "tam quy",
          "thích ca",
          "a di đà",
          "quán thế âm",
          "địa tạng",
          "dược sư",
          "chuẩn đề",
          "đại thế chí",
          "hộ pháp vi đà"
        ],
        "blocks": [
          {
            "type": "callout",
            "tone": "note",
            "title": "Ý nghĩa thù thắng của Lễ Phật Sám Hối",
            "text": "Đảnh lễ Tam Bảo là pháp tu thiết thực giúp hàng phục bản ngã, tiêu trừ nghiệp chướng và nuôi dưỡng lòng khiêm cung. Chế độ Lễ Phật & Sám Hối trợ duyên quý đạo hữu chiêm bái tôn tượng trang nghiêm ngay trên thiết bị, giữ ba nghiệp Thân – Khẩu – Ý thanh tịnh dù đang ở nhà riêng, phòng trọ hay đi công tác xa."
          },
          {
            "type": "steps",
            "items": [
              {
                "title": "Chọn tôn tượng và mục tiêu",
                "text": "Vào Tu tập → Lễ Phật & Sám Hối. Vuốt ngang hoặc bấm mũi tên để chọn một trong 14 tôn tượng chư Phật, Bồ Tát trang nghiêm (Đức Bổn Sư Thích Ca Mâu Ni, Phật A Di Đà, Bồ Tát Quán Thế Âm, Bồ Tát Địa Tạng Vương, Phật Dược Sư, Phật Mẫu Chuẩn Đề, Bồ Tát Đại Thế Chí, Hộ Pháp Vi Đà...). Chạm biểu tượng thông tin để xem sự tích và đại nguyện của từng vị."
              },
              {
                "title": "Đặt mục tiêu số lạy vừa sức",
                "text": "Chọn mốc 3 lạy (nương tựa Tam Bảo), 21 lạy, 49 lạy, 108 lạy sám hối, hoặc chế độ Tự do để tùy sức khỏe và thời gian của mình."
              },
              {
                "title": "Chọn tiếng chuông, mõ và nhạc thiền trợ duyên",
                "text": "Bật tiếng chuông gia trì, tiếng mõ giữ nhịp hoặc nhạc thiền êm dịu rồi chỉnh âm lượng vừa đủ nghe trước khi vào thời khóa."
              },
              {
                "title": "Bắt đầu và đếm lạy",
                "text": "Bấm BẮT ĐẦU ĐẢNH LỄ. Sau mỗi lần cúi đầu đảnh lễ, chạm nút “Chạm để đảnh lễ một lạy” ở cuối màn hình. Mỗi lần bấm tăng một lạy kèm âm chuông mõ trầm ấm. Tính năng giữ sáng màn hình chạy tự động nhưng phụ thuộc hỗ trợ và trạng thái thiết bị của quý vị."
              },
              {
                "title": "Kiểm tra số lạy trước khi lưu",
                "text": "Khi hoàn tất, bấm Hoàn tất để đối chiếu lại số lạy thực tế; có thể chỉnh lại nếu bấm nhầm, chọn Tiếp tục lễ Phật để lạy thêm, hoặc Thoát không lưu nếu chỉ dùng thử."
              },
              {
                "title": "Ghi vào Sổ công phu",
                "text": "Xác nhận hoàn thành để lưu số lạy, thời gian và tôn tượng chiêm bái vào Sổ công phu cá nhân."
              }
            ]
          },
          {
            "type": "link",
            "href": "/tu-tap?mode=le-phat",
            "label": "Mở Chế độ Lễ Phật & Sám Hối ngay",
            "text": "Bắt đầu thời khóa chiêm bái tôn tượng Phật, cài đặt số lạy và tiếng chuông mõ để đảnh lễ sám hối thanh tịnh thân tâm.",
            "buttonLabel": "Vào Lễ Phật"
          },
          {
            "type": "paragraph",
            "text": "Khi đặt Lễ Phật trong một Thời khóa tu tập, nếu kết thúc bước này trước khi đủ mục tiêu, ứng dụng vẫn chuyển sang bước kế tiếp và chỉ ghi nhận đúng số lạy thực tế. Hãy xem kỹ trạng thái đã lưu trước khi đóng phiên."
          }
        ]
      },
      {
        "id": "trang-hat-ao",
        "title": "Lần tràng hạt: đếm tay và nhịp tự động",
        "keywords": [
          "digital rosary",
          "vuốt hạt",
          "rung",
          "haptic",
          "18 hạt",
          "27 hạt",
          "54 hạt",
          "108 hạt",
          "tràng hạt ảo",
          "lần hạt",
          "chuỗi hạt",
          "gõ mõ tự động",
          "bất niệm tự niệm",
          "xả niệm",
          "Lần tràng hạt: đếm tay và nhịp tự động",
          "Rosary beads: manual and automatic counting"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Thiết lập danh hiệu và số hạt",
                "text": "Vào Tu tập → Lần tràng hạt, đọc hướng dẫn rồi bấm Bắt đầu. Trong Tùy chọn, chọn câu niệm Phật hoặc danh hiệu Bồ Tát, số hạt mỗi chuỗi (18, 27, 54, 108...), mục tiêu phiên, âm thanh mõ và chế độ rung phản hồi."
              },
              {
                "title": "Đếm thủ công bằng chạm hoặc vuốt",
                "text": "Chạm, vuốt chuỗi hạt trên màn hình hoặc bấm nút Niệm một hạt (trên máy tính có thể dùng phím theo gợi ý). Màn hình luôn hiển thị rõ số hạt đang lần, số hạt trong chuỗi và số chuỗi đã tròn."
              },
              {
                "title": "Bật nhịp tự động khi cần dẫn nhịp",
                "text": "Mở tùy chọn nhịp tự động, điều chỉnh tốc độ vừa với hơi thở rồi bật. Phân biệt rõ Tạm dừng, Đặt lại và Kết thúc phiên; khi kết thúc, ứng dụng ghi nhận đúng số niệm thực tế đã đạt được."
              }
            ]
          }
        ]
      },
      {
        "id": "so-quan-chieu-ca-nhan",
        "title": "Quán chiếu và ghi chép riêng tư",
        "keywords": [
          "sổ soi tâm",
          "sổ quán chiếu",
          "nhật ký riêng tư",
          "việc thiện lành",
          "biệt danh",
          "thân khẩu ý",
          "nhìn lại mình",
          "sám hối lỗi lầm",
          "Quán chiếu và ghi chép riêng tư",
          "Daily reflection and private writing"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Nhìn lại thân – khẩu – ý cuối ngày",
                "text": "Trong mục Tu tập, mở Quán chiếu việc thiện ác trong ngày. Ghi lại ngắn gọn điều thiện đã làm, điểm còn sơ sót cần sửa và tâm nguyện cho ngày mai."
              },
              {
                "title": "Phân biệt rõ lưu riêng tư và chia sẻ cộng đồng",
                "text": "Ghi chép cá nhân mặc định được giữ riêng tư, không tự đăng lên cộng đồng. Chỉ bấm chia sẻ khi quý vị thật sự muốn phát lồ hoặc gieo duyên tùy hỷ, và tuyệt đối không ghi thông tin nhạy cảm của người khác."
              }
            ]
          }
        ]
      },
      {
        "id": "cong-dong-sam-hoi-tuy-hy",
        "title": "Cộng đồng và quyền riêng tư",
        "keywords": [
          "cộng đồng",
          "phát lồ",
          "tùy hỷ",
          "cầu nguyện",
          "động viên",
          "bài của tôi",
          "sám hối cộng đồng",
          "tùy hỷ thiện lành",
          "phước đức ngang bằng",
          "Cộng đồng và quyền riêng tư",
          "Community and privacy"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Tham gia cộng tu và sách tấn nhau",
                "text": "Mở Cộng đồng hoặc Cùng nhau tinh tấn để xem các chiến dịch cộng tu, lời chia sẻ thiện lành và mục tiêu chung. Đọc kỹ thể lệ từng mục tiêu và thực hành bằng công cụ tương ứng để phiên công phu được tính hợp lệ."
              },
              {
                "title": "Chủ động kiểm soát hiển thị cá nhân",
                "text": "Vào phần quyền riêng tư trong Cài đặt để bật/tắt hiển thị trên bảng xếp hạng hoặc trạng thái đang tu tập. Nội dung chờ duyệt sẽ có trạng thái riêng; khi gặp bình luận chưa phù hợp, quý vị có thể dùng nút Báo cáo hoặc Chặn."
              }
            ]
          }
        ]
      },
      {
        "id": "khoa-le-hang-ngay",
        "title": "Tạo và thực hành thời khóa",
        "keywords": [
          "khóa lễ",
          "thời khóa",
          "lễ phật",
          "tọa thiền",
          "niệm phật",
          "hồi hướng tùy chỉnh",
          "thời khóa sáng tối",
          "chú đại bi",
          "lăng nghiêm",
          "địa tạng",
          "cầu an cầu siêu",
          "Tạo và thực hành thời khóa",
          "Create and follow a practice routine"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Thiết kế thời khóa sáng – tối theo nhu cầu",
                "text": "Vào Tu tập → Thời khóa tu tập → Tạo thời khóa mới. Đặt tên thời khóa rồi dùng Thêm bước (cần tối thiểu hai bước): có thể ghép phát nguyện sám hối, lễ Phật, tọa thiền, lần tràng hạt, chép kinh, chép danh hiệu, giữ giới, Bát quan trai, tiết dục, tụng kinh, trì chú, nghi thức và hồi hướng."
              },
              {
                "title": "Sắp xếp thứ tự và mục tiêu từng bước",
                "text": "Chạm vào từng bước để chọn đúng bài kinh/chú hoặc đặt mục tiêu số lượng, thời lượng. Dùng nút lên/xuống để đổi thứ tự thực hành, sau đó lưu lại thời khóa."
              },
              {
                "title": "Hành trì liền mạch theo từng bước",
                "text": "Mở thời khóa đã lưu và bấm Bắt đầu. Có thể tạm dừng khi bận việc đột xuất; khi kết thúc một bước, ứng dụng chuyển sang bước tiếp theo và luôn lưu đúng số lượng, thời gian thực tế đã tu tập."
              }
            ]
          }
        ]
      },
      {
        "id": "dong-bo-ca-nhan-48-gio",
        "title": "Hiểu trạng thái lưu và đồng bộ công phu",
        "keywords": [
          "48 giờ",
          "48 tiếng",
          "đồng bộ cá nhân",
          "lời hồi hướng",
          "tiết kiệm dữ liệu",
          "khôi phục thời khóa",
          "đồng bộ đám mây",
          "đổi thiết bị",
          "bảo tồn dữ liệu",
          "Hiểu trạng thái lưu và đồng bộ công phu",
          "Understand practice saving and synchronization"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Lưu tự động trên thiết bị",
                "text": "Mỗi công cụ đều tự ghi nhận dữ liệu thực hành để quý vị tra cứu trong Công phu của tôi hoặc Tiến độ tu tập. Tuy nhiên, bản nháp chép kinh, nhật ký riêng tư, tệp tải ngoại tuyến và số liệu công phu dùng những cơ chế lưu khác nhau."
              },
              {
                "title": "Đồng bộ lên tài khoản khi có mạng",
                "text": "Đăng nhập cùng một tài khoản và duy trì kết nối mạng để đồng bộ các dữ liệu được hỗ trợ. Một số dữ liệu có thể được gom theo đợt trước khi gửi lên máy chủ; hãy xem thông báo trạng thái và thử lại nếu có lỗi mạng."
              },
              {
                "title": "Kiểm tra kỹ trước khi đổi điện thoại",
                "text": "Với bài chép kinh, cần bấm Lưu lên hệ thống để bảo toàn trên tài khoản. Không xóa dữ liệu máy cũ trước khi xác nhận phần quan trọng đã đồng bộ thành công; các tệp PDF/audio tải về và nhật ký riêng tư chỉ lưu cục bộ trên máy cũ."
              }
            ]
          }
        ]
      },
      {
        "id": "toa-thien-hen-gio",
        "title": "Thiền có hướng dẫn và chế độ Tập trung",
        "keywords": [
          "meditation timer",
          "15 phút",
          "30 phút",
          "45 phút",
          "60 phút",
          "chuông",
          "đệm 30 giây",
          "tọa thiền",
          "chuông bát nhã",
          "xả thiền",
          "điều thân điều tức",
          "Thiền có hướng dẫn và chế độ Tập trung",
          "Guided meditation and Focus mode"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Chọn thời lượng, nhạc thiền và âm chuông",
                "text": "Vào Tu tập → Thiền định. Chọn thời gian ngồi thiền phù hợp, chọn nhạc nền, tiếng chuông mở – kết phiên và ảnh nền thanh tịnh. Tùy chọn cảm biến chuyển động chỉ mang tính hỗ trợ, không bắt buộc để ghi nhận phiên thiền."
              },
              {
                "title": "Vào phiên thiền và kiểm tra âm lượng",
                "text": "Bấm Bắt đầu thiền để vào thời gian chuẩn bị ngắn trước tiếng chuông khai phiên. Kiểm tra âm lượng và chế độ im lặng của điện thoại để nghe rõ tiếng chuông xả thiền; lưu ý chế độ tiết kiệm pin của máy có thể hạn chế âm báo khi màn hình tắt lâu."
              },
              {
                "title": "Bật chế độ Tập trung để giảm xao lãng",
                "text": "Trong lúc ngồi, bấm Tập trung để thu gọn giao diện chỉ còn hoa sen và nhịp thở nhẹ nhàng. Bấm Thoát tập trung phía trên để hiện lại thanh điều khiển mà không làm gián đoạn đồng hồ thiền."
              }
            ]
          }
        ]
      },
      {
        "id": "goi-y-va-tien-do",
        "title": "Lịch, công phu và danh hiệu tu tập",
        "keywords": [
          "lịch âm",
          "ngày vía",
          "thập trai",
          "recommendations",
          "mục tiêu ngày",
          "heatmap",
          "huy hiệu",
          "bản đồ nhiệt",
          "chuỗi ngày tinh tấn",
          "chiến dịch cộng tu",
          "thiệp hồi hướng",
          "Lịch, công phu và danh hiệu tu tập",
          "Calendar, practice records and titles"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Theo dõi lịch âm dương, ngày trai và ngày vía",
                "text": "Trang chủ hiển thị lịch ngày âm – dương, thanh ngày trong tuần và nút Xem lịch tháng. Chạm từng ngày để xem ngày Thập Trai, ngày vía chư Phật – Bồ Tát và gợi ý thực hành tương ứng."
              },
              {
                "title": "Xem sổ công phu và bản đồ nhiệt chuyên cần",
                "text": "Vào Công phu của tôi hoặc Cá nhân → Tiến độ tu tập để theo dõi thống kê theo ngày, tuần, tháng, năm cùng chi tiết từng hạng mục đã hành trì. Quý vị cũng có thể ghi nhận thủ công phần công phu thực hành ngoài ứng dụng."
              },
              {
                "title": "Huy hiệu và Danh hiệu tu tập",
                "text": "Ứng dụng tự động cập nhật huy hiệu và Danh hiệu tu tập dựa trên dữ liệu chuyên cần của tài khoản nhằm khích lệ tinh tấn. Nếu mới đổi máy mà chưa thấy số liệu cũ, hãy kiểm tra kết nối mạng và tài khoản đang đăng nhập."
              }
            ]
          }
        ]
      },
      {
        "id": "che-do-thanh-tinh",
        "title": "Tiết dục bảo thân và nhật ký riêng",
        "keywords": [
          "tiết dục bảo thân",
          "thanh tịnh tâm",
          "thanh tịnh",
          "niệm phật",
          "trì chú",
          "tiếng mõ",
          "chuông bát nhã",
          "nhân quả",
          "ấn quang",
          "thọ khang bảo giám",
          "điểm danh thanh tịnh",
          "chuyển hóa dục niệm",
          "Tiết dục bảo thân và nhật ký riêng",
          "Restraint practice and private journal"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Bắt đầu rèn luyện giữ gìn thân tâm thanh tịnh",
                "text": "Vào Tu tập → Tiết dục bảo thân, đọc lời khuyên từ Thọ Khang Bảo Giám và chọn mục tiêu điểm danh hằng ngày. Công cụ giúp tự quan sát, chuyển hóa dục niệm và xây dựng nếp sống lành mạnh; không thay thế tư vấn y tế khi cần hỗ trợ chuyên môn."
              },
              {
                "title": "Bảo mật nhật ký cá nhân trên thiết bị",
                "text": "Ghi nhận chuỗi ngày thanh tịnh và các lần vượt qua thử thách ngay trong công cụ. Nhật ký riêng được lưu kín đáo trên thiết bị, không tự công khai hay tự đồng bộ như số liệu tiến độ thông thường."
              }
            ]
          }
        ]
      },
      {
        "id": "cai-dat-nhac-nho-tu-tap",
        "title": "Cài lời nhắc và ngày lễ cá nhân",
        "keywords": [
          "nhắc nhở",
          "thọ khang bảo giám",
          "kiêng hành dâm",
          "thập trai",
          "ngày vía",
          "thời khóa",
          "công phu sáng",
          "công phu tối",
          "cài đặt app",
          "thông báo",
          "android",
          "ios",
          "Cài lời nhắc và ngày lễ cá nhân",
          "Set reminders and personal observances"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Bật thông báo ngày trai, ngày vía và thời khóa",
                "text": "Vào Cá nhân → Cài đặt ứng dụng → Lịch âm & giới hạnh để bật nhắc ngày Thập Trai, ngày kiêng theo Thọ Khang Bảo Giám, ngày vía chư Phật – Bồ Tát và giờ công phu sáng/tối, chọn nhắc trước một ngày hoặc trong ngày."
              },
              {
                "title": "Thêm ngày giỗ, ngày lễ của gia đình",
                "text": "Mở Ngày lễ cá nhân từ Trang chủ hoặc Cài đặt, nhập tên sự kiện, chọn lịch âm hay dương và thời điểm nhắc. Hãy kiểm tra lại ngày quy đổi dương lịch của năm hiện tại, nhất là khi có tháng nhuận âm lịch."
              },
              {
                "title": "Cấp quyền thông báo trên điện thoại",
                "text": "Để lời nhắc hiện đúng giờ, hãy cấp quyền Thông báo khi ứng dụng hỏi (trên iOS kiểm tra trong Cài đặt → Thông báo; trên Android có thể cần thêm quyền Báo thức & lời nhắc). Lưu ý chế độ Tiết kiệm pin hoặc Không làm phiền của máy có thể làm trễ thông báo."
              }
            ]
          }
        ]
      },
      {
        "id": "chep-kinh-tren-app",
        "title": "Chép kinh: chọn nguồn, tự gõ và lưu",
        "keywords": [
          "chép kinh",
          "gõ kinh",
          "bản nháp",
          "định lực",
          "chánh niệm",
          "kinh mẫu",
          "chữ mờ",
          "lưu lên hệ thống",
          "phông chữ viết tay",
          "tải thêm kinh",
          "Chép kinh: chọn nguồn, tự gõ và lưu",
          "Sutra copying: choose, type and save"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Chọn bộ kinh có sẵn hoặc tải thêm kinh chép",
                "text": "Vào Tu tập → Chép kinh. Quý vị có thể chọn các bộ kinh đóng sẵn như Kinh Địa Tạng Bồ Tát Bổn Nguyện, Kinh Diệu Pháp Liên Hoa, Kinh Thủ Lăng Nghiêm, Kinh Dược Sư, Kinh Kim Cang hoặc tải thêm các bộ kinh hỗ trợ trong danh sách, rồi chọn phẩm/quyển và đọc hướng dẫn trước khi chép."
              },
              {
                "title": "Tùy chỉnh kinh mẫu, chữ mờ và nét chữ",
                "text": "Chọn đoạn cần chép ở khung Kinh mẫu, chuyển đoạn trước/sau, chỉnh cỡ chữ hoặc đổi phông chữ viết tay trang nhã. Bật chế độ Chữ mờ để gõ đè theo nét mẫu trong vùng Bản chép của bạn, giúp giữ tâm định và hạn chế gõ sót chữ."
              },
              {
                "title": "Rà soát lỗi và lưu lên hệ thống",
                "text": "Bấm Rà soát để đối chiếu những vị trí sai khác so với kinh mẫu. Bản nháp luôn tự động lưu trên máy; sau khi chép xong hoặc trước khi đổi thiết bị, hãy đăng nhập và bấm Lưu lên hệ thống để bảo toàn bản chép vào tài khoản."
              }
            ]
          }
        ]
      },
      {
        "id": "an-chay-thuc-don-cong-thuc",
        "keywords": [
          "Ăn chay: thực đơn, công thức và đi chợ",
          "Vegan meals, recipes and shopping",
          "lịch ăn chay",
          "thực đơn chay",
          "món chay đủ dinh dưỡng"
        ],
        "title": "Ăn chay: thực đơn, công thức và đi chợ",
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Xem thực đơn chay đủ dinh dưỡng theo khẩu vị vùng miền",
                "text": "Mở Lịch ăn chay đủ dinh dưỡng từ Trang chủ hoặc trang Tu tập. Tại thẻ Hôm nay, chọn số người ăn và khẩu vị Tất cả, Bắc, Trung hoặc Nam để ứng dụng gợi ý mâm cơm cân bằng dưỡng chất."
              },
              {
                "title": "Mở công thức chi tiết từng món",
                "text": "Chạm nút Xem cạnh tên món để xem thời gian chế biến, định lượng nguyên liệu và các bước nấu. Quý vị có thể tăng giảm số người ăn hoặc cỡ chữ (A−/A+); riêng thời gian ngâm, ủ, hấp cần linh hoạt theo thực tế bếp nhà."
              },
              {
                "title": "Lập danh sách đi chợ và tìm thêm món",
                "text": "Chuyển sang Lịch tuần & Đi chợ để xem thực đơn cả tuần và danh sách nguyên liệu gom gọn, hoặc mở Menu món để tra cứu thêm món chay yêu thích. Nhớ kiểm tra các thành phần gia đình dị ứng; thông số dinh dưỡng mang tính tham khảo."
              },
              {
                "title": "Xem lại thực đơn khi không có mạng",
                "text": "Thực đơn và công thức đã đóng sẵn hoặc đã tải về có thể mở ngay khi đi chợ không có mạng; các thực đơn tuần mới cần kết nối Internet để cập nhật trước."
              }
            ]
          }
        ]
      },
      {
        "id": "chep-danh-hieu-tren-app",
        "keywords": [
          "Chép danh hiệu Phật, Bồ Tát",
          "Copy Buddha and Bodhisattva names",
          "chép danh hiệu",
          "sacred names",
          "sacred-name copying"
        ],
        "title": "Chép danh hiệu Phật, Bồ Tát",
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Chọn danh hiệu và nhất tâm chép theo mẫu",
                "text": "Trong mục Tu tập, mở Chép danh hiệu Phật, Bồ Tát. Chọn danh hiệu muốn hành trì, đọc hướng dẫn ngắn rồi tự tay gõ từng câu theo mẫu; ứng dụng tự đếm chính xác số câu đã hoàn thành."
              },
              {
                "title": "Lưu kết quả và trở về thời khóa",
                "text": "Kiểm tra trạng thái lưu bản chép (hoặc lưu lên tài khoản khi đã đăng nhập). Nếu mở từ Thời khóa tu tập, dùng nút quay lại của luồng thời khóa để chuyển sang bước kế tiếp; mục tiêu 108 câu chỉ là mốc hướng tới, sổ công phu luôn ghi đúng số câu thực tế."
              }
            ]
          }
        ]
      },
      {
        "id": "giu-gioi-va-bat-quan-trai",
        "keywords": [
          "Giữ giới và Thọ Bát quan trai",
          "Precept Practice and Eight Precepts",
          "ngũ giới",
          "thập thiện",
          "bát quan trai"
        ],
        "title": "Giữ giới và Thọ Bát quan trai",
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Tự kiểm điểm Ngũ giới và Thập thiện nghiệp",
                "text": "Vào Tu tập → Giữ giới thanh tịnh để ôn lại ý nghĩa Ngũ giới, Thập thiện nghiệp và tự đánh dấu việc hành trì mỗi ngày. Đây là công cụ tự soi xét giúp nuôi dưỡng chánh niệm, không thay thế lễ truyền giới của chư Tăng."
              },
              {
                "title": "Thực hành Thọ Bát quan trai giới một ngày một đêm",
                "text": "Mở Thọ Bát quan trai giới, đọc kỹ tám giới điều, nghi thức phát nguyện và khung giờ thọ trì (thường 24 giờ). Khi đã sẵn sàng, bấm phát nguyện và theo dõi quá trình hành trì thanh tịnh ngay trong ứng dụng."
              }
            ]
          }
        ]
      },
      {
        "id": "quy-y-phong-sinh-va-cam-ung",
        "title": "Bài quy y – phóng sinh ngắn và Cảm ứng tâm linh",
        "keywords": [
          "quy y",
          "phóng sinh",
          "bài quy y phóng sinh ngắn",
          "cảm ứng tâm linh",
          "giải mộng",
          "điềm chiêm bao",
          "trợ duyên tại chỗ",
          "Brief refuge and life-release rite and Spiritual insights"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Mở nhanh Bài quy y & phóng sinh ngắn khi hữu duyên",
                "text": "Khi gặp chúng sinh sắp bị sát hại, vật nuôi lâm chung hoặc lúc đi phóng sinh cần nghi thức ngắn gọn mà đầy đủ ý nghĩa, quý vị mở ngay thẻ Bài quy y & phóng sinh ngắn tại Trang chủ (hoặc trong mục Nghi thức) để đọc trọn vẹn bài quy y Tam Bảo, sám hối và niệm Phật cho chúng sinh ngay tại chỗ."
              },
              {
                "title": "Tra cứu mục Cảm ứng tâm linh & chiêm bao theo chánh pháp",
                "text": "Mục Cảm ứng tâm linh tại Trang chủ tập hợp các hướng dẫn nhận diện giấc mơ, điềm báo và cách ứng xử đúng tinh thần nhân quả – từ bi (như tụng kinh, niệm Phật, hồi hướng công đức), giúp quý vị an tâm tu tập mà không rơi vào mê tín hay hoang mang."
              }
            ]
          }
        ]
      }
    ]
  },
  {
    "id": "phap-thoai",
    "icon": "🎧",
    "title": "Pháp thoại và thư viện nghe",
    "shortTitle": "Pháp Thoại",
    "keywords": [
      "audio",
      "pháp thoại",
      "thư viện nghe",
      "persistent player",
      "nghe tiếp",
      "yêu thích",
      "nghe sau",
      "giảng sư",
      "thời lượng",
      "phát nền",
      "background audio",
      "ngoại tuyến",
      "offline"
    ],
    "editorialStatus": "verified-software",
    "introduction": [
      "Mục Pháp thoại quy tụ các bộ giảng kinh, khai thị và truyện nhân quả dạng âm thanh cùng một số bộ có video. Trình phát gọn nhẹ giúp quý vị nghe liên tục ngay cả khi chuyển sang mục khác."
    ],
    "topics": [
      {
        "id": "dieu-khien-phap-thoai",
        "title": "Nghe pháp thoại và xem video",
        "keywords": [
          "mini player",
          "trình phát",
          "phát nền",
          "background audio",
          "màn hình khóa",
          "tai nghe bluetooth",
          "media session",
          "tua 10 giây",
          "tua 30 giây",
          "nhớ vị trí",
          "nghe dở",
          "Nghe pháp thoại và xem video",
          "Listen to talks and watch video"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Tìm bộ giảng và chọn bài nghe",
                "text": "Vào Pháp thoại, gõ tên bộ giảng hoặc tên giảng sư vào ô tìm kiếm, dùng bộ lọc chủ đề hoặc xem danh sách Top 10 nghe nhiều. Mở album và chạm bài muốn nghe; những bộ có nhãn Video sẽ hỗ trợ xem hình."
              },
              {
                "title": "Điều khiển phát và nghe tiếp vị trí cũ",
                "text": "Dùng các nút phát/tạm dừng, tua nhanh/lùi và chuyển bài ngay trên trình phát. Thẻ Nghe tiếp tự lưu mốc thời gian đang nghe dở để lần sau mở lại đúng chỗ. Thanh phát thu nhỏ phía dưới giúp quý vị vừa nghe vừa xem lịch hoặc đọc sách mà không bị ngắt tiếng."
              },
              {
                "title": "Xem video toàn màn hình",
                "text": "Với bài có hỗ trợ video, bấm phóng to toàn màn hình. Thanh điều khiển sẽ tự ẩn khi video đang chạy cho thoáng mắt và hiện lại khi quý vị chạm nhẹ vào màn hình."
              }
            ]
          }
        ]
      },
      {
        "id": "luu-va-loc-phap-thoai",
        "title": "Tìm lại và tải pháp thoại ngoại tuyến",
        "keywords": [
          "favorites",
          "yêu thích",
          "listen later",
          "nghe sau",
          "dấu trang",
          "recent",
          "gần đây",
          "speaker",
          "giảng sư",
          "chủ đề",
          "duration",
          "thời lượng",
          "tải về",
          "offline",
          "Tìm lại và tải pháp thoại ngoại tuyến",
          "Find and download talks for offline use"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Lọc theo giảng sư, chủ đề và danh sách yêu thích",
                "text": "Sử dụng ô tìm kiếm, bộ lọc và các thẻ Gần đây / Yêu thích để tìm nhanh bộ giảng quen thuộc. Ngôn ngữ âm thanh tùy theo từng bản thu gốc."
              },
              {
                "title": "Tải bài về máy để nghe khi không có mạng",
                "text": "Chạm nút tải ở bài hoặc album có hỗ trợ (đăng nhập nếu được yêu cầu) và chờ báo hoàn tất. Sau đó có thể mở nghe bình thường khi đi xa hoặc tắt mạng."
              },
              {
                "title": "Nghe nền khi tắt màn hình",
                "text": "Tính năng phát nền và điều khiển ngoài màn hình khóa hoặc tai nghe Bluetooth hoạt động với các tệp âm thanh được hỗ trợ, tùy theo cấu hình tiết kiệm pin của từng thiết bị. Một số nguồn video nhúng có thể không hỗ trợ phát nền."
              },
              {
                "title": "Đánh dấu Nghe sau",
                "text": "Dùng biểu tượng dấu trang 🔖 của album để thêm hoặc bỏ khỏi danh sách Nghe sau. Mở mục 🔖 Nghe sau để tìm lại các bộ giảng đã chọn; thao tác đánh dấu này chỉ lưu danh sách, không tự tải tệp âm thanh về máy."
              }
            ]
          }
        ]
      }
    ]
  },
  {
    "id": "tai-khoan-dong-bo",
    "icon": "☁️",
    "title": "Đăng nhập, đồng bộ và bảo tồn công phu",
    "shortTitle": "Đồng Bộ",
    "keywords": [
      "google",
      "cloud sync",
      "đổi điện thoại",
      "xóa trình duyệt",
      "facebook",
      "import",
      "ledger",
      "bảo tồn công phu",
      "apple"
    ],
    "editorialStatus": "verified-software",
    "introduction": [
      "Quý vị có thể sử dụng hầu hết chức năng của ứng dụng ngay mà không cần đăng nhập. Khi muốn lưu giữ sổ công phu lâu dài và đồng bộ giữa nhiều thiết bị, hãy đăng nhập tài khoản trong mục Cá nhân."
    ],
    "topics": [
      {
        "id": "dang-nhap-va-dong-bo",
        "title": "Đăng nhập và giữ dữ liệu giữa các thiết bị",
        "keywords": [
          "google login",
          "apple login",
          "lịch sử tu tập",
          "ghi chú",
          "tiến độ đọc",
          "đổi máy",
          "đổi điện thoại",
          "bảo tồn công phu",
          "Đăng nhập và giữ dữ liệu giữa các thiết bị",
          "Sign in and keep supported data across devices"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Đăng nhập nhanh trong mục Cá nhân",
                "text": "Vào Cá nhân → Tài khoản để đăng nhập. Quý vị có thể đăng nhập bằng Google. Trên iOS, quý vị cũng có thể đăng nhập bằng Apple. Ứng dụng di động không sử dụng nút đăng nhập Facebook cho tài khoản người dùng."
              },
              {
                "title": "Giữ nguyên một tài khoản khi đổi điện thoại",
                "text": "Khi chuyển sang máy mới, hãy đăng nhập đúng tài khoản Google hoặc Apple đã dùng trước đó để khôi phục sổ công phu và các dữ liệu đã đồng bộ. Lưu ý rằng các tệp PDF/audio tải ngoại tuyến và nhật ký riêng tư trên máy cũ không tự chép sang máy mới."
              },
              {
                "title": "Xử lý khi phiên đăng nhập hết hạn",
                "text": "Khi mạng ổn định, bấm đăng nhập lại theo hướng dẫn trên màn hình. Không xóa dữ liệu ứng dụng khi đang có bản chép hoặc công phu chưa lưu xong."
              }
            ]
          }
        ]
      },
      {
        "id": "an-toan-cong-dong",
        "title": "Báo cáo, chặn và quản lý nội dung cộng đồng",
        "keywords": [
          "báo cáo",
          "chặn",
          "bỏ chặn",
          "cộng đồng",
          "kiểm duyệt",
          "đạo tràng thanh tịnh",
          "bình luận",
          "Báo cáo, chặn và quản lý nội dung cộng đồng",
          "Report, block and manage community content"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Báo cáo nội dung chưa phù hợp",
                "text": "Chạm vào menu tùy chọn của bình luận hoặc thành viên, chọn Báo cáo và nêu lý do rõ ràng để ban quản trị kịp thời giữ gìn sự thanh tịnh chung. Không đăng tải thông tin cá nhân của người khác vào nội dung báo cáo."
              },
              {
                "title": "Chặn thành viên và quản lý quyền riêng tư",
                "text": "Chọn Chặn nếu không muốn nhìn thấy bài viết từ một tài khoản cụ thể; có thể xem lại và bỏ chặn trong Cài đặt. Các bài đăng đang chờ kiểm duyệt sẽ chỉ hiển thị công khai sau khi được duyệt."
              }
            ]
          }
        ]
      },
      {
        "id": "xoa-tai-khoan",
        "title": "Đăng xuất và xóa tài khoản",
        "keywords": [
          "xóa tài khoản",
          "apple",
          "mã xác nhận",
          "tự chủ dữ liệu",
          "quyền riêng tư",
          "bảo mật",
          "Đăng xuất và xóa tài khoản",
          "Sign out and delete an account"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Phân biệt Đăng xuất và Xóa tài khoản",
                "text": "Vào Cá nhân → Tài khoản khi đã đăng nhập. Chọn Đăng xuất nếu quý vị chỉ muốn thoát phiên trên thiết bị hiện tại mà vẫn giữ nguyên dữ liệu trên máy chủ. Chỉ chọn Xóa tài khoản khi thật sự muốn xóa vĩnh viễn tài khoản khỏi hệ thống."
              },
              {
                "title": "Đọc kỹ xác nhận trước khi xóa",
                "text": "Xóa tài khoản là thao tác không thể hoàn tác và sẽ xóa dữ liệu gắn với tài khoản theo chính sách của ứng dụng. Việc đăng xuất, gỡ app hoặc xóa tệp tải về không đồng nghĩa với việc xóa tài khoản."
              }
            ]
          }
        ]
      },
      {
        "id": "ket-noi-facebook-quan-tri",
        "title": "Kết nối Facebook dành cho quản trị",
        "keywords": [
          "facebook connect",
          "facebook ledger",
          "meta app review",
          "user_posts",
          "nguồn nhập",
          "nhật ký import",
          "ledger",
          "sổ cái facebook",
          "quang từ",
          "khuyến thiện",
          "Kết nối Facebook dành cho quản trị",
          "Facebook connection for administrators"
        ],
        "blocks": [
          {
            "type": "steps",
            "items": [
              {
                "title": "Chỉ dành riêng cho tài khoản quản trị nội dung",
                "text": "Mục kết nối và nhập bài viết từ Facebook (Facebook ledger) là công cụ nội bộ chỉ hiển thị khi tài khoản được phân quyền quản trị, không phải nút đăng nhập Facebook cho người dùng ứng dụng."
              },
              {
                "title": "Bảo mật thông tin trong khu vực quản trị",
                "text": "Quản trị viên chỉ thao tác đúng theo giao diện được cấp quyền trong mục Cá nhân và tuyệt đối không chia sẻ token hay thông tin xác thực ra bên ngoài."
              }
            ]
          }
        ]
      }
    ]
  }
];

export const guideJumpLinks = [
  { id: 'cai-app', icon: '📱', label: 'Cài App' },
  { id: 'dung-web', icon: '📱', label: 'Hướng dẫn chung' },
  { id: 'doc-sach', icon: '📖', label: 'Đọc Sách' },
  { id: 'cong-cu-tu-tap', icon: '📿', label: 'Tu Tập' },
  { id: 'phap-thoai', icon: '🎧', label: 'Pháp Thoại' },
  { id: 'tai-khoan-dong-bo', icon: '☁️', label: 'Đồng Bộ' },
  { id: 'huong-dan-nguoi-moi', icon: '🌱', label: 'Người Mới' },
  { id: 'huong-dan-tung-kinh', icon: '📖', label: 'Tụng Kinh' },
  { id: 'huong-dan-tri-chu', icon: '📿', label: 'Trì Chú' },
  { id: 'tho-tuong-tai-gia', icon: '🪔', label: 'Thờ Tượng' },
  { id: 'thuc-hanh-hang-ngay', icon: '📋', label: 'Thực Hành' },
  { id: 'bo-thi-may-nghe-phap', icon: '📻', label: 'Bố Thí Pháp' },
  { id: 'gioi-thieu-tac-gia', icon: '👤', label: 'Tác Giả' },
  { id: 'hoi-dap-thuong-gap', icon: '❓', label: 'Hỏi Đáp' },
] as const;

function normalizeGuideSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .replace(/đ/gu, 'd')
    .replace(/Đ/gu, 'D')
    .toLocaleLowerCase('vi')
    .replace(/[^a-z0-9\s]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

/** Giữ đường dẫn cũ đầy đủ; hai phần mới dùng lại nguyên nội dung và ID. */
export function selectGuideSections(sections: GuideSection[], softwareIds: string[], part: string | null): GuideSection[] {
  if (part !== 'tu-hoc' && part !== 'ung-dung') return sections;
  const appFaqIds = new Set(['faq-xoa-trinh-duyet', 'faq-dung-tren-may-tinh']);
  const software = new Set(softwareIds);
  return sections.flatMap(section => {
    if (part === 'tu-hoc' && section.id === 'gioi-thieu-tac-gia') return [];
    if (section.id === 'hoi-dap-thuong-gap') {
      const faqs = section.faqs?.filter(faq =>
        part === 'ung-dung' ? appFaqIds.has(faq.id) : !appFaqIds.has(faq.id)
      ) ?? [];
      return [{ ...section, faqs, keywords: ['faq', ...faqs.flatMap(faq => faq.keywords)] }];
    }
    return software.has(section.id) === (part === 'ung-dung') ? [section] : [];
  });
}

export function createGuideSearchTargets(sections: GuideSection[]): GuideSearchTarget[] {
  const targets: GuideSearchTarget[] = [guideInstallTarget];
  for (const section of sections) {
    targets.push({
      id: section.id,
      sectionId: section.id,
      kind: 'section',
      title: section.title,
      context: section.shortTitle,
      keywords: section.keywords,
    });
    for (const topic of section.topics) {
      targets.push({
        id: topic.id,
        sectionId: section.id,
        kind: 'topic',
        title: topic.title,
        context: section.title,
        keywords: topic.keywords,
      });
    }
    for (const faq of section.faqs ?? []) {
      targets.push({
        id: faq.id,
        sectionId: section.id,
        kind: 'faq',
        title: faq.question,
        context: section.title,
        keywords: faq.keywords,
      });
    }
  }
  return targets;
}

export function searchGuideTargets(targets: GuideSearchTarget[], query: string): GuideSearchTarget[] {
  const needle = normalizeGuideSearch(query);
  if (!needle) return [];
  const terms = needle.split(' ');
  return targets
    .map((target) => {
      const title = normalizeGuideSearch(target.title);
      const searchable = normalizeGuideSearch([target.title, target.context, ...target.keywords].join(' '));
      if (!terms.every((term) => searchable.includes(term))) return null;
      const score = title === needle ? 0 : title.startsWith(needle) ? 1 : title.includes(needle) ? 2 : 3;
      return { target, score };
    })
    .filter((entry): entry is { target: GuideSearchTarget; score: number } => entry !== null)
    .sort((a, b) => {
      const kindRank = (kind: GuideSearchTarget['kind']) => kind === 'section' ? 1 : 0;
      return a.score - b.score
        || kindRank(a.target.kind) - kindRank(b.target.kind)
        || a.target.title.localeCompare(b.target.title, 'vi');
    })
    .slice(0, 8)
    .map(({ target }) => target);
}
