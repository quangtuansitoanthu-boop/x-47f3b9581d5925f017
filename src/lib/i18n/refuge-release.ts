export const refugeReleaseCopy = {
  vi: {
    title: 'Bài quy y & phóng sinh ngắn',
    heading: 'BÀI QUY Y & PHÓNG SINH NGẮN',
    close: 'Đóng bài đọc',
    fontSize: 'Cỡ chữ',
    decreaseFont: 'Giảm cỡ chữ',
    increaseFont: 'Tăng cỡ chữ',
  },
  en: {
    title: 'Short refuge & life release ritual',
    heading: 'SHORT REFUGE & LIFE RELEASE RITUAL',
    close: 'Close reading',
    fontSize: 'Font size',
    decreaseFont: 'Decrease font size',
    increaseFont: 'Increase font size',
  },
} as const;

interface RitualBlock {
  kind: 'heading' | 'step' | 'paragraph' | 'verse';
  text: string;
}

// Nguyên văn người dùng cung cấp; giữ thứ tự, số lần đọc và các chỉ dẫn.
export const refugeReleaseBlocks: readonly RitualBlock[] = [
  {
    "kind": "heading",
    "text": "CÁCH GIÚP CHÚNG SINH QUY Y TAM BẢO DỄ NHẤT"
  },
  {
    "kind": "paragraph",
    "text": "Khi bạn đi trên đường mà nhìn thấy xe chở loài vật, thì hãy âm thầm Quy y Tam bảo cho chúng. Ngay cả lúc vào chợ hay siêu thị, nếu nhìn thấy loài vật bị bày bán (dù chưa chết hay đã chết), thì nên niệm như thế này:"
  },
  {
    "kind": "paragraph",
    "text": "Nguyện những chúng sinh mà mắt tôi đang nhìn thấy: Dù đã chết, chưa chết hay chờ chết... và những loài đang bị giết hại, xin hãy nghe theo tôi, khởi 1 niệm Quy Y Phật, quy y Pháp, quy y Tăng.."
  },
  {
    "kind": "verse",
    "text": "\"Con xin quy y Phật khỏi đọa địa ngục\nCon xin quy y Pháp khỏi đọa ngạ quỷ\nCon xin quy y Tăng khỏi đọa súc sanh\""
  },
  {
    "kind": "verse",
    "text": "Con xin quy y Phật khỏi đọa địa ngục\nCon xin quy y Pháp khỏi đọa ngạ quỷ\nCon xin quy y Tăng khỏi đọa súc sanh"
  },
  {
    "kind": "verse",
    "text": "Con xin quy y Phật khỏi đọa địa ngục\nCon xin quy y Pháp khỏi đọa ngạ quỷ\nCon xin quy y Tăng khỏi đọa súc sanh\""
  },
  {
    "kind": "paragraph",
    "text": "Tiếp đến hãy niệm “Nam Mô A Di Đà Phật!” vài lần, tụng thêm Chú vãng sinh:"
  },
  {
    "kind": "verse",
    "text": "Nam Mô A Di Đa Bà Dạ.\nĐa Tha Dà Đa Dạ, Đa Địa Dạ Tha\nA Di Rị Đô Bà Tỳ, A Di Rị Đa Tất Đam Bà Tỳ\nA Di Rị Đa Tỳ Ca Lan Đế\nA Di Rị Đa Tỳ Ca Lan Đa\nDà Di Nị Dà Dà Na\nChỉ Đa Ca Lệ Sa Bà Ha"
  },
  {
    "kind": "paragraph",
    "text": "(từ 1 đến 3 biến, nhiều hơn càng tốt)"
  },
  {
    "kind": "paragraph",
    "text": "Như vậy sẽ có vô lượng chúng sinh quỳ tại hư không nghe thọ Tam quy, niệm Phật theo bạn. Sau khi chúng chết rồi được vãng sinh thiện đạo, do nhờ phát khởi một niệm lành này. Phải biết trong pháp giới: “Tất cả do tâm tạo”."
  },
  {
    "kind": "paragraph",
    "text": "Phải hiểu công đức bái sám phi thường lớn, cần dùng lực công đức này, hồi hướng cho những chúng sinh đang thọ khổ, giúp chúng quy y Phật, Pháp, Tăng... khiến cho được lợi. Khi giúp chúng sinh thọ ích, tất nhiên bản thân cũng thọ ích, đồng thời phẩm vị cảnh giới cũng được tăng cao."
  },
  {
    "kind": "heading",
    "text": "NGHI THỨC PHÓNG SINH NGẮN GỌN"
  },
  {
    "kind": "paragraph",
    "text": "- Khi phóng sanh, mua các con vật nhất định phải còn rất khỏe mạnh, phải quan sát xem chúng thực sự có thể tiếp tục sống được thì ta mới mua chúng."
  },
  {
    "kind": "paragraph",
    "text": "- Nếu chúng bị thương quá nặng, thấy chúng không sống được nữa thì chúng ta chỉ nói thầm tác ý: Thọ Tam Quy Y cho chúng, khuyên chúng niệm Phật cầu sanh Tịnh Độ (xem bài CÁCH GIÚP CHÚNG SINH QUY Y TAM BẢO DỄ NHẤT)"
  },
  {
    "kind": "paragraph",
    "text": "- Nghi lễ phóng sanh này ưu tiên ngắn, tránh quá dài và rườm rà, bởi khi nghi thức kéo dài, sẽ có rất nhiều con vật chết trong thời gian đó, ta vốn muốn tạo thiện nghiệp mà vô tình lại gây ra ác nghiệp!"
  },
  {
    "kind": "paragraph",
    "text": "Vậy nên, khi ta phóng sanh:"
  },
  {
    "kind": "step",
    "text": "Bước 1: Đọc lời nguyện hương"
  },
  {
    "kind": "verse",
    "text": "NAM MÔ A DI ĐÀ PHẬT (3 lần)\nNAM MÔ ĐẠI BI QUÁN THẾ ÂM BỒ TÁT (3 lần)\nNAM MÔ ĐẠI NGUYỆN ĐỊA TẠNG VƯƠNG BỒ TÁT (3 lần)"
  },
  {
    "kind": "paragraph",
    "text": "Hôm nay, chúng con thiện nam tín nữ pháp danh là.... phát tâm mua chuộc mạng sống các loài vật như cá, chim, đây để phóng sinh. Cúi mong Tam bảo thường ở mười phương từ bi quang giáng đàn tràng này để gia hộ cứu giúp cho các chúng sinh đây thoát khỏi cảnh chết chết chóc, do con người và các loài vật, ăn nuốt lẫn nhau."
  },
  {
    "kind": "step",
    "text": "Bước 2: Khai thị và quy y"
  },
  {
    "kind": "paragraph",
    "text": "Trong đời quá khứ quý vị tạo tác ác nghiệp nên quý vị mới đọa làm thân súc sanh, bị người bắt, người ta giết hại. Bây giờ, tôi có duyên gặp được, chúng tôi nguyện phóng sanh, hy vọng quý vị được sanh về cõi lành, sớm thành Phật đạo. Các vị xin hãy nghe theo tôi, khởi 1 niệm Quy Y Phật, quy y Pháp, quy y Tăng..:"
  },
  {
    "kind": "verse",
    "text": "Chúng con xin Quy Y Phật\nChúng con xin Quy Y Pháp\nChúng con xin Quy Y Tăng\nChúng con xin Quy Y Phật\nChúng con xin Quy Y Pháp\nChúng con xin Quy Y Tăng\nChúng con xin Quy Y Phật\nChúng con xin Quy Y Pháp\nChúng con xin Quy Y Tăng"
  },
  {
    "kind": "verse",
    "text": "Quy Y Phật không đọa địa ngục\nQuy Y Pháp không đọa ngạ quỷ\nQuy Y Tăng không đọa súc sanh\nQuy Y Phật không đọa địa ngục\nQuy Y Pháp không đọa ngạ quỷ\nQuy Y Tăng không đọa súc sanh\nQuy Y Phật không đọa địa ngục\nQuy Y Pháp không đọa ngạ quỷ\nQuy Y Tăng không đọa súc sanh"
  },
  {
    "kind": "verse",
    "text": "Chúng con đã Quy Y Phật rồi\nChúng con đã Quy Y Pháp rồi\nChúng con đã Quy Y Tăng rồi\nChúng con đã Quy Y Phật rồi\nChúng con đã Quy Y Pháp rồi\nChúng con đã Quy Y Tăng rồi\nChúng con đã Quy Y Phật rồi\nChúng con đã Quy Y Pháp rồi\nChúng con đã Quy Y Tăng rồi"
  },
  {
    "kind": "paragraph",
    "text": "(Sau khi quy y xong thì thả luôn)"
  },
  {
    "kind": "step",
    "text": "Bước 3: Trì chú Vãng sanh & Hồi Hướng"
  },
  {
    "kind": "verse",
    "text": "Nam Mô A Di Đa Bà Dạ.\nĐa Tha Dà Đa Dạ, Đa Địa Dạ Tha\nA Di Rị Đô Bà Tỳ, A Di Rị Đa Tất Đam Bà Tỳ\nA Di Rị Đa Tỳ Ca Lan Đế\nA Di Rị Đa Tỳ Ca Lan Đa\nDà Di Nị Dà Dà Na\nChỉ Đa Ca Lệ Sa Bà Ha"
  },
  {
    "kind": "paragraph",
    "text": "( tối thiểu 3 biến, nhiều hơn càng tốt)"
  },
  {
    "kind": "paragraph",
    "text": "Hồi hướng: Xin hồi hướng công đức trì chú vãng sinh này cho tất cả chúng sinh, các loài vật, các vị thần có mặt trong lễ phóng sinh hôm nay, nguyện cho tất cả chúng sinh được tiêu trừ nghiệp chướng, không bị đoạ cõi xấu, sớm sanh về cõi lành, rốt cuộc đều chứng đắc Phật đạo."
  }
];

