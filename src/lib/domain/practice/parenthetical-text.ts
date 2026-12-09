export interface TextSegment {
  text: string;
  italic: boolean;
}

/** Tách mọi đoạn trong ngoặc đơn để luôn in nghiêng cả dấu ngoặc theo quy chuẩn trình bày nghi thức. */
export function parseParentheticalSegments(source: string): TextSegment[] {
  const segments: TextSegment[] = [];
  const pattern = /(\([^)]*\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: source.slice(lastIndex, match.index), italic: false });
    }
    segments.push({ text: match[1], italic: true });
    lastIndex = match.index + match[1].length;
  }
  if (lastIndex < source.length) {
    segments.push({ text: source.slice(lastIndex), italic: false });
  }
  return segments;
}
