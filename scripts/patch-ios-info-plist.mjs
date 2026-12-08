import fs from 'node:fs';

const plistPath = 'ios/App/App/Info.plist';
let plist = fs.readFileSync(plistPath, 'utf8');

const additions = `
	<key>UIBackgroundModes</key>
	<array>
		<string>audio</string>
	</array>
	<key>ITSAppUsesNonExemptEncryption</key>
	<false/>
	<key>FacebookAppID</key>
	<string>2174388996483129</string>
	<key>FacebookClientToken</key>
	<string>2ec34abc6b255345ebd3f937cd630ff7</string>
	<key>FacebookDisplayName</key>
	<string>Tu Tập</string>
	<key>CFBundleURLTypes</key>
	<array>
		<dict>
			<key>CFBundleURLSchemes</key>
			<array>
				<string>vn.quangtu.tutam</string>
				<string>fb2174388996483129</string>
			</array>
		</dict>
	</array>
</dict>
</plist>`;

if (!plist.includes('UIBackgroundModes')) {
  plist = plist.replace('</dict>\n</plist>', additions).replace('</dict>\r\n</plist>', additions);
  fs.writeFileSync(plistPath, plist, 'utf8');
  console.log('✓ Info.plist updated successfully with background audio and URL schemes');
} else {
  console.log('Info.plist already has UIBackgroundModes');
}

// Share Sheet có hành động Lưu hình ảnh ngay cả khi app chỉ truyền URL PNG.
if (!plist.includes('<key>NSPhotoLibraryAddUsageDescription</key>')) {
  const closing = /([ \t]*<\/dict>\s*<\/plist>\s*)$/;
  if (!closing.test(plist)) throw new Error('Unsupported Info.plist closing dictionary');
  plist = plist.replace(closing, '    <key>NSPhotoLibraryAddUsageDescription</key>\n    <string>Tu tập lưu ảnh thẻ tu tập, trích dẫn và kết quả quẻ vào thư viện ảnh khi bạn chọn Lưu hình ảnh.</string>\n$1');
  fs.writeFileSync(plistPath, plist, 'utf8');
  console.log('Info.plist photo library add-only purpose added');
}

// Tránh lỗi TCC nếu người dùng/admin mở bộ chọn ảnh (Take Photo) trong WKWebView.
if (!plist.includes('<key>NSCameraUsageDescription</key>')) {
  const closing = /([ \t]*<\/dict>\s*<\/plist>\s*)$/;
  if (!closing.test(plist)) throw new Error('Unsupported Info.plist closing dictionary');
  plist = plist.replace(closing, '    <key>NSCameraUsageDescription</key>\n    <string>Tu tập sử dụng máy ảnh khi quản trị viên chọn chụp ảnh minh họa cho bài viết.</string>\n$1');
  fs.writeFileSync(plistPath, plist, 'utf8');
  console.log('Info.plist camera usage purpose added');
}