export const refugeReleaseBlocksEn: readonly RitualBlock[] = [
  {
    kind: 'heading',
    text: 'EASIEST WAY TO HELP SENTIENT BEINGS TAKE REFUGE IN THE THREE JEWELS',
  },
  {
    kind: 'paragraph',
    text: 'Whenever you are on the road and see a truck carrying animals, silently bestow Refuge in the Three Jewels upon them. Even when visiting a market or supermarket and seeing animals on display (whether still alive or already deceased), recite quietly as follows:',
  },
  {
    kind: 'paragraph',
    text: 'May all sentient beings before my eyes—whether already deceased, still alive, or awaiting slaughter, and all beings currently being killed—please listen to me and generate a single thought of taking Refuge in the Buddha, taking Refuge in the Dharma, and taking Refuge in the Sangha:',
  },
  {
    kind: 'verse',
    text: '“I take refuge in the Buddha, never to fall into the hells.\nI take refuge in the Dharma, never to fall into the hungry ghost realm.\nI take refuge in the Sangha, never to fall into the animal realm.”',
  },
  {
    kind: 'verse',
    text: 'I take refuge in the Buddha, never to fall into the hells.\nI take refuge in the Dharma, never to fall into the hungry ghost realm.\nI take refuge in the Sangha, never to fall into the animal realm.',
  },
  {
    kind: 'verse',
    text: 'I take refuge in the Buddha, never to fall into the hells.\nI take refuge in the Dharma, never to fall into the hungry ghost realm.\nI take refuge in the Sangha, never to fall into the animal realm.',
  },
  {
    kind: 'paragraph',
    text: 'Next, recite “Namo Amitābha Buddha!” several times, and chant the Pure Land Rebirth Dhāraṇī:',
  },
  {
    kind: 'verse',
    text: 'Namo amitābhāya tathāgatāya,\ntadyathā:\namṛtodbhave, amṛta-siddhaṃbhave,\namṛta-vikrānte,\namṛta-vikrānta-gāmine,\ngagana-kīrtakare svāhā.',
  },
  {
    kind: 'paragraph',
    text: '(1 to 3 times; the more, the better)',
  },
  {
    kind: 'paragraph',
    text: 'In this way, countless sentient beings kneel in space to receive the Three Refuges and recite the Buddha’s name with you. After their lives end, they will be reborn in fortunate realms through generating this single wholesome thought. Remember that throughout the Dharma Realm, “everything is created by the mind alone.”',
  },
  {
    kind: 'paragraph',
    text: 'Understand that the merit of prostration and repentance is extraordinarily vast. Dedicate this merit to all suffering beings, helping them take refuge in the Buddha, Dharma, and Sangha for their lasting benefit. When we help sentient beings receive benefit, we naturally receive benefit as well, and our own spiritual state is elevated.',
  },
  {
    kind: 'heading',
    text: 'SHORT LIFE RELEASE RITUAL',
  },
  {
    kind: 'paragraph',
    text: '- When releasing life, choose animals that are genuinely healthy; observe carefully to make sure they can truly survive before purchasing them.',
  },
  {
    kind: 'paragraph',
    text: '- If they are too severely injured and cannot survive, silently generate the intention to bestow the Three Refuges upon them and encourage them to recite Amitābha Buddha’s name seeking rebirth in the Pure Land (see EASIEST WAY TO HELP SENTIENT BEINGS TAKE REFUGE IN THE THREE JEWELS above).',
  },
  {
    kind: 'paragraph',
    text: '- Keep the life release ceremony brief and avoid lengthy, elaborate procedures—otherwise many animals may die while waiting, turning a wholesome intention into unintended harm.',
  },
  {
    kind: 'paragraph',
    text: 'Therefore, when performing a life release:',
  },
  {
    kind: 'step',
    text: 'Step 1: Invocation & Aspiration',
  },
  {
    kind: 'verse',
    text: 'NAMO AMITĀBHA BUDDHA (3 times)\nNAMO GREAT COMPASSION AVALOKITEŚVARA BODHISATTVA (3 times)\nNAMO GREAT VOW KṢITIGARBHA BODHISATTVA (3 times)',
  },
  {
    kind: 'paragraph',
    text: 'Today, we faithful disciples (Dharma name: …) sincerely vow to ransom and release these living creatures—such as fish and birds—back into freedom. We humbly beseech the ever-abiding Three Jewels of the ten directions to compassionately grace this assembly, blessing and protecting these beings from slaughter and from devouring one another.',
  },
  {
    kind: 'step',
    text: 'Step 2: Dharma Instruction & Bestowing the Three Refuges',
  },
  {
    kind: 'paragraph',
    text: 'Because of unwholesome karma created in past lives, you fell into the animal realm and were captured to be killed. Today, through wholesome affinity, we meet you and vow to set you free, praying that you will be reborn in fortunate realms and swiftly attain Buddhahood. Please listen to me and generate a single thought of taking Refuge in the Buddha, Dharma, and Sangha:',
  },
  {
    kind: 'verse',
    text: 'We take refuge in the Buddha.\nWe take refuge in the Dharma.\nWe take refuge in the Sangha.\nWe take refuge in the Buddha.\nWe take refuge in the Dharma.\nWe take refuge in the Sangha.\nWe take refuge in the Buddha.\nWe take refuge in the Dharma.\nWe take refuge in the Sangha.',
  },
  {
    kind: 'verse',
    text: 'Taking refuge in the Buddha, never fall into the hells.\nTaking refuge in the Dharma, never fall into the hungry ghost realm.\nTaking refuge in the Sangha, never fall into the animal realm.\nTaking refuge in the Buddha, never fall into the hells.\nTaking refuge in the Dharma, never fall into the hungry ghost realm.\nTaking refuge in the Sangha, never fall into the animal realm.\nTaking refuge in the Buddha, never fall into the hells.\nTaking refuge in the Dharma, never fall into the hungry ghost realm.\nTaking refuge in the Sangha, never fall into the animal realm.',
  },
  {
    kind: 'verse',
    text: 'We have taken refuge in the Buddha.\nWe have taken refuge in the Dharma.\nWe have taken refuge in the Sangha.\nWe have taken refuge in the Buddha.\nWe have taken refuge in the Dharma.\nWe have taken refuge in the Sangha.\nWe have taken refuge in the Buddha.\nWe have taken refuge in the Dharma.\nWe have taken refuge in the Sangha.',
  },
  {
    kind: 'paragraph',
    text: '(Release the animals immediately after bestowing the Three Refuges)',
  },
  {
    kind: 'step',
    text: 'Step 3: Pure Land Rebirth Dhāraṇī & Merit Dedication',
  },
  {
    kind: 'verse',
    text: 'Namo amitābhāya tathāgatāya,\ntadyathā:\namṛtodbhave, amṛta-siddhaṃbhave,\namṛta-vikrānte,\namṛta-vikrānta-gāmine,\ngagana-kīrtakare svāhā.',
  },
  {
    kind: 'paragraph',
    text: '(at least 3 times; the more, the better)',
  },
  {
    kind: 'paragraph',
    text: 'Dedication of Merit: May the merit of reciting this Pure Land Rebirth Dhāraṇī be dedicated to all sentient beings, all these creatures, and all guardian deities present at today’s life release. May all beings have their karmic obstacles extinguished, never fall into lower realms, swiftly be reborn in fortunate realms, and ultimately attain complete Buddhahood.',
  },
];

export function refugeReleaseBlocksByLocale(locale: string): readonly RitualBlock[] {
  return locale === 'en' ? refugeReleaseBlocksEn : refugeReleaseBlocks;
}
